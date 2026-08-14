import { escHtml, genId, fmtElapsed, CHEVRON_SVG } from '../core/utils.js';
import * as dom from './dom.js';
import * as messageModel from '../core/messageModel.js';
import { restoreSessionMessages } from './restoreRenderer.js';

const MAX_SESSIONS = 5;
const SESSION_VISIBLE_COUNT = 3;

const EMPTY_STATE_HTML =
  '<div class="empty-state">' +
  '<div class="empty-state-icon">' +
  '<svg width="48" height="48" viewBox="0 0 48 48" fill="none">' +
  '<rect x="8" y="12" width="32" height="24" rx="4" stroke="currentColor" stroke-width="2"/>' +
  '<path d="M16 22h16M16 28h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
  '<circle cx="38" cy="12" r="6" fill="currentColor" opacity="0.2"/>' +
  '<path d="M36 12l1.5 1.5L41 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg></div>' +
  '<div class="empty-state-title">Build with ChipOS</div>' +
  '<div class="empty-state-desc">AI 驱动的芯片设计助手<br/>从 Spec 分析到 RTL 编码、验证与调试，全程协作</div>' +
  '</div>';

let _bus, _host, _vscode;
let _sessionExpanded = false;
let _sessionCardCollapsed = false;

// Session state: { id, title, titleSet, status, connState, createdAt, messagesEl, ... per-session UI state }
const sessions = {};
const sessionOrder = [];
let activeSessionId = null;

// DOM refs
let sessionCard, sessionCardHeader, sessionCardTitle, sessionCardBody, sessionItems, sessionShowMore;

