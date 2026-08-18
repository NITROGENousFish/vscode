/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/chipOSSoloWorkbench.css';
import { Dimension } from '../../../../../base/browser/dom.js';
import { AnchorAlignment } from '../../../../../base/browser/ui/contextview/contextview.js';
import { mainWindow } from '../../../../../base/browser/window.js';
import { Action } from '../../../../../base/common/actions.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../../base/common/errors.js';
import { Disposable, DisposableStore, dispose } from '../../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IContextKey, IContextKeyService, RawContextKey } from '../../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../../platform/contextview/browser/contextView.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { IProductService } from '../../../../../platform/product/common/productService.js';
import { IQuickInputService, QuickInputHideReason } from '../../../../../platform/quickinput/common/quickInput.js';
import { WORKBENCH_MENU_MOTION_CLASS, workbenchMenuCloseAnimation } from '../../../../browser/actions/menuMotion.js';
import { PaneComposite } from '../../../../browser/panecomposite.js';
import { IWorkbenchContribution } from '../../../../common/contributions.js';
import { GroupModelChangeKind } from '../../../../common/editor.js';
import { ViewContainerLocation } from '../../../../common/views.js';
import { IEditorGroupsService, IEditorPart } from '../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { ActivityBarPosition, IWorkbenchLayoutService, LayoutSettings, PanelAlignment, Parts, Position } from '../../../../services/layout/browser/layoutService.js';
import { ILifecycleService } from '../../../../services/lifecycle/common/lifecycle.js';
import { IPaneCompositePartService } from '../../../../services/panecomposite/browser/panecomposite.js';
import { ChipOSSoloArtifactEditorGroupController, ChipOSSoloArtifactEditorKind } from './artifact/chipOSSoloArtifactEditorGroups.js';
import { ChipOSSoloArtifactPanelModel, ChipOSSoloArtifactNativeToolKind, ChipOSSoloArtifactToolKind, IChipOSSoloArtifactMainBounds, IChipOSSoloArtifactStateArgs, isChipOSSoloArtifactNativeToolKind } from './artifact/chipOSSoloArtifactPanelModel.js';
import { ChipOSSoloArtifactPartRegistry } from './artifact/chipOSSoloArtifactPartRegistry.js';
import { CHIPOS_SOLO_TRANSITION_DURATION, ChipOSSoloHostTransition, IChipOSSoloHostBounds, IChipOSSoloNativePart } from './chipOSSoloHostTransition.js';

const CHIPOS_TOGGLE_INLINE_SOLO_COMMAND_ID = 'workbench.action.chipos.toggleInlineSolo';
const CHIPOS_GET_TITLE_BAR_LAYOUT_COMMAND_ID = 'workbench.action.chipos.getTitleBarLayout';
const CHIPOS_CLASSIC_PART_TITLE_HEIGHT = 35;
const CHIPOS_MODERN_PART_TITLE_HEIGHT = 32;
// Give the extension-host relay enough lead time to arm the Webview animation
// so its first frame lands with the native Workbench Parts.
const CHIPOS_SOLO_TRANSITION_START_DELAY = 48;
const CHIPOS_SOLO_ARTIFACT_STATE_COMMAND_ID = 'workbench.action.chipos.soloArtifactState';
const CHIPOS_SOLO_ARTIFACT_TOOL_MENU_COMMAND_ID = 'workbench.action.chipos.soloArtifactToolMenu';
const CHIPOS_SOLO_ARTIFACT_EDITOR_STATE_COMMAND_ID = 'chipos.soloArtifactEditorState';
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
export const ChipOSSoloArtifactBrowserContext = new RawContextKey<boolean>('chiposSoloArtifactBrowserActive', false);

interface IChipOSSoloArtifactToolCommandArgs {
	readonly kind?: ChipOSSoloArtifactToolKind;
	readonly action?: string;
}

