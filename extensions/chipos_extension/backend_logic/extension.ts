import * as vscode from 'vscode';
import { ArtifactSurfaces } from './artifacts_logic/ArtifactSurfaces';
import { registerCommands } from './command_logic/registerCommands';
import { AgentFileWatcher } from './editor_logic/fileWatcher';
import { ChatPanelProvider } from './main_panel_logic/ChatPanelProvider';
import { StatusBarManager } from './status_logic/StatusBarManager';

let statusBar: StatusBarManager | undefined;
let chatProvider: ChatPanelProvider | undefined;
let fileWatcher: AgentFileWatcher | undefined;
let artifactSurfaces: ArtifactSurfaces | undefined;

function syncDynamicSkillContext(): void {
  const enabled = vscode.workspace
    .getConfiguration('chipos')
    .get<boolean>('dynamicSkill.enabled', true);
  vscode.commands.executeCommand('setContext', 'chipos.dynamicSkillEnabled', enabled);
}

export function activate(context: vscode.ExtensionContext): void {
  syncDynamicSkillContext();
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('chipos.dynamicSkill.enabled')) {
        syncDynamicSkillContext();
      }
    }),
  );

  chatProvider = new ChatPanelProvider(context.extensionUri, context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ChatPanelProvider.viewType,
      chatProvider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  artifactSurfaces = new ArtifactSurfaces(context.extensionUri, chatProvider);
  context.subscriptions.push(artifactSurfaces);

  statusBar = new StatusBarManager();
  context.subscriptions.push({ dispose: () => statusBar?.dispose() });

  chatProvider.onConnectionChange((state) => {
    statusBar?.update(state);
  });

  fileWatcher = new AgentFileWatcher();
  fileWatcher.enable();
  context.subscriptions.push({ dispose: () => fileWatcher?.dispose() });

  registerCommands(context, chatProvider, artifactSurfaces);
}

export function deactivate(): void {
  chatProvider?.disconnect();
  statusBar?.dispose();
  fileWatcher?.dispose();
  artifactSurfaces?.dispose();
}
