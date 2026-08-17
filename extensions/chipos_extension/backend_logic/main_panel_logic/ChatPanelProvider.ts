import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';
import * as settings from '../configuration_logic/settings';
import { ConnectionState, WebSocketClient } from '../connection_logic/WebSocketClient';
import { openGitDiff } from '../editor_logic/diffProvider';
import { EventPipeline } from '../event_logic/EventPipeline';
import { DiffPreviewMiddleware } from '../event_logic/middlewares/DiffPreviewMiddleware';
import { FileSyncMiddleware } from '../event_logic/middlewares/FileSyncMiddleware';
import { AutoOpenFileMiddleware, FileTrackerMiddleware } from '../event_logic/middlewares/FileTrackerMiddleware';
import { LintDiagnosticsMiddleware } from '../event_logic/middlewares/LintDiagnosticsMiddleware';
import { readHistoryEntries } from '../history_logic/HistoryRepository';
import { MCPRegistryService } from '../mcp_logic/MCPRegistryService';
import type { ContextFile, FileChangeInfo, SearchResultItem, SkillTreeData } from '../protocol_logic/protocol';

interface SessionEntry {
  ws: WebSocketClient;
  fileChanges: Map<string, FileChangeInfo>;
}

interface SurfaceBounds {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

type SurfaceTransitionPhase = 'prepare' | 'animate' | 'commit';

type SurfaceModeCommand = 'ide' | 'solo' | 'toggleHistory' | 'toggleArtifact' | {
  readonly conversationBounds?: SurfaceBounds;
  readonly conversationWidth?: number;
  readonly duration?: number;
  readonly mode?: 'ide' | 'solo' | 'toggleHistory' | 'toggleArtifact';
  readonly phase?: SurfaceTransitionPhase;
  readonly reduceMotion?: boolean;
  readonly startTime?: number;
  readonly transitionId?: string;
  readonly viewportHeight?: number;
  readonly viewportWidth?: number;
};

export type SoloArtifactToolKind = 'files' | 'terminal' | 'browser' | 'changes';
export type SoloArtifactCompanion = 'bottomPanel' | 'rightSideBar';

const SOLO_ARTIFACT_TOOL_KINDS = new Set<SoloArtifactToolKind>(['files', 'terminal', 'browser', 'changes']);

function isSoloArtifactToolKind(value: unknown): value is SoloArtifactToolKind {
  return typeof value === 'string' && SOLO_ARTIFACT_TOOL_KINDS.has(value as SoloArtifactToolKind);
}

interface TitleBarLayout {
  readonly modeSwitcherLeft: number;
  readonly modeSwitcherWidth: number;
  readonly titleBarHeight: number;
}

const TITLE_BAR_COMMANDS = new Set([
  'chipos.newSession',
  'chipos.sessionHistory',
  'chipos.openSettings',
  'chipos.openMcpSettings',
  'chipos.clearHistory',
  'chipos.closeAllSessions',
  'chipos.disconnect',
]);

export class ChatPanelProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'chipos.chatView';

  private _view?: vscode.WebviewView;
  private _extensionUri: vscode.Uri;
  private _context: vscode.ExtensionContext;
  private _sessions = new Map<string, SessionEntry>();
  private _pipeline: EventPipeline;
  private _lintMiddleware: LintDiagnosticsMiddleware;
  private _mcpRegistry: MCPRegistryService;
  private _surfaceMode: 'ide' | 'solo' = 'ide';
  private readonly _surfaceTransitionResolvers = new Map<string, { resolve: () => void; timer: NodeJS.Timeout }>();

  /** Fires whenever any session's connection state changes (for StatusBar). */
  private _onConnectionChange = new vscode.EventEmitter<ConnectionState>();
  public readonly onConnectionChange = this._onConnectionChange.event;

  private _onSkillTreeData = new vscode.EventEmitter<SkillTreeData>();
  public readonly onSkillTreeData = this._onSkillTreeData.event;

  /** Mirrors backend/UI events to the dedicated SOLO artifact surfaces. */
  private _onDidPostMessage = new vscode.EventEmitter<Record<string, unknown>>();
  public readonly onDidPostMessage = this._onDidPostMessage.event;

  private static readonly _STATE_KEY = 'chipos.sessionState';

  constructor(
    extensionUri: vscode.Uri,
    context: vscode.ExtensionContext,
  ) {
    this._extensionUri = extensionUri;
    this._context = context;
    this._lintMiddleware = new LintDiagnosticsMiddleware();
    this._mcpRegistry = new MCPRegistryService(context);
    this._mcpRegistry.rebuildResolved();
    this._pipeline = this._buildPipeline();
    context.subscriptions.push(this._onDidPostMessage);
  }

  private _buildPipeline(): EventPipeline {
    const getSessions = () => this._sessions;
    const postToWebview = (msg: Record<string, unknown>) => this._postToWebview(msg);

    return new EventPipeline()
      .use(this._lintMiddleware)
      .use(new DiffPreviewMiddleware())
      .use(new AutoOpenFileMiddleware())
      .useBackground(new FileTrackerMiddleware(getSessions, postToWebview))
      .useBackground(new FileSyncMiddleware(getSessions, postToWebview));
  }

