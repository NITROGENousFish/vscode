import { escHtml, CHEVRON_SVG } from '../core/utils.js';
import { insertEl } from './dom.js';
import { renderMarkdown } from './messageRenderer.js';
import { getActiveSessionId } from './session.js';

let _bus, _vscode;
let actionBar, actionBarTitle, actionBarButtons;
let pendingConfirm = null;

export function init(deps) {
  _bus = deps.bus;
  _vscode = deps.vscode;

  actionBar = document.getElementById('actionBar');
  actionBarTitle = document.getElementById('actionBarTitle');
  actionBarButtons = document.getElementById('actionBarButtons');

  _bus.on('confirmRequest', (msg) => {
    const sessionId = msg.sessionId;
    const isBackground = msg._isBackground;
    renderConfirmRequest(msg.data || msg, sessionId, isBackground);
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.pendingConfirm = pendingConfirm;
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    pendingConfirm = s.pendingConfirm || null;
  });

  _bus.on('ui:sessionSwitched', (data) => {
    const s = data.session;
    if (s && s.pendingConfirm) {
      _restoreActionBar(s.pendingConfirm);
    } else {
      hideActionBar();
    }
  });

  _bus.on('ui:clearSession', () => {
    hideActionBar();
  });

  _bus.on('taskComplete', (msg) => {
    const sid = msg.sessionId;
    if (!sid || sid === getActiveSessionId()) {
      hideActionBar();
    }
  });

  // Backend has decided this confirm card was auto-resolved by timeout
  // (issue #51 comment 2). Disable the card's interactive controls,
  // mark which option was chosen, surface a small "已自动确认" badge,
  // and dismiss the action bar so the user can see at a glance that
  // the popup is no longer blocking anything.
  _bus.on('confirmAutoResolved', (msg) => {
    const data = msg.data || msg;
    const requestId = data && data.request_id;
    if (!requestId) return;
    handleAutoResolved(requestId, data.action, data.reason || 'timeout');
  });
}

function handleAutoResolved(requestId, action, reason) {
  const card = document.querySelector('.card-container[data-request-id="' + requestId + '"]');
  if (card) {
    card.querySelectorAll('.card-btn, .agent-ask-opt').forEach((b) => { b.disabled = true; });
    if (action) {
      const chosen = card.querySelector('[data-action="' + action + '"]');
      if (chosen && !chosen.textContent.includes('✓')) {
        chosen.textContent += ' ✓';
      }
    }
    if (!card.classList.contains('auto-resolved')) {
      card.classList.add('auto-resolved');
      const headerLeft = card.querySelector('.card-header > span:first-child');
      if (headerLeft) {
        const badge = document.createElement('span');
        badge.className = 'auto-resolved-badge';
        const reasonText = reason === 'timeout' ? '超时' : reason;
        badge.textContent = ' · 已自动确认（' + reasonText + '）';
        headerLeft.appendChild(badge);
      }
    }
  }
  if (pendingConfirm && pendingConfirm.requestId === requestId) {
    hideActionBar();
    pendingConfirm = null;
  }
}

