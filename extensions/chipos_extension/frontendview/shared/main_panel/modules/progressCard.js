/**
 * progressCard.js — Loop Progress Card Component (MVP11)
 *
 * Renders inline progress cards for composite tool rounds
 * (sim_debug_loop, lint_fix_loop, etc.).
 * Cards update in-place when a new round starts.
 */
import { escHtml } from '../core/utils.js';
import { insertEl, scrollBottom } from './dom.js';

let _bus, _vscode;
const _activeCards = {};

const TOOL_LABELS = {
  sim_debug_loop: '仿真调试',
  lint_fix_loop: 'Lint 修复',
  coverage_boost: '覆盖率提升',
  review_gate: '代码审查',
  backend_physical_design: '后端物理设计',
  analog_auto_design: '模拟电路设计',
  verification_pipeline: '完整验证流水线',
  ppa_optimize_loop: 'PPA 优化',
};

const PHASE_ICONS = {
  simulating: '🔄',
  analyzing: '🔍',
  fixing: '🔧',
  reviewing: '📋',
  running: '⏳',
};

const STATUS_CLASSES = {
  running: 'progress-running',
  success: 'progress-success',
  failed: 'progress-failed',
  escalated: 'progress-escalated',
};

export function init(deps) {
  _bus = deps.bus;
  _vscode = deps.vscode;

  _bus.on('loopProgress', (msg) => {
    renderProgress(msg.data || msg);
  });

  _bus.on('verificationProgress', (msg) => {
    const d = msg.data || msg;
    renderProgress({
      tool: d.tool || 'verification_pipeline',
      round: Number(d.stage_index) || 0,
      max_rounds: Number(d.total_stages) || undefined,
      phase: d.phase || 'running',
      status: d.status || 'running',
      summary: d.summary || (d.stage ? '阶段 ' + d.stage : ''),
      details: d.details,
    });
  });

  _bus.on('ui:clearSession', () => {
    Object.keys(_activeCards).forEach((k) => delete _activeCards[k]);
  });

  _bus.on('taskComplete', () => {
    Object.values(_activeCards).forEach((el) => {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    Object.keys(_activeCards).forEach((k) => delete _activeCards[k]);
  });
}

function renderProgress(data) {
  const tool = data.tool || 'unknown';
  // 模块标识：同一工具可能对多个模块并行/串行运行（如多模块 PPA 优化），
  // 以 tool+module 为卡片 key，避免进度卡互相覆盖、无法区分模块。
  const module = data.module || data.file || '';
  const cardKey = module ? tool + '|' + module : tool;
  const rawRound = Number(data.round) || 0;
  const numericMax = Number(data.max_rounds);
  const maxRounds = Number.isFinite(numericMax) && numericMax > 0 ? numericMax : '?';
  const round = maxRounds === '?' ? rawRound : Math.min(Math.max(rawRound, 1), maxRounds);
  const phase = data.phase || 'running';
  const status = data.status || 'running';
  const summary = data.summary || '';

  const existing = _activeCards[cardKey];
  if (existing && existing.parentNode) {
    updateCard(existing, { tool, round, maxRounds, phase, status, summary, details: data.details });
    return;
  }

  const card = createCard({ tool, module, round, maxRounds, phase, status, summary, details: data.details });
  _activeCards[cardKey] = card;
  insertEl(card);
  scrollBottom();
}

function createCard({ tool, module, round, maxRounds, phase, status, summary }) {
  const el = document.createElement('div');
  el.className = 'progress-card ' + (STATUS_CLASSES[status] || '');
  el.setAttribute('data-tool', tool);

  const toolLabel = (TOOL_LABELS[tool] || tool) + (module ? ' · ' + module : '');
  const phaseIcon = PHASE_ICONS[phase] || '⏳';
  const pct = maxRounds !== '?' ? Math.round((round / maxRounds) * 100) : 0;

  el.innerHTML =
    '<div class="progress-card-header">' +
      '<span class="progress-card-icon">' + phaseIcon + '</span>' +
      '<span class="progress-card-title">' + escHtml(toolLabel) + '</span>' +
      '<span class="progress-card-round">第 ' + round + '/' + maxRounds + ' 轮</span>' +
    '</div>' +
    '<div class="progress-card-bar-wrap">' +
      '<div class="progress-card-bar" style="width:' + pct + '%"></div>' +
    '</div>' +
    '<div class="progress-card-summary">' + escHtml(summary) + '</div>';

  return el;
}

function updateCard(el, { round, maxRounds, phase, status, summary }) {
  el.className = 'progress-card ' + (STATUS_CLASSES[status] || '');

  const phaseIcon = PHASE_ICONS[phase] || '⏳';
  const pct = maxRounds !== '?' ? Math.round((round / maxRounds) * 100) : 0;

  const iconEl = el.querySelector('.progress-card-icon');
  if (iconEl) iconEl.textContent = phaseIcon;

  const roundEl = el.querySelector('.progress-card-round');
  if (roundEl) roundEl.textContent = '第 ' + round + '/' + maxRounds + ' 轮';

  const barEl = el.querySelector('.progress-card-bar');
  if (barEl) barEl.style.width = pct + '%';

  const summaryEl = el.querySelector('.progress-card-summary');
  if (summaryEl) summaryEl.textContent = summary;

  scrollBottom();
}