export function getActiveSessionId() { return activeSessionId; }
export function getSession(sid) { return sessions[sid]; }
export function getSessions() { return sessions; }
export function getSessionOrder() { return sessionOrder; }

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;
  _vscode = deps.vscode;

  sessionCard = document.getElementById('sessionCard');
  sessionCardHeader = document.getElementById('sessionCardHeader');
  sessionCardTitle = document.getElementById('sessionCardTitle');
  sessionCardBody = document.getElementById('sessionCardBody');
  sessionItems = document.getElementById('sessionItems');
  sessionShowMore = document.getElementById('sessionShowMore');

  sessionCardHeader.addEventListener('click', () => {
    _sessionCardCollapsed = !_sessionCardCollapsed;
    sessionCard.classList.toggle('collapsed', _sessionCardCollapsed);
  });

  sessionShowMore.addEventListener('click', () => {
    _sessionExpanded = !_sessionExpanded;
    renderSessionList();
  });

  _bus.on('connectionState', (msg) => {
    const sid = msg.sessionId || activeSessionId;
    if (sessions[sid]) {
      sessions[sid].connState = msg.label || 'disconnected';
      renderSessionList();
    }
  });

  // Backend confirmed session context was restored from disk
  _bus.on('session_restored', (msg) => {
    const sid = msg.sessionId || activeSessionId;
    const d = msg.data || {};
    console.log('[session] backend restored context:', sid, d.history_count, 'messages');
  });

  // Backend has no history for this session (fresh start)
  _bus.on('session_not_found', (msg) => {
    const sid = msg.sessionId || activeSessionId;
    console.log('[session] backend has no history for:', sid);
  });

  // Resume by trace_id: backend loaded a historical conversation from
  // .trace/full/<trace_id>/ and sent back reconstructed messages.
  _bus.on('trace_restored', (msg) => {
    const traceId = msg.trace_id || '';
    const d = msg.data || {};
    const messages = Array.isArray(d.messages) ? d.messages : [];
    const meta = d.meta || {};
    const error = d.error || '';

    console.log('[session] trace_restored:', traceId, messages.length, 'messages',
      error ? '(error: ' + error + ')' : '');

    if (error && messages.length === 0) {
      _bus.emit('ui:error', { text: '无法恢复会话: ' + error });
      return;
    }

    if (messages.length === 0) {
      _bus.emit('ui:error', { text: 'Trace 中没有可恢复的消息: ' + traceId });
      return;
    }

    // Create a new session for the restored trace
    const newSid = createNewSession();
    if (!newSid) {
      _bus.emit('ui:error', { text: '无法创建新会话来展示 Trace 历史 (已达最大会话数)' });
      return;
    }

    // Store messages in messageModel
    messageModel.restoreMessages({ [newSid]: messages });

    // Build a title from the user query
    const userQuery = meta.user_query || '';
    if (sessions[newSid]) {
      sessions[newSid].title = userQuery
        ? (userQuery.length > 60 ? userQuery.slice(0, 60) + '...' : userQuery)
        : 'Trace: ' + traceId.slice(0, 20) + '...';
      sessions[newSid].titleSet = true;
      sessions[newSid].status = 'completed';
    }

    // Render the restored messages
    const el = sessions[newSid].messagesEl;
    restoreSessionMessages(el, messages);

    // Switch to the new session
    switchTo(newSid);
    _persistState();

    _bus.emit('ui:info', {
      text: '已从 Trace 恢复会话 (' + messages.length + ' 条消息)',
    });
  });

  // Handle restoreState from Extension Host (globalState fallback for VS Code restart)
  _bus.on('restoreState', (msg) => {
    // Only restore if we currently have just one fresh empty session
    if (sessionOrder.length !== 1) return;
    const onlySession = sessions[sessionOrder[0]];
    if (!onlySession) return;
    // Check if the only session has any user messages (if so, don't overwrite)
    const area = onlySession.messagesEl;
    const hasContent = area && area.querySelector('.user-message-card');
    if (hasContent) return;

    const state = msg.data;
    if (!state || !Array.isArray(state.sessions) || state.sessions.length === 0) return;

    try {
      // Remove the fresh empty session
      const freshId = sessionOrder[0];
      if (onlySession.messagesEl && onlySession.messagesEl.parentNode) {
        onlySession.messagesEl.parentNode.removeChild(onlySession.messagesEl);
      }
      delete sessions[freshId];
      sessionOrder.length = 0;
      activeSessionId = null;

      // Restore from globalState data
      if (state.sessionMessages) {
        messageModel.restoreMessages(state.sessionMessages);
      }

      for (const meta of state.sessions) {
        if (!meta || !meta.id) continue;
        if (sessionOrder.length >= MAX_SESSIONS) break;

        const el = document.createElement('div');
        el.className = 'assistant-messages';
        el.style.display = 'none';
        el.innerHTML = EMPTY_STATE_HTML;
        dom.getMessagesHost().appendChild(el);

        const sid = meta.id;
        el.addEventListener('scroll', () => {
          const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
          if (sessions[sid]) sessions[sid]._userScrolledUp = scrolledUp;
          if (sid === activeSessionId) {
            dom.setUserScrolledUp(scrolledUp);
            dom.updateStickyHeader();
          }
        });

        sessions[sid] = makeSessionObj(sid, el);
        sessions[sid].title = meta.title || '新会话';
        sessions[sid].titleSet = !!meta.titleSet;
        sessions[sid].status = meta.status || 'idle';
        sessions[sid].createdAt = meta.createdAt || 0;
        sessions[sid].isRunning = false;
        sessions[sid].connState = 'disconnected';
        sessionOrder.push(sid);

        const msgs = messageModel.getMessages(sid);
        if (msgs.length > 0) {
          restoreSessionMessages(el, msgs);
        }
      }

      const targetId = (state.activeSessionId && sessions[state.activeSessionId])
        ? state.activeSessionId
        : sessionOrder[0];
      if (targetId) switchTo(targetId);

      console.log('[session] restored from globalState:', sessionOrder.length, 'sessions');
    } catch (e) {
      console.error('[session] globalState restore failed:', e);
      // Fallback: create a fresh session
      if (sessionOrder.length === 0) {
        const newId = createNewSession();
        if (newId) switchTo(newId);
      }
    }
  });

  _bus.on('newSessionFromHost', () => {
    const id = createNewSession();
    if (id) {
      switchTo(id);
      _sessionCardCollapsed = false;
      sessionCard.classList.remove('collapsed');
    }
  });

  _bus.on('clearHistoryFromHost', () => {
    if (!activeSessionId || !sessions[activeSessionId]) return;
    const area = dom.getMsgArea();
    if (area) area.innerHTML = '';
    _bus.emit('ui:clearSession', { sessionId: activeSessionId });
    dom.showEmptyState();
    sessions[activeSessionId].todoData = [];
    sessions[activeSessionId].fileChangesData = [];
    messageModel.clearSession(activeSessionId);
    _host.send('clearHistory', { sessionId: activeSessionId });
    _persistState();
  });

  _bus.on('closeAllFromHost', () => {
    const ids = sessionOrder.slice();
    ids.forEach((sid) => {
      _host.send('closeSession', { sessionId: sid });
      const s = sessions[sid];
      if (s && s.messagesEl && s.messagesEl.parentNode) s.messagesEl.parentNode.removeChild(s.messagesEl);
      messageModel.removeSession(sid);
      delete sessions[sid];
    });
    sessionOrder.length = 0;
    activeSessionId = null;
    const newId = createNewSession();
    if (newId) switchTo(newId);
    _persistState();
  });

  setInterval(() => {
    if (sessionOrder.length > 1) renderSessionList();
  }, 5000);

  // --- Periodic persistence (every 10s) ---
  setInterval(_persistState, 10000);

  // --- Register activeGetter with messageModel ---
  _bus.emit('messageModel:registerActiveGetter', () => activeSessionId);

  // --- Attempt restore from vscode.getState() ---
  const restored = _tryRestore();
  if (!restored) {
    const firstId = createNewSession();
    if (firstId) switchTo(firstId);
    _vscode.postMessage({ type: 'ready', sessionId: firstId });
  }
}

