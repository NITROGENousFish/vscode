/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { DisposableStore } from '../../../../../base/common/lifecycle.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { URI } from '../../../../../base/common/uri.js';
import { SyncDescriptor } from '../../../../../platform/instantiation/common/descriptors.js';
import { Registry } from '../../../../../platform/registry/common/platform.js';
import { IEditorFactoryRegistry, EditorExtensions } from '../../../../common/editor.js';
import { GroupDirection, IEditorGroupsService } from '../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { Parts } from '../../../../services/layout/browser/layoutService.js';
import { createEditorParts, registerTestEditor, TestFileEditorInput, workbenchInstantiationService, workbenchTeardown } from '../../../../test/browser/workbenchTestServices.js';
import { BrowserEditorInput } from '../../../browserView/common/browserEditorInput.js';
import { ChipOSSoloArtifactEditorGroupController, getChipOSSoloArtifactEditorKind } from '../../electron-browser/agentSessions/artifact/chipOSSoloArtifactEditorGroups.js';
import { ChipOSSoloArtifactPartRegistry } from '../../electron-browser/agentSessions/artifact/chipOSSoloArtifactPartRegistry.js';

suite('ChipOSSoloArtifactPartRegistry', () => {
	const disposables = ensureNoDisposablesAreLeakedInTestSuite();

	test('reveals a reused hidden Part in IDE after SOLO use', () => {
		const registry = disposables.add(new ChipOSSoloArtifactPartRegistry());
		disposables.add(registry.register({
			kind: 'terminal',
			part: Parts.PANEL_PART,
			revealInIdeAfterUse: true,
		}));

		registry.beginProjection();
		assert.strictEqual(registry.shouldRestorePartVisible(Parts.PANEL_PART, false), false);

		registry.markUsed('terminal');
		assert.strictEqual(registry.shouldRestorePartVisible(Parts.PANEL_PART, false), true);
		assert.strictEqual(registry.shouldRestorePartVisible(Parts.SIDEBAR_PART, false), false);
	});

	test('preserves original visibility and clears usage for the next projection', () => {
		const registry = disposables.add(new ChipOSSoloArtifactPartRegistry());
		disposables.add(registry.register({
			kind: 'terminal',
			part: Parts.PANEL_PART,
			revealInIdeAfterUse: true,
		}));

		registry.beginProjection();
		registry.markUsed('terminal');
		registry.beginProjection();

		assert.strictEqual(registry.shouldRestorePartVisible(Parts.PANEL_PART, false), false);
		assert.strictEqual(registry.shouldRestorePartVisible(Parts.PANEL_PART, true), true);
	});
});

