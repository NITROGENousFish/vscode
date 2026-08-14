/**
 * Delete Skill overlay — shows a clickable list of ONLY user-created skills
 * (source === 'user' from the skill tree). Click a skill → confirm → delete.
 * Built-in skills are excluded. Modeled on the `/` slash skill dropdown, reusing
 * its .slash-dropdown-item styling.
 * The backend (main_ws.py `delete_skill`) rm -rf's <PWD>/.coderust/skills/<name>/
 * and replies `skill_deleted` {ok, name?, error?}.
 */
let _bus, _host;
let overlay, backdrop, closeBtn;
let listEl, cancelBtn, resultEl;
let _userSkills = [];   // cached StaticSkillItem[] with source === 'user'
let _deleteTimer = null;
let _pendingName = null; // skill name awaiting in-overlay delete confirmation

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;

  overlay = document.getElementById('skillDeleteOverlay');
  if (!overlay) return;
  backdrop = document.getElementById('skillDeleteBackdrop');
  closeBtn = document.getElementById('skillDeleteClose');
  listEl = document.getElementById('skillDeleteList');
  cancelBtn = document.getElementById('skillDeleteCancelBtn');
  resultEl = document.getElementById('skillDeleteResult');

  closeBtn.addEventListener('click', _hide);
  backdrop.addEventListener('click', _hide);
  cancelBtn.addEventListener('click', _hide);

  _bus.on('openSkillDelete', () => _show());

  // Cache user-created skills whenever the skill tree refreshes.
  _bus.on('skillTreeData', (msg) => {
    const data = (msg && msg.data) || msg || {};
    const skills = Array.isArray(data.static_skills) ? data.static_skills : [];
    _userSkills = skills.filter(function (s) { return s && s.source === 'user'; });
    // If the overlay is open, refresh the list in place (e.g. after a delete).
    if (overlay && !overlay.classList.contains('hidden')) _renderList();
  });

  _bus.on('skill_deleted', (msg) => {
    _clearTimer();
    const d = (msg && msg.data) || msg || {};
    if (d.ok) {
      _showResult(true, '已删除 skill: ' + (d.name || ''));
      setTimeout(_hide, 1200);
    } else {
      _showResult(false, d.error || '删除失败');
    }
  });
}

function _show() {
  overlay.classList.remove('hidden');
  _hideResult();
  _renderList();
}

function _hide() {
  overlay.classList.add('hidden');
  _pendingName = null;
  _clearTimer();
}

function _renderList() {
  if (!listEl) return;
  listEl.innerHTML = '';
  if (!_userSkills.length) {
    const empty = document.createElement('div');
    empty.className = 'slash-dropdown-empty';
    empty.textContent = '暂无用户自定义 skill';
    listEl.appendChild(empty);
    return;
  }
  _userSkills.forEach(function (s) {
    const item = document.createElement('div');
    item.className = 'slash-dropdown-item';
    const nameEl = document.createElement('span');
    nameEl.className = 'slash-item-name';
    nameEl.textContent = '/' + s.name;
    const descEl = document.createElement('span');
    descEl.className = 'slash-item-desc';
    descEl.textContent = s.description || '';
    item.appendChild(nameEl);
    item.appendChild(descEl);
    item.addEventListener('click', function () { _handleDelete(s.name); });
    listEl.appendChild(item);
  });
}

function _handleDelete(name) {
  if (!name) return;
  // Native window.confirm() is disabled inside VS Code webviews — it returns
  // false without showing any dialog, so gating on it made clicks do nothing.
  // Show an in-overlay confirm with explicit buttons instead.
  _pendingName = name;
  resultEl.classList.remove('hidden');
  resultEl.className = 'mcp-test-result mcp-test-pending';
  resultEl.innerHTML = '';
  const txt = document.createElement('span');
  txt.textContent = '确认删除 skill: ' + name + ' ？';
  const okBtn = document.createElement('button');
  okBtn.className = 'mcp-btn mcp-btn-save';
  okBtn.textContent = '确认删除';
  okBtn.addEventListener('click', function () { _doDelete(name); });
  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'mcp-btn mcp-btn-cancel';
  cancelBtn.textContent = '取消';
  cancelBtn.addEventListener('click', _cancelConfirm);
  const actions = document.createElement('div');
  actions.className = 'mcp-form-actions';
  actions.style.marginTop = '4px';
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);
  resultEl.appendChild(txt);
  resultEl.appendChild(actions);
}

function _cancelConfirm() {
  _pendingName = null;
  _hideResult();
}

function _doDelete(name) {
  _pendingName = null;
  resultEl.classList.remove('hidden');
  resultEl.textContent = '删除中...';
  resultEl.className = 'mcp-test-result mcp-test-pending';
  _clearTimer();
  // Safety net: if no skill_deleted reply arrives (e.g. the extension isn't
  // connected to a backend that has the delete_skill handler), unstuck the
  // UI instead of hanging forever at "删除中".
  _deleteTimer = setTimeout(function () {
    _deleteTimer = null;
    _showResult(false, '删除超时：未收到后端响应。请确认扩展已连接到后端（先在聊天框发一条消息）且后端已升级。');
  }, 15000);
  _host.send('deleteSkill', { name });
}

function _showResult(success, message) {
  resultEl.classList.remove('hidden');
  resultEl.textContent = message;
  resultEl.className = 'mcp-test-result ' + (success ? 'mcp-test-ok' : 'mcp-test-fail');
}

function _hideResult() {
  resultEl.classList.add('hidden');
}

function _clearTimer() {
  if (_deleteTimer) {
    clearTimeout(_deleteTimer);
    _deleteTimer = null;
  }
}
