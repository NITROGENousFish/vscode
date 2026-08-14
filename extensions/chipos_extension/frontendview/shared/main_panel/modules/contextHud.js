/**
 * Context Window HUD
 *
 * 一个小圆环显示当前活跃 session 在下一轮 LLM 调用前已经堆积的 context tokens
 * 占模型上下文窗口的比例; 鼠标 hover 显示 "Context Window 21%" + "27.1K / 128K tokens"。
 *
 *   Window 上限来源:
 *     - 由 `initSettings.model` 名按内置表查得 (无匹配则回落 DEFAULT_CONTEXT_WINDOW)
 *
 *   实时 token 用量计算 (近似):
 *     1. 历史消息: 走 messageModel.getMessages(sid),逐条估算 (用户/助手/工具)
 *     2. 草稿:    chatInput.innerText 实时估算 (用户输入边敲边算)
 *     3. 校准:    收到后端 `model_turn_end.usage.prompt_tokens` 时,记录
 *                 (backend_prompt_tokens - 当时估算值) 作为偏置, 后续估算 +offset,
 *                 让显示值尽量贴近后端真值。
 *
 *   触发渲染:
 *     - bus.on('initSettings')         首次激活 / 重启面板时拿到 model
 *     - bus.on('modelTurnEnd')         校准 + 重算 (含官方 usage)
 *     - bus.on('subagentEvent')        SubAgent 内每轮 LLM 结束的 usage 也走校准
 *                                      (kind === 'model_turn_end')
 *     - bus.on('ui:userMessage')       用户提交一条消息 -> 估算上调
 *     - bus.on('ui:sessionSwitched')   切换 session 时复位 + 立即重算
 *     - bus.on('toolResult'|'chat'|'modelOutput'|'taskComplete') 历史发生变化时重算
 *     - chatInput 'input' 事件          打字时 throttle 重算
 */

import { getActiveSessionId } from './session.js';
import { getMessages } from '../core/messageModel.js';

// 内置上下文窗口表 (input tokens)。新模型可在此扩充。
// 关键字采用 "包含匹配 + 大小写不敏感",顺序即匹配优先级 (越具体的写在越前面,
// 例如 "deepseek-v4-pro" 必须排在 "deepseek" 之前)。
const CONTEXT_WINDOW_TABLE = [
  // OpenAI
  ['gpt-4.1', 1_000_000],
  ['gpt-4o-mini', 128_000],
  ['gpt-4o', 128_000],
  ['gpt-4-turbo', 128_000],
  ['gpt-4-32k', 32_768],
  ['gpt-4', 8_192],
  ['gpt-3.5-turbo-16k', 16_385],
  ['gpt-3.5-turbo', 16_385],
  ['o1-preview', 128_000],
  ['o1-mini', 128_000],
  ['o1', 200_000],
  ['o3-mini', 200_000],
  ['o3', 200_000],
  // Anthropic
  ['claude-3-7-sonnet', 200_000],
  ['claude-3-5-sonnet', 200_000],
  ['claude-3-5-haiku', 200_000],
  ['claude-3-opus', 200_000],
  ['claude-3-sonnet', 200_000],
  ['claude-3-haiku', 200_000],
  ['claude-2', 100_000],
  ['claude', 200_000],
  // DeepSeek
  ['deepseek-v4-pro', 1_000_000],
  ['deepseek-v4', 128_000],
  ['deepseek-r1', 65_536],
  ['deepseek-v3', 65_536],
  ['deepseek-coder', 16_384],
  ['deepseek-chat', 65_536],
  ['deepseek', 65_536],
  // Zhipu GLM
  ['glm-5.1', 200_000],
  ['glm-5', 128_000],
  ['glm-4.5', 128_000],
  ['glm-4-plus', 128_000],
  ['glm-4', 128_000],
  ['glm', 128_000],
  // Google
  ['gemini-2.5-pro', 2_000_000],
  ['gemini-2.0', 1_000_000],
  ['gemini-1.5-pro', 2_000_000],
  ['gemini-1.5-flash', 1_000_000],
  ['gemini', 1_000_000],
  // Qwen
  ['qwen2.5-max', 32_768],
  ['qwen2.5', 131_072],
  ['qwen', 32_768],
];

const DEFAULT_CONTEXT_WINDOW = 128_000;

// 会话初始时token消耗数
// 一旦后端首次回包带上 prompt_tokens, _calibrationOffset 会自动把整体估算拉回真实值,
const BASE_CONTEXT_TOKENS = 0;

// SVG 圆环周长: 2π·r,r=7 => 43.98
const RING_CIRCUMFERENCE = 2 * Math.PI * 7;

// 每条消息 role/分隔符等额外 overhead 的近似补偿。
const PER_MESSAGE_OVERHEAD = 4;

