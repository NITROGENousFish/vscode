import { escHtml, CHEVRON_SVG } from '../core/utils.js';
import { insertEl, scrollBottom, getMsgArea } from './dom.js';

let _bus;
let _vscode;

export function init(deps) {
  _bus = deps.bus;
  _vscode = deps.vscode;

  _bus.on('plan', (msg) => renderPlan(msg.data || msg));
  _bus.on('simReport', (msg) => renderSimReport(msg.data || msg));
  _bus.on('coverageReport', (msg) => renderCoverageReport(msg.data || msg));
  _bus.on('lintReport', (msg) => renderLintReport(msg.data || msg));
  _bus.on('negotiationView', (msg) => renderNegotiationView(msg.data || msg));
  _bus.on('parallelProgress', (msg) => renderParallelProgress(msg.data || msg));
  _bus.on('taskSummary', (msg) => renderTaskSummary(msg.data || msg));
  _bus.on('ppaReport', (msg) => renderPPAReport(msg.data || msg));
}

// issue #93: PPA optimization report card. Backend emits 4 stages —
// baseline (initial Yosys+power evaluation), eval_round (per-iteration
// re-evaluation), improved (current better than best), not_improved
// (current ≤ best). Schema matches ppa_optimize_loop._ppa_from_qor.
function renderPPAReport(data) {
  if (!data || !data.stage) return;

  const stageLabels = {
    baseline: 'Baseline',
    eval_round: '迭代评估',
    improved: '改进',
    not_improved: '未改进',
  };
  const stageBadges = {
    baseline: 'info',
    eval_round: 'info',
    improved: 'pass',
    not_improved: 'warn',
  };
  const stage = data.stage;
  const round = data.round != null ? ` #${data.round}` : '';
  // 模块标识：多模块设计会跑多个 ppa loop，卡片必须标明属于哪个模块，
  // 否则所有 baseline 卡片标题雷同、无法区分（看起来像同一模块的值）。
  const moduleName = data.module
    || (data.rtl_path ? String(data.rtl_path).split('/').pop() : '');
  const title =
    'PPA 优化' + (moduleName ? ' · ' + escHtml(moduleName) : '') +
    ' · ' + (stageLabels[stage] || stage) + round +
    ' <span class="badge ' + (stageBadges[stage] || 'info') + '">' + escHtml(stage) + '</span>';

  // Pick the metrics block(s) to display. Stages baseline/eval_round carry
  // a single `ppa` field; improved/not_improved carry baseline_ppa + best/
  // current_ppa for side-by-side comparison.
  const blocks = [];
  if (data.ppa) {
    blocks.push({ label: stage === 'baseline' ? '初始指标' : '本轮指标', metrics: data.ppa });
  }
  if (data.baseline_ppa) {
    blocks.push({ label: 'Baseline', metrics: data.baseline_ppa });
  }
  if (data.previous_best_ppa) {
    blocks.push({ label: '上一最佳', metrics: data.previous_best_ppa });
  }
  if (data.best_ppa) {
    blocks.push({ label: '当前最佳', metrics: data.best_ppa });
  }
  if (data.current_ppa) {
    blocks.push({ label: '本轮结果', metrics: data.current_ppa });
  }

  // Render side-by-side mini-table comparing the same 5 metrics across
  // baseline / best / current — the user wants to see numbers, not prose.
  const metricKeys = ['area', 'delay_ns', 'wns', 'tns', 'power_w'];
  const metricLabels = {
    area: 'Area（µm²）',
    delay_ns: 'Delay（ns）',
    wns: 'WNS',
    tns: 'TNS',
    power_w: 'Power（W）',
  };
  const fmt = (v) => {
    if (v == null) return 'N/A';
    if (typeof v === 'number') {
      if (v === -1 || v === -1.0) return 'N/A';   // backend sentinel
      return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(3);
    }
    return escHtml(String(v));
  };

  let metricsHtml = '';
  if (blocks.length) {
    const colHeaders = blocks.map((b) => '<th>' + escHtml(b.label) + '</th>').join('');
    let rows = '';
    metricKeys.forEach((k) => {
      const cells = blocks.map((b) => '<td>' + fmt(b.metrics ? b.metrics[k] : null) + '</td>').join('');
      rows += '<tr><td><strong>' + escHtml(metricLabels[k]) + '</strong></td>' + cells + '</tr>';
    });
    metricsHtml =
      '<table class="mini-table"><thead><tr><th>指标</th>' + colHeaders + '</tr></thead><tbody>' +
      rows + '</tbody></table>';
  }

  // Improvement deltas (only on improved/not_improved stages).
  let improvementHtml = '';
  if (data.improvement && typeof data.improvement === 'object') {
    const entries = Object.entries(data.improvement);
    if (entries.length) {
      improvementHtml = '<div class="card-section" style="margin-top:6px"><strong>相对 Baseline 改进:</strong>';
      improvementHtml += '<ul style="margin:4px 0 0 0;padding-left:18px">';
      entries.forEach(([k, v]) => {
        const numv = Number(v);
        const badge = numv > 0 ? 'pass' : numv < 0 ? 'fail' : 'info';
        const sign = numv > 0 ? '+' : '';
        improvementHtml +=
          '<li>' + escHtml(metricLabels[k] || k) + ': ' +
          '<span class="badge ' + badge + '">' + sign + numv.toFixed(2) + '%</span></li>';
      });
      improvementHtml += '</ul></div>';
    }
  }

  // Strategy / Pareto context.
  const meta = [];
  if (data.strategy) meta.push('策略: <code>' + escHtml(data.strategy) + '</code>');
  if (typeof data.pareto_front_size === 'number') {
    meta.push('Pareto 前沿: ' + data.pareto_front_size);
  }
  const metaHtml = meta.length ? '<div style="margin-top:6px;font-size:11px;opacity:0.8">' + meta.join(' · ') + '</div>' : '';

  insertEl(createCard(title, metricsHtml + improvementHtml + metaHtml));
  scrollBottom();
}

