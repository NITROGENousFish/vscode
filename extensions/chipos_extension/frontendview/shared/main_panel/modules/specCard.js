/**
 * Module: specCard — renders Spec review cards inline in the chat message flow (MVP10).
 *
 * When the backend emits a `specReview` event, an inline card is appended
 * showing the Spec summary, affected files, and action buttons
 * (View Plan / Regenerate / Build).
 */
import { escHtml, CHEVRON_SVG } from '../core/utils.js';
import { insertEl, scrollBottom } from './dom.js';
import * as modeSelector from './modeSelector.js';
import { getActiveSessionId } from './session.js';

let _bus, _host, _vscode;
let pendingSpec = null;

export function init(deps) {
  _bus = deps.bus;
  _host = deps.host;
  _vscode = deps.vscode;

  _bus.on('specReview', (msg) => {
    const data = msg.data || msg;
    pendingSpec = {
      spec_path: data.spec_path,
      spec_name: data.spec_name,
      summary: data.summary || '',
      files: data.files || [],
    };
    if (!msg._isBackground) {
      renderSpecCard(pendingSpec);
    }
  });

  _bus.on('taskStarted', (msg) => {
    if (msg._isBackground) return;
    if (pendingSpec) pendingSpec = null;
  });

  _bus.on('session:save', ({ session: s }) => {
    if (s) s.pendingSpec = pendingSpec;
  });
  _bus.on('session:load', ({ session: s }) => {
    pendingSpec = (s && s.pendingSpec) || null;
  });
  _bus.on('ui:sessionSwitched', ({ session: s }) => {
    pendingSpec = (s && s.pendingSpec) || null;
  });
  _bus.on('ui:clearSession', () => {
    pendingSpec = null;
  });
}

const MAX_VISIBLE_FILES = 5;

function renderSpecCard(spec) {
  const el = document.createElement('div');
  el.className = 'card-container spec-review-card';

  let bodyHtml = '';

  if (spec.summary) {
    bodyHtml += '<div class="spec-review-summary">' + escHtml(spec.summary) + '</div>';
  }

  if (spec.files && spec.files.length) {
    bodyHtml += '<div class="spec-review-files">';
    bodyHtml += '<div class="spec-review-files-title">涉及文件</div>';
    bodyHtml += '<ul class="spec-review-file-list">';
    const visible = spec.files.slice(0, MAX_VISIBLE_FILES);
    visible.forEach((f) => {
      bodyHtml += '<li class="spec-review-file-item">'
        + '<span class="spec-review-file-icon">◇</span>'
        + '<span class="spec-review-file-path">' + escHtml(f) + '</span>'
        + '</li>';
    });
    if (spec.files.length > MAX_VISIBLE_FILES) {
      const remaining = spec.files.length - MAX_VISIBLE_FILES;
      bodyHtml += '<li class="spec-review-file-item spec-review-more">'
        + '… 及其他 ' + remaining + ' 个文件'
        + '</li>';
    }
    bodyHtml += '</ul></div>';
  }

  bodyHtml += '<div class="card-actions spec-review-actions">'
    + '<button class="card-btn spec-review-btn" data-action="view">View Plan</button>'
    + '<button class="card-btn spec-review-btn" data-action="regenerate">Regenerate</button>'
    + '<button class="card-btn primary spec-review-btn" data-action="build">Build</button>'
    + '</div>';

  el.innerHTML =
    '<div class="card-header">'
    + '<span class="spec-review-header-icon">◆</span>'
    + '<span>Spec Review: ' + escHtml(spec.spec_name) + '</span>'
    + '<span class="toggle-icon">' + CHEVRON_SVG + '</span>'
    + '</div>'
    + '<div class="card-body">' + bodyHtml + '</div>';

  el.querySelector('.card-header').addEventListener('click', (e) => {
    if (e.target.closest('.spec-review-btn')) return;
    el.classList.toggle('collapsed');
  });

  const viewBtn = el.querySelector('[data-action="view"]');
  const regenBtn = el.querySelector('[data-action="regenerate"]');
  const buildBtn = el.querySelector('[data-action="build"]');

  viewBtn.addEventListener('click', () => {
    _vscode.postMessage({ type: 'openFile', path: spec.spec_path });
  });

  regenBtn.addEventListener('click', () => {
    disableActions(el);
    regenBtn.textContent += ' ✓';

    const autoQuery = `请重新生成 ${spec.spec_path} 的设计方案。参考之前的方案进行改进。`;
    _host.send('sendTask', {
      sessionId: getActiveSessionId(),
      query: autoQuery,
      mode: 'spec',
    });
  });

  buildBtn.addEventListener('click', () => {
    disableActions(el);
    buildBtn.textContent += ' ✓';

    modeSelector.setMode('agent');

    const autoQuery = `请按照 ${spec.spec_path} 中已批准的设计方案执行。先 read_file 读取方案，然后按步骤执行。`;
    _host.send('sendTask', {
      sessionId: getActiveSessionId(),
      query: autoQuery,
      mode: 'agent',
    });
  });

  insertEl(el);
  scrollBottom();
}

function disableActions(cardEl) {
  cardEl.querySelectorAll('.spec-review-btn').forEach((b) => { b.disabled = true; });
}