/**
 * Check if the given sessionId targets a background (non-active) session.
 * Used by main.js to route Extension Host events through withSession.
 */
export function isBackgroundSession(sid) {
  return sid && sid !== activeSessionId && !!sessions[sid];
}

function makeSessionObj(id, el) {
  return {
    id, title: '新会话', titleSet: false, status: 'idle',
    connState: 'disconnected', createdAt: Date.now(), messagesEl: el,
    isRunning: false, modelBox: null, modelRaw: '',
    toolTraceStream: null, toolTraceCount: 0,
    activeToolEls: {},
    taskStartedAt: 0, currentToolName: '',
    pendingConfirm: null, thinkingEl: null,
    _userScrolledUp: false, scrollTop: 0,
    showThinking: true, autoApprove: 'strict',
    todoData: [], fileChangesData: [], _filesExpanded: false,
  };
}

export function createNewSession() {
  if (sessionOrder.length >= MAX_SESSIONS) {
    _bus.emit('ui:error', {
      text: '已达最大并发会话数 (' + MAX_SESSIONS + ')。请先关闭一个会话。',
    });
    return null;
  }
  const id = genId();
  const el = document.createElement('div');
  el.className = 'assistant-messages';
  el.style.display = 'none';
  el.innerHTML = EMPTY_STATE_HTML;
  dom.getMessagesHost().appendChild(el);
  el.addEventListener('scroll', () => {
    const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
    if (sessions[id]) sessions[id]._userScrolledUp = scrolledUp;
    if (id === activeSessionId) {
      dom.setUserScrolledUp(scrolledUp);
      dom.updateStickyHeader();
    }
  });
  sessions[id] = makeSessionObj(id, el);
  sessionOrder.push(id);
  _host.send('newSession', { sessionId: id });
  return id;
}

export function switchTo(targetId) {
  if (targetId === activeSessionId) return;
  if (!sessions[targetId]) return;
  if (activeSessionId && sessions[activeSessionId]) {
    _bus.emit('session:save', { sessionId: activeSessionId, session: sessions[activeSessionId] });
    saveState(activeSessionId);
    sessions[activeSessionId].messagesEl.style.display = 'none';
  }
  activeSessionId = targetId;
  loadState(targetId);
  sessions[targetId].messagesEl.style.display = '';
  dom.setMsgArea(sessions[targetId].messagesEl);
  renderSessionList();

  const realChildren = sessions[targetId].messagesEl.querySelectorAll(':scope > :not(.empty-state)');
  if (realChildren.length > 0) dom.hideEmptyState(); else dom.showEmptyState();
  dom.updateStickyHeader();

  _bus.emit('session:load', { sessionId: targetId, session: sessions[targetId] });
  _bus.emit('ui:sessionSwitched', {
    sessionId: targetId,
    session: sessions[targetId],
    msgArea: sessions[targetId].messagesEl,
  });
}

