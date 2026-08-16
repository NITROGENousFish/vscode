/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/chipOSSoloHostTransition.css';
import { mainWindow } from '../../../../../base/browser/window.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { IAccessibilityService } from '../../../../../platform/accessibility/common/accessibility.js';

export const CHIPOS_SOLO_TRANSITION_DURATION = 240;
const CHIPOS_SOLO_TRANSITION_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

export interface IChipOSSoloHostBounds {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

export interface IChipOSSoloHostHandle {
	readonly anchor: HTMLElement;
	readonly host: HTMLElement;
}

export interface IChipOSSoloNativePart {
	readonly direction: 'down' | 'left' | 'up';
	readonly element: HTMLElement;
}

/**
 * Turns the persistent ChipOS Webview into a transparent, viewport-sized
 * clipping layer while native Workbench Parts and Webview Regions move on
 * independent tracks. The Webview host itself never changes size during the
 * animation, which avoids resizing or reloading its iframe.
 */
export class ChipOSSoloHostTransition extends Disposable {

	private activePartAnimations: Animation[] = [];

	constructor(
		@IAccessibilityService private readonly accessibilityService: IAccessibilityService,
	) {
		super();
	}

	isMotionReduced(): boolean {
		return this.accessibilityService.isMotionReduced();
	}

	findHost(surface: HTMLElement): IChipOSSoloHostHandle | undefined {
		const anchor = this.findAnchor(surface);
		const anchorName = anchor?.style.getPropertyValue('anchor-name');
		if (!anchor || !anchorName) {
			return undefined;
		}

		const pending = Array.from(mainWindow.document.body.children);
		while (pending.length) {
			const candidate = pending.shift();
			if (!candidate) {
				continue;
			}
			if (candidate instanceof mainWindow.HTMLElement
				&& candidate.classList.contains('webview-overlay-content')
				&& candidate.style.getPropertyValue('position-anchor') === anchorName
				&& candidate.parentElement) {
				return { anchor, host: candidate.parentElement };
			}
			pending.push(...candidate.children);
		}

		return undefined;
	}

	getAnchorBounds(handle: IChipOSSoloHostHandle): IChipOSSoloHostBounds {
		return this.toBounds(handle.anchor.getBoundingClientRect());
	}

	getViewportBounds(): IChipOSSoloHostBounds {
		return {
			height: mainWindow.innerHeight,
			left: 0,
			top: 0,
			width: mainWindow.innerWidth,
		};
	}

	/** Pins the host to the viewport while exposing only the previous owner. */
	stage(handle: IChipOSSoloHostHandle, visibleBounds?: IChipOSSoloHostBounds): void {
		this.cancelPartAnimations();
		handle.host.classList.add('chipos-solo-webview-host', 'chipos-solo-webview-host-transitioning');
		handle.host.classList.remove('chipos-solo-webview-host-revealed', 'chipos-solo-webview-host-docked');
		this.setClip(handle.host, visibleBounds);
	}

	/** Releases the preparation clip so transparent gaps reveal native Parts. */
	reveal(handle: IChipOSSoloHostHandle): void {
		handle.host.classList.add('chipos-solo-webview-host-revealed');
	}

	/**
	 * Resizes the iframe after Region motion and the bridged IDE Surface commit.
	 * The bridge already uses the target dimensions, so docking changes host
	 * ownership without visibly reflowing the Webview content.
	 */
	dock(handle: IChipOSSoloHostHandle, bounds: IChipOSSoloHostBounds): void {
		this.setClip(handle.host, bounds);
		handle.host.style.setProperty('--chipos-solo-host-content-top', `${bounds.top}px`);
		handle.host.style.setProperty('--chipos-solo-host-content-right', `${Math.max(0, mainWindow.innerWidth - bounds.left - bounds.width)}px`);
		handle.host.style.setProperty('--chipos-solo-host-content-bottom', `${Math.max(0, mainWindow.innerHeight - bounds.top - bounds.height)}px`);
		handle.host.style.setProperty('--chipos-solo-host-content-left', `${bounds.left}px`);
		handle.host.classList.remove('chipos-solo-webview-host-revealed');
		handle.host.classList.add('chipos-solo-webview-host-docked');
	}

