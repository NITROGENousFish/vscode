/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
	ARTIFACT_DEFAULT_WIDTH,
	CONVERSATION_MIN_WIDTH,
	HISTORY_DEFAULT_WIDTH,
	REGION_MAX_WIDTH,
	REGION_MIN_WIDTH,
	SASH_WIDTH,
	resolveArtifactDrag,
	resolveSoloLayout,
} from './layoutGeometry.mjs';

const REGION_ANIMATION_DURATION = 150;
const SETTLE_ANIMATION_DURATION = 120;

export function createSoloLayoutState() {
	const preferences = {
		artifactVisible: true,
		artifactWidth: ARTIFACT_DEFAULT_WIDTH,
		historyVisible: true,
		historyWidth: HISTORY_DEFAULT_WIDTH,
	};
	const state = {
		artifactAutoCollapsed: false,
		artifactRequestedVisible: true,
		artifactVisible: true,
		artifactWidth: ARTIFACT_DEFAULT_WIDTH,
		conversationWidth: CONVERSATION_MIN_WIDTH,
		historyAutoCollapsed: false,
		historyRequestedVisible: true,
		historyVisible: true,
		historyWidth: HISTORY_DEFAULT_WIDTH,
		surfaceMode: document.body.classList.contains('chipos-solo') ? 'solo' : 'ide',
		transitioning: false,
		viewportWidth: Math.max(0, window.innerWidth),
	};
	const animationGeneration = { history: 0, artifact: 0 };
	let appliedLayout;
	let dragLayout;
	let isArtifactNativeToolVisible = () => false;
	let lastAppliedHistoryVisible;
	let onApplied = () => { };
	let onHistoryShown = () => { };
	let settleTimer = 0;
	let cancelActiveDrag = () => { };

	function configure(callbacks) {
		isArtifactNativeToolVisible = callbacks.isArtifactNativeToolVisible ?? isArtifactNativeToolVisible;
		onApplied = callbacks.onApplied ?? onApplied;
		onHistoryShown = callbacks.onHistoryShown ?? onHistoryShown;
	}

	function stableLayout() {
		return resolveSoloLayout({
			artifactRequestedVisible: preferences.artifactVisible,
			artifactWidth: preferences.artifactWidth,
			historyRequestedVisible: preferences.historyVisible,
			historyWidth: preferences.historyWidth,
			viewportWidth: state.viewportWidth,
		});
	}

	function setStateFromLayout(layout) {
		state.artifactAutoCollapsed = layout.artifactAutoCollapsed;
		state.artifactRequestedVisible = preferences.artifactVisible;
		state.artifactVisible = layout.artifactVisible;
		state.artifactWidth = layout.artifactWidth;
		state.conversationWidth = layout.conversationWidth;
		state.historyAutoCollapsed = layout.historyAutoCollapsed;
		state.historyRequestedVisible = preferences.historyVisible;
		state.historyVisible = layout.historyVisible;
		state.historyWidth = layout.historyWidth;
	}

	function apply(force = false) {
		const body = document.body;
		const layout = dragLayout ?? stableLayout();
		const previousHistoryVisible = lastAppliedHistoryVisible;
		appliedLayout = layout;
		setStateFromLayout(layout);
		body.style.setProperty('--solo-viewport-width', `${layout.viewportWidth}px`);
		body.style.setProperty('--solo-history-width', `${layout.historyWidth}px`);
		body.style.setProperty('--solo-history-sash-width', layout.historyVisible ? `${SASH_WIDTH}px` : '0px');
		body.style.setProperty('--solo-conversation-width', `${layout.conversationWidth}px`);
		body.style.setProperty('--solo-artifact-width', `${layout.artifactWidth}px`);
		body.style.setProperty('--solo-artifact-sash-width', layout.artifactVisible ? `${SASH_WIDTH}px` : '0px');
		const cascadeProgress = layout.cascadeProgress ?? 0;
		body.style.setProperty('--solo-history-cascade-progress', String(cascadeProgress));
		body.style.setProperty('--solo-history-cascade-opacity', String(1 - cascadeProgress));
		body.style.setProperty('--solo-history-cascade-offset', `${-16 * cascadeProgress}px`);
		body.classList.toggle('solo-artifact-native-tool-active', isArtifactNativeToolVisible());
		body.classList.toggle('solo-history-collapsed', !layout.historyVisible);
		body.classList.toggle('solo-history-auto-collapsed', layout.historyAutoCollapsed === true);
		body.classList.toggle('solo-artifact-collapsed', !layout.artifactVisible);
		body.classList.toggle('solo-artifact-auto-collapsed', layout.artifactAutoCollapsed === true);

		const solo = state.surfaceMode === 'solo';
		for (const id of ['soloHistoryCollapse', 'soloHistoryRestore']) {
			document.getElementById(id)?.setAttribute('aria-expanded', String(solo && layout.historyVisible));
		}
		for (const id of ['soloArtifactCollapse', 'soloArtifactRestore']) {
			document.getElementById(id)?.setAttribute('aria-expanded', String(solo && layout.artifactVisible));
		}
		const historySash = document.getElementById('soloHistorySash');
		historySash?.setAttribute('aria-valuemin', String(REGION_MIN_WIDTH));
		historySash?.setAttribute('aria-valuemax', String(REGION_MAX_WIDTH));
		historySash?.setAttribute('aria-valuenow', String(Math.round(layout.historyWidth)));
		const artifactSash = document.getElementById('soloArtifactSash');
		artifactSash?.setAttribute('aria-valuemin', String(REGION_MIN_WIDTH));
		artifactSash?.setAttribute('aria-valuemax', String(Math.max(REGION_MIN_WIDTH, Math.round(state.viewportWidth - CONVERSATION_MIN_WIDTH - SASH_WIDTH))));
		artifactSash?.setAttribute('aria-valuenow', String(Math.round(layout.artifactWidth)));
		lastAppliedHistoryVisible = layout.historyVisible;
		if (previousHistoryVisible === false && layout.historyVisible) {
			onHistoryShown();
		}
		onApplied(force);
	}

	function isMotionReduced() {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function regionFor(regionRole) {
		return document.getElementById(regionRole === 'history' ? 'soloHistoryRegion' : 'soloArtifactRegion');
	}

	function travel(region, regionRole) {
		const rect = region.getBoundingClientRect();
		return regionRole === 'history' ? -Math.max(rect.width, rect.right) : Math.max(rect.width, window.innerWidth - rect.left);
	}

	async function animateRegion(regionRole, entering) {
		const region = regionFor(regionRole);
		if (!region || state.surfaceMode !== 'solo' || isMotionReduced()) {
			return;
		}
		const offset = travel(region, regionRole);
		const frames = entering
			? [{ opacity: 0, transform: `translateX(${offset}px)` }, { opacity: 1, transform: 'translateX(0)' }]
			: [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${offset}px)` }];
		try {
			await region.animate(frames, { duration: REGION_ANIMATION_DURATION, easing: 'ease-out' }).finished;
		} catch {
			// A newer layout operation intentionally interrupts this cosmetic animation.
		}
	}

	function startSettling() {
		window.clearTimeout(settleTimer);
		if (isMotionReduced()) {
			document.body.classList.remove('solo-layout-settling');
			return;
		}
		document.body.classList.add('solo-layout-settling');
		settleTimer = window.setTimeout(() => {
			document.body.classList.remove('solo-layout-settling');
		}, SETTLE_ANIMATION_DURATION + 32);
	}

	function maximumHistoryWidth() {
		const layout = stableLayout();
		const artifactSpace = layout.artifactVisible ? layout.artifactWidth + SASH_WIDTH : 0;
		return Math.max(REGION_MIN_WIDTH, Math.min(REGION_MAX_WIDTH, state.viewportWidth - artifactSpace - CONVERSATION_MIN_WIDTH - SASH_WIDTH));
	}

	function setHistoryWidth(width) {
		preferences.historyWidth = Math.max(REGION_MIN_WIDTH, Math.min(maximumHistoryWidth(), width));
		apply();
	}

	function maximumArtifactWidth() {
		const layout = stableLayout();
		const historySpace = layout.historyVisible ? layout.historyWidth + SASH_WIDTH : 0;
		return Math.max(REGION_MIN_WIDTH, state.viewportWidth - historySpace - CONVERSATION_MIN_WIDTH - SASH_WIDTH);
	}

	function setArtifactWidth(width) {
		preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, Math.min(maximumArtifactWidth(), width));
		apply();
	}

	async function toggle(regionRole, requestedVisible) {
		const preferenceKey = regionRole === 'history' ? 'historyVisible' : 'artifactVisible';
		const nextVisible = typeof requestedVisible === 'boolean' ? requestedVisible : !preferences[preferenceKey];
		if (nextVisible === preferences[preferenceKey]) {
			return;
		}
		const generation = ++animationGeneration[regionRole];
		const wasVisible = appliedLayout?.[preferenceKey] === true;
		if (!nextVisible && wasVisible) {
			await animateRegion(regionRole, false);
			if (generation !== animationGeneration[regionRole]) {
				return;
			}
		}

		preferences[preferenceKey] = nextVisible;
		startSettling();
		apply(true);
		const isVisible = appliedLayout?.[preferenceKey] === true;
		if (nextVisible && isVisible) {
			await animateRegion(regionRole, true);
		}
	}

	function attachHistorySash() {
		const sash = document.getElementById('soloHistorySash');
		if (!sash) {
			return;
		}
		let pointerId;
		let startX = 0;
		let startWidth = 0;
		sash.addEventListener('pointerdown', event => {
			pointerId = event.pointerId;
			startX = event.clientX;
			startWidth = preferences.historyWidth;
			sash.classList.add('dragging');
			sash.setPointerCapture(pointerId);
			event.preventDefault();
		});
		sash.addEventListener('pointermove', event => {
			if (pointerId === event.pointerId && sash.hasPointerCapture(pointerId)) {
				setHistoryWidth(startWidth + event.clientX - startX);
			}
		});
		const finish = event => {
			if (pointerId !== event.pointerId) {
				return;
			}
			if (sash.hasPointerCapture(pointerId)) {
				sash.releasePointerCapture(pointerId);
			}
			pointerId = undefined;
			sash.classList.remove('dragging');
		};
		sash.addEventListener('pointerup', finish);
		sash.addEventListener('pointercancel', finish);
		sash.addEventListener('dblclick', () => setHistoryWidth(HISTORY_DEFAULT_WIDTH));
		sash.addEventListener('keydown', event => {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
				return;
			}
			setHistoryWidth(preferences.historyWidth + (event.key === 'ArrowRight' ? 16 : -16));
			event.preventDefault();
		});
	}

	function attachArtifactSash() {
		const sash = document.getElementById('soloArtifactSash');
		const surface = document.getElementById('soloSurface');
		if (!sash || !surface) {
			return;
		}
		let session;
		let pointerFrame = 0;
		let pendingClientX;

		const updateDrag = clientX => {
			if (!session) {
				return;
			}
			const result = resolveArtifactDrag({
				cascadeCollapsed: session.cascadeCollapsed,
				historyEligible: session.historyEligible,
				historyWidth: session.historyWidth,
				pointerX: clientX - session.surfaceLeft,
				viewportWidth: session.viewportWidth,
			});
			session.cascadeCollapsed = result.cascadeCollapsed;
			session.result = result;
			dragLayout = {
				artifactAutoCollapsed: false,
				artifactVisible: true,
				artifactWidth: result.artifactWidth,
				cascadeProgress: result.cascadeProgress,
				conversationWidth: result.conversationWidth,
				historyAutoCollapsed: false,
				historyVisible: result.historyVisible,
				historyWidth: result.historyWidth,
				viewportWidth: session.viewportWidth,
			};
			apply();
		};

		const flushPointerFrame = () => {
			if (pointerFrame) {
				cancelAnimationFrame(pointerFrame);
				pointerFrame = 0;
			}
			if (pendingClientX !== undefined) {
				updateDrag(pendingClientX);
				pendingClientX = undefined;
			}
		};

		const finish = (event, cancelled = false) => {
			if (!session || (event && event.pointerId !== session.pointerId)) {
				return;
			}
			if (event && !cancelled) {
				pendingClientX = event.clientX;
			}
			flushPointerFrame();
			const finishedSession = session;
			session = undefined;
			cancelActiveDrag = () => { };
			if (sash.hasPointerCapture(finishedSession.pointerId)) {
				sash.releasePointerCapture(finishedSession.pointerId);
			}
			sash.classList.remove('dragging');
			document.body.classList.remove('solo-cascade-dragging');

			if (cancelled || !finishedSession.result) {
				Object.assign(preferences, finishedSession.preferences);
				startSettling();
			} else {
				const result = finishedSession.result;
				const restoresHistory = result.phase === 'restoring' || result.phase === 'preview' || result.phase === 'normal';
				preferences.historyVisible = finishedSession.historyEligible ? restoresHistory : finishedSession.preferences.historyVisible;
				preferences.historyWidth = finishedSession.preferences.historyWidth;
				if (finishedSession.historyEligible && restoresHistory && result.boundaryX < finishedSession.minimumBoundary) {
					preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, finishedSession.viewportWidth - finishedSession.minimumBoundary - SASH_WIDTH);
					startSettling();
				} else {
					preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, result.artifactWidth);
				}
			}
			dragLayout = undefined;
			apply(true);
		};

		sash.addEventListener('pointerdown', event => {
			const surfaceRect = surface.getBoundingClientRect();
			const layout = appliedLayout ?? stableLayout();
			const historyEligible = layout.historyVisible && preferences.historyVisible;
			session = {
				cascadeCollapsed: false,
				historyEligible,
				historyWidth: layout.historyWidth,
				minimumBoundary: historyEligible ? layout.historyWidth + SASH_WIDTH + CONVERSATION_MIN_WIDTH : CONVERSATION_MIN_WIDTH,
				pointerId: event.pointerId,
				preferences: { ...preferences },
				result: undefined,
				surfaceLeft: surfaceRect.left,
				viewportWidth: surfaceRect.width,
			};
			state.viewportWidth = surfaceRect.width;
			sash.classList.add('dragging');
			document.body.classList.add('solo-cascade-dragging');
			sash.setPointerCapture(event.pointerId);
			cancelActiveDrag = () => finish(undefined, true);
			updateDrag(event.clientX);
			event.preventDefault();
		});
		sash.addEventListener('pointermove', event => {
			if (!session || event.pointerId !== session.pointerId || !sash.hasPointerCapture(event.pointerId)) {
				return;
			}
			pendingClientX = event.clientX;
			if (!pointerFrame) {
				pointerFrame = requestAnimationFrame(() => {
					pointerFrame = 0;
					if (pendingClientX !== undefined) {
						updateDrag(pendingClientX);
						pendingClientX = undefined;
					}
				});
			}
		});
		sash.addEventListener('pointerup', event => finish(event));
		sash.addEventListener('pointercancel', event => finish(event, true));
		sash.addEventListener('dblclick', () => setArtifactWidth(ARTIFACT_DEFAULT_WIDTH));
		sash.addEventListener('keydown', event => {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
				return;
			}
			setArtifactWidth(preferences.artifactWidth + (event.key === 'ArrowLeft' ? 16 : -16));
			event.preventDefault();
		});
	}

	function initialize() {
		attachHistorySash();
		attachArtifactSash();
		window.addEventListener('resize', () => {
			cancelActiveDrag();
			if (state.surfaceMode === 'solo' && !state.transitioning) {
				state.viewportWidth = Math.max(0, window.innerWidth);
			}
			const nextLayout = stableLayout();
			if (appliedLayout && (appliedLayout.historyVisible !== nextLayout.historyVisible || appliedLayout.artifactVisible !== nextLayout.artifactVisible)) {
				startSettling();
			}
			apply();
		});
		apply();
	}

	function beginTransition() {
		cancelActiveDrag();
		state.transitioning = true;
	}

	function completeTransition() {
		state.transitioning = false;
		if (state.surfaceMode === 'solo') {
			state.viewportWidth = Math.max(0, window.innerWidth);
		}
		apply();
	}

	function enterSolo(options = {}) {
		if (Number.isFinite(options.viewportWidth) && options.viewportWidth > 0) {
			state.viewportWidth = options.viewportWidth;
		}
		if (Number.isFinite(options.conversationWidth) && options.conversationWidth > 0 && preferences.artifactVisible) {
			const historySpace = preferences.historyVisible ? preferences.historyWidth + SASH_WIDTH : 0;
			preferences.artifactWidth = Math.max(
				REGION_MIN_WIDTH,
				state.viewportWidth - historySpace - SASH_WIDTH - Math.max(CONVERSATION_MIN_WIDTH, options.conversationWidth),
			);
		}
		state.surfaceMode = 'solo';
		apply();
	}

	function enterIde() {
		cancelActiveDrag();
		state.surfaceMode = 'ide';
		apply();
	}

	function snapshot() {
		return {
			artifactVisible: preferences.artifactVisible,
			artifactWidth: preferences.artifactWidth,
			historyVisible: preferences.historyVisible,
			historyWidth: preferences.historyWidth,
		};
	}

	return { apply, beginTransition, completeTransition, configure, enterIde, enterSolo, initialize, snapshot, state, toggle, travel };
}