suite('ChipOSSoloArtifactEditorGroupController', () => {
	const TEST_EDITOR_ID = 'chiposSoloArtifactTestEditor';
	const TEST_EDITOR_INPUT_ID = 'chiposSoloArtifactTestInput';
	const disposables = new DisposableStore();
	let instantiationService: ReturnType<typeof workbenchInstantiationService>;

	class TestBrowserEditorInput extends TestFileEditorInput {
		override get editorId(): string {
			return TEST_EDITOR_ID;
		}
	}

	setup(() => {
		disposables.add(registerTestEditor(TEST_EDITOR_ID, [new SyncDescriptor(TestFileEditorInput)], TEST_EDITOR_INPUT_ID));
		instantiationService = workbenchInstantiationService(undefined, disposables);
	});

	teardown(async () => {
		await workbenchTeardown(instantiationService);
		disposables.clear();
	});

	test('classifies Browser by editor metadata', () => {
		assert.strictEqual(getChipOSSoloArtifactEditorKind({ editorId: BrowserEditorInput.EDITOR_ID, typeId: 'workbench.input.custom' }), 'browser');
		assert.strictEqual(getChipOSSoloArtifactEditorKind({ editorId: undefined, typeId: BrowserEditorInput.ID }), 'browser');
	});

	test('projects text, notebook, custom and extension Webview inputs as Editor', () => {
		for (const editor of [
			{ editorId: 'workbench.editors.textEditor', typeId: 'workbench.editors.textResourceEditorInput' },
			{ editorId: 'workbench.editors.notebookEditor', typeId: 'workbench.editors.notebookEditorInput' },
			{ editorId: 'publisher.customEditor', typeId: 'workbench.editors.customEditorInput' },
			{ editorId: 'publisher.extensionWebview', typeId: 'workbench.editors.webviewInput' },
		]) {
			assert.strictEqual(getChipOSSoloArtifactEditorKind(editor), 'files');
		}
	});

	test('partitions and routes native tabs in Solo, then restores the complete IDE layout', async () => {
		instantiationService.invokeFunction(accessor => Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).start(accessor));
		const editorParts = await createEditorParts(instantiationService, disposables);
		instantiationService.stub(IEditorGroupsService, editorParts);
		const editorService = instantiationService.get(IEditorService);
		const controller = disposables.add(new ChipOSSoloArtifactEditorGroupController(editorParts, editorService));
		const rootGroup = editorParts.mainPart.activeGroup;
		rootGroup.lock(true);
		const file = disposables.add(new TestFileEditorInput(URI.file('/workspace/source.ts'), TEST_EDITOR_INPUT_ID));
		const browser = disposables.add(new TestBrowserEditorInput(URI.parse('vscode-browser://browser/test'), BrowserEditorInput.ID));
		const sideFile = disposables.add(new TestFileEditorInput(URI.file('/workspace/side.ts'), TEST_EDITOR_INPUT_ID));
		await rootGroup.openEditor(file, { pinned: false });
		await rootGroup.openEditor(browser, { pinned: true });
		const sideGroup = editorParts.mainPart.addGroup(rootGroup, GroupDirection.RIGHT);
		await sideGroup.openEditor(sideFile, { pinned: true });
		const originalLayout = editorParts.mainPart.getLayout();

		const kinds = await controller.enter();
		const browserGroup = controller.getGroup('browser');
		const filesGroup = controller.getGroup('files');

		assert.deepStrictEqual({
			browserEditors: browserGroup?.editors.map(editor => controller.getKind(editor)),
			filesEditors: filesGroup?.editors.map(editor => controller.getKind(editor)),
			groupCount: editorParts.mainPart.count,
			kinds: [...kinds].sort(),
		}, {
			browserEditors: ['browser'],
			filesEditors: ['files', 'files'],
			groupCount: 2,
			kinds: ['browser', 'files'],
		});

		await controller.activate('browser');
		assert.strictEqual(editorParts.mainPart.activeGroup.id, browserGroup?.id);
		const soloFile = disposables.add(new TestFileEditorInput(URI.file('/workspace/solo.ts'), TEST_EDITOR_INPUT_ID));
		await browserGroup?.openEditor(soloFile, { inactive: true, pinned: false });
		assert.strictEqual(await controller.routeEditor(browserGroup!.id, soloFile, false), 'files');
		assert.strictEqual(browserGroup?.contains(soloFile, { strictEquals: true }), false);
		assert.strictEqual(filesGroup?.contains(soloFile, { strictEquals: true }), true);
		assert.strictEqual(editorParts.mainPart.activeGroup.id, browserGroup?.id, 'a background Editor open must not steal Browser focus');
		assert.strictEqual(soloFile.gotDisposed, false, 'routing must open the target before closing the source');

		await controller.leave();
		assert.deepStrictEqual({
			activeEditor: rootGroup.activeEditor === browser ? 'browser' : 'other',
			activeGroupId: editorParts.mainPart.activeGroup.id,
			editors: rootGroup.editors.map(editor => editor === file ? 'file' : editor === browser ? 'browser' : 'unknown'),
			fileIndex: rootGroup.getIndexOfEditor(file),
			filePinned: rootGroup.isPinned(file),
			groupCount: editorParts.mainPart.count,
			layout: editorParts.mainPart.getLayout(),
			rootLocked: rootGroup.isLocked,
			sideEditors: sideGroup.editors.map(editor => editor === sideFile ? 'sideFile' : editor === soloFile ? 'soloFile' : 'unknown'),
			soloFilePinned: sideGroup.isPinned(soloFile),
		}, {
			activeEditor: 'browser',
			activeGroupId: rootGroup.id,
			editors: ['file', 'browser'],
			fileIndex: 0,
			filePinned: false,
			groupCount: 2,
			layout: originalLayout,
			rootLocked: true,
			sideEditors: ['sideFile', 'soloFile'],
			soloFilePinned: false,
		});
	});
});
