/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/chipOSSoloWorkbench.css';
import { Dimension } from '../../../../../base/browser/dom.js';
import { AnchorAlignment } from '../../../../../base/browser/ui/contextview/contextview.js';
import { mainWindow } from '../../../../../base/browser/window.js';
import { Action } from '../../../../../base/common/actions.js';
import { Disposable, DisposableStore, dispose } from '../../../../../base/common/lifecycle.js';
import { localize } from '../../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IContextKey, IContextKeyService, RawContextKey } from '../../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../../platform/contextview/browser/contextView.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { IProductService } from '../../../../../platform/product/common/productService.js';
import { IQuickInputService, QuickInputHideReason } from '../../../../../platform/quickinput/common/quickInput.js';
import { PaneComposite } from '../../../../browser/panecomposite.js';
import { IWorkbenchContribution } from '../../../../common/contributions.js';
import { GroupModelChangeKind } from '../../../../common/editor.js';
import { EditorInput } from '../../../../common/editor/editorInput.js';
import { ViewContainerLocation } from '../../../../common/views.js';
import { EditorGroupLayout, GroupsArrangement, IEditorGroup, IEditorGroupsService } from '../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { ActivityBarPosition, IWorkbenchLayoutService, LayoutSettings, PanelAlignment, Parts, Position } from '../../../../services/layout/browser/layoutService.js';
import { ILifecycleService } from '../../../../services/lifecycle/common/lifecycle.js';
import { IPaneCompositePartService } from '../../../../services/panecomposite/browser/panecomposite.js';
import { ChipOSSoloArtifactEditorGroupRegistry, ChipOSSoloBrowserEditorGroupAdapter, ChipOSSoloFilesEditorGroupAdapter } from './chipOSSoloArtifactEditorGroups.js';
import { ChipOSSoloArtifactPartRegistry } from './chipOSSoloArtifactPartRegistry.js';
import { CHIPOS_SOLO_TRANSITION_DURATION, ChipOSSoloHostTransition, IChipOSSoloHostBounds, IChipOSSoloNativePart } from './chipOSSoloHostTransition.js';

const CHIPOS_TOGGLE_INLINE_SOLO_COMMAND_ID = 'workbench.action.chipos.toggleInlineSolo';
const CHIPOS_GET_TITLE_BAR_LAYOUT_COMMAND_ID = 'workbench.action.chipos.getTitleBarLayout';
const CHIPOS_CLASSIC_PART_TITLE_HEIGHT = 35;
const CHIPOS_MODERN_PART_TITLE_HEIGHT = 32;
// Give the extension-host relay enough lead time to arm the Webview animation
// so its first frame lands with the native Workbench Parts.
const CHIPOS_SOLO_TRANSITION_START_DELAY = 48;
const CHIPOS_SOLO_ARTIFACT_TOOL_COMMAND_ID = 'workbench.action.chipos.soloArtifactTool';
const CHIPOS_SOLO_ARTIFACT_LAYOUT_COMMAND_ID = 'workbench.action.chipos.soloArtifactLayout';
const CHIPOS_SOLO_ARTIFACT_TOOL_MENU_COMMAND_ID = 'workbench.action.chipos.soloArtifactToolMenu';
const CHIPOS_SOLO_ARTIFACT_EDITOR_GROUP_STATE_COMMAND_ID = 'chipos.soloArtifactEditorGroupState';
const CHIPOS_SOLO_ARTIFACT_DEFAULT_WIDTH = 360;
const CHIPOS_SOLO_ARTIFACT_SIDE_BAR_DEFAULT_WIDTH = 240;
const CHIPOS_SOLO_ARTIFACT_BOTTOM_PANEL_DEFAULT_HEIGHT = 260;
const CHIPOS_SOLO_ARTIFACT_STATUS_BAR_DEFAULT_HEIGHT = 22;
const SIDEBAR_POSITION_CONFIGURATION_KEY = 'workbench.sideBar.location';
const STATUS_BAR_VISIBILITY_CONFIGURATION_KEY = 'workbench.statusBar.visible';
const TERMINAL_TABS_ENABLED_CONFIGURATION_KEY = 'terminal.integrated.tabs.enabled';
const QUICK_OPEN_COMMAND_ID = 'workbench.action.quickOpen';
const FOCUS_TERMINAL_COMMAND_ID = 'workbench.action.terminal.focus';
const NEW_TERMINAL_COMMAND_ID = 'workbench.action.terminal.new';
export const ChipOSInlineSoloModeContext = new RawContextKey<boolean>('chiposInlineSoloMode', false);
export const ChipOSSoloArtifactEditorContext = new RawContextKey<boolean>('chiposSoloArtifactEditorActive', false);

type ChipOSSoloArtifactNativeToolKind = 'files' | 'terminal' | 'browser';
type ChipOSSoloArtifactEditorToolKind = Exclude<ChipOSSoloArtifactNativeToolKind, 'terminal'>;
type ChipOSSoloArtifactMainEditorToolKind = ChipOSSoloArtifactEditorToolKind;
type ChipOSSoloArtifactToolKind = ChipOSSoloArtifactNativeToolKind | 'changes';

interface IChipOSSoloArtifactToolCommandArgs {
	readonly kind?: ChipOSSoloArtifactToolKind;
	readonly action?: string;
	readonly item?: string;
}

interface IChipOSSoloArtifactLayoutArgs {
	readonly width?: number;
	readonly visible?: boolean;
	readonly barHeight?: number;
	readonly bottomPanelVisible?: boolean;
	readonly rightSideBarVisible?: boolean;
}

interface IChipOSSoloLayoutSnapshot {
	readonly activeToolKind?: ChipOSSoloArtifactToolKind;
	readonly artifactVisible?: boolean;
	readonly artifactWidth?: number;
	readonly bottomPanelVisible?: boolean;
	readonly nativeToolVisible?: boolean;
	readonly rightSideBarVisible?: boolean;
}

interface IChipOSSoloTransitionOptions {
	readonly soloLayout?: IChipOSSoloLayoutSnapshot;
}

interface IChipOSTitleBarLayout {
	readonly modeSwitcherLeft: number;
	readonly modeSwitcherWidth: number;
	readonly titleBarHeight: number;
}

interface IChipOSSoloArtifactLayoutSnapshot {
	readonly activeNativeToolKind?: ChipOSSoloArtifactNativeToolKind;
	readonly barHeight: number;
	readonly bottomPanelVisible: boolean;
	readonly rightSideBarVisible: boolean;
	readonly toolVisible: boolean;
	readonly width: number;
}

interface IChipOSSoloArtifactToolMenuArgs {
	readonly openKinds?: readonly ChipOSSoloArtifactToolKind[];
	readonly x?: number;
	readonly y?: number;
}

export class ChipOSSoloWorkbenchContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.chiposSoloWorkbench';
	private readonly inlineSoloMode: IContextKey<boolean>;
	private readonly soloArtifactEditorActive: IContextKey<boolean>;
	private transitioning = false;
	private activityBarWasVisible = false;
	private sideBarWasVisible = false;
	private editorWasVisible = true;
	private panelWasVisible = false;
	private sideBarSizeBeforeSolo = { width: 0, height: 0 };
	private editorSizeBeforeSolo = { width: 0, height: 0 };
	private auxiliaryBarSizeBeforeSolo = { width: 0, height: 0 };
	private panelSizeBeforeSolo = { width: 0, height: 0 };
	private soloConversationWidth = 0;
	private soloArtifactWidth = CHIPOS_SOLO_ARTIFACT_DEFAULT_WIDTH;
	private soloArtifactBarHeight = 0;
	private soloArtifactToolVisible = false;
	private soloArtifactBottomPanelVisible = false;
	private soloArtifactRightSideBarVisible = false;
	private soloArtifactLayoutSnapshot: IChipOSSoloArtifactLayoutSnapshot | undefined;
	private sideBarLocationMemoryBeforeSolo: string | undefined;
	private activityBarLocationMemoryBeforeSolo: ActivityBarPosition | undefined;
	private statusBarVisibilityMemoryBeforeSolo: boolean | undefined;
	private terminalTabsEnabledMemoryBeforeSolo: boolean | undefined;
	private panelPositionBeforeSolo = Position.BOTTOM;
	private panelAlignmentBeforeSolo: PanelAlignment = 'center';
	private readonly soloArtifactToolEditors = new Map<ChipOSSoloArtifactEditorToolKind, EditorInput>();
	private readonly soloArtifactToolEditorSets = new Map<ChipOSSoloArtifactEditorToolKind, Set<EditorInput>>();
	private readonly soloArtifactEditorGroups: ChipOSSoloArtifactEditorGroupRegistry;
	private readonly soloArtifactParts: ChipOSSoloArtifactPartRegistry;
	private activeSoloArtifactNativeToolKind: ChipOSSoloArtifactNativeToolKind | undefined;
	private pendingSoloArtifactToolKind: ChipOSSoloArtifactMainEditorToolKind | undefined;
	private pendingSoloArtifactToolPreviousEditor: EditorInput | undefined;
	private soloIdeActiveEditorGroup: IEditorGroup | undefined;
	private soloIdeEditorLayout: EditorGroupLayout | undefined;
	private soloIdeEditorGroupWasMaximized = false;
	private readonly soloHostTransition: ChipOSSoloHostTransition;
	private transitionSerial = 0;
	private soloArtifactToolRequestSerial = 0;

	constructor(
		@IInstantiationService instantiationService: IInstantiationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IProductService productService: IProductService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@ICommandService private readonly commandService: ICommandService,
		@IEditorService private readonly editorService: IEditorService,
		@IEditorGroupsService private readonly editorGroupsService: IEditorGroupsService,
		@IPaneCompositePartService private readonly paneCompositePartService: IPaneCompositePartService,
		@ILifecycleService lifecycleService: ILifecycleService,
		@IQuickInputService private readonly quickInputService: IQuickInputService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
	) {
		super();
		this.soloHostTransition = this._register(instantiationService.createInstance(ChipOSSoloHostTransition));
		this.inlineSoloMode = ChipOSInlineSoloModeContext.bindTo(contextKeyService);
		this.soloArtifactEditorActive = ChipOSSoloArtifactEditorContext.bindTo(contextKeyService);
		this.soloArtifactEditorGroups = this._register(new ChipOSSoloArtifactEditorGroupRegistry({
			getTargetGroup: () => this.getSoloArtifactEditorGroupTarget(),
		}, this.editorGroupsService, this.editorService));
		// Specialized adapters must precede the Files fallback.
		this.soloArtifactEditorGroups.register(new ChipOSSoloBrowserEditorGroupAdapter());
		this.soloArtifactEditorGroups.register(new ChipOSSoloFilesEditorGroupAdapter());
		this.soloArtifactParts = this._register(new ChipOSSoloArtifactPartRegistry());
		this._register(this.soloArtifactParts.register({
			kind: 'terminal',
			part: Parts.PANEL_PART,
			revealInIdeAfterUse: true,
		}));

		if (productService.chipOSWelcome) {
			this._register(CommandsRegistry.registerCommand(CHIPOS_TOGGLE_INLINE_SOLO_COMMAND_ID, async (_accessor, options?: IChipOSSoloTransitionOptions) => this.toggleInlineSoloMode(options)));
			this._register(CommandsRegistry.registerCommand(CHIPOS_GET_TITLE_BAR_LAYOUT_COMMAND_ID, _accessor => this.getTitleBarLayout()));
			this._register(CommandsRegistry.registerCommand(CHIPOS_SOLO_ARTIFACT_TOOL_COMMAND_ID, async (_accessor, options?: IChipOSSoloArtifactToolCommandArgs) => this.runSoloArtifactTool(options)));
			this._register(CommandsRegistry.registerCommand(CHIPOS_SOLO_ARTIFACT_LAYOUT_COMMAND_ID, (_accessor, options?: IChipOSSoloArtifactLayoutArgs) => this.updateSoloArtifactLayout(options)));
			this._register(CommandsRegistry.registerCommand(CHIPOS_SOLO_ARTIFACT_TOOL_MENU_COMMAND_ID, (_accessor, options?: IChipOSSoloArtifactToolMenuArgs) => this.showSoloArtifactToolMenu(options)));
			this._register(this.editorService.onDidActiveEditorChange(() => {
				this.captureSoloArtifactToolEditor();
				this.syncSoloArtifactEditorGroupState();
			}));
			this._register(this.editorService.onDidEditorsChange(e => {
				const editor = e.event.editor;
				const kind = editor ? this.soloArtifactEditorGroups.getKind(editor) : undefined;
				if (e.event.kind === GroupModelChangeKind.EDITOR_OPEN && editor && this.inlineSoloMode.get() && !this.soloArtifactEditorGroups.isReconciling && (kind === 'files' || kind === 'browser')) {
					const activate = this.soloArtifactToolVisible && this.activeSoloArtifactNativeToolKind === kind;
					const targetGroup = this.soloArtifactEditorGroups.getGroup(kind);
					if (targetGroup?.id === e.groupId) {
						targetGroup.pinEditor(editor);
					} else {
						this.soloArtifactEditorGroups.routeEditor(e.groupId, editor, activate);
					}
					this.rememberSoloArtifactToolEditor(kind, editor);
					if (activate) {
						this.applySoloArtifactLayout();
					} else {
						this.restoreCurrentSoloArtifactNativeToolFocus();
					}
				}
				this.syncSoloArtifactEditorGroupState();
			}));
			this._register(this.soloArtifactEditorGroups.onDidRouteEditor(e => {
				if (e.kind === 'files' || e.kind === 'browser') {
					this.rememberSoloArtifactToolEditor(e.kind, e.editor);
				}
			}));
			this._register(this.quickInputService.onHide(() => {
				if (!this.inlineSoloMode.get() || !this.soloArtifactToolVisible || this.transitioning) {
					return;
				}
				// Browser's URL picker is a modal editor while SOLO forces modal
				// presentation. Once it closes, restore the selected Artifact group so
				// the transient modal group cannot leave the editor grid unmaximized.
				void this.restoreSoloArtifactTool().then(() => this.syncSoloArtifactEditorGroupState());
			}));
			this._register(lifecycleService.onWillShutdown(() => {
				// Editor groups are persisted by the workbench. If the window closes
				// while SOLO is active, merge the temporary tool groups before layout
				// serialization so the next launch starts in the normal IDE layout.
				this.releaseSoloArtifactToolGroups();
			}));
			// ChipOS uses the stock VS Code IDE ordering: Explorer on the left and
			// the Agent auxiliary bar on the right. SOLO temporarily reverses the
			// primary side bar to build its spatial track, so also repair a persisted
			// SOLO-side layout when the workbench starts directly in IDE mode.
			void this.ensureIdeSideBarOrder();
			void this.ensureIdeStatusBarVisible();
		}
	}

	private getTitleBarLayout(): IChipOSTitleBarLayout {
		const switcher = mainWindow.document.querySelector<HTMLElement>('.part.titlebar .chipos-mode-switcher');
		const switcherBounds = switcher?.getBoundingClientRect();
		return {
			modeSwitcherLeft: Math.round(switcherBounds?.left ?? 12),
			modeSwitcherWidth: Math.round(switcherBounds?.width ?? 104),
			titleBarHeight: this.layoutService.isFloatingPanelsEnabled()
				? CHIPOS_MODERN_PART_TITLE_HEIGHT
				: CHIPOS_CLASSIC_PART_TITLE_HEIGHT,
		};
	}

	private isSoloLayoutActive(root: HTMLElement): boolean {
		return this.inlineSoloMode.get() === true || root.classList.contains('chipos-solo-mode');
	}

	private applySoloArtifactLayout(): void {
		const root = mainWindow.document.documentElement;
		root.style.setProperty('--chipos-solo-artifact-width', `${this.soloArtifactWidth}px`);
		root.style.setProperty('--chipos-solo-artifact-bar-height', `${this.soloArtifactBarHeight}px`);

		const visible = this.soloArtifactToolVisible && this.activeSoloArtifactNativeToolKind !== undefined && this.isSoloLayoutActive(root);
		const editorVisible = visible && (this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser');
		const editorCompanionsVisible = visible && this.activeSoloArtifactNativeToolKind === 'files';
		const terminalVisible = visible && this.activeSoloArtifactNativeToolKind === 'terminal';
		const browserVisible = visible && this.activeSoloArtifactNativeToolKind === 'browser';
		this.soloArtifactEditorActive.set(editorVisible);
		const bottomPanelVisible = terminalVisible || (editorCompanionsVisible && this.soloArtifactBottomPanelVisible);
		const sideBarVisible = editorCompanionsVisible && this.soloArtifactRightSideBarVisible;
		const statusBarHeight = editorCompanionsVisible
			? Math.max(CHIPOS_SOLO_ARTIFACT_STATUS_BAR_DEFAULT_HEIGHT, Math.round(this.layoutService.getSize(Parts.STATUSBAR_PART).height))
			: 0;
		root.style.setProperty('--chipos-solo-artifact-status-bar-height', `${statusBarHeight}px`);
		root.classList.toggle('chipos-solo-artifact-tool-visible', visible);
		root.classList.toggle('chipos-solo-artifact-editor-visible', editorVisible);
		root.classList.toggle('chipos-solo-artifact-browser-visible', browserVisible);
		root.classList.toggle('chipos-solo-artifact-bottom-panel-visible', bottomPanelVisible);
		root.classList.toggle('chipos-solo-artifact-side-bar-visible', sideBarVisible);
		root.classList.toggle('chipos-solo-artifact-terminal-visible', terminalVisible);
		if (!visible) {
			if (this.inlineSoloMode.get()) {
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				this.layoutService.setPartHidden(true, Parts.SIDEBAR_PART);
			}
			if (this.inlineSoloMode.get() && this.editorSizeBeforeSolo.width > 0) {
				this.layoutService.setSize(Parts.EDITOR_PART, this.editorSizeBeforeSolo);
				this.layoutService.layout();
			}
			return;
		}
		// Artifact Main is the only native-tool viewport in SOLO. Browser uses only
		// the maximized, type-marked editor group. Files can add
		// the optional Panel, primary side bar and Status Bar companions; Terminal
		// keeps only the Panel.
		const sideBarWidth = sideBarVisible ? Math.min(
			Math.max(0, this.soloArtifactWidth - 320),
			Math.max(190, Math.min(CHIPOS_SOLO_ARTIFACT_SIDE_BAR_DEFAULT_WIDTH, Math.round(this.soloArtifactWidth * 0.2)))
		) : 0;
		const mainWidth = Math.max(320, this.soloArtifactWidth - sideBarWidth);
		const availableHeight = Math.max(240, mainWindow.innerHeight - this.soloArtifactBarHeight - statusBarHeight);
		const panelHeight = bottomPanelVisible ? Math.min(
			Math.max(140, availableHeight - 220),
			Math.max(180, Math.min(CHIPOS_SOLO_ARTIFACT_BOTTOM_PANEL_DEFAULT_HEIGHT, Math.round(availableHeight * 0.32)))
		) : 0;
		root.style.setProperty('--chipos-solo-artifact-side-bar-width', `${sideBarWidth}px`);
		root.style.setProperty('--chipos-solo-artifact-bottom-panel-height', `${panelHeight}px`);

		this.layoutService.setPartHidden(!editorVisible, Parts.EDITOR_PART);
		this.layoutService.setPartHidden(!sideBarVisible, Parts.SIDEBAR_PART);
		this.layoutService.setPartHidden(!bottomPanelVisible, Parts.PANEL_PART);
		if (sideBarVisible) {
			this.layoutService.setSize(Parts.SIDEBAR_PART, { width: sideBarWidth, height: availableHeight });
		}
		this.layoutService.setSize(Parts.EDITOR_PART, { width: mainWidth, height: Math.max(100, availableHeight - panelHeight) });
		if (bottomPanelVisible) {
			this.layoutService.setSize(Parts.PANEL_PART, { width: mainWidth, height: panelHeight });
		}
		this.layoutService.layout();
		if (terminalVisible) {
			this.layoutSoloTerminalPanel();
		}
	}

	private layoutSoloTerminalPanel(): void {
		const panelContainer = this.layoutService.getContainer(mainWindow, Parts.PANEL_PART);
		const activePanel = this.paneCompositePartService.getActivePaneComposite(ViewContainerLocation.Panel);
		if (!panelContainer || !(activePanel instanceof PaneComposite)) {
			return;
		}

		const title = Array.from(panelContainer.children).find(element => element.classList.contains('title')) as HTMLElement | undefined;
		activePanel.layout(new Dimension(
			panelContainer.clientWidth,
			Math.max(0, panelContainer.clientHeight - (title?.offsetHeight ?? 0)),
		));
	}

	private updateSoloArtifactLayout(options?: IChipOSSoloArtifactLayoutArgs): void {
		const width = options?.width;
		if (typeof width === 'number' && Number.isFinite(width) && width > 0) {
			const maximumWidth = Math.max(240, mainWindow.innerWidth - 240);
			this.soloArtifactWidth = Math.round(Math.min(maximumWidth, Math.max(240, width)));
		}
		const barHeight = options?.barHeight;
		if (typeof barHeight === 'number' && Number.isFinite(barHeight) && barHeight >= 0) {
			this.soloArtifactBarHeight = Math.round(Math.min(mainWindow.innerHeight, barHeight));
		}
		if (typeof options?.visible === 'boolean') {
			this.soloArtifactToolVisible = options.visible;
		}
		if (typeof options?.bottomPanelVisible === 'boolean') {
			this.soloArtifactBottomPanelVisible = options.bottomPanelVisible;
		}
		if (typeof options?.rightSideBarVisible === 'boolean') {
			this.soloArtifactRightSideBarVisible = options.rightSideBarVisible;
		}
		if (this.isSoloLayoutActive(mainWindow.document.documentElement)) {
			this.captureSoloArtifactLayoutSnapshot();
		}
		this.applySoloArtifactLayout();
	}

	private captureSoloArtifactLayoutSnapshot(): void {
		this.soloArtifactLayoutSnapshot = {
			activeNativeToolKind: this.activeSoloArtifactNativeToolKind,
			barHeight: this.soloArtifactBarHeight,
			bottomPanelVisible: this.soloArtifactBottomPanelVisible,
			rightSideBarVisible: this.soloArtifactRightSideBarVisible,
			toolVisible: this.soloArtifactToolVisible,
			width: this.soloArtifactWidth,
		};
	}

	private applySoloArtifactLayoutSnapshot(snapshot?: IChipOSSoloLayoutSnapshot): void {
		if (snapshot) {
			const previous = this.soloArtifactLayoutSnapshot;
			if (typeof snapshot.artifactWidth === 'number' && Number.isFinite(snapshot.artifactWidth) && snapshot.artifactWidth > 0) {
				this.soloArtifactLayoutSnapshot = {
					activeNativeToolKind: previous?.activeNativeToolKind,
					barHeight: previous?.barHeight ?? this.soloArtifactBarHeight,
					bottomPanelVisible: previous?.bottomPanelVisible ?? this.soloArtifactBottomPanelVisible,
					rightSideBarVisible: previous?.rightSideBarVisible ?? this.soloArtifactRightSideBarVisible,
					toolVisible: previous?.toolVisible ?? this.soloArtifactToolVisible,
					width: Math.round(snapshot.artifactWidth),
				};
			}
			if (typeof snapshot.bottomPanelVisible === 'boolean' || typeof snapshot.rightSideBarVisible === 'boolean' || typeof snapshot.nativeToolVisible === 'boolean') {
				const activeNativeToolKind = (snapshot.activeToolKind === 'files' || snapshot.activeToolKind === 'terminal' || snapshot.activeToolKind === 'browser')
					? snapshot.activeToolKind
					: snapshot.activeToolKind ? undefined : this.soloArtifactLayoutSnapshot?.activeNativeToolKind;
				this.soloArtifactLayoutSnapshot = {
					activeNativeToolKind,
					barHeight: this.soloArtifactLayoutSnapshot?.barHeight ?? this.soloArtifactBarHeight,
					bottomPanelVisible: snapshot.bottomPanelVisible ?? this.soloArtifactLayoutSnapshot?.bottomPanelVisible ?? false,
					rightSideBarVisible: snapshot.rightSideBarVisible ?? this.soloArtifactLayoutSnapshot?.rightSideBarVisible ?? false,
					toolVisible: snapshot.artifactVisible !== false && (snapshot.nativeToolVisible ?? this.soloArtifactLayoutSnapshot?.toolVisible ?? false),
					width: this.soloArtifactLayoutSnapshot?.width ?? this.soloArtifactWidth,
				};
			}
		}
		const saved = this.soloArtifactLayoutSnapshot;
		if (!saved) {
			return;
		}
		this.activeSoloArtifactNativeToolKind = saved.activeNativeToolKind;
		this.soloArtifactBarHeight = saved.barHeight;
		this.soloArtifactBottomPanelVisible = saved.bottomPanelVisible;
		this.soloArtifactRightSideBarVisible = saved.rightSideBarVisible;
		this.soloArtifactToolVisible = saved.toolVisible;
		this.soloArtifactWidth = saved.width;
	}

	private async restoreSoloArtifactTool(): Promise<void> {
		const kind = this.activeSoloArtifactNativeToolKind;
		if (this.soloArtifactToolVisible && kind && kind !== 'terminal') {
			await this.activateSoloArtifactToolEditor(kind);
			return;
		}
		this.applySoloArtifactLayout();
	}

	private showSoloArtifactToolMenu(options?: IChipOSSoloArtifactToolMenuArgs): void {
		const root = mainWindow.document.documentElement;
		if (!this.isSoloLayoutActive(root)) {
			return;
		}

		const surface = this.layoutService.getContainer(mainWindow, Parts.AUXILIARYBAR_PART);
		const overlayRect = surface ? this.soloHostTransition.findHost(surface)?.host.getBoundingClientRect() : undefined;
		if (!overlayRect) {
			return;
		}

		const relativeX = typeof options?.x === 'number' && Number.isFinite(options.x) ? options.x : overlayRect.width;
		const relativeY = typeof options?.y === 'number' && Number.isFinite(options.y) ? options.y : 0;
		const anchor = {
			x: overlayRect.left + Math.min(overlayRect.width, Math.max(0, relativeX)),
			y: overlayRect.top + Math.min(overlayRect.height, Math.max(0, relativeY)),
		};
		const createAction = (kind: ChipOSSoloArtifactToolKind, label: string) => new Action(
			`workbench.action.chipos.soloArtifactToolMenu.${kind}`,
			label,
			undefined,
			true,
			() => this.commandService.executeCommand('chipos.soloArtifactToolMenuSelection', kind)
		);
		const openKinds = new Set(options?.openKinds ?? []);
		const toolDefinitions: readonly { readonly kind: ChipOSSoloArtifactToolKind; readonly label: string }[] = [
			{ kind: 'files', label: localize('chipOSSoloArtifactToolMenu.files', "Editor") },
			{ kind: 'terminal', label: localize('chipOSSoloArtifactToolMenu.terminal', "Terminal") },
			{ kind: 'browser', label: localize('chipOSSoloArtifactToolMenu.browser', "Browser") },
			{ kind: 'changes', label: localize('chipOSSoloArtifactToolMenu.changes', "Changes") },
		];
		const actions = toolDefinitions
			.filter(action => !openKinds.has(action.kind))
			.map(action => createAction(action.kind, action.label));
		if (!actions.length) {
			return;
		}

		this.contextMenuService.showContextMenu({
			getAnchor: () => anchor,
			anchorAlignment: AnchorAlignment.RIGHT,
			layer: 10,
			getActions: () => actions,
			onHide: () => dispose(actions),
		});
	}

	private resetSoloArtifactLayout(root: HTMLElement): void {
		this.soloArtifactEditorActive.set(false);
		this.soloArtifactToolVisible = false;
		this.soloArtifactBottomPanelVisible = false;
		this.soloArtifactRightSideBarVisible = false;
		this.activeSoloArtifactNativeToolKind = undefined;
		this.clearPendingSoloArtifactToolEditor();
		root.classList.remove('chipos-solo-artifact-tool-visible', 'chipos-solo-artifact-editor-visible', 'chipos-solo-artifact-browser-visible', 'chipos-solo-artifact-bottom-panel-visible', 'chipos-solo-artifact-side-bar-visible', 'chipos-solo-artifact-terminal-visible');
		root.style.removeProperty('--chipos-solo-artifact-width');
		root.style.removeProperty('--chipos-solo-artifact-bar-height');
		root.style.removeProperty('--chipos-solo-artifact-side-bar-width');
		root.style.removeProperty('--chipos-solo-artifact-bottom-panel-height');
		root.style.removeProperty('--chipos-solo-artifact-status-bar-height');
	}

	private clearPendingSoloArtifactToolEditor(): void {
		this.pendingSoloArtifactToolKind = undefined;
		this.pendingSoloArtifactToolPreviousEditor = undefined;
	}

	private getSoloArtifactEditorGroupTarget(): IEditorGroup {
		const mainPart = this.editorGroupsService.mainPart;
		return (this.soloIdeActiveEditorGroup && mainPart.getGroup(this.soloIdeActiveEditorGroup.id))
			?? mainPart.activeGroup;
	}

	private rememberSoloArtifactToolEditor(kind: ChipOSSoloArtifactEditorToolKind, editor: EditorInput): void {
		const group = this.soloArtifactEditorGroups.getGroup(kind);
		if (group?.contains(editor)) {
			// Browser and file commands open previews by default. SOLO's `+` means
			// add an item to this tool container, so pin every captured input before
			// the next New command can replace the preview slot.
			group.pinEditor(editor);
		}
		let editors = this.soloArtifactToolEditorSets.get(kind);
		if (!editors) {
			editors = new Set<EditorInput>();
			this.soloArtifactToolEditorSets.set(kind, editors);
		}
		editors.add(editor);
		this.soloArtifactToolEditors.set(kind, editor);
	}

	private syncSoloArtifactEditorGroupState(): void {
		if (!this.inlineSoloMode.get()) {
			return;
		}
		const activeKind = this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser'
			? this.activeSoloArtifactNativeToolKind
			: undefined;
		void this.commandService.executeCommand(CHIPOS_SOLO_ARTIFACT_EDITOR_GROUP_STATE_COMMAND_ID, {
			activeKind,
			groups: this.soloArtifactEditorGroups.getStates(),
			replaceEditorGroups: true,
		});
	}

	private ensureSoloArtifactToolGroup(kind: ChipOSSoloArtifactMainEditorToolKind): IEditorGroup {
		return this.soloArtifactEditorGroups.ensureGroup(kind);
	}

	private releaseSoloArtifactToolGroups(): void {
		const mainPart = this.editorGroupsService.mainPart;
		const originalGroup = (this.soloIdeActiveEditorGroup && mainPart.getGroup(this.soloIdeActiveEditorGroup.id))
			?? mainPart.activeGroup;
		mainPart.activateGroup(originalGroup);
		this.soloArtifactEditorGroups.releaseAll(true);

		if (this.soloIdeEditorLayout) {
			mainPart.applyLayout(this.soloIdeEditorLayout);
		}
		const restoredOriginalGroup = mainPart.getGroup(originalGroup.id);
		if (restoredOriginalGroup) {
			mainPart.activateGroup(restoredOriginalGroup);
			if (this.soloIdeEditorGroupWasMaximized) {
				mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, restoredOriginalGroup);
			}
		}
		this.soloIdeActiveEditorGroup = undefined;
		this.soloIdeEditorLayout = undefined;
		this.soloIdeEditorGroupWasMaximized = false;
	}

	private captureSoloArtifactToolEditor(): void {
		if (!this.soloArtifactToolVisible || !this.isSoloLayoutActive(mainWindow.document.documentElement) || this.soloArtifactEditorGroups.isReconciling) {
			return;
		}

		const pendingKind = this.pendingSoloArtifactToolKind;
		const editor = this.editorService.activeEditor;
		if (!editor || editor.isDisposed()) {
			return;
		}
		if (pendingKind && editor !== this.pendingSoloArtifactToolPreviousEditor) {
			this.clearPendingSoloArtifactToolEditor();
			const targetGroup = this.soloArtifactEditorGroups.getGroup(pendingKind);
			const liveTargetGroup = targetGroup && this.editorGroupsService.mainPart.getGroup(targetGroup.id);
			const sourceGroup = this.editorGroupsService.mainPart.groups.find(group => group.contains(editor));
			if (liveTargetGroup && sourceGroup) {
				if (sourceGroup.id !== liveTargetGroup.id) {
					sourceGroup.moveEditor(editor, liveTargetGroup, { pinned: true });
				}
				if (liveTargetGroup.contains(editor)) {
					this.editorGroupsService.mainPart.activateGroup(liveTargetGroup);
					this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, liveTargetGroup);
					this.activeSoloArtifactNativeToolKind = pendingKind;
					this.rememberSoloArtifactToolEditor(pendingKind, editor);
					this.applySoloArtifactLayout();
				}
			}
			return;
		}

		if (!pendingKind && this.activeSoloArtifactNativeToolKind === 'files') {
			const kind = this.activeSoloArtifactNativeToolKind;
			const targetGroup = this.soloArtifactEditorGroups.getGroup(kind);
			const liveTargetGroup = targetGroup && this.editorGroupsService.mainPart.getGroup(targetGroup.id);
			const sourceGroup = this.editorGroupsService.mainPart.groups.find(group => group.contains(editor));
			if (liveTargetGroup && sourceGroup) {
				if (sourceGroup.id !== liveTargetGroup.id) {
					sourceGroup.moveEditor(editor, liveTargetGroup, { pinned: true });
				}
				if (liveTargetGroup.contains(editor)) {
					this.editorGroupsService.mainPart.activateGroup(liveTargetGroup);
					this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, liveTargetGroup);
					this.rememberSoloArtifactToolEditor(kind, editor);
				}
			}
		}
	}

	private async createSoloArtifactToolEditor(kind: ChipOSSoloArtifactEditorToolKind): Promise<void> {
		if (kind === 'browser') {
			await this.soloArtifactEditorGroups.openNew(kind);
			return;
		}

		const group = this.ensureSoloArtifactToolGroup(kind);
		this.pendingSoloArtifactToolKind = kind;
		this.pendingSoloArtifactToolPreviousEditor = group.activeEditor ?? undefined;

		// Quick Open returns before the user chooses a file, so the pending
		// listener remains armed until the selection changes the active editor.
		await this.commandService.executeCommand(QUICK_OPEN_COMMAND_ID);
		this.captureSoloArtifactToolEditor();
	}

	private async activateSoloArtifactToolEditor(kind: ChipOSSoloArtifactEditorToolKind, itemId?: string, requestSerial = this.soloArtifactToolRequestSerial): Promise<void> {
		this.clearPendingSoloArtifactToolEditor();
		// Publish the selection before activating its editor group. Group activation
		// fires onDidActiveEditorChange synchronously; leaving the previous `files`
		// selection in place would classify and move the Browser input as a file.
		this.activeSoloArtifactNativeToolKind = kind;
		this.soloArtifactToolVisible = true;
		const group = this.ensureSoloArtifactToolGroup(kind);
		let editor = itemId ? this.soloArtifactEditorGroups.getEditor(kind, itemId) : undefined;
		editor ??= this.soloArtifactToolEditors.get(kind);
		const trackedEditors = this.soloArtifactToolEditorSets.get(kind);
		if (editor && (editor.isDisposed() || !group.contains(editor))) {
			if (editor.isDisposed()) {
				trackedEditors?.delete(editor);
			}
			editor = undefined;
		}
		if (!editor && trackedEditors) {
			for (const candidate of Array.from(trackedEditors).reverse()) {
				if (candidate.isDisposed()) {
					trackedEditors.delete(candidate);
				} else if (!editor && group.contains(candidate)) {
					editor = candidate;
				}
			}
		}
		if (!editor) {
			this.soloArtifactToolEditors.delete(kind);
			// This is a dedicated, empty group, so it is safe to reveal. Files can
			// receive a later showTextDocument call; Browser remains an empty pure
			// Browser viewport until its New action creates a page.
			this.applySoloArtifactLayout();
			this.layoutService.focusPart(Parts.EDITOR_PART, mainWindow);
			return;
		}

		this.rememberSoloArtifactToolEditor(kind, editor);
		this.applySoloArtifactLayout();
		await group.openEditor(editor, { pinned: true });
		if (requestSerial === this.soloArtifactToolRequestSerial && this.activeSoloArtifactNativeToolKind === kind) {
			this.layoutService.focusPart(Parts.EDITOR_PART, mainWindow);
		} else {
			this.restoreCurrentSoloArtifactNativeToolFocus();
		}
	}

	private restoreCurrentSoloArtifactNativeToolFocus(): void {
		const kind = this.activeSoloArtifactNativeToolKind;
		if (!this.soloArtifactToolVisible || !kind) {
			return;
		}
		if (kind === 'terminal') {
			this.layoutService.focusPart(Parts.PANEL_PART, mainWindow);
			return;
		}
		const group = this.soloArtifactEditorGroups.getGroup(kind);
		if (group) {
			this.editorGroupsService.mainPart.activateGroup(group);
			this.editorGroupsService.mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, group);
			this.layoutService.focusPart(Parts.EDITOR_PART, mainWindow);
		}
	}

	private async runSoloArtifactTool(options?: IChipOSSoloArtifactToolCommandArgs): Promise<void> {
		const requestSerial = ++this.soloArtifactToolRequestSerial;
		const root = mainWindow.document.documentElement;
		const kind = options?.kind;
		const action = options?.action;
		if (!this.isSoloLayoutActive(root) || (kind !== 'files' && kind !== 'terminal' && kind !== 'browser' && kind !== 'changes')) {
			return;
		}
		if (action === 'close') {
			if (kind === 'files' || kind === 'browser') {
				this.soloArtifactEditorGroups.release(kind, true);
			}
			if (this.activeSoloArtifactNativeToolKind === kind) {
				this.soloArtifactToolVisible = false;
				this.activeSoloArtifactNativeToolKind = undefined;
				this.clearPendingSoloArtifactToolEditor();
				this.applySoloArtifactLayout();
			} else {
				// mergeGroup() restores the underlying IDE split arrangement. If a
				// neighbor became active first, immediately reassert its maximized SOLO
				// projection so closing one tool cannot expose those storage groups.
				this.restoreCurrentSoloArtifactNativeToolFocus();
			}
			this.syncSoloArtifactEditorGroupState();
			return;
		}
		if (action === 'closeItem') {
			if ((kind === 'files' || kind === 'browser') && typeof options?.item === 'string') {
				const group = this.soloArtifactEditorGroups.getGroup(kind);
				const editor = this.soloArtifactEditorGroups.getEditor(kind, options.item);
				if (group && editor) {
					await group.closeEditor(editor);
					if (requestSerial === this.soloArtifactToolRequestSerial) {
						this.restoreCurrentSoloArtifactNativeToolFocus();
						this.syncSoloArtifactEditorGroupState();
					}
				}
			}
			return;
		}
		if (kind === 'changes') {
			// Changes remains owned by the ChipOS surface. Until it has its own
			// native editor input, never reveal Explorer or the bottom Panel for it.
			this.soloArtifactToolVisible = false;
			this.activeSoloArtifactNativeToolKind = undefined;
			this.clearPendingSoloArtifactToolEditor();
			this.applySoloArtifactLayout();
			return;
		}

		if (action === 'hide' || (action === 'toggle' && this.soloArtifactToolVisible && this.activeSoloArtifactNativeToolKind === kind)) {
			this.soloArtifactToolVisible = false;
			this.activeSoloArtifactNativeToolKind = undefined;
			this.clearPendingSoloArtifactToolEditor();
			this.applySoloArtifactLayout();
			return;
		}
		if (kind === 'terminal') {
			this.soloArtifactParts.markUsed(kind);
			this.activeSoloArtifactNativeToolKind = kind;
			this.soloArtifactToolVisible = true;
			this.applySoloArtifactLayout();
			await this.commandService.executeCommand(action === 'new' ? NEW_TERMINAL_COMMAND_ID : FOCUS_TERMINAL_COMMAND_ID);
			if (requestSerial === this.soloArtifactToolRequestSerial && this.activeSoloArtifactNativeToolKind === kind) {
				this.applySoloArtifactLayout();
				this.layoutService.focusPart(Parts.PANEL_PART, mainWindow);
			}
			return;
		}

		if (action === 'new') {
			// Closing the Browser tool releases its temporary group back to the IDE,
			// but intentionally preserves its pages. Re-adding the tool restores that
			// container; the item-row New action still creates a page while its group
			// is already registered.
			if (kind === 'browser' && !this.soloArtifactEditorGroups.getGroup(kind) && this.soloArtifactEditorGroups.hasEditors(kind)) {
				await this.activateSoloArtifactToolEditor(kind, undefined, requestSerial);
				return;
			}
			// Switch to the dedicated group before revealing the host. This keeps
			// same-kind New operations stable and cannot expose an IDE editor.
			this.activeSoloArtifactNativeToolKind = kind;
			this.soloArtifactToolVisible = true;
			this.ensureSoloArtifactToolGroup(kind);
			this.applySoloArtifactLayout();
			try {
				await this.createSoloArtifactToolEditor(kind);
				if (requestSerial === this.soloArtifactToolRequestSerial && this.activeSoloArtifactNativeToolKind === kind) {
					this.applySoloArtifactLayout();
				}
			} catch (error) {
				if (requestSerial === this.soloArtifactToolRequestSerial) {
					this.activeSoloArtifactNativeToolKind = undefined;
					this.soloArtifactToolVisible = false;
					this.clearPendingSoloArtifactToolEditor();
					this.applySoloArtifactLayout();
				}
				throw error;
			}
			return;
		}

		await this.activateSoloArtifactToolEditor(kind, options?.item, requestSerial);
	}

	private captureSoloIdeConfiguration(): void {
		this.sideBarLocationMemoryBeforeSolo = this.configurationService.inspect<string>(SIDEBAR_POSITION_CONFIGURATION_KEY).memoryValue;
		this.activityBarLocationMemoryBeforeSolo = this.configurationService.inspect<ActivityBarPosition>(LayoutSettings.ACTIVITY_BAR_LOCATION).memoryValue;
		this.statusBarVisibilityMemoryBeforeSolo = this.configurationService.inspect<boolean>(STATUS_BAR_VISIBILITY_CONFIGURATION_KEY).memoryValue;
		this.terminalTabsEnabledMemoryBeforeSolo = this.configurationService.inspect<boolean>(TERMINAL_TABS_ENABLED_CONFIGURATION_KEY).memoryValue;
		this.panelPositionBeforeSolo = this.layoutService.getPanelPosition();
		this.panelAlignmentBeforeSolo = this.layoutService.getPanelAlignment();
	}

	private async applySoloIdeConfiguration(): Promise<void> {
		await this.configurationService.updateValue(SIDEBAR_POSITION_CONFIGURATION_KEY, 'right', ConfigurationTarget.MEMORY);
		await this.configurationService.updateValue(LayoutSettings.ACTIVITY_BAR_LOCATION, ActivityBarPosition.TOP, ConfigurationTarget.MEMORY);
		// Keep the native Part mounted so Editor can place it inside Artifact Main.
		// CSS keeps it out of every other SOLO tool and surface.
		await this.configurationService.updateValue(STATUS_BAR_VISIBILITY_CONFIGURATION_KEY, true, ConfigurationTarget.MEMORY);
		// Artifact Bar and the native terminal dropdown already provide switching
		// affordances. Remove the duplicate side list so the terminal viewport can
		// consume the complete Artifact width while SOLO is active.
		await this.configurationService.updateValue(TERMINAL_TABS_ENABLED_CONFIGURATION_KEY, false, ConfigurationTarget.MEMORY);
		if (this.layoutService.getPanelPosition() !== Position.BOTTOM) {
			this.layoutService.setPanelPosition(Position.BOTTOM);
			this.layoutService.setPartHidden(true, Parts.PANEL_PART);
		}
		if (this.layoutService.getPanelAlignment() !== 'center') {
			this.layoutService.setPanelAlignment('center');
			this.layoutService.setPartHidden(true, Parts.PANEL_PART);
		}
	}

	private async restoreSoloIdeConfiguration(): Promise<void> {
		const showPanelInIde = this.shouldShowPanelInIde();
		await this.configurationService.updateValue(SIDEBAR_POSITION_CONFIGURATION_KEY, this.sideBarLocationMemoryBeforeSolo, ConfigurationTarget.MEMORY);
		await this.configurationService.updateValue(LayoutSettings.ACTIVITY_BAR_LOCATION, this.activityBarLocationMemoryBeforeSolo, ConfigurationTarget.MEMORY);
		await this.configurationService.updateValue(STATUS_BAR_VISIBILITY_CONFIGURATION_KEY, this.statusBarVisibilityMemoryBeforeSolo, ConfigurationTarget.MEMORY);
		await this.configurationService.updateValue(TERMINAL_TABS_ENABLED_CONFIGURATION_KEY, this.terminalTabsEnabledMemoryBeforeSolo, ConfigurationTarget.MEMORY);
		if (this.layoutService.getPanelPosition() !== this.panelPositionBeforeSolo) {
			this.layoutService.setPanelPosition(this.panelPositionBeforeSolo);
			this.layoutService.setPartHidden(!showPanelInIde, Parts.PANEL_PART);
		}
		if (this.layoutService.getPanelAlignment() !== this.panelAlignmentBeforeSolo) {
			this.layoutService.setPanelAlignment(this.panelAlignmentBeforeSolo);
			this.layoutService.setPartHidden(!showPanelInIde, Parts.PANEL_PART);
		}
		this.sideBarLocationMemoryBeforeSolo = undefined;
		this.activityBarLocationMemoryBeforeSolo = undefined;
		this.statusBarVisibilityMemoryBeforeSolo = undefined;
		this.terminalTabsEnabledMemoryBeforeSolo = undefined;
	}

	private async ensureIdeSideBarOrder(): Promise<void> {
		if (this.layoutService.getSideBarPosition() !== Position.LEFT) {
			await this.commandService.executeCommand('workbench.action.moveSideBarLeft');
		}
	}

	private async ensureIdeStatusBarVisible(): Promise<void> {
		if (!this.inlineSoloMode.get() && !this.layoutService.isVisible(Parts.STATUSBAR_PART, mainWindow)) {
			await this.configurationService.updateValue(STATUS_BAR_VISIBILITY_CONFIGURATION_KEY, true, ConfigurationTarget.MEMORY);
		}
	}

	private createPanelVisibilityGuard(): DisposableStore {
		const guard = new DisposableStore();
		if (this.shouldShowPanelInIde()) {
			return guard;
		}

		let restoring = false;
		guard.add(this.layoutService.onDidChangePartVisibility(({ partId, visible }) => {
			if (!restoring && partId === Parts.PANEL_PART && visible) {
				restoring = true;
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				restoring = false;
			}
		}));
		return guard;
	}

	private async waitForStableIdeLayout(): Promise<void> {
		for (let frame = 0; frame < 2; frame++) {
			await this.waitForPaint();
			if (!this.shouldShowPanelInIde() && this.layoutService.isVisible(Parts.PANEL_PART)) {
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				this.layoutService.layout();
			}
		}
	}

	private shouldShowPanelInIde(): boolean {
		return this.soloArtifactParts.shouldRestorePartVisible(Parts.PANEL_PART, this.panelWasVisible);
	}

	private async waitForPaint(): Promise<void> {
		await Promise.race([
			new Promise<void>(resolve => mainWindow.requestAnimationFrame(() => resolve())),
			new Promise<void>(resolve => mainWindow.setTimeout(resolve, 50)),
		]);
	}

	private async closeSoloQuickInputLayers(): Promise<void> {
		// Browser URL input can reveal another picker immediately after the first
		// one is cancelled. Drain the small Quick Input stack across animation
		// frames so both current and legacy no-URL Browser tabs settle cleanly.
		for (let attempt = 0; attempt < 3; attempt++) {
			if (this.quickInputService.currentQuickInput) {
				await this.quickInputService.cancel(QuickInputHideReason.Gesture);
			}
			await new Promise<void>(resolve => mainWindow.requestAnimationFrame(() => resolve()));
		}
	}

	private getNativeTransitionParts(): IChipOSSoloNativePart[] {
		const parts: IChipOSSoloNativePart[] = [];
		for (const [part, direction] of [
			[Parts.TITLEBAR_PART, 'up'],
			[Parts.STATUSBAR_PART, 'down'],
			[Parts.ACTIVITYBAR_PART, 'left'],
			[Parts.SIDEBAR_PART, 'left'],
			[Parts.EDITOR_PART, 'left'],
			[Parts.PANEL_PART, 'left'],
		] as const) {
			const element = this.layoutService.getContainer(mainWindow, part);
			if (element) {
				parts.push({ direction, element });
			}
		}
		return parts;
	}

	private async toggleInlineSoloMode(options?: IChipOSSoloTransitionOptions): Promise<void> {
		if (this.transitioning) {
			return;
		}

		this.transitioning = true;
		const enteringSolo = !this.inlineSoloMode.get();
		const activeEditorKindBeforeSolo = enteringSolo && this.editorService.activeEditor
			? this.soloArtifactEditorGroups.getKind(this.editorService.activeEditor)
			: undefined;
		const root = mainWindow.document.documentElement;
		const targetMode = enteringSolo ? 'solo' : 'ide';
		const showPanelInIde = !enteringSolo && this.shouldShowPanelInIde();
		// SOLO's terminal and the IDE bottom Panel are the same native Part. When
		// the remembered IDE target has no Panel, suppress that shared element in
		// the click's event turn, before any Quick Input cleanup yields a frame.
		// The fixed Webview can then animate away without terminal pixels leaking
		// into the already-restored IDE underneath it.
		root.classList.toggle('chipos-ide-panel-target-hidden', !enteringSolo && !showPanelInIde);
		const transitionId = `chipos-surface-${++this.transitionSerial}`;
		let hostHandle = this.layoutService.getContainer(mainWindow, Parts.AUXILIARYBAR_PART)
			? this.soloHostTransition.findHost(this.layoutService.getContainer(mainWindow, Parts.AUXILIARYBAR_PART)!)
			: undefined;
		let ideTargetBounds: IChipOSSoloHostBounds | undefined;
		let panelGuard: DisposableStore | undefined;
		let committed = false;
		const reduceMotion = this.soloHostTransition.isMotionReduced();
		const sendSurfacePhase = (phase: 'prepare' | 'animate' | 'commit', conversationBounds?: IChipOSSoloHostBounds, startTime?: number) => this.commandService.executeCommand('chipos.setSurfaceMode', {
			conversationBounds,
			conversationWidth: Math.max(1, this.soloConversationWidth),
			duration: CHIPOS_SOLO_TRANSITION_DURATION,
			mode: targetMode,
			phase,
			reduceMotion,
			startTime,
			transitionId,
			viewportHeight: Math.max(1, mainWindow.innerHeight),
			viewportWidth: Math.max(1, mainWindow.innerWidth),
		});

		try {
			if (enteringSolo) {
				this.soloArtifactParts.beginProjection();
				// Capture the untouched IDE before focusing the already-mounted Webview;
				// focus commands are allowed to reveal their owning Workbench Part.
				this.activityBarWasVisible = this.layoutService.isVisible(Parts.ACTIVITYBAR_PART);
				this.sideBarWasVisible = this.layoutService.isVisible(Parts.SIDEBAR_PART);
				this.editorWasVisible = this.layoutService.isVisible(Parts.EDITOR_PART, mainWindow);
				const panelContainer = this.layoutService.getContainer(mainWindow, Parts.PANEL_PART);
				const panelRect = panelContainer?.getBoundingClientRect();
				this.panelWasVisible = this.layoutService.isVisible(Parts.PANEL_PART)
					&& !!panelContainer
					&& !!panelRect
					&& panelRect.width > 0
					&& panelRect.height > 0
					&& mainWindow.getComputedStyle(panelContainer).display !== 'none';
				this.sideBarSizeBeforeSolo = this.layoutService.getSize(Parts.SIDEBAR_PART);
				this.editorSizeBeforeSolo = this.layoutService.getSize(Parts.EDITOR_PART);
				this.auxiliaryBarSizeBeforeSolo = this.layoutService.getSize(Parts.AUXILIARYBAR_PART);
				this.panelSizeBeforeSolo = this.layoutService.getSize(Parts.PANEL_PART);
				const mainEditorPart = this.editorGroupsService.mainPart;
				this.soloIdeActiveEditorGroup = mainEditorPart.activeGroup;
				this.soloIdeEditorLayout = mainEditorPart.getLayout();
				this.soloIdeEditorGroupWasMaximized = mainEditorPart.hasMaximizedGroup();
				this.captureSoloIdeConfiguration();
				await this.closeSoloQuickInputLayers();
				await this.commandService.executeCommand('chipos.chatView.focus');
			} else {
				this.applySoloArtifactLayoutSnapshot(options?.soloLayout);
				this.captureSoloArtifactLayoutSnapshot();
				await this.closeSoloQuickInputLayers();
			}

			const agentSurface = this.layoutService.getContainer(mainWindow, Parts.AUXILIARYBAR_PART);
			hostHandle = agentSurface ? this.soloHostTransition.findHost(agentSurface) : hostHandle;
			const viewportBounds = this.soloHostTransition.getViewportBounds();

			if (enteringSolo) {
				const sourceBounds = hostHandle ? this.soloHostTransition.getAnchorBounds(hostHandle) : viewportBounds;
				this.soloConversationWidth = Math.round(sourceBounds.width || this.auxiliaryBarSizeBeforeSolo.width);
				if (hostHandle) {
					this.soloHostTransition.stage(hostHandle, sourceBounds);
				}
				this.soloHostTransition.prepareNativeParts(this.getNativeTransitionParts(), true);
				await sendSurfacePhase('prepare', sourceBounds);
				if (hostHandle) {
					this.soloHostTransition.reveal(hostHandle);
				}
				const startTime = reduceMotion ? undefined : Date.now() + CHIPOS_SOLO_TRANSITION_START_DELAY;
				await Promise.all([
					sendSurfacePhase('animate', sourceBounds, startTime),
					this.soloHostTransition.playNativeParts(startTime),
				]);

				// The fixed Webview now covers the window. Commit native Workbench
				// state atomically underneath it; no intermediate grid can be painted.
				this.applySoloArtifactLayoutSnapshot(options?.soloLayout);
				await this.applySoloIdeConfiguration();
				if (this.layoutService.isAuxiliaryBarMaximized()) {
					this.layoutService.setAuxiliaryBarMaximized(false);
				}
				this.layoutService.setPartHidden(false, Parts.EDITOR_PART);
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				this.layoutService.setPartHidden(true, Parts.SIDEBAR_PART);
				if (this.activityBarWasVisible) {
					this.layoutService.setPartHidden(true, Parts.ACTIVITYBAR_PART);
				}
				this.inlineSoloMode.set(true);
				root.classList.add('chipos-solo-mode');
				this.layoutService.setSize(Parts.AUXILIARYBAR_PART, {
					width: mainWindow.innerWidth,
					height: this.layoutService.getSize(Parts.AUXILIARYBAR_PART).height,
				});
				this.layoutService.layout();
				const groupedKinds = this.soloArtifactEditorGroups.groupExistingEditors();
				const savedEditorKind = this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser'
					? this.activeSoloArtifactNativeToolKind
					: undefined;
				const preferredEditorKind = (activeEditorKindBeforeSolo === 'files' || activeEditorKindBeforeSolo === 'browser') && groupedKinds.has(activeEditorKindBeforeSolo)
					? activeEditorKindBeforeSolo
					: savedEditorKind && groupedKinds.has(savedEditorKind)
						? savedEditorKind
						: undefined;
				if (preferredEditorKind) {
					this.activeSoloArtifactNativeToolKind = preferredEditorKind;
					this.soloArtifactToolVisible = true;
				}
				this.syncSoloArtifactEditorGroupState();
				await this.restoreSoloArtifactTool();
				this.syncSoloArtifactEditorGroupState();
			} else {
				if (hostHandle) {
					this.soloHostTransition.stage(hostHandle);
				}
				panelGuard = this.createPanelVisibilityGuard();
				if (this.layoutService.isAuxiliaryBarMaximized()) {
					this.layoutService.setAuxiliaryBarMaximized(false);
				}
				await this.restoreSoloIdeConfiguration();
				await this.ensureIdeSideBarOrder();

				// Keep the outgoing SOLO presentation fixed through asynchronous
				// configuration work. Commit the IDE grid and arm its paused first
				// keyframe in one task so no target-layout frame can flash first.
				this.resetSoloArtifactLayout(root);
				this.releaseSoloArtifactToolGroups();
				this.layoutService.setPartHidden(!this.editorWasVisible, Parts.EDITOR_PART);
				this.layoutService.setPartHidden(!this.sideBarWasVisible, Parts.SIDEBAR_PART);
				this.layoutService.setPartHidden(!showPanelInIde, Parts.PANEL_PART);
				if (showPanelInIde && this.panelSizeBeforeSolo.width > 0 && this.panelSizeBeforeSolo.height > 0) {
					this.layoutService.setSize(Parts.PANEL_PART, this.panelSizeBeforeSolo);
				}
				if (this.editorWasVisible && this.editorSizeBeforeSolo.width > 0) {
					this.layoutService.setSize(Parts.EDITOR_PART, this.editorSizeBeforeSolo);
				}
				if (this.sideBarWasVisible && this.sideBarSizeBeforeSolo.width > 0) {
					this.layoutService.setSize(Parts.SIDEBAR_PART, this.sideBarSizeBeforeSolo);
				}
				if (this.auxiliaryBarSizeBeforeSolo.width > 0) {
					this.layoutService.setSize(Parts.AUXILIARYBAR_PART, this.auxiliaryBarSizeBeforeSolo);
				}
				if (this.activityBarWasVisible) {
					this.layoutService.setPartHidden(false, Parts.ACTIVITYBAR_PART);
				}
				this.inlineSoloMode.set(false);
				root.classList.remove('chipos-solo-mode');
				this.layoutService.layout();
				this.soloHostTransition.prepareNativeParts(this.getNativeTransitionParts(), false);
				await this.waitForStableIdeLayout();

				ideTargetBounds = hostHandle ? this.soloHostTransition.getAnchorBounds(hostHandle) : viewportBounds;
				await sendSurfacePhase('prepare', ideTargetBounds);
				if (hostHandle) {
					this.soloHostTransition.reveal(hostHandle);
				}
				const startTime = reduceMotion ? undefined : Date.now() + CHIPOS_SOLO_TRANSITION_START_DELAY;
				await Promise.all([
					sendSurfacePhase('animate', ideTargetBounds, startTime),
					this.soloHostTransition.playNativeParts(startTime),
				]);
			}

			await sendSurfacePhase('commit', ideTargetBounds);
			if (!enteringSolo && hostHandle && ideTargetBounds) {
				// The Webview has already committed its IDE layout at target size.
				// Docking now changes only host ownership, not visible content flow.
				this.soloHostTransition.dock(hostHandle, ideTargetBounds);
				await this.waitForPaint();
				await this.waitForPaint();
			}
			committed = true;
		} finally {
			if (!committed) {
				// Timeouts and cancelled iframe animations still converge to the actual
				// Workbench state instead of leaving transforms or a half-switched body.
				await this.commandService.executeCommand('chipos.setSurfaceMode', {
					conversationWidth: Math.max(1, this.soloConversationWidth),
					mode: this.inlineSoloMode.get() ? 'solo' : 'ide',
					phase: 'commit',
					transitionId,
					viewportWidth: Math.max(1, mainWindow.innerWidth),
				});
			}
			if (hostHandle) {
				this.soloHostTransition.release(hostHandle, this.inlineSoloMode.get() === true);
			} else {
				this.soloHostTransition.cancel();
			}
			if (!enteringSolo && this.inlineSoloMode.get() === false && !showPanelInIde) {
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				this.layoutService.layout();
				await this.waitForStableIdeLayout();
			}
			panelGuard?.dispose();
			root.classList.remove('chipos-ide-panel-target-hidden');
			this.transitioning = false;
		}
	}
}
