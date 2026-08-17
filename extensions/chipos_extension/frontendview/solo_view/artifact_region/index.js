const TOOL_DEFINITIONS = Object.freeze({
	files: { label: 'Editor', itemTabs: true, supportsCloseItem: true, supportsNewItem: true },
	terminal: { label: 'Terminal' },
	browser: { label: 'Browser', itemTabs: true, supportsCloseItem: true, supportsNewItem: true },
	changes: { label: 'Changes', itemTabs: true },
});
const NATIVE_TOOL_KINDS = new Set(['files', 'terminal', 'browser']);

export function createArtifactRegion({ bus, host, layout }) {
	const artifactOutputs = new Map();
	const toolGroups = new Map();
	let activeToolKind = '';
	let layoutFrame = 0;
	let lastLayout = '';
	let lastBarHeight = 0;
	let nativeBottomPanelVisible = false;
	let nativeRightSideBarVisible = false;

	function itemId(item, fallbackIndex = 0) {
		if (item == null) {
			return `item-${fallbackIndex}`;
		}
		if (typeof item === 'string' || typeof item === 'number') {
			return String(item);
		}
		return String(item.id ?? item.item ?? item.path ?? item.uri ?? item.name ?? `item-${fallbackIndex}`);
	}

	function normalizeItem(item, fallbackIndex = 0) {
		const id = itemId(item, fallbackIndex);
		if (item == null || typeof item === 'string' || typeof item === 'number') {
			return { id, label: String(item ?? id) };
		}
		return { ...item, id, label: String(item.label ?? item.name ?? item.title ?? item.path ?? item.uri ?? id) };
	}

	function ensureGroup(kind) {
		const definition = TOOL_DEFINITIONS[kind];
		if (!definition) {
			return undefined;
		}
		let group = toolGroups.get(kind);
		if (!group) {
			group = {
				activeItemId: '',
				items: new Map(),
				kind,
				label: definition.label,
				supportsCloseItem: definition.supportsCloseItem === true,
				supportsNewItem: definition.supportsNewItem === true,
			};
			toolGroups.set(kind, group);
		}
		return group;
	}

	function upsertItem(kind, item, activate = false) {
		const group = ensureGroup(kind);
		if (!group || item == null) {
			return;
		}
		const normalized = normalizeItem(item, group.items.size);
		group.items.set(normalized.id, normalized);
		if (activate || !group.activeItemId) {
			group.activeItemId = normalized.id;
		}
		if (!activeToolKind) {
			activeToolKind = kind;
		}
	}

	function isArtifactNativeToolVisible(kind = activeToolKind) {
		return layout.state.surfaceMode === 'solo'
			&& layout.state.artifactVisible
			&& toolGroups.has(kind)
			&& NATIVE_TOOL_KINDS.has(kind);
	}

	function emitLayout(force = false, visibleOverride) {
		const region = document.getElementById('soloArtifactRegion');
		const chrome = document.getElementById('soloArtifactChrome');
		const main = document.getElementById('soloArtifactMain');
		if (!region || !chrome || !main) {
			return;
		}
		const regionVisible = layout.state.surfaceMode === 'solo' && layout.state.artifactVisible;
		const visible = typeof visibleOverride === 'boolean' ? visibleOverride : isArtifactNativeToolVisible();
		const regionRect = region.getBoundingClientRect();
		const chromeRect = chrome.getBoundingClientRect();
		const mainRect = main.getBoundingClientRect();
		if (regionVisible && (chromeRect.height > 0 || mainRect.top > regionRect.top)) {
			// The item-tab row can become visible in the same turn that a native
			// editor is activated. Its parent ResizeObserver may still report the
			// previous size, while the following flex item already has the exact
			// content boundary. Use the furthest boundary so Browser's navbar starts
			// below all Artifact chrome on the very first frame.
			lastBarHeight = Math.round(Math.max(chromeRect.bottom, mainRect.top) - regionRect.top);
		}
		const barHeight = Math.max(0, lastBarHeight);
		const width = regionVisible ? Math.max(0, Math.round(regionRect.width)) : 0;
		main.dataset.barHeight = String(barHeight);
		const payload = {
			barHeight,
			bottomPanelVisible: nativeBottomPanelVisible,
			rightSideBarVisible: nativeRightSideBarVisible,
			visible,
			width,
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

	function sendTool(kind, action, item) {
		if (!TOOL_DEFINITIONS[kind]) {
			return;
		}
		const payload = { action, kind };
		if (item != null && item !== '') {
			payload.item = typeof item === 'object' ? item.id : item;
		}
		host.send('soloArtifactTool', payload);
		flushLayout();
	}

	function activateTool(kind, selectedItemId, notifyHost = true) {
		const group = toolGroups.get(kind);
		if (!group) {
			return;
		}
		activeToolKind = kind;
		if (selectedItemId != null && group.items.has(String(selectedItemId))) {
			group.activeItemId = String(selectedItemId);
		}
		renderToolState();
		if (notifyHost) {
			sendTool(kind, 'activate', group.activeItemId || undefined);
		}
	}

	function createTool(kind) {
		if (toolGroups.has(kind)) {
			// Artifact Tool Tabs are singleton containers. Re-selecting a type must
			// reveal its existing container; `new` is reserved for adding an item
			// inside a newly opened container.
			activateTool(kind);
			return;
		}
		if (!ensureGroup(kind)) {
			return;
		}
		activeToolKind = kind;
		renderToolState();
		// Editor opens on the stock Workbench editor state. Files are opened only
		// when the user chooses one, rather than forcing Quick Open on first use.
		sendTool(kind, kind === 'files' ? 'activate' : 'new');
	}

	function closeTool(kind) {
		const group = toolGroups.get(kind);
		if (!group) {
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
			const nextGroup = toolGroups.get(activeToolKind);
			sendTool(activeToolKind, 'activate', nextGroup?.activeItemId || undefined);
		}
		// An active Editor Group cannot be merged reliably, so activate the
		// neighbor above before asking the Workbench to release this container.
		host.send('soloArtifactTool', { action: 'close', kind });
		if (!wasActive || !activeToolKind) {
			flushLayout();
		}
	}

	function createToolItem() {
		const group = toolGroups.get(activeToolKind);
		if (!group?.supportsNewItem) {
			return;
		}
		host.send('soloArtifactTool', { action: 'new', kind: activeToolKind });
	}

	function closeToolItem(kind, itemId) {
		const group = toolGroups.get(kind);
		if (!group?.supportsCloseItem) {
			return;
		}
		host.send('soloArtifactTool', { action: 'closeItem', item: itemId, kind });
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

	function renderToolState() {
		const toolTabs = document.getElementById('soloArtifactToolTabs');
		const toolItemTabs = document.getElementById('soloArtifactToolItemTabs');
		const newToolItem = document.getElementById('soloArtifactNewToolItem');
		const editorCompanionActions = document.getElementById('soloArtifactEditorCompanionActions');
		if (!toolTabs || !toolItemTabs) {
			return;
		}
		toolTabs.replaceChildren(...Array.from(toolGroups.values()).map(group => {
			const shell = document.createElement('div');
			shell.className = 'solo-artifact-tool-tab-shell';
			const button = document.createElement('button');
			const selected = group.kind === activeToolKind;
			button.type = 'button';
			button.className = 'solo-artifact-tool-tab';
			button.dataset.soloArtifactToolKind = group.kind;
			button.setAttribute('role', 'tab');
			button.setAttribute('aria-selected', String(selected));
			button.tabIndex = selected ? 0 : -1;
			button.textContent = group.label;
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
		const activeDefinition = TOOL_DEFINITIONS[activeToolKind];
		const activeItems = activeGroup ? Array.from(activeGroup.items.values()) : [];
		toolItemTabs.replaceChildren(...activeItems.map(item => {
			const shell = document.createElement('div');
			shell.className = 'solo-artifact-inner-tab-shell';
			shell.setAttribute('role', 'presentation');
			const button = document.createElement('button');
			const selected = item.id === activeGroup.activeItemId;
			button.type = 'button';
			button.className = 'solo-artifact-inner-tab';
			button.dataset.soloArtifactToolItem = item.id;
			button.setAttribute('role', 'tab');
			button.setAttribute('aria-selected', String(selected));
			button.tabIndex = selected ? 0 : -1;
			button.textContent = item.label;
			button.title = item.title || item.path || item.uri || item.label;
			button.addEventListener('click', () => activateTool(activeGroup.kind, item.id));
			shell.append(button);
			if (activeGroup.supportsCloseItem) {
				const close = document.createElement('button');
				close.type = 'button';
				close.className = 'solo-artifact-inner-tab-close';
				close.setAttribute('aria-label', `关闭 ${item.label}`);
				close.title = `关闭 ${item.label}`;
				close.textContent = '×';
				close.addEventListener('click', event => {
					event.stopPropagation();
					closeToolItem(activeGroup.kind, item.id);
				});
				shell.append(close);
			}
			return shell;
		}));
		newToolItem?.classList.toggle('hidden', !activeGroup?.supportsNewItem);
		newToolItem?.setAttribute('title', `新建 ${activeGroup?.label || '项目'}`);
		newToolItem?.setAttribute('aria-label', `新建 ${activeGroup?.label || '项目'}`);
		document.body.classList.toggle('solo-artifact-has-tool', !!activeGroup);
		document.body.classList.toggle('solo-artifact-has-active-tool-bar', !!activeDefinition?.itemTabs || activeToolKind === 'files');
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

	function applyToolState(data) {
		if (!data || typeof data !== 'object') {
			return;
		}
		const groups = Array.isArray(data.groups) ? data.groups : data.kind ? [data] : [];
		if (data.replaceEditorGroups === true) {
			const incomingKinds = new Set(groups.map(group => group?.kind));
			for (const kind of ['files', 'browser']) {
				if (!incomingKinds.has(kind)) {
					toolGroups.delete(kind);
				}
			}
			if (!toolGroups.has(activeToolKind)) {
				const remainingKinds = Array.from(toolGroups.keys());
				activeToolKind = remainingKinds[remainingKinds.length - 1] || '';
			}
		}
		for (const incoming of groups) {
			const group = ensureGroup(incoming?.kind);
			if (!group) {
				continue;
			}
			if (typeof incoming.supportsCloseItem === 'boolean') {
				group.supportsCloseItem = incoming.supportsCloseItem;
			}
			if (typeof incoming.supportsNewItem === 'boolean') {
				group.supportsNewItem = incoming.supportsNewItem;
			}
			if (incoming.replace !== false) {
				group.items.clear();
			}
			const items = Array.isArray(incoming.items) ? incoming.items : [];
			items.forEach((item, index) => upsertItem(group.kind, item, false, index));
			const activeItemId = incoming.activeItemId ?? incoming.activeItem ?? incoming.item;
			if (activeItemId != null) {
				const normalizedId = itemId(activeItemId);
				if (group.items.has(normalizedId)) {
					group.activeItemId = normalizedId;
				}
			}
			if (!group.items.has(group.activeItemId)) {
				group.activeItemId = group.items.keys().next().value || '';
			}
		}
		if (TOOL_DEFINITIONS[data.activeKind]) {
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
					const filesGroup = ensureGroup('files');
					upsertItem('files', { id: item.path, label: String(item.path).split(/[\\/]/).pop() || item.path, path: item.path }, true);
					activeToolKind = 'files';
					renderToolState();
					sendTool('files', 'activate', filesGroup?.activeItemId || item.path);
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
		const files = message?.data?.files || [];
		const filesGroup = toolGroups.get('files');
		const changesGroup = toolGroups.get('changes');
		filesGroup?.items.clear();
		changesGroup?.items.clear();
		for (const file of files) {
			if (!file?.path) {
				continue;
			}
			const added = Number(file.additions || file.added || 0);
			const removed = Number(file.deletions || file.removed || 0);
			const summary = added || removed ? `  +${added} −${removed}` : '';
			rememberArtifactOutput(`file:${file.path}`, `${file.path}${summary}`, file.path);
			const label = String(file.path).split(/[\\/]/).pop() || file.path;
			upsertItem('files', { id: file.path, label, path: file.path });
			if (changesGroup) {
				upsertItem('changes', { id: file.path, label: `${label}${summary}`, path: file.path });
			}
		}
		renderToolState();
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

	function initialize() {
		layout.configure({
			isArtifactNativeToolVisible,
			// layoutState already frame-coalesces sash movement. Forward its result
			// in that same frame instead of adding another RAF before the native Part.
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
		bus.on('soloArtifactToolState', message => applyToolState(message?.data ?? message));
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
			nativeToolVisible: isArtifactNativeToolVisible(),
			rightSideBarVisible: nativeRightSideBarVisible,
		};
	}

	return { flushLayout, initialize, isArtifactNativeToolVisible, scheduleLayout, snapshot };
}
