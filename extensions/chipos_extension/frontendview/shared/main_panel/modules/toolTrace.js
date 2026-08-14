import { escHtml, truncStr, timeLabel, CHEVRON_SVG } from '../core/utils.js';
import { insertEl, scrollBottom, getMsgArea } from './dom.js';

let _bus;
let toolTraceStream = null;
let toolTraceCount = 0;
let activeToolEls = {};
let currentToolName = '';

export function getCurrentToolName() { return currentToolName; }

const TOOL_NAME_MAP = {
  read_file: '读取文件', write_file: '写入文件',
  semantic_search: '语义搜索', grep_search: '文本搜索',
  shell_command: '执行命令', task: '子代理执行',
  transfer_to_agent: '代理切换', list_dir: '列出目录',
  ls: '列出目录', file_edit: '编辑文件',
  run_sim: '执行仿真', run_lint: '代码检查',
  check_coverage: '检查覆盖率', ask_user: '询问用户',
  read_lints: '读取诊断', str_replace: '替换文本',
  glob: '搜索文件', write_todos: '更新计划',
  search_files: '搜索文件',
  verification_pipeline: '验证流水线',
  sim_debug_loop: '仿真调试循环',
  lint_fix_loop: 'Lint 修复循环',
  web_search: '🔍 网络搜索', code_execution: '⚡ 代码执行',
  web_fetch: '🌐 网页获取',
};

const SUBAGENT_NAME_MAP = {
  'spec-agent': 'Spec 分析专家',
  'arch-agent': '架构设计专家',
  'rtl-agent': 'RTL 代码专家',
  'lint-agent': 'Lint 检查专家',
  'tb-agent': '验证环境专家',
  'debug-agent': '调试分析专家',
  'coverage-agent': '覆盖率专家',
  'analog-agent': '模拟设计专家',
};

function getFriendlyToolName(name) { return TOOL_NAME_MAP[name] || name; }
function getToolLabel(name) {
  const friendly = TOOL_NAME_MAP[name];
  return friendly ? friendly + ' (' + name + ')' : name;
}
function getFriendlyAgentName(raw) { return SUBAGENT_NAME_MAP[raw] || null; }

function formatToolArgs(args) {
  if (!args) return '';
  try {
    if (typeof args === 'string') return truncStr(args, 40);
    const parts = [];
    if (args.path) parts.push('路径: ' + args.path);
    else if (args.file_path) parts.push('文件: ' + args.file_path);
    else if (args.rtl_path) parts.push('RTL: ' + args.rtl_path);
    if (args.command) parts.push('命令: ' + truncStr(args.command, 30));
    if (args.pattern) parts.push('正则: ' + truncStr(args.pattern, 30));
    if (args.query) parts.push('查询: ' + truncStr(args.query, 30));
    if (args.subagent_type || args.agent_name) {
      const agent = (args.subagent_type || args.agent_name).replace(/-agent$/, '').replace(/_agent$/, '');
      parts.push('Agent: ' + agent);
    }
    if (args.description) parts.push('描述: ' + truncStr(args.description, 30));
    if (parts.length === 0) {
      const keys = Object.keys(args);
      if (keys.length > 0) {
        const val = args[keys[0]];
        parts.push(keys[0] + ': ' + (typeof val === 'object' ? '[...]' : truncStr(String(val), 30)));
      }
    }
    return parts.join(', ');
  } catch(e) { return ''; }
}

function describeToolCall(name, args) {
  if (!name) return '工具调用';
  const friendly = TOOL_NAME_MAP[name];
  let desc = friendly ? friendly + ' (' + name + ')' : name;
  const af = formatToolArgs(args);
  if (af) desc += ' — ' + af;
  return desc;
}

