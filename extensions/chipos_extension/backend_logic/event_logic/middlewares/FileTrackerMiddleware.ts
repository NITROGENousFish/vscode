import * as path from 'path';
import * as fs from 'fs';
import * as vscode from 'vscode';
import type { EventMiddleware, MiddlewareContext } from '../EventPipeline';
import type { FileChangeInfo } from '../../protocol_logic/protocol';
import { getFileLineCount, getGitDiffStats, isGitTracked } from '../../editor_logic/diffProvider';
import * as settings from '../../configuration_logic/settings';

interface SessionFileChanges {
  fileChanges: Map<string, FileChangeInfo>;
}

export class FileTrackerMiddleware implements EventMiddleware {
  readonly name = 'FileTracker';

  constructor(
    private _getSessions: () => Map<string, SessionFileChanges>,
    private _postToWebview: (msg: Record<string, unknown>) => void,
  ) {}

  matches(eventType: string, data: unknown): boolean {
    if (eventType === 'worktree_files_applied') return true;
    if (eventType === 'tool_result') {
      const d = data as { tool_name?: string; is_error?: boolean };
      if (d.is_error) return false;
      return _isFileWriteTool(d.tool_name);
    }
    if (eventType === 'subagent_event') {
      const d = data as { kind?: string; tool_name?: string };
      return d.kind === 'tool_end' && _isFileWriteTool(d.tool_name);
    }
    return false;
  }

  async handle(ctx: MiddlewareContext): Promise<void> {
    const session = this._getSessions().get(ctx.sessionId);
    if (!session) return;

    if (ctx.eventType === 'worktree_files_applied') {
      await this._handleWorktreeFiles(ctx, session);
      return;
    }

    const d = ctx.data as Record<string, unknown>;
    if (!_hasMaterialFileChange(d)) return;

    let rawPath = d.file_path as string | undefined;
    if (!rawPath) {
      const content = (d.content as string) ?? (d.summary as string) ?? '';
      rawPath = extractFilePath(content);
    }
    if (!rawPath) return;

    const workspacePath = settings.getWorkspacePath();
    const relativePath = normalizePath(rawPath, workspacePath);
    const isNew = !session.fileChanges.has(relativePath) && !(await isGitTracked(relativePath, workspacePath));
    const stats = isNew
      ? { additions: await getFileLineCount(path.join(workspacePath, relativePath)), deletions: 0 }
      : await getGitDiffStats(relativePath, workspacePath);

    session.fileChanges.set(relativePath, {
      path: relativePath,
      action: isNew ? 'created' : 'modified',
      additions: stats.additions,
      deletions: stats.deletions,
    });

    this._postToWebview({
      type: 'fileChanges',
      sessionId: ctx.sessionId,
      data: { files: Array.from(session.fileChanges.values()) },
    });
  }

  private async _handleWorktreeFiles(
    ctx: MiddlewareContext,
    session: SessionFileChanges,
  ): Promise<void> {
    const d = ctx.data as { files?: Array<{ path: string; action?: string; additions?: number; deletions?: number }> };
    const files = d.files;
    if (!files?.length) return;

    const workspacePath = settings.getWorkspacePath();
    for (const f of files) {
      const relativePath = normalizePath(f.path, workspacePath);
      const stats = await getGitDiffStats(relativePath, workspacePath);
      session.fileChanges.set(relativePath, {
        path: relativePath,
        action: f.action === 'A' ? 'created' : 'modified',
        additions: stats.additions || f.additions || 0,
        deletions: stats.deletions || f.deletions || 0,
      });
    }

    this._postToWebview({
      type: 'fileChanges',
      sessionId: ctx.sessionId,
      data: { files: Array.from(session.fileChanges.values()) },
    });
  }
}

const _FILE_WRITE_TOOLS = new Set([
  'write_file', 'edit_file', 'file_edit', 'str_replace',
]);
function _isFileWriteTool(name?: string): boolean {
  return !!name && _FILE_WRITE_TOOLS.has(name);
}

export class AutoOpenFileMiddleware implements EventMiddleware {
  readonly name = 'AutoOpenFile';

