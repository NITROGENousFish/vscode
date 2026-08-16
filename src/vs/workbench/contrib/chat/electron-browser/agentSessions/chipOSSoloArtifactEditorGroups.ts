/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../../../base/common/event.js';
import { Disposable, DisposableStore, IDisposable, toDisposable } from '../../../../../base/common/lifecycle.js';
import { generateUuid } from '../../../../../base/common/uuid.js';
import { BrowserViewUri } from '../../../../../platform/browserView/common/browserViewUri.js';
import { IUntypedEditorInput } from '../../../../common/editor.js';
import { EditorInput } from '../../../../common/editor/editorInput.js';
import { GroupDirection, GroupsArrangement, IEditorGroup, IEditorGroupsService } from '../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { BrowserEditorInput } from '../../../browserView/common/browserEditorInput.js';

export interface IChipOSSoloArtifactEditorGroupEditorEvent {
	readonly editor: EditorInput;
	readonly kind: string;
}

export interface IChipOSSoloArtifactEditorGroupItem {
	readonly id: string;
	readonly label: string;
}

export interface IChipOSSoloArtifactEditorGroupState {
	readonly activeItemId?: string;
	readonly items: readonly IChipOSSoloArtifactEditorGroupItem[];
	readonly kind: string;
	readonly supportsCloseItem: boolean;
	readonly supportsNewItem: boolean;
}

export interface IChipOSSoloArtifactEditorGroupRegistryOptions {
	readonly getTargetGroup: () => IEditorGroup;
}

interface IChipOSSoloArtifactEditorPlacement {
	readonly active: boolean;
	readonly groupId: number;
	readonly index: number;
	readonly pinned: boolean;
	readonly sticky: boolean;
	readonly transient: boolean;
}

/**
 * Classifies one EditorInput family for Artifact. The registry deliberately
 * uses the existing main EditorPart: SOLO only changes grouping and projection,
 * never the editor input's owning workbench window.
 */
export abstract class ChipOSSoloArtifactEditorGroupAdapter {

	constructor(
		readonly kind: string,
		readonly supportsCloseItem: boolean,
		readonly supportsNewItem: boolean,
	) { }

	abstract matches(editor: EditorInput): boolean;

	createEditor(): IUntypedEditorInput | undefined {
		return undefined;
	}

	protectDuringMove(_editor: EditorInput): IDisposable {
		return Disposable.None;
	}
}

export class ChipOSSoloBrowserEditorGroupAdapter extends ChipOSSoloArtifactEditorGroupAdapter {

	constructor() {
		super('browser', true, true);
	}

	override matches(editor: EditorInput): boolean {
		return editor instanceof BrowserEditorInput
			|| editor.typeId === BrowserEditorInput.ID
			|| editor.editorId === BrowserEditorInput.EDITOR_ID;
	}

	override createEditor(): IUntypedEditorInput {
		return {
			resource: BrowserViewUri.forId(generateUuid()),
			options: {
				pinned: true,
				viewState: { url: 'about:blank' },
			},
		};
	}

	override protectDuringMove(editor: EditorInput): IDisposable {
		return editor instanceof BrowserEditorInput
			? editor.onBeforeDispose(event => event.veto())
			: Disposable.None;
	}
}

/** Fallback adapter. Register it after all specialized editor families. */
export class ChipOSSoloFilesEditorGroupAdapter extends ChipOSSoloArtifactEditorGroupAdapter {

	constructor() {
		super('files', true, true);
	}

	override matches(_editor: EditorInput): boolean {
		return true;
	}
}

/**
 * Central type marker and same-window grouping layer for editor-backed
 * Artifact tools. Each registered kind gets one temporary group in the main
 * EditorPart. SOLO maximizes the selected group; leaving SOLO first restores
 * every pre-existing input to its original group and tab position, then merges
 * inputs created in SOLO into the original active IDE group.
 */
export class ChipOSSoloArtifactEditorGroupRegistry extends Disposable {

	private readonly adapters = new Map<string, ChipOSSoloArtifactEditorGroupAdapter>();
	private readonly groups = new Map<string, IEditorGroup>();
	private readonly createdGroupIds = new Set<number>();
	private readonly editorIds = new WeakMap<EditorInput, string>();
	private readonly originalEditorPlacements = new Map<EditorInput, IChipOSSoloArtifactEditorPlacement>();
	private readonly originalGroupLockStates = new Map<number, boolean>();
	private projectionPartOptions: IDisposable | undefined;
	private editorIdPool = 0;
	private reconciliationDepth = 0;