function renderConfirmRequest(data, sessionId, isBackground) {
  _bus.emit('ui:hideThinking', {});
  const isAgentAsk = data.card_type === 'agent_ask';
  const isWorktreeApply = data.card_type === 'worktree_apply';

  if (isAgentAsk) {
    renderAgentAskCard(data, sessionId, isBackground);
    return;
  }

  if (isWorktreeApply) {
    renderWorktreeApplyCard(data, sessionId, isBackground);
    return;
  }

  // ── 验证策略推荐卡片 ──
  if (data.card_type === 'verification_strategy_recommend') {
    renderVerificationStrategyCard(data, sessionId, isBackground);
    return;
  }

  // ── 验证升级提示卡片 ──
  if (data.card_type === 'verification_upgrade_prompt') {
    renderVerificationUpgradeCard(data, sessionId, isBackground);
    return;
  }

  const el = document.createElement('div');
  el.className = 'card-container';
  el.setAttribute('data-request-id', data.request_id || '');
  const titleMap = {
    spec_confirm: 'Spec 分析结果',
    arch_confirm: '微架构设计',
    diff_confirm: 'Diff 审查',
    lint_escalation: 'Lint 异常',
    sim_fail_decision: '仿真失败决策',
    max_loops_reached: '循环上限',
    coverage_decision: '覆盖率决策',
    error_escalation: '异常升级',
    VERIFICATION_GROUP_REVIEW: '验证阶段审查',
    VERIFICATION_HUMAN_CHECK: '验证人工审查',
  };
  let title = titleMap[data.card_type] || (data.card_type || '确认');
  if (data.hook_id) title = '[' + data.hook_id + '] ' + title;

  let bodyHtml = '';
  let rawContent = '';

  // ── Diff confirm: show file + op + line stats (diff text lives in the
  //     collapsed details below). ──
  if (data.card_type === 'diff_confirm' && data.card_data) {
    var cd = data.card_data;
    var opLabel = cd.op === 'write_file' ? '新建/覆盖文件' : cd.op === 'edit_file' ? '编辑文件' : (cd.op || '修改');
    var lineInfo = '';
    if (typeof cd.old_lines === 'number' && typeof cd.new_lines === 'number') {
      var delta = cd.new_lines - cd.old_lines;
      var sign = delta >= 0 ? '+' : '';
      lineInfo = '<span class="diff-line-stat">' + cd.old_lines + ' → ' + cd.new_lines + ' 行 (<span class="' + (delta >= 0 ? 'diff-add' : 'diff-del') + '">' + sign + delta + '</span>)</span>';
    }
    bodyHtml =
      '<div class="spec-stream-body">' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
      '<span class="badge info">' + escHtml(opLabel) + '</span>' +
      '<code style="font-size:12px">' + escHtml(cd.file_path || '') + '</code>' +
      '</div>' +
      lineInfo +
      (cd.diff ? '<details style="margin-top:8px"><summary>查看 Diff 文本</summary><pre class="diff-block" style="max-height:200px;overflow:auto;font-size:11px;margin:4px 0">' + escHtml(cd.diff.slice(0, 3000)) + '</pre></details>' : '') +
      '</div>';
  }

  if (!bodyHtml && data.card_data) {
    const specRaw = data.card_data.spec_result || data.card_data.spec || data.card_data.arch_result || '';
    if (specRaw) {
      rawContent = String(specRaw);
      bodyHtml = '<div class="spec-stream-body"><div class="markdown-body">' + renderMarkdown(rawContent) + '</div></div>';
    } else if (data.card_data.context) {
      rawContent = String(data.card_data.context);
      bodyHtml = '<div class="spec-stream-body"><div class="markdown-body">' + renderMarkdown(rawContent) + '</div></div>';
    } else {
      const nonEmptyEntries = typeof data.card_data === 'object' && data.card_data !== null
        ? Object.entries(data.card_data).filter(([, v]) => v !== '' && v !== null && v !== undefined)
        : [];
      if (nonEmptyEntries.length === 0 && typeof data.card_data === 'object') {
        rawContent = '';
        bodyHtml = '<div class="spec-stream-body" style="color:var(--vscode-errorForeground);padding:8px">'
          + '分析未能生成结果，请点击下方按钮选择「修改」重试，或检查模型配置。</div>';
      } else {
        rawContent = typeof data.card_data === 'string' ? data.card_data : JSON.stringify(data.card_data, null, 2);
        let tableRows = '';
        if (nonEmptyEntries.length > 0) {
          for (const [k, val] of nonEmptyEntries) {
            const valStr = typeof val === 'object' ? JSON.stringify(val) : String(val);
            tableRows += '<tr><td style="color:var(--vscode-descriptionForeground);white-space:nowrap;width:30%">' + escHtml(k) + '</td><td style="font-family:var(--mono);word-break:break-word">' + escHtml(valStr) + '</td></tr>';
          }
        } else {
          tableRows += '<tr><td style="color:var(--vscode-descriptionForeground);width:30%">Data</td><td style="font-family:var(--mono);word-break:break-word">' + escHtml(String(data.card_data)) + '</td></tr>';
        }
        bodyHtml = '<div class="spec-stream-body"><table class="mini-table" style="margin:0"><tbody>' + tableRows + '</tbody></table></div>';
      }
    }
  }

  const savable = (data.card_type === 'spec_confirm' || data.card_type === 'arch_confirm') && rawContent;
  const saveBtn = savable ? '<button class="card-save-btn" data-save="1"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M13.354 4.354l-3.708-3.708A.5.5 0 0 0 9.293.5H2.5A1.5 1.5 0 0 0 1 2v12a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 15 14V5.207a.5.5 0 0 0-.146-.354zM10 2v3H5V2h5zm4 12a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 2 14V2a.5.5 0 0 1 .5-.5H4v3.5A.5.5 0 0 0 4.5 5.5h6a.5.5 0 0 0 .5-.5V1.707L14 4.707V14z"/></svg>保存</button>' : '';

  let actionsHtml = '<div class="card-actions">';
  let hasInput = false;
  let options = data.options || [];
  if (options.length) {
    options.forEach((opt) => {
      const cls = opt.is_default ? 'card-btn primary' : 'card-btn';
      actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + '</button>';
      if (opt.needs_input) hasInput = true;
    });
  } else {
    options = [
      { action_id: 'reject', label: '关闭', is_default: true },
    ];
    actionsHtml += '<button class="card-btn primary" data-action="reject">关闭</button>';
  }
  actionsHtml += '</div>';
  // Always render a free-form textarea — issue #51 comment 3. Cards
  // previously only showed it when an option had needs_input=true, which
  // meant most cards offered no way to attach a comment to the click.
  // hasInput is preserved as a hint for placeholder wording: when
  // needs_input was set the input is "expected", otherwise it's "可选".
  const inputPlaceholder = hasInput ? '输入备注...' : '可选备注（留空使用默认）...';
  actionsHtml += '<textarea class="confirm-input" placeholder="' + inputPlaceholder + '" rows="2"></textarea>';

  el.innerHTML =
    '<div class="card-header"><span>' + title + '</span><span style="display:flex;align-items:center">' + saveBtn + '<span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div>' +
    '<div class="card-body">' + bodyHtml + actionsHtml + '</div>';
  el.querySelector('.card-header').addEventListener('click', (e) => {
    if (e.target.closest('.card-save-btn')) return;
    el.classList.toggle('collapsed');
  });

  if (savable) {
    el.querySelector('.card-save-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      _vscode.postMessage({ type: 'saveContent', content: rawContent, suggestedName: data.card_type === 'spec_confirm' ? 'spec.md' : 'architecture.md' });
      this.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z"/></svg>已保存';
      this.disabled = true;
    });
  }

  const ownerSessionId = sessionId;
  const confirmAction = (action, comment) => {
    _vscode.postMessage({ type: 'confirmResponse', sessionId: ownerSessionId, requestId: data.request_id, action, comment });
    el.querySelectorAll('.card-btn').forEach((b) => { b.disabled = true; });
    const chosen = el.querySelector('[data-action="' + action + '"]');
    if (chosen) chosen.textContent += ' \u2713';
    hideActionBar();
    pendingConfirm = null;
  };

  el.querySelectorAll('.card-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      const commentEl = el.querySelector('.confirm-input');
      confirmAction(action, commentEl ? commentEl.value : undefined);
    });
  });

  insertEl(el);
  const confirmInfo = { requestId: data.request_id, el, confirmAction, cardType: data.card_type || '确认', options };
  pendingConfirm = confirmInfo;
  if (!isBackground) {
    showActionBar(data.card_type || '确认', options, data.request_id, confirmAction);
  }
}

