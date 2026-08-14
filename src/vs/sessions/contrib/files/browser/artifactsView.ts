/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/artifactsView.css';
import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { autorun } from '../../../../base/common/observable.js';
import { basename } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IViewPaneOptions, ViewPane } from '../../../../workbench/browser/parts/views/viewPane.js';
import { ChatArtifactsWidget } from '../../../../workbench/contrib/chat/browser/widget/chatArtifactsWidget.js';
import { isIChatSessionFileChange2 } from '../../../../workbench/contrib/chat/common/chatSessionsService.js';
import { IChatArtifactsService } from '../../../../workbench/contrib/chat/common/tools/chatArtifactsService.js';
import { TerminalCommandId } from '../../../../workbench/contrib/terminal/common/terminal.js';
import { IViewDescriptorService } from '../../../../workbench/common/views.js';
import { ISessionFileChange } from '../../../services/sessions/common/session.js';
import { ISessionsService } from '../../../services/sessions/browser/sessionsService.js';
import { VIEW_SESSION_CHANGES_COMMAND_ID } from '../../changes/common/changes.js';

export const CHIPOS_ARTIFACTS_VIEW_ID = 'sessions.files.artifacts';

const QUICK_OPEN_COMMAND_ID = 'workbench.action.quickOpen';
const NEW_BROWSER_TAB_COMMAND_ID = 'workbench.action.agentSessions.newBrowserTab';

interface IArtifactTool {
	readonly commandId: string;
	readonly icon: ThemeIcon;
	readonly label: string;
	readonly description: string;
}

/**
 * ChipOS' always-visible artifacts surface in the auxiliary bar.
 */
export class ChipOSArtifactsView extends ViewPane {

