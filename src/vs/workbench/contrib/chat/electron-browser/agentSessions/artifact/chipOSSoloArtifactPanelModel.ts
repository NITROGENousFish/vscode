/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export type ChipOSSoloArtifactNativeToolKind = 'files' | 'terminal' | 'browser';
export type ChipOSSoloArtifactToolKind = ChipOSSoloArtifactNativeToolKind | 'changes';
export type ChipOSSoloArtifactPanelKind = ChipOSSoloArtifactToolKind | 'default';

export interface IChipOSSoloArtifactMainBounds {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

export interface IChipOSSoloArtifactIntent {
	readonly action: 'activate' | 'close' | 'new';
	readonly id: number;
	readonly kind: ChipOSSoloArtifactToolKind;
}

export interface IChipOSSoloArtifactStateArgs {
	readonly activeKind?: ChipOSSoloArtifactPanelKind;
	readonly artifactVisible?: boolean;
	readonly bottomPanelVisible?: boolean;
	readonly intent?: IChipOSSoloArtifactIntent;
	readonly mainBounds?: IChipOSSoloArtifactMainBounds;
	readonly nativeToolVisible?: boolean;
	readonly openKinds?: readonly ChipOSSoloArtifactToolKind[];
	readonly revision?: number;
	readonly rightSideBarVisible?: boolean;
	readonly sourceId?: string;
}

export interface IChipOSSoloArtifactProjection {
	readonly activeKind: ChipOSSoloArtifactPanelKind;
	readonly artifactVisible: boolean;
	readonly bottomPanelVisible: boolean;
	readonly intent?: IChipOSSoloArtifactIntent;
	readonly mainBounds?: IChipOSSoloArtifactMainBounds;
	readonly nativeToolVisible: boolean;
	readonly openKinds: readonly ChipOSSoloArtifactToolKind[];
	readonly revision: number;
	readonly rightSideBarVisible: boolean;
	readonly sourceId: string;
}

export function isChipOSSoloArtifactToolKind(kind: unknown): kind is ChipOSSoloArtifactToolKind {
	return kind === 'files' || kind === 'terminal' || kind === 'browser' || kind === 'changes';
}

export function isChipOSSoloArtifactNativeToolKind(kind: unknown): kind is ChipOSSoloArtifactNativeToolKind {
	return kind === 'files' || kind === 'terminal' || kind === 'browser';
}

/**
 * Accepts the Webview's Artifact projection as a monotonic snapshot. Geometry
 * updates may repeat a revision, while semantic transitions and their intent
 * are processed at most once. Older asynchronous relays are ignored.
 */
export class ChipOSSoloArtifactPanelModel {

	private revision = -1;
	private lastIntentId = -1;
	private sourceId = '';

	accept(options?: IChipOSSoloArtifactStateArgs): IChipOSSoloArtifactProjection | undefined {
		const sourceId = options?.sourceId || 'legacy';
		if (sourceId !== this.sourceId) {
			this.sourceId = sourceId;
			this.revision = -1;
			this.lastIntentId = -1;
		}
		const revision = Number.isFinite(options?.revision) ? Math.max(0, Math.round(options!.revision!)) : 0;
		if (revision < this.revision) {
			return undefined;
		}
		this.revision = revision;

		const activeKind = options?.activeKind === 'default' || isChipOSSoloArtifactToolKind(options?.activeKind)
			? options.activeKind
			: 'default';
		const openKinds = [...new Set((options?.openKinds ?? []).filter(isChipOSSoloArtifactToolKind))];
		const rawIntent = options?.intent;
		const intent = rawIntent
			&& Number.isFinite(rawIntent.id)
			&& rawIntent.id > this.lastIntentId
			&& isChipOSSoloArtifactToolKind(rawIntent.kind)
			&& (rawIntent.action === 'activate' || rawIntent.action === 'close' || rawIntent.action === 'new')
			? rawIntent
			: undefined;
		if (intent) {
			this.lastIntentId = intent.id;
		}

		return {
			activeKind,
			artifactVisible: options?.artifactVisible === true,
			bottomPanelVisible: options?.bottomPanelVisible === true,
			intent,
			mainBounds: options?.mainBounds,
			nativeToolVisible: options?.nativeToolVisible === true,
			openKinds,
			revision,
			rightSideBarVisible: options?.rightSideBarVisible === true,
			sourceId,
		};
	}
}
