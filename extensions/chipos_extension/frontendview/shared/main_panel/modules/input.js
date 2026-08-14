import { truncStr } from '../core/utils.js';
import * as session from './session.js';
import * as mention from './mention.js';
import * as modeSelector from './modeSelector.js';
import * as messageModel from '../core/messageModel.js';

let _bus, _host, _vscode;
let chatInput, btnAction;
let isRunning = false;

// -1 = not browsing history; 0 = newest user message; N = Nth newest.
let historyIndex = -1;
// innerHTML snapshot of whatever the user was drafting when they entered history.
let savedDraftHTML = null;

// ── Slash command autocomplete state ──
const BUILTIN_COMMANDS = [
  { name: 'resume', description: '恢复历史任务会话（直接输入 /resume 弹出历史列表，或 /resume <trace_id> 直接复原）' },
];
let slashItems = [...BUILTIN_COMMANDS];  // cached static_skills + builtins; init with builtins so /resume works before WS connects
let slashQuery = '';
let slashAnchorNode = null;
let slashAnchorOffset = 0;
let slashActiveIndex = -1;
let isSlashOpen = false;
const slashDropdown = document.getElementById('slashCommandDropdown');

export function setRunningUI(running) {
  isRunning = running;
  btnAction.classList.toggle('running', running);
  btnAction.title = running ? '停止任务' : '发送 (Enter)';
}

export function getIsRunning() { return isRunning; }

/** Whether the slash command dropdown is currently open. */
export function isSlashDropdownOpen() { return isSlashOpen; }

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;
  _vscode = deps.vscode;

  chatInput = document.getElementById('chatInput');
  btnAction = document.getElementById('btnAction');

  btnAction.addEventListener('click', () => {
    if (isRunning) {
      _host.send('stop', { sessionId: session.getActiveSessionId() });
    } else {
      sendTask();
    }
  });

  chatInput.addEventListener('keydown', (e) => {
    if (mention.isDropdownOpen()) return;
    if (isSlashOpen) { _onSlashKeyDown(e); return; }

    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendTask();
      return;
    }

    if (e.isComposing) return;

    if (e.key === 'ArrowUp') {
      const sid = session.getActiveSessionId();
      if (!sid) return;
      const history = getUserHistoryDesc(sid);
      if (history.length === 0) return;

      if (historyIndex === -1) {
        if (!isInputEmpty()) return;
        savedDraftHTML = chatInput.innerHTML;
        historyIndex = 0;
        e.preventDefault();
        loadHistoryAt(history, 0);
      } else if (historyIndex < history.length - 1) {
        historyIndex++;
        e.preventDefault();
        loadHistoryAt(history, historyIndex);
      } else {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      if (historyIndex === -1) return;
      const sid = session.getActiveSessionId();
      const history = sid ? getUserHistoryDesc(sid) : [];
      if (historyIndex > 0) {
        historyIndex--;
        e.preventDefault();
        loadHistoryAt(history, historyIndex);
      } else {
        historyIndex = -1;
        e.preventDefault();
        restoreDraft();
      }
      return;
    }
  });

  chatInput.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 140) + 'px';
    _onInputSlash();
  });

  document.addEventListener('click', _onSlashDocumentClick);

  chatInput.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    if (document.execCommand('insertText', false, text)) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  });

  _bus.on('taskStarted', (msg) => {
    const sid = msg.sessionId || session.getActiveSessionId();
    const s = session.getSession(sid);
    if (!s) return;
    s.isRunning = true;
    s.status = 'running';
    isRunning = true;
    if (!msg._isBackground) setRunningUI(true);
  });

  _bus.on('taskStopped', (msg) => {
    const sid = msg.sessionId || session.getActiveSessionId();
    const s = session.getSession(sid);
    if (!s) return;
    s.isRunning = false;
    s.status = 'idle';
    isRunning = false;
    if (!msg._isBackground) setRunningUI(false);
  });

  _bus.on('taskComplete', (msg) => {
    const sid = msg.sessionId || session.getActiveSessionId();
    const s = session.getSession(sid);
    if (!s) return;
    const tc = msg.data || msg;
    const isErr = tc.status === 'error';
    s.isRunning = false;
    s.status = isErr ? 'error' : 'completed';
    isRunning = false;
    if (!msg._isBackground) setRunningUI(false);
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.isRunning = isRunning;
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    isRunning = s.isRunning || false;
  });

  _bus.on('ui:sessionSwitched', (data) => {
    const s = data.session;
    if (!s) return;
    setRunningUI(s.isRunning || false);
    if (historyIndex !== -1) restoreDraft();
    resetHistoryNav();
  });

  // Cache static skills for slash command autocomplete
  _bus.on('skillTreeData', (msg) => {
    const data = msg.data || msg;
    if (data && data.static_skills) {
      loadSlashItems(data.static_skills);
    }
  });
}

