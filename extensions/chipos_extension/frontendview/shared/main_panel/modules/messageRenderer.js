import { marked } from 'marked';
import { escHtml, truncStr } from '../core/utils.js';
import { insertEl, scrollBottom, getMsgArea } from './dom.js';

const FILE_REF_RE = /\[(file|folder):([^\]]+)\]/g;
const SNIPPET_REF_RE = /\[snippet:([^\]]+):L(\d+)-(\d+)\]/g;

marked.setOptions({ breaks: true, gfm: true });

let _bus;
let modelBox = null;
let modelRaw = '';
let thinkingRaw = '';
let thinkingEl = null;
let thinkingBlockEl = null;
let showThinkingPref = true;

const RENDER_INTERVAL = 100;
let _renderTimer = null;
let _thinkingRenderTimer = null;

export function getModelBox() { return modelBox; }
export function getModelRaw() { return modelRaw; }

export function init(deps) {
  _bus = deps.bus;

  _bus.on('ui:userMessage', (data) => {
    addUserMessage(data.text);
  });

  _bus.on('modelOutput', (msg) => {
    const mo = msg.data || msg;
    hideThinking();
    if (mo.thinking) {
      appendThinkingContent(mo.thinking, mo.thinking_is_delta);
    }
    if (mo.content) {
      // First chunk of real model content arriving means the thinking
      // phase is over for this turn. Stop the in-block spinner and
      // collapse the thinking block here so the user doesn't have to
      // wait for taskComplete (issue #51 comment 4).
      finalizeThinkingBlock();
      appendModelOutput(mo.content, mo.is_delta);
    }
  });

  _bus.on('chat', (msg) => {
    hideThinking();
    finalizeModelOutput((msg.data || msg).content || '');
  });

  _bus.on('roundStart', (msg) => {
    hideThinking();
    resetModelBox();
    const rd = ((msg.data || msg).round);
    showThinking('模型推理中 (step ' + (rd || '?') + ')...');
  });

  _bus.on('status', (msg) => {
    const d = msg.data || msg;
    if (d.level === 'thinking') showThinking(d.text || '');
  });

  _bus.on('taskStarted', () => {
    resetModelBox();
    showThinking('模型推理中...');
  });

  _bus.on('taskStopped', () => {
    hideThinking();
    finalizeModelOutput('');
  });

  _bus.on('taskComplete', (msg) => {
    hideThinking();
    finalizeModelOutput('');
    const tc = msg.data || msg;
    if (tc.status === 'error' && tc.message) addError(tc.message);
  });

  _bus.on('error', (msg) => {
    const d = msg.data || msg;
    addError((typeof d === 'object' ? d.message : d) || '未知错误');
  });

  _bus.on('ui:error', (data) => {
    addError(data.text || '未知错误');
  });

  _bus.on('modelTurnEnd', () => {
    if (modelBox && modelRaw.trim()) {
      if (_renderTimer) { clearTimeout(_renderTimer); _renderTimer = null; }
      const body = modelBox.querySelector('.model-output-text');
      if (body) {
        body.innerHTML = '<div class="markdown-body">' + renderMarkdown(modelRaw) + '</div>';
      }
    }
    // A model turn ending also implies the in-block thinking spinner
    // should stop and the block should auto-collapse, even if
    // taskComplete / taskStopped haven't fired yet (e.g., between
    // turns of a multi-turn tool-use loop). Issue #51 comment 4.
    finalizeThinkingBlock();
  });

  _bus.on('ui:resetModelBox', () => {
    resetModelBox();
  });

  _bus.on('ui:hideThinking', () => {
    hideThinking();
  });

  _bus.on('ui:thinkingPrefChanged', (data) => {
    showThinkingPref = data.value;
    const area = getMsgArea();
    if (area) {
      const el = area.querySelector('.thinking-status-line');
      if (el) el.classList.toggle('thinking-hidden', !showThinkingPref);
    }
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.modelBox = modelBox;
    s.modelRaw = modelRaw;
    s.thinkingRaw = thinkingRaw;
    s.thinkingEl = thinkingEl;
    s.thinkingBlockEl = thinkingBlockEl;
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    modelBox = s.modelBox || null;
    modelRaw = s.modelRaw || '';
    thinkingRaw = s.thinkingRaw || '';
    thinkingEl = s.thinkingEl || null;
    thinkingBlockEl = s.thinkingBlockEl || null;
    showThinkingPref = s.showThinking ?? true;
  });

  _bus.on('ui:sessionSwitched', () => {
    // session:load already restored state; nothing extra needed
  });

  _bus.on('ui:clearSession', () => {
    modelBox = null;
    modelRaw = '';
    thinkingRaw = '';
    thinkingEl = null;
    thinkingBlockEl = null;
  });

  _bus.on('ui:todoSnapshot', (data) => {
    const { todos, wasCancelled } = data;
    if (!todos || !todos.length) return;
    const el = buildTodoSnapshotCard(todos, wasCancelled);
    if (!el) return;
    insertEl(el);
    scrollBottom();
  });
}

