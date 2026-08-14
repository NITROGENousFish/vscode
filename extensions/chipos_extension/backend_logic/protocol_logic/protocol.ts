/**
 * WebSocket protocol types aligned with backend contracts.
 * See: backend/agent/contracts/models.py + backend/agent/contracts/enums.py
 */

// ---------------------------------------------------------------------------
// Server -> Client message types
// ---------------------------------------------------------------------------

export type ServerMsgType =
  | 'status'
  | 'todo'
  | 'chat'
  | 'heartbeat'
  | 'error'
  | 'model_output'
  | 'tool_start'
  | 'tool_result'
  | 'round_start'
  | 'plan'
  | 'timing_highlight'
  | 'confirm_request'
  | 'confirm_auto_resolved'
  | 'parallel_progress'
  | 'diff_preview'
  | 'sim_report'
  | 'negotiation_view'
  | 'coverage_report'
  | 'lint_report'
  | 'task_complete'
  | 'task_summary'
  | 'subagent_event'
  | 'spec_review'
  | 'model_turn_start'
  | 'model_turn_end'
  | 'loop_progress'
  | 'verification_progress'
  | 'worktree_files_applied'
  | 'pre_review_report'
  | 'review_gate'
  | 'ppa_report'
  | 'skill_tree'
  | 'session_restored'
  | 'session_not_found'
  | 'trace_restored'
  | 'skill_created'
  | 'skill_deleted';

export interface ServerMessage {
  type: ServerMsgType;
  data: unknown;
  session_id?: string;
}

// ---------------------------------------------------------------------------
// Client -> Server message types
// ---------------------------------------------------------------------------

export type ClientMsgType = 'task' | 'stop' | 'confirm_response' | 'get_skill_tree' | 'create_skill' | 'delete_skill';

export interface ContextFile {
  path: string;
  type: 'file' | 'folder' | 'snippet';
  content?: string | null;
  truncated?: boolean;
  binary?: boolean;
  line_count?: number;
  start_line?: number;
  end_line?: number;
  language_id?: string;
}

export interface SearchResultItem {
  name: string;
  path: string;
  type: 'file' | 'folder';
  dir?: string;
}

export type AgentMode = 'agent' | 'spec';

export type AutoApproveMode = 'strict' | 'standard' | 'full_auto';

export interface LLMConfig {
  api_key: string;
  provider?: string;
  base_url?: string;
  model?: string;
  mcp_config_path?: string;
  enable_builtin_tools?: boolean;
  builtin_tool_config?: Record<string, unknown>;
  max_tokens?: number;
}

export interface TaskMessage {
  type: 'task';
  session_id: string;
  user_id: string;
  user_query: string;
  workspace_path: string;
  context_files?: ContextFile[];
  llm_config?: LLMConfig;
  auto_approve_mode?: AutoApproveMode;
  mode?: AgentMode;
}

export interface StopMessage {
  type: 'stop';
  session_id: string;
  user_id: string;
}

export interface ConfirmResponseMessage {
  type: 'confirm_response';
  request_id: string;
  action: string;
  comment?: string | null;
  session_id: string;
  user_id: string;
}

// ---------------------------------------------------------------------------
// Server message data shapes
// ---------------------------------------------------------------------------

export type StatusLevel = 'info' | 'success' | 'warning' | 'thinking';

export interface StatusData {
  level: StatusLevel;
  text: string;
  tool_name?: string;
}

export interface TodoItem {
  id: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
}

export interface TodoData {
  todos: TodoItem[];
}

export interface ChatData {
  content: string;
}

export interface ModelOutputData {
  content: string;
  is_delta: boolean;
  thinking?: string;
  thinking_is_delta?: boolean;
}

export interface ToolStartData {
  tool_name: string;
  tool_id?: string;
  args: Record<string, unknown>;
  summary?: string;
  builtin?: boolean;
}