/** 按 model 名查表; 未匹配返回默认值。 */
function lookupContextWindow(model) {
  if (!model || typeof model !== 'string') return DEFAULT_CONTEXT_WINDOW;
  const lower = model.toLowerCase();
  for (const [key, size] of CONTEXT_WINDOW_TABLE) {
    if (lower.includes(key)) return size;
  }
  return DEFAULT_CONTEXT_WINDOW;
}

/** 把数字格式化成 "27.1K" / "1.2M" 风格。 */
function formatTokens(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n < 1000) return String(n);
  if (n < 1_000_000) return (n / 1000).toFixed(n < 10_000 ? 1 : 0) + 'K';
  return (n / 1_000_000).toFixed(1) + 'M';
}

/**
 * 启发式 token 估算:
 *   - ASCII 部分按 1 token ≈ 4 chars
 *   - 非 ASCII (主要是 CJK) 按 1 char ≈ 1.5 tokens (中文一个字差不多 1 token,有时 2)
 *   - 经验上跟 GPT/Claude/DeepSeek 等主流 BPE 误差 < 30%
 */
function estimateTokens(text) {
  if (!text) return 0;
  const s = String(text);
  let asciiChars = 0;
  let cjkChars = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 128) asciiChars++;
    else cjkChars++;
  }
  const asciiTokens = asciiChars / 4;
  const cjkTokens = cjkChars * 1.5;
  return Math.ceil(asciiTokens + cjkTokens);
}

let _root = null;
let _percentEl = null;
let _tokensEl = null;
let _ringFillEl = null;
let _chatInput = null;

let _bus = null;

// 当前模型上下文上限 (会被 initSettings 覆盖)
let _windowSize = DEFAULT_CONTEXT_WINDOW;
// 当前 model 名 (用于判断是否真的发生了切换)
let _currentModel = null;

// 校准偏置: backend_prompt_tokens - 我们估算的同时刻值
// 渲染时把估算 + offset 当作显示值,使其贴近后端真实计费。
let _calibrationOffset = 0;

// 草稿打字时节流重算
let _renderThrottleId = null;

function estimateMessageTokens(msg) {
  if (!msg) return 0;
  let n = PER_MESSAGE_OVERHEAD;
  // 用户/助手文本
  if (msg.role !=='tool' && typeof msg.content === 'string') {
    n += estimateTokens(msg.content);
  }
  // 工具文本
  else{
    n += estimateTokens(JSON.stringify(msg));
  }
  // 用户消息附带的 contextFiles: 路径占少量 token,文件实际内容由后端载入,
  // 不在前端估算 (前端不持有文件全文,无法准确算;后端 prompt_tokens 校准会接管)。
  if (Array.isArray(msg.contextFiles)) {
    for (const f of msg.contextFiles) {
      if (f && typeof f.path === 'string') n += estimateTokens(f.path);
      // snippet 类型可能带 content,前端有就算
      if (f && typeof f.content === 'string') n += estimateTokens(f.content);
    }
  }
  return n;
}

/**
 * 把历史消息按角色拆成 "对话历史 (Messages)" 与 "工具调用 (MCP tools)" 两桶。
 * - role === 'tool' (tool_start / tool_result) → MCP tools
 * - 其余 (user / assistant / system) → Messages
 */
function estimateHistoryByRole() {
  const sid = getActiveSessionId();
  if (!sid) return { messages: 0, tools: 0 };
  const msgs = getMessages(sid);
  let messages = 0;
  let tools = 0;
  for (const m of msgs) {
    const t = estimateMessageTokens(m);
    if (m && m.role === 'tool') tools += t;
    else messages += t;
  }
  return { messages, tools };
}

function estimateDraftTokens() {
  if (!_chatInput) return 0;
  const text = _chatInput.innerText || '';
  if (!text.trim()) return 0;
  return estimateTokens(text) + PER_MESSAGE_OVERHEAD;
}

/**
 * 总消耗公式 (仿照 claude-code-hud):
 *   Context Usage = 基础上下文 (System/Tools)
 *                 + 对话历史 (Messages)
 *                 + 工具调用 (MCP tools)
 *                 + 输出 (Output, 当前待发送草稿)
 *                 + _calibrationOffset (后端 prompt_tokens 与本地估算的偏差)
 */
function computeUsedTokens() {
  const { messages, tools } = estimateHistoryByRole();
  const base = BASE_CONTEXT_TOKENS;
  const draft_input = estimateDraftTokens();
  const raw = base + messages + tools + draft_input + _calibrationOffset;
  return Math.max(0, Math.round(raw));
}

