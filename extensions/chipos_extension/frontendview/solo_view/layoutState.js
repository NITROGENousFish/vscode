const HISTORY_DEFAULT_WIDTH = 320;
const ARTIFACT_DEFAULT_WIDTH = 340;
const REGION_MIN_WIDTH = 220;
const CONVERSATION_MIN_WIDTH = 420;
const SURFACE_MIN_WIDTH = 760;

export function createSoloLayoutState() {
	const state = {
		artifactVisible: true,
		artifactWidth: ARTIFACT_DEFAULT_WIDTH,
		conversationWidth: CONVERSATION_MIN_WIDTH,
		historyVisible: true,
		historyWidth: HISTORY_DEFAULT_WIDTH,
		surfaceMode: document.body.classList.contains('chipos-solo') ? 'solo' : 'ide',
		transitioning: false,
		viewportWidth: Math.max(SURFACE_MIN_WIDTH, window.innerWidth),
	};
	const animationGeneration = { history: 0, artifact: 0 };
	let isArtifactNativeToolVisible = () => false;
	let onApplied = () => { };
	let onHistoryShown = () => { };

	function configure(callbacks) {
		isArtifactNativeToolVisible = callbacks.isArtifactNativeToolVisible ?? isArtifactNativeToolVisible;
		onApplied = callbacks.onApplied ?? onApplied;
		onHistoryShown = callbacks.onHistoryShown ?? onHistoryShown;
	}

	function effectiveArtifactWidth() {
		if (!state.artifactVisible) {
			return 0;
		}
		const historyWidth = state.historyVisible ? state.historyWidth : 0;
		const sashWidth = (state.historyVisible ? 4 : 0) + 4;
		return Math.max(0, state.viewportWidth - historyWidth - state.conversationWidth - sashWidth);
	}

	function effectiveConversationWidth() {
		if (state.artifactVisible) {
			return state.conversationWidth;
		}
		const historyWidth = state.historyVisible ? state.historyWidth : 0;
		const historySashWidth = state.historyVisible ? 4 : 0;
		return Math.max(0, state.viewportWidth - historyWidth - historySashWidth);
	}

	function apply() {
		const body = document.body;
		const artifactWidth = effectiveArtifactWidth();
		const conversationWidth = effectiveConversationWidth();
		state.artifactWidth = artifactWidth;
		body.style.setProperty('--solo-viewport-width', `${state.viewportWidth}px`);
		body.style.setProperty('--solo-history-width', state.historyVisible ? `${state.historyWidth}px` : '0px');
		body.style.setProperty('--solo-history-sash-width', state.historyVisible ? '4px' : '0px');
		body.style.setProperty('--solo-conversation-width', `${conversationWidth}px`);
		body.style.setProperty('--solo-artifact-width', state.artifactVisible ? `${artifactWidth}px` : '0px');
		body.style.setProperty('--solo-artifact-sash-width', state.artifactVisible ? '4px' : '0px');
		body.classList.toggle('solo-artifact-native-tool-active', isArtifactNativeToolVisible());
		body.classList.toggle('solo-history-collapsed', !state.historyVisible);
		body.classList.toggle('solo-artifact-collapsed', !state.artifactVisible);

		const solo = state.surfaceMode === 'solo';
		for (const id of ['soloHistoryCollapse', 'soloHistoryRestore']) {
			document.getElementById(id)?.setAttribute('aria-expanded', String(solo && state.historyVisible));
		}
		for (const id of ['soloArtifactCollapse', 'soloArtifactRestore']) {
			document.getElementById(id)?.setAttribute('aria-expanded', String(solo && state.artifactVisible));
		}
		document.getElementById('soloHistorySash')?.setAttribute('aria-valuenow', String(Math.round(state.historyWidth)));
		document.getElementById('soloArtifactSash')?.setAttribute('aria-valuenow', String(Math.round(artifactWidth)));
		onApplied();
	}

	function clampWidth(regionRole, width) {
		if (regionRole === 'history') {
			return Math.max(REGION_MIN_WIDTH, Math.min(520, state.viewportWidth - state.conversationWidth - REGION_MIN_WIDTH - 8, width));
		}
		const historyWidth = state.historyVisible ? state.historyWidth : 0;
		return Math.max(REGION_MIN_WIDTH, Math.min(520, state.viewportWidth - historyWidth - CONVERSATION_MIN_WIDTH - 8, width));
	}

	function regionFor(regionRole) {
		return document.getElementById(regionRole === 'history' ? 'soloHistoryRegion' : 'soloArtifactRegion');
	}

	function travel(region, regionRole) {
		const rect = region.getBoundingClientRect();
		return regionRole === 'history' ? -Math.max(rect.width, rect.right) : Math.max(rect.width, window.innerWidth - rect.left);
	}

	function setArtifactWidth(width) {
		const historyWidth = state.historyVisible ? state.historyWidth : 0;
		const sashWidth = (state.historyVisible ? 4 : 0) + (state.artifactVisible ? 4 : 0);
		state.conversationWidth = Math.max(CONVERSATION_MIN_WIDTH, state.viewportWidth - historyWidth - sashWidth - clampWidth('artifact', width));
	}

	async function toggle(regionRole, requestedVisible) {
		const stateKey = regionRole === 'history' ? 'historyVisible' : 'artifactVisible';
		const nextVisible = typeof requestedVisible === 'boolean' ? requestedVisible : !state[stateKey];
		if (nextVisible === state[stateKey]) {
			return;
		}
		const region = regionFor(regionRole);
		const generation = ++animationGeneration[regionRole];
		const canAnimate = region && state.surfaceMode === 'solo' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!nextVisible && canAnimate) {
			try {
				await region.animate([
					{ opacity: 1, transform: 'translateX(0)' },
					{ opacity: 0, transform: `translateX(${travel(region, regionRole)}px)` },
				], { duration: 150, easing: 'ease-out' }).finished;
			} catch {
				return;
			}
			if (generation !== animationGeneration[regionRole]) {
				return;
			}
		}

		state[stateKey] = nextVisible;
		apply();
		if (regionRole === 'history' && nextVisible) {
			onHistoryShown();
		}
		if (nextVisible && canAnimate) {
			try {
				await region.animate([
					{ opacity: 0, transform: `translateX(${travel(region, regionRole)}px)` },
					{ opacity: 1, transform: 'translateX(0)' },
				], { duration: 150, easing: 'ease-out' }).finished;
			} catch {
				// A newer toggle intentionally cancels this cosmetic animation.
			}
		}
		onApplied(true);
	}

	function attachSash(regionRole) {
		const sash = document.getElementById(regionRole === 'history' ? 'soloHistorySash' : 'soloArtifactSash');
		if (!sash) {
			return;
		}
		let startX = 0;
		let startWidth = 0;
		const resize = clientX => {
			const delta = clientX - startX;
			const nextWidth = startWidth + (regionRole === 'history' ? delta : -delta);
			if (regionRole === 'history') {
				state.historyWidth = clampWidth(regionRole, nextWidth);
			} else {
				setArtifactWidth(nextWidth);
			}
			apply();
		};
		sash.addEventListener('pointerdown', event => {
			startX = event.clientX;
			startWidth = regionRole === 'history' ? state.historyWidth : effectiveArtifactWidth();
			sash.classList.add('dragging');
			sash.setPointerCapture(event.pointerId);
			event.preventDefault();
		});
		sash.addEventListener('pointermove', event => {
			if (sash.hasPointerCapture(event.pointerId)) {
				resize(event.clientX);
			}
		});
		const finishResize = event => {
			if (sash.hasPointerCapture(event.pointerId)) {
				sash.releasePointerCapture(event.pointerId);
			}
			sash.classList.remove('dragging');
		};
		sash.addEventListener('pointerup', finishResize);
		sash.addEventListener('pointercancel', finishResize);
		sash.addEventListener('dblclick', () => {
			if (regionRole === 'history') {
				state.historyWidth = HISTORY_DEFAULT_WIDTH;
			} else {
				setArtifactWidth(ARTIFACT_DEFAULT_WIDTH);
			}
			apply();
		});
		sash.addEventListener('keydown', event => {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
				return;
			}
			const direction = event.key === 'ArrowRight' ? 1 : -1;
			if (regionRole === 'history') {
				state.historyWidth = clampWidth(regionRole, state.historyWidth + direction * 16);
			} else {
				setArtifactWidth(effectiveArtifactWidth() - direction * 16);
			}
			apply();
			event.preventDefault();
		});
	}

	function initialize() {
		attachSash('history');
		attachSash('artifact');
		window.addEventListener('resize', () => {
			if (state.surfaceMode === 'solo' && !state.transitioning) {
				state.viewportWidth = Math.max(SURFACE_MIN_WIDTH, window.innerWidth);
			}
			apply();
		});
		apply();
	}

	function beginTransition() {
		state.transitioning = true;
	}

	function completeTransition() {
		state.transitioning = false;
		if (state.surfaceMode === 'solo') {
			state.viewportWidth = Math.max(SURFACE_MIN_WIDTH, window.innerWidth);
		}
		apply();
	}

	function enterSolo(options = {}) {
		if (Number.isFinite(options.conversationWidth) && options.conversationWidth > 0) {
			state.conversationWidth = options.conversationWidth;
		}
		if (Number.isFinite(options.viewportWidth) && options.viewportWidth > 0) {
			state.viewportWidth = Math.max(SURFACE_MIN_WIDTH, options.viewportWidth);
		}
		state.surfaceMode = 'solo';
		apply();
	}

	function enterIde() {
		state.surfaceMode = 'ide';
		apply();
	}

	function snapshot() {
		return {
			artifactVisible: state.artifactVisible,
			artifactWidth: effectiveArtifactWidth(),
			historyVisible: state.historyVisible,
			historyWidth: state.historyWidth,
		};
	}

	return { apply, beginTransition, completeTransition, configure, enterIde, enterSolo, initialize, snapshot, state, toggle, travel };
}
