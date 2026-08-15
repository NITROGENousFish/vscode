import { createEventBus } from './shared/main_panel/core/eventBus.js';
import * as messageModel from './shared/main_panel/core/messageModel.js';
import { createStore } from './shared/main_panel/core/store.js';

import * as confirmCard from './shared/main_panel/modules/confirmCard.js';
import * as contextHud from './shared/main_panel/modules/contextHud.js';
import * as dom from './shared/main_panel/modules/dom.js';
import * as execPanel from './shared/main_panel/modules/execPanel.js';
import * as input from './shared/main_panel/modules/input.js';
import * as mcpSettings from './shared/main_panel/modules/mcpSettings.js';
import * as mention from './shared/main_panel/modules/mention.js';
import * as messageRenderer from './shared/main_panel/modules/messageRenderer.js';
import * as modeSelector from './shared/main_panel/modules/modeSelector.js';
import * as progressCard from './shared/main_panel/modules/progressCard.js';
import * as reportCards from './shared/main_panel/modules/reportCards.js';
import * as session from './shared/main_panel/modules/session.js';
import * as settings from './shared/main_panel/modules/settings.js';
import * as skillBar from './shared/main_panel/modules/skillBar.js';
import * as skillCreate from './shared/main_panel/modules/skillCreate.js';
import * as skillDelete from './shared/main_panel/modules/skillDelete.js';
import * as specCard from './shared/main_panel/modules/specCard.js';
import * as toolTrace from './shared/main_panel/modules/toolTrace.js';
import { createSharedTitleBar } from './shared/title_bar/index.js';

import { createArtifactRegion } from './solo_view/artifact_region/index.js';
import { createHistoryRegion } from './solo_view/history_region/index.js';
import { createSoloLayoutState } from './solo_view/layoutState.js';
import { initializeSoloSurfaceController } from './solo_view/surface_controller/index.js';

const vscode = acquireVsCodeApi();
const bus = createEventBus();
const store = createStore();
const host = {
	send(type, payload = {}) {
		vscode.postMessage({ type, ...payload });
	},
};
const deps = { bus, host, store, vscode };

const layout = createSoloLayoutState();
const artifactRegion = createArtifactRegion({ bus, host, layout });
const historyRegion = createHistoryRegion({ bus, host, layout });
const sharedTitleBar = createSharedTitleBar({ bus, host, layout });

const SESSION_EVENTS = new Set([
	'taskStarted', 'taskStopped', 'taskComplete',
	'modelOutput', 'chat', 'roundStart', 'status',
	'toolStart', 'toolResult', 'subagentEvent',
	'confirmRequest', 'confirmAutoResolved', 'todo', 'fileChanges',
	'simReport', 'coverageReport', 'lintReport',
	'negotiationView', 'parallelProgress',
	'plan', 'error', 'loopProgress', 'verificationProgress', 'taskSummary',
	'modelTurnStart', 'modelTurnEnd', 'specReview',
]);

window.addEventListener('message', event => {
	const message = event.data;
	if (!message?.type) {
		return;
	}
	const sessionId = message.sessionId;
	if (SESSION_EVENTS.has(message.type) && session.isBackgroundSession(sessionId)) {
		session.withSession(sessionId, isActive => {
			message._isBackground = !isActive;
			bus.emit(message.type, message);
		});
	} else {
		bus.emit(message.type, message);
	}
});

// Shared conversation logic is initialized exactly once and survives both surfaces.
dom.init(deps);
messageModel.init(deps);
session.init(deps);
modeSelector.init(deps);
input.init(deps);
mention.init(deps);
settings.init(deps);
toolTrace.init(deps);
messageRenderer.init(deps);
confirmCard.init(deps);
execPanel.init(deps);
reportCards.init(deps);
progressCard.init(deps);
specCard.init(deps);
skillBar.init(deps);
mcpSettings.init(deps);
skillCreate.init(deps);
skillDelete.init(deps);
contextHud.init(deps);

sharedTitleBar.initialize();
artifactRegion.initialize();
layout.configure({
	onHistoryShown: () => host.send('requestSoloHistory'),
});
layout.initialize();
historyRegion.initialize();
initializeSoloSurfaceController({ artifactRegion, bus, historyRegion, host, layout });

bus.on('ui:openFile', data => {
	if (data.path) {
		host.send('openFile', { line: data.line, path: data.path });
	}
});