function renderMarkdown(text) {
  if (!text) return '';
  try {
    return marked.parse(text);
  } catch (e) {
    return '<p>' + escHtml(text) + '</p>';
  }
}

export { renderMarkdown };

function renderTextWithChips(text) {
  const ALL_REF_RE = /\[(file|folder):([^\]]+)\]|\[snippet:([^\]]+):L(\d+)-(\d+)\]/g;
  let result = '';
  let lastIndex = 0;
  let match;

  ALL_REF_RE.lastIndex = 0;
  while ((match = ALL_REF_RE.exec(text)) !== null) {
    result += escHtml(text.slice(lastIndex, match.index));

    if (match[1]) {
      const type = match[1];
      const filePath = match[2];
      const name = filePath.split('/').pop();
      const icon = type === 'folder' ? '📁' : '📄';
      result +=
        `<span class="msg-mention-chip" data-path="${escHtml(filePath)}" data-type="${type}" title="${escHtml(filePath)}">` +
        `<span class="chip-icon">${icon}</span>` +
        `<span class="chip-name">${escHtml(name)}</span>` +
        `</span>`;
    } else {
      const filePath = match[3];
      const startLine = match[4];
      const endLine = match[5];
      const name = filePath.split('/').pop();
      result +=
        `<span class="msg-snippet-block" data-path="${escHtml(filePath)}" data-start="${startLine}" data-end="${endLine}" title="${escHtml(filePath)}">` +
        `<span class="msg-snippet-header">` +
        `<span class="chip-icon">📋</span>` +
        `<span class="chip-name">${escHtml(name)} : ${startLine}-${endLine}</span>` +
        `</span></span>`;
    }
    lastIndex = match.index + match[0].length;
  }
  result += escHtml(text.slice(lastIndex));
  return result;
}

function bindChipClicks(container) {
  container.querySelectorAll('.msg-mention-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const filePath = chip.dataset.path;
      if (filePath && _bus) {
        _bus.emit('ui:openFile', { path: filePath });
      }
    });
  });
  container.querySelectorAll('.msg-snippet-block').forEach(block => {
    block.addEventListener('click', () => {
      const filePath = block.dataset.path;
      const startLine = block.dataset.start;
      if (filePath && _bus) {
        _bus.emit('ui:openFile', { path: filePath, line: parseInt(startLine, 10) });
      }
    });
  });
}

function addUserMessage(text) {
  const el = document.createElement('div');
  el.className = 'user-message-card';

  const headerHtml = '<div class="user-msg-header">' +
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm2-3a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm4 8c0 1-1 1-1 1H3s-1 0-1-1 1-4 6-4 6 3 6 4zm-1-.004c-.001-.246-.154-.986-.832-1.664C11.516 10.68 10.289 10 8 10c-2.29 0-3.516.68-4.168 1.332-.678.678-.83 1.418-.832 1.664h10z"/></svg>' +
    '<span>User</span></div>';

  const hasRefs = FILE_REF_RE.test(text);
  FILE_REF_RE.lastIndex = 0;

  const lines = text.split('\n');
  let contentHtml;
  if (lines.length > 4 && !hasRefs) {
    const preview = lines.slice(0, 4).join('\n');
    contentHtml = '<div class="user-msg-content">' +
      '<span class="user-msg-preview">' + escHtml(preview) + '</span>' +
      '<span class="user-msg-full hidden">' + escHtml(text) + '</span>' +
      '<a class="user-msg-toggle" href="#" style="margin-left:8px;">展开全部</a></div>';
    el.innerHTML = headerHtml + contentHtml;
    el.querySelector('.user-msg-toggle').addEventListener('click', (e) => {
      e.preventDefault();
      const expanded = el.querySelector('.user-msg-full').classList.toggle('hidden');
      el.querySelector('.user-msg-preview').classList.toggle('hidden', !expanded);
      e.target.textContent = expanded ? '展开全部' : '收起';
    });
  } else {
    contentHtml = '<div class="user-msg-content">' + renderTextWithChips(text) + '</div>';
    el.innerHTML = headerHtml + contentHtml;
    bindChipClicks(el);
  }
  insertEl(el);
}