export function init(deps) {
  _bus = deps.bus;

  _bus.on('toolStart', (msg) => {
    renderToolStart(msg.data || msg);
  });

  _bus.on('toolResult', (msg) => {
    renderToolResult(msg.data || msg);
  });

  _bus.on('subagentEvent', (msg) => {
    renderSubagentEvent(msg.data || msg);
  });

  _bus.on('modelTurnStart', () => {
    resetModelBoxRef();
    finalizeToolTrace();
  });

  _bus.on('session:save', ({ session: s }) => {
    if (!s) return;
    s.toolTraceStream = toolTraceStream;
    s.toolTraceCount = toolTraceCount;
    s.activeToolEls = activeToolEls;
    s.currentToolName = currentToolName;
  });

  _bus.on('session:load', ({ session: s }) => {
    if (!s) return;
    toolTraceStream = s.toolTraceStream || null;
    toolTraceCount = s.toolTraceCount || 0;
    activeToolEls = s.activeToolEls || {};
    currentToolName = s.currentToolName || '';
  });

  _bus.on('ui:clearSession', () => {
    toolTraceStream = null;
    toolTraceCount = 0;
    activeToolEls = {};
    currentToolName = '';
  });

  _bus.on('taskStarted', () => {
    currentToolName = '';
  });
}

function resetModelBoxRef() {
  _bus.emit('ui:resetModelBox', {});
}

function ensureToolTrace() {
  if (toolTraceStream && toolTraceStream.parentNode) return toolTraceStream;
  const box = document.createElement('div');
  box.className = 'tool-trace-stream collapsed';
  box.innerHTML =
    '<div class="tool-trace-header">' +
    '<span class="tool-trace-caret">' + CHEVRON_SVG + '</span>' +
    '<span class="tool-trace-meta">工具过程</span>' +
    '<span class="tool-trace-preview">等待工具调度...</span>' +
    '</div><div class="tool-trace-body"></div>';
  box.querySelector('.tool-trace-header').addEventListener('click', () => box.classList.toggle('collapsed'));
  insertEl(box);
  toolTraceStream = box;
  toolTraceCount = 0;
  return box;
}

function resetToolTrace() {
  if (toolTraceStream && toolTraceStream.parentNode) toolTraceStream.parentNode.removeChild(toolTraceStream);
  toolTraceStream = null;
  toolTraceCount = 0;
  activeToolEls = {};
}

function finalizeToolTrace() {
  if (toolTraceStream) {
    toolTraceStream.classList.add('collapsed');
  }
  toolTraceStream = null;
  toolTraceCount = 0;
  activeToolEls = {};
}

function _updateToolDetail(el) {
  if (!el || el.classList.contains('tool-inline-run')) return;
  const roleLog = el.getAttribute('data-rolelog') || '';
  const resultLog = el.getAttribute('data-resultlog') || '';
  const detailDiv = el.querySelector('.tool-trace-detail');
  if (!detailDiv) return;
  const combined = roleLog && resultLog
    ? roleLog + '\n\n' + resultLog
    : (roleLog || resultLog);
  detailDiv.textContent = truncStr(combined, 4000);
  if (roleLog) el.classList.add('expanded');
}

function _appendRoleInvokerLine(parentEl, line) {
  if (!parentEl || parentEl.classList.contains('tool-inline-run')) return;
  const prev = parentEl.getAttribute('data-rolelog') || '';
  const next = prev ? (prev + '\n' + line) : line;
  parentEl.setAttribute('data-rolelog', next);
  _updateToolDetail(parentEl);
}