interface IChipOSSoloArtifactEditorPartLayout {
	layout(width: number, height: number, top: number, left: number): void;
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
	readonly bottomPanelVisible: boolean;
	readonly mainBounds?: IChipOSSoloArtifactMainBounds;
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
	private readonly soloArtifactBrowserActive: IContextKey<boolean>;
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
	private soloArtifactMainBounds: IChipOSSoloArtifactMainBounds | undefined;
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
	private readonly soloArtifactEditorGroups: ChipOSSoloArtifactEditorGroupController;
	private readonly soloArtifactPanelModel = new ChipOSSoloArtifactPanelModel();
	private readonly soloArtifactParts: ChipOSSoloArtifactPartRegistry;
	private activeSoloArtifactNativeToolKind: ChipOSSoloArtifactNativeToolKind | undefined;
	private readonly soloHostTransition: ChipOSSoloHostTransition;
	private transitionSerial = 0;
	private soloArtifactToolRequestSerial = 0;
	private soloArtifactLayoutTopology = '';
	private soloArtifactLayoutGeometry = '';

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
		this.soloArtifactBrowserActive = ChipOSSoloArtifactBrowserContext.bindTo(contextKeyService);
		this.soloArtifactEditorGroups = this._register(new ChipOSSoloArtifactEditorGroupController(this.editorGroupsService, this.editorService));
		this.soloArtifactParts = this._register(new ChipOSSoloArtifactPartRegistry());
		this._register(this.soloArtifactParts.register({
			kind: 'terminal',
			part: Parts.PANEL_PART,
			revealInIdeAfterUse: true,
		}));

		if (productService.chipOSWelcome) {
			this._register(CommandsRegistry.registerCommand(CHIPOS_TOGGLE_INLINE_SOLO_COMMAND_ID, async (_accessor, options?: IChipOSSoloTransitionOptions) => this.toggleInlineSoloMode(options)));
			this._register(CommandsRegistry.registerCommand(CHIPOS_GET_TITLE_BAR_LAYOUT_COMMAND_ID, _accessor => this.getTitleBarLayout()));
			this._register(CommandsRegistry.registerCommand(CHIPOS_SOLO_ARTIFACT_STATE_COMMAND_ID, async (_accessor, options?: IChipOSSoloArtifactStateArgs) => this.updateSoloArtifactState(options)));
			this._register(CommandsRegistry.registerCommand(CHIPOS_SOLO_ARTIFACT_TOOL_MENU_COMMAND_ID, (_accessor, options?: IChipOSSoloArtifactToolMenuArgs) => this.showSoloArtifactToolMenu(options)));
			this._register(this.editorService.onDidActiveEditorChange(() => {
				const editor = this.editorService.activeEditor;
				if (this.inlineSoloMode.get() && editor && !this.soloArtifactEditorGroups.isReconciling) {
					const kind = this.soloArtifactEditorGroups.getKind(editor);
					const group = this.soloArtifactEditorGroups.getGroup(kind);
					// Native focus belongs to the active outer Artifact panel. A delayed
					// editor event must never resurrect Browser or Editor after that panel
					// was closed and the Webview selected Changes or Default.
					if (group?.contains(editor, { strictEquals: true })
						&& this.soloArtifactToolVisible
						&& this.activeSoloArtifactNativeToolKind === kind) {
						this.applySoloArtifactLayout();
					}
				}
				this.syncSoloArtifactEditorState();
			}));
			this._register(this.editorService.onDidEditorsChange(e => {
				const editor = e.event.editor;
				if (e.event.kind === GroupModelChangeKind.EDITOR_OPEN && editor && this.inlineSoloMode.get() && !this.soloArtifactEditorGroups.isReconciling) {
					const kind = this.soloArtifactEditorGroups.getKind(editor);
					const activate = this.soloArtifactToolVisible && this.activeSoloArtifactNativeToolKind === kind;
					void this.soloArtifactEditorGroups.routeEditor(e.groupId, editor, activate).then(() => {
						const currentKind = this.activeSoloArtifactNativeToolKind;
						if (!activate && this.soloArtifactToolVisible && (currentKind === 'files' || currentKind === 'browser')) {
							return this.soloArtifactEditorGroups.activate(currentKind);
						}
						return undefined;
					}).then(() => {
						this.applySoloArtifactLayout();
						this.syncSoloArtifactEditorState();
					}, onUnexpectedError);
					return;
				}
				this.syncSoloArtifactEditorState();
			}));
			this._register(this.quickInputService.onHide(() => {
				const kind = this.activeSoloArtifactNativeToolKind;
				if (!this.inlineSoloMode.get() || !this.soloArtifactToolVisible || this.transitioning || (kind !== 'files' && kind !== 'browser')) {
					return;
				}
				void this.soloArtifactEditorGroups.activate(kind).then(() => {
					this.applySoloArtifactLayout();
					this.syncSoloArtifactEditorState();
				}, onUnexpectedError);
			}));
			this._register(lifecycleService.onWillShutdown(event => event.join(this.soloArtifactEditorGroups.leave(), {
				id: 'join.chiposSoloArtifactEditorGroups',
				label: localize('join.chiposSoloArtifactEditorGroups', "Restoring Editor Layout"),
			})));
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

	private setGlobalModeSwitcherFloating(floating: boolean): void {
		const root = mainWindow.document.documentElement;
		if (floating && !root.classList.contains('chipos-global-mode-switcher-floating')) {
			const switcher = mainWindow.document.querySelector<HTMLElement>('.part.titlebar .chipos-mode-switcher');
			const bounds = switcher?.getBoundingClientRect();
			if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
				return;
			}
			root.style.setProperty('--chipos-global-mode-switcher-top', `${Math.round(bounds.top)}px`);
			root.style.setProperty('--chipos-global-mode-switcher-left', `${Math.round(bounds.left)}px`);
			root.style.setProperty('--chipos-global-mode-switcher-width', `${Math.round(bounds.width)}px`);
			root.classList.add('chipos-global-mode-switcher-floating');
			return;
		}
		if (!floating) {
			root.classList.remove('chipos-global-mode-switcher-floating');
			root.style.removeProperty('--chipos-global-mode-switcher-top');
			root.style.removeProperty('--chipos-global-mode-switcher-left');
			root.style.removeProperty('--chipos-global-mode-switcher-width');
		}
	}

