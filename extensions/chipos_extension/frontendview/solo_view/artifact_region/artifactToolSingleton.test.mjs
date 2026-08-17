import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const artifactRegionSource = await readFile(new URL('./index.js', import.meta.url), 'utf8');
const { createArtifactRegion } = await import(`data:text/javascript;base64,${Buffer.from(artifactRegionSource).toString('base64')}`);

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
		this.listeners = new Map();
		this.attributes = new Map();
		this.rect = { bottom: 20, height: 20, left: 0, right: 100, top: 0, width: 100 };
		this.style = {};
		this.textContent = '';
	}

	addEventListener(type, listener) {
		this.listeners.set(type, listener);
	}

	append(...children) {
		this.children.push(...children);
	}

	click() {
		this.listeners.get('click')?.({ stopPropagation() { } });
	}

	getBoundingClientRect() {
		return this.rect;
	}

	replaceChildren(...children) {
		this.children = children;
	}

	setAttribute(name, value) {
		this.attributes.set(name, String(value));
	}
}

function createHarness() {
	const ids = [
		'soloArtifactAddTool',
		'soloArtifactChrome',
		'soloArtifactCollapse',
		'soloArtifactEditorCompanionActions',
		'soloArtifactMain',
		'soloArtifactNewToolItem',
		'soloArtifactOutputCount',
		'soloArtifactOutputItems',
		'soloArtifactRegion',
		'soloArtifactRestore',
		'soloArtifactToggleBottomPanel',
		'soloArtifactToggleRightSideBar',
		'soloArtifactToolItemTabs',
		'soloArtifactToolTabs',
	];
	const elements = new Map(ids.map(id => [id, new FakeElement(id)]));
	const choices = ['files', 'terminal', 'browser', 'changes'].map(kind => {
		const choice = new FakeElement();
		choice.dataset.soloArtifactCreateTool = kind;
		return choice;
	});
	globalThis.document = {
		body: new FakeElement('body'),
		createElement: () => new FakeElement(),
		getElementById: id => elements.get(id),
		querySelectorAll: selector => selector === '[data-solo-artifact-create-tool]' ? choices : [],
	};
	globalThis.requestAnimationFrame = callback => {
		callback();
		return 0;
	};
	globalThis.cancelAnimationFrame = () => { };

	const handlers = new Map();
	const messages = [];
	const layout = {
		apply() { },
		configure() { },
		state: { artifactVisible: true, surfaceMode: 'solo' },
		toggle() { },
	};
	const region = createArtifactRegion({
		bus: { on: (type, handler) => handlers.set(type, handler) },
		host: { send: (type, payload) => messages.push({ payload, type }) },
		layout,
	});
	region.initialize();
	return { choices, elements, handlers, messages, region };
}

test('Artifact Tool types are singleton containers and remain absent from Add Tool', () => {
	for (const [index, kind] of ['files', 'terminal', 'browser'].entries()) {
		const { choices, elements, messages } = createHarness();
		choices[index].click();
		choices[index].click();
		elements.get('soloArtifactAddTool').click();

		const toolMessages = messages.filter(message => message.type === 'soloArtifactTool');
		const menuMessage = messages.findLast(message => message.type === 'soloArtifactToolMenu');
		assert.deepStrictEqual({
			actions: toolMessages.map(message => message.payload.action),
			kind,
			openKinds: menuMessage?.payload.openKinds,
			tabCount: elements.get('soloArtifactToolTabs').children.length,
		}, {
			actions: [kind === 'files' ? 'activate' : 'new', 'activate'],
			kind,
			openKinds: [kind],
			tabCount: 1,
		});
	}
});

test('switching native tools keeps one continuous viewport without a pre-hide layout', () => {
	const { choices, messages } = createHarness();
	messages.length = 0;

	choices[2].click();
	choices[1].click();

	assert.deepStrictEqual({
		layouts: messages.filter(message => message.type === 'soloArtifactLayout').map(message => message.payload.visible),
		tools: messages.filter(message => message.type === 'soloArtifactTool').map(message => `${message.payload.kind}:${message.payload.action}`),
	}, {
		layouts: [true],
		tools: ['browser:new', 'terminal:new'],
	});
});

