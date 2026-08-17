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
		this.listeners.get('click')?.({ target: this, stopPropagation() { } });
	}

	contains(target) {
		return target === this || this.children.some(child => child?.contains?.(target));
	}

	focus() {
		globalThis.document.activeElement = this;
	}

	getBoundingClientRect() {
		return this.rect;
	}

	getAttribute(name) {
		return this.attributes.get(name);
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
			position: menuMessage && { x: menuMessage.payload.x, y: menuMessage.payload.y },
			tabCount: elements.get('soloArtifactToolTabs').children.length,
		}, {
			actions: [kind === 'files' ? 'activate' : 'new', 'activate'],
			kind,
			openKinds: [kind],
			position: { x: 100, y: 24 },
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

test('native viewport receives the exact Artifact Main bounds', () => {
	const { elements, messages, region } = createHarness();
	elements.get('soloArtifactMain').rect = { bottom: 795, height: 640, left: 721, right: 1440, top: 155, width: 719 };
	messages.length = 0;

	region.flushLayout(true);

	assert.deepStrictEqual(messages.findLast(message => message.type === 'soloArtifactLayout')?.payload.mainBounds, {
		height: 640,
		left: 721,
		top: 155,
		width: 719,
	});
});

test('closing the active tool activates its neighbor before hiding the old entry', () => {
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

test('editor state selects the outer tool without drawing item tabs', () => {
	const { choices, elements, handlers, messages } = createHarness();
	choices[2].click();
	handlers.get('soloArtifactEditorState')?.({
		activeKind: 'browser',
		hasBrowserEditors: true,
		hasEditorEditors: true,
	});
	messages.length = 0;

	elements.get('soloArtifactNewToolItem').click();

	assert.deepStrictEqual({
		newHidden: elements.get('soloArtifactNewToolItem').classList.contains('hidden'),
		tabCount: elements.get('soloArtifactToolTabs').children.length,
		tools: messages.filter(message => message.type === 'soloArtifactTool').map(message => message.payload),
	}, {
		newHidden: false,
		tabCount: 1,
		tools: [{ action: 'new', kind: 'browser' }],
	});
	assert.doesNotMatch(artifactRegionSource, /soloArtifactToolItemTabs|closeItem|activeItemId|replaceEditorGroups/);
});

test('closing a tool never closes or identifies a native editor input', () => {
	const { choices, elements, handlers, messages } = createHarness();
	choices[2].click();
	messages.length = 0;

	const [browserShell] = elements.get('soloArtifactToolTabs').children;
	browserShell.children[1].click();
	handlers.get('soloArtifactEditorState')?.({
		hasBrowserEditors: true,
		hasEditorEditors: false,
	});
	choices[2].click();

	assert.deepStrictEqual(
		messages.filter(message => message.type === 'soloArtifactTool').map(message => message.payload),
		[
			{ action: 'close', kind: 'browser' },
			{ action: 'activate', kind: 'browser' },
		],
	);
});
