let _bus, _host;
let toggleThinking, toggleAutoApprove;
let showThinkingPref = true;
// Gap fix (req #5 reverse sync): backend snapshot of workspace/config.json,
// updated on every settings_ack. Other modules can read via getWorkspaceConfig().
let _workspaceConfig = {};

export function getShowThinkingPref() { return showThinkingPref; }
export function getWorkspaceConfig() { return _workspaceConfig; }

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;

  toggleThinking = document.getElementById('toggleThinking');
  toggleAutoApprove = document.getElementById('toggleAutoApprove');

  toggleThinking.addEventListener('change', function () {
    showThinkingPref = this.checked;
    _host.send('settingChange', { key: 'showThinking', value: showThinkingPref });
    _bus.emit('ui:thinkingPrefChanged', { value: showThinkingPref });
  });

  toggleAutoApprove.addEventListener('change', function () {
    const modeVal = this.checked ? 'full_auto' : 'strict';
    _host.send('settingChange', { key: 'autoApproveMode', value: modeVal });
  });

  _bus.on('initSettings', (msg) => {
    const s = msg.data || msg;
    if (s.showThinking != null) {
      showThinkingPref = !!s.showThinking;
      toggleThinking.checked = showThinkingPref;
    }
    if (s.autoApproveMode != null) {
      toggleAutoApprove.checked = s.autoApproveMode === 'full_auto';
    }
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.showThinking = showThinkingPref;
    s.autoApprove = toggleAutoApprove.checked ? 'full_auto' : 'strict';
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    showThinkingPref = s.showThinking ?? true;
  });

  _bus.on('ui:sessionSwitched', (data) => {
    const s = data.session;
    if (!s) return;
    toggleThinking.checked = s.showThinking ?? showThinkingPref;
    showThinkingPref = toggleThinking.checked;
    toggleAutoApprove.checked = s.autoApprove === 'full_auto';
  });

  // Gap fix (req #5 reverse sync): every settings_ack carries the merged
  // config the backend sees on disk. Cache it so other modules can read
  // without going back to the WS.
  _bus.on('settings_ack', (msg) => {
    const d = (msg && msg.data) || {};
    if (d.ok && d.config && typeof d.config === 'object') {
      _workspaceConfig = d.config;
      console.log('[settings] workspace config synced from backend, keys=',
        Object.keys(_workspaceConfig));
    }
  });
}