  matches(eventType: string, data: unknown): boolean {
    if (eventType !== 'tool_result') return false;
    const d = data as { tool_name?: string; is_error?: boolean };
    return !d.is_error && _isFileWriteTool(d.tool_name);
  }

  handle(ctx: MiddlewareContext): void {
    const d = ctx.data as Record<string, unknown>;
    if (!_hasMaterialFileChange(d)) return;

    let rawPath = d.file_path as string | undefined;
    if (!rawPath) {
      rawPath = extractFilePath((d.content as string) ?? '');
    }
    if (!rawPath) return;

    const workspacePath = settings.getWorkspacePath();
    const relativePath = normalizePath(rawPath, workspacePath);
    const fullPath = path.join(workspacePath, relativePath);
    if (fs.existsSync(fullPath)) {
      vscode.window.showTextDocument(vscode.Uri.file(fullPath), {
        preview: true,
        preserveFocus: true,
      });
    }
  }
}

function extractFilePath(content: string): string | undefined {
  try {
    const parsed = JSON.parse(content);
    if (parsed.path) return parsed.path;
    if (parsed.file_path) return parsed.file_path;
    if (parsed.file_name) return parsed.file_name;
  } catch { /* not JSON */ }

  const jsonPathMatch = content.match(/"path"\s*:\s*"([^"]+)"/);
  if (jsonPathMatch) return jsonPathMatch[1];

  // Python dict format (single quotes)
  const pyPathMatch = content.match(/'path'\s*:\s*'([^']+)'/);
  if (pyPathMatch) return pyPathMatch[1];

  const updatedMatch = content.match(/Updated file\s+(\/[^\s'"]+)/);
  if (updatedMatch) return updatedMatch[1];

  const editMatch = content.match(/in '([^']+)'/);
  if (editMatch) return editMatch[1];

  return undefined;
}

function normalizePath(filePath: string, workspacePath: string): string {
  if (!filePath.startsWith('/')) {
    return filePath;
  }
  // Distinguish a real host absolute path from a workspace-virtual path:
  // '/home/xx/wd/rtl/a.sv' with workspace '/home/xx/wd' is absolute — strip
  // the workspace prefix to get 'rtl/a.sv' (never join blindly, or we'd get
  // '<ws>/home/xx/wd/rtl/a.sv'); any other '/…' path is workspace-virtual
  // (backend virtual_mode semantics), so just drop the leading slash.
  for (const ws of workspacePrefixes(workspacePath)) {
    if (filePath === ws) {
      return '.';
    }
    if (filePath.startsWith(ws + '/')) {
      return filePath.slice(ws.length + 1);
    }
  }
  return filePath.slice(1);
}

function workspacePrefixes(workspacePath: string): string[] {
  const ws = workspacePath.replace(/\/+$/, '');
  const out = ws ? [ws] : [];
  // The backend resolves root_dir (Path.resolve), so absolute paths it
  // reports may use the realpath form of a symlinked workspace.
  try {
    const real = fs.realpathSync(ws).replace(/\/+$/, '');
    if (real && real !== ws) {
      out.push(real);
    }
  } catch { /* keep the lexical form only */ }
  return out;
}

function _hasMaterialFileChange(data: Record<string, unknown>): boolean {
  const toolName = String(data.tool_name || '');
  const directApplied = data.change_applied;
  if (typeof directApplied === 'boolean') return directApplied;

  const parsed = _parseStructuredContent(data.content);
  if (typeof parsed.change_applied === 'boolean') return parsed.change_applied;
  if (toolName === 'write_file') {
    return !parsed.error;
  }

  const replaced = typeof data.replaced === 'number'
    ? data.replaced
    : (typeof parsed.replaced === 'number' ? parsed.replaced : null);
  if (toolName === 'edit_file' || toolName === 'file_edit' || toolName === 'str_replace') {
    if (typeof replaced === 'number') return replaced > 0;
  }
  return true;
}

function _parseStructuredContent(content: unknown): Record<string, unknown> {
  if (typeof content !== 'string') return {};
  try {
    const parsed = JSON.parse(content);
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}
