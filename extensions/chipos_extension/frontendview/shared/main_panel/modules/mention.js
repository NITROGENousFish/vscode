/**
 * mention.js — @ file/folder reference & editor code snippet
 *
 * Both types render as inline Chips inside the contenteditable input.
 * - File/folder: triggered via "@" at line start or after whitespace.
 * - Snippet: pushed from Extension Host when user invokes "Add to Chat".
 */

let _bus, _host;
let chatInput, dropdown;
let activeIndex = -1;
let items = [];
let mentionQuery = '';
let mentionAnchorNode = null;
let mentionAnchorOffset = 0;
let isOpen = false;

const MAX_REFS = 5;
const ICON_FILE = '📄';
const ICON_FOLDER = '📁';
const ICON_SNIPPET = '✂️';

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;

  chatInput = document.getElementById('chatInput');
  dropdown = document.getElementById('mentionDropdown');

  chatInput.addEventListener('input', onInput);
  chatInput.addEventListener('keydown', onKeyDown);
  document.addEventListener('click', onDocumentClick);

  _bus.on('fileSearchResults', (msg) => {
    const data = msg.data || msg;
    items = data.items || [];
    renderDropdown();
  });

  _bus.on('addCodeSelection', (msg) => {
    const data = msg.data || msg;
    insertSnippetChip(data);
  });
}

function getTotalRefCount() {
  return chatInput.querySelectorAll('.mention-chip').length;
}

function getExistingPaths() {
  const paths = new Set();
  chatInput.querySelectorAll('.mention-chip').forEach(c => {
    if (c.dataset.type === 'snippet' && c.dataset.start) {
      paths.add(`${c.dataset.path}:${c.dataset.start}-${c.dataset.end}`);
    } else {
      paths.add(c.dataset.path);
    }
  });
  return paths;
}

// -----------------------------------------------------------------------
// @ mention input handling
// -----------------------------------------------------------------------

function onInput() {
  deselectAllChips();

  const sel = window.getSelection();
  if (!sel.rangeCount) { close(); return; }

  const range = sel.getRangeAt(0);
  const node = range.startContainer;

  if (node.nodeType !== Node.TEXT_NODE) { close(); return; }

  const text = node.textContent;
  const offset = range.startOffset;
  const before = text.slice(0, offset);

  const match = before.match(/(^|[\s\n])@([^\s]*)$/);
  if (!match) { close(); return; }

  mentionQuery = match[2];
  mentionAnchorNode = node;
  mentionAnchorOffset = offset - match[0].length + (match[1].length);

  _host.send('searchFiles', { query: mentionQuery });
  isOpen = true;
  activeIndex = 0;
}

function onKeyDown(e) {
  if (handleChipBackspace(e)) return;

  if (!isOpen) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIndex = Math.min(activeIndex + 1, items.length - 1);
    renderDropdown();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIndex = Math.max(activeIndex - 1, 0);
    renderDropdown();
  } else if (e.key === 'Enter' && isOpen && items.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    selectItem(activeIndex);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    close();
  } else if (e.key === 'Tab' && isOpen && items.length > 0) {
    e.preventDefault();
    selectItem(activeIndex);
  }
}

function handleChipBackspace(e) {
  if (e.key !== 'Backspace') {
    deselectAllChips();
    return false;
  }

  const selectedChip = chatInput.querySelector('.mention-chip.selected');
  if (selectedChip) {
    e.preventDefault();
    _removeChipAndAdjacentSpacer(selectedChip);
    _normalizeInputDom();
    return true;
  }

  const sel = window.getSelection();
  if (!sel.rangeCount) return false;
  const range = sel.getRangeAt(0);

  if (!range.collapsed) return false;

  const node = range.startContainer;
  const offset = range.startOffset;

  let prevNode = null;
  if (node.nodeType === Node.TEXT_NODE && offset === 0) {
    prevNode = node.previousSibling;
  } else if (node === chatInput && offset > 0) {
    prevNode = chatInput.childNodes[offset - 1];
  }

  // If cursor is after a spacer that follows chip, treat it as chip backspace.
  if (_isSpacerNode(prevNode) && prevNode.previousSibling?.classList?.contains('mention-chip')) {
    prevNode = prevNode.previousSibling;
  }

  if (prevNode && prevNode.classList?.contains('mention-chip')) {
    e.preventDefault();
    deselectAllChips();
    prevNode.classList.add('selected');
    return true;
  }

  return false;
}

