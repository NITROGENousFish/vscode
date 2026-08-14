import { escHtml, fmtElapsed } from '../core/utils.js';
import { getActiveSessionId, getSession as _getSession } from './session.js';

let _bus, _vscode;
let execStrip, execText, execTodoSection, execTodoHeader, execTodoSummary, execTodoBody;
let execFilesSection, execFilesHeader, execFilesSummary, execFilesBody;
let execFilesReviewBtn, execFilesUndoBtn, execFilesShowMore;
let taskStartedAt = 0;
let taskElapsedMs = 0;
let execTimerHandle = 0;
let currentToolName = '';
let fileChangesData = [];
let _filesExpanded = false;
let _todoFrozen = false;       // freeze todo events after task ends (prevent stale WS arrivals)
let _snapshotEmitted = false;  // prevent duplicate snapshot cards per task
let _isPaused = false;         // pipeline paused (abort) — keep TodoList visible
const MAX_FILES_VISIBLE = 8;

const FILE_ICON_MAP = {
  sv: 'SV', v: 'V', vh: 'V', vhd: 'V',
  md: 'M', txt: 'T', ts: 'TS', tsx: 'TX',
  js: 'JS', jsx: 'JX', py: 'PY', css: '#',
  scss: '#', html: '<>', json: '{}', yaml: 'Y', yml: 'Y',
  sh: '$', bash: '$', zsh: '$',
  hex: 'HX', bin: 'BN', f: 'F', tcl: 'TC',
  c: 'C', cpp: 'C+', h: 'H', hpp: 'H',
  go: 'GO', rs: 'RS', java: 'JA',
  xml: '<>', toml: 'TM', ini: 'IN', cfg: 'CF',
  log: 'LG', csv: 'CS', sql: 'SQ',
};

function _fileIconClass(filename) {
  const dot = filename.lastIndexOf('.');
  const ext = dot > 0 ? filename.substring(dot + 1).toLowerCase() : '';
  return FILE_ICON_MAP[ext] ? 'ficon-' + ext : 'ficon-default';
}

function _fileIconLabel(filename) {
  const dot = filename.lastIndexOf('.');
  const ext = dot > 0 ? filename.substring(dot + 1).toLowerCase() : '';
  return FILE_ICON_MAP[ext] || ext.substring(0, 2).toUpperCase() || '?';
}

function _basename(filepath) {
  const slash = filepath.lastIndexOf('/');
  return slash >= 0 ? filepath.substring(slash + 1) : filepath;
}

