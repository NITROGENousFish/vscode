/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { isResourceEditorInput } from '../../../../common/editor.js';
import { Parts } from '../../../../services/layout/browser/layoutService.js';
import { ChipOSSoloBrowserEditorGroupAdapter } from '../../electron-browser/agentSessions/chipOSSoloArtifactEditorGroups.js';
import { ChipOSSoloArtifactPartRegistry } from '../../electron-browser/agentSessions/chipOSSoloArtifactPartRegistry.js';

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

suite('ChipOSSoloBrowserEditorGroupAdapter', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('creates the same empty new-tab state as the integrated Browser', () => {
		const input = new ChipOSSoloBrowserEditorGroupAdapter().createEditor();

		assert.ok(isResourceEditorInput(input));
		if (!isResourceEditorInput(input)) {
			return;
		}
		assert.ok(input.resource);
		assert.strictEqual(input.options?.viewState, undefined);
	});
});