	private readonly _onDidRouteEditor = this._register(new Emitter<IChipOSSoloArtifactEditorGroupEditorEvent>());
	readonly onDidRouteEditor: Event<IChipOSSoloArtifactEditorGroupEditorEvent> = this._onDidRouteEditor.event;

	constructor(
		private readonly options: IChipOSSoloArtifactEditorGroupRegistryOptions,
		private readonly editorGroupsService: IEditorGroupsService,
		private readonly editorService: IEditorService,
	) {
		super();
	}

	register(adapter: ChipOSSoloArtifactEditorGroupAdapter): IDisposable {
		if (this.adapters.has(adapter.kind)) {
			throw new Error(`Artifact editor group adapter already registered: ${adapter.kind}`);
		}
		this.adapters.set(adapter.kind, adapter);
		return toDisposable(() => {
			if (this.adapters.get(adapter.kind) === adapter) {
				this.release(adapter.kind, true);
				this.adapters.delete(adapter.kind);
			}
		});
	}

	getKind(editor: EditorInput): string | undefined {
		for (const adapter of this.adapters.values()) {
			if (adapter.matches(editor)) {
				return adapter.kind;
			}
		}
		return undefined;
	}

	getGroup(kind: string): IEditorGroup | undefined {
		const group = this.groups.get(kind);
		return group && this.editorGroupsService.mainPart.getGroup(group.id) ? group : undefined;
	}

	get isReconciling(): boolean {
		return this.reconciliationDepth > 0;
	}

	hasAdapter(kind: string): boolean {
		return this.adapters.has(kind);
	}

	hasEditors(kind: string): boolean {
		this.getAdapter(kind);
		return this.editorGroupsService.mainPart.groups.some(group => group.editors.some(editor => this.getKind(editor) === kind));
	}

	ensureGroup(kind: string, activate = true): IEditorGroup {
		return this.reconcile(() => this.ensureGroupInternal(kind, activate));
	}

	/** Classify and collect every existing main-window editor before SOLO paints. */
	groupExistingEditors(): ReadonlySet<string> {
		return this.reconcile(() => {
			this.captureOriginalEditorPlacements();
			const kinds = new Set<string>();
			for (const group of this.editorGroupsService.mainPart.groups) {
				for (const editor of group.editors) {
					const kind = this.getKind(editor);
					if (kind) {
						kinds.add(kind);
					}
				}
			}
			// Adapter registration order is also the grouping priority. Specialized,
			// lifecycle-sensitive inputs (Browser) can therefore claim the original
			// IDE group before the Files fallback creates any temporary groups.
			for (const [kind] of this.adapters) {
				if (kinds.has(kind)) {
					this.ensureGroupInternal(kind, false);
				}
			}
			return kinds;
		});
	}

	getStates(): readonly IChipOSSoloArtifactEditorGroupState[] {
		const states: IChipOSSoloArtifactEditorGroupState[] = [];
		for (const [kind] of this.adapters) {
			const group = this.getGroup(kind);
			if (!group) {
				continue;
			}
			// A released temporary group can be merged into another registered
			// group's physical container. Keep protocol state classified by adapter
			// kind so preserved Browser pages never surface as Editor file tabs.
			const editors = group.editors.filter(editor => this.getKind(editor) === kind);
			const items = editors.map(editor => ({
				id: this.getEditorId(editor),
				label: editor.getName(),
			}));
			const activeEditor = group.activeEditor && this.getKind(group.activeEditor) === kind ? group.activeEditor : undefined;
			states.push({
				activeItemId: activeEditor ? this.getEditorId(activeEditor) : undefined,
				items,
				kind,
				supportsCloseItem: this.getAdapter(kind).supportsCloseItem,
				supportsNewItem: this.getAdapter(kind).supportsNewItem,
			});
		}
		return states;
	}

	getEditor(kind: string, itemId: string): EditorInput | undefined {
		const group = this.getGroup(kind);
		return group?.editors.find(editor => this.getKind(editor) === kind && this.getEditorId(editor) === itemId);
	}