function renderToolStart(data) {
  try {
    const name = data.tool_name || '';
    const id = data.tool_id || 't_' + Date.now();
    let args = data.args || {};
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch(e) { args = {}; } }
    const summary = data.summary || describeToolCall(name, args);
    currentToolName = name;
    const isTask = name === 'task' || name === 'transfer_to_agent';

    if (isTask) {
      const card = document.createElement('div');
      card.className = 'tool-inline-run collapsed';
      card.setAttribute('data-tool-id', id);
      const rawAgentName = String(args.subagent_type || args.agent_name || name);
      const friendlyAgent = getFriendlyAgentName(rawAgentName);
      let agentLabel = friendlyAgent || rawAgentName.replace(/-agent$/, '').replace(/_agent$/, '').toUpperCase();
      if (agentLabel === 'TASK' || agentLabel === 'TRANSFER_TO_AGENT') agentLabel = '子代理';
      const taskDesc = args.description || (typeof args.prompt === 'string' ? truncStr(args.prompt, 80) : summary);
      const agentIcon = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM2.5 8a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0z"/><path d="M5.5 6a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1h-5zM5.5 9a.5.5 0 0 0 0 1h3a.5.5 0 0 0 0-1h-3z"/></svg>';
      card.innerHTML =
        '<div class="tool-inline-head">' +
        '<span class="tool-inline-icon">' + agentIcon + '</span>' +
        '<span class="tool-inline-title">' + escHtml(agentLabel) + '</span>' +
        '<span class="tool-inline-state running">运行中</span>' +
        '<button class="tool-inline-toggle">' + CHEVRON_SVG + '</button></div>' +
        '<div class="tool-inline-body">' +
        '<div class="tool-inline-desc">' + escHtml(taskDesc) + '</div>' +
        '<pre class="tool-inline-result">等待子代理输出...</pre></div>';
      card.querySelector('.tool-inline-head').addEventListener('click', () => card.classList.toggle('collapsed'));
      insertEl(card);
      activeToolEls[id] = card;
      _bus.emit('ui:toolNameChanged', { name: friendlyAgent || name });
      return;
    }

    const box = ensureToolTrace();
    const body = box.querySelector('.tool-trace-body');
    toolTraceCount++;
    const item = document.createElement('div');
    item.className = 'tool-trace-item pending';
    item.setAttribute('data-tool-id', id);
    item.setAttribute('data-rolelog', '');
    item.setAttribute('data-resultlog', '');
    item.innerHTML =
      '<div class="tool-trace-main">[' + timeLabel() + '] ' + escHtml(summary) + '</div>' +
      '<div class="tool-trace-detail"></div>';
    item.addEventListener('click', () => item.classList.toggle('expanded'));
    body.appendChild(item);
    activeToolEls[id] = item;
    box.querySelector('.tool-trace-meta').textContent = '工具过程 \u00b7 ' + toolTraceCount + ' 条';
    box.querySelector('.tool-trace-preview').textContent = summary;
    _bus.emit('ui:toolNameChanged', { name });
    scrollBottom();
  } catch(err) { console.error('renderToolStart error:', err); }
}

function renderToolResult(data) {
  const id = data.tool_id || '';
  const name = data.tool_name || '';
  const friendlyName = getFriendlyToolName(name);
  const rawContent = data.content || '';
  const isError = data.is_error;
  const el = activeToolEls[id];
  currentToolName = '';

  let displayContent = rawContent;
  if (typeof rawContent === 'object') displayContent = JSON.stringify(rawContent);
  const summaryText = data.summary || truncStr(displayContent, 80);

  if (!el) {
    const box = ensureToolTrace();
    const body = box.querySelector('.tool-trace-body');
    const item = document.createElement('div');
    item.className = 'tool-trace-item ' + (isError ? 'error' : 'done');
    item.innerHTML =
      '<div class="tool-trace-main">[' + timeLabel() + '] ' + escHtml(friendlyName) + ' \u00b7 ' + escHtml(summaryText) + '</div>' +
      '<div class="tool-trace-detail">' + escHtml(truncStr(displayContent, 2000)) + '</div>';
    item.addEventListener('click', () => item.classList.toggle('expanded'));
    body.appendChild(item);
    scrollBottom();
    return;
  }

  if (el.classList.contains('tool-inline-run')) {
    const stateEl = el.querySelector('.tool-inline-state');
    stateEl.textContent = isError ? '错误' : '完成';
    stateEl.className = 'tool-inline-state ' + (isError ? 'error' : 'done');
    const resultEl = el.querySelector('.tool-inline-result');
    if (resultEl && name !== 'task' && name !== 'transfer_to_agent') {
      resultEl.textContent = truncStr(displayContent, 2000);
    }
    delete activeToolEls[id];
    scrollBottom();
    return;
  }

  el.classList.remove('pending');
  el.classList.add(isError ? 'error' : 'done');
  const mainDiv = el.querySelector('.tool-trace-main');
  const currentMainText = mainDiv ? mainDiv.textContent : '';
  const titlePart = currentMainText.split(' \u00b7 ')[0] || ('[' + timeLabel() + '] ' + friendlyName);
  if (mainDiv) mainDiv.textContent = titlePart + ' \u00b7 ' + escHtml(summaryText);
  el.setAttribute('data-resultlog', truncStr(displayContent, 2000));
  _updateToolDetail(el);
  if (toolTraceStream) {
    const preview = toolTraceStream.querySelector('.tool-trace-preview');
    if (preview) preview.textContent = (isError ? '\u2717 ' : '\u2713 ') + escHtml(truncStr(summaryText, 60));
  }
  delete activeToolEls[id];
  scrollBottom();
}

