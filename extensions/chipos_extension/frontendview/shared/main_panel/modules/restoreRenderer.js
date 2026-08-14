/**
 * restoreRenderer.js — Rebuilds simplified history DOM from messageModel data.
 *
 * Completely independent from messageRenderer.js (the live rendering path).
 * Restored messages get a `.restored` CSS class for visual distinction.
 * Only renders finalized content — no streaming, no animations, no tool folding.
 */

import { marked } from 'marked';
import { escHtml, truncStr } from '../core/utils.js';

marked.setOptions({ breaks: true, gfm: true });

const TOOL_NAME_MAP = {
  read_file: '读取文件', write_file: '写入文件',
  semantic_search: '语义搜索', grep_search: '文本搜索',
  shell_command: '执行命令', task: '子代理执行',
  file_edit: '编辑文件', run_sim: '执行仿真',
  run_lint: '代码检查', str_replace: '替换文本',
  glob: '搜索文件', web_search: '网络搜索',
  web_fetch: '网页获取', code_execution: '代码执行',
  verification_pipeline: '验证流水线',
  sim_debug_loop: '仿真调试循环',
  lint_fix_loop: 'Lint 修复循环',
};

function friendlyTool(name) {
  return TOOL_NAME_MAP[name] || name || 'tool';
}

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return (
    String(d.getHours()).padStart(2, '0') + ':' +
    String(d.getMinutes()).padStart(2, '0')
  );
}

// ---------------------------------------------------------------------------
// Render a single message → DOM element
// ---------------------------------------------------------------------------

function renderUserMessage(msg) {
  const card = document.createElement('div');
  card.className = 'user-message-card restored';
  card.textContent = msg.content || '';
  return card;
}

function renderAssistantMessage(msg) {
  const wrap = document.createElement('div');
  wrap.className = 'model-output-box restored';
  try {
    wrap.innerHTML = marked.parse(msg.content || '');
  } catch (_) {
    wrap.textContent = msg.content || '';
  }
  // Make code blocks have copy buttons (match live renderer style)
  wrap.querySelectorAll('pre code').forEach((block) => {
    block.parentElement.classList.add('code-block');
  });
  return wrap;
}

function renderToolMessage(msg) {
  const el = document.createElement('div');
  el.className = 'tool-trace-item restored';
  const meta = msg.metadata || {};
  const name = friendlyTool(meta.tool_name);
  const isError = meta.is_error;

  if (msg.type === 'tool_start') {
    el.innerHTML =
      '<span class="tool-icon">🔧</span> ' +
      '<span class="tool-name">' + escHtml(name) + '</span>';
  } else {
    el.innerHTML =
      '<span class="tool-icon">' + (isError ? '❌' : '✅') + '</span> ' +
      '<span class="tool-name">' + escHtml(name) + '</span>' +
      (msg.content ? '<span class="tool-summary"> — ' + escHtml(truncStr(msg.content, 80)) + '</span>' : '');
  }
  return el;
}

function renderErrorMessage(msg) {
  const el = document.createElement('div');
  el.className = 'model-error-line restored';
  el.textContent = '错误: ' + (msg.content || 'unknown');
  return el;
}

function renderMessage(msg) {
  switch (msg.role) {
    case 'user': return renderUserMessage(msg);
    case 'assistant': return renderAssistantMessage(msg);
    case 'tool': return renderToolMessage(msg);
    case 'system':
      if (msg.type === 'error') return renderErrorMessage(msg);
      return null;
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Restore all messages for a session into a container element.
 * @param {HTMLElement} container — the session's messagesEl
 * @param {Array<object>} messages — from messageModel.getMessages()
 * @returns {number} count of rendered messages
 */
export function restoreSessionMessages(container, messages) {
  if (!container || !messages || !messages.length) return 0;

  // Collapse consecutive tool messages into a summary group
  const fragment = document.createDocumentFragment();
  let toolGroup = null;
  let toolCount = 0;
  let rendered = 0;

  function flushToolGroup() {
    if (toolGroup && toolCount > 0) {
      const summary = document.createElement('div');
      summary.className = 'tool-trace-group restored';
      summary.innerHTML =
        '<div class="tool-trace-header restored">' +
        '<span class="tool-trace-toggle">▶</span> ' +
        '工具调用 (' + toolCount + ')' +
        '</div>';
      const body = document.createElement('div');
      body.className = 'tool-trace-body collapsed';
      while (toolGroup.firstChild) {
        body.appendChild(toolGroup.firstChild);
      }
      summary.appendChild(body);

      // Toggle expand/collapse
      summary.querySelector('.tool-trace-header').addEventListener('click', () => {
        const b = summary.querySelector('.tool-trace-body');
        const t = summary.querySelector('.tool-trace-toggle');
        if (b.classList.contains('collapsed')) {
          b.classList.remove('collapsed');
          t.textContent = '▼';
        } else {
          b.classList.add('collapsed');
          t.textContent = '▶';
        }
      });

      fragment.appendChild(summary);
    }
    toolGroup = null;
    toolCount = 0;
  }

  for (const msg of messages) {
    if (msg.role === 'tool') {
      if (!toolGroup) {
        toolGroup = document.createDocumentFragment();
      }
      const el = renderMessage(msg);
      if (el) {
        toolGroup.appendChild(el);
        toolCount++;
        rendered++;
      }
    } else {
      flushToolGroup();
      const el = renderMessage(msg);
      if (el) {
        fragment.appendChild(el);
        rendered++;
      }
    }
  }
  flushToolGroup();

  // Hide empty state if present
  const emptyState = container.querySelector('.empty-state');
  if (emptyState && rendered > 0) {
    emptyState.style.display = 'none';
  }

  container.appendChild(fragment);
  return rendered;
}
