const TRANSITION_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

/**
 * Coordinates the three persistent Solo Regions inside a viewport-sized,
 * transparent Webview. Conversation and Artifact share a horizontal track so
 * their boundary never opens; History travels independently from the right.
 */
export function createSurfaceTransition({ layout, prepareSolo }) {
	let activeAnimations = [];
	let activeTransition;
	let dockingBounds;
	let preparedFrames = [];

	function element(id) {
		return document.getElementById(id);
	}

	function cancelAnimations() {
		for (const animation of activeAnimations) {
			animation.cancel();
		}
		activeAnimations = [];
	}

	function clearFrameStyles() {
		for (const frame of preparedFrames) {
			frame.target.style.removeProperty('clip-path');
			frame.target.style.removeProperty('transform');
		}
		preparedFrames = [];
	}

	function clearDockingBridge() {
		dockingBounds = undefined;
		document.body.classList.remove('chipos-surface-docking');
		for (const property of [
			'--chipos-surface-dock-height',
			'--chipos-surface-dock-left',
			'--chipos-surface-dock-top',
			'--chipos-surface-dock-width',
		]) {
			document.body.style.removeProperty(property);
		}
	}

	function cancel() {
		cancelAnimations();
		clearFrameStyles();
		clearDockingBridge();
		activeTransition = undefined;
		document.body.classList.remove('chipos-surface-transitioning');
	}

	function releaseDockingBridgeIfReady() {
		if (!dockingBounds
			|| Math.abs(window.innerWidth - dockingBounds.width) > 1
			|| Math.abs(window.innerHeight - dockingBounds.height) > 1) {
			return;
		}
		clearDockingBridge();
		document.body.classList.remove('chipos-surface-transitioning');
	}

	window.addEventListener('resize', releaseDockingBridgeIfReady);

	function nextPaint() {
		return new Promise(resolve => {
			requestAnimationFrame(() => requestAnimationFrame(resolve));
		});
	}

	function waitForStart(startTime) {
		const target = Number(startTime || 0);
		const delay = Number.isFinite(target) ? Math.max(0, target - Date.now()) : 0;
		return delay ? new Promise(resolve => setTimeout(resolve, delay)) : Promise.resolve();
	}

	function translateX(offset) {
		return `translate3d(${Math.round(offset)}px, 0, 0)`;
	}

	function addTrack(target, enteringSolo, displacedTransform, displacedClipPath, restingClipPath = 'inset(0)') {
		if (!target) {
			return;
		}
		const resting = { transform: 'translate3d(0, 0, 0)', clipPath: restingClipPath };
		const displaced = { transform: displacedTransform, clipPath: displacedClipPath || 'inset(0)' };
		const from = enteringSolo ? displaced : resting;
		const to = enteringSolo ? resting : displaced;
		preparedFrames.push({ from, target, to });
		target.style.setProperty('transform', from.transform);
		target.style.setProperty('clip-path', from.clipPath);
	}

	function buildFrames(options) {
		const enteringSolo = options.mode === 'solo';
		const conversation = element('soloConversationRegion');
		const history = element('soloHistoryRegion');
		const artifact = element('soloArtifactRegion');
		const conversationRect = conversation?.getBoundingClientRect();
		const historyRect = history?.getBoundingClientRect();
		const source = options.conversationBounds;
		const viewportWidth = Math.max(1, Number(options.viewportWidth || window.innerWidth));
		const viewportHeight = Math.max(1, Number(options.viewportHeight || window.innerHeight));
		const conversationOffset = source && conversationRect
			? Number(source.left || 0) - conversationRect.left
			: 0;
		const historyOffset = historyRect ? viewportWidth - historyRect.left : viewportWidth;
		const sourceTop = source ? Math.max(0, Math.min(viewportHeight, Number(source.top || 0))) : 0;
		const sourceBottom = source
			? Math.max(0, viewportHeight - sourceTop - Math.max(0, Number(source.height || 0)))
			: 0;
		const conversationClip = `inset(${Math.round(sourceTop)}px 0 ${Math.round(sourceBottom)}px 0)`;

		addTrack(history, enteringSolo, translateX(historyOffset));
		addTrack(element('soloHistorySash'), enteringSolo, translateX(historyOffset));
		addTrack(element('soloHistoryRestore'), enteringSolo, translateX(historyOffset));
		// The IDE and SOLO title bars have different vertical ownership. Animate
		// the source clip into the full SOLO region on entry (and back on exit),
		// so the conversation's height change stays on the same track as its slide.
		addTrack(conversation, enteringSolo, translateX(conversationOffset), conversationClip, 'inset(0)');
		addTrack(element('soloArtifactSash'), enteringSolo, translateX(conversationOffset));
		addTrack(artifact, enteringSolo, translateX(conversationOffset));
		addTrack(element('soloArtifactRestore'), enteringSolo, translateX(conversationOffset));
	}

	async function prepare(options) {
		cancel();
		activeTransition = String(options.transitionId || '');
		layout.beginTransition();
		document.body.classList.add('chipos-surface-transitioning');
		if (options.mode === 'solo') {
			prepareSolo(options);
		}
		buildFrames(options);
		await nextPaint();
	}

	async function animate(options) {
		if (String(options.transitionId || '') !== activeTransition) {
			return;
		}
		const duration = options.reduceMotion ? 0 : Math.max(0, Number(options.duration || 0));
		if (!duration) {
			for (const frame of preparedFrames) {
				frame.target.style.setProperty('transform', frame.to.transform);
				frame.target.style.setProperty('clip-path', frame.to.clipPath);
			}
			return;
		}
		await waitForStart(options.startTime);
		if (String(options.transitionId || '') !== activeTransition) {
			return;
		}

		activeAnimations = preparedFrames.map(frame => frame.target.animate([
			{ clipPath: frame.from.clipPath, transform: frame.from.transform },
			{ clipPath: frame.to.clipPath, transform: frame.to.transform },
		], {
			duration,
			easing: TRANSITION_EASING,
			fill: 'both',
		}));
		await Promise.allSettled(activeAnimations.map(animation => animation.finished));
		if (String(options.transitionId || '') !== activeTransition) {
			return;
		}
		for (const frame of preparedFrames) {
			frame.target.style.setProperty('transform', frame.to.transform);
			frame.target.style.setProperty('clip-path', frame.to.clipPath);
		}
		cancelAnimations();
	}

	function commit(options = {}) {
		const bounds = options.mode === 'ide' ? options.conversationBounds : undefined;
		const canBridgeDock = bounds
			&& Number.isFinite(bounds.height) && bounds.height > 0
			&& Number.isFinite(bounds.left) && bounds.left >= 0
			&& Number.isFinite(bounds.top) && bounds.top >= 0
			&& Number.isFinite(bounds.width) && bounds.width > 0;
		if (!canBridgeDock) {
			cancel();
			return;
		}

		cancelAnimations();
		clearFrameStyles();
		activeTransition = undefined;
		dockingBounds = bounds;
		document.body.style.setProperty('--chipos-surface-dock-height', `${bounds.height}px`);
		document.body.style.setProperty('--chipos-surface-dock-left', `${bounds.left}px`);
		document.body.style.setProperty('--chipos-surface-dock-top', `${bounds.top}px`);
		document.body.style.setProperty('--chipos-surface-dock-width', `${bounds.width}px`);
		document.body.classList.add('chipos-surface-docking');
		requestAnimationFrame(releaseDockingBridgeIfReady);
	}

	return { animate, cancel, commit, prepare };
}