/**
 * Render agent_ask cards with distinct styling and multi-question support.
 * agent_ask cards have a blue accent, question icon, and always show free text input.
 */
function renderAgentAskCard(data, sessionId, isBackground) {
  const el = document.createElement('div');
  el.className = 'card-container agent-ask-card';
  el.setAttribute('data-request-id', data.request_id || '');

  const contextText = (data.card_data && data.card_data.context) ? data.card_data.context : '';
  const questions = (data.card_data && data.card_data.questions) || [];
  const options = data.options || [];

  let bodyHtml = '';
  if (contextText) {
    bodyHtml += '<div class="agent-ask-context">' + escHtml(contextText) + '</div>';
  }

  if (questions.length > 0) {
    bodyHtml += '<div class="agent-ask-questions">';
    questions.forEach((q) => {
      bodyHtml += '<div class="agent-ask-question" data-qid="' + escHtml(q.question_id || '') + '">';
      bodyHtml += '<div class="agent-ask-q-prompt">' + escHtml(q.prompt || '') + '</div>';
      bodyHtml += '<div class="agent-ask-q-options">';
      (q.options || []).forEach((opt) => {
        bodyHtml += '<button class="agent-ask-opt" data-qid="' + escHtml(q.question_id || '') + '" data-val="' + escHtml(opt.action_id || opt.label || '') + '">' + escHtml(opt.label || opt.action_id || '') + '</button>';
      });
      bodyHtml += '</div></div>';
    });
    bodyHtml += '</div>';
  }

  let actionsHtml = '<div class="card-actions">';
  if (options.length) {
    options.forEach((opt) => {
      const cls = opt.is_default ? 'card-btn primary' : 'card-btn';
      actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + '</button>';
    });
  } else {
    actionsHtml += '<button class="card-btn primary" data-action="confirm">确认</button>';
    actionsHtml += '<button class="card-btn" data-action="skip">跳过</button>';
    options.push({ action_id: 'confirm', label: '确认', is_default: true });
    options.push({ action_id: 'skip', label: '跳过' });
  }
  actionsHtml += '</div>';
  actionsHtml += '<textarea class="confirm-input" placeholder="输入自定义说明..." rows="2"></textarea>';

  el.innerHTML =
    '<div class="card-body">' + bodyHtml + actionsHtml + '</div>';

  const selectedAnswers = {};
  const inputEl = el.querySelector('.confirm-input');
  const _CUSTOM_KEYS = new Set(['custom', '自定义', '自由输入', '自定义配置', '自定义深度', '自定义位宽']);

  el.querySelectorAll('.agent-ask-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.getAttribute('data-qid');
      el.querySelectorAll('.agent-ask-opt[data-qid="' + qid + '"]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      const val = btn.getAttribute('data-val');
      selectedAnswers[qid] = val;
      if (_CUSTOM_KEYS.has(val) && inputEl) inputEl.classList.add('visible');
    });
  });

  const ownerSessionId = sessionId;
  const confirmAction = (action, comment) => {
    const answersStr = Object.entries(selectedAnswers).map(([k, v]) => k + '=' + v).join(', ');
    const fullComment = [answersStr, comment].filter(Boolean).join('; ');
    _vscode.postMessage({ type: 'confirmResponse', sessionId: ownerSessionId, requestId: data.request_id, action, comment: fullComment });
    el.querySelectorAll('.card-btn, .agent-ask-opt').forEach((b) => { b.disabled = true; });
    const chosen = el.querySelector('[data-action="' + action + '"]');
    if (chosen) chosen.textContent += ' \u2713';
    hideActionBar();
    pendingConfirm = null;
  };

  el.querySelectorAll('.card-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      if (_CUSTOM_KEYS.has(action) && inputEl) {
        inputEl.classList.add('visible');
        inputEl.focus();
        return;
      }
      const commentEl = el.querySelector('.confirm-input');
      confirmAction(action, commentEl && commentEl.classList.contains('visible') ? commentEl.value : undefined);
    });
  });

  if (inputEl) {
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        confirmAction('custom', inputEl.value);
      }
    });
  }

  insertEl(el);
  pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: 'agent_ask', options };
}

