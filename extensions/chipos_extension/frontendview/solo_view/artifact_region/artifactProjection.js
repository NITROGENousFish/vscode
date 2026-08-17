export function createArtifactProjection({ host, layout, model }) {
	let frame = 0;
	let lastProjection = '';

	function buildProjection() {
		const main = document.getElementById('soloArtifactMain');
		const state = model.snapshot();
		const artifactVisible = layout.state.surfaceMode === 'solo' && layout.state.artifactVisible;
		const mainRect = main?.getBoundingClientRect();
		const mainBounds = artifactVisible && mainRect && mainRect.width > 0 && mainRect.height > 0 ? {
			height: Math.max(0, Math.round(mainRect.height)),
			left: Math.round(mainRect.left),
			top: Math.round(mainRect.top),
			width: Math.max(0, Math.round(mainRect.width)),
		} : undefined;
		return {
			activeKind: state.activeKind,
			artifactVisible,
			bottomPanelVisible: state.bottomPanelVisible,
			intent: state.pendingIntent,
			mainBounds,
			nativeToolVisible: artifactVisible && state.nativeToolVisible,
			openKinds: state.openKinds,
			revision: state.revision,
			rightSideBarVisible: state.rightSideBarVisible,
			sourceId: state.sourceId,
		};
	}

	function flush(force = false) {
		if (frame) {
			cancelAnimationFrame(frame);
			frame = 0;
		}
		const projection = buildProjection();
		const serialized = JSON.stringify(projection);
		if (force || serialized !== lastProjection) {
			lastProjection = serialized;
			host.send('soloArtifactState', projection);
			model.acknowledgeIntent(projection.intent?.id);
		}
	}

	function schedule(force = false) {
		if (frame) {
			cancelAnimationFrame(frame);
		}
		frame = requestAnimationFrame(() => {
			frame = 0;
			flush(force);
		});
	}

	return { flush, schedule };
}
