/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable, IDisposable } from '../../../../../../base/common/lifecycle.js';
import { generateUuid } from '../../../../../../base/common/uuid.js';
import { BrowserViewUri } from '../../../../../../platform/browserView/common/browserViewUri.js';
import { EditorInput } from '../../../../../common/editor/editorInput.js';
import { EditorGroupLayout, GroupDirection, GroupsArrangement, IEditorGroup, IEditorGroupsService } from '../../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../../services/editor/common/editorService.js';
import { BrowserEditorInput } from '../../../../browserView/common/browserEditorInput.js';

export type ChipOSSoloArtifactEditorKind = 'browser' | 'files';

export interface IChipOSSoloArtifactEditorState {
	readonly activeKind?: ChipOSSoloArtifactEditorKind;
	readonly hasBrowserEditors: boolean;
	readonly hasEditorEditors: boolean;
}

interface IChipOSSoloArtifactEditorPlacement {
	readonly active: boolean;
	readonly groupId: number;
	readonly index: number;
	readonly pinned: boolean;
	readonly sticky: boolean;
	readonly transient: boolean;
}

interface IChipOSSoloArtifactEditorOpenState {
	readonly inactive?: boolean;
	readonly index?: number;
	readonly pinned: boolean;
	readonly sticky: boolean;
	readonly transient: boolean;
}

export function getChipOSSoloArtifactEditorKind(editor: Pick<EditorInput, 'editorId' | 'typeId'>): ChipOSSoloArtifactEditorKind {
	const metaType = editor.editorId ?? editor.typeId;
	return metaType === BrowserEditorInput.EDITOR_ID || editor.typeId === BrowserEditorInput.ID ? 'browser' : 'files';
}

/**
 * Temporarily partitions the main EditorPart into one native group per Artifact
 * editor kind. Existing IDE placements are restored when the projection ends;
 * auxiliary editor parts and their windows are never included.
 */
export class ChipOSSoloArtifactEditorGroupController extends Disposable {

	private readonly groups = new Map<ChipOSSoloArtifactEditorKind, IEditorGroup>();
	private readonly originalEditorPlacements = new Map<EditorInput, IChipOSSoloArtifactEditorPlacement>();
	private readonly originalGroupIds = new Set<number>();
	private readonly originalGroupLockStates = new Map<number, boolean>();
	private readonly createdGroupIds = new Set<number>();
	private originalLayout: EditorGroupLayout | undefined;
	private originalActiveGroupId: number | undefined;
	private originalGroupWasMaximized = false;
	private projectionPartOptions: IDisposable | undefined;
	private operationQueue: Promise<void> = Promise.resolve();
	private reconciliationDepth = 0;
	private entered = false;

	constructor(
		private readonly editorGroupsService: IEditorGroupsService,
		private readonly editorService: IEditorService,
	) {
		super();
	}

	get isReconciling(): boolean {
		return this.reconciliationDepth > 0;
	}

	get isEntered(): boolean {
		return this.entered;
	}

	getKind(editor: EditorInput): ChipOSSoloArtifactEditorKind {
		return getChipOSSoloArtifactEditorKind(editor);
	}

	getGroup(kind: ChipOSSoloArtifactEditorKind): IEditorGroup | undefined {
		const group = this.groups.get(kind);
		return group && this.editorGroupsService.mainPart.getGroup(group.id) ? group : undefined;
	}

	getState(activeKind?: ChipOSSoloArtifactEditorKind): IChipOSSoloArtifactEditorState {
		const activeGroup = this.editorGroupsService.mainPart.activeGroup;
		const projectedActiveKind = activeKind ?? [...this.groups].find(([, group]) => group.id === activeGroup.id)?.[0];
		return {
			activeKind: projectedActiveKind,
			hasBrowserEditors: this.hasEditors('browser'),
			hasEditorEditors: this.hasEditors('files'),
		};
	}

	hasEditors(kind: ChipOSSoloArtifactEditorKind): boolean {
		return this.editorGroupsService.mainPart.groups.some(group => group.editors.some(editor => this.getKind(editor) === kind));
	}

	enter(): Promise<ReadonlySet<ChipOSSoloArtifactEditorKind>> {
		return this.runExclusive(() => this.reconcile(() => this.enterInternal()));
	}

