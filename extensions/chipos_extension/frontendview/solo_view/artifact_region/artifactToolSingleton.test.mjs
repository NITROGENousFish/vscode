import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createArtifactPanelModel } from './artifactPanelModel.js';
import { createArtifactRegion } from './index.js';

const artifactRegionSource = await readFile(new URL('./index.js', import.meta.url), 'utf8');
const artifactHtml = await readFile(new URL('./artifact_region.html', import.meta.url), 'utf8');

class FakeClassList {
	#values = new Set();

	add(...names) {
		for (const name of names) {
			this.#values.add(name);
		}
	}

	remove(...names) {
		for (const name of names) {
			this.#values.delete(name);
		}
	}

	toggle(name, force) {
		if (force === true) {
			this.#values.add(name);
		} else if (force === false) {
			this.#values.delete(name);
		} else if (this.#values.has(name)) {
			this.#values.delete(name);
		} else {
			this.#values.add(name);
		}
	}

	contains(name) {
		return this.#values.has(name);
	}
}

class FakeElement {
	constructor(id = '') {
		this.id = id;
		this.children = [];
		this.classList = new FakeClassList();
		this.dataset = {};
		this.hidden = false;
		this.listeners = new Map();
		this.attributes = new Map();
		this.rect = { bottom: 20, height: 20, left: 0, right: 100, top: 0, width: 100 };
		this.style = {};
		this.textContent = '';
		this.parentElement = undefined;
	}

	addEventListener(type, listener) {
		this.listeners.set(type, listener);
	}

	append(...children) {
		for (const child of children) {
			this.insertBefore(child, null);
		}
	}

	click() {
		this.listeners.get('click')?.({ target: this, stopPropagation() { } });
	}

	contains(target) {
		return target === this || this.children.some(child => child?.contains?.(target));
	}

	getBoundingClientRect() {
		return this.rect;
	}

	replaceChildren(...children) {
		for (const child of this.children) {
			child.parentElement = undefined;
		}
		this.children = [];
		this.append(...children);
	}

	insertBefore(child, reference) {
		child.remove();
		const index = reference ? this.children.indexOf(reference) : -1;
		if (index < 0) {
			this.children.push(child);
		} else {
			this.children.splice(index, 0, child);
		}
		child.parentElement = this;
	}

	remove() {
		if (!this.parentElement) {
			return;
		}
		const index = this.parentElement.children.indexOf(this);
		if (index >= 0) {
			this.parentElement.children.splice(index, 1);
		}
		this.parentElement = undefined;
	}

	setAttribute(name, value) {
		this.attributes.set(name, String(value));
	}
}

function createHarness() {
	const ids = [
		'soloArtifactAddTool',
		'soloArtifactCollapse',
		'soloArtifactEditorCompanionActions',
		'soloArtifactMain',
		'soloArtifactOutputCount',
		'soloArtifactOutputItems',
		'soloArtifactRegion',
		'soloArtifactRestore',
		'soloArtifactToggleBottomPanel',
		'soloArtifactToggleRightSideBar',
		'soloArtifactToolTabs',
	];
	const elements = new Map(ids.map(id => [id, new FakeElement(id)]));
	const choices = ['files', 'terminal', 'browser', 'changes'].map(kind => {
		const choice = new FakeElement();
		choice.dataset.soloArtifactCreateTool = kind;
		return choice;
	});
	const panels = ['default', 'files', 'terminal', 'browser', 'changes'].map(kind => {
		const panel = new FakeElement();
		panel.dataset.soloArtifactPanel = kind;
		return panel;
	});
	globalThis.document = {
		body: new FakeElement('body'),
		createElement: () => new FakeElement(),
		getElementById: id => elements.get(id),
		querySelectorAll: selector => {
			if (selector === '[data-solo-artifact-create-tool]') {
				return choices;
			}
			if (selector === '[data-solo-artifact-panel]') {
				return panels;
			}
			return [];
		},
	};
	globalThis.requestAnimationFrame = callback => {
		callback();
		return 0;
	};
	globalThis.cancelAnimationFrame = () => { };

	const handlers = new Map();
	const messages = [];
	let layoutCallbacks;
	const layout = {
		apply() { layoutCallbacks?.onApplied?.(false); },
		configure(callbacks) { layoutCallbacks = callbacks; },
		state: { artifactVisible: true, surfaceMode: 'solo' },
		toggle() { },
	};
	const region = createArtifactRegion({
		bus: { on: (type, handler) => handlers.set(type, handler) },
		host: { send: (type, payload) => messages.push({ payload, type }) },
		layout,
	});
	region.initialize();
	return { choices, elements, handlers, messages, panels, region };
}