function createCard(title, bodyHtml) {
  const el = document.createElement('div');
  el.className = 'card-container';
  el.innerHTML =
    '<div class="card-header"><span>' + title + '</span><span class="toggle-icon">' + CHEVRON_SVG + '</span></div>' +
    '<div class="card-body">' + bodyHtml + '</div>';
  el.querySelector('.card-header').addEventListener('click', () => el.classList.toggle('collapsed'));
  return el;
}

function renderPlan(data) {
  if (!data.milestones || !data.milestones.length) return;
  let html = '';
  data.milestones.forEach((m) => {
    const badge = m.status === 'done' ? 'pass' : m.status === 'active' ? 'info' : 'warn';
    html += '<div style="margin:3px 0"><span class="badge ' + badge + '">' + escHtml(m.status) + '</span> ' + escHtml(m.title || m.label || '') + '</div>';
  });
  insertEl(createCard('执行计划', html));
}

function renderSimReport(data) {
  if (!data.tests || !data.tests.length) return;
  let rows = '';
  data.tests.forEach((t) => {
    const icon = t.status === 'pass' ? '<span class="sim-pass">\u2713</span>' : '<span class="sim-fail">\u2717</span>';
    rows += '<tr><td>' + escHtml(t.name || '') + '</td><td>' + icon + ' ' + escHtml(t.status || '') + '</td><td>' + escHtml(t.message || t.detail || '') + '</td></tr>';
  });
  const html = (data.summary ? '<div class="card-section"><strong>摘要</strong>: ' + escHtml(data.summary) + '</div>' : '') +
    '<table class="mini-table"><thead><tr><th>测试</th><th>状态</th><th>信息</th></tr></thead><tbody>' + rows + '</tbody></table>';
  insertEl(createCard('仿真结果', html));
}

function renderCoverageReport(data) {
  const fmtPct = (value) => (value == null ? 'N/A' : Number(value).toFixed(1) + '%');
  const pctBadge = (value) => {
    if (value == null) return 'info';
    return value >= 90 ? 'pass' : value >= 70 ? 'warn' : 'fail';
  };
  const rows = [];
  if (data.overall_cov != null) {
    rows.push(['结构总覆盖率', fmtPct(data.overall_cov), pctBadge(data.overall_cov)]);
  }
  if (data.line_cov != null) {
    rows.push(['行覆盖率', fmtPct(data.line_cov), pctBadge(data.line_cov)]);
  }
  if (data.branch_cov != null) {
    rows.push(['分支覆盖率', fmtPct(data.branch_cov), pctBadge(data.branch_cov)]);
  }
  if (data.toggle_cov != null) {
    rows.push(['翻转覆盖率', fmtPct(data.toggle_cov), pctBadge(data.toggle_cov)]);
  }
  let gaps = '';
  if (data.gaps && data.gaps.length) {
    gaps = '<div style="margin-top:6px"><strong>覆盖空洞:</strong><ul style="margin-top:4px;padding-left:16px">';
    data.gaps.forEach((g) => { gaps += '<li>' + escHtml(typeof g === 'string' ? g : (g.description || g.file || '')) + '</li>'; });
    gaps += '</ul></div>';
  }
  const rowHtml = rows.map(([label, value, badge]) =>
    '<tr><td>' + escHtml(label) + '</td><td><span class="badge ' + badge + '">' + escHtml(value) + '</span></td></tr>'
  ).join('');
  const html =
    '<table class="mini-table"><tbody>' +
    rowHtml +
    '</tbody></table>' + gaps;
  insertEl(createCard('覆盖率报告', html));
}