	private readonly changesDisposables = this._register(new DisposableStore());

	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@IHoverService hoverService: IHoverService,
		@ICommandService private readonly commandService: ICommandService,
		@ISessionsService private readonly sessionsService: ISessionsService,
		@IChatArtifactsService private readonly chatArtifactsService: IChatArtifactsService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);

		container.classList.add('chipos-artifacts-view');
		const content = append(container, $('.chipos-artifacts-content'));

		const intro = append(content, $('.chipos-artifacts-intro'));
		intro.textContent = localize('chipOSArtifacts.description', "Track generated output and the files changed by the active agent.");

		this.createArtifactsSection(content);
		this.createChangesSection(content);
		this.createToolsSection(content);
	}

	private createArtifactsSection(content: HTMLElement): void {
		const section = append(content, $('section.chipos-artifacts-section'));
		const sectionHeader = append(section, $('.chipos-artifacts-section-header'));
		const heading = append(sectionHeader, $('h3.chipos-artifacts-section-title'));
		heading.textContent = localize('chipOSArtifacts.outputs', "Agent outputs");
		const count = append(sectionHeader, $('.chipos-artifacts-count'));

		const empty = append(section, $('.chipos-artifacts-empty'));
		empty.textContent = localize('chipOSArtifacts.outputsEmpty', "Previews, plans, screenshots, and development servers will appear here.");

		const widget = this._register(this.instantiationService.createInstance(ChatArtifactsWidget));
		append(section, widget.domNode);

		this._register(autorun(reader => {
			const chat = this.sessionsService.activeSession.read(reader)?.activeChat.read(reader);
			widget.setSessionResource(chat?.resource);
			const artifactCount = chat
				? this.chatArtifactsService.getArtifacts(chat.resource).artifactGroups.read(reader).reduce((total, group) => total + group.artifacts.length, 0)
				: 0;
			count.textContent = String(artifactCount);
			count.setAttribute('aria-label', artifactCount === 1
				? localize('chipOSArtifacts.oneArtifact', "1 artifact")
				: localize('chipOSArtifacts.artifactCount', "{0} artifacts", artifactCount));
			empty.classList.toggle('hidden', artifactCount > 0);
		}));
	}

	private createChangesSection(content: HTMLElement): void {
		const section = append(content, $('section.chipos-artifacts-section'));
		const sectionHeader = append(section, $('.chipos-artifacts-section-header'));
		const heading = append(sectionHeader, $('h3.chipos-artifacts-section-title'));
		heading.textContent = localize('chipOSArtifacts.recentChanges', "Recent file changes");
		const viewAll = append(sectionHeader, $<HTMLButtonElement>('button.chipos-artifacts-link'));
		viewAll.type = 'button';
		viewAll.textContent = localize('chipOSArtifacts.viewAllChanges', "View all");
		viewAll.setAttribute('aria-label', localize('chipOSArtifacts.viewAllChangesAria', "View all session changes"));
		this._register(addDisposableListener(viewAll, EventType.CLICK, () => {
			void this.commandService.executeCommand(VIEW_SESSION_CHANGES_COMMAND_ID).catch(onUnexpectedError);
		}));

		const list = append(section, $('.chipos-artifacts-changes'));
		this._register(autorun(reader => {
			const chat = this.sessionsService.activeSession.read(reader)?.activeChat.read(reader);
			const lastTurnChanges = chat?.lastTurnChanges?.read(reader) ?? [];
			const changes = lastTurnChanges.length > 0 ? lastTurnChanges : (chat?.changes.read(reader) ?? []);
			this.renderChanges(list, changes);
			viewAll.classList.toggle('hidden', changes.length === 0);
		}));
	}

	private renderChanges(container: HTMLElement, changes: readonly ISessionFileChange[]): void {
		this.changesDisposables.clear();
		clearNode(container);

		if (changes.length === 0) {
			const empty = append(container, $('.chipos-artifacts-empty'));
			empty.textContent = localize('chipOSArtifacts.changesEmpty', "Files edited by the active agent turn will appear here.");
			return;
		}

		for (const change of changes.slice(0, 5)) {
			const resource = isIChatSessionFileChange2(change) ? change.uri : change.modifiedUri;
			const isDeletion = isIChatSessionFileChange2(change) && change.modifiedUri === undefined;
			const isAddition = change.originalUri === undefined;
			const icon = isDeletion ? Codicon.diffRemoved : isAddition ? Codicon.diffAdded : Codicon.diffModified;
			const button = append(container, $<HTMLButtonElement>('button.chipos-artifacts-change'));
			button.type = 'button';
			button.setAttribute('aria-label', localize('chipOSArtifacts.openChangedFile', "Open changed file {0}", basename(resource)));
			const iconElement = append(button, $(`.chipos-artifacts-change-icon${ThemeIcon.asCSSSelector(icon)}`));
			iconElement.setAttribute('aria-hidden', 'true');
			const label = append(button, $('.chipos-artifacts-change-label'));
			label.textContent = basename(resource);
			const stats = append(button, $('.chipos-artifacts-change-stats'));
			const additions = append(stats, $('.chipos-artifacts-change-additions'));
			additions.textContent = `+${change.insertions}`;
			const deletions = append(stats, $('.chipos-artifacts-change-deletions'));
			deletions.textContent = `-${change.deletions}`;
			this.changesDisposables.add(addDisposableListener(button, EventType.CLICK, () => {
				const open = isDeletion
					? this.commandService.executeCommand(VIEW_SESSION_CHANGES_COMMAND_ID)
					: this.openerService.open(resource, { fromUserGesture: true });
				void open.catch(onUnexpectedError);
			}));
		}

		if (changes.length > 5) {
			const remainder = append(container, $('.chipos-artifacts-remainder'));
			remainder.textContent = localize('chipOSArtifacts.moreChanges', "{0} more files", changes.length - 5);
		}
	}

	private createToolsSection(content: HTMLElement): void {
		const section = append(content, $('section.chipos-artifacts-section'));
		const heading = append(section, $('h3.chipos-artifacts-section-title'));
		heading.textContent = localize('chipOSArtifacts.tools', "Tools");
		const tools = append(section, $('.chipos-artifacts-tools'));

		for (const tool of this.getTools()) {
			const button = append(tools, $<HTMLButtonElement>('button.chipos-artifacts-tool'));
			button.type = 'button';
			button.setAttribute('aria-label', localize('chipOSArtifacts.openToolAria', "Open {0}. {1}", tool.label, tool.description));
			const icon = append(button, $(`.chipos-artifacts-tool-icon${ThemeIcon.asCSSSelector(tool.icon)}`));
			icon.setAttribute('aria-hidden', 'true');
			const label = append(button, $('.chipos-artifacts-tool-label'));
			label.textContent = tool.label;
			this._register(addDisposableListener(button, EventType.CLICK, () => {
				void this.commandService.executeCommand(tool.commandId).catch(onUnexpectedError);
			}));
		}
	}

	private getTools(): readonly IArtifactTool[] {
		return [
			{
				commandId: QUICK_OPEN_COMMAND_ID,
				icon: Codicon.files,
				label: localize('chipOSArtifacts.tool.files', "Files"),
				description: localize('chipOSArtifacts.tool.filesDescription', "Open a workspace file"),
			},
			{
				commandId: TerminalCommandId.Toggle,
				icon: Codicon.terminal,
				label: localize('chipOSArtifacts.tool.terminal', "Terminal"),
				description: localize('chipOSArtifacts.tool.terminalDescription', "Inspect commands and output"),
			},
			{
				commandId: NEW_BROWSER_TAB_COMMAND_ID,
				icon: Codicon.globe,
				label: localize('chipOSArtifacts.tool.browser', "Browser"),
				description: localize('chipOSArtifacts.tool.browserDescription', "Preview a running app"),
			},
			{
				commandId: VIEW_SESSION_CHANGES_COMMAND_ID,
				icon: Codicon.diffMultiple,
				label: localize('chipOSArtifacts.tool.changes', "Changes"),
				description: localize('chipOSArtifacts.tool.changesDescription', "Review the agent diff"),
			},
		];
	}
}
