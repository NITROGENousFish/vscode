import * as path from 'path';
import * as vscode from 'vscode';
import type { ArtifactSurfaces } from '../artifacts_logic/ArtifactSurfaces';
import * as settings from '../configuration_logic/settings';
import type { ChatPanelProvider, SoloArtifactCompanion, SoloArtifactToolKind } from '../main_panel_logic/ChatPanelProvider';

function isSoloArtifactToolKind(kind: unknown): kind is SoloArtifactToolKind {
	return kind === 'files' || kind === 'terminal' || kind === 'browser' || kind === 'changes';
}

function isSoloArtifactCompanion(companion: unknown): companion is SoloArtifactCompanion {
	return companion === 'bottomPanel' || companion === 'rightSideBar';
}

export function registerCommands(
	context: vscode.ExtensionContext,
	chatProvider: ChatPanelProvider,
	artifactSurfaces: ArtifactSurfaces,
): void {
	context.subscriptions.push(
		vscode.commands.registerCommand('chipos.openChat', () => {
			vscode.commands.executeCommand('chipos.chatView.focus');
		}),
		vscode.commands.registerCommand('chipos.disconnect', () => {
			chatProvider.disconnect();
			vscode.window.showInformationMessage('ChipOS: All sessions disconnected.');
		}),
		vscode.commands.registerCommand('chipos.stopTask', () => {
			chatProvider.stopTask();
			vscode.window.showInformationMessage('ChipOS: Stop requested for all sessions.');
		}),
		vscode.commands.registerCommand('chipos.newSession', () => {
			chatProvider.postCommand('newSessionFromHost');
		}),
		vscode.commands.registerCommand('chipos.sessionHistory', async () => {
			await vscode.commands.executeCommand('chipos.chatView.focus');
			chatProvider.openHistory();
		}),
		vscode.commands.registerCommand('chipos.openSettings', () => {
			vscode.commands.executeCommand('workbench.action.openSettings', 'chipos');
		}),
		vscode.commands.registerCommand('chipos.openMcpSettings', () => {
			chatProvider.postCommand('toggleMcpPanel');
		}),
		vscode.commands.registerCommand('chipos.setSurfaceMode', mode => {
			return chatProvider.setSurfaceMode(mode);
		}),
		vscode.commands.registerCommand('chipos.soloArtifactToolMenuSelection', (kind: unknown) => {
			if (isSoloArtifactToolKind(kind)) {
				chatProvider.selectSoloArtifactTool(kind);
			}
		}),
		vscode.commands.registerCommand('chipos.soloArtifactEditorGroupState', (state: unknown) => {
			chatProvider.setSoloArtifactEditorGroupState(state);
		}),
		vscode.commands.registerCommand('chipos.toggleSoloArtifactCompanion', (companion: unknown) => {
			if (isSoloArtifactCompanion(companion)) {
				chatProvider.toggleSoloArtifactCompanion(companion);
			}
		}),
		vscode.commands.registerCommand('chipos.openSoloArtifactTools', () => {
			artifactSurfaces.showTools();
		}),
		vscode.commands.registerCommand('chipos.closeSoloArtifactTools', () => {
			artifactSurfaces.closeTools();
		}),
		vscode.commands.registerCommand('chipos.clearHistory', () => {
			chatProvider.postCommand('clearHistoryFromHost');
		}),
		vscode.commands.registerCommand('chipos.closeAllSessions', () => {
			chatProvider.postCommand('closeAllFromHost');
		}),
		vscode.commands.registerCommand('chipos.addToChat', () => {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				return;
			}

			const workspacePath = settings.getWorkspacePath();
			const filePath = editor.document.uri.fsPath;
			const relativePath = path.relative(workspacePath, filePath);
			const fileName = path.basename(filePath);
			const selection = editor.selection;
			if (selection.isEmpty) {
				chatProvider.postAddToChat({ path: relativePath, type: 'file', name: fileName });
			} else {
				chatProvider.postAddToChat({
					content: editor.document.getText(selection),
					endLine: selection.end.line + 1,
					languageId: editor.document.languageId,
					name: fileName,
					path: relativePath,
					startLine: selection.start.line + 1,
					type: 'snippet',
				});
			}
			vscode.commands.executeCommand('chipos.chatView.focus');
		}),
	);
}