function renderLintReport(data) {
  if (!data.errors || !data.errors.length) return;

  var toolErrors = [];
  var lintErrors = [];
  data.errors.forEach(function (e) {
    var rule = e.rule || '';
    if (rule === '_tool_error' || rule === '_invoke_error') {
      toolErrors.push(e);
    } else {
      lintErrors.push(e);
    }
  });

  var html = '';

  if (toolErrors.length) {
    toolErrors.forEach(function (e) {
      html += '<div class="tool-error-banner" style="padding:6px 10px;margin-bottom:6px;border-radius:4px;background:color-mix(in srgb, var(--vscode-testing-iconFailed,#f14c4c) 12%, var(--vscode-editorWidget-background));border:1px solid color-mix(in srgb, var(--vscode-testing-iconFailed,#f14c4c) 40%, transparent);color:var(--vscode-testing-iconFailed,#f14c4c);font-size:12px;">'
        + '<strong>⚠ 工具异常:</strong> ' + escHtml(e.message || '未知错误')
        + '</div>';
    });
  }

  if (lintErrors.length) {
    var rows = '';
    lintErrors.forEach(function (e) {
      var sev = e.severity === 'error' ? 'fail' : 'warn';
      var rawFile = e.file || '';
      var fileName = rawFile.split('/').pop() || rawFile;
      var loc = fileName ? (fileName + ':' + (e.line || '')) : (e.line ? String(e.line) : '-');
      var msg = e.message || e.rule || '';
      rows += '<tr><td style="font-family:var(--mono)">' + escHtml(loc) + '</td><td><span class="badge ' + sev + '">' + escHtml(e.severity || 'error') + '</span></td><td>' + escHtml(msg) + '</td></tr>';
    });
    html += '<table class="mini-table"><thead><tr><th>位置</th><th>级别</th><th>信息</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  var autofix = data.auto_fixable ? ' <span class="badge info">可自动修复</span>' : '';
  insertEl(createCard('Lint 报告' + autofix, html));
}

function renderNegotiationView(data) {
  let persps = '';
  (data.perspectives || []).forEach((p) => {
    const conf = p.confidence != null ? '<span class="confidence">(' + (p.confidence * 100).toFixed(0) + '%)</span>' : '';
    persps += '<div class="perspective"><span class="role-name">' + escHtml(p.role || '') + '</span>' + conf + '<div style="margin-top:4px">' + escHtml(p.claim || '') + '</div></div>';
  });
  const html =
    '<div class="card-section"><strong>议题:</strong> ' + escHtml(data.issue || '') + '</div>' +
    persps +
    (data.recommendation ? '<div class="card-section" style="margin-top:8px"><strong>推荐:</strong> ' + escHtml(data.recommendation) + '</div>' : '');
  insertEl(createCard('团队分析', html));
}

function _ppStatusBadge(status) {
  if (status === 'done' || status === 'merged' || status === 'completed') return 'pass';
  if (status === 'running' || status === 'merging') return 'info';
  if (status === 'error' || status === 'conflict') return 'fail';
  if (status === 'review') return 'review';
  if (status === 'skipped' || status === 'discarded') return 'muted';
  return 'warn';
}

function _ppStatusLabel(status) {
  var labels = {
    worktree_created: '工作区就绪',
    running: '生成中',
    done: '已完成',
    merging: '合并中',
    merged: '已合并',
    waiting: '等待中',
    error: '错误',
    conflict: '冲突',
    completed: '完成',
    review: '待审核',
    skipped: '已跳过',
    discarded: '已放弃',
  };
  return labels[status] || status || '';
}

function _ppPhaseLabel(phase) {
  var labels = {
    preparing: '准备工作区',
    generating: '并行生成中',
    generated: '生成完成',
    review: '等待审核',
    merging: '合并分支',
    completed: '全部完成',
    conflict: '合并冲突',
    discarded: '已放弃',
  };
  return labels[phase] || phase || '';
}

function _ppBuildBody(data) {
  var phase = data.phase || '';
  var phaseBadge = phase === 'completed' ? 'pass' : phase === 'conflict' ? 'fail' : phase === 'review' ? 'review' : phase === 'discarded' ? 'muted' : 'info';
  var html = '<div class="pp-phase"><span class="badge ' + phaseBadge + '">' + escHtml(_ppPhaseLabel(phase)) + '</span>';
  if (data.duration_ms) {
    html += '<span class="pp-duration">' + (data.duration_ms / 1000).toFixed(1) + 's</span>';
  }
  html += '</div>';

  (data.tracks || []).forEach(function (t) {
    var pct = t.progress != null ? t.progress : t.status === 'done' || t.status === 'merged' || t.status === 'completed' ? 100 : t.status === 'running' || t.status === 'merging' ? 50 : 0;
    var badge = _ppStatusBadge(t.status);
    html += '<div class="pp-track">';
    html += '<div class="pp-track-header"><span class="pp-track-name">' + escHtml(t.name || '') + '</span><span class="badge ' + badge + '">' + escHtml(_ppStatusLabel(t.status)) + '</span></div>';
    if (t.current_step) {
      html += '<div class="pp-track-step">' + escHtml(t.current_step) + '</div>';
    }
    html += '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
    if (t.files && t.files.length) {
      html += '<div class="pp-track-files">';
      t.files.forEach(function (f) {
        html += '<a class="file-link pp-file-link" data-path="' + escHtml(f) + '" href="#">' + escHtml(f) + '</a>';
      });
      html += '</div>';
    }
    html += '</div>';
  });

  if (data.conflicts && data.conflicts.length) {
    html += '<div class="pp-conflicts"><strong>冲突文件:</strong>';
    data.conflicts.forEach(function (f) {
      html += '<div class="pp-conflict-file">' + escHtml(f) + '</div>';
    });
    html += '</div>';
  }

  return html;
}

function renderParallelProgress(data) {
  var area = getMsgArea();
  if (!area) return;

  var taskId = data.task_id || '_default';
  var selector = '.parallel-progress-card[data-task-id="' + taskId + '"]';
  var existing = area.querySelector(selector);

  if (existing) {
    var wasCollapsed = existing.classList.contains('collapsed');
    existing.querySelector('.card-body').innerHTML = _ppBuildBody(data);
    if (wasCollapsed) existing.classList.add('collapsed');
    _ppBindFileLinks(existing);
    scrollBottom();
    return;
  }

  var card = createCard('并行进度', _ppBuildBody(data));
  card.classList.add('parallel-progress-card');
  card.setAttribute('data-task-id', taskId);
  _ppBindFileLinks(card);
  insertEl(card);
}

function _ppBindFileLinks(container) {
  container.querySelectorAll('.pp-file-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      if (_vscode) {
        _vscode.postMessage({ type: 'openFile', path: link.dataset.path });
      }
    });
  });
}

