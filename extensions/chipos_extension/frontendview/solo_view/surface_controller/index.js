import { activateIdeSurface } from '../../ide_extension_view/ide_extension_top_bar/index.js';
import { activateSoloConversationMain } from '../conversation_region/index.js';
import { createSurfaceTransition } from '../surface_transition/index.js';

/**
 * Handles the extension half of the IDE/Solo Surface switch. The native
 * Workbench command owns window layout; this controller owns webview mode.
 */
export function initializeSoloSurfaceController({ artifactRegion, bus, historyRegion, host, layout }) {
	function activateSoloSurface() {
		document.body.classList.add('chipos-solo');
		document.body.classList.remove('chipos-ide');
		activateSoloConversationMain();
	}

	function setFinalMode(solo, options = {}) {
		if (solo) {
			activateSoloSurface();
			layout.enterSolo(options);
		} else {
			activateIdeSurface();
			layout.enterIde();
		}
		layout.completeTransition();
		artifactRegion.scheduleLayout(true);
	}

	const transition = createSurfaceTransition({
		layout,
		prepareSolo(options) {
			historyRegion.closeIdeHistory();
			activateSoloSurface();
			layout.enterSolo(options);
			host.send('requestSoloHistory');
		},
	});

	function transitionOptions(message) {
		return {
			conversationBounds: message?.data?.conversationBounds,
			conversationWidth: Number(message?.data?.conversationWidth || 0),
			duration: Number(message?.data?.duration || 0),
			mode: message?.data?.mode === 'solo' ? 'solo' : 'ide',
			reduceMotion: !!message?.data?.reduceMotion,
			startTime: Number(message?.data?.startTime || 0),
			transitionId: String(message?.data?.transitionId || ''),
			viewportHeight: Number(message?.data?.viewportHeight || 0),
			viewportWidth: Number(message?.data?.viewportWidth || 0),
		};
	}

	function afterNextPaint(callback) {
		requestAnimationFrame(() => requestAnimationFrame(callback));
	}

	bus.on('surfaceModePrepare', message => {
		const options = transitionOptions(message);
		void transition.prepare(options).finally(() => {
			host.send('surfaceModePrepared', { transitionId: options.transitionId });
		});
	});

	bus.on('surfaceModeAnimate', message => {
		const options = transitionOptions(message);
		void transition.animate(options).finally(() => {
			host.send('surfaceModeAnimationComplete', { transitionId: options.transitionId });
		});
	});

	bus.on('surfaceModeCommit', message => {
		const options = transitionOptions(message);
		transition.commit(options);
		const solo = options.mode === 'solo';
		setFinalMode(solo, {
			conversationWidth: options.conversationWidth,
			viewportWidth: options.viewportWidth,
		});
		afterNextPaint(() => {
			host.send('surfaceModeCommitComplete', { transitionId: String(message?.data?.transitionId || '') });
		});
	});

	document.getElementById('soloConversationExitToIde')?.addEventListener('click', () => {
		host.send('toggleSurfaceMode', {
			soloLayout: { ...layout.snapshot(), ...artifactRegion.snapshot() },
		});
	});

	setFinalMode(layout.state.surfaceMode === 'solo');
}
