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
}

class FakeElement {
	constructor(id = '') {
		this.id = id;
		this.children = [];
		this.classList = new FakeClassList();
		this.dataset = {};
		this.listeners = new Map();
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
		return { bottom: 20, height: 20, left: 0, right: 100, top: 0, width: 100 };
	}

	replaceChildren(...children) {
		this.children = children;
	}

	setAttribute() { }
}

function createHarness() {
	const ids = [
		'soloArtifactAddTool',
		'soloArtifactChrome',
		'soloArtifactCollapse',
		'soloArtifactEditorCompanionActions',
		'soloArtifactMain',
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
	return { choices, elements, messages };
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
