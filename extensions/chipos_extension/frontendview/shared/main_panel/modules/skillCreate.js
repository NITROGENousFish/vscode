/**
 * Create Skill overlay panel — triggered from the MCP Servers panel.
 * Three input modes: name+description / local SKILL.md path / SKILL.md URL.
 * The backend (main_ws.py `create_skill`) writes backend/skills/<name>/SKILL.md
 * and replies `skill_created` {ok, name?, path?, error?}.
 */
let _bus, _host;
let overlay, backdrop, closeBtn;
let modeTabs;
let formManual, formPath, formUrl;
let nameInput, descInput, pathInput, urlInput, proxyInput;
let submitBtn, cancelBtn, resultEl;
let _mode = 'manual';
let _createTimer = null;

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;

  overlay = document.getElementById('skillCreateOverlay');
  if (!overlay) return;
  backdrop = document.getElementById('skillCreateBackdrop');
  closeBtn = document.getElementById('skillCreateClose');
  modeTabs = overlay.querySelectorAll('.skill-mode-tab');
  formManual = document.getElementById('skillFormManual');
  formPath = document.getElementById('skillFormPath');
  formUrl = document.getElementById('skillFormUrl');
  nameInput = document.getElementById('skillNameInput');
  descInput = document.getElementById('skillDescInput');
  pathInput = document.getElementById('skillPathInput');
  urlInput = document.getElementById('skillUrlInput');
  proxyInput = document.getElementById('skillProxyInput');
  submitBtn = document.getElementById('skillCreateSubmitBtn');
  cancelBtn = document.getElementById('skillCancelBtn');
  resultEl = document.getElementById('skillCreateResult');

  closeBtn.addEventListener('click', _hide);
  backdrop.addEventListener('click', _hide);
  cancelBtn.addEventListener('click', _hide);
  submitBtn.addEventListener('click', _handleCreate);

  modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      _mode = tab.dataset.mode;
      modeTabs.forEach((t) => t.classList.toggle('active', t === tab));
      formManual.classList.toggle('hidden', _mode !== 'manual');
      formPath.classList.toggle('hidden', _mode !== 'path');
      formUrl.classList.toggle('hidden', _mode !== 'url');
      _hideResult();
    });
  });

  _bus.on('openSkillCreate', () => _show());

  _bus.on('skill_created', (msg) => {
    _clearTimer();
    const d = (msg && msg.data) || msg || {};
    if (d.ok) {
      _showResult(true, '已创建 skill: ' + (d.name || ''));
      setTimeout(_hide, 1200);
    } else {
      _showResult(false, d.error || '创建失败');
    }
  });
}

function _show() {
  overlay.classList.remove('hidden');
  nameInput.value = '';
  descInput.value = '';
  pathInput.value = '';
  urlInput.value = '';
  proxyInput.value = '';
  _mode = 'manual';
  modeTabs.forEach((t) => t.classList.toggle('active', t.dataset.mode === 'manual'));
  formManual.classList.remove('hidden');
  formPath.classList.add('hidden');
  formUrl.classList.add('hidden');
  _hideResult();
  nameInput.focus();
}

function _hide() {
  overlay.classList.add('hidden');
  _clearTimer();
}

function _handleCreate() {
  const payload = { mode: _mode };
  if (_mode === 'manual') {
    const name = nameInput.value.trim();
    const description = descInput.value.trim();
    if (!name) { _showResult(false, 'name 不能为空'); return; }
    payload.name = name;
    payload.description = description;
  } else if (_mode === 'path') {
    const p = pathInput.value.trim();
    if (!p) { _showResult(false, '路径不能为空'); return; }
    payload.path = p;
  } else if (_mode === 'url') {
    const u = urlInput.value.trim();
    if (!u) { _showResult(false, 'URL 不能为空'); return; }
    payload.url = u;
    payload.proxy = proxyInput.value.trim();
  }
  resultEl.classList.remove('hidden');
  resultEl.textContent = '创建中...';
  resultEl.className = 'mcp-test-result mcp-test-pending';
  _clearTimer();
  // Safety net: if no skill_created reply arrives (e.g. the extension isn't
  // connected to a backend that has the create_skill handler), unstuck the
  // UI instead of hanging forever at "创建中".
  _createTimer = setTimeout(() => {
    _createTimer = null;
    _showResult(false, '创建超时：未收到后端响应。请确认扩展已连接到后端（先在聊天框发一条消息）且后端已升级。');
  }, 45000);
  _host.send('createSkill', payload);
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
  if (_createTimer) {
    clearTimeout(_createTimer);
    _createTimer = null;
  }
}
