/**
 * MCP Servers overlay panel — triggered from title bar plug icon.
 * Allows users to add/edit/delete/test SSE MCP servers (Global + Workspace).
 */
let _bus, _host;
let _currentScope = 'workspace';
let _state = { global: { mcpServers: {} }, workspace: { mcpServers: {} }, resolvedPath: null };

let overlay, backdrop, closeBtn;
let serverList, addBtn, addForm;
let nameInput, transportSelect, urlInput, headersInput;
let testBtn, saveBtn, cancelBtn, testResult;
let scopeTabs;

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;

  overlay = document.getElementById('mcpOverlay');
  if (!overlay) return;

  backdrop = document.getElementById('mcpOverlayBackdrop');
  closeBtn = document.getElementById('mcpOverlayClose');
  serverList = document.getElementById('mcpServerList');
  addBtn = document.getElementById('mcpAddBtn');
  addForm = document.getElementById('mcpAddForm');
  nameInput = document.getElementById('mcpNameInput');
  transportSelect = document.getElementById('mcpTransportSelect');
  urlInput = document.getElementById('mcpUrlInput');
  headersInput = document.getElementById('mcpHeadersInput');
  testBtn = document.getElementById('mcpTestBtn');
  saveBtn = document.getElementById('mcpSaveBtn');
  cancelBtn = document.getElementById('mcpCancelBtn');
  testResult = document.getElementById('mcpTestResult');
  scopeTabs = overlay.querySelectorAll('.mcp-scope-tab');

  closeBtn.addEventListener('click', _hide);
  backdrop.addEventListener('click', _hide);
  addBtn.addEventListener('click', _showAddForm);
  cancelBtn.addEventListener('click', _hideAddForm);

  const skillCreateEntryBtn = document.getElementById('skillCreateEntryBtn');
  if (skillCreateEntryBtn) {
    skillCreateEntryBtn.addEventListener('click', () => _bus.emit('openSkillCreate'));
  }
  const skillDeleteEntryBtn = document.getElementById('skillDeleteEntryBtn');
  if (skillDeleteEntryBtn) {
    skillDeleteEntryBtn.addEventListener('click', () => _bus.emit('openSkillDelete'));
  }
  saveBtn.addEventListener('click', _handleSave);
  testBtn.addEventListener('click', _handleTest);

  scopeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      _currentScope = tab.dataset.scope;
      scopeTabs.forEach(t => t.classList.toggle('active', t === tab));
      _renderServerList();
    });
  });

  _bus.on('toggleMcpPanel', () => {
    if (overlay.classList.contains('hidden')) {
      _show();
    } else {
      _hide();
    }
  });

  _bus.on('mcpLoadState', (msg) => {
    _state = msg.data || msg;
    _renderServerList();
  });

  _bus.on('mcpStateUpdate', (msg) => {
    const d = msg.data || msg;
    _state.global = d.global;
    _state.workspace = d.workspace;
    _state.resolvedPath = d.resolvedPath;
    _renderServerList();
    if (d.saveResult && !d.saveResult.ok) {
      _showTestResult(false, d.saveResult.error || 'Save failed');
    }
  });

  _bus.on('mcpTestResult', (msg) => {
    const d = msg.data || msg;
    _showTestResult(d.success, d.success ? `OK (${d.latencyMs}ms)` : (d.error || 'Failed'));
  });
}

function _show() {
  overlay.classList.remove('hidden');
  _host.send('mcpLoadState', {});
}

function _hide() {
  overlay.classList.add('hidden');
  _hideAddForm();
}