/* ── Task Summary Card (MVP6) ── */

const _TASK_TYPE_TITLES = {
  rtl_generation: 'RTL 模块生成',
  rtl_fix: 'RTL 修复',
  rtl_review: 'RTL 审查',
  code_understanding: '代码分析',
  lint_fix: 'Lint 修复',
  simulation: '仿真结果',
  testbench_generation: 'TestBench 生成',
  spec_analysis: 'Spec/架构分析',
  other: '任务完成',
};

const _VERDICT_ICONS = { success: '\u2705', warning: '\u26A0\uFE0F', failure: '\u274C' };

function _fileLink(path) {
  if (!path) return '';
  return '<a class="file-link" data-path="' + escHtml(path) + '" href="#">' + escHtml(path) + '</a>';
}

function _renderRtlGeneration(sd) {
  let html = '<table class="mini-table"><tbody>';
  if (sd.module_name) html += '<tr><td>模块</td><td><strong>' + escHtml(sd.module_name) + '</strong></td></tr>';
  if (sd.file_path) html += '<tr><td>文件</td><td>' + _fileLink(sd.file_path) + '</td></tr>';
  if (sd.port_count != null) html += '<tr><td>端口</td><td>' + sd.port_count + ' (' + (sd.input_count || 0) + ' in, ' + (sd.output_count || 0) + ' out)</td></tr>';
  if (sd.line_count) html += '<tr><td>行数</td><td>' + sd.line_count + '</td></tr>';
  html += '</tbody></table>';
  if (sd.review_verdict) {
    const rvBadge = sd.review_verdict === 'PASS' ? 'pass' : sd.review_verdict === 'BLOCK' ? 'fail' : 'warn';
    html += '<div style="margin-top:6px">Review: <span class="badge ' + rvBadge + '">' + escHtml(sd.review_verdict) + '</span>';
    html += ' (' + (sd.critical_count || 0) + ' critical, ' + (sd.warning_count || 0) + ' warning)</div>';
  }
  return html;
}

