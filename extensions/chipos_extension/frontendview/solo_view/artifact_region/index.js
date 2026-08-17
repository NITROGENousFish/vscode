const TOOL_DEFINITIONS = Object.freeze({
	files: { iconPath: 'M2 2h12v12H2V2Zm1.5 1.5v9h3v-9h-3Zm4.5 0v9h4v-9h-4Z', label: 'Editor', supportsNewItem: true },
	terminal: { iconPath: 'M2 3h12v10H2V3Zm1.5 1.5v7h9v-7h-9Zm1 1 2 2-2 2 1 1 3-3-3-3-1 1Zm4 4h3V11h-3V9.5Z', label: 'Terminal' },
	browser: { iconPath: 'M8 1.5A6.5 6.5 0 1 1 8 14.5 6.5 6.5 0 0 1 8 1.5Zm-4.7 5.75h2.05c.08-1.5.42-2.87.95-3.86a5.03 5.03 0 0 0-3 3.86Zm0 1.5a5.03 5.03 0 0 0 3 3.86 9.6 9.6 0 0 1-.95-3.86H3.3Zm3.56-1.5h2.28C9 4.62 8.28 3 8 3s-1 1.62-1.14 4.25Zm0 1.5C7 11.38 7.72 13 8 13s1-1.62 1.14-4.25H6.86Zm3.79-1.5h2.05a5.03 5.03 0 0 0-3-3.86c.53.99.87 2.36.95 3.86Zm0 1.5a9.6 9.6 0 0 1-.95 3.86 5.03 5.03 0 0 0 3-3.86h-2.05Z', label: 'Browser', supportsNewItem: true },
	changes: { iconPath: 'M3 2h1.5v8.4l1.8-1.8 1.05 1.05L3.75 13.3.15 9.65 1.2 8.6 3 10.4V2Zm8.5.7 3.6 3.65-1.05 1.05-1.8-1.8V14h-1.5V5.6L8.95 7.4 7.9 6.35 11.5 2.7Z', label: 'Changes' },
});
const NATIVE_TOOL_KINDS = new Set(['files', 'terminal', 'browser']);