export interface ToolResultData {
  tool_name: string;
  tool_id?: string;
  content: string;
  is_error?: boolean;
  summary?: string;
  content_type?: 'text' | 'json' | 'markdown';
  builtin?: boolean;
  file_path?: string;
  replaced?: number;
  written_chars?: number;
  change_applied?: boolean;
}

export interface RoundStartData {
  round: string | number;
}

export interface PlanMilestone {
  milestone_id?: string;
  title: string;
  label?: string;
  description?: string;
  status: string;
  todos?: Array<{ todo_id: string; task_des: string; status: string }>;
}

export interface PlanData {
  plan_id?: string;
  milestones: PlanMilestone[];
}

export interface TimingHighlightData {
  file_path: string;
  highlights: Array<{ line: number; message: string }>;
  metrics: Record<string, unknown>;
}

export interface HookOption {
  action_id: string;
  label: string;
  needs_input?: boolean;
  is_default?: boolean;
}

export interface ConfirmCardData {
  title?: string;
  content?: string;
  metadata?: Record<string, string>;
  sections?: Array<{ heading: string; body: string }>;
}

export type CardType =
  | 'spec_confirm' | 'arch_confirm' | 'code_review' | 'diff_confirm'
  | 'negotiation_confirm' | 'coverage_confirm' | 'coverage_decision'
  | 'lint_escalation' | 'sim_fail_decision' | 'max_loops_reached'
  | 'worktree_apply' | 'agent_ask' | 'error_escalation'
  | 'test_plan_confirm' | 'boost_iteration_review' | 'stop'
  | 'VERIFICATION_GROUP_REVIEW' | 'VERIFICATION_HUMAN_CHECK'
  | 'verification_strategy_recommend' | 'verification_upgrade_prompt';

export interface ConfirmRequestData {
  card_type: CardType;
  card_data: ConfirmCardData;
  request_id: string;
  hook_id?: string;
  options: HookOption[];
  skippable?: boolean;
  timeout_ms?: number;
}

export interface ParallelProgressTrack {
  name: string;
  status: string;
  progress?: number;
  current_step?: string;
  files?: string[];
}

export interface ParallelProgressData {
  task_id?: string;
  phase?: 'preparing' | 'generating' | 'generated' | 'review' | 'merging' | 'completed' | 'conflict' | 'discarded';
  tracks: ParallelProgressTrack[];
  conflicts?: string[];
  duration_ms?: number;
}

export interface WorktreeApplyFileEntry {
  path: string;
  action: string;  // A/M/D
  additions: number;
  deletions: number;
}

export interface WorktreeApplyTrack {
  name: string;
  branch: string;
  files: WorktreeApplyFileEntry[];
  diff_text: string;
  additions: number;
  deletions: number;
}

export interface WorktreeApplyCardData {
  module_name: string;
  tracks: WorktreeApplyTrack[];
}

export interface DiffHunk {
  file_path?: string;
  old_start: number;
  new_start: number;
  lines?: string[];
  old_lines?: string[];
  new_lines?: string[];
}

export interface DiffPreviewData {
  file_path: string;
  hunks: DiffHunk[];
  /** Full proposed file content. When present, the native VSCode diff
   * editor renders ``old_content`` vs ``new_content`` directly without
   * touching the user's actual file (which may not be on disk yet — the
   * backend writes it only after Approve). */
  new_content?: string;
  /** File content BEFORE the proposed change. Required when
   * ``new_content`` is set so we don't have to re-read disk. */
  old_content?: string;
  /** Backend auto-approve mode flag. When ``true`` the backend has
   * already (or will immediately) persist the change without user
   * confirmation, so the IDE should NOT pop the native diff editor. */
  auto?: boolean;
}

export interface SimReportData {
  tests: Array<{ name: string; status: string; message?: string; detail?: string }>;
  summary: string;
}

export interface NegotiationViewData {
  issue: string;
  perspectives: Array<{ role: string; claim: string; confidence?: number }>;
  recommendation: string;
}

