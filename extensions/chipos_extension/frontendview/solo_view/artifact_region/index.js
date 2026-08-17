import { createArtifactPanelModel } from './artifactPanelModel.js';
import { createArtifactPanelView } from './artifactPanelView.js';
import { createArtifactProjection } from './artifactProjection.js';
import { ARTIFACT_NATIVE_TOOL_KINDS, isArtifactToolKind } from './toolDefinitions.js';

export function createArtifactRegion({ bus, host, layout }) {
	const artifactOutputs = new Map();
	const model = createArtifactPanelModel();
	const projection = createArtifactProjection({ host, layout, model });
	let view;

	function commit(action) {
		if (!action()) {
			return;
		}
		view.render();
		layout.apply();
	}

	function activateTool(kind) {
		commit(() => model.activate(kind));
	}

	function createTool(kind) {
		commit(() => model.open(kind));
	}

	function closeTool(kind) {
		commit(() => model.close(kind));
	}

	view = createArtifactPanelView({ model, onActivate: activateTool, onClose: closeTool });

	function isArtifactNativeToolVisible() {
		const state = model.snapshot();
		return layout.state.surfaceMode === 'solo'
			&& layout.state.artifactVisible
			&& state.openKinds.includes(state.activeKind)
			&& ARTIFACT_NATIVE_TOOL_KINDS.has(state.activeKind);
	}

	function requestToolMenu() {
		const button = document.getElementById('soloArtifactAddTool');
		if (!button) {
			return;
		}
		const rect = button.getBoundingClientRect();
		host.send('soloArtifactToolMenu', {
			openKinds: model.snapshot().openKinds,
			x: Math.round(rect.right),
			y: Math.round(rect.bottom + 4),
		});
	}

	function toggleNativeCompanion(companion) {
		if (model.snapshot().activeKind === 'files') {
			commit(() => model.toggleCompanion(companion));
		}
	}

	function renderArtifactOutputs() {
		const items = Array.from(artifactOutputs.values()).slice(-12).reverse().map(item => ({
			...item,
			onOpen: item.path ? () => {
				createTool('files');
				host.send('openFile', { path: item.path });
			} : undefined,
		}));
		view.renderOutputs(items);
	}

	function rememberArtifactOutput(key, label, path) {
		artifactOutputs.set(key, { label, path });
		renderArtifactOutputs();
	}

	function handleFileChanges(message) {
		for (const file of message?.data?.files || []) {
			if (!file?.path) {
				continue;
			}
			const added = Number(file.additions || file.added || 0);
			const removed = Number(file.deletions || file.removed || 0);
			const summary = added || removed ? `  +${added} −${removed}` : '';
			rememberArtifactOutput(`file:${file.path}`, `${file.path}${summary}`, file.path);
		}
	}

	function initialize() {
		layout.configure({
			isArtifactNativeToolVisible,
			onApplied: force => projection.flush(force),
		});
		document.getElementById('soloArtifactCollapse')?.addEventListener('click', () => void layout.toggle('artifact'));
		document.getElementById('soloArtifactRestore')?.addEventListener('click', () => void layout.toggle('artifact', true));
		document.getElementById('soloArtifactAddTool')?.addEventListener('click', event => {
			event.stopPropagation();
			requestToolMenu();
		});
		document.getElementById('soloArtifactToggleBottomPanel')?.addEventListener('click', () => toggleNativeCompanion('bottomPanel'));
		document.getElementById('soloArtifactToggleRightSideBar')?.addEventListener('click', () => toggleNativeCompanion('rightSideBar'));
		for (const button of document.querySelectorAll('[data-solo-artifact-create-tool]')) {
			button.addEventListener('click', () => createTool(button.dataset.soloArtifactCreateTool));
		}
		bus.on('toggleArtifact', () => void layout.toggle('artifact'));
		bus.on('soloArtifactToolMenuSelection', message => {
			const data = message?.data ?? message;
			if (isArtifactToolKind(data?.kind)) {
				createTool(data.kind);
			}
		});
		bus.on('toggleSoloArtifactCompanion', message => {
			const data = message?.data ?? message;
			if (data?.companion === 'bottomPanel' || data?.companion === 'rightSideBar') {
				toggleNativeCompanion(data.companion);
			}
		});
		bus.on('soloArtifactEditorState', message => {
			if (model.applyEditorState(message?.data ?? message)) {
				view.render();
			}
		});
		bus.on('fileChanges', handleFileChanges);
		for (const eventName of ['simReport', 'coverageReport', 'lintReport', 'taskSummary', 'specReview']) {
			bus.on(eventName, message => {
				const data = message?.data || message || {};
				const label = data.title || data.name || eventName.replace(/([A-Z])/g, ' $1');
				const path = data.path || data.file || data.uri;
				rememberArtifactOutput(`${eventName}:${path || label}`, label, path);
			});
		}
		if (typeof ResizeObserver === 'function') {
			const observer = new ResizeObserver(() => projection.schedule());
			for (const id of ['soloArtifactRegion', 'soloArtifactChrome', 'soloArtifactMain']) {
				const element = document.getElementById(id);
				if (element) {
					observer.observe(element);
				}
			}
		}
		view.render();
		renderArtifactOutputs();
		projection.flush(true);
	}

	return {
		flushLayout: projection.flush,
		initialize,
		isArtifactNativeToolVisible,
		scheduleLayout: projection.schedule,
		snapshot: model.snapshot,
	};
}