export function closeSessionById(sid) {
  if (!sessions[sid]) return;
  _host.send('closeSession', { sessionId: sid });
  const s = sessions[sid];
  if (s.messagesEl && s.messagesEl.parentNode) s.messagesEl.parentNode.removeChild(s.messagesEl);
  messageModel.removeSession(sid);
  delete sessions[sid];
  const idx = sessionOrder.indexOf(sid);
  if (idx >= 0) sessionOrder.splice(idx, 1);
  if (sid === activeSessionId) {
    activeSessionId = null;
    if (sessionOrder.length > 0) {
      switchTo(sessionOrder[sessionOrder.length - 1]);
    } else {
      const newId = createNewSession();
      if (newId) switchTo(newId);
    }
  }
  renderSessionList();
  _persistState();
}

function saveState(sid) {
  const s = sessions[sid];
  if (!s) return;
  if (s.messagesEl) {
    s._userScrolledUp = s.messagesEl.scrollHeight - s.messagesEl.scrollTop - s.messagesEl.clientHeight > 60;
    s.scrollTop = s.messagesEl.scrollTop;
  }
}

function loadState(sid) {
  const s = sessions[sid];
  if (!s) return;
  dom.setUserScrolledUp(s._userScrolledUp || false);
}

// ---------------------------------------------------------------------------
// Persistence: vscode.setState / getState
// ---------------------------------------------------------------------------

function _persistState() {
  if (!_vscode) return;
  try {
    const sessionList = sessionOrder.map((sid) => {
      const s = sessions[sid];
      if (!s) return null;
      return {
        id: sid,
        title: s.title || '新会话',
        titleSet: !!s.titleSet,
        status: s.status || 'idle',
        createdAt: s.createdAt || 0,
      };
    }).filter(Boolean);

    const state = {
      _v: 1,  // schema version for future compat
      activeSessionId,
      sessions: sessionList,
      sessionMessages: messageModel.getAllMessages(),
    };
    _vscode.setState(state);

    // Also ask Extension Host to persist to globalState (survives VS Code restart)
    _host.send('persistState', state);
  } catch (e) {
    console.error('[session] persistState error:', e);
  }
}

function _tryRestore() {
  try {
    const state = _vscode.getState();
    if (!state || state._v !== 1 || !Array.isArray(state.sessions) || state.sessions.length === 0) {
      return false;
    }

    // Restore messageModel data first
    if (state.sessionMessages) {
      messageModel.restoreMessages(state.sessionMessages);
    }

    // Rebuild sessions from persisted list
    for (const meta of state.sessions) {
      if (!meta || !meta.id) continue;
      if (sessionOrder.length >= MAX_SESSIONS) break;

      const el = document.createElement('div');
      el.className = 'assistant-messages';
      el.style.display = 'none';
      el.innerHTML = EMPTY_STATE_HTML;
      dom.getMessagesHost().appendChild(el);

      const sid = meta.id;
      el.addEventListener('scroll', () => {
        const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
        if (sessions[sid]) sessions[sid]._userScrolledUp = scrolledUp;
        if (sid === activeSessionId) {
          dom.setUserScrolledUp(scrolledUp);
          dom.updateStickyHeader();
        }
      });

      sessions[sid] = makeSessionObj(sid, el);
      sessions[sid].title = meta.title || '新会话';
      sessions[sid].titleSet = !!meta.titleSet;
      sessions[sid].status = meta.status || 'idle';
      sessions[sid].createdAt = meta.createdAt || 0;
      // Mark restored sessions as not running (they can't be — WS is gone)
      sessions[sid].isRunning = false;
      sessions[sid].connState = 'disconnected';
      sessionOrder.push(sid);

      // Restore messages DOM via restoreRenderer
      const msgs = messageModel.getMessages(sid);
      if (msgs.length > 0) {
        restoreSessionMessages(el, msgs);
      }
    }

    // Switch to the previously active session (or the first one)
    const targetId = (state.activeSessionId && sessions[state.activeSessionId])
      ? state.activeSessionId
      : sessionOrder[0];

    if (targetId) {
      switchTo(targetId);
    }

    // Tell Extension Host we restored (with restore flag — no WS connection needed)
    _vscode.postMessage({ type: 'ready', sessionId: targetId, restore: true });

    return true;
  } catch (e) {
    console.error('[session] restore failed, starting fresh:', e);
    return false;
  }
}

