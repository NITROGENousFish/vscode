import * as vscode from 'vscode';

/**
 * Watches for file changes in the workspace and auto-opens files
 * created or modified by the Agent.
 */
export class AgentFileWatcher {
  private watcher: vscode.FileSystemWatcher | undefined;
  private _enabled = false;

  enable(): void {
    if (this._enabled) {
      return;
    }
    this._enabled = true;

    // Watch for Verilog/SystemVerilog and common HDL files
    this.watcher = vscode.workspace.createFileSystemWatcher(
      '**/*.{v,sv,svh,vh}',
    );

    this.watcher.onDidCreate((uri) => {
      vscode.window.showTextDocument(uri, { preview: true, preserveFocus: true });
    });
  }

  disable(): void {
    this._enabled = false;
    this.watcher?.dispose();
    this.watcher = undefined;
  }

  dispose(): void {
    this.disable();
  }
}