export function init(deps) {
  _bus = deps.bus;
  _vscode = deps.vscode;

  execStrip = document.getElementById('executionStrip');
  execText = document.getElementById('execText');
  execTodoSection = document.getElementById('execTodoSection');
  execTodoHeader = document.getElementById('execTodoHeader');
  execTodoSummary = document.getElementById('execTodoSummary');
  execTodoBody = document.getElementById('execTodoBody');
  execFilesSection = document.getElementById('execFilesSection');
  execFilesHeader = document.getElementById('execFilesHeader');
  execFilesSummary = document.getElementById('execFilesSummary');
  execFilesBody = document.getElementById('execFilesBody');
  execFilesReviewBtn = document.getElementById('execFilesReviewBtn');
  execFilesUndoBtn = document.getElementById('execFilesUndoBtn');
  execFilesShowMore = document.getElementById('execFilesShowMore');
  const execFilesClearBtn = document.getElementById('execFilesClearBtn');

  if (execTodoHeader) execTodoHeader.addEventListener('click', () => execStrip.classList.toggle('todo-collapsed'));
  if (execFilesHeader) execFilesHeader.addEventListener('click', () => execStrip.classList.toggle('files-collapsed'));
  if (execFilesShowMore) {
    execFilesShowMore.addEventListener('click', (e) => {
      e.stopPropagation();
      _filesExpanded = true;
      renderFileChangesFromData(fileChangesData);
    });
  }
  if (execFilesReviewBtn) {
    execFilesReviewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileChangesData.forEach((f) => _vscode.postMessage({ type: 'openGitDiff', path: f.path }));
    });
  }
  if (execFilesUndoBtn) {
    execFilesUndoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!fileChangesData.length) return;
      _vscode.postMessage({ type: 'undoAllFileChanges', sessionId: getActiveSessionId() });
    });
  }
  if (execFilesClearBtn) {
    execFilesClearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!fileChangesData.length) return;
      _vscode.postMessage({ type: 'clearFileChanges', sessionId: getActiveSessionId() });
    });
  }

  _bus.on('taskStarted', (msg) => {
    _todoFrozen = false;
    _snapshotEmitted = false;
    _isPaused = false;
    if (!msg._isBackground) {
      execFilesSection.classList.add('hidden');
      renderTodosFromData([]);
      showExecStrip();
    }
    const sid = msg.sessionId || getActiveSessionId();
    const s = sid ? _getSession(sid) : null;
    if (s) s.todoData = [];
  });

  _bus.on('taskStopped', (msg) => {
    if (!msg._isBackground) {
      emitTodoSnapshot(true);
      completeExecStrip('stopped');
    }
  });

  _bus.on('taskComplete', (msg) => {
    if (!msg._isBackground) {
      const tc = msg.data || msg;
      const isErr = tc.status === 'error';
      const isPaused = tc.paused === true;
      if (isPaused) {
        // 暂停模式：TodoList 保留不清空，exec strip 显示"已暂停"
        _todoFrozen = true;
        _isPaused = true;
        const sid = msg.sessionId || getActiveSessionId();
        const s = sid ? _getSession(sid) : null;
        if (s) s._isPaused = true;
        completeExecStrip('paused');
      } else {
        emitTodoSnapshot(false);
        completeExecStrip(isErr ? 'error' : 'done');
      }
    }
  });

  _bus.on('todo', (msg) => {
    if (_todoFrozen) return;
    const sid = msg.sessionId;
    const s = sid ? _getSession(sid) : null;
    const todos = (msg.data && msg.data.todos) || (msg.todos) || [];
    if (s) s.todoData = todos;
    if (!msg._isBackground) renderTodosFromData(todos);
  });

  _bus.on('fileChanges', (msg) => {
    const sid = msg.sessionId;
    const s = sid ? _getSession(sid) : null;
    const files = (msg.data && msg.data.files) || [];
    if (s) s.fileChangesData = files;
    if (!msg._isBackground) renderFileChangesFromData(files);
  });

  _bus.on('status', (msg) => {
    const d = msg.data || msg;
    if (d.tool_name) {
      currentToolName = d.tool_name;
      if (!msg._isBackground) updateExecText();
    }
  });

  _bus.on('ui:toolNameChanged', (data) => {
    currentToolName = data.name || '';
    updateExecText();
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.taskStartedAt = taskStartedAt;
    s.taskElapsedMs = taskElapsedMs;
    s.currentToolName = currentToolName;
    s.fileChangesData = fileChangesData;
    s._filesExpanded = _filesExpanded;
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    taskStartedAt = s.taskStartedAt || 0;
    taskElapsedMs = s.taskElapsedMs || 0;
    currentToolName = s.currentToolName || '';
    fileChangesData = s.fileChangesData || [];
    _filesExpanded = s._filesExpanded || false;
    _todoFrozen = false;
    _snapshotEmitted = false;
  });

  _bus.on('ui:sessionSwitched', (data) => {
    const s = data.session;
    if (!s) return;
    applyExecUI(s);
    renderTodosFromData(s.todoData || []);
    renderFileChangesFromData(s.fileChangesData || []);
  });

  _bus.on('ui:clearSession', () => {
    hideExecStrip();
    fileChangesData = [];
    _filesExpanded = false;
    _todoFrozen = false;
    _snapshotEmitted = false;
    _isPaused = false;
  });
}

function applyExecUI(s) {
  if (s.isRunning) {
    execStrip.classList.remove('hidden', 'done', 'error');
    execStrip.classList.add('active');
    taskStartedAt = s.taskStartedAt || Date.now();
    startExecTimer();
    updateExecText();
  } else if (s._isPaused) {
    execStrip.classList.remove('hidden', 'active', 'error');
    execStrip.classList.add('done');
    execText.textContent = '已暂停 — 可在对话框输入继续';
    _isPaused = true;
    _todoFrozen = true;
    stopExecTimer();
  } else if (s.status === 'completed') {
    execStrip.classList.remove('hidden', 'active', 'error');
    execStrip.classList.add('done');
    const savedElapsed = s.taskElapsedMs || (s.taskStartedAt ? Date.now() - s.taskStartedAt : 0);
    execText.textContent = '执行完成  耗时 ' + fmtElapsed(savedElapsed);
    stopExecTimer();
  } else if (s.status === 'error') {
    execStrip.classList.remove('hidden', 'active', 'done');
    execStrip.classList.add('error');
    const savedElapsed = s.taskElapsedMs || 0;
    execText.textContent = '执行出错' + (savedElapsed ? '  耗时 ' + fmtElapsed(savedElapsed) : '');
    stopExecTimer();
  } else {
    execStrip.classList.add('hidden');
    execStrip.classList.remove('active', 'done', 'error');
    stopExecTimer();
  }
}

function showExecStrip() {
  execStrip.classList.remove('hidden', 'done', 'error');
  execStrip.classList.add('active');
  taskStartedAt = Date.now();
  startExecTimer();
}

function hideExecStrip() {
  execStrip.classList.add('hidden');
  execStrip.classList.remove('active', 'done', 'error');
  stopExecTimer();
}

function startExecTimer() {
  stopExecTimer();
  execTimerHandle = setInterval(() => updateExecText(), 1200);
}