/**
 * Render a worktree apply review card with diff preview and Apply/Discard buttons.
 */
function renderWorktreeApplyCard(data, sessionId, isBackground) {
  const el = document.createElement('div');
  el.className = 'card-container wt-apply-card';
  el.setAttribute('data-request-id', data.request_id || '');

  const cd = data.card_data || {};
  const moduleName = cd.module_name || 'module';
  const tracks = cd.tracks || [];

  let bodyHtml = '<div class="wt-apply-header">'
    + '<span class="wt-apply-module">' + escHtml(moduleName) + '</span>'
    + '<span class="wt-apply-hint">并行生成完成，请审核变更后选择应用</span>'
    + '</div>';

  tracks.forEach(function (t) {
    const files = t.files || [];
    const addCount = t.additions || 0;
    const delCount = t.deletions || 0;
    const diffText = t.diff_text || '';
    const branchName = t.branch || '';

    bodyHtml += '<div class="wt-apply-track">';
    bodyHtml += '<div class="wt-apply-track-header">'
      + '<span class="wt-apply-track-name">' + escHtml(t.name || '') + '</span>'
      + '<span class="wt-apply-stat">'
      + '<span class="wt-stat-add">+' + addCount + '</span>'
      + '<span class="wt-stat-del">-' + delCount + '</span>'
      + '</span>'
      + '</div>';

    if (branchName) {
      bodyHtml += '<div class="wt-apply-branch">分支: <code>' + escHtml(branchName) + '</code></div>';
    }

    if (files.length) {
      bodyHtml += '<div class="wt-apply-files">';
      files.forEach(function (f) {
        const actionIcon = f.action === 'A' ? '＋' : f.action === 'D' ? '－' : '∆';
        const actionCls = f.action === 'A' ? 'add' : f.action === 'D' ? 'del' : 'mod';
        bodyHtml += '<div class="wt-apply-file ' + actionCls + '">'
          + '<span class="wt-file-action">' + actionIcon + '</span>'
          + '<a class="file-link wt-file-link" data-path="' + escHtml(f.path) + '" href="#">' + escHtml(f.path) + '</a>'
          + '<span class="wt-file-stat">'
          + (f.additions ? '<span class="wt-stat-add">+' + f.additions + '</span>' : '')
          + (f.deletions ? '<span class="wt-stat-del">-' + f.deletions + '</span>' : '')
          + '</span>'
          + '</div>';
      });
      bodyHtml += '</div>';
    }

    if (diffText) {
      bodyHtml += '<details class="wt-apply-diff-details">'
        + '<summary>查看 Diff</summary>'
        + '<pre class="wt-apply-diff">' + _colorDiff(diffText) + '</pre>'
        + '</details>';
    }

    bodyHtml += '</div>';
  });

  let actionsHtml = '<div class="card-actions wt-apply-actions">';
  const options = data.options || [];
  if (options.length) {
    options.forEach(function (opt) {
      const cls = opt.is_default ? 'card-btn primary' : opt.action_id === 'discard' ? 'card-btn danger' : 'card-btn';
      actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + '</button>';
    });
  } else {
    actionsHtml += '<button class="card-btn danger" data-action="discard">全部放弃</button>';
  }
  actionsHtml += '</div>';

  el.innerHTML =
    '<div class="card-header"><span>Worktree 审核: ' + escHtml(moduleName) + '</span><span class="toggle-icon">' + CHEVRON_SVG + '</span></div>'
    + '<div class="card-body">' + bodyHtml + actionsHtml + '</div>';

  el.querySelector('.card-header').addEventListener('click', function (e) {
    el.classList.toggle('collapsed');
  });

  // File link click handler
  el.querySelectorAll('.wt-file-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      if (_vscode) {
        _vscode.postMessage({ type: 'openFile', path: link.dataset.path });
      }
    });
  });

  const ownerSessionId = sessionId;
  const confirmAction = function (action) {
    _vscode.postMessage({
      type: 'confirmResponse',
      sessionId: ownerSessionId,
      requestId: data.request_id,
      action: action,
    });
    el.querySelectorAll('.card-btn').forEach(function (b) { b.disabled = true; });
    const chosen = el.querySelector('[data-action="' + action + '"]');
    if (chosen) chosen.textContent += ' \u2713';
    hideActionBar();
    pendingConfirm = null;
  };

  el.querySelectorAll('.card-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      confirmAction(btn.getAttribute('data-action'));
    });
  });

  const effectiveOptions = options.length ? options : [
    { action_id: 'discard', label: '全部放弃', is_default: true },
  ];
  insertEl(el);
  const confirmInfo = { requestId: data.request_id, el, confirmAction, cardType: 'Worktree 审核', options: effectiveOptions };
  pendingConfirm = confirmInfo;
  if (!isBackground) {
    showActionBar('Worktree 审核', effectiveOptions, data.request_id, confirmAction);
  }
}

