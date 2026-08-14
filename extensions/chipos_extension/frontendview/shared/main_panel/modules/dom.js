import { CHEVRON_SVG } from '../core/utils.js';

let _msgArea = null;
let _stickyUserInput = null;
let _messagesHost = null;
let _userScrolledUp = false;

export function init(deps) {
  _messagesHost = document.getElementById('messagesHost');
  _stickyUserInput = document.getElementById('stickyUserInput');

  deps.bus.on('ui:sessionSwitched', (data) => {
    _msgArea = data.msgArea || null;
    _userScrolledUp = false;
  });
}

export function getMsgArea() { return _msgArea; }
export function setMsgArea(el) { _msgArea = el; }
export function getMessagesHost() { return _messagesHost; }

export function setUserScrolledUp(v) { _userScrolledUp = v; }
export function getUserScrolledUp() { return _userScrolledUp; }

export function scrollBottom() {
  if (!_userScrolledUp && _msgArea) {
    requestAnimationFrame(() => {
      if (_msgArea && _msgArea.parentNode) _msgArea.scrollTop = _msgArea.scrollHeight;
    });
  }
}

let _stickyRafPending = false;
export function updateStickyHeader() {
  if (_stickyRafPending) return;
  _stickyRafPending = true;
  const area = _msgArea;
  requestAnimationFrame(() => {
    _stickyRafPending = false;
    if (!area || area.style.display === 'none') {
      _stickyUserInput.classList.add('hidden');
      return;
    }
    const cards = area.querySelectorAll('.user-message-card');
    if (!cards.length) { _stickyUserInput.classList.add('hidden'); return; }
    const scrollTop = area.scrollTop;
    let found = null;
    for (let i = cards.length - 1; i >= 0; i--) {
      if (cards[i].offsetTop + cards[i].offsetHeight <= scrollTop) {
        found = cards[i];
        break;
      }
    }
    if (found) {
      let text = found.textContent || '';
      if (text.length > 80) text = text.substring(0, 80) + '\u2026';
      _stickyUserInput.textContent = text;
      _stickyUserInput.classList.add('visible');
      _stickyUserInput.classList.remove('hidden');
    } else {
      _stickyUserInput.classList.remove('visible');
      _stickyUserInput.classList.add('hidden');
    }
  });
}

export function hideEmptyState() {
  if (!_msgArea) return;
  const es = _msgArea.querySelector('.empty-state');
  if (es) es.style.display = 'none';
}

export function showEmptyState() {
  if (!_msgArea) return;
  const es = _msgArea.querySelector('.empty-state');
  if (es) es.style.display = '';
}

export function insertEl(el) {
  if (!_msgArea) return;
  hideEmptyState();
  const thinking = _msgArea.querySelector('.thinking-status-line');
  if (thinking) {
    _msgArea.insertBefore(el, thinking);
  } else {
    _msgArea.appendChild(el);
  }
  scrollBottom();
  updateStickyHeader();
}