function ensureModelBox() {
  if (modelBox && modelBox.parentNode) return modelBox;
  const box = document.createElement('div');
  box.className = 'model-output-stream';
  box.innerHTML =
    '<div class="thinking-block" style="display:none">' +
      '<div class="thinking-header">' +
        '<span class="thinking-spinner"></span>' +
        '<span class="thinking-label">Thinking...</span>' +
        '<span class="thinking-toggle-arrow">' +
          '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg>' +
        '</span>' +
      '</div>' +
      '<div class="thinking-body"></div>' +
    '</div>' +
    '<div class="model-output-text"></div>';
  const thinkHeader = box.querySelector('.thinking-header');
  thinkHeader.addEventListener('click', () => {
    box.querySelector('.thinking-block').classList.toggle('collapsed');
  });
  insertEl(box);
  modelBox = box;
  thinkingBlockEl = box.querySelector('.thinking-block');
  modelRaw = '';
  thinkingRaw = '';
  return box;
}

function appendThinkingContent(content, isDelta) {
  if (!content) return;
  ensureModelBox();
  if (isDelta) { thinkingRaw += content; } else { thinkingRaw = content; }
  if (thinkingBlockEl) {
    thinkingBlockEl.style.display = showThinkingPref ? '' : 'none';
    const body = thinkingBlockEl.querySelector('.thinking-body');
    if (body) {
      if (!_thinkingRenderTimer) {
        _thinkingRenderTimer = setTimeout(() => {
          _thinkingRenderTimer = null;
          body.innerHTML = '<div class="markdown-body thinking-markdown">' + renderMarkdown(thinkingRaw) + '</div>';
        }, RENDER_INTERVAL);
      }
    }
  }
  scrollBottom();
}

let _latestRaw = '';
let _latestEl = null;
function renderStreamingMarkdown(raw, el) {
  _latestRaw = raw;
  _latestEl = el;
  if (_renderTimer) return;
  _renderTimer = setTimeout(() => {
    _renderTimer = null;
    if (_latestEl) {
      _latestEl.innerHTML = '<div class="markdown-body">' + renderMarkdown(_latestRaw) + '</div>';
    }
  }, RENDER_INTERVAL);
}

function appendModelOutput(content, isDelta) {
  if (!content) return;
  const box = ensureModelBox();
  const body = box.querySelector('.model-output-text');
  if (isDelta) { modelRaw += content; } else { modelRaw = content; }
  renderStreamingMarkdown(modelRaw, body);
  scrollBottom();
}

// Finalize the in-block thinking element: stop its spinner, settle the
// final markdown, and auto-collapse so it doesn't dominate the message
// area after the model has moved on. Idempotent — safe to call from
// multiple lifecycle events (modelOutput-with-content, modelTurnEnd,
// finalizeModelOutput, taskStopped, taskComplete).
function finalizeThinkingBlock() {
  if (!thinkingBlockEl) return;
  if (_thinkingRenderTimer) { clearTimeout(_thinkingRenderTimer); _thinkingRenderTimer = null; }
  const spinner = thinkingBlockEl.querySelector('.thinking-spinner');
  if (spinner) spinner.classList.add('done');
  const label = thinkingBlockEl.querySelector('.thinking-label');
  if (label) label.textContent = 'Thinking';
  const thinkBody = thinkingBlockEl.querySelector('.thinking-body');
  if (thinkBody && thinkingRaw) {
    thinkBody.innerHTML = '<div class="markdown-body thinking-markdown">' + renderMarkdown(thinkingRaw) + '</div>';
  }
  // Auto-collapse the completed block. Users can still click the header
  // to re-expand and review thinking content (existing toggle handler at
  // ensureModelBox stays untouched).
  thinkingBlockEl.classList.add('collapsed');
}

