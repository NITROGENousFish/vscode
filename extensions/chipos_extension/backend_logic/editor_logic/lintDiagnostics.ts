import * as vscode from 'vscode';
import type { LintError, LintReportData } from '../protocol_logic/protocol';

/**
 * Converts a lint_report server message into VSCode diagnostics
 * and populates the provided DiagnosticCollection.
 */
export function applyLintDiagnostics(
  diagnostics: vscode.DiagnosticCollection,
  report: LintReportData,
  workspacePath?: string,
): void {
  diagnostics.clear();
  if (!report?.errors?.length) {
    return;
  }

  const byFile = new Map<string, vscode.Diagnostic[]>();

  for (const err of report.errors) {
    const file = resolveFilePath(err, workspacePath);
    const line = Math.max((err.line ?? 1) - 1, 0);
    const col = Math.max((err.column ?? 1) - 1, 0);
    const severity = mapSeverity(err.severity);

    const diag = new vscode.Diagnostic(
      new vscode.Range(line, col, line, Number.MAX_SAFE_INTEGER),
      err.message,
      severity,
    );
    diag.source = 'ChipOS Lint';
    if (err.rule) {
      diag.code = err.rule;
    }

    const list = byFile.get(file) ?? [];
    list.push(diag);
    byFile.set(file, list);
  }

  for (const [file, diags] of byFile) {
    diagnostics.set(vscode.Uri.file(file), diags);
  }
}

function resolveFilePath(err: LintError, workspacePath?: string): string {
  const raw = err.file ?? 'unknown';
  if (raw.startsWith('/')) {
    return raw;
  }
  if (workspacePath) {
    return `${workspacePath}/${raw}`;
  }
  return raw;
}

function mapSeverity(
  sev?: string,
): vscode.DiagnosticSeverity {
  switch (sev) {
    case 'error':
      return vscode.DiagnosticSeverity.Error;
    case 'warning':
      return vscode.DiagnosticSeverity.Warning;
    case 'info':
    case 'note':
      return vscode.DiagnosticSeverity.Information;
    default:
      return vscode.DiagnosticSeverity.Error;
  }
}