export function createArtifactRegion({ bus, host, layout }) {
	const artifactOutputs = new Map();
	const toolGroups = new Map();
	let activeToolKind = '';
	let layoutFrame = 0;
	let lastLayout = '';
	let nativeBottomPanelVisible = false;
	let nativeRightSideBarVisible = false;
	let editorState = {
		hasBrowserEditors: false,
		hasEditorEditors: false,
	};

	function ensureGroup(kind) {
		const definition = TOOL_DEFINITIONS[kind];
		if (!definition) {
			return undefined;
		}
		let group = toolGroups.get(kind);
		if (!group) {
			group = {
				kind,
				label: definition.label,
				supportsNewItem: definition.supportsNewItem === true,
			};
			toolGroups.set(kind, group);
		}
		return group;
	}

	function isArtifactNativeToolVisible(kind = activeToolKind) {
		return layout.state.surfaceMode === 'solo'
			&& layout.state.artifactVisible
			&& toolGroups.has(kind)
			&& NATIVE_TOOL_KINDS.has(kind);
	}

	function emitLayout(force = false, visibleOverride) {
		const main = document.getElementById('soloArtifactMain');
		if (!main) {
			return;
		}
		const regionVisible = layout.state.surfaceMode === 'solo' && layout.state.artifactVisible;
		const visible = typeof visibleOverride === 'boolean' ? visibleOverride : isArtifactNativeToolVisible();
		const mainRect = main.getBoundingClientRect();
		const mainBounds = regionVisible && mainRect.width > 0 && mainRect.height > 0 ? {
			height: Math.max(0, Math.round(mainRect.height)),
			left: Math.round(mainRect.left),
			top: Math.round(mainRect.top),
			width: Math.max(0, Math.round(mainRect.width)),
		} : undefined;
		const payload = {
			bottomPanelVisible: nativeBottomPanelVisible,
			mainBounds,
			rightSideBarVisible: nativeRightSideBarVisible,
			visible,
		};
		const serialized = JSON.stringify(payload);
		if (force || serialized !== lastLayout) {
			lastLayout = serialized;
			host.send('soloArtifactLayout', payload);
		}
	}

	function flushLayout(force = false, visibleOverride) {
		if (layoutFrame) {
			cancelAnimationFrame(layoutFrame);
		}
		layoutFrame = 0;
		emitLayout(force, visibleOverride);
	}

	function scheduleLayout(force = false) {
		if (layoutFrame) {
			cancelAnimationFrame(layoutFrame);
		}
		layoutFrame = requestAnimationFrame(() => {
			layoutFrame = 0;
			emitLayout(force);
		});
	}

	function sendTool(kind, action) {
		if (!TOOL_DEFINITIONS[kind]) {
			return;
		}
		host.send('soloArtifactTool', { action, kind });
		flushLayout();
	}

	function activateTool(kind, notifyHost = true) {
		if (!toolGroups.has(kind)) {
			return;
		}
		activeToolKind = kind;
		renderToolState();
		if (notifyHost) {
			sendTool(kind, 'activate');
		}
	}

	function createTool(kind) {
		if (toolGroups.has(kind)) {
			activateTool(kind);
			return;
		}
		if (!ensureGroup(kind)) {
			return;
		}
		activeToolKind = kind;
		renderToolState();
		// Editor and Browser each project one type-pure native Editor Group in
		// Solo. Reopening Browser finds that group; the dedicated New button is
		// the only outer-tool action that deliberately creates another page.
		const action = kind === 'files' || kind === 'changes' || (kind === 'browser' && editorState.hasBrowserEditors)
			? 'activate'
			: 'new';
		sendTool(kind, action);
	}

	function closeTool(kind) {
		if (!toolGroups.has(kind)) {
			return;
		}
		const wasActive = activeToolKind === kind;
		toolGroups.delete(kind);
		if (wasActive) {
			const remainingKinds = Array.from(toolGroups.keys());
			activeToolKind = remainingKinds[remainingKinds.length - 1] || '';
		}
		renderToolState();
		if (wasActive && activeToolKind) {
			sendTool(activeToolKind, 'activate');
		}
		// Closing an outer tool only hides its Artifact entry. The native inputs
		// stay alive in their isolated Solo group until IDE restoration.
		host.send('soloArtifactTool', { action: 'close', kind });
		if (!wasActive || !activeToolKind) {
			flushLayout();
		}
	}

	function createToolItem() {
		const group = toolGroups.get(activeToolKind);
		if (group?.supportsNewItem) {
			sendTool(activeToolKind, 'new');
		}
	}

	function toggleNativeCompanion(companion) {
		if (companion === 'bottomPanel') {
			nativeBottomPanelVisible = !nativeBottomPanelVisible;
		} else {
			nativeRightSideBarVisible = !nativeRightSideBarVisible;
		}
		renderToolState();
		flushLayout(true);
	}

	function createToolIcon(kind) {
		const icon = document.createElement('span');
		icon.className = 'solo-artifact-tool-icon';
		icon.setAttribute('aria-hidden', 'true');
		icon.innerHTML = `<svg viewBox="0 0 16 16" fill="currentColor"><path d="${TOOL_DEFINITIONS[kind]?.iconPath || ''}"/></svg>`;
		return icon;
	}

	function requestToolMenu() {
		const button = document.getElementById('soloArtifactAddTool');
		if (!button) {
			return;
		}
		const rect = button.getBoundingClientRect();
		host.send('soloArtifactToolMenu', {
			openKinds: Array.from(toolGroups.keys()),
			x: Math.round(rect.right),
			y: Math.round(rect.bottom + 4),
		});
	}

	function renderToolState() {
		const toolTabs = document.getElementById('soloArtifactToolTabs');
		const newToolItem = document.getElementById('soloArtifactNewToolItem');
		const editorCompanionActions = document.getElementById('soloArtifactEditorCompanionActions');
		if (!toolTabs) {
			return;
		}
		toolTabs.replaceChildren(...Array.from(toolGroups.values()).map(group => {
			const shell = document.createElement('div');
			shell.className = 'solo-artifact-tool-tab-shell';
			const button = document.createElement('button');
			const selected = group.kind === activeToolKind;
			shell.classList.toggle('active', selected);
			button.type = 'button';
			button.className = 'solo-artifact-tool-tab';
			button.dataset.soloArtifactToolKind = group.kind;
			button.setAttribute('role', 'tab');
			button.setAttribute('aria-selected', String(selected));
			button.tabIndex = selected ? 0 : -1;
			const label = document.createElement('span');
			label.className = 'solo-artifact-tool-tab-label';
			label.textContent = group.label;
			button.append(createToolIcon(group.kind), label);
			button.addEventListener('click', () => activateTool(group.kind));
			const close = document.createElement('button');
			close.type = 'button';
			close.className = 'solo-artifact-tool-close';
			close.setAttribute('aria-label', `关闭 ${group.label}`);
			close.title = `关闭 ${group.label}`;
			close.textContent = '×';
			close.addEventListener('click', () => closeTool(group.kind));
			shell.append(button, close);
			return shell;
		}));
		const activeGroup = toolGroups.get(activeToolKind);
		newToolItem?.classList.toggle('hidden', !activeGroup?.supportsNewItem);
		newToolItem?.setAttribute('title', `新建 ${activeGroup?.label || '项目'}`);
		newToolItem?.setAttribute('aria-label', `新建 ${activeGroup?.label || '项目'}`);
		document.body.classList.toggle('solo-artifact-has-tool', !!activeGroup);
		document.body.classList.toggle('solo-artifact-has-active-tool-bar', !!activeGroup?.supportsNewItem || activeToolKind === 'files');
		editorCompanionActions?.classList.toggle('hidden', activeToolKind !== 'files');
		const bottomPanelButton = document.getElementById('soloArtifactToggleBottomPanel');
		bottomPanelButton?.setAttribute('aria-pressed', String(nativeBottomPanelVisible));
		bottomPanelButton?.setAttribute('title', nativeBottomPanelVisible ? '收起底部面板' : '展开底部面板');
		bottomPanelButton?.setAttribute('aria-label', nativeBottomPanelVisible ? '收起底部面板' : '展开底部面板');
		const rightSideBarButton = document.getElementById('soloArtifactToggleRightSideBar');
		rightSideBarButton?.setAttribute('aria-pressed', String(nativeRightSideBarVisible));
		rightSideBarButton?.setAttribute('title', nativeRightSideBarVisible ? '收起右侧边栏' : '展开右侧边栏');
		rightSideBarButton?.setAttribute('aria-label', nativeRightSideBarVisible ? '收起右侧边栏' : '展开右侧边栏');
		layout.apply();
		scheduleLayout();
	}

	function applyEditorState(data) {
		if (!data || typeof data !== 'object') {
			return;
		}
		editorState = {
			hasBrowserEditors: data.hasBrowserEditors === true,
			hasEditorEditors: data.hasEditorEditors === true,
		};
		if (data.activeKind === 'files' || data.activeKind === 'browser') {
			ensureGroup(data.activeKind);
			activeToolKind = data.activeKind;
		}
		renderToolState();
		flushLayout();
	}

	function renderArtifactOutputs() {
		const hostElement = document.getElementById('soloArtifactOutputItems');
		const countElement = document.getElementById('soloArtifactOutputCount');
		if (!hostElement || !countElement) {
			return;
		}
		const items = Array.from(artifactOutputs.values()).slice(-12).reverse();
		countElement.textContent = String(items.length);
		if (!items.length) {
			hostElement.innerHTML = '<p class="solo-artifact-output-empty">预览、报告和生成文件会显示在这里。</p>';
			return;
		}
		hostElement.replaceChildren(...items.map(item => {
			const button = document.createElement('button');
			button.className = 'solo-artifact-output-item';
			button.type = 'button';
			button.textContent = item.label;
			button.title = item.path || item.label;
			if (item.path) {
				button.addEventListener('click', () => {
					ensureGroup('files');
					activeToolKind = 'files';
					renderToolState();
					sendTool('files', 'activate');
					host.send('openFile', { path: item.path });
				});
			}
			return button;
		}));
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
			onApplied: force => flushLayout(force),
		});
		document.getElementById('soloArtifactCollapse')?.addEventListener('click', () => void layout.toggle('artifact'));
		document.getElementById('soloArtifactRestore')?.addEventListener('click', () => void layout.toggle('artifact', true));
		document.getElementById('soloArtifactAddTool')?.addEventListener('click', event => {
			event.stopPropagation();
			requestToolMenu();
		});
		document.getElementById('soloArtifactToggleBottomPanel')?.addEventListener('click', () => toggleNativeCompanion('bottomPanel'));
		document.getElementById('soloArtifactToggleRightSideBar')?.addEventListener('click', () => toggleNativeCompanion('rightSideBar'));
		document.getElementById('soloArtifactNewToolItem')?.addEventListener('click', createToolItem);
		for (const button of document.querySelectorAll('[data-solo-artifact-create-tool]')) {
			button.addEventListener('click', () => createTool(button.dataset.soloArtifactCreateTool));
		}
		bus.on('toggleArtifact', () => void layout.toggle('artifact'));
		bus.on('soloArtifactToolMenuSelection', message => {
			const data = message?.data ?? message;
			if (TOOL_DEFINITIONS[data?.kind]) {
				createTool(data.kind);
			}
		});
		bus.on('toggleSoloArtifactCompanion', message => {
			const data = message?.data ?? message;
			if (activeToolKind === 'files' && (data?.companion === 'bottomPanel' || data?.companion === 'rightSideBar')) {
				toggleNativeCompanion(data.companion);
			}
		});
		bus.on('soloArtifactEditorState', message => applyEditorState(message?.data ?? message));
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
			const observer = new ResizeObserver(() => scheduleLayout());
			for (const id of ['soloArtifactRegion', 'soloArtifactChrome', 'soloArtifactMain']) {
				const element = document.getElementById(id);
				if (element) {
					observer.observe(element);
				}
			}
		}
		renderToolState();
	}

	function snapshot() {
		return {
			activeToolKind,
			bottomPanelVisible: nativeBottomPanelVisible,
			editorState,
			nativeToolVisible: isArtifactNativeToolVisible(),
			rightSideBarVisible: nativeRightSideBarVisible,
		};
	}

	return { flushLayout, initialize, isArtifactNativeToolVisible, scheduleLayout, snapshot };
}