function _colorDiff(text) {
  return text.split('\n').map(function (line) {
    var safe = escHtml(line);
    if (line.startsWith('+++') || line.startsWith('---')) {
      return '<span class="diff-meta">' + safe + '</span>';
    }
    if (line.startsWith('@@')) {
      return '<span class="diff-hunk">' + safe + '</span>';
    }
    if (line.startsWith('+')) {
      return '<span class="diff-add">' + safe + '</span>';
    }
    if (line.startsWith('-')) {
      return '<span class="diff-del">' + safe + '</span>';
    }
    return safe;
  }).join('\n');
}

function _restoreActionBar(info) {
  if (!info || !info.confirmAction) return;
  showActionBar(info.cardType || '确认', info.options || [], info.requestId, info.confirmAction);
}

function showActionBar(cardType, options, requestId, confirmFn) {
  actionBarTitle.textContent = '待确认: ' + cardType;
  actionBarButtons.innerHTML = '';
  options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.className = 'action-bar-btn' + (opt.is_default ? ' primary' : '');
    btn.textContent = opt.label || opt.action_id;
    btn.addEventListener('click', () => confirmFn(opt.action_id));
    actionBarButtons.appendChild(btn);
  });
  actionBar.classList.remove('hidden');
}

function hideActionBar() {
  actionBar.classList.add('hidden');
  actionBarButtons.innerHTML = '';
  pendingConfirm = null;
}