	private isSoloLayoutActive(root: HTMLElement): boolean {
		return this.inlineSoloMode.get() === true || root.classList.contains('chipos-solo-mode');
	}

	private applySoloArtifactLayout(forceTopology = false): void {
		const root = mainWindow.document.documentElement;
		const bounds = this.soloArtifactMainBounds;
		const visible = this.soloArtifactToolVisible && this.activeSoloArtifactNativeToolKind !== undefined && !!bounds && this.isSoloLayoutActive(root);
		const editorVisible = visible && (this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser');
		const editorCompanionsVisible = visible && this.activeSoloArtifactNativeToolKind === 'files';
		const terminalVisible = visible && this.activeSoloArtifactNativeToolKind === 'terminal';
		const browserVisible = visible && this.activeSoloArtifactNativeToolKind === 'browser';
		this.soloArtifactEditorActive.set(editorVisible);
		this.soloArtifactBrowserActive.set(browserVisible);
		const bottomPanelVisible = terminalVisible || (editorCompanionsVisible && this.soloArtifactBottomPanelVisible);
		const sideBarVisible = editorCompanionsVisible && this.soloArtifactRightSideBarVisible;
		const topology = [visible, editorVisible, terminalVisible, bottomPanelVisible, sideBarVisible].join(':');
		const topologyChanged = forceTopology || topology !== this.soloArtifactLayoutTopology;
		this.soloArtifactLayoutTopology = topology;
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
		if (!visible || !bounds) {
			this.soloArtifactLayoutGeometry = '';
			if (topologyChanged && this.inlineSoloMode.get()) {
				this.layoutService.setPartHidden(true, Parts.PANEL_PART);
				this.layoutService.setPartHidden(true, Parts.SIDEBAR_PART);
				this.layoutService.layout();
			}
			return;
		}

		root.style.setProperty('--chipos-solo-artifact-main-left', `${bounds.left}px`);
		root.style.setProperty('--chipos-solo-artifact-main-top', `${bounds.top}px`);
		root.style.setProperty('--chipos-solo-artifact-main-width', `${bounds.width}px`);
		root.style.setProperty('--chipos-solo-artifact-main-height', `${bounds.height}px`);

		// Artifact Main projects the existing native EditorPart without changing
		// its editor groups. Files can add the optional Panel, primary side bar and
		// Status Bar companions; Terminal keeps only the Panel.
		const sideBarWidth = sideBarVisible ? Math.min(
			Math.max(0, bounds.width - 320),
			Math.max(190, Math.min(CHIPOS_SOLO_ARTIFACT_SIDE_BAR_DEFAULT_WIDTH, Math.round(bounds.width * 0.2)))
		) : 0;
		const mainWidth = Math.max(0, bounds.width - sideBarWidth);
		const availableHeight = Math.max(0, bounds.height - statusBarHeight);
		const panelHeight = bottomPanelVisible ? Math.min(
			Math.max(0, availableHeight - 220),
			Math.max(180, Math.min(CHIPOS_SOLO_ARTIFACT_BOTTOM_PANEL_DEFAULT_HEIGHT, Math.round(availableHeight * 0.32)))
		) : 0;
		root.style.setProperty('--chipos-solo-artifact-side-bar-width', `${sideBarWidth}px`);
		root.style.setProperty('--chipos-solo-artifact-bottom-panel-height', `${panelHeight}px`);

		const editorHeight = Math.max(0, availableHeight - panelHeight);
		const geometry = [bounds.left, bounds.top, bounds.width, bounds.height, mainWidth, editorHeight, sideBarWidth, panelHeight].join(':');
		const geometryChanged = geometry !== this.soloArtifactLayoutGeometry;
		this.soloArtifactLayoutGeometry = geometry;
		if (topologyChanged) {
			this.layoutService.setPartHidden(!editorVisible, Parts.EDITOR_PART);
			this.layoutService.setPartHidden(!sideBarVisible, Parts.SIDEBAR_PART);
			this.layoutService.setPartHidden(!bottomPanelVisible, Parts.PANEL_PART);
			if (sideBarVisible) {
				this.layoutService.setSize(Parts.SIDEBAR_PART, { width: sideBarWidth, height: availableHeight });
			}
			if (bottomPanelVisible) {
				this.layoutService.setSize(Parts.PANEL_PART, { width: mainWidth, height: panelHeight });
			}
			this.layoutService.layout();
		}
		if (editorVisible && (topologyChanged || geometryChanged)) {
			// The Workbench grid still regards EditorPart as its center view, while
			// CSS projects its container into Artifact Main. Relayout the native
			// editor grid against that exact projected box so every group, title and
			// custom editor receives the same content dimensions as its container.
			(this.editorGroupsService.mainPart as IEditorPart & IChipOSSoloArtifactEditorPartLayout).layout(mainWidth, editorHeight, bounds.top, bounds.left);
		}
		if (bottomPanelVisible && (topologyChanged || geometryChanged)) {
			this.layoutSoloPaneComposite(ViewContainerLocation.Panel, Parts.PANEL_PART);
		}
		if (sideBarVisible && (topologyChanged || geometryChanged)) {
			this.layoutSoloPaneComposite(ViewContainerLocation.Sidebar, Parts.SIDEBAR_PART);
		}
	}

	private layoutSoloPaneComposite(location: ViewContainerLocation, part: Parts): void {
		const panelContainer = this.layoutService.getContainer(mainWindow, part);
		const activePanel = this.paneCompositePartService.getActivePaneComposite(location);
		if (!panelContainer || !(activePanel instanceof PaneComposite)) {
			return;
		}

		const title = Array.from(panelContainer.children).find(element => element.classList.contains('title')) as HTMLElement | undefined;
		activePanel.layout(new Dimension(
			panelContainer.clientWidth,
			Math.max(0, panelContainer.clientHeight - (title?.offsetHeight ?? 0)),
		));
	}

	private async updateSoloArtifactState(options?: IChipOSSoloArtifactStateArgs): Promise<void> {
		const projection = this.soloArtifactPanelModel.accept(options);
		if (!projection) {
			return;
		}
		const mainBounds = projection.mainBounds;
		if (mainBounds
			&& Number.isFinite(mainBounds.left) && Number.isFinite(mainBounds.top)
			&& Number.isFinite(mainBounds.width) && mainBounds.width > 0
			&& Number.isFinite(mainBounds.height) && mainBounds.height > 0) {
			const left = Math.round(Math.min(mainWindow.innerWidth, Math.max(0, mainBounds.left)));
			const top = Math.round(Math.min(mainWindow.innerHeight, Math.max(0, mainBounds.top)));
			this.soloArtifactMainBounds = {
				height: Math.round(Math.min(mainWindow.innerHeight - top, mainBounds.height)),
				left,
				top,
				width: Math.round(Math.min(mainWindow.innerWidth - left, mainBounds.width)),
			};
			this.soloArtifactWidth = this.soloArtifactMainBounds.width;
		}
		this.activeSoloArtifactNativeToolKind = isChipOSSoloArtifactNativeToolKind(projection.activeKind) ? projection.activeKind : undefined;
		this.soloArtifactToolVisible = projection.artifactVisible && projection.nativeToolVisible && this.activeSoloArtifactNativeToolKind !== undefined;
		this.soloArtifactBottomPanelVisible = projection.bottomPanelVisible;
		this.soloArtifactRightSideBarVisible = projection.rightSideBarVisible;
		if (this.isSoloLayoutActive(mainWindow.document.documentElement)) {
			this.captureSoloArtifactLayoutSnapshot();
		}
		this.applySoloArtifactLayout();

		const activeKind = projection.activeKind;
		if (!projection.intent) {
			return;
		}
		if (!isChipOSSoloArtifactNativeToolKind(activeKind)) {
			this.syncSoloArtifactEditorState();
			return;
		}
		const action = projection.intent.action === 'new' && projection.intent.kind === activeKind ? 'new' : 'activate';
		await this.runSoloArtifactTool({ action, kind: activeKind });
	}

	private captureSoloArtifactLayoutSnapshot(): void {
		this.soloArtifactLayoutSnapshot = {
			activeNativeToolKind: this.activeSoloArtifactNativeToolKind,
			bottomPanelVisible: this.soloArtifactBottomPanelVisible,
			mainBounds: this.soloArtifactMainBounds,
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
					bottomPanelVisible: previous?.bottomPanelVisible ?? this.soloArtifactBottomPanelVisible,
					mainBounds: previous?.mainBounds,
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
					bottomPanelVisible: snapshot.bottomPanelVisible ?? this.soloArtifactLayoutSnapshot?.bottomPanelVisible ?? false,
					mainBounds: this.soloArtifactLayoutSnapshot?.mainBounds,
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
		this.soloArtifactBottomPanelVisible = saved.bottomPanelVisible;
		this.soloArtifactMainBounds = saved.mainBounds;
		this.soloArtifactRightSideBarVisible = saved.rightSideBarVisible;
		this.soloArtifactToolVisible = saved.toolVisible;
		this.soloArtifactWidth = saved.width;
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
		const createAction = (kind: ChipOSSoloArtifactToolKind, label: string, icon: ThemeIcon) => new Action(
			`workbench.action.chipos.soloArtifactToolMenu.${kind}`,
			label,
			ThemeIcon.asClassName(icon),
			true,
			() => this.commandService.executeCommand('chipos.soloArtifactToolMenuSelection', kind)
		);
		const openKinds = new Set(options?.openKinds ?? []);
		const toolDefinitions: readonly { readonly icon: ThemeIcon; readonly kind: ChipOSSoloArtifactToolKind; readonly label: string }[] = [
			{ icon: Codicon.files, kind: 'files', label: localize('chipOSSoloArtifactToolMenu.files', "Editor") },
			{ icon: Codicon.terminal, kind: 'terminal', label: localize('chipOSSoloArtifactToolMenu.terminal', "Terminal") },
			{ icon: Codicon.globe, kind: 'browser', label: localize('chipOSSoloArtifactToolMenu.browser', "Browser") },
			{ icon: Codicon.diffMultiple, kind: 'changes', label: localize('chipOSSoloArtifactToolMenu.changes', "Changes") },
		];
		const actions = toolDefinitions
			.filter(action => !openKinds.has(action.kind))
			.map(action => createAction(action.kind, action.label, action.icon));
		if (!actions.length) {
			return;
		}

		this.contextMenuService.showContextMenu({
			getAnchor: () => anchor,
			anchorAlignment: AnchorAlignment.RIGHT,
			closeAnimation: workbenchMenuCloseAnimation,
			getMenuClassName: () => WORKBENCH_MENU_MOTION_CLASS,
			layer: 10,
			getActions: () => actions,
			onHide: () => dispose(actions),
		});
	}

	private resetSoloArtifactLayout(root: HTMLElement): void {
		this.soloArtifactEditorActive.set(false);
		this.soloArtifactBrowserActive.set(false);
		this.soloArtifactToolVisible = false;
		this.soloArtifactBottomPanelVisible = false;
		this.soloArtifactRightSideBarVisible = false;
		this.soloArtifactMainBounds = undefined;
		this.activeSoloArtifactNativeToolKind = undefined;
		this.soloArtifactLayoutTopology = '';
		this.soloArtifactLayoutGeometry = '';
		root.classList.remove('chipos-solo-artifact-tool-visible', 'chipos-solo-artifact-editor-visible', 'chipos-solo-artifact-browser-visible', 'chipos-solo-artifact-bottom-panel-visible', 'chipos-solo-artifact-side-bar-visible', 'chipos-solo-artifact-terminal-visible');
		root.style.removeProperty('--chipos-solo-artifact-main-left');
		root.style.removeProperty('--chipos-solo-artifact-main-top');
		root.style.removeProperty('--chipos-solo-artifact-main-width');
		root.style.removeProperty('--chipos-solo-artifact-main-height');
		root.style.removeProperty('--chipos-solo-artifact-side-bar-width');
		root.style.removeProperty('--chipos-solo-artifact-bottom-panel-height');
		root.style.removeProperty('--chipos-solo-artifact-status-bar-height');
	}

	private syncSoloArtifactEditorState(): void {
		if (!this.inlineSoloMode.get()) {
			return;
		}
		const activeKind = this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser'
			? this.activeSoloArtifactNativeToolKind
			: undefined;
		void this.commandService.executeCommand(CHIPOS_SOLO_ARTIFACT_EDITOR_STATE_COMMAND_ID, {
			...this.soloArtifactEditorGroups.getState(activeKind),
		});
	}

	private async activateSoloArtifactToolEditor(kind: ChipOSSoloArtifactEditorKind, requestSerial = this.soloArtifactToolRequestSerial): Promise<void> {
		await this.soloArtifactEditorGroups.activate(kind);
		if (requestSerial === this.soloArtifactToolRequestSerial && this.activeSoloArtifactNativeToolKind === kind) {
			this.layoutService.focusPart(Parts.EDITOR_PART, mainWindow);
		}
		this.syncSoloArtifactEditorState();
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
			if (this.activeSoloArtifactNativeToolKind === kind) {
				this.soloArtifactToolVisible = false;
				this.activeSoloArtifactNativeToolKind = undefined;
				this.applySoloArtifactLayout();
			}
			this.syncSoloArtifactEditorState();
			return;
		}
		if (kind === 'changes') {
			// Changes remains owned by the ChipOS surface. Until it has its own
			// native editor input, never reveal Explorer or the bottom Panel for it.
			this.soloArtifactToolVisible = false;
			this.activeSoloArtifactNativeToolKind = undefined;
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
			this.activeSoloArtifactNativeToolKind = kind;
			this.soloArtifactToolVisible = true;
			await this.soloArtifactEditorGroups.activate(kind);
			this.applySoloArtifactLayout();
			try {
				if (kind === 'browser') {
					await this.soloArtifactEditorGroups.openNewBrowser();
				} else {
					await this.commandService.executeCommand(QUICK_OPEN_COMMAND_ID);
				}
				if (requestSerial === this.soloArtifactToolRequestSerial && this.activeSoloArtifactNativeToolKind === kind) {
					this.applySoloArtifactLayout();
					this.layoutService.focusPart(Parts.EDITOR_PART, mainWindow);
				}
			} catch (error) {
				if (requestSerial === this.soloArtifactToolRequestSerial) {
					this.activeSoloArtifactNativeToolKind = undefined;
					this.soloArtifactToolVisible = false;
					this.applySoloArtifactLayout();
				}
				throw error;
			}
			return;
		}

		await this.activateSoloArtifactToolEditor(kind, requestSerial);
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

	private async waitForTransitionStart(startTime: number | undefined): Promise<void> {
		if (startTime) {
			await new Promise<void>(resolve => mainWindow.setTimeout(resolve, Math.max(0, startTime - Date.now())));
		}
	}

	private async closeSoloQuickInputLayers(): Promise<void> {
		if (this.quickInputService.currentQuickInput) {
			await this.quickInputService.cancel(QuickInputHideReason.Gesture);
		}
	}

	private getNativeTransitionParts(excludeProjectedArtifactParts = false): IChipOSSoloNativePart[] {
		const parts: IChipOSSoloNativePart[] = [];
		const projectedArtifactParts = new Set<Parts>([
			Parts.STATUSBAR_PART,
			Parts.SIDEBAR_PART,
			Parts.EDITOR_PART,
			Parts.PANEL_PART,
		]);
		for (const [part, direction] of [
			[Parts.STATUSBAR_PART, 'down'],
			[Parts.ACTIVITYBAR_PART, 'left'],
			[Parts.SIDEBAR_PART, 'left'],
			[Parts.EDITOR_PART, 'left'],
			[Parts.PANEL_PART, 'left'],
		] as const) {
			if (excludeProjectedArtifactParts && projectedArtifactParts.has(part)) {
				continue;
			}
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
		this.setGlobalModeSwitcherFloating(true);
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
				this.captureSoloIdeConfiguration();
				await this.closeSoloQuickInputLayers();
				await this.commandService.executeCommand('chipos.chatView.focus');
				// Restore the last known projection before the Surface asks the Webview
				// for its new geometry. The resulting state message can then replace it
				// with the exact target bounds before native prepaint begins.
				this.applySoloArtifactLayoutSnapshot(options?.soloLayout);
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
				await sendSurfacePhase('prepare', sourceBounds);

				// The fixed host still clips to the IDE conversation, so the target
				// Artifact is safely obscured here. Build and paint its native editor
				// groups before revealing either surface; this lets the Artifact chrome
				// and the already-rendered native editor arrive as one transition.
				root.classList.add('chipos-solo-preparing');
				this.inlineSoloMode.set(true);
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
				const groupedKinds = await this.soloArtifactEditorGroups.enter();
				const savedEditorKind = this.activeSoloArtifactNativeToolKind === 'files' || this.activeSoloArtifactNativeToolKind === 'browser'
					? this.activeSoloArtifactNativeToolKind
					: undefined;
				const preferredEditorKind = activeEditorKindBeforeSolo && groupedKinds.has(activeEditorKindBeforeSolo)
					? activeEditorKindBeforeSolo
					: savedEditorKind && groupedKinds.has(savedEditorKind)
						? savedEditorKind
						: undefined;
				if (preferredEditorKind) {
					this.activeSoloArtifactNativeToolKind = preferredEditorKind;
					this.soloArtifactToolVisible = true;
				}
				const editorKindToPrepare = preferredEditorKind ?? (this.soloArtifactToolVisible ? savedEditorKind : undefined);
				if (editorKindToPrepare) {
					await this.soloArtifactEditorGroups.activate(editorKindToPrepare);
				}
				this.applySoloArtifactLayout();
				await this.waitForPaint();
				await this.waitForPaint();

				// The projected Artifact parts already occupy their final bounds, so do
				// not apply the outgoing IDE transform to them. Reveal them in the same
				// frame as the Region track after they have been fully prepainted.
				this.soloHostTransition.prepareNativeParts(this.getNativeTransitionParts(true), true);
				if (hostHandle) {
					this.soloHostTransition.reveal(hostHandle);
				}
				const startTime = reduceMotion ? undefined : Date.now() + CHIPOS_SOLO_TRANSITION_START_DELAY;
				await Promise.all([
					sendSurfacePhase('animate', sourceBounds, startTime),
					this.soloHostTransition.playNativeParts(startTime),
					(async () => {
						await this.waitForTransitionStart(startTime);
						root.classList.add('chipos-solo-mode');
						root.classList.remove('chipos-solo-preparing');
						this.layoutService.layout();
						this.applySoloArtifactLayout();
						this.syncSoloArtifactEditorState();
					})(),
				]);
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

				// Commit the IDE geometry and arm its displaced first frame in one
				// task. The classified groups can then merge and prepaint while the
				// native EditorPart is still outside the visible viewport.
				this.resetSoloArtifactLayout(root);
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
				await this.soloArtifactEditorGroups.leave();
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
			try {
				if (!committed) {
					// Timeouts and cancelled iframe animations still converge to the actual
					// Workbench state instead of leaving transforms or a half-switched body.
					try {
						await this.commandService.executeCommand('chipos.setSurfaceMode', {
							conversationWidth: Math.max(1, this.soloConversationWidth),
							mode: this.inlineSoloMode.get() ? 'solo' : 'ide',
							phase: 'commit',
							transitionId,
							viewportWidth: Math.max(1, mainWindow.innerWidth),
						});
					} catch (error) {
						onUnexpectedError(error);
					}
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
			} finally {
				panelGuard?.dispose();
				if (!committed && enteringSolo && this.inlineSoloMode.get()) {
					root.classList.add('chipos-solo-mode');
				}
				root.classList.remove('chipos-solo-preparing');
				root.classList.remove('chipos-ide-panel-target-hidden');
				this.setGlobalModeSwitcherFloating(this.inlineSoloMode.get() === true);
				this.transitioning = false;
			}
		}
	}
}