test('native viewport starts below the complete Artifact chrome', () => {
	const { elements, messages, region } = createHarness();
	elements.get('soloArtifactRegion').rect = { bottom: 900, height: 900, left: 0, right: 100, top: 10, width: 100 };
	elements.get('soloArtifactChrome').rect = { bottom: 70, height: 60, left: 0, right: 100, top: 10, width: 100 };
	// The active item row is already in flex layout, but its parent can still
	// expose the previous ResizeObserver measurement for this frame.
	elements.get('soloArtifactMain').rect = { bottom: 900, height: 795, left: 0, right: 100, top: 105, width: 100 };
	messages.length = 0;

	region.flushLayout(true);

	assert.equal(messages.findLast(message => message.type === 'soloArtifactLayout')?.payload.barHeight, 95);
});

test('closing the active tool activates its neighbor before releasing the old container', () => {
	const { choices, elements, messages } = createHarness();
	choices[2].click();
	choices[1].click();
	messages.length = 0;

	const [browserShell] = elements.get('soloArtifactToolTabs').children;
	browserShell.children[0].click();
	messages.length = 0;
	browserShell.children[1].click();

	assert.deepStrictEqual(
		messages.filter(message => message.type === 'soloArtifactTool').map(message => `${message.payload.kind}:${message.payload.action}`),
		['terminal:activate', 'browser:close'],
	);
});

test('preview item tabs share registered new and close actions', () => {
	const { choices, elements, handlers, messages } = createHarness();
	choices[2].click();
	handlers.get('soloArtifactToolState')?.({
		activeKind: 'browser',
		groups: [{
			activeItemId: 'browser:second',
			items: [
				{ id: 'browser:first', label: 'First page' },
				{ id: 'browser:second', label: 'Second page' },
			],
			kind: 'browser',
			supportsCloseItem: true,
			supportsNewItem: true,
		}],
		replaceEditorGroups: true,
	});
	messages.length = 0;

	elements.get('soloArtifactNewToolItem').click();
	const firstItemShell = elements.get('soloArtifactToolItemTabs').children[0];
	firstItemShell.children[1].click();

	assert.deepStrictEqual({
		activeSelected: elements.get('soloArtifactToolItemTabs').children[1].children[0].attributes.get('aria-selected'),
		newHidden: elements.get('soloArtifactNewToolItem').classList.contains('hidden'),
		tools: messages.filter(message => message.type === 'soloArtifactTool').map(message => message.payload),
	}, {
		activeSelected: 'true',
		newHidden: false,
		tools: [
			{ action: 'new', kind: 'browser' },
			{ action: 'closeItem', item: 'browser:first', kind: 'browser' },
		],
	});
});

test('preview item controls follow adapter capabilities from tool state', () => {
	const { choices, elements, handlers, messages } = createHarness();
	choices[2].click();
	handlers.get('soloArtifactToolState')?.({
		activeKind: 'browser',
		groups: [{
			activeItemId: 'browser:only',
			items: [{ id: 'browser:only', label: 'Only page' }],
			kind: 'browser',
			supportsCloseItem: false,
			supportsNewItem: false,
		}],
		replaceEditorGroups: true,
	});
	messages.length = 0;

	elements.get('soloArtifactNewToolItem').click();

	assert.deepStrictEqual({
		closeControlCount: elements.get('soloArtifactToolItemTabs').children[0].children.length,
		newHidden: elements.get('soloArtifactNewToolItem').classList.contains('hidden'),
		toolMessages: messages.filter(message => message.type === 'soloArtifactTool'),
	}, {
		closeControlCount: 1,
		newHidden: true,
		toolMessages: [],
	});
});