// ── 验证策略推荐卡片 ──
function renderVerificationStrategyCard(data, sessionId, isBackground) {
  const d = data.card_data || {};
  const el = document.createElement('div');
  el.className = 'card-container';
  el.setAttribute('data-request-id', data.request_id || '');

  const complexityLabel = { low: '低', medium: '中', high: '高' }[d.complexity] || d.complexity;
  const recommendedLabel = d.recommended_pattern === 'verification_pipeline' ? '完整验证（pipeline）' : '快速验证（sim_flow）';

  let statsHtml = '<div style="margin:8px 0;font-size:13px;line-height:1.6">';
  statsHtml += '<div><b>RTL 模块：</b>' + (d.rtl_stats || '未检测到') + '</div>';
  statsHtml += '<div><b>复杂度：</b>' + complexityLabel + '</div>';
  if (d.has_spec) statsHtml += '<div><b>Spec 文档：</b>已检测到</div>';
  if (d.has_tag_document) statsHtml += '<div><b>标签文档：</b>已存在</div>';
  if (d.has_testbench) statsHtml += '<div><b>Testbench：</b>已存在</div>';
  statsHtml += '</div>';

  let reasonHtml = '<div style="margin:8px 0;padding:8px 12px;border-radius:4px;'
    + 'background:var(--vscode-textBlockQuote-background);font-size:13px">'
    + '<b>推荐：</b>' + recommendedLabel + '<br>'
    + (d.reason || '') + '</div>';

  el.innerHTML = '<div class="card-header">'
    + '<span>[H18] 验证策略推荐</span>'
    + '<span style="display:flex;align-items:center"><span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div>'
    + '<div class="card-body">' + statsHtml + reasonHtml
    + '<div class="card-actions">'
    + '<button class="card-btn" data-action="sim_flow">快速验证</button>'
    + '<button class="card-btn primary" data-action="verification_pipeline">完整验证</button>'
    + '<button class="card-btn" data-action="auto">AI 决定</button>'
    + '</div></div>';

  el.querySelector('.card-header').addEventListener('click', (e) => {
    el.classList.toggle('collapsed');
  });

  const ownerSessionId = sessionId;
  const confirmAction = (action, comment) => {
    _vscode.postMessage({ type: 'confirmResponse', sessionId: ownerSessionId, requestId: data.request_id, action, comment: comment || '' });
    el.querySelectorAll('.card-btn').forEach(b => { b.disabled = true; });
    const chosen = el.querySelector('[data-action="' + action + '"]');
    if (chosen) chosen.textContent += ' \u2713';
    hideActionBar();
    pendingConfirm = null;
  };

  el.querySelectorAll('.card-btn').forEach(btn => {
    btn.addEventListener('click', () => confirmAction(btn.getAttribute('data-action')));
  });

  const options = (data.options || []).length > 0 ? data.options : [
    { action_id: 'sim_flow', label: '快速验证' },
    { action_id: 'verification_pipeline', label: '完整验证', is_default: true },
    { action_id: 'auto', label: 'AI 决定' },
  ];
  insertEl(el);
  pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: '验证策略推荐', options };
  if (!isBackground) {
    showActionBar('验证策略推荐', options, data.request_id, confirmAction);
  }
}

