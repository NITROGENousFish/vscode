import * as vscode from 'vscode';
import type { EventMiddleware, MiddlewareContext } from '../EventPipeline';
import type { LintReportData } from '../../protocol_logic/protocol';
import { applyLintDiagnostics } from '../../editor_logic/lintDiagnostics';
import * as settings from '../../configuration_logic/settings';

export class LintDiagnosticsMiddleware implements EventMiddleware {
  readonly name = 'LintDiagnostics';

  private _collections = new Map<string, vscode.DiagnosticCollection>();

  matches(eventType: string): boolean {
    return eventType === 'lint_report';
  }

  handle(ctx: MiddlewareContext): void {
    const workspacePath = settings.getWorkspacePath();
    const coll = this._getCollection(ctx.sessionId);
    applyLintDiagnostics(coll, ctx.data as LintReportData, workspacePath);
  }

  clearSession(sessionId: string): void {
    const coll = this._collections.get(sessionId);
    if (coll) {
      coll.clear();
    }
  }

  clearAll(): void {
    for (const coll of this._collections.values()) {
      coll.clear();
    }
  }

  disposeSession(sessionId: string): void {
    const coll = this._collections.get(sessionId);
    if (coll) {
      coll.dispose();
      this._collections.delete(sessionId);
    }
  }

  disposeAll(): void {
    for (const coll of this._collections.values()) {
      coll.dispose();
    }
    this._collections.clear();
  }

  private _getCollection(sessionId: string): vscode.DiagnosticCollection {
    let coll = this._collections.get(sessionId);
    if (!coll) {
      coll = vscode.languages.createDiagnosticCollection(`chipos-lint-${sessionId}`);
      this._collections.set(sessionId, coll);
    }
    return coll;
  }
}