function deselectAllChips() {
  chatInput.querySelectorAll('.mention-chip.selected').forEach(c => c.classList.remove('selected'));
}

function _isSpacerNode(node) {
  return !!node && node.nodeType === Node.TEXT_NODE && (node.textContent === '\u00A0' || node.textContent === ' ');
}

function _removeChipAndAdjacentSpacer(chip) {
  const sel = window.getSelection();
  const parent = chip.parentNode;
  const prev = chip.previousSibling;
  const next = chip.nextSibling;

  if (_isSpacerNode(next)) {
    next.remove();
  } else if (_isSpacerNode(prev)) {
    prev.remove();
  }

  const anchor = chip.previousSibling;
  chip.remove();

  if (!sel) return;

  const range = document.createRange();
  if (anchor && anchor.nodeType === Node.TEXT_NODE) {
    range.setStart(anchor, anchor.textContent.length);
  } else if (parent) {
    range.setStart(parent, parent.childNodes.length);
  } else {
    range.setStart(chatInput, chatInput.childNodes.length);
  }
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

function _normalizeInputDom() {
  chatInput.normalize();
  if (chatInput.childNodes.length === 0) return;

  const last = chatInput.lastChild;
  if (last.nodeType === Node.TEXT_NODE && last.textContent === '\u00A0') {
    last.textContent = '';
  }
}

function selectItem(idx) {
  if (idx < 0 || idx >= items.length) return;
  const item = items[idx];

  if (getTotalRefCount() >= MAX_REFS) {
    showLimitToast();
    close();
    return;
  }

  if (getExistingPaths().has(item.path)) {
    close();
    cleanMentionText();
    return;
  }

  insertChip(item);
  close();
}

// -----------------------------------------------------------------------
// Chip creation — unified for file/folder/snippet
// -----------------------------------------------------------------------

function insertChip(item) {
  const chip = _buildChip({
    path: item.path,
    type: item.type,
    name: item.name,
    icon: item.type === 'folder' ? ICON_FOLDER : ICON_FILE,
  });

  cleanMentionText();

  const sel = window.getSelection();
  const range = document.createRange();

  if (mentionAnchorNode && mentionAnchorNode.parentNode) {
    range.setStart(mentionAnchorNode, mentionAnchorOffset);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  const currentRange = sel.getRangeAt(0);
  currentRange.insertNode(chip);

  const spacer = document.createTextNode('\u00A0');
  chip.after(spacer);

  range.setStartAfter(spacer);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);

  chatInput.focus();
}

function insertSnippetChip(data) {
  if (getTotalRefCount() >= MAX_REFS) {
    showLimitToast();
    return;
  }

  const dedupKey = data.startLine
    ? `${data.path}:${data.startLine}-${data.endLine}`
    : data.path;
  if (getExistingPaths().has(dedupKey)) return;

  const isSnippet = data.type === 'snippet' && data.startLine;
  const label = isSnippet
    ? `${data.name}:${data.startLine}-${data.endLine}`
    : data.name;

  const chipData = {
    path: data.path,
    type: data.type || 'snippet',
    name: label,
    icon: isSnippet ? ICON_SNIPPET : ICON_FILE,
  };
  if (data.startLine) chipData.start = String(data.startLine);
  if (data.endLine) chipData.end = String(data.endLine);
  if (data.languageId) chipData.lang = data.languageId;
  if (data.content) chipData.content = data.content;

  const chip = _buildChip(chipData);

  // Append at the end of chatInput
  const sel = window.getSelection();
  const range = document.createRange();

  chatInput.focus();

  // Move cursor to the end
  if (chatInput.lastChild) {
    range.setStartAfter(chatInput.lastChild);
  } else {
    range.setStart(chatInput, 0);
  }
  range.collapse(true);
  range.insertNode(chip);

  const spacer = document.createTextNode('\u00A0');
  chip.after(spacer);

  range.setStartAfter(spacer);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

function _buildChip({ path, type, name, icon, start, end, lang, content }) {
  const chip = document.createElement('span');
  chip.className = 'mention-chip';
  chip.contentEditable = 'false';
  chip.dataset.path = path;
  chip.dataset.type = type;
  chip.title = path;
  if (start) chip.dataset.start = start;
  if (end) chip.dataset.end = end;
  if (lang) chip.dataset.lang = lang;
  if (content) chip.dataset.content = content;

  const iconEl = document.createElement('span');
  iconEl.className = 'chip-icon';
  iconEl.textContent = icon;

  const nameEl = document.createElement('span');
  nameEl.className = 'chip-name';
  nameEl.textContent = name;

  chip.appendChild(iconEl);
  chip.appendChild(nameEl);
  return chip;
}

// -----------------------------------------------------------------------
// Mention text cleanup
// -----------------------------------------------------------------------

function cleanMentionText() {
  if (!mentionAnchorNode || !mentionAnchorNode.parentNode) return;

  const text = mentionAnchorNode.textContent;
  const atStart = mentionAnchorOffset;
  const sel = window.getSelection();
  let cursorOffset = sel.rangeCount ? sel.getRangeAt(0).startOffset : text.length;

  if (sel.getRangeAt(0).startContainer !== mentionAnchorNode) {
    cursorOffset = text.length;
  }

  const before = text.slice(0, atStart);
  const after = text.slice(cursorOffset);
  mentionAnchorNode.textContent = before + after;

  try {
    const range = document.createRange();
    range.setStart(mentionAnchorNode, before.length);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch (_) { /* node may have changed */ }
}

// -----------------------------------------------------------------------
// Dropdown rendering
// -----------------------------------------------------------------------

function renderDropdown() {
  if (items.length === 0) {
    dropdown.innerHTML = '<div class="mention-dropdown-empty">无匹配文件</div>';
    dropdown.classList.remove('hidden');
    return;
  }

  let html = '<div class="mention-dropdown-header">文件与文件夹</div>';
  items.forEach((item, i) => {
    const cls = i === activeIndex ? 'mention-dropdown-item active' : 'mention-dropdown-item';
    const icon = item.type === 'folder' ? ICON_FOLDER : ICON_FILE;
    const dir = item.dir || '';
    html += `<div class="${cls}" data-idx="${i}">` +
      `<span class="mention-item-icon">${icon}</span>` +
      `<span class="mention-item-name">${escHtml(item.name)}</span>` +
      (dir ? `<span class="mention-item-path">${escHtml(dir)}</span>` : '') +
      `</div>`;
  });

  dropdown.innerHTML = html;
  dropdown.classList.remove('hidden');

  dropdown.querySelectorAll('.mention-dropdown-item').forEach(el => {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      selectItem(parseInt(el.dataset.idx, 10));
    });
    el.addEventListener('mouseenter', () => {
      activeIndex = parseInt(el.dataset.idx, 10);
      dropdown.querySelectorAll('.mention-dropdown-item').forEach(
        (d, i) => d.classList.toggle('active', i === activeIndex)
      );
    });
  });

  const activeEl = dropdown.querySelector('.mention-dropdown-item.active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
}

function showLimitToast() {
  const toast = document.createElement('div');
  toast.className = 'mention-limit-toast';
  toast.textContent = `最多引用 ${MAX_REFS} 个文件`;
  const wrapper = chatInput.closest('.input-area-wrapper');
  wrapper.appendChild(toast);
  setTimeout(() => toast.remove(), 2000);
}

function close() {
  isOpen = false;
  activeIndex = -1;
  items = [];
  dropdown.classList.add('hidden');
  dropdown.innerHTML = '';
}

function onDocumentClick(e) {
  if (!isOpen) return;
  if (!dropdown.contains(e.target) && !chatInput.contains(e.target)) {
    close();
  }
}

export function isDropdownOpen() {
  return isOpen;
}

// -----------------------------------------------------------------------
// Serialization
// -----------------------------------------------------------------------

/**
 * Serialize the contenteditable input into query text + contextFiles array.
 * All chips (file, folder, snippet) live inside chatInput.
 */
export function serializeInput() {
  const contextFiles = [];
  const queryParts = [];

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      queryParts.push(node.textContent);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.classList?.contains('mention-chip')) {
        const p = node.dataset.path;
        const t = node.dataset.type || 'file';
        const entry = { path: p, type: t };

        if (t === 'snippet' && node.dataset.start) {
          entry.startLine = parseInt(node.dataset.start, 10);
          entry.endLine = parseInt(node.dataset.end, 10);
          if (node.dataset.lang) entry.languageId = node.dataset.lang;
          if (node.dataset.content) entry.content = node.dataset.content;
          queryParts.push(`[snippet:${p}:L${entry.startLine}-${entry.endLine}]`);
        } else {
          queryParts.push(`[${t}:${p}]`);
        }
        contextFiles.push(entry);
      } else if (node.tagName === 'BR') {
        queryParts.push('\n');
      } else if (node.tagName === 'DIV' || node.tagName === 'P') {
        if (queryParts.length > 0 && queryParts[queryParts.length - 1] !== '\n') {
          queryParts.push('\n');
        }
        for (const child of node.childNodes) walk(child);
      } else {
        for (const child of node.childNodes) walk(child);
      }
    }
  }

  for (const child of chatInput.childNodes) walk(child);

  return {
    query: queryParts.join('').trim(),
    contextFiles,
  };
}