	activate(kind: ChipOSSoloArtifactEditorKind): Promise<EditorInput | undefined> {
		return this.runExclusive(() => this.reconcile(async () => {
			if (!this.entered) {
				return undefined;
			}

			const group = this.ensureGroup(kind);
			this.editorGroupsService.mainPart.activateGroup(group);
			this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, group);
			return group.activeEditor ?? undefined;
		}));
	}

	openNewBrowser(): Promise<EditorInput | undefined> {
		return this.runExclusive(() => this.reconcile(async () => {
			if (!this.entered) {
				return undefined;
			}

			const group = this.ensureGroup('browser');
			this.editorGroupsService.mainPart.activateGroup(group);
			this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, group);
			const editorPane = await this.editorService.openEditor({
				resource: BrowserViewUri.forId(generateUuid()),
				options: { pinned: true },
			}, group);
			const editor = editorPane?.input;
			return editor && this.getKind(editor) === 'browser' ? editor : undefined;
		}));
	}

	routeEditor(sourceGroupId: number, editor: EditorInput, activate: boolean): Promise<ChipOSSoloArtifactEditorKind | undefined> {
		return this.runExclusive(() => this.reconcile(async () => {
			if (!this.entered || editor.isDisposed()) {
				return undefined;
			}

			const source = this.editorGroupsService.mainPart.getGroup(sourceGroupId)
				?? this.editorGroupsService.mainPart.groups.find(group => group.contains(editor, { strictEquals: true }));
			if (!source) {
				return undefined; // Auxiliary editor parts stay native and independent.
			}

			const kind = this.getKind(editor);
			const target = this.ensureGroup(kind);
			if (source.id !== target.id) {
				const pinned = source.isPinned(editor) || (!!target.previewEditor && target.previewEditor !== editor);
				const moved = await this.relocateEditor(editor, source, target, {
					inactive: !activate,
					pinned,
					sticky: source.isSticky(editor),
					transient: !pinned && source.isTransient(editor),
				});
				if (!moved) {
					return undefined;
				}
				this.removeEmptyProjectionGroup(source);
			}

			if (activate) {
				this.editorGroupsService.mainPart.activateGroup(target);
				this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, target);
			}
			return kind;
		}));
	}

	leave(): Promise<void> {
		return this.runExclusive(() => this.reconcile(() => this.leaveInternal()));
	}

	private async enterInternal(): Promise<ReadonlySet<ChipOSSoloArtifactEditorKind>> {
		if (this.entered) {
			return new Set(this.groups.keys());
		}

		const mainPart = this.editorGroupsService.mainPart;
		this.originalLayout = mainPart.getLayout();
		this.originalActiveGroupId = mainPart.activeGroup.id;
		this.originalGroupWasMaximized = mainPart.hasMaximizedGroup();
		this.projectionPartOptions = mainPart.enforcePartOptions({ closeEmptyGroups: false });
		this.originalEditorPlacements.clear();
		this.originalGroupIds.clear();
		this.originalGroupLockStates.clear();
		this.createdGroupIds.clear();
		this.groups.clear();

		for (const group of mainPart.groups) {
			this.originalGroupIds.add(group.id);
			this.originalGroupLockStates.set(group.id, group.isLocked);
			group.lock(true);
			group.editors.forEach((editor, index) => this.originalEditorPlacements.set(editor, {
				active: group.activeEditor === editor,
				groupId: group.id,
				index,
				pinned: group.isPinned(editor),
				sticky: group.isSticky(editor),
				transient: group.isTransient(editor),
			}));
		}

		this.entered = true;
		try {
			const kinds = new Set<ChipOSSoloArtifactEditorKind>();
			for (const editor of this.originalEditorPlacements.keys()) {
				kinds.add(this.getKind(editor));
			}

			const activeEditor = mainPart.activeGroup.activeEditor;
			const activeKind = activeEditor && this.originalEditorPlacements.has(activeEditor) ? this.getKind(activeEditor) : undefined;
			const orderedKinds = (['browser', 'files'] satisfies ChipOSSoloArtifactEditorKind[])
				.sort((first, second) => first === activeKind ? -1 : second === activeKind ? 1 : 0);
			for (const kind of orderedKinds) {
				this.ensureGroup(kind, kind === activeKind ? mainPart.getGroup(this.originalActiveGroupId) : undefined);
			}

			for (const [editor, placement] of this.originalEditorPlacements) {
				const source = mainPart.getGroup(placement.groupId);
				const target = this.ensureGroup(this.getKind(editor));
				if (source && source.id !== target.id) {
					await this.relocateEditor(editor, source, target, {
						inactive: !placement.active,
						pinned: true,
						sticky: placement.sticky,
						transient: false,
					});
				}
			}

			return kinds;
		} catch (error) {
			try {
				await this.leaveInternal();
			} catch {
				// leaveInternal always releases the captured locks and temporary options.
			}
			throw error;
		}
	}

	private async leaveInternal(): Promise<void> {
		if (!this.entered) {
			return;
		}

		const mainPart = this.editorGroupsService.mainPart;
		const activeEditor = mainPart.activeGroup.activeEditor;
		const newEditors = [...new Set(mainPart.groups.flatMap(group => group.editors))].filter(editor => !this.originalEditorPlacements.has(editor));
		const newEditorStates = new Map(newEditors.map(editor => {
			const group = this.findGroup(editor);
			return [editor, {
				pinned: group?.isPinned(editor) ?? true,
				sticky: group?.isSticky(editor) ?? false,
				transient: group?.isTransient(editor) ?? false,
			}] as const;
		}));
		const recentNewPreview = activeEditor && newEditors.includes(activeEditor) && !this.findGroup(activeEditor)?.isPinned(activeEditor)
			? activeEditor
			: newEditors.find(editor => !this.findGroup(editor)?.isPinned(editor));

		try {
			const stagingGroup = this.getOrCreateStagingGroup();
			for (const group of [...mainPart.groups]) {
				for (const editor of [...group.editors]) {
					if (group.id === stagingGroup.id) {
						group.pinEditor(editor);
						continue;
					}
					await this.relocateEditor(editor, group, stagingGroup, {
						inactive: editor !== activeEditor,
						pinned: true,
						sticky: false,
						transient: false,
					});
				}
			}

			const placements = [...this.originalEditorPlacements.entries()]
				.filter(([editor]) => !editor.isDisposed())
				.sort(([, first], [, second]) => first.groupId - second.groupId || first.index - second.index);
			for (const [editor, placement] of placements) {
				const target = mainPart.getGroup(placement.groupId);
				const source = this.findGroup(editor);
				if (!target || !source) {
					continue;
				}
				await this.relocateEditor(editor, source, target, {
					inactive: !placement.active,
					index: placement.index,
					pinned: placement.pinned,
					sticky: placement.sticky,
					transient: placement.transient,
				});
			}

			const originalActiveGroup = typeof this.originalActiveGroupId === 'number' ? mainPart.getGroup(this.originalActiveGroupId) : undefined;
			const destination = originalActiveGroup
				?? [...this.originalGroupIds].map(id => mainPart.getGroup(id)).find(group => !!group)
				?? mainPart.activeGroup;
			const destinationHasOriginalPreview = destination.editors.some(editor => this.originalEditorPlacements.has(editor) && !destination.isPinned(editor));
			for (const editor of newEditors) {
				if (editor.isDisposed()) {
					continue;
				}
				const source = this.findGroup(editor);
				if (!source) {
					continue;
				}
				const state = newEditorStates.get(editor)!;
				const keepPreview = !state.pinned && editor === recentNewPreview && !destinationHasOriginalPreview && !destination.previewEditor;
				await this.relocateEditor(editor, source, destination, {
					inactive: editor !== activeEditor,
					pinned: state.pinned || !keepPreview,
					sticky: state.sticky,
					transient: keepPreview && state.transient,
				});
			}

			const activeTarget = activeEditor && !activeEditor.isDisposed() ? this.findGroup(activeEditor) : undefined;
			mainPart.activateGroup(activeTarget ?? destination);
			for (const group of [...mainPart.groups]) {
				if (!this.originalGroupIds.has(group.id)) {
					group.lock(false);
					if (group.count === 0 && mainPart.count > 1) {
						mainPart.removeGroup(group);
					}
				}
			}

			if (this.originalLayout) {
				mainPart.applyLayout(this.originalLayout);
			}
			const restoredActiveTarget = activeEditor && !activeEditor.isDisposed() ? this.findGroup(activeEditor) : undefined;
			mainPart.activateGroup(restoredActiveTarget ?? originalActiveGroup ?? mainPart.activeGroup);
			if (this.originalGroupWasMaximized) {
				mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, restoredActiveTarget ?? mainPart.activeGroup);
			}
		} finally {
			for (const [groupId, wasLocked] of this.originalGroupLockStates) {
				mainPart.getGroup(groupId)?.lock(wasLocked);
			}
			this.projectionPartOptions?.dispose();
			this.projectionPartOptions = undefined;
			this.originalEditorPlacements.clear();
			this.originalGroupIds.clear();
			this.originalGroupLockStates.clear();
			this.createdGroupIds.clear();
			this.groups.clear();
			this.originalLayout = undefined;
			this.originalActiveGroupId = undefined;
			this.originalGroupWasMaximized = false;
			this.entered = false;
		}
	}

	private ensureGroup(kind: ChipOSSoloArtifactEditorKind, preferredGroup?: IEditorGroup): IEditorGroup {
		const existing = this.getGroup(kind);
		if (existing) {
			return existing;
		}

		const mainPart = this.editorGroupsService.mainPart;
		const claimedGroupIds = new Set([...this.groups.values()].map(group => group.id));
		let group = preferredGroup && !claimedGroupIds.has(preferredGroup.id) ? mainPart.getGroup(preferredGroup.id) : undefined;
		if (!group) {
			group = mainPart.groups
				.filter(candidate => !claimedGroupIds.has(candidate.id))
				.sort((first, second) => this.countEditors(second, kind) - this.countEditors(first, kind))[0];
		}
		if (!group) {
			group = mainPart.addGroup(mainPart.activeGroup, GroupDirection.RIGHT);
			this.createdGroupIds.add(group.id);
		}
		group.lock(true);
		this.groups.set(kind, group);
		return group;
	}

	private getOrCreateStagingGroup(): IEditorGroup {
		const mainPart = this.editorGroupsService.mainPart;
		let group = mainPart.groups.find(candidate => !this.originalGroupIds.has(candidate.id));
		if (!group) {
			group = mainPart.addGroup(mainPart.activeGroup, GroupDirection.RIGHT);
			this.createdGroupIds.add(group.id);
		}
		group.lock(true);
		return group;
	}

	private countEditors(group: IEditorGroup, kind: ChipOSSoloArtifactEditorKind): number {
		return group.editors.filter(editor => this.getKind(editor) === kind).length;
	}

	private async relocateEditor(editor: EditorInput, source: IEditorGroup, target: IEditorGroup, state: IChipOSSoloArtifactEditorOpenState): Promise<boolean> {
		if (source.id === target.id) {
			return target.contains(editor, { strictEquals: true });
		}

		const protection = editor instanceof BrowserEditorInput ? editor.onBeforeDispose(event => event.veto()) : Disposable.None;
		try {
			await target.openEditor(editor, {
				inactive: state.inactive,
				index: state.index,
				pinned: state.pinned,
				preserveFocus: true,
				sticky: state.sticky,
				transient: state.transient,
			});
			if (!target.contains(editor, { strictEquals: true })) {
				return false;
			}
			await source.closeEditor(editor, { preserveFocus: true });
			return target.contains(editor, { strictEquals: true }) && !editor.isDisposed();
		} finally {
			protection.dispose();
		}
	}

	private removeEmptyProjectionGroup(group: IEditorGroup): void {
		const mainPart = this.editorGroupsService.mainPart;
		if (group.count === 0 && !this.originalGroupIds.has(group.id) && ![...this.groups.values()].some(candidate => candidate.id === group.id) && mainPart.count > 1) {
			group.lock(false);
			mainPart.removeGroup(group);
			this.createdGroupIds.delete(group.id);
		}
	}

	private findGroup(editor: EditorInput): IEditorGroup | undefined {
		return this.editorGroupsService.mainPart.groups.find(group => group.contains(editor, { strictEquals: true }));
	}

	private runExclusive<T>(operation: () => Promise<T>): Promise<T> {
		const result = this.operationQueue.then(operation, operation);
		this.operationQueue = result.then(() => undefined, () => undefined);
		return result;
	}

	private async reconcile<T>(operation: () => Promise<T>): Promise<T> {
		this.reconciliationDepth++;
		try {
			return await operation();
		} finally {
			this.reconciliationDepth--;
		}
	}

	override dispose(): void {
		void this.leave();
		super.dispose();
	}
}