/**
 * 用一份后端 usage payload 校准 _calibrationOffset 并触发渲染。
 * 同时被两条事件路径调用:
 *   - 主 Agent 回合结束 (modelTurnEnd)
 *   - SubAgent 内每轮 LLM 结束 (subagentEvent.kind === 'model_turn_end')
 *
 * 注意 init 顺序: messageModel 在 main.js 中早于 contextHud 注册,所以同一
 * 'modelTurnEnd' 事件先被 messageModel 处理 -> flushModel 把本轮 assistant
 * 文本 push 进 messages。等我们这里跑时 estimateHistoryByRole 已经包含了
 * 助手回复,所以要先把刚 flush 进去的助手消息估算扣掉,再做校准对齐。
 * subagent_event 通道不会触发 messageModel.flushModel,但补减 assistant 也
 * 是无害的 (兜底)。
 */
function calibrateFromUsage(usage) {
  if (!usage) return;
  const totalTokens = Number(usage.total_tokens);
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) return;
  const sid = getActiveSessionId();
  const msgs = sid ? getMessages(sid) : [];
  const last = msgs[msgs.length - 1];
  const { messages, tools } = estimateHistoryByRole();
  let preReplyEstimate = BASE_CONTEXT_TOKENS + messages + tools;
  if (last && last.role === 'assistant') {
    preReplyEstimate -= estimateMessageTokens(last);
  }
  _calibrationOffset = Math.round(totalTokens - preReplyEstimate);
  render();
}

function render() {
  if (!_root) return;

  const used = computeUsedTokens();
  const ratio = _windowSize > 0 ? used / _windowSize : 0;
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));

  _percentEl.textContent = `${pct}%`;
  _tokensEl.textContent = `${formatTokens(used)} / ${formatTokens(_windowSize)} tokens`;

  const clamped = Math.max(0, Math.min(1, ratio));
  _ringFillEl.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - clamped));

  // 配色阈值: 40%~75% 转黄, > 75% 转红。
  _root.classList.toggle('danger', clamped > 0.75);
  _root.classList.toggle('warn', clamped >= 0.4 && clamped <= 0.75);
}

/** 节流: 打字事件可能 60 fps 触发,合并到下一帧。 */
function scheduleRender() {
  if (_renderThrottleId != null) return;
  _renderThrottleId = requestAnimationFrame(() => {
    _renderThrottleId = null;
    render();
  });
}

export function init(deps) {
  _root = document.getElementById('contextHud');
  _percentEl = document.getElementById('contextHudPercent');
  _tokensEl = document.getElementById('contextHudTokens');
  _ringFillEl = document.getElementById('contextHudRingFill');
  _chatInput = document.getElementById('chatInput');
  if (!_root || !_percentEl || !_tokensEl || !_ringFillEl) return;

  _bus = deps.bus;

  // 初始 0% 状态
  render();

  _bus.on('initSettings', (msg) => {
    const s = msg && (msg.data || msg);
    if (!s || typeof s.model !== 'string') return;
    const newWindow = lookupContextWindow(s.model);
    const modelChanged = s.model !== _currentModel;
    _currentModel = s.model;
    _windowSize = newWindow;
    // 只有 model 真的变了才清 offset (避免拿前一模型的 BPE 偏置去校准新模型);
    // 同一个 model 的 initSettings 重复推送 (例如 dynamicSkill 切换时也会复用
    // 这条事件) 不影响累计精度。
    if (modelChanged) {
      _calibrationOffset = 0;
    }
    render();
  });

  // 后端权威 token 数: 用来校准我们的本地估算
  _bus.on('modelTurnEnd', (msg) => {
    if (msg && msg._isBackground) return;
    const data = msg && msg.data;
    calibrateFromUsage(data && data.usage);
  });

  // SubAgent 内每一轮 LLM 调用结束也会带 usage 上来;复用同一套校准。
  // 后端通过 subagent_event 通道而不是 model_turn_end 上报,以避免误触
  // messageRenderer 的流式收尾逻辑(finalizeThinkingBlock 等)。
  _bus.on('subagentEvent', (msg) => {
    if (msg && msg._isBackground) return;
    const data = msg && msg.data;
    if (!data || data.kind !== 'model_turn_end') return;
    calibrateFromUsage(data.usage);
  });

  // 任何会让 messageModel 长出新消息的事件 -> 重算
  // (messageModel 自己在这些事件上 push;我们紧随其后渲染即可)
  ['ui:userMessage', 'toolResult', 'chat', 'modelOutput', 'taskComplete', 'taskStopped'].forEach((ev) => {
    _bus.on(ev, (msg) => {
      if (msg && msg._isBackground) return;
      scheduleRender();
    });
  });

  // 切换 session 时复位偏置,避免拿 A session 的偏置算 B session
  _bus.on('ui:sessionSwitched', () => {
    _calibrationOffset = 0;
    render();
  });

  // 实时跟随用户打字 / 粘贴 / 删除
  if (_chatInput) {
    _chatInput.addEventListener('input', scheduleRender);
    // 用户粘贴/删除 chip 后 input 事件会触发,这里再补一道保险
    _chatInput.addEventListener('keyup', scheduleRender);
  }
}