/**
 * Execute fn in the context of a given session.
 * For background sessions, swaps module state before/after via bus events.
 * fn receives (isActive: boolean).
 */
export function withSession(sid, fn) {
  if (!sessions[sid]) return;
  if (sid === activeSessionId) {
    fn(true);
    return;
  }
  // Save active session module state
  if (activeSessionId && sessions[activeSessionId]) {
    _bus.emit('session:save', { sessionId: activeSessionId, session: sessions[activeSessionId] });
  }
  // Swap to target session context
  dom.setMsgArea(sessions[sid].messagesEl);
  dom.setUserScrolledUp(sessions[sid]._userScrolledUp || false);
  _bus.emit('session:load', { sessionId: sid, session: sessions[sid] });

  fn(false);

  // Save target session state
  _bus.emit('session:save', { sessionId: sid, session: sessions[sid] });
  // Restore active session context
  if (activeSessionId && sessions[activeSessionId]) {
    dom.setMsgArea(sessions[activeSessionId].messagesEl);
    dom.setUserScrolledUp(sessions[activeSessionId]._userScrolledUp || false);
    _bus.emit('session:load', { sessionId: activeSessionId, session: sessions[activeSessionId] });
  }
  renderSessionList();
}

function buildSessionItem(sid) {
  const s = sessions[sid];
  if (!s) return null;
  const item = document.createElement('div');
  item.className = 'session-item' + (sid === activeSessionId ? ' active' : '');
  const dotClass = s.isRunning ? 'running'
    : s.status === 'completed' ? 'completed'
    : s.status === 'error' ? 'error'
    : s.connState === 'connecting' ? 'connecting' : 'idle';
  const elapsed = s.isRunning && s.taskStartedAt
    ? fmtElapsed(Date.now() - s.taskStartedAt)
    : s.taskElapsedMs ? fmtElapsed(s.taskElapsedMs) : '';
  item.innerHTML =
    '<span class="session-dot ' + dotClass + '"></span>' +
    '<span class="session-title">' + escHtml(s.title) + '</span>' +
    '<span class="session-time">' + elapsed + '</span>' +
    '<button class="session-close" title="关闭会话">×</button>';
  item.addEventListener('click', (e) => {
    if (e.target.classList.contains('session-close')) {
      e.stopPropagation();
      closeSessionById(sid);
      return;
    }
    switchTo(sid);
  });
  return item;
}

function renderSessionList() {
  const total = sessionOrder.length;
  if (total <= 1) { sessionCard.classList.add('hidden'); return; }
  sessionCard.classList.remove('hidden');
  sessionCardTitle.textContent = 'SESSIONS (' + total + ')';

  const sorted = sessionOrder.slice().sort((a, b) => {
    const sa = sessions[a], sb = sessions[b];
    if (!sa || !sb) return 0;
    if (sa.isRunning !== sb.isRunning) return sb.isRunning ? 1 : -1;
    if (a === activeSessionId) return -1;
    if (b === activeSessionId) return 1;
    return (sb.createdAt || 0) - (sa.createdAt || 0);
  });

  const limit = _sessionExpanded ? sorted.length : SESSION_VISIBLE_COUNT;
  const visible = sorted.slice(0, limit);
  const hiddenCount = sorted.length - visible.length;

  sessionItems.innerHTML = '';
  visible.forEach((sid) => {
    const el = buildSessionItem(sid);
    if (el) sessionItems.appendChild(el);
  });

  if (hiddenCount > 0) {
    sessionShowMore.textContent = '显示更多 (' + hiddenCount + ')';
    sessionShowMore.classList.remove('hidden');
  } else if (_sessionExpanded && sorted.length > SESSION_VISIBLE_COUNT) {
    sessionShowMore.textContent = '收起';
    sessionShowMore.classList.remove('hidden');
  } else {
    sessionShowMore.classList.add('hidden');
  }
}
