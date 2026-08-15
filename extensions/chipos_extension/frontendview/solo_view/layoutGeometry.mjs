/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const HISTORY_DEFAULT_WIDTH = 320;
export const ARTIFACT_DEFAULT_WIDTH = 340;
export const REGION_MIN_WIDTH = 280;
export const REGION_MAX_WIDTH = 520;
export const CONVERSATION_MIN_WIDTH = 420;
export const SASH_WIDTH = 4;
export const CASCADE_COLLAPSE_DISTANCE = 48;
export const CASCADE_RESTORE_HYSTERESIS = 16;

function clamp(value, minimum, maximum) {
	return Math.max(minimum, Math.min(maximum, value));
}

function finiteWidth(value, fallback) {
	return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

export function resolveSoloLayout(options) {
	const viewportWidth = finiteWidth(options.viewportWidth, 0);
	const historyRequestedVisible = options.historyRequestedVisible !== false;
	const artifactRequestedVisible = options.artifactRequestedVisible !== false;
	let historyVisible = historyRequestedVisible;
	let artifactVisible = artifactRequestedVisible;

	const threeRegionMinimum = CONVERSATION_MIN_WIDTH + (REGION_MIN_WIDTH * 2) + (SASH_WIDTH * 2);
	const twoRegionMinimum = CONVERSATION_MIN_WIDTH + REGION_MIN_WIDTH + SASH_WIDTH;
	if (historyVisible && artifactVisible && viewportWidth < threeRegionMinimum) {
		historyVisible = false;
	}
	if (historyVisible && viewportWidth < twoRegionMinimum) {
		historyVisible = false;
	}
	if (artifactVisible && viewportWidth < twoRegionMinimum) {
		artifactVisible = false;
	}

	const sashWidth = (historyVisible ? SASH_WIDTH : 0) + (artifactVisible ? SASH_WIDTH : 0);
	const sideRegionSpace = Math.max(0, viewportWidth - CONVERSATION_MIN_WIDTH - sashWidth);
	let historyWidth = 0;
	let artifactWidth = 0;
	if (historyVisible && artifactVisible) {
		historyWidth = clamp(finiteWidth(options.historyWidth, HISTORY_DEFAULT_WIDTH), REGION_MIN_WIDTH, REGION_MAX_WIDTH);
		artifactWidth = Math.max(REGION_MIN_WIDTH, finiteWidth(options.artifactWidth, ARTIFACT_DEFAULT_WIDTH));
		artifactWidth = Math.min(artifactWidth, Math.max(REGION_MIN_WIDTH, sideRegionSpace - historyWidth));
		if (historyWidth + artifactWidth > sideRegionSpace) {
			historyWidth = Math.max(REGION_MIN_WIDTH, sideRegionSpace - artifactWidth);
		}
	} else if (historyVisible) {
		historyWidth = Math.min(
			clamp(finiteWidth(options.historyWidth, HISTORY_DEFAULT_WIDTH), REGION_MIN_WIDTH, REGION_MAX_WIDTH),
			sideRegionSpace,
		);
	} else if (artifactVisible) {
		artifactWidth = Math.min(
			Math.max(REGION_MIN_WIDTH, finiteWidth(options.artifactWidth, ARTIFACT_DEFAULT_WIDTH)),
			sideRegionSpace,
		);
	}

	const conversationWidth = Math.max(0, viewportWidth - historyWidth - artifactWidth - sashWidth);
	return {
		artifactAutoCollapsed: artifactRequestedVisible && !artifactVisible,
		artifactVisible,
		artifactWidth,
		conversationWidth,
		historyAutoCollapsed: historyRequestedVisible && !historyVisible,
		historyVisible,
		historyWidth,
		viewportWidth,
	};
}

export function resolveArtifactDrag(options) {
	const viewportWidth = finiteWidth(options.viewportWidth, 0);
	const historyWidth = finiteWidth(options.historyWidth, HISTORY_DEFAULT_WIDTH);
	const historyEligible = options.historyEligible === true;
	const maximumBoundary = Math.max(CONVERSATION_MIN_WIDTH, viewportWidth - SASH_WIDTH - REGION_MIN_WIDTH);
	const minimumBoundary = historyEligible
		? historyWidth + SASH_WIDTH + CONVERSATION_MIN_WIDTH
		: CONVERSATION_MIN_WIDTH;
	const collapseBoundary = minimumBoundary - CASCADE_COLLAPSE_DISTANCE;
	const restoreBoundary = collapseBoundary + CASCADE_RESTORE_HYSTERESIS;
	const pointerX = clamp(finiteWidth(options.pointerX, minimumBoundary), CONVERSATION_MIN_WIDTH, maximumBoundary);
	let phase = 'normal';
	let effectiveHistoryWidth = historyEligible ? historyWidth : 0;
	let conversationWidth;
	let cascadeProgress = 0;

	if (!historyEligible) {
		conversationWidth = pointerX;
	} else if (options.cascadeCollapsed === true && pointerX < minimumBoundary) {
		if (pointerX <= restoreBoundary) {
			phase = 'collapsed';
			effectiveHistoryWidth = 0;
			conversationWidth = pointerX;
			cascadeProgress = 1;
		} else {
			phase = 'restoring';
			const restoreProgress = (pointerX - restoreBoundary) / (minimumBoundary - restoreBoundary);
			effectiveHistoryWidth = historyWidth * restoreProgress;
			conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
			cascadeProgress = 1 - restoreProgress;
		}
	} else if (pointerX < minimumBoundary) {
		const collapseProgress = (minimumBoundary - pointerX) / CASCADE_COLLAPSE_DISTANCE;
		if (collapseProgress >= 1) {
			phase = 'collapsed';
			effectiveHistoryWidth = 0;
			conversationWidth = pointerX;
			cascadeProgress = 1;
		} else {
			phase = 'preview';
			effectiveHistoryWidth = historyWidth * (1 - collapseProgress);
			conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
			cascadeProgress = collapseProgress;
		}
	} else {
		conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
	}

	const historyVisible = historyEligible && phase !== 'collapsed';
	const historySashWidth = historyVisible ? SASH_WIDTH : 0;
	const artifactWidth = Math.max(0, viewportWidth - pointerX - SASH_WIDTH);
	return {
		artifactWidth,
		boundaryX: pointerX,
		cascadeCollapsed: phase === 'collapsed' || phase === 'restoring',
		cascadeProgress,
		conversationWidth,
		historySashWidth,
		historyVisible,
		historyWidth: effectiveHistoryWidth,
		phase,
	};
}
