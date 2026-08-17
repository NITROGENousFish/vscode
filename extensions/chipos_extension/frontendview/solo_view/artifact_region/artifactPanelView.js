import { ARTIFACT_TOOL_DEFINITIONS } from './toolDefinitions.js';

export function createArtifactPanelView({ model, onActivate, onClose }) {
	const toolTabsByKind = new Map();

	function createToolIcon(kind) {
		const icon = document.createElement('span');
		icon.className = 'solo-artifact-tool-icon';
		icon.setAttribute('aria-hidden', 'true');
		icon.innerHTML = `<svg viewBox="0 0 16 16" fill="currentColor"><path d="${ARTIFACT_TOOL_DEFINITIONS[kind]?.iconPath || ''}"/></svg>`;
		return icon;
	}

	function createToolTab(kind) {
		const definition = ARTIFACT_TOOL_DEFINITIONS[kind];
		const shell = document.createElement('div');
		shell.className = 'solo-artifact-tool-tab-shell';
		shell.dataset.soloArtifactToolKind = kind;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'solo-artifact-tool-tab';
		button.dataset.soloArtifactToolKind = kind;
		button.setAttribute('role', 'tab');
		const label = document.createElement('span');
		label.className = 'solo-artifact-tool-tab-label';
		label.textContent = definition.label;
		button.append(createToolIcon(kind), label);
		button.addEventListener('click', () => onActivate(kind));
		const close = document.createElement('button');
		close.type = 'button';
		close.className = 'solo-artifact-tool-close';
		close.setAttribute('aria-label', `关闭 ${definition.label}`);
		close.title = `关闭 ${definition.label}`;
		close.textContent = '×';
		close.addEventListener('click', () => onClose(kind));
		shell.append(button, close);
		return shell;
	}

	function renderToolTabs(toolTabs, state) {
		const openKinds = new Set(state.openKinds);
		for (const [kind, shell] of toolTabsByKind) {
			if (!openKinds.has(kind)) {
				shell.remove();
				toolTabsByKind.delete(kind);
			}
		}

		state.openKinds.forEach((kind, index) => {
			let shell = toolTabsByKind.get(kind);
			if (!shell) {
				shell = createToolTab(kind);
				toolTabsByKind.set(kind, shell);
			}
			const elementAtIndex = toolTabs.children[index];
			if (elementAtIndex !== shell) {
				toolTabs.insertBefore(shell, elementAtIndex ?? null);
			}
			const selected = kind === state.activeKind;
			shell.classList.toggle('active', selected);
			const button = shell.children[0];
			button.setAttribute('aria-selected', String(selected));
			button.tabIndex = selected ? 0 : -1;
		});
	}

	function render() {
		const state = model.snapshot();
		const toolTabs = document.getElementById('soloArtifactToolTabs');
		if (!toolTabs) {
			return;
		}
		renderToolTabs(toolTabs, state);

		for (const panel of document.querySelectorAll('[data-solo-artifact-panel]')) {
			const visible = panel.dataset.soloArtifactPanel === state.activeKind;
			panel.hidden = !visible;
			panel.setAttribute('aria-hidden', String(!visible));
			panel.classList.toggle('active', visible);
		}
		document.body.dataset.soloArtifactActivePanel = state.activeKind;
		const editorCompanionActions = document.getElementById('soloArtifactEditorCompanionActions');
		editorCompanionActions?.classList.toggle('hidden', state.activeKind !== 'files');
		const bottomPanelButton = document.getElementById('soloArtifactToggleBottomPanel');
		bottomPanelButton?.setAttribute('aria-pressed', String(state.bottomPanelVisible));
		bottomPanelButton?.setAttribute('title', state.bottomPanelVisible ? '收起底部面板' : '展开底部面板');
		bottomPanelButton?.setAttribute('aria-label', state.bottomPanelVisible ? '收起底部面板' : '展开底部面板');
		const rightSideBarButton = document.getElementById('soloArtifactToggleRightSideBar');
		rightSideBarButton?.setAttribute('aria-pressed', String(state.rightSideBarVisible));
		rightSideBarButton?.setAttribute('title', state.rightSideBarVisible ? '收起右侧边栏' : '展开右侧边栏');
		rightSideBarButton?.setAttribute('aria-label', state.rightSideBarVisible ? '收起右侧边栏' : '展开右侧边栏');
	}

	function renderOutputs(items) {
		const hostElement = document.getElementById('soloArtifactOutputItems');
		const countElement = document.getElementById('soloArtifactOutputCount');
		if (!hostElement || !countElement) {
			return;
		}
		countElement.textContent = String(items.length);
		if (!items.length) {
			hostElement.innerHTML = '<p class="solo-artifact-output-empty">暂时还没有内容！</p>';
			return;
		}
		hostElement.replaceChildren(...items.map(item => {
			const button = document.createElement('button');
			button.className = 'solo-artifact-output-item';
			button.type = 'button';
			button.textContent = item.label;
			button.title = item.path || item.label;
			if (item.onOpen) {
				button.addEventListener('click', item.onOpen);
			}
			return button;
		}));
	}

	return { render, renderOutputs };
}
