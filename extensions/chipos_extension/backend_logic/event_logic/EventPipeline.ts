export interface EventMiddleware {
  readonly name: string;
  matches(eventType: string, data: unknown): boolean;
  handle(ctx: MiddlewareContext): Promise<void> | void;
}

export interface MiddlewareContext {
  eventType: string;
  data: unknown;
  sessionId: string;
}

const EVENT_TYPE_MAP: Record<string, string> = {
  model_output: 'modelOutput',
  tool_start: 'toolStart',
  tool_result: 'toolResult',
  round_start: 'roundStart',
  timing_highlight: 'timingHighlight',
  confirm_request: 'confirmRequest',
  confirm_auto_resolved: 'confirmAutoResolved',
  parallel_progress: 'parallelProgress',
  sim_report: 'simReport',
  negotiation_view: 'negotiationView',
  coverage_report: 'coverageReport',
  lint_report: 'lintReport',
  task_complete: 'taskComplete',
  task_summary: 'taskSummary',
  loop_progress: 'loopProgress',
  verification_progress: 'verificationProgress',
  subagent_event: 'subagentEvent',
  model_turn_start: 'modelTurnStart',
  model_turn_end: 'modelTurnEnd',
  spec_review: 'specReview',
  worktree_files_applied: 'worktreeFilesApplied',
  pre_review_report: 'preReviewReport',
  ppa_report: 'ppaReport',
};

export class EventPipeline {
  private _blockingMiddlewares: EventMiddleware[] = [];
  private _backgroundMiddlewares: EventMiddleware[] = [];

  use(mw: EventMiddleware): this {
    this._blockingMiddlewares.push(mw);
    return this;
  }

  /** Register middleware that runs AFTER the message is forwarded to the webview. */
  useBackground(mw: EventMiddleware): this {
    this._backgroundMiddlewares.push(mw);
    return this;
  }

  async process(
    eventType: string,
    data: unknown,
    sessionId: string,
    forward: (msg: Record<string, unknown>) => void,
  ): Promise<void> {
    const ctx: MiddlewareContext = { eventType, data, sessionId };

    for (const mw of this._blockingMiddlewares) {
      if (mw.matches(eventType, data)) {
        try {
          await mw.handle(ctx);
        } catch (err) {
          console.error(`[${sessionId}][EventPipeline] ${mw.name} error:`, err);
        }
      }
    }

    const webviewType = EVENT_TYPE_MAP[eventType] ?? eventType;
    forward({ type: webviewType, sessionId, data });

    for (const mw of this._backgroundMiddlewares) {
      if (mw.matches(eventType, data)) {
        Promise.resolve(mw.handle(ctx)).catch(err => {
          console.error(`[${sessionId}][EventPipeline:bg] ${mw.name} error:`, err);
        });
      }
    }
  }
}
