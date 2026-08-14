/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../media/openInVSCode.css';
import { $, append, EventHelper, EventLike } from '../../../base/browser/dom.js';
import { getDefaultHoverDelegate } from '../../../base/browser/ui/hover/hoverDelegateFactory.js';
import { BaseActionViewItem, IBaseActionViewItemOptions } from '../../../base/browser/ui/actionbar/actionViewItems.js';
import { IAction } from '../../../base/common/actions.js';
import { Codicon } from '../../../base/common/codicons.js';
import { ThemeIcon } from '../../../base/common/themables.js';
import { localize } from '../../../nls.js';
import { IHoverService } from '../../../platform/hover/browser/hover.js';
import { IKeybindingService } from '../../../platform/keybinding/common/keybinding.js';

/** Renders the SOLO → IDE mode switch in the leading titlebar toolbar. */
export class OpenInVSCodeTitleBarWidget extends BaseActionViewItem {

	constructor(
		action: IAction,
		options: IBaseActionViewItemOptions | undefined,
		private readonly keybindingCommandId: string,
		@IHoverService private readonly hoverService: IHoverService,
		@IKeybindingService private readonly keybindingService: IKeybindingService,
	) {
		super(undefined, action, options);
	}

	override render(container: HTMLElement): void {
		super.render(container);

		container.classList.add('chipos-mode-switcher', 'chipos-mode-switcher-solo');
		container.setAttribute('role', 'button');

		const hoverText = this.keybindingService.appendKeybinding(localize('switchToIdeModeHover', "SOLO mode. Switch to IDE mode"), this.keybindingCommandId);
		container.setAttribute('aria-label', hoverText);
		this._register(this.hoverService.setupManagedHover(getDefaultHoverDelegate('element'), container, hoverText));

		const currentMode = append(container, $('span.chipos-mode-switcher-segment.chipos-mode-switcher-current'));
		currentMode.textContent = localize('soloModeLabel', "SOLO");
		currentMode.setAttribute('aria-current', 'true');

		const targetMode = append(container, $('span.chipos-mode-switcher-segment.chipos-mode-switcher-target'));
		const icon = append(targetMode, $('span.chipos-mode-switcher-icon'));
		icon.classList.add(...ThemeIcon.asClassNameArray(Codicon.code));
		icon.setAttribute('aria-hidden', 'true');
		const label = append(targetMode, $('span.chipos-mode-switcher-label'));
		label.textContent = localize('ideModeLabel', "IDE");
	}

	override onClick(event: EventLike): void {
		EventHelper.stop(event, true);
		this.action.run();
	}
}
