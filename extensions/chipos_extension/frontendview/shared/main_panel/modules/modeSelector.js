/**
 * Module: modeSelector — manages Agent/Spec mode state and dropdown UI (MVP10).
 */

let _bus;
let currentMode = 'agent';
let modeSelectorBtn, modeSelectorLabel, modeDropdown;

export function init(deps) {
  _bus = deps.bus;
  modeSelectorBtn = document.getElementById('modeSelectorBtn');
  modeSelectorLabel = document.getElementById('modeSelectorLabel');
  modeDropdown = document.getElementById('modeDropdown');

  modeSelectorBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    modeDropdown.classList.toggle('hidden');
  });

  modeDropdown.querySelectorAll('.mode-option').forEach(opt => {
    opt.addEventListener('click', () => {
      const mode = opt.dataset.mode;
      setMode(mode);
      modeDropdown.classList.add('hidden');
    });
  });

  document.addEventListener('click', () => {
    modeDropdown.classList.add('hidden');
  });

  _bus.on('session:save', ({ session: s }) => {
    if (s) s.currentMode = currentMode;
  });
  _bus.on('session:load', ({ session: s }) => {
    if (s && s.currentMode) setMode(s.currentMode, true);
  });
  _bus.on('ui:sessionSwitched', ({ session: s }) => {
    if (s) setMode(s.currentMode || 'agent', true);
  });
}

export function getMode() { return currentMode; }

export function setMode(mode, silent) {
  currentMode = mode;
  modeSelectorLabel.textContent = mode === 'spec' ? 'Spec' : 'Agent';

  modeDropdown.querySelectorAll('.mode-option').forEach(opt => {
    opt.classList.toggle('selected', opt.dataset.mode === mode);
  });

  const chatInput = document.getElementById('chatInput');
  if (chatInput) {
    chatInput.setAttribute('data-placeholder',
      mode === 'spec'
        ? '描述设计需求，AI 将生成 Spec 方案 (Enter 发送)'
        : '输入需求或提问，@ 引用文件 (Enter 发送, Shift+Enter 换行)'
    );
  }

  if (!silent) _bus.emit('ui:modeChanged', { mode });
}