test('Artifact panel model emits one atomic state transition for open, switch, and close', () => {
	const model = createArtifactPanelModel();
	model.open('browser');
	assert.deepStrictEqual(model.snapshot(), {
		activeKind: 'browser',
		bottomPanelVisible: false,
		editorState: { hasBrowserEditors: false, hasEditorEditors: false },
		nativeToolVisible: true,
		openKinds: ['browser'],
		pendingIntent: { action: 'new', id: 1, kind: 'browser' },
		revision: 1,
		rightSideBarVisible: false,
		sourceId: model.snapshot().sourceId,
	});
	model.open('changes');
	model.close('changes');
	assert.deepStrictEqual(model.snapshot().activeKind, 'browser');
	model.close('browser');
	assert.deepStrictEqual({
		activeKind: model.snapshot().activeKind,
		nativeToolVisible: model.snapshot().nativeToolVisible,
		openKinds: model.snapshot().openKinds,
	}, {
		activeKind: 'default',
		nativeToolVisible: false,
		openKinds: [],
	});
});

test('Browser owns page creation inside the native editor title row', () => {
	const { choices, elements, messages } = createHarness();
	messages.length = 0;
	choices[2].click();
	choices[2].click();

	const states = messages.filter(message => message.type === 'soloArtifactState');
	assert.deepStrictEqual(states.map(message => message.payload.intent?.action), ['new', 'activate']);
	assert.equal(elements.get('soloArtifactToolTabs').children.length, 1);
	assert.doesNotMatch(artifactHtml, /soloArtifactNewToolItem/);
	assert.doesNotMatch(artifactRegionSource, /createToolItem|supportsNewItem/);
});

test('switching Artifact panels preserves the mounted title tabs', () => {
	const { choices, elements, handlers } = createHarness();
	choices[0].click();
	choices[2].click();
	const tabs = elements.get('soloArtifactToolTabs');
	const [editorTab, browserTab] = tabs.children;

	editorTab.children[0].click();
	handlers.get('soloArtifactEditorState')?.({ data: {
		activeKind: 'files',
		hasBrowserEditors: true,
		hasEditorEditors: true,
	} });

	assert.deepStrictEqual(tabs.children, [editorTab, browserTab]);
	assert.equal(editorTab.classList.contains('active'), true);
	assert.equal(browserTab.classList.contains('active'), false);
});

test('Changes and Default are persistent equal panels under Artifact Main', () => {
	const { choices, elements, panels } = createHarness();
	const [defaultPanel, filesPanel, terminalPanel, browserPanel, changesPanel] = panels;
	choices[3].click();
	assert.equal(changesPanel.hidden, false);
	assert.equal(defaultPanel.hidden, true);
	assert.equal(filesPanel.hidden, true);
	assert.equal(terminalPanel.hidden, true);
	assert.equal(browserPanel.hidden, true);

	const [changesShell] = elements.get('soloArtifactToolTabs').children;
	changesShell.children[1].click();
	assert.equal(defaultPanel.hidden, false);
	assert.equal(changesPanel.hidden, true);
	assert.match(artifactHtml, /data-solo-artifact-panel="(?:default|files|terminal|browser|changes)"/);
});

test('native viewport receives the exact Artifact Main bounds in the same state message', () => {
	const { choices, elements, messages, region } = createHarness();
	choices[2].click();
	elements.get('soloArtifactMain').rect = { bottom: 795, height: 640, left: 721, right: 1440, top: 155, width: 719 };
	messages.length = 0;
	region.flushLayout(true);

	const state = messages.findLast(message => message.type === 'soloArtifactState')?.payload;
	assert.deepStrictEqual(state.mainBounds, {
		height: 640,
		left: 721,
		top: 155,
		width: 719,
	});
	assert.equal(state.activeKind, 'browser');
	assert.equal(state.nativeToolVisible, true);
});

test('stale native editor state cannot reopen a closed Artifact panel', () => {
	const model = createArtifactPanelModel();
	model.applyEditorState({ activeKind: 'browser', hasBrowserEditors: true });
	assert.deepStrictEqual(model.snapshot().openKinds, []);
	assert.equal(model.snapshot().activeKind, 'default');
});