export function finalizeModelOutput(content) {
  if (_renderTimer) { clearTimeout(_renderTimer); _renderTimer = null; }
  const box = ensureModelBox();
  const body = box.querySelector('.model-output-text');
  const raw = modelRaw.trim() || (content || '').trim() || '';
  modelRaw = raw;
  body.innerHTML = '<div class="markdown-body">' + renderMarkdown(raw || '(无输出)') + '</div>';
  box.classList.add('final');
  finalizeThinkingBlock();
  scrollBottom();
}

export function resetModelBox() {
  if (_renderTimer) { clearTimeout(_renderTimer); _renderTimer = null; }
  if (_thinkingRenderTimer) { clearTimeout(_thinkingRenderTimer); _thinkingRenderTimer = null; }
  modelBox = null;
  modelRaw = '';
  thinkingRaw = '';
  thinkingBlockEl = null;
}

function showThinking(text) {
  const area = getMsgArea();
  if (!area) return;
  if (!thinkingEl) {
    thinkingEl = document.createElement('div');
    thinkingEl.className = 'thinking-status-line';
    thinkingEl.innerHTML = '<span class="thinking-spinner"></span><span class="thinking-text">模型推理中...</span>';
    area.appendChild(thinkingEl);
    scrollBottom();
  }
  if (!showThinkingPref) thinkingEl.classList.add('thinking-hidden');
  else thinkingEl.classList.remove('thinking-hidden');
  if (text) thinkingEl.querySelector('.thinking-text').textContent = text;
}

function hideThinking() {
  if (thinkingEl && thinkingEl.parentNode) thinkingEl.parentNode.removeChild(thinkingEl);
  thinkingEl = null;
}

function addError(text) {
  const el = document.createElement('div');
  el.className = 'model-error-line';
  el.textContent = '错误: ' + text;
  insertEl(el);
}

function buildTodoSnapshotCard(todos, wasCancelled) {
  const card = document.createElement('div');
  card.className = 'todo-snapshot-card';

  const completed = todos.filter(t => {
    const st = (t.status || t.task_status || '').toLowerCase();
    return st === 'completed' || st === 'done' || st === 'cancelled';
  }).length;

  // If all todos completed normally, skip the card — user already saw them finish
  if (!wasCancelled && completed === todos.length) return null;

  // ── Header ──
  const header = document.createElement('div');
  header.className = 'todo-snapshot-header';

  const chevron = '<svg class="todo-snapshot-chevron" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg>';
  const badge = wasCancelled
    ? '<span class="todo-snapshot-badge stopped">Stopped</span>'
    : '<span class="todo-snapshot-badge partial">' + completed + '/' + todos.length + '</span>';
  header.innerHTML = chevron +
    '<span class="todo-snapshot-title">Tasks \u00b7 ' + completed + '/' + todos.length + ' completed</span>' +
    badge;

  card.appendChild(header);

  // ── List — default expanded for ≤3 items, collapsed for more ──
  const list = document.createElement('div');
  list.className = 'todo-snapshot-list';
  const autoExpand = todos.length <= 3;
  if (autoExpand) {
    list.style.display = 'block';
    card.classList.add('expanded');
  }

  todos.forEach(t => {
    const st = (t.status || t.task_status || '').toLowerCase();
    const label = t.content || t.task_des || t.id || t.task_id || '';
    const isDone = st === 'completed' || st === 'done' || st === 'cancelled';
    const isCurrent = st === 'in_progress';
    const cls = isDone ? 'done' : isCurrent ? 'current' : '';
    const icon = isDone ? '\u2713' : isCurrent ? '\u25b6' : '\u25cb';
    const item = document.createElement('div');
    item.className = 'todo-snapshot-item ' + cls;
    item.innerHTML = '<span class="todo-snapshot-icon">' + icon + '</span>' +
      '<span class="todo-snapshot-text">' + escHtml(label) + '</span>';
    list.appendChild(item);
  });

  card.appendChild(list);

  // ── Toggle ──
  header.addEventListener('click', () => {
    const expanded = card.classList.toggle('expanded');
    list.style.display = expanded ? 'block' : 'none';
  });

  return card;
}
