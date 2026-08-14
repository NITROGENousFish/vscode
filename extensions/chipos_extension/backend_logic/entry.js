'use strict';

const vscode = require('vscode');

let activeImplementation;

/**
 * ChipOS has two hosts with deliberately different presentation layers:
 *
 * - Editor/IDE windows keep using the original webview extension bundle.
 * - Agent Sessions/Solo windows use the native chat-session bridge.
 *
 * Keeping this dispatch in a tiny entry point prevents the legacy provider
 * from registering its view, status bar, file watcher, or commands in Solo.
 */
async function activate(context) {
	if (vscode.workspace.isAgentSessionsWorkspace) {
		activeImplementation = require('./solo.js');
		return activeImplementation.activate(context);
	}

	activeImplementation = require('./extension.js');
	await Promise.resolve(activeImplementation.activate(context));

	// The branded IDE always uses the ChipOS extension as its right-side chat
	// surface, including newly opened windows after a Solo → IDE handoff.
	try {
		await vscode.commands.executeCommand('chipos.chatView.focus');
	} catch (error) {
		console.warn('[ChipOS] Unable to reveal the IDE chat view:', error);
	}
}

function deactivate() {
	return activeImplementation?.deactivate?.();
}

module.exports = { activate, deactivate };
