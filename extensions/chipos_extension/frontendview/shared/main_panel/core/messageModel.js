/**
 * Session message data model — collects messages via eventBus (sidecar pattern).
 * Does NOT modify messageRenderer or any existing rendering logic.
 *
 * Each message is a plain serializable object stored per-session.
 * Used for persistence (vscode.setState) and restore (restoreRenderer).
 */

let _bus;

/** @type {Map<string, Array<object>>} sessionId → messages */
const _messages = new Map();

/** Max messages kept per session to bound storage size */
const MAX_MESSAGES_PER_SESSION = 200;

let _msgCounter = 0;

function nextId() {
  return 'm_' + Date.now() + '_' + (++_msgCounter);
}

function push(sessionId, msg) {
  if (!sessionId) return;
  let arr = _messages.get(sessionId);
  if (!arr) {
    arr = [];
    _messages.set(sessionId, arr);
  }
  arr.push(msg);
  if (arr.length > MAX_MESSAGES_PER_SESSION) {
    arr.splice(0, arr.length - MAX_MESSAGES_PER_SESSION);
  }
}

/**
 * Resolve the sessionId from a bus message.
 * Many events carry sessionId at top level; some don't (use active session).
 */
function resolveSessionId(msg, getActiveSessionId) {
  return (msg && msg.sessionId) || (getActiveSessionId ? getActiveSessionId() : null);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function init(deps) {
  _bus = deps.bus;

  // We need session module to resolve active session for events without sessionId.
  // Import lazily to avoid circular deps — session.js imports utils.js, not messageModel.
  let _getActiveSessionId = null;
  function getActive() {
    if (!_getActiveSessionId) {
      // Deferred: session module will have been initialized by the time events fire.
      try {
        // We can't statically import session.js (circular risk), so we rely on
        // the bus event carrying sessionId. For events that don't, we fall back
        // to null (skip recording) — this is safe because user messages and
        // task events always carry sessionId.
      } catch (_) { /* ignore */ }
    }
    return _getActiveSessionId ? _getActiveSessionId() : null;
  }

  // Allow session module to register its getter after init.
  _bus.on('messageModel:registerActiveGetter', (fn) => {
    _getActiveSessionId = fn;
  });

  // --- User message ---
  _bus.on('ui:userMessage', (data) => {
    const sid = resolveSessionId(data, getActive);
    if (!sid) return;
    push(sid, {
      id: nextId(), role: 'user', type: 'text',
      content: data.text || '',
      contextFiles: Array.isArray(data.contextFiles) ? data.contextFiles : [],
      timestamp: Date.now(),
    });
  });

  // --- Model output (accumulate deltas, finalize on modelTurnEnd / taskComplete) ---
  let _pendingModelRaw = {};  // sessionId → accumulated raw string

  _bus.on('modelOutput', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    const mo = msg.data || msg;
    if (mo.content) {
      if (mo.is_delta) {
        _pendingModelRaw[sid] = (_pendingModelRaw[sid] || '') + mo.content;
      } else {
        _pendingModelRaw[sid] = mo.content;
      }
    }
  });

  _bus.on('chat', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    const content = (msg.data || msg).content || '';
    if (content) {
      _pendingModelRaw[sid] = content;
    }
    flushModel(sid);
  });

  _bus.on('modelTurnEnd', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    flushModel(sid);
  });

  _bus.on('taskComplete', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    flushModel(sid);
  });

  function flushModel(sid) {
    const raw = _pendingModelRaw[sid];
    if (raw && raw.trim()) {
      push(sid, {
        id: nextId(), role: 'assistant', type: 'text',
        content: raw, timestamp: Date.now(),
      });
    }
    delete _pendingModelRaw[sid];
  }

  // --- Tool calls (summary only, not full content) ---
  _bus.on('toolStart', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    const d = msg.data || msg;
    push(sid, {
      id: nextId(), role: 'tool', type: 'tool_start',
      content: d.summary || d.tool_name || 'tool',
      timestamp: Date.now(),
      metadata: { tool_name: d.tool_name, tool_id: d.tool_id },
    });
  });

  _bus.on('toolResult', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    const d = msg.data || msg;
    const summary = d.summary || (typeof d.content === 'string' ? d.content.slice(0, 120) : '');
    push(sid, {
      id: nextId(), role: 'tool', type: 'tool_result',
      content: summary,
      timestamp: Date.now(),
      metadata: {
        tool_name: d.tool_name, tool_id: d.tool_id,
        is_error: !!d.is_error,
      },
    });
  });

  // --- Error ---
  _bus.on('error', (msg) => {
    const sid = resolveSessionId(msg, getActive);
    if (!sid) return;
    const d = msg.data || msg;
    push(sid, {
      id: nextId(), role: 'system', type: 'error',
      content: (typeof d === 'object' ? d.message : d) || 'unknown error',
      timestamp: Date.now(),
    });
  });
}

// ---------------------------------------------------------------------------
// Getters for persistence
// ---------------------------------------------------------------------------

/** Get serializable messages for a session */
export function getMessages(sessionId) {
  return _messages.get(sessionId) || [];
}

/** Get all session messages as a plain object { sessionId: Message[] } */
export function getAllMessages() {
  const result = {};
  for (const [sid, msgs] of _messages) {
    result[sid] = msgs;
  }
  return result;
}

/** Restore messages from persisted state (called during init) */
export function restoreMessages(sessionMessages) {
  if (!sessionMessages || typeof sessionMessages !== 'object') return;
  for (const [sid, msgs] of Object.entries(sessionMessages)) {
    if (Array.isArray(msgs)) {
      _messages.set(sid, msgs);
    }
  }
}

/** Remove messages for a closed session */
export function removeSession(sessionId) {
  _messages.delete(sessionId);
}

/** Clear all messages (e.g. on clearHistory) */
export function clearSession(sessionId) {
  _messages.set(sessionId, []);
}
