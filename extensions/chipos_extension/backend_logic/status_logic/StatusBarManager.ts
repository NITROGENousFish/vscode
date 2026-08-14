import * as vscode from 'vscode';
import { ConnectionState } from '../connection_logic/WebSocketClient';

const ICONS: Record<ConnectionState, string> = {
  [ConnectionState.DISCONNECTED]: '$(debug-disconnect)',
  [ConnectionState.CONNECTING]: '$(sync~spin)',
  [ConnectionState.CONNECTED]: '$(pass-filled)',
  [ConnectionState.RECONNECTING]: '$(sync~spin)',
};

const COLORS: Record<ConnectionState, string | undefined> = {
  [ConnectionState.DISCONNECTED]: 'statusBarItem.errorBackground',
  [ConnectionState.CONNECTING]: undefined,
  [ConnectionState.CONNECTED]: undefined,
  [ConnectionState.RECONNECTING]: 'statusBarItem.warningBackground',
};

export class StatusBarManager {
  private item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      100,
    );
    this.item.command = 'chipos.openChat';
    this.update(ConnectionState.DISCONNECTED);
    this.item.show();
  }

  update(state: ConnectionState): void {
    const icon = ICONS[state];
    const labels: Record<ConnectionState, string> = {
      [ConnectionState.DISCONNECTED]: 'Disconnected',
      [ConnectionState.CONNECTING]: 'Connecting...',
      [ConnectionState.CONNECTED]: 'Connected',
      [ConnectionState.RECONNECTING]: 'Reconnecting...',
    };
    this.item.text = `${icon} ChipOS: ${labels[state]}`;
    this.item.backgroundColor = COLORS[state]
      ? new vscode.ThemeColor(COLORS[state]!)
      : undefined;
    this.item.tooltip = `ChipOS Agent – ${labels[state]}. Click to open chat.`;
  }

  dispose(): void {
    this.item.dispose();
  }
}
