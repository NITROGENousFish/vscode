/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ChipOSSoloArtifactPanelModel } from '../../electron-browser/agentSessions/artifact/chipOSSoloArtifactPanelModel.js';

suite('ChipOSSoloArtifactPanelModel', () => {
	test('accepts atomic revisions and consumes each semantic intent once', () => {
		const model = new ChipOSSoloArtifactPanelModel();
		const browser = model.accept({
			activeKind: 'browser',
			artifactVisible: true,
			intent: { action: 'new', id: 2, kind: 'browser' },
			nativeToolVisible: true,
			openKinds: ['browser'],
			revision: 2,
			sourceId: 'first-webview',
		});
		assert.deepStrictEqual(browser, {
			activeKind: 'browser',
			artifactVisible: true,
			bottomPanelVisible: false,
			intent: { action: 'new', id: 2, kind: 'browser' },
			mainBounds: undefined,
			nativeToolVisible: true,
			openKinds: ['browser'],
			revision: 2,
			rightSideBarVisible: false,
			sourceId: 'first-webview',
		});
		assert.strictEqual(model.accept({
			activeKind: 'browser',
			artifactVisible: true,
			intent: { action: 'new', id: 2, kind: 'browser' },
			nativeToolVisible: true,
			revision: 2,
			sourceId: 'first-webview',
		})?.intent, undefined);
		assert.strictEqual(model.accept({ activeKind: 'default', revision: 1, sourceId: 'first-webview' }), undefined);
		assert.strictEqual(model.accept({ activeKind: 'default', revision: 0, sourceId: 'reloaded-webview' })?.activeKind, 'default');
	});
});