// ── 验证升级提示卡片 ──
function renderVerificationUpgradeCard(data, sessionId, isBackground) {
  const d = data.card_data || {};
  const el = document.createElement('div');
  el.className = 'card-container';
  el.setAttribute('data-request-id', data.request_id || '');

  let bodyHtml = '<div style="margin:8px 0;font-size:13px;line-height:1.6">';
  bodyHtml += '<div style="margin-bottom:8px">' + (d.message || '仿真已通过，是否提升验证质量？') + '</div>';
  if (d.rtl_path) bodyHtml += '<div><b>RTL：</b><code>' + escHtml(d.rtl_path) + '</code></div>';
  if (d.tb_path) bodyHtml += '<div><b>TB：</b><code>' + escHtml(d.tb_path) + '</code></div>';
  if (d.loops_executed) bodyHtml += '<div><b>仿真轮次：</b>' + d.loops_executed + '</div>';
  bodyHtml += '</div>';

  el.innerHTML = '<div class="card-header">'
    + '<span>[H19] 验证升级</span>'
    + '<span style="display:flex;align-items:center"><span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div>'
    + '<div class="card-body">' + bodyHtml
    + '<div class="card-actions">'
    + '<button class="card-btn" data-action="pipeline">启动结构化验证</button>'
    + '<button class="card-btn" data-action="coverage_boost">仅提升覆盖率</button>'
    + '<button class="card-btn primary" data-action="done">已足够</button>'
    + '</div></div>';

  el.querySelector('.card-header').addEventListener('click', (e) => {
    el.classList.toggle('collapsed');
  });

  const ownerSessionId = sessionId;
  const confirmAction = (action, comment) => {
    _vscode.postMessage({ type: 'confirmResponse', sessionId: ownerSessionId, requestId: data.request_id, action, comment: comment || '' });
    el.querySelectorAll('.card-btn').forEach(b => { b.disabled = true; });
    const chosen = el.querySelector('[data-action="' + action + '"]');
    if (chosen) chosen.textContent += ' \u2713';
    hideActionBar();
    pendingConfirm = null;
  };

  el.querySelectorAll('.card-btn').forEach(btn => {
    btn.addEventListener('click', () => confirmAction(btn.getAttribute('data-action')));
  });

  const options = (data.options || []).length > 0 ? data.options : [
    { action_id: 'done', label: '已足够', is_default: true },
    { action_id: 'pipeline', label: '启动结构化验证' },
    { action_id: 'coverage_boost', label: '仅提升覆盖率' },
  ];
  insertEl(el);
  pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: '验证升级', options };
  if (!isBackground) {
    showActionBar('验证升级', options, data.request_id, confirmAction);
  }
}