function renderSubagentEvent(data) {
  const area = getMsgArea();
  if (!data || !area) return;
  if (data.is_role_invoker && data.parent_tool_id) {
    const parentEl = activeToolEls[data.parent_tool_id]
      || area.querySelector('[data-tool-id="' + data.parent_tool_id + '"]');
    if (!parentEl) return;
    const roleName = getFriendlyAgentName(data.role_name || '') || (data.role_name || '子角色');
    const toolLabel = data.tool_name ? getToolLabel(data.tool_name) : '';
    let line = '';
    if (data.kind === 'role_start') {
      line = '[角色] ' + roleName + ' 启动';
    } else if (data.kind === 'role_end') {
      line = '[角色] ' + roleName + ' 完成: ' + truncStr(data.summary || '', 200);
    } else if (data.kind === 'tool_start') {
      line = '[' + roleName + '] ' + toolLabel + '...';
    } else if (data.kind === 'tool_end') {
      line = '[' + roleName + '] ' + toolLabel + ': ' + truncStr(data.summary || '', 200);
    }
    if (line) {
      _appendRoleInvokerLine(parentEl, line);
      scrollBottom();
    }
    return;
  }
  const cards = area.querySelectorAll('.tool-inline-run');
  if (!cards.length) return;
  const card = data.task_id
    ? area.querySelector('[data-tool-id="' + data.task_id + '"]') || cards[cards.length - 1]
    : cards[cards.length - 1];
  const resultEl = card.querySelector('.tool-inline-result');
  if (!resultEl) return;
  const kind = data.kind || '';
  if (kind === 'stream' || data.is_delta) {
    let prev = resultEl.getAttribute('data-raw') || '';
    if (prev === '等待子代理输出...') prev = '';
    const next = prev + (data.content || '');
    resultEl.setAttribute('data-raw', next);
    resultEl.textContent = next;
  } else if (kind === 'tool_start') {
    let prev = resultEl.getAttribute('data-raw') || '';
    if (prev === '等待子代理输出...') prev = '';
    const line = '\n[工具] ' + getToolLabel(data.tool_name || '') + '...';
    resultEl.setAttribute('data-raw', prev + line);
    resultEl.textContent = prev + line;
  } else if (kind === 'tool_end') {
    let prev = resultEl.getAttribute('data-raw') || '';
    const line = '\n[结果] ' + getToolLabel(data.tool_name || '') + ': ' + truncStr(data.summary || data.preview || '', 200);
    resultEl.setAttribute('data-raw', prev + line);
    resultEl.textContent = prev + line;
  } else if (data.content) {
    resultEl.setAttribute('data-raw', data.content);
    resultEl.textContent = data.content;
  }
  scrollBottom();
}