function _renderSimulation(sd) {
  const passIcon = sd.sim_result === 'PASS' ? '<span class="sim-pass">\u2713</span>' : '<span class="sim-fail">\u2717</span>';
  let html = '<div style="margin-bottom:6px">' + passIcon + ' <strong>' + escHtml(sd.sim_result || 'N/A') + '</strong>';
  if (sd.loops_executed != null) html += ' (debug 轮数: ' + sd.loops_executed + ')';
  html += '</div>';
  if (sd.rtl_path) html += '<div>RTL: ' + _fileLink(sd.rtl_path) + '</div>';
  if (sd.tb_path) html += '<div>TB: ' + _fileLink(sd.tb_path) + '</div>';
  const fixes = sd.debug_fixes_list || [];
  if (fixes.length) {
    html += '<div style="margin-top:6px"><strong>修复历史:</strong><ul style="margin-top:2px;padding-left:16px">';
    fixes.forEach((f) => { html += '<li>' + escHtml(typeof f === 'string' ? f : JSON.stringify(f)) + '</li>'; });
    html += '</ul></div>';
  }
  return html;
}

function _renderRtlReview(sd) {
  const rvBadge = sd.review_verdict === 'PASS' ? 'pass' : sd.review_verdict === 'BLOCK' ? 'fail' : 'warn';
  let html = '<div style="margin-bottom:6px">判定: <span class="badge ' + rvBadge + '">' + escHtml(sd.review_verdict || 'N/A') + '</span></div>';
  const findings = sd.findings || [];
  if (findings.length) {
    html += '<table class="mini-table"><thead><tr><th>检查项</th><th>状态</th><th>说明</th></tr></thead><tbody>';
    findings.forEach((f) => {
      if (typeof f !== 'object') return;
      const st = (f.status || f.severity || '').toUpperCase();
      const badge = st === 'PASS' ? 'pass' : st === 'CRITICAL' || st === 'FAIL' ? 'fail' : 'warn';
      html += '<tr><td>' + escHtml(f.id || f.name || '') + '</td><td><span class="badge ' + badge + '">' + escHtml(st) + '</span></td><td>' + escHtml(f.detail || f.message || '') + '</td></tr>';
    });
    html += '</tbody></table>';
  }
  return html;
}

function _renderLintFix(sd) {
  let html = '<div>状态: <strong>' + escHtml(sd.success_status || 'N/A') + '</strong>';
  if (sd.rounds_executed != null) html += ' (' + sd.rounds_executed + ' 轮)';
  html += '</div>';
  if (sd.file_path) html += '<div>文件: ' + _fileLink(sd.file_path) + '</div>';
  return html;
}

function _renderDefault(sd) {
  let html = '';
  if (sd.file_path) html += '<div>文件: ' + _fileLink(sd.file_path) + '</div>';
  if (sd.module_name) html += '<div>模块: <strong>' + escHtml(sd.module_name) + '</strong></div>';
  return html || '<div>详情见上方对话。</div>';
}

function renderTaskSummary(data) {
  const taskType = data.task_type || 'other';
  const sd = data.structured_data || {};

  const hasUsefulData = (sd.module_name && sd.module_name !== 'unknown')
    || sd.review_verdict
    || sd.sim_result
    || (sd.file_path && sd.line_count > 10);
  if (!hasUsefulData) return;

  let bodyHtml = '';
  if (taskType === 'rtl_generation') bodyHtml = _renderRtlGeneration(sd);
  else if (taskType === 'simulation') bodyHtml = _renderSimulation(sd);
  else if (taskType === 'rtl_review') bodyHtml = _renderRtlReview(sd);
  else if (taskType === 'lint_fix') bodyHtml = _renderLintFix(sd);
  else bodyHtml = _renderDefault(sd);

  const card = createCard('详细数据', bodyHtml);
  card.classList.add('task-summary-card', 'collapsed');

  card.querySelectorAll('.file-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      if (_vscode) {
        _vscode.postMessage({ type: 'openFile', path: link.dataset.path });
      }
    });
  });

  insertEl(card);
}