  // -----------------------------------------------------------------------
  // WebviewViewProvider
  // -----------------------------------------------------------------------

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this._extensionUri, 'dist', 'webview', 'media'),
      ],
    };

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((msg) =>
      this._onWebviewMessage(msg),
    );

    // Push fresh settings to the webview whenever the user changes anything
    // under `chipos.*` in VS Code settings. The webview's HUD listens for
    // `initSettings` and re-maps its context-window dictionary based on
    // `data.model`, so this is what makes the HUD respond to model changes
    // without reloading the panel.
    const cfgSub = vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('chipos')) return;
      this._postToWebview({
        type: 'initSettings',
        data: {
          showThinking: settings.getShowThinking(),
          autoApproveMode: settings.getAutoApproveMode(),
          dynamicSkillEnabled: vscode.workspace.getConfiguration('chipos').get<boolean>('dynamicSkill.enabled', true),
          model: settings.getModel(),
        },
      });
      // Persist model / provider to .config.json via every active session's WebSocket.
      // api_key and base_url are intentionally excluded — they are resolved
      // from environment variables on the backend side only.
      const workspacePath = settings.getWorkspacePath();
      const settingsPayload: Record<string, unknown> = {
        model: settings.getModel(),
        provider: settings.getProvider(),
        auto_approve_mode: settings.getAutoApproveMode(),
      };
      for (const [, entry] of this._sessions) {
        try {
          entry.ws.sendSettings(workspacePath, settingsPayload);
        } catch {
          // session not connected yet — workspace config will be applied on
          // the next task message because the backend always reads
          // workspace/config.json before resolving llm_config.
        }
      }
    });
    webviewView.onDidDispose(() => cfgSub.dispose());
  }

  // -----------------------------------------------------------------------
  // Public API (called from commands)
  // -----------------------------------------------------------------------

  async connect(): Promise<void> {
    // No-op in multi-session model; sessions connect individually
  }

  disconnect(): void {
    for (const [sid, entry] of this._sessions) {
      entry.ws.close();
      entry.ws.removeAllListeners();
    }
    this._sessions.clear();
    this._lintMiddleware.disposeAll();
  }

  stopTask(sessionId?: string): void {
    if (sessionId) {
      const entry = this._sessions.get(sessionId);
      if (entry) {
        entry.ws.sendStop();
        this._postToWebview({ type: 'taskStopped', sessionId });
      }
    } else {
      for (const [sid, entry] of this._sessions) {
        entry.ws.sendStop();
        this._postToWebview({ type: 'taskStopped', sessionId: sid });
      }
    }
  }

  postCommand(cmd: string): void {
    this._postToWebview({ type: cmd });
  }

  postAddToChat(data: Record<string, unknown>): void {
    this._postToWebview({ type: 'addCodeSelection', data });
  }

  selectSoloArtifactTool(kind: SoloArtifactToolKind): void {
    this._postToWebview({ type: 'soloArtifactToolMenuSelection', data: { kind } });
  }

  setSoloArtifactEditorState(state: unknown): void {
    if (typeof state === 'object' && state !== null) {
      this._postToWebview({ type: 'soloArtifactEditorState', data: state });
    }
  }

  toggleSoloArtifactCompanion(companion: SoloArtifactCompanion): void {
    this._postToWebview({ type: 'toggleSoloArtifactCompanion', data: { companion } });
  }

  openHistory(): void {
    this._postToWebview({ type: 'openHistory' });
    this._postHistory();
  }

  async setSurfaceMode(command: SurfaceModeCommand): Promise<void> {
    const mode = typeof command === 'object' ? command.mode : command;
    const conversationWidth = typeof command === 'object' ? Number(command.conversationWidth || 0) : 0;
    const viewportHeight = typeof command === 'object' ? Number(command.viewportHeight || 0) : 0;
    const viewportWidth = typeof command === 'object' ? Number(command.viewportWidth || 0) : 0;
    if (mode === 'toggleHistory' || mode === 'toggleArtifact') {
      this._postToWebview({ type: mode });
      return;
    }

    const targetMode = mode === 'solo' ? 'solo' : 'ide';
    const phase = typeof command === 'object' ? command.phase : undefined;
    const transitionId = typeof command === 'object' ? String(command.transitionId || '') : '';
    const data = {
      conversationBounds: typeof command === 'object' ? command.conversationBounds : undefined,
      conversationWidth,
      duration: typeof command === 'object' ? Math.max(0, Number(command.duration || 0)) : 0,
      mode: targetMode,
      reduceMotion: typeof command === 'object' && !!command.reduceMotion,
      startTime: typeof command === 'object' && Number.isFinite(command.startTime) ? Math.max(0, Number(command.startTime)) : 0,
      transitionId,
      viewportHeight,
      viewportWidth,
    };

    if (phase && transitionId) {
      // A newer transition owns the surface. Resolve older command callers so
      // rapid clicks cannot strand the Workbench waiting for a stale iframe.
      if (phase === 'prepare') {
        for (const [id, pending] of this._surfaceTransitionResolvers) {
          clearTimeout(pending.timer);
          pending.resolve();
          this._surfaceTransitionResolvers.delete(id);
        }
      }
      if (phase === 'commit') {
        this._surfaceMode = targetMode;
      }
      await new Promise<void>(resolve => {
        const timer = setTimeout(() => {
          this._surfaceTransitionResolvers.delete(`${transitionId}:${phase}`);
          resolve();
        }, phase === 'animate' ? data.duration + 500 : 500);
        this._surfaceTransitionResolvers.set(`${transitionId}:${phase}`, { resolve, timer });
        const messageType = phase === 'prepare'
          ? 'surfaceModePrepare'
          : phase === 'animate'
            ? 'surfaceModeAnimate'
            : 'surfaceModeCommit';
        this._postToWebview({ type: messageType, data });
      });
      if (phase === 'commit' && targetMode === 'solo') {
        this._postHistory();
      }
      return;
    }

    this._surfaceMode = targetMode;
    this._postToWebview({ type: 'surfaceModeCommit', data });
    if (targetMode === 'solo') {
      this._postHistory();
    }
  }

  private _postHistory(): void {
    this._postToWebview({
      type: 'soloHistory',
      data: { entries: readHistoryEntries(settings.getWorkspacePath()) },
    });
  }

  updateViewTitle(title: string): void {
    if (this._view) {
      this._view.title = title;
    }
  }

  /**
   * Resume a historical conversation by trace_id: ask the backend to load
   * `.trace/full/<trace_id>/` and replay it. Reused by both the webview
   * `resumeByTrace` message and the `chipos.sessionHistory` command so the
   * `/resume` flow stays identical. Relays through any connected session,
   * connecting a temporary one if none exists.
   */
  async resumeByTrace(traceId: string, sessionId?: string): Promise<void> {
    const workspacePath = settings.getWorkspacePath();
    if (!traceId) {
      return;
    }
    // Find any connected session to relay the request
    let relayEntry: SessionEntry | undefined;
    for (const e of this._sessions.values()) {
      if (e.ws.isConnected) { relayEntry = e; break; }
    }
    if (!relayEntry) {
      // No connected session — connect a new one to relay
      const tempSid = sessionId || `resume_${Date.now()}`;
      try {
        await this._connectSession(tempSid);
        relayEntry = this._sessions.get(tempSid);
      } catch (err) {
        console.error('[resumeByTrace] failed to connect relay session:', err);
      }
    }
    try {
      relayEntry?.ws.sendResumeByTrace(workspacePath, traceId);
    } catch (err) {
      console.error('[resumeByTrace] send failed:', err);
      this._postToWebview({
        type: 'trace_restored',
        trace_id: traceId,
        data: { error: String(err), messages: [] },
      });
    }
  }

  // -----------------------------------------------------------------------
  // Session management
  // -----------------------------------------------------------------------

  private async _connectSession(sessionId: string): Promise<void> {
    if (this._sessions.has(sessionId)) {
      return;
    }

    const url = settings.getBackendUrl();
    const rejectUnauthorized = settings.getRejectUnauthorized();

    console.log(`[${sessionId}] session created, connecting to ${url}`);

    const ws = new WebSocketClient({
      url,
      rejectUnauthorized,
      sessionId,
    });

    this._sessions.set(sessionId, { ws, fileChanges: new Map() });
    this._wireWsEvents(ws, sessionId);

    try {
      await ws.connect();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`ChipOS: Connection failed – ${msg}`);
    }
  }

  private _disconnectSession(sessionId: string): void {
    const entry = this._sessions.get(sessionId);
    if (entry) {
      console.log(`[${sessionId}] session disconnected`);
      entry.ws.close();
      entry.ws.removeAllListeners();
      this._sessions.delete(sessionId);
    }
    this._lintMiddleware.disposeSession(sessionId);
  }

  // -----------------------------------------------------------------------
  // Webview -> Extension Host messages
  // -----------------------------------------------------------------------

  private async _onWebviewMessage(msg: Record<string, unknown>): Promise<void> {
    const sessionId = msg.sessionId as string | undefined;

    switch (msg.type) {
      case 'surfaceModePrepared':
      case 'surfaceModeAnimationComplete':
      case 'surfaceModeCommitComplete': {
        const transitionId = String(msg.transitionId || '');
        const phase = msg.type === 'surfaceModePrepared'
          ? 'prepare'
          : msg.type === 'surfaceModeAnimationComplete'
            ? 'animate'
            : 'commit';
        const resolverKey = `${transitionId}:${phase}`;
        const pending = this._surfaceTransitionResolvers.get(resolverKey);
        if (pending) {
          clearTimeout(pending.timer);
          this._surfaceTransitionResolvers.delete(resolverKey);
          pending.resolve();
        }
        break;
      }

      case 'ready': {
        // The webview has loaded.
        // If restore=true, the webview restored from vscode.getState() — don't auto-connect.
        // If restore=false but globalState has data, webview will restore from that —
        //   also don't auto-connect (the fresh session will be replaced).
        // Only auto-connect if this is truly a fresh start.
        const isRestore = !!msg.restore;
        const savedState = this._context.globalState.get(ChatPanelProvider._STATE_KEY) as Record<string, unknown> | undefined;
        const hasGlobalState = savedState && Array.isArray((savedState as Record<string, unknown>).sessions)
          && ((savedState as Record<string, unknown>).sessions as unknown[]).length > 0;

        if (sessionId && !isRestore && !hasGlobalState) {
          this._connectSession(sessionId);
        }
        if (isRestore) {
          console.log(`[${sessionId}] session restored from vscode.getState() (no WS connection)`);
        }
        this._postToWebview({
          type: 'initSettings',
          data: {
            showThinking: settings.getShowThinking(),
            autoApproveMode: settings.getAutoApproveMode(),
            dynamicSkillEnabled: vscode.workspace.getConfiguration('chipos').get<boolean>('dynamicSkill.enabled', true),
            model: settings.getModel(),
          },
        });
        // Send persisted state from globalState to webview.
        // For restore=true: webview already restored from vscode.getState(), this is a no-op fallback.
        // For restore=false (VS Code restart): webview created a fresh session,
        //   but globalState may have data — webview will replace the fresh session.
        if (savedState) {
          this._postToWebview({ type: 'restoreState', data: savedState });
        }
        this._postToWebview({ type: 'mcpLoadState', data: this._mcpRegistry.getLoadState() });
        break;
      }

      case 'newSession': {
        if (sessionId) {
          this._connectSession(sessionId);
        }
        break;
      }

      case 'closeSession': {
        if (sessionId) {
          this._disconnectSession(sessionId);
        }
        break;
      }

      case 'showSessionHistory': {
        // /resume with no args: open the history session picker (reads
        // .coderust/history.jsonl). Reuses the chipos.sessionHistory command.
        vscode.commands.executeCommand('chipos.sessionHistory');
        break;
      }

      case 'requestSoloHistory': {
        this._postHistory();
        break;
      }

      case 'executeTitleBarCommand': {
        const command = String(msg.command || '');
        if (!TITLE_BAR_COMMANDS.has(command)) {
          console.warn(`[ChipOS] Ignoring unknown title bar command '${command}'`);
          break;
        }
        await vscode.commands.executeCommand(command);
        break;
      }

      case 'requestTitleBarLayout': {
        const data = await vscode.commands.executeCommand<TitleBarLayout>('workbench.action.chipos.getTitleBarLayout');
        this._postToWebview({
          type: 'titleBarLayout',
          data: data ?? { modeSwitcherLeft: 12, modeSwitcherWidth: 104, titleBarHeight: 35 },
        });
        break;
      }

      case 'resumeByTrace': {
        // Resume by trace_id: load historical conversation from
        // .trace/full/<trace_id>/ and render it in the frontend.
        const traceId = (msg.traceId as string) || '';
        if (traceId) {
          await this.resumeByTrace(traceId, msg.sessionId as string | undefined);
        }
        break;
      }

      case 'createSkill': {
        // Create a new skill under backend/skills/. Relayed through any
        // connected session (same pattern as requestSkillTree); the backend
        // replies with skill_created, handled in _wireWsEvents.
        const payload = {
          mode: (msg.mode as 'manual' | 'path' | 'url') || 'manual',
          name: msg.name as string | undefined,
          description: msg.description as string | undefined,
          path: msg.path as string | undefined,
          url: msg.url as string | undefined,
          proxy: msg.proxy as string | undefined,
        };
        let sent = false;
        for (const [, entry] of this._sessions) {
          if (entry.ws.isConnected) {
            try { entry.ws.sendCreateSkill(payload); sent = true; } catch { /* ignore */ }
            break;
          }
        }
        if (!sent) {
          // No connected backend session (e.g. panel restored after a restart
          // and no chat has been sent yet — _sessions stays empty until the
          // first sendTask lazy-connects). Reply locally with the same
          // skill_created contract so the frontend doesn't hang at "创建中".
          this._postToWebview({
            type: 'skill_created',
            data: { ok: false, error: '未连接到后端，请先在聊天框发送一条消息建立连接' },
          });
        }
        break;
      }

      case 'deleteSkill': {
        // Delete a user-created skill under <cwd>/.coderust/skills/<name>/.
        // Relayed through any connected session; the backend replies with
        // skill_deleted, handled in _wireWsEvents.
        const name = (msg.name as string | undefined) || '';
        let sent = false;
        for (const [, entry] of this._sessions) {
          if (entry.ws.isConnected) {
            try { entry.ws.sendDeleteSkill(name); sent = true; } catch { /* ignore */ }
            break;
          }
        }
        if (!sent) {
          this._postToWebview({
            type: 'skill_deleted',
            data: { ok: false, error: '未连接到后端，请先在聊天框发送一条消息建立连接' },
          });
        }
        break;
      }

      case 'searchFiles': {
        const query = (msg.query as string) || '';
        this._handleSearchFiles(query);
        break;
      }

      case 'sendTask': {
        const query = msg.query as string;
        if (!query?.trim() || !sessionId) {
          return;
        }
        // Lazy connection: if session has no WS yet (restored session), connect first
        let entry = this._sessions.get(sessionId);
        if (!entry) {
          console.log(`[${sessionId}] lazy connect: session not yet connected, connecting now`);
          await this._connectSession(sessionId);
          entry = this._sessions.get(sessionId);
          // Send resume to restore backend Memory context
          if (entry?.ws.isConnected) {
            entry.ws.sendResume();
          }
        }
        if (!entry?.ws.isConnected) {
          vscode.window.showWarningMessage(
            'ChipOS: Not connected. Session may still be connecting.',
          );
          return;
        }
        const workspacePath = settings.getWorkspacePath();
        const llmConfig = settings.getLLMConfig();
        const autoApprove = settings.getAutoApproveMode();
        const mode = (msg.mode as string) || 'agent';

        // If LLM config incomplete (model missing), point the user to settings.
        // api_key and base_url are resolved from environment variables on the backend.
        if (!llmConfig) {
          const missing = settings.getMissingLLMFields();
          const missingList = [
            missing.model ? 'chipos.model' : null,
          ].filter(Boolean).join(', ');
          const pick = await vscode.window.showWarningMessage(
            `ChipOS: LLM not configured. Missing: ${missingList}`,
            'Open Settings',
          );
          if (pick === 'Open Settings') {
            vscode.commands.executeCommand('workbench.action.openSettings', 'chipos');
          }
          return;
        }

        // Inject user-injected MCP resolved config path
        const mcpPath = this._mcpRegistry.getCurrentResolvedPath();
        if (mcpPath) {
          llmConfig.mcp_config_path = mcpPath;
        }

        const rawContextFiles = (msg.contextFiles as Array<{ path: string; type: string }>) || [];
        this._resolveContextFiles(rawContextFiles, workspacePath).then((resolved) => {
          entry!.ws.sendTask(query, workspacePath, resolved, llmConfig, autoApprove, mode);
        });

        this._postToWebview({ type: 'taskStarted', sessionId, query });
        break;
      }

      case 'confirmResponse': {
        const { requestId, action, comment } = msg as {
          requestId: string;
          action: string;
          comment?: string;
          sessionId?: string;
        };
        if (sessionId) {
          const entry = this._sessions.get(sessionId);
          entry?.ws.sendConfirmResponse(requestId, action, comment);
        }
        break;
      }

      case 'stop':
        if (sessionId) {
          this.stopTask(sessionId);
        }
        break;

      case 'openSettings':
        vscode.commands.executeCommand(
          'workbench.action.openSettings',
          'chipos',
        );
        break;

      case 'soloArtifactToolMenu': {
        const data = typeof msg.data === 'object' && msg.data ? msg.data as Record<string, unknown> : msg;
        const x = Number(data.x);
        const y = Number(data.y);
        const openKinds = Array.isArray(data.openKinds)
          ? data.openKinds.filter(isSoloArtifactToolKind)
          : [];
        try {
          await vscode.commands.executeCommand('workbench.action.chipos.soloArtifactToolMenu', {
            openKinds: Array.from(new Set(openKinds)),
            x: Number.isFinite(x) ? x : undefined,
            y: Number.isFinite(y) ? y : undefined,
          });
        } catch (error) {
          console.warn(`[ChipOS] SOLO tool menu relay failed: ${String(error)}`);
        }
        break;
      }

      case 'soloArtifactState': {
        const data = typeof msg.data === 'object' && msg.data ? msg.data as Record<string, unknown> : msg;
        const rawMainBounds = typeof data.mainBounds === 'object' && data.mainBounds !== null
          ? data.mainBounds as Record<string, unknown>
          : undefined;
        const height = Number(rawMainBounds?.height);
        const left = Number(rawMainBounds?.left);
        const top = Number(rawMainBounds?.top);
        const width = Number(rawMainBounds?.width);
        const mainBounds = Number.isFinite(height) && Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(width)
          ? { height, left, top, width }
          : undefined;
        const activeKind = data.activeKind === 'default' || isSoloArtifactToolKind(data.activeKind)
          ? data.activeKind
          : 'default';
        const openKinds = Array.isArray(data.openKinds)
          ? Array.from(new Set(data.openKinds.filter(isSoloArtifactToolKind)))
          : [];
        const rawIntent = typeof data.intent === 'object' && data.intent !== null
          ? data.intent as Record<string, unknown>
          : undefined;
        const intentKind = rawIntent?.kind;
        const intentAction = rawIntent?.action;
        const intentId = Number(rawIntent?.id);
        const intent = isSoloArtifactToolKind(intentKind)
          && (intentAction === 'activate' || intentAction === 'close' || intentAction === 'new')
          && Number.isFinite(intentId)
          ? { action: intentAction, id: intentId, kind: intentKind }
          : undefined;
        const revision = Number(data.revision);
        try {
          await vscode.commands.executeCommand('workbench.action.chipos.soloArtifactState', {
            activeKind,
            artifactVisible: data.artifactVisible === true,
            bottomPanelVisible: !!data.bottomPanelVisible,
            intent,
            mainBounds,
            nativeToolVisible: data.nativeToolVisible === true,
            openKinds,
            revision: Number.isFinite(revision) ? revision : 0,
            rightSideBarVisible: !!data.rightSideBarVisible,
            sourceId: typeof data.sourceId === 'string' ? data.sourceId : 'legacy',
          });
        } catch (error) {
          console.warn(`[ChipOS] SOLO Artifact state relay failed: ${String(error)}`);
        }
        break;
      }

      case 'toggleSurfaceMode':
        await vscode.commands.executeCommand('workbench.action.chipos.toggleInlineSolo', {
          soloLayout: typeof msg.soloLayout === 'object' && msg.soloLayout ? msg.soloLayout : undefined,
        });
        break;

      case 'settingChange': {
        const key = msg.key as string;
        const value = msg.value;
        const config = vscode.workspace.getConfiguration('chipos');
        if (key === 'showThinking') {
          config.update('showThinking', value, vscode.ConfigurationTarget.Global);
        } else if (key === 'autoApproveMode') {
          config.update('autoApproveMode', value, vscode.ConfigurationTarget.Global);
        } else if (key === 'dynamicSkill.enabled') {
          config.update('dynamicSkill.enabled', value, vscode.ConfigurationTarget.Global);
        }
        break;
      }

      case 'clearHistory':
        if (sessionId) {
          this._lintMiddleware.clearSession(sessionId);
        } else {
          this._lintMiddleware.clearAll();
        }
        break;

      case 'persistState': {
        // Save webview state to globalState for cross-restart persistence
        const stateData = msg as Record<string, unknown>;
        // Remove the 'type' field before storing
        const { type: _type, ...payload } = stateData;
        this._context.globalState.update(ChatPanelProvider._STATE_KEY, payload);
        break;
      }

      case 'saveContent': {
        const content = msg.content as string;
        const suggestedName = (msg.suggestedName as string) || 'output.md';
        const workspacePath = settings.getWorkspacePath();
        const defaultUri = vscode.Uri.file(path.join(workspacePath, suggestedName));
        vscode.window
          .showSaveDialog({
            defaultUri,
            filters: { Markdown: ['md'], 'All Files': ['*'] },
          })
          .then((uri) => {
            if (uri) {
              const encoder = new TextEncoder();
              vscode.workspace.fs.writeFile(uri, encoder.encode(content)).then(
                () => {
                  vscode.window.showTextDocument(uri, { preview: true });
                  vscode.window.showInformationMessage(
                    `ChipOS: Saved to ${uri.fsPath}`,
                  );
                },
                (err) => {
                  vscode.window.showErrorMessage(
                    `ChipOS: Save failed – ${err}`,
                  );
                },
              );
            }
          });
        break;
      }

      case 'openFile': {
        const filePath = msg.path as string;
        if (filePath) {
          const workspacePath = settings.getWorkspacePath();
          const fullPath = path.isAbsolute(filePath) ? filePath : path.join(workspacePath, filePath);
          const uri = vscode.Uri.file(fullPath);
          const line = typeof msg.line === 'number' ? msg.line : undefined;
          if (line) {
            const pos = new vscode.Position(line - 1, 0);
            vscode.window.showTextDocument(uri, { preview: true, selection: new vscode.Range(pos, pos) });
          } else {
            vscode.window.showTextDocument(uri, { preview: true });
          }
        }
        break;
      }

      case 'openDiff': {
        const { leftUri, rightUri, title } = msg as {
          leftUri: string;
          rightUri: string;
          title: string;
        };
        vscode.commands.executeCommand(
          'vscode.diff',
          vscode.Uri.file(leftUri),
          vscode.Uri.file(rightUri),
          title || 'ChipOS Diff',
        );
        break;
      }

      case 'openGitDiff': {
        const relativePath = msg.path as string;
        if (relativePath) {
          const workspacePath = settings.getWorkspacePath();
          openGitDiff(relativePath, workspacePath).catch(() => {});
        }
        break;
      }

      case 'undoAllFileChanges': {
        this._undoAllFileChanges(sessionId ?? '');
        break;
      }

      case 'clearFileChanges': {
        this._clearFileChanges(sessionId ?? '');
        break;
      }

      // ── MCP dynamic injection messages ──────────────────────────────
      case 'mcpLoadState': {
        this._postToWebview({ type: 'mcpLoadState', data: this._mcpRegistry.getLoadState() });
        break;
      }

      case 'mcpSaveConfig': {
        const scope = msg.scope as 'global' | 'workspace';
        const servers = msg.servers as Record<string, any>;
        const result = this._mcpRegistry.saveSourceConfig(scope, servers);
        this._postToWebview({
          type: 'mcpStateUpdate',
          data: { ...this._mcpRegistry.getLoadState(), saveResult: result },
        });
        break;
      }

      case 'mcpDeleteServer': {
        const scope = msg.scope as 'global' | 'workspace';
        const serverName = msg.serverName as string;
        this._mcpRegistry.deleteServer(scope, serverName);
        this._postToWebview({
          type: 'mcpStateUpdate',
          data: this._mcpRegistry.getLoadState(),
        });
        break;
      }

      case 'mcpTestConnection': {
        const url = msg.url as string;
        const headers = msg.headers as Record<string, string> | undefined;
        this._mcpRegistry.testConnection(url, headers).then((result) => {
          this._postToWebview({
            type: 'mcpTestResult',
            data: { url, ...result },
          });
        });
        break;
      }
    }
  }

  // -----------------------------------------------------------------------
  // WebSocket -> Extension Host -> Webview (per-session)
  // -----------------------------------------------------------------------

  private static readonly _WS_EVENTS = [
    'status', 'todo', 'chat', 'model_output', 'tool_start', 'tool_result',
    'round_start', 'plan', 'timing_highlight', 'confirm_request', 'confirm_auto_resolved',
    'parallel_progress', 'diff_preview', 'sim_report', 'negotiation_view',
    'coverage_report', 'lint_report', 'task_complete', 'task_summary',
    'loop_progress', 'verification_progress', 'subagent_event',
    'error', 'heartbeat',
    'spec_review',
    'worktree_files_applied', 'pre_review_report', 'ppa_report',
    'model_turn_start', 'model_turn_end',
    'session_restored', 'session_not_found',
    'trace_restored',
    // Gap fix: route per-subgoal sync events through the same pipeline so
    // the webview receives them via the bus.
    'subgoal_synced', 'settings_ack',
  ];

  private _wireWsEvents(ws: WebSocketClient, sessionId: string): void {
    ws.on('connectionChange', (state: ConnectionState, label: string) => {
      console.log(`[StatusBar] session=${sessionId} state=${state} label=${label}`);
      this._postToWebview({ type: 'connectionState', sessionId, state, label });

      // Aggregate connection state across all sessions:
      // If ANY session is CONNECTED → report CONNECTED
      // Else if ANY is CONNECTING/RECONNECTING → report that
      // Else → DISCONNECTED
      let aggregated = ConnectionState.DISCONNECTED;
      for (const [sid, entry] of this._sessions) {
        const s = entry.ws.state;
        console.log(`[StatusBar]   session=${sid} ws.state=${s}`);
        if (s === ConnectionState.CONNECTED) {
          aggregated = ConnectionState.CONNECTED;
          break;
        }
        if (s === ConnectionState.CONNECTING || s === ConnectionState.RECONNECTING) {
          aggregated = s;
        }
      }
      console.log(`[StatusBar] aggregated=${aggregated}`);
      this._onConnectionChange.fire(aggregated);

      const suffix = aggregated === ConnectionState.CONNECTED ? ' · 已连接' : aggregated === ConnectionState.CONNECTING ? ' · 连接中…' : '';
      this.updateViewTitle(`ChipOS${suffix}`);

      if (state === ConnectionState.CONNECTED) {
        try { ws.sendGetSkillTree(); } catch { /* ignore */ }
        // Gap fix (req #5 reverse sync): pull workspace/config.json on
        // connect so the webview reflects on-disk reality (the user may
        // have edited config.json by hand while we were offline).
        try { ws.sendGetSettings(settings.getWorkspacePath()); } catch { /* ignore */ }
      }
    });

    const forward = (msg: Record<string, unknown>) => this._postToWebview(msg);

    for (const eventType of ChatPanelProvider._WS_EVENTS) {
      ws.on(eventType, (data: unknown) => {
        this._pipeline.process(eventType, data, sessionId, forward);
      });
    }

    ws.on('skill_tree', (data: unknown) => {
      if (data && typeof data === 'object') {
        this._onSkillTreeData.fire(data as SkillTreeData);
        this._postToWebview({ type: 'skillTreeData', data });
      }
    });

    ws.on('task_complete', () => {
      setTimeout(() => {
        try { ws.sendGetSkillTree(); } catch { /* ignore */ }
      }, 2000);
    });

    ws.on('skill_created', (data: unknown) => {
      const d = (data && typeof data === 'object') ? data as Record<string, unknown> : {};
      this._postToWebview({ type: 'skill_created', data });
      if (d.ok) {
        // Refresh the skill tree so the newly created skill shows up.
        try { ws.sendGetSkillTree(); } catch { /* ignore */ }
      }
    });

    ws.on('skill_deleted', (data: unknown) => {
      const d = (data && typeof data === 'object') ? data as Record<string, unknown> : {};
      this._postToWebview({ type: 'skill_deleted', data });
      if (d.ok) {
        // Refresh the skill tree so the deleted skill disappears.
        try { ws.sendGetSkillTree(); } catch { /* ignore */ }
      }
    });
  }

  requestSkillTree(): void {
    for (const [, entry] of this._sessions) {
      if (entry.ws.isConnected) {
        try { entry.ws.sendGetSkillTree(); } catch { /* ignore */ }
        return;
      }
    }
  }


  // -----------------------------------------------------------------------
  // @ mention: file search + content resolution
  // -----------------------------------------------------------------------

  private static readonly _BINARY_EXTS = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.svg',
    '.woff', '.woff2', '.ttf', '.eot', '.otf',
    '.zip', '.tar', '.gz', '.bz2', '.7z', '.rar',
    '.exe', '.dll', '.so', '.dylib', '.o', '.a',
    '.pdf', '.doc', '.docx', '.xls', '.xlsx',
    '.mp3', '.mp4', '.wav', '.avi', '.mov',
    '.pyc', '.class', '.wasm',
  ]);

  private static readonly _IGNORE_DIRS = new Set([
    'node_modules', '.git', '__pycache__', '.venv', 'venv',
    'dist', 'build', '.next', '.nuxt', 'target',
  ]);

  private static readonly MAX_FILE_LINES = 500;

  private async _handleSearchFiles(query: string): Promise<void> {
    const workspacePath = settings.getWorkspacePath();
    if (!workspacePath) {
      this._postToWebview({ type: 'fileSearchResults', data: { items: [] } });
      return;
    }

    try {
      const pattern = query ? `**/*${query}*` : '**/*';
      const exclude = '{**/node_modules/**,**/.git/**,**/__pycache__/**,**/dist/**,**/build/**}';
      const uris = await vscode.workspace.findFiles(pattern, exclude, 30);

      // Collect recently opened files for priority sorting
      const recentPaths = new Set<string>();
      for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
          const uri = (tab.input as any)?.uri?.fsPath;
          if (uri) { recentPaths.add(uri); }
        }
      }

      const items: SearchResultItem[] = [];

      // Add matching directories
      const dirSet = new Set<string>();
      for (const uri of uris) {
        const rel = path.relative(workspacePath, uri.fsPath);
        const dir = path.dirname(rel);
        if (dir && dir !== '.' && !dirSet.has(dir)) {
          const dirName = path.basename(dir);
          if (query && dirName.toLowerCase().includes(query.toLowerCase())) {
            dirSet.add(dir);
            items.push({ name: dirName, path: dir, type: 'folder', dir: path.dirname(dir) === '.' ? '' : path.dirname(dir) });
          }
        }
      }

      // Add matching files
      for (const uri of uris) {
        const rel = path.relative(workspacePath, uri.fsPath);
        const fileName = path.basename(rel);
        const dir = path.dirname(rel);
        items.push({
          name: fileName,
          path: rel,
          type: 'file',
          dir: dir === '.' ? '' : dir,
        });
      }

      // Sort: recent files first, then alphabetical
      items.sort((a, b) => {
        const aRecent = recentPaths.has(path.join(workspacePath, a.path)) ? 0 : 1;
        const bRecent = recentPaths.has(path.join(workspacePath, b.path)) ? 0 : 1;
        if (aRecent !== bRecent) { return aRecent - bRecent; }
        if (a.type !== b.type) { return a.type === 'folder' ? -1 : 1; }
        return a.name.localeCompare(b.name);
      });

      this._postToWebview({ type: 'fileSearchResults', data: { items: items.slice(0, 15) } });
    } catch {
      this._postToWebview({ type: 'fileSearchResults', data: { items: [] } });
    }
  }

  private async _resolveContextFiles(
    rawFiles: Array<Record<string, unknown>>,
    workspacePath: string,
  ): Promise<ContextFile[]> {
    const resolved: ContextFile[] = [];

    for (const ref of rawFiles) {
      const refPath = ref.path as string;
      const refType = ref.type as string;
      const fullPath = path.join(workspacePath, refPath);

      if (refType === 'snippet') {
        resolved.push({
          path: refPath,
          type: 'snippet',
          content: (ref.content as string) || null,
          start_line: ref.startLine as number | undefined,
          end_line: ref.endLine as number | undefined,
          language_id: (ref.languageId as string) || undefined,
        });
        continue;
      }

      if (refType === 'folder') {
        try {
          const tree = this._buildDirTree(fullPath, workspacePath, 0, 3);
          resolved.push({ path: refPath, type: 'folder', content: tree });
        } catch {
          resolved.push({ path: refPath, type: 'folder', content: null });
        }
        continue;
      }

      const ext = path.extname(refPath).toLowerCase();
      if (ChatPanelProvider._BINARY_EXTS.has(ext)) {
        resolved.push({ path: refPath, type: 'file', binary: true });
        continue;
      }

      try {
        const raw = fs.readFileSync(fullPath, 'utf-8');
        const lines = raw.split('\n');
        const truncated = lines.length > ChatPanelProvider.MAX_FILE_LINES;
        const content = truncated
          ? lines.slice(0, ChatPanelProvider.MAX_FILE_LINES).join('\n') + '\n... (truncated)'
          : raw;
        resolved.push({
          path: refPath,
          type: 'file',
          content,
          truncated,
          line_count: lines.length,
        });
      } catch {
        resolved.push({ path: refPath, type: 'file', content: null });
      }
    }

    return resolved;
  }

  private _buildDirTree(dirPath: string, workspacePath: string, depth: number, maxDepth: number): string {
    if (depth >= maxDepth) { return ''; }
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const indent = '  '.repeat(depth);
    const lines: string[] = [];

    for (const entry of entries) {
      if (ChatPanelProvider._IGNORE_DIRS.has(entry.name)) { continue; }
      if (entry.name.startsWith('.')) { continue; }

      if (entry.isDirectory()) {
        lines.push(`${indent}${entry.name}/`);
        const sub = this._buildDirTree(path.join(dirPath, entry.name), workspacePath, depth + 1, maxDepth);
        if (sub) { lines.push(sub); }
      } else {
        lines.push(`${indent}${entry.name}`);
      }
    }
    return lines.join('\n');
  }

  /**
   * Undo all file changes by running git checkout/clean, then clear tracking.
   */
  private async _undoAllFileChanges(sessionId: string): Promise<void> {
    const session = this._sessions.get(sessionId);
    if (!session || !session.fileChanges.size) {
      return;
    }

    const workspacePath = settings.getWorkspacePath();
    const files = Array.from(session.fileChanges.values());
    const tracked = files.filter((f) => f.action === 'modified').map((f) => f.path);
    const untracked = files.filter((f) => f.action === 'created').map((f) => f.path);

    const confirm = await vscode.window.showWarningMessage(
      `Undo all ${files.length} file changes? This cannot be undone.`,
      { modal: true },
      'Undo All',
    );
    if (confirm !== 'Undo All') {
      return;
    }

    try {
      // Revert tracked (modified) files
      if (tracked.length) {
        await new Promise<void>((resolve, reject) => {
          execFile('git', ['checkout', 'HEAD', '--', ...tracked], { cwd: workspacePath, timeout: 10000 }, (err) => {
            if (err) reject(err); else resolve();
          });
        });
      }
      // Remove untracked (created) files
      if (untracked.length) {
        for (const f of untracked) {
          const fullPath = path.join(workspacePath, f);
          try { fs.unlinkSync(fullPath); } catch { /* already gone */ }
        }
      }

      session.fileChanges.clear();
      this._postToWebview({
        type: 'fileChanges',
        sessionId,
        data: { files: [] },
      });
      vscode.window.showInformationMessage(`ChipOS: Reverted ${files.length} file(s).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`ChipOS: Undo failed – ${msg}`);
    }
  }

  /**
   * Clear file change tracking for a session without reverting files on disk.
   */
  private _clearFileChanges(sessionId: string): void {
    const session = this._sessions.get(sessionId);
    if (!session || !session.fileChanges.size) return;

    session.fileChanges.clear();
    this._postToWebview({
      type: 'fileChanges',
      sessionId,
      data: { files: [] },
    });
  }

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  private _postToWebview(msg: Record<string, unknown>): void {
    this._onDidPostMessage.fire(msg);
    this._view?.webview.postMessage(msg);
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const mediaDirs = [
      path.join(this._extensionUri.fsPath, 'dist', 'webview', 'media'),
    ];

    let htmlContent = '';
    let mediaDir = '';

    for (const dir of mediaDirs) {
      const htmlPath = path.join(dir, 'chat.html');
      if (fs.existsSync(htmlPath)) {
        htmlContent = fs.readFileSync(htmlPath, 'utf8');
        mediaDir = dir;
        break;
      }
    }

    if (!htmlContent) {
      return `<!DOCTYPE html><html><body><p>Error: chat.html not found.</p></body></html>`;
    }

    const nonce = getNonce();
    const cssUri = webview.asWebviewUri(
      vscode.Uri.file(path.join(mediaDir, 'chat.css')),
    );
    const jsUri = webview.asWebviewUri(
      vscode.Uri.file(path.join(mediaDir, 'chat.js')),
    );
    const cspSource = webview.cspSource;

    htmlContent = htmlContent.replace(/<!-- NONCE -->/g, nonce);
    htmlContent = htmlContent.replace(/<!-- CSS_URI -->/g, cssUri.toString());
    htmlContent = htmlContent.replace(/<!-- JS_URI -->/g, jsUri.toString());
    htmlContent = htmlContent.replace(/<!-- CSP_SOURCE -->/g, cspSource);
    htmlContent = htmlContent.replace(/<!-- SURFACE_MODE -->/g, this._surfaceMode === 'solo' ? 'chipos-solo' : 'chipos-ide');

    return htmlContent;
  }
}

function getNonce(): string {
  let text = '';
  const possible =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