export function clearInput() {
  chatInput.innerHTML = '';
  chatInput.style.height = 'auto';
}

/**
 * Replace input content with a recalled message — rebuilds chips from
 * `[file:path]` / `[folder:path]` / `[snippet:path:Lx-y]` tokens found in `text`,
 * augmented with metadata (content, languageId) from `contextFiles` when available.
 * Caret is placed at end and textarea height is re-synced.
 */
export function loadRecallContent(text, contextFiles) {
  const TOKEN_RE = /\[(file|folder|snippet):([^\]]+)\]/g;

  const ctxMap = new Map();
  if (Array.isArray(contextFiles)) {
    for (const cf of contextFiles) {
      const cfType = cf.type || 'file';
      const key = cfType === 'snippet' && cf.startLine
        ? `snippet:${cf.path}:${cf.startLine}-${cf.endLine}`
        : `${cfType}:${cf.path}`;
      ctxMap.set(key, cf);
    }
  }

  chatInput.innerHTML = '';
  const src = text || '';
  let lastIdx = 0;
  let m;
  while ((m = TOKEN_RE.exec(src)) !== null) {
    if (m.index > lastIdx) {
      chatInput.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
    }
    const type = m[1];
    const rest = m[2];
    let path = rest, startLine, endLine;
    if (type === 'snippet') {
      const sm = rest.match(/^(.+):L(\d+)-(\d+)$/);
      if (sm) { path = sm[1]; startLine = parseInt(sm[2], 10); endLine = parseInt(sm[3], 10); }
    }
    const key = type === 'snippet' && startLine
      ? `snippet:${path}:${startLine}-${endLine}`
      : `${type}:${path}`;
    const cf = ctxMap.get(key) || {};
    const base = path.split('/').pop() || path;
    const chip = _buildChip({
      path,
      type,
      name: (type === 'snippet' && startLine) ? `${base}:${startLine}-${endLine}` : base,
      icon: type === 'folder' ? ICON_FOLDER : (type === 'snippet' ? ICON_SNIPPET : ICON_FILE),
      start: startLine ? String(startLine) : undefined,
      end: endLine ? String(endLine) : undefined,
      lang: cf.languageId,
      content: cf.content,
    });
    chatInput.appendChild(chip);
    chatInput.appendChild(document.createTextNode('\u00A0'));
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < src.length) {
    chatInput.appendChild(document.createTextNode(src.slice(lastIdx)));
  }

  const range = document.createRange();
  range.selectNodeContents(chatInput);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
}

function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}