function getUserHistoryDesc(sid) {
  const msgs = messageModel.getMessages(sid);
  const out = [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m && m.role === 'user' && m.type === 'text') {
      out.push({ text: m.content || '', contextFiles: m.contextFiles || [] });
    }
  }
  return out;
}

function isInputEmpty() {
  if (!chatInput) return true;
  if (chatInput.querySelector('.mention-chip')) return false;
  return (chatInput.innerText || '').trim() === '';
}

function loadHistoryAt(history, idx) {
  const entry = history[idx];
  if (!entry) return;
  mention.loadRecallContent(entry.text, entry.contextFiles);
}

function restoreDraft() {
  chatInput.innerHTML = savedDraftHTML || '';
  savedDraftHTML = null;
  const range = document.createRange();
  range.selectNodeContents(chatInput);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
}

function resetHistoryNav() {
  historyIndex = -1;
  savedDraftHTML = null;
}

// ── Slash command autocomplete ──────────────────────────────────────────

/** Cache static skills from skillTreeData; called on init + when data arrives.
 *  Built-in commands take priority; static skills with duplicate names are skipped. */
export function loadSlashItems(staticSkills) {
  const seen = new Set(BUILTIN_COMMANDS.map(function (c) { return c.name; }));
  const filtered = (staticSkills || []).filter(function (s) { return !seen.has(s.name); });
  slashItems = [...BUILTIN_COMMANDS, ...filtered];
}

/** Filtered items matching the current query. */
function _getFilteredItems() {
  if (!slashQuery) return slashItems;
  const q = slashQuery.toLowerCase();
  return slashItems.filter(function (s) {
    return s.name.toLowerCase().indexOf(q) !== -1;
  });
}

function _onInputSlash() {
  if (mention.isDropdownOpen()) return;

  var sel = window.getSelection();
  if (!sel.rangeCount) { _closeSlash(); return; }

  var range = sel.getRangeAt(0);
  var node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) { _closeSlash(); return; }

  var text = node.textContent;
  var offset = range.startOffset;
  var before = text.slice(0, offset);

  // / at line start or after whitespace
  var match = before.match(/(^|[\s\n])\/([^\s]*)$/);
  if (!match) { _closeSlash(); return; }

  // Additionally require the overall input begins with /
  var fullText = (chatInput.textContent || '').replace(/^\s+/, '');
  if (!fullText.startsWith('/')) { _closeSlash(); return; }

  slashQuery = match[2];
  slashAnchorNode = node;
  slashAnchorOffset = match.index + match[1].length;

  isSlashOpen = true;
  slashActiveIndex = 0;
  _renderSlashDropdown();
}

