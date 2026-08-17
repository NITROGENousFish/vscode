import { ARTIFACT_NATIVE_TOOL_KINDS, isArtifactToolKind } from './toolDefinitions.js';

export function createArtifactPanelModel() {
	const openKinds = [];
	const sourceId = globalThis.crypto?.randomUUID?.() ?? `artifact-${Date.now()}-${Math.random().toString(16).slice(2)}`;
	let activeKind = 'default';
	let bottomPanelVisible = false;
	let rightSideBarVisible = false;
	let revision = 0;
	let pendingIntent;
	let editorState = {
		hasBrowserEditors: false,
		hasEditorEditors: false,
	};

	function commit(intent) {
		revision += 1;
		pendingIntent = intent ? { ...intent, id: revision } : undefined;
	}

	function open(kind) {
		if (!isArtifactToolKind(kind)) {
			return false;
		}
		const alreadyOpen = openKinds.includes(kind);
		if (!alreadyOpen) {
			openKinds.push(kind);
		}
		activeKind = kind;
		const action = !alreadyOpen && (kind === 'terminal' || (kind === 'browser' && !editorState.hasBrowserEditors))
			? 'new'
			: 'activate';
		commit({ action, kind });
		return true;
	}

	function activate(kind) {
		if (!openKinds.includes(kind)) {
			return false;
		}
		activeKind = kind;
		commit({ action: 'activate', kind });
		return true;
	}

	function close(kind) {
		const index = openKinds.indexOf(kind);
		if (index < 0) {
			return false;
		}
		const wasActive = activeKind === kind;
		openKinds.splice(index, 1);
		if (wasActive) {
			activeKind = openKinds[Math.min(index, openKinds.length - 1)] || 'default';
		}
		commit(wasActive ? { action: 'close', kind } : undefined);
		return true;
	}

	function toggleCompanion(companion) {
		if (companion === 'bottomPanel') {
			bottomPanelVisible = !bottomPanelVisible;
		} else if (companion === 'rightSideBar') {
			rightSideBarVisible = !rightSideBarVisible;
		} else {
			return false;
		}
		commit();
		return true;
	}

	function applyEditorState(data) {
		if (!data || typeof data !== 'object') {
			return false;
		}
		const nextEditorState = {
			hasBrowserEditors: data.hasBrowserEditors === true,
			hasEditorEditors: data.hasEditorEditors === true,
		};
		const nextActiveKind = (data.activeKind === 'files' || data.activeKind === 'browser') && openKinds.includes(data.activeKind)
			? data.activeKind
			: activeKind;
		const changed = nextActiveKind !== activeKind
			|| nextEditorState.hasBrowserEditors !== editorState.hasBrowserEditors
			|| nextEditorState.hasEditorEditors !== editorState.hasEditorEditors;
		editorState = nextEditorState;
		// A native focus event may select an already-open outer panel, but it must
		// never resurrect an outer panel that the user has explicitly closed.
		activeKind = nextActiveKind;
		return changed;
	}

	function snapshot() {
		return {
			activeKind,
			bottomPanelVisible,
			editorState: { ...editorState },
			nativeToolVisible: ARTIFACT_NATIVE_TOOL_KINDS.has(activeKind),
			openKinds: [...openKinds],
			pendingIntent: pendingIntent ? { ...pendingIntent } : undefined,
			revision,
			rightSideBarVisible,
			sourceId,
		};
	}

	function acknowledgeIntent(id) {
		if (pendingIntent?.id === id) {
			pendingIntent = undefined;
		}
	}

	return { acknowledgeIntent, activate, applyEditorState, close, open, snapshot, toggleCompanion };
}