export interface CoverageReportData {
  line_cov?: number | null;
  branch_cov?: number | null;
  toggle_cov?: number | null;
  overall_cov?: number | null;
  target?: number | null;
  round?: number | null;
  gaps: Array<string | { file?: string; line?: number; description?: string }>;
}

export interface LintError {
  file: string;
  line: number;
  column?: number;
  severity?: string;
  message: string;
  rule: string;
}

export interface LintReportData {
  errors: LintError[];
  auto_fixable: boolean;
}

// PPA optimization report — emitted by ppa_optimize_loop in 4 stages.
export type PPAReportStage = 'baseline' | 'eval_round' | 'improved' | 'not_improved';

export interface PPAMetrics {
  area?: number | null;          // gate-equivalent count (Yosys QoR)
  delay_ns?: number | null;      // critical path nanoseconds
  wns?: number | null;           // worst negative slack
  tns?: number | null;           // total negative slack
  power_w?: number | null;       // total power (W)
}

export interface PPAReportData {
  stage: PPAReportStage;
  round?: number;
  // baseline / eval_round only:
  ppa?: PPAMetrics;
  sta_report?: string;
  power_report?: string;
  // improved / not_improved only:
  baseline_ppa?: PPAMetrics;
  previous_best_ppa?: PPAMetrics;
  best_ppa?: PPAMetrics;
  current_ppa?: PPAMetrics;
  improvement?: Record<string, number>;   // {area: 12.3, delay_ns: -2.1, power_w: 5.0}
  strategy?: string;                      // RAG rule id, e.g. "RULE-AREA-02"
  pareto_front_size?: number;
}

export interface TaskCompleteData {
  status: 'success' | 'stopped' | 'cancelled' | 'error';
  message?: string;
}

export interface SubagentEventData {
  task_id: string;
  kind: 'stream' | 'tool_start' | 'tool_end';
  content?: string;
  tool_name?: string;
  summary?: string;
  is_error?: boolean;
  file_path?: string;
  replaced?: number;
  written_chars?: number;
  change_applied?: boolean;
}

export interface FileChangeInfo {
  path: string;
  action: 'created' | 'modified';
  additions: number;
  deletions: number;
}

export interface SpecReviewData {
  spec_path: string;
  spec_name: string;
  summary?: string;
  files?: string[];
}

export interface TokenUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface ModelTurnEndData {
  step: number;
  usage?: TokenUsage;
}

// ---------------------------------------------------------------------------
// Dynamic Skill tree
// ---------------------------------------------------------------------------

export interface SkillMeta {
  skill_id: string;
  description: string;
  status: 'draft' | 'validated' | 'retired';
  confidence: number;
  stats: { loaded_count: number; success_after_load: number };
}

export interface SkillCategory {
  id: string;
  label: string;
  skill_count?: number;
  children?: SkillCategory[];
  skills?: SkillMeta[];
}

export interface StaticSkillItem {
  name: string;
  description: string;
  triggers?: string[];
  source?: 'builtin' | 'user';
}

export interface SkillTreeData {
  version: number;
  total_skills: number;
  children: SkillCategory[];
  static_skills?: StaticSkillItem[];
}

export interface GetSkillTreeMessage {
  type: 'get_skill_tree';
}

// ---------------------------------------------------------------------------
// MCP dynamic injection types
// ---------------------------------------------------------------------------

export type McpSourceScope = 'global' | 'workspace';
export type McpTransport = 'sse' | 'streamable_http' | 'http';

export interface McpServerConfig {
  transport: McpTransport;
  url: string;
  enabled?: boolean;
  headers?: Record<string, string>;
  timeout?: number;
  sse_read_timeout?: number;
}

export interface McpSourceDocument {
  version: 1;
  mcpServers: Record<string, McpServerConfig>;
}

export interface McpLoadStateData {
  global: McpSourceDocument;
  workspace: McpSourceDocument;
  resolvedPath: string | null;
}

export interface McpTestResultData {
  url: string;
  success: boolean;
  error?: string;
  latencyMs?: number;
}