function _renderSlashDropdown() {
  if (!slashDropdown) return;

  var items = _getFilteredItems();

  if (items.length === 0) {
    slashDropdown.innerHTML = '<div class="slash-dropdown-empty">无匹配命令</div>';
    slashDropdown.classList.remove('hidden');
    return;
  }

  var html = '<div class="slash-dropdown-header">命令</div>';
  items.forEach(function (item, i) {
    var cls = i === slashActiveIndex ? 'slash-dropdown-item active' : 'slash-dropdown-item';
    var matchName = item.name;
    var matchDesc = item.description || '';
    // Bold the matching portion
    if (slashQuery) {
      var idx = matchName.toLowerCase().indexOf(slashQuery.toLowerCase());
      if (idx !== -1) {
        matchName = escHtml(matchName.slice(0, idx))
          + '<b>' + escHtml(matchName.slice(idx, idx + slashQuery.length)) + '</b>'
          + escHtml(matchName.slice(idx + slashQuery.length));
      }
    }
    html += '<div class="' + cls + '" data-idx="' + i + '">'
      + '<span class="slash-item-name">/' + matchName + '</span>'
      + (matchDesc ? '<span class="slash-item-desc">' + escHtml(matchDesc) + '</span>' : '')
      + '</div>';
  });

  slashDropdown.innerHTML = html;
  slashDropdown.classList.remove('hidden');

  // Attach events
  slashDropdown.querySelectorAll('.slash-dropdown-item').forEach(function (el) {
    el.addEventListener('mousedown', function (e) {
      e.preventDefault();
      _selectSlashItem(parseInt(el.dataset.idx, 10));
    });
    el.addEventListener('mouseenter', function () {
      slashActiveIndex = parseInt(el.dataset.idx, 10);
      slashDropdown.querySelectorAll('.slash-dropdown-item').forEach(
        function (d, i) { d.classList.toggle('active', i === slashActiveIndex); }
      );
    });
  });

  var activeEl = slashDropdown.querySelector('.slash-dropdown-item.active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
}

function _selectSlashItem(idx) {
  var items = _getFilteredItems();
  if (idx < 0 || idx >= items.length) return;
  var item = items[idx];

  // Replace /<query> text with /<skill_name> in the input
  _replaceSlashText(item.name);
  _closeSlash();

  // Focus back to input
  chatInput.focus();
}

/** Replace the /query portion of the text node with the selected skill name. */
function _replaceSlashText(skillName) {
  if (!slashAnchorNode || !slashAnchorNode.parentNode) return;

  var sel = window.getSelection();
  var text = slashAnchorNode.textContent;
  var insertText = '/' + skillName + ' ';

  // slashAnchorOffset is the start of '/' in the text node
  var before = text.slice(0, slashAnchorOffset);
  var afterMatchLen = 1 + slashQuery.length; // '/' + query
  var after = text.slice(slashAnchorOffset + afterMatchLen);
  slashAnchorNode.textContent = before + insertText + after;

  try {
    var range = document.createRange();
    var newCursor = slashAnchorOffset + insertText.length;
    range.setStart(slashAnchorNode, newCursor);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch (_) { /* node may have changed */ }
}

function _closeSlash() {
  isSlashOpen = false;
  slashActiveIndex = -1;
  slashQuery = '';
  slashAnchorNode = null;
  slashAnchorOffset = 0;
  if (slashDropdown) {
    slashDropdown.classList.add('hidden');
    slashDropdown.innerHTML = '';
  }
}

function _onSlashKeyDown(e) {
  if (!isSlashOpen) return;

  var items = _getFilteredItems();

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    slashActiveIndex = Math.min(slashActiveIndex + 1, items.length - 1);
    _renderSlashDropdown();
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    slashActiveIndex = Math.max(slashActiveIndex - 1, 0);
    _renderSlashDropdown();
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && items.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    _selectSlashItem(slashActiveIndex);
    return;
  }
  if (e.key === 'Tab' && items.length > 0) {
    e.preventDefault();
    _selectSlashItem(slashActiveIndex);
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    _closeSlash();
    return;
  }
  // Let printable characters through so the user can refine the query;
  // _onInputSlash will re-filter.  Block other navigation keys.
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return;  // printable — allow through
  }
  // Block ArrowLeft/ArrowRight/Home/End/etc. while dropdown is open
  if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' ||
      e.key === 'PageUp' || e.key === 'PageDown') {
    e.preventDefault();
  }
}

function _onSlashDocumentClick(e) {
  if (!isSlashOpen) return;
  if (!slashDropdown.contains(e.target) && !chatInput.contains(e.target)) {
    _closeSlash();
  }
}

function escHtml(s) {
  var d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function sendTask() {
  const { query, contextFiles } = mention.serializeInput();
  const sid = session.getActiveSessionId();
  if (!query || !sid) return;

  // ── /resume slash command ──
  // /resume            → pop up the history session picker (.coderust/history.jsonl)
  // /resume <trace_id> → resume directly by trace_id (e.g. /resume t_1234567890_abcdef12)
  var trimmed = query.trim();
  if (trimmed === '/resume') {
    _host.send('showSessionHistory', {});
    mention.clearInput();
    resetHistoryNav();
    return;
  }
  var resumeMatch = trimmed.match(/^\/resume\s+(t_\S+)$/);
  if (resumeMatch) {
    var traceId = resumeMatch[1];
    _host.send('resumeByTrace', { sessionId: sid, traceId: traceId });
    mention.clearInput();
    resetHistoryNav();
    return;
  }

  _bus.emit('ui:userMessage', { text: query, contextFiles });

  const s = session.getSession(sid);
  if (s && !s.titleSet) {
    s.title = truncStr(query, 30);
    s.titleSet = true;
  }

  _host.send('sendTask', { sessionId: sid, query, contextFiles, mode: modeSelector.getMode() });
  mention.clearInput();
  resetHistoryNav();
}