function stopExecTimer() {
  if (execTimerHandle) { clearInterval(execTimerHandle); execTimerHandle = 0; }
}

function updateExecText() {
  const elapsed = fmtElapsed(Date.now() - taskStartedAt);
  let parts = '执行中  已耗时 ' + elapsed;
  if (currentToolName) parts += ' · 正在调用 ' + currentToolName;
  execText.textContent = parts;
}

function emitTodoSnapshot(wasCancelled) {
  if (_snapshotEmitted) return;
  _snapshotEmitted = true;
  _todoFrozen = true;
  const sid = getActiveSessionId();
  const s = sid ? _getSession(sid) : null;
  const todos = s ? (s.todoData || []) : [];
  if (todos.length > 0) {
    _bus.emit('ui:todoSnapshot', { todos: [...todos], wasCancelled });
  }
  renderTodosFromData([]);
  if (s) s.todoData = [];
}

function completeExecStrip(status) {
  stopExecTimer();
  taskElapsedMs = taskStartedAt ? Date.now() - taskStartedAt : 0;
  if (status === 'paused') {
    execStrip.classList.remove('active');
    execStrip.classList.add('done');
    execText.textContent = '已暂停 — 可在对话框输入继续  耗时 ' + fmtElapsed(taskElapsedMs);
    return;
  }
  execStrip.classList.remove('active');
  execStrip.classList.add(status === 'error' ? 'error' : 'done');
  execText.textContent = (status === 'error' ? '执行出错' : status === 'stopped' ? '已停止' : '执行完成') + '  耗时 ' + fmtElapsed(taskElapsedMs);
}

function renderTodosFromData(todos) {
  if (!execTodoSection) return;
  if (!todos || !todos.length) { execTodoSection.classList.add('hidden'); return; }
  execStrip.classList.remove('hidden');
  execTodoSection.classList.remove('hidden');
  let done = 0;
  let html = '';
  todos.forEach((t) => {
    const st = t.status || t.task_status || 'pending';
    const label = t.content || t.task_des || t.id || t.task_id || '';
    const isDone = st === 'completed' || st === 'cancelled' || st === 'done';
    const isCurrent = st === 'in_progress';
    if (isDone) done++;
    const cls = isDone ? 'done' : isCurrent ? 'current' : '';
    const icon = isDone ? '\u2713' : isCurrent ? '\u25b6' : '\u25cb';
    html += '<div class="todo-strip-item ' + cls + '"><span class="todo-icon">' + icon + '</span><span class="todo-strip-item-text">' + escHtml(label) + '</span></div>';
  });
  execTodoBody.innerHTML = html;
  execTodoSummary.textContent = done + ' / ' + todos.length + ' To-dos';
}

function renderFileChangesFromData(files) {
  fileChangesData = files || [];
  if (!execFilesSection) return;
  if (!fileChangesData.length) { execFilesSection.classList.add('hidden'); return; }
  execStrip.classList.remove('hidden');
  execFilesSection.classList.remove('hidden');
  if (execFilesSummary) execFilesSummary.textContent = fileChangesData.length + ' Files';
  const visibleFiles = _filesExpanded ? fileChangesData : fileChangesData.slice(0, MAX_FILES_VISIBLE);
  let html = '';
  visibleFiles.forEach((f) => {
    const name = _basename(f.path);
    const iconCls = _fileIconClass(name);
    const iconLbl = _fileIconLabel(name);
    const badge = f.action === 'created' ? 'U' : 'M';
    const badgeCls = f.action === 'created' ? 'badge-created' : 'badge-modified';
    let statsHtml = '<span class="stat-add">+' + f.additions + '</span>';
    if (f.deletions > 0) statsHtml += '<span class="stat-del">-' + f.deletions + '</span>';
    html += '<div class="file-changes-item" data-path="' + escHtml(f.path) + '"><span class="file-changes-icon ' + iconCls + '">' + iconLbl + '</span><span class="file-changes-badge ' + badgeCls + '">' + badge + '</span><span class="file-changes-name" title="' + escHtml(f.path) + '">' + escHtml(name) + '</span><span class="file-changes-stats">' + statsHtml + '</span></div>';
  });
  if (execFilesBody) execFilesBody.innerHTML = html;
  if (execFilesShowMore) {
    if (fileChangesData.length > MAX_FILES_VISIBLE && !_filesExpanded) {
      execFilesShowMore.classList.remove('hidden');
      execFilesShowMore.textContent = 'Show ' + (fileChangesData.length - MAX_FILES_VISIBLE) + ' more';
    } else {
      execFilesShowMore.classList.add('hidden');
    }
  }
  if (execFilesBody) {
    execFilesBody.querySelectorAll('.file-changes-item').forEach((el) => {
      el.addEventListener('click', () => {
        const p = el.getAttribute('data-path');
        if (p) _vscode.postMessage({ type: 'openGitDiff', path: p });
      });
    });
  }
}
