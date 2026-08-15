/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { resolveArtifactDrag, resolveSoloLayout } from './layoutGeometry.mjs';

describe('Solo layout geometry', () => {
	test('fills the conversation with the remaining visible width', () => {
		assert.deepStrictEqual(resolveSoloLayout({
			artifactRequestedVisible: true,
			artifactWidth: 340,
			historyRequestedVisible: true,
			historyWidth: 320,
			viewportWidth: 1440,
		}), {
			artifactAutoCollapsed: false,
			artifactVisible: true,
			artifactWidth: 340,
			conversationWidth: 772,
			historyAutoCollapsed: false,
			historyVisible: true,
			historyWidth: 320,
			viewportWidth: 1440,
		});
	});

	test('auto-collapses only the regions that no longer fit', () => {
		assert.deepStrictEqual([
			resolveSoloLayout({ artifactRequestedVisible: true, artifactWidth: 340, historyRequestedVisible: true, historyWidth: 320, viewportWidth: 900 }),
			resolveSoloLayout({ artifactRequestedVisible: true, artifactWidth: 340, historyRequestedVisible: true, historyWidth: 320, viewportWidth: 680 }),
			resolveSoloLayout({ artifactRequestedVisible: false, artifactWidth: 340, historyRequestedVisible: true, historyWidth: 320, viewportWidth: 900 }),
		], [
			{ artifactAutoCollapsed: false, artifactVisible: true, artifactWidth: 340, conversationWidth: 556, historyAutoCollapsed: true, historyVisible: false, historyWidth: 0, viewportWidth: 900 },
			{ artifactAutoCollapsed: true, artifactVisible: false, artifactWidth: 0, conversationWidth: 680, historyAutoCollapsed: true, historyVisible: false, historyWidth: 0, viewportWidth: 680 },
			{ artifactAutoCollapsed: false, artifactVisible: false, artifactWidth: 0, conversationWidth: 576, historyAutoCollapsed: false, historyVisible: true, historyWidth: 320, viewportWidth: 900 },
		]);
	});

	test('allows artifact to grow beyond the former fixed maximum', () => {
		assert.deepStrictEqual(resolveSoloLayout({
			artifactRequestedVisible: true,
			artifactWidth: 900,
			historyRequestedVisible: false,
			historyWidth: 320,
			viewportWidth: 1600,
		}), {
			artifactAutoCollapsed: false,
			artifactVisible: true,
			artifactWidth: 900,
			conversationWidth: 696,
			historyAutoCollapsed: false,
			historyVisible: false,
			historyWidth: 0,
			viewportWidth: 1600,
		});
	});

	test('keeps the artifact sash pointer-anchored through the cascade', () => {
		const common = { historyEligible: true, historyWidth: 320, viewportWidth: 1440 };
		assert.deepStrictEqual([
			resolveArtifactDrag({ ...common, cascadeCollapsed: false, pointerX: 800 }),
			resolveArtifactDrag({ ...common, cascadeCollapsed: false, pointerX: 720 }),
			resolveArtifactDrag({ ...common, cascadeCollapsed: false, pointerX: 696 }),
			resolveArtifactDrag({ ...common, cascadeCollapsed: true, pointerX: 712 }),
			resolveArtifactDrag({ ...common, cascadeCollapsed: true, pointerX: 728 }),
			resolveArtifactDrag({ ...common, cascadeCollapsed: true, pointerX: 744 }),
		].map(result => ({
			artifactWidth: result.artifactWidth,
			boundaryX: result.boundaryX,
			cascadeCollapsed: result.cascadeCollapsed,
			cascadeProgress: result.cascadeProgress,
			conversationWidth: result.conversationWidth,
			historyVisible: result.historyVisible,
			historyWidth: result.historyWidth,
			phase: result.phase,
		})), [
			{ artifactWidth: 636, boundaryX: 800, cascadeCollapsed: false, cascadeProgress: 0, conversationWidth: 476, historyVisible: true, historyWidth: 320, phase: 'normal' },
			{ artifactWidth: 716, boundaryX: 720, cascadeCollapsed: false, cascadeProgress: 0.5, conversationWidth: 556, historyVisible: true, historyWidth: 160, phase: 'preview' },
			{ artifactWidth: 740, boundaryX: 696, cascadeCollapsed: true, cascadeProgress: 1, conversationWidth: 696, historyVisible: false, historyWidth: 0, phase: 'collapsed' },
			{ artifactWidth: 724, boundaryX: 712, cascadeCollapsed: true, cascadeProgress: 1, conversationWidth: 712, historyVisible: false, historyWidth: 0, phase: 'collapsed' },
			{ artifactWidth: 708, boundaryX: 728, cascadeCollapsed: true, cascadeProgress: 0.5, conversationWidth: 564, historyVisible: true, historyWidth: 160, phase: 'restoring' },
			{ artifactWidth: 692, boundaryX: 744, cascadeCollapsed: false, cascadeProgress: 0, conversationWidth: 420, historyVisible: true, historyWidth: 320, phase: 'normal' },
		]);
	});

	test('does not restore history in a later artifact drag', () => {
		assert.deepStrictEqual(resolveArtifactDrag({
			cascadeCollapsed: false,
			historyEligible: false,
			historyWidth: 320,
			pointerX: 800,
			viewportWidth: 1440,
		}), {
			artifactWidth: 636,
			boundaryX: 800,
			cascadeCollapsed: false,
			cascadeProgress: 0,
			conversationWidth: 800,
			historySashWidth: 0,
			historyVisible: false,
			historyWidth: 0,
			phase: 'normal',
		});
	});
});
