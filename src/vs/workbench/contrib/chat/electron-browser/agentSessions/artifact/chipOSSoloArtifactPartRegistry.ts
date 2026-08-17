/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable, IDisposable, toDisposable } from '../../../../../../base/common/lifecycle.js';
import { Parts } from '../../../../../services/layout/browser/layoutService.js';

export interface IChipOSSoloArtifactPartAdapter {
	readonly kind: string;
	readonly part: Parts;
	/** Keep the shared Part visible in IDE after it was used in SOLO. */
	readonly revealInIdeAfterUse: boolean;
}

/**
 * Lifecycle state for Artifact tools backed by an existing Workbench Part.
 * SOLO only projects the Part into a different visual slot; the Part and all
 * of its children remain the same instances before, during, and after SOLO.
 */
export class ChipOSSoloArtifactPartRegistry extends Disposable {

	private readonly adapters = new Map<string, IChipOSSoloArtifactPartAdapter>();
	private readonly usedKinds = new Set<string>();

	register(adapter: IChipOSSoloArtifactPartAdapter): IDisposable {
		if (this.adapters.has(adapter.kind)) {
			throw new Error(`Artifact Part adapter already registered: ${adapter.kind}`);
		}
		this.adapters.set(adapter.kind, adapter);
		return toDisposable(() => {
			if (this.adapters.get(adapter.kind) === adapter) {
				this.adapters.delete(adapter.kind);
				this.usedKinds.delete(adapter.kind);
			}
		});
	}

	beginProjection(): void {
		this.usedKinds.clear();
	}

	markUsed(kind: string): void {
		if (!this.adapters.has(kind)) {
			throw new Error(`Unknown Artifact Part adapter: ${kind}`);
		}
		this.usedKinds.add(kind);
	}

	shouldRestorePartVisible(part: Parts, wasVisible: boolean): boolean {
		if (wasVisible) {
			return true;
		}
		return [...this.adapters.values()].some(adapter =>
			adapter.part === part
			&& adapter.revealInIdeAfterUse
			&& this.usedKinds.has(adapter.kind)
		);
	}

	override dispose(): void {
		this.adapters.clear();
		this.usedKinds.clear();
		super.dispose();
	}
}