function _renderServerList() {
  const doc = _currentScope === 'global' ? _state.global : _state.workspace;
  const otherServers = (_currentScope === 'global' ? _state.workspace : _state.global).mcpServers || {};
  const servers = doc.mcpServers || {};

  if (Object.keys(servers).length === 0) {
    serverList.innerHTML = '<div class="mcp-empty">No servers configured in this scope.</div>';
    return;
  }

  serverList.innerHTML = '';
  for (const [name, cfg] of Object.entries(servers)) {
    const overridden = _currentScope === 'global' && name in (_state.workspace.mcpServers || {});
    const card = document.createElement('div');
    card.className = 'mcp-server-card';

    card.innerHTML = `
      <div class="mcp-server-header">
        <span class="mcp-server-name">${_esc(name)}</span>
        <span class="mcp-server-transport">${_esc(cfg.transport)}</span>
        ${overridden ? '<span class="mcp-badge mcp-badge-overridden">overridden by workspace</span>' : ''}
        ${cfg.enabled === false ? '<span class="mcp-badge mcp-badge-disabled">disabled</span>' : ''}
      </div>
      <div class="mcp-server-url">${_esc(cfg.url)}</div>
      <div class="mcp-server-actions">
        <button class="mcp-btn-sm mcp-btn-toggle" data-name="${_esc(name)}">${cfg.enabled === false ? 'Enable' : 'Disable'}</button>
        <button class="mcp-btn-sm mcp-btn-delete" data-name="${_esc(name)}">Delete</button>
      </div>
    `;
    serverList.appendChild(card);
  }

  serverList.querySelectorAll('.mcp-btn-delete').forEach(btn => {
    btn.addEventListener('click', () => {
      _host.send('mcpDeleteServer', { scope: _currentScope, serverName: btn.dataset.name });
    });
  });

  serverList.querySelectorAll('.mcp-btn-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.name;
      const doc = _currentScope === 'global' ? _state.global : _state.workspace;
      const updated = { ...doc.mcpServers };
      if (updated[name]) {
        updated[name] = { ...updated[name], enabled: updated[name].enabled === false ? true : false };
        _host.send('mcpSaveConfig', { scope: _currentScope, servers: updated });
      }
    });
  });
}

function _showAddForm() {
  addForm.classList.remove('hidden');
  addBtn.classList.add('hidden');
  nameInput.value = '';
  urlInput.value = '';
  headersInput.value = '';
  transportSelect.value = 'sse';
  testResult.classList.add('hidden');
  nameInput.focus();
}

function _hideAddForm() {
  addForm.classList.add('hidden');
  addBtn.classList.remove('hidden');
  testResult.classList.add('hidden');
}

function _handleSave() {
  const name = nameInput.value.trim();
  const url = urlInput.value.trim();
  const transport = transportSelect.value;
  if (!name || !url) {
    _showTestResult(false, 'Name and URL are required');
    return;
  }

  let headers;
  const headersRaw = headersInput.value.trim();
  if (headersRaw) {
    try { headers = JSON.parse(headersRaw); } catch {
      _showTestResult(false, 'Invalid headers JSON');
      return;
    }
  }

  const doc = _currentScope === 'global' ? _state.global : _state.workspace;
  const updated = { ...doc.mcpServers };
  updated[name] = { transport, url, enabled: true };
  if (headers) updated[name].headers = headers;

  _host.send('mcpSaveConfig', { scope: _currentScope, servers: updated });
  _hideAddForm();
}

function _handleTest() {
  const url = urlInput.value.trim();
  if (!url) {
    _showTestResult(false, 'URL is required');
    return;
  }
  let headers;
  const headersRaw = headersInput.value.trim();
  if (headersRaw) {
    try { headers = JSON.parse(headersRaw); } catch {
      _showTestResult(false, 'Invalid headers JSON');
      return;
    }
  }
  testResult.classList.remove('hidden');
  testResult.textContent = 'Testing...';
  testResult.className = 'mcp-test-result mcp-test-pending';
  _host.send('mcpTestConnection', { url, headers, transport: transportSelect.value });
}

function _showTestResult(success, message) {
  testResult.classList.remove('hidden');
  testResult.textContent = message;
  testResult.className = `mcp-test-result ${success ? 'mcp-test-ok' : 'mcp-test-fail'}`;
}

function _esc(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}