	prepareNativeParts(parts: readonly IChipOSSoloNativePart[], enteringSolo: boolean): void {
		this.cancelPartAnimations();
		if (this.accessibilityService.isMotionReduced()) {
			return;
		}

		for (const part of parts) {
			const rect = part.element.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0 || mainWindow.getComputedStyle(part.element).display === 'none') {
				continue;
			}
			const displacedTransform = this.getDisplacedTransform(part.direction, rect);
			const animation = part.element.animate([
				{ transform: enteringSolo ? 'translate3d(0, 0, 0)' : displacedTransform },
				{ transform: enteringSolo ? displacedTransform : 'translate3d(0, 0, 0)' },
			], {
				duration: CHIPOS_SOLO_TRANSITION_DURATION,
				easing: CHIPOS_SOLO_TRANSITION_EASING,
				fill: 'both',
			});
			animation.pause();
			animation.currentTime = 0;
			this.activePartAnimations.push(animation);
		}
	}

	async playNativeParts(startTime?: number): Promise<void> {
		if (!this.activePartAnimations.length) {
			return;
		}
		if (startTime) {
			await new Promise<void>(resolve => mainWindow.setTimeout(resolve, Math.max(0, startTime - Date.now())));
		}
		for (const animation of this.activePartAnimations) {
			animation.play();
		}
		await Promise.allSettled(this.activePartAnimations.map(animation => animation.finished));
	}

	cancel(): void {
		this.cancelPartAnimations();
	}

	release(handle: IChipOSSoloHostHandle, keepFullscreen: boolean): void {
		this.cancelPartAnimations();
		handle.host.classList.remove(
			'chipos-solo-webview-host-transitioning',
			'chipos-solo-webview-host-revealed',
			'chipos-solo-webview-host-docked',
		);
		if (!keepFullscreen) {
			handle.host.classList.remove('chipos-solo-webview-host');
		}
		for (const property of [
			'--chipos-solo-host-clip-top',
			'--chipos-solo-host-clip-right',
			'--chipos-solo-host-clip-bottom',
			'--chipos-solo-host-clip-left',
			'--chipos-solo-host-content-top',
			'--chipos-solo-host-content-right',
			'--chipos-solo-host-content-bottom',
			'--chipos-solo-host-content-left',
		]) {
			handle.host.style.removeProperty(property);
		}
	}

	private cancelPartAnimations(): void {
		for (const animation of this.activePartAnimations) {
			animation.cancel();
		}
		this.activePartAnimations = [];
	}

	private findAnchor(surface: HTMLElement): HTMLElement | undefined {
		const pending = Array.from(surface.children);
		while (pending.length) {
			const candidate = pending.shift();
			if (!candidate) {
				continue;
			}
			if (candidate instanceof mainWindow.HTMLElement
				&& candidate.classList.contains('pane-body')
				&& candidate.style.getPropertyValue('anchor-name')) {
				return candidate;
			}
			pending.push(...candidate.children);
		}
		return undefined;
	}

	private getDisplacedTransform(direction: IChipOSSoloNativePart['direction'], rect: DOMRect): string {
		switch (direction) {
			case 'up':
				return `translate3d(0, ${-Math.max(rect.bottom, rect.height)}px, 0)`;
			case 'down':
				return `translate3d(0, ${Math.max(rect.height, mainWindow.innerHeight - rect.top)}px, 0)`;
			case 'left':
				return `translate3d(${-Math.max(rect.right, rect.width)}px, 0, 0)`;
		}
	}

	private setClip(host: HTMLElement, bounds?: IChipOSSoloHostBounds): void {
		const viewport = this.getViewportBounds();
		const top = bounds ? Math.max(0, bounds.top) : 0;
		const right = bounds ? Math.max(0, viewport.width - bounds.left - bounds.width) : 0;
		const bottom = bounds ? Math.max(0, viewport.height - bounds.top - bounds.height) : 0;
		const left = bounds ? Math.max(0, bounds.left) : 0;
		host.style.setProperty('--chipos-solo-host-clip-top', `${top}px`);
		host.style.setProperty('--chipos-solo-host-clip-right', `${right}px`);
		host.style.setProperty('--chipos-solo-host-clip-bottom', `${bottom}px`);
		host.style.setProperty('--chipos-solo-host-clip-left', `${left}px`);
	}

	private toBounds(rect: DOMRect): IChipOSSoloHostBounds {
		return {
			height: Math.max(0, rect.height),
			left: rect.left,
			top: rect.top,
			width: Math.max(0, rect.width),
		};
	}

	override dispose(): void {
		this.cancelPartAnimations();
		super.dispose();
	}
}
