import type { EventMiddleware, MiddlewareContext } from '../EventPipeline';
import type { FileChangeInfo } from '../../protocol_logic/protocol';
import { getAllGitChangedFiles } from '../../editor_logic/diffProvider';
import * as settings from '../../configuration_logic/settings';

interface SessionFileChanges {
  fileChanges: Map<string, FileChangeInfo>;
}

export class FileSyncMiddleware implements EventMiddleware {
  readonly name = 'FileSync';

  constructor(
    private _getSessions: () => Map<string, SessionFileChanges>,
    private _postToWebview: (msg: Record<string, unknown>) => void,
  ) {}

  matches(eventType: string, data: unknown): boolean {
    if (eventType === 'task_complete' || eventType === 'confirm_request') return true;
    if (eventType === 'tool_result') {
      return (data as { tool_name?: string }).tool_name === 'task';
    }
    return false;
  }

  async handle(ctx: MiddlewareContext): Promise<void> {
    const session = this._getSessions().get(ctx.sessionId);
    if (!session || !session.fileChanges.size) return;

    const workspacePath = settings.getWorkspacePath();
    const gitFiles = await getAllGitChangedFiles(workspacePath);
    if (!gitFiles.length) return;

    let updated = false;
    for (const f of gitFiles) {
      const existing = session.fileChanges.get(f.path);
      if (!existing) continue;
      const newEntry: FileChangeInfo = {
        path: f.path,
        action: existing.action === 'created' ? 'created' : f.action,
        additions: f.additions,
        deletions: f.deletions,
      };
      if (
        existing.additions !== newEntry.additions ||
        existing.deletions !== newEntry.deletions
      ) {
        session.fileChanges.set(f.path, newEntry);
        updated = true;
      }
    }

    if (updated) {
      this._postToWebview({
        type: 'fileChanges',
        sessionId: ctx.sessionId,
        data: { files: Array.from(session.fileChanges.values()) },
      });
    }
  }
}