	private ensureGroupInternal(kind: string, activate: boolean): IEditorGroup {
		const adapter = this.getAdapter(kind);
		const mainPart = this.editorGroupsService.mainPart;
		let group = this.getGroup(kind);
		if (!group) {
			const configuredTarget = this.options.getTargetGroup();
			const originalGroup = mainPart.getGroup(configuredTarget.id);
			const originalGroupClaimed = originalGroup && [...this.groups.values()].some(candidate => candidate.id === originalGroup.id);
			if (originalGroup && !originalGroupClaimed) {
				group = originalGroup;
			} else {
				const anchor = originalGroup ?? mainPart.activeGroup;
				group = mainPart.addGroup(anchor, GroupDirection.RIGHT);
				this.createdGroupIds.add(group.id);
			}
			group.lock(true);
			this.groups.set(kind, group);
		}

		this.moveMatchingEditors(adapter, group);
		if (activate) {
			mainPart.activateGroup(group);
			mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, group);
		}
		return group;
	}

	async openNew(kind: string, activate = true): Promise<EditorInput | undefined> {
		const adapter = this.getAdapter(kind);
		const editor = adapter.createEditor();
		if (!editor) {
			return undefined;
		}

		const group = this.ensureGroup(kind, activate);
		const editorPane = await this.editorService.openEditor(editor, group);
		const input = editorPane?.input;
		if (input && adapter.matches(input)) {
			group.pinEditor(input);
			this._onDidRouteEditor.fire({ editor: input, kind });
			return input;
		}
		return undefined;
	}

	routeEditor(sourceGroupId: number, editor: EditorInput, activate = true): string | undefined {
		return this.reconcile(() => this.routeEditorInternal(sourceGroupId, editor, activate));
	}

	private routeEditorInternal(sourceGroupId: number, editor: EditorInput, activate: boolean): string | undefined {
		const kind = this.getKind(editor);
		if (!kind) {
			return undefined;
		}

		const targetGroup = this.ensureGroup(kind, activate);
		const sourceGroup = this.editorGroupsService.mainPart.getGroup(sourceGroupId)
			?? this.editorGroupsService.mainPart.groups.find(group => group.contains(editor));
		if (sourceGroup?.contains(editor) && sourceGroup.id !== targetGroup.id) {
			const protection = this.getAdapter(kind).protectDuringMove(editor);
			try {
				sourceGroup.moveEditor(editor, targetGroup, { pinned: true, preserveFocus: true });
			} finally {
				protection.dispose();
			}
			const sourceIsTracked = [...this.groups.values()].some(group => group.id === sourceGroup.id);
			if (sourceGroup.count === 0 && !sourceIsTracked) {
				this.editorGroupsService.mainPart.removeGroup(sourceGroup);
			}
		}
		if (targetGroup.contains(editor)) {
			targetGroup.pinEditor(editor);
			if (activate) {
				this.editorGroupsService.mainPart.activateGroup(targetGroup);
				this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, targetGroup);
			}
			this._onDidRouteEditor.fire({ editor, kind });
		}
		return kind;
	}

	release(kind: string, preserveFocus: boolean): boolean {
		return this.reconcile(() => this.releaseInternal(kind, preserveFocus));
	}

	private releaseInternal(kind: string, preserveFocus: boolean): boolean {
		this.restoreOriginalEditorPlacements(kind);
		const group = this.getGroup(kind);
		if (!group) {
			this.groups.delete(kind);
			return true;
		}

		const mainPart = this.editorGroupsService.mainPart;
		if (!this.createdGroupIds.has(group.id)) {
			group.lock(this.originalGroupLockStates.get(group.id) ?? false);
			this.groups.delete(kind);
			if (!preserveFocus) {
				mainPart.activateGroup(group);
			}
			return true;
		}
		const configuredTarget = this.options.getTargetGroup();
		const target = mainPart.getGroup(configuredTarget.id)
			?? mainPart.groups.find(candidate => candidate.id !== group.id)
			?? mainPart.activeGroup;
		if (target.id === group.id) {
			return false;
		}

		group.lock(false);
		const protections = new DisposableStore();
		for (const editor of group.editors) {
			const adapter = this.adapters.get(this.getKind(editor) ?? '');
			if (adapter) {
				protections.add(adapter.protectDuringMove(editor));
			}
		}
		let merged: boolean;
		try {
			merged = mainPart.mergeGroup(group, target);
		} finally {
			protections.dispose();
		}
		if (merged) {
			this.createdGroupIds.delete(group.id);
			this.groups.delete(kind);
			if (!preserveFocus) {
				mainPart.activateGroup(target);
			}
		}
		return merged;
	}

	releaseAll(preserveFocus: boolean): void {
		try {
			for (const kind of [...this.groups.keys()].reverse()) {
				this.release(kind, preserveFocus);
			}
		} finally {
			for (const [groupId, wasLocked] of this.originalGroupLockStates) {
				this.editorGroupsService.mainPart.getGroup(groupId)?.lock(wasLocked);
			}
			this.originalGroupLockStates.clear();
			this.originalEditorPlacements.clear();
			this.projectionPartOptions?.dispose();
			this.projectionPartOptions = undefined;
		}
	}

	private captureOriginalEditorPlacements(): void {
		this.projectionPartOptions?.dispose();
		// Regrouping can move the last input out of a group. Keep every original
		// container alive until its inputs and lock state are restored on IDE exit.
		this.projectionPartOptions = this.editorGroupsService.mainPart.enforcePartOptions({ closeEmptyGroups: false });
		this.originalGroupLockStates.clear();
		this.originalEditorPlacements.clear();
		for (const group of this.editorGroupsService.mainPart.groups) {
			this.originalGroupLockStates.set(group.id, group.isLocked);
			group.lock(true);
			group.editors.forEach((editor, index) => {
				if (this.getKind(editor)) {
					this.originalEditorPlacements.set(editor, {
						active: group.activeEditor === editor,
						groupId: group.id,
						index,
						pinned: group.isPinned(editor),
						sticky: group.isSticky(editor),
						transient: group.isTransient(editor),
					});
				}
			});
		}
	}

	private restoreOriginalEditorPlacements(kind: string): void {
		const mainPart = this.editorGroupsService.mainPart;
		const placements = [...this.originalEditorPlacements.entries()]
			.filter(([editor]) => !editor.isDisposed() && this.getKind(editor) === kind)
			.sort(([, first], [, second]) => first.groupId - second.groupId || first.index - second.index);

		for (const [editor, placement] of placements) {
			const target = mainPart.getGroup(placement.groupId);
			const source = mainPart.groups.find(candidate => candidate.contains(editor));
			if (!target || !source) {
				continue;
			}
			if (source.id === target.id && source.getIndexOfEditor(editor) === placement.index
				&& source.isPinned(editor) === placement.pinned
				&& source.isSticky(editor) === placement.sticky
				&& source.isTransient(editor) === placement.transient) {
				continue;
			}

			const protection = this.getAdapter(kind).protectDuringMove(editor);
			try {
				source.moveEditor(editor, target, {
					index: placement.index,
					inactive: !placement.active,
					pinned: placement.pinned,
					preserveFocus: true,
					sticky: placement.sticky,
					transient: placement.transient,
				});
			} finally {
				protection.dispose();
			}
		}
	}

	private getAdapter(kind: string): ChipOSSoloArtifactEditorGroupAdapter {
		const adapter = this.adapters.get(kind);
		if (!adapter) {
			throw new Error(`Unknown Artifact editor group adapter: ${kind}`);
		}
		return adapter;
	}

	private reconcile<T>(operation: () => T): T {
		this.reconciliationDepth++;
		try {
			return operation();
		} finally {
			this.reconciliationDepth--;
		}
	}

	private getEditorId(editor: EditorInput): string {
		const resource = editor.resource;
		if (resource) {
			return `${editor.typeId}:${resource.toString()}`;
		}
		let id = this.editorIds.get(editor);
		if (!id) {
			id = `${editor.typeId}:artifact-${++this.editorIdPool}`;
			this.editorIds.set(editor, id);
		}
		return id;
	}

	private moveMatchingEditors(adapter: ChipOSSoloArtifactEditorGroupAdapter, targetGroup: IEditorGroup): void {
		for (const sourceGroup of [...this.editorGroupsService.mainPart.groups]) {
			for (const editor of [...sourceGroup.editors]) {
				if (this.getKind(editor) !== adapter.kind || sourceGroup.id === targetGroup.id) {
					continue;
				}
				const protection = adapter.protectDuringMove(editor);
				try {
					sourceGroup.moveEditor(editor, targetGroup, { pinned: true, preserveFocus: true });
				} finally {
					protection.dispose();
				}
				targetGroup.pinEditor(editor);
				this._onDidRouteEditor.fire({ editor, kind: adapter.kind });
			}
		}
	}

	override dispose(): void {
		this.releaseAll(true);
		super.dispose();
	}
}
