import type { EventMiddleware, MiddlewareContext } from '../EventPipeline';
import type { DiffPreviewData } from '../../protocol_logic/protocol';
import { openDiffEditor } from '../../editor_logic/diffProvider';
import * as settings from '../../configuration_logic/settings';

export class DiffPreviewMiddleware implements EventMiddleware {
  readonly name = 'DiffPreview';

  matches(eventType: string): boolean {
    return eventType === 'diff_preview';
  }

  async handle(ctx: MiddlewareContext): Promise<void> {
    const workspacePath = settings.getWorkspacePath();
    await openDiffEditor(ctx.data as DiffPreviewData, workspacePath);
  }
}
