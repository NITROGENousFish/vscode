import * as path from 'path';
import * as vscode from 'vscode';
import type { ChatPanelProvider } from '../main_panel_logic/ChatPanelProvider';

interface ArtifactItem {
  id: string;
  label: string;
  detail: string;
  kind: string;
  path?: string;
}

interface SurfaceMessage {
  command?: string;
  path?: string;
  url?: string;
}

/**
 * Owns SOLO's full-height detail shell. The shell lives in the editor area so
 * files, terminals, browsers and future EDA previews can replace it using the
 * normal VS Code editor lifecycle without borrowing the native bottom Panel.
 */
export class ArtifactSurfaces implements vscode.Disposable {
  private readonly _disposables: vscode.Disposable[] = [];
  private readonly _artifacts = new Map<string, ArtifactItem>();
  private _toolsPanel?: vscode.WebviewPanel;
  private _status = '等待 Agent 输出';

  constructor(
    private readonly _extensionUri: vscode.Uri,
    chatProvider: ChatPanelProvider,
  ) {
    this._disposables.push(chatProvider.onDidPostMessage(message => {
      this._ingest(message);
      this._broadcast();
    }));
  }

  showTools(): void {
    if (this._toolsPanel) {
      this._toolsPanel.reveal(vscode.ViewColumn.Active, true);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'chipos.soloDetail',
      'Chip OS Solo',
      { viewColumn: vscode.ViewColumn.Active, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [this._extensionUri],
      },
    );
    this._toolsPanel = panel;
    this._configure(panel.webview);
    panel.onDidDispose(() => {
      if (this._toolsPanel === panel) {
        this._toolsPanel = undefined;
      }
    });
  }

  closeTools(): void {
    this._toolsPanel?.dispose();
    this._toolsPanel = undefined;
  }

  dispose(): void {
    this.closeTools();
    for (const disposable of this._disposables) {
      disposable.dispose();
    }
  }

  private _configure(webview: vscode.Webview): void {
    webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };
    webview.html = this._html(webview);
    webview.onDidReceiveMessage(message => this._handleMessage(message as SurfaceMessage));
  }

  private async _handleMessage(message: SurfaceMessage): Promise<void> {
    switch (message.command) {
      case 'openArtifact':
        await this._openArtifact(message.path);
        return;
      case 'newFile':
        await vscode.commands.executeCommand('workbench.action.files.newUntitledFile');
        return;
      case 'openFile':
        await vscode.commands.executeCommand('workbench.action.files.openFile');
        return;
      case 'openFolder':
        await vscode.commands.executeCommand('workbench.action.files.openFolder');
        return;
      case 'remote':
        await vscode.commands.executeCommand('workbench.action.remote.showMenu');
        return;
      case 'terminalEditor':
        await vscode.commands.executeCommand('workbench.action.createTerminalEditor');
        return;
      case 'newDocument': {
        const document = await vscode.workspace.openTextDocument({
          language: 'markdown',
          content: '# Chip OS Document\n\n',
        });
        await vscode.window.showTextDocument(document, { preview: false });
        return;
      }
      case 'settings':
        await vscode.commands.executeCommand('workbench.action.openSettings', 'chipos');
        return;
      case 'mcpSettings':
        await vscode.commands.executeCommand('chipos.openMcpSettings');
        return;
      case 'browserNative':
        await this._openBrowser(message.url, false);
        return;
      case 'browserExternal':
        await this._openBrowser(message.url, true);
        return;
    }
  }

  private async _openArtifact(filePath: string | undefined): Promise<void> {
    if (!filePath) {
      return;
    }
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
    const uri = path.isAbsolute(filePath)
      ? vscode.Uri.file(filePath)
      : folder
        ? vscode.Uri.joinPath(folder, filePath)
        : undefined;
    if (!uri) {
      await vscode.window.showWarningMessage('请先打开工程目录，再预览 Agent 产物。');
      return;
    }
    await vscode.window.showTextDocument(uri, { preview: true });
  }

  private async _openBrowser(rawUrl: string | undefined, external: boolean): Promise<void> {
    const input = rawUrl?.trim();
    if (!input) {
      return;
    }
    const value = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `http://${input}`;
    let uri: vscode.Uri;
    try {
      uri = vscode.Uri.parse(value, true);
    } catch {
      await vscode.window.showWarningMessage('请输入有效的 HTTP 或 HTTPS 地址。');
      return;
    }
    if (uri.scheme !== 'http' && uri.scheme !== 'https') {
      await vscode.window.showWarningMessage('预览仅支持 HTTP 或 HTTPS 地址。');
      return;
    }
    if (external) {
      await vscode.env.openExternal(uri);
    } else {
      await vscode.commands.executeCommand('simpleBrowser.show', uri.toString(true));
    }
  }

  private _ingest(message: Record<string, unknown>): void {
    const type = typeof message.type === 'string' ? message.type : '';
    const data = message.data && typeof message.data === 'object'
      ? message.data as Record<string, unknown>
      : message;

    if (type === 'connectionState') {
      this._status = typeof message.label === 'string' ? message.label : '连接状态已更新';
    } else if (type === 'status' || type === 'model_output' || type === 'tool_start') {
      this._status = this._firstString(data, ['message', 'status', 'name', 'tool']) ?? 'Agent 正在执行';
    } else if (type === 'task_complete') {
      this._status = '任务已完成';
    } else if (type === 'error') {
      this._status = this._firstString(data, ['message', 'error']) ?? '任务执行失败';
    }

    if (type === 'fileChanges') {
      const files = Array.isArray(data.files) ? data.files : [];
      for (const file of files) {
        if (!file || typeof file !== 'object') {
          continue;
        }
        const entry = file as Record<string, unknown>;
        const filePath = this._firstString(entry, ['path', 'file', 'filePath', 'relativePath']);
        if (filePath) {
          this._addFile(filePath, this._firstString(entry, ['status', 'kind']) ?? 'changed');
        }
      }
      return;
    }

    if (type === 'diff_preview' || type === 'tool_result') {
      const filePath = this._firstString(data, ['path', 'file', 'file_path', 'filePath', 'relativePath']);
      if (filePath) {
        this._addFile(filePath, type === 'diff_preview' ? 'diff' : 'output');
      }
    }

    const reportLabels: Record<string, string> = {
      sim_report: 'Simulation Report',
      coverage_report: 'Coverage Report',
      lint_report: 'Lint Report',
      ppa_report: 'PPA Report',
      spec_review: 'Specification Review',
      pre_review_report: 'Review Report',
      task_summary: 'Task Summary',
      negotiation_view: 'Negotiation Result',
    };
    const reportLabel = reportLabels[type];
    if (reportLabel) {
      const id = `${type}:${String(message.sessionId ?? 'active')}`;
      this._artifacts.set(id, {
        id,
        label: reportLabel,
        detail: this._firstString(data, ['summary', 'message', 'title']) ?? 'Agent output',
        kind: 'report',
      });
    }
  }

  private _addFile(filePath: string, kind: string): void {
    const id = `file:${filePath}`;
    this._artifacts.set(id, {
      id,
      label: path.basename(filePath),
      detail: filePath,
      path: filePath,
      kind,
    });
  }

  private _firstString(data: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      if (typeof data[key] === 'string' && data[key]) {
        return data[key] as string;
      }
    }
    return undefined;
  }

  private _broadcast(): void {
    this._toolsPanel?.webview.postMessage({
      type: 'artifactState',
      status: this._status,
      artifacts: Array.from(this._artifacts.values()),
    });
  }

  private _html(webview: vscode.Webview): string {
    const nonce = `${Date.now()}${Math.random().toString(16).slice(2)}`;
    const configuration = vscode.workspace.getConfiguration('chipos');
    const initialState = JSON.stringify({
      status: this._status,
      artifacts: Array.from(this._artifacts.values()),
      configuration: {
        backendUrl: configuration.get<string>('backendUrl', 'ws://127.0.0.1:8000/ws/agent'),
        model: configuration.get<string>('model', '') || '未配置',
        provider: configuration.get<string>('provider', 'auto'),
        approve: configuration.get<string>('autoApproveMode', 'standard'),
      },
    }).replace(/</g, '\\u003c');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <style>
    :root { color-scheme: light dark; }
    * { box-sizing: border-box; }
    body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size)/1.45 var(--vscode-font-family); }
    button, input { color: inherit; font: inherit; }
    button { cursor: pointer; }
    .shell { min-height: 100vh; display: flex; flex-direction: column; }
    .solo-tabs { position: sticky; top: 0; z-index: 5; min-height: 42px; display: flex; align-items: stretch; padding: 0 10px; border-bottom: 1px solid var(--vscode-editorGroup-border); background: var(--vscode-editorGroupHeader-tabsBackground); }
    .tabs-scroll { display: flex; min-width: 0; overflow-x: auto; }
    .tab, .plus { min-width: 0; padding: 0 14px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--vscode-tab-inactiveForeground); white-space: nowrap; }
    .tab:hover, .plus:hover { color: var(--vscode-tab-activeForeground); background: var(--vscode-toolbar-hoverBackground); }
    .tab.active { color: var(--vscode-tab-activeForeground); border-bottom-color: var(--vscode-focusBorder); background: var(--vscode-tab-activeBackground); }
    .tab:focus-visible, .plus:focus-visible, .action:focus-visible, .artifact:focus-visible, .primary:focus-visible, input:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
    .plus-wrap { position: relative; margin-left: auto; flex: 0 0 auto; }
    .plus { height: 100%; min-width: 38px; padding: 0 12px; font-size: 19px; }
    .plus-menu { position: absolute; top: 38px; right: 0; width: 220px; display: none; padding: 5px; border: 1px solid var(--vscode-menu-border, var(--vscode-editorGroup-border)); border-radius: 6px; background: var(--vscode-menu-background); color: var(--vscode-menu-foreground); box-shadow: 0 8px 24px var(--vscode-widget-shadow); }
    .plus-menu.open { display: grid; }
    .menu-item { padding: 7px 9px; border: 0; border-radius: 4px; background: transparent; color: inherit; text-align: left; }
    .menu-item:hover { background: var(--vscode-menu-selectionBackground); color: var(--vscode-menu-selectionForeground); }
    main { flex: 1; min-height: 0; }
    .page { display: none; min-height: calc(100vh - 43px); padding: clamp(20px, 4vw, 52px); }
    .page.active { display: block; }
    .hero { max-width: 760px; margin: 0 auto 28px; }
    .eyebrow { margin-bottom: 7px; color: var(--vscode-descriptionForeground); font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
    h1 { margin: 0 0 8px; font-size: clamp(23px, 3vw, 34px); line-height: 1.18; font-weight: 600; }
    h2 { margin: 28px 0 10px; font-size: 13px; font-weight: 600; }
    p { margin: 0; color: var(--vscode-descriptionForeground); }
    .status-line { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--vscode-testing-iconPassed); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; max-width: 900px; margin: 0 auto; }
    .action, .config-card, .artifact { min-height: 96px; padding: 15px; border: 1px solid var(--vscode-widget-border, var(--vscode-editorGroup-border)); border-radius: 8px; background: var(--vscode-sideBar-background); text-align: left; }
    .action { display: flex; flex-direction: column; justify-content: space-between; }
    .action:hover, .artifact:hover { border-color: var(--vscode-focusBorder); background: var(--vscode-list-hoverBackground); }
    .action strong, .artifact strong { display: block; margin-bottom: 5px; font-weight: 600; }
    .action small, .artifact small, .config-card small { display: block; color: var(--vscode-descriptionForeground); }
    .config-card code { display: block; margin-top: 9px; overflow: hidden; color: var(--vscode-textPreformat-foreground); text-overflow: ellipsis; white-space: nowrap; }
    .section { max-width: 900px; margin: 0 auto; }
    .artifact-list { display: grid; gap: 7px; }
    .artifact { width: 100%; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; padding: 11px 13px; }
    .artifact .copy { min-width: 0; overflow: hidden; }
    .artifact strong, .artifact small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kind { align-self: center; padding: 2px 7px; border-radius: 10px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-size: 10px; text-transform: uppercase; }
    .empty { padding: 28px; border: 1px dashed var(--vscode-widget-border, var(--vscode-editorGroup-border)); border-radius: 8px; color: var(--vscode-descriptionForeground); text-align: center; }
    .browser { max-width: 1100px; height: calc(100vh - 120px); min-height: 420px; margin: 0 auto; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--vscode-editorGroup-border); border-radius: 8px; background: var(--vscode-editor-background); }
    .preview-tab { width: max-content; padding: 9px 16px; border-right: 1px solid var(--vscode-editorGroup-border); border-bottom: 1px solid var(--vscode-focusBorder); background: var(--vscode-tab-activeBackground); }
    .browser-bar { display: flex; gap: 7px; padding: 8px; border-bottom: 1px solid var(--vscode-editorGroup-border); background: var(--vscode-sideBar-background); }
    .browser-bar input, .vnc-form input { min-width: 0; flex: 1; height: 30px; padding: 0 10px; border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); }
    .icon-button, .primary { min-height: 30px; padding: 4px 10px; border: 1px solid var(--vscode-button-border, transparent); border-radius: 5px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
    .icon-button:hover { background: var(--vscode-button-secondaryHoverBackground); }
    .primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
    .primary:hover { background: var(--vscode-button-hoverBackground); }
    .browser-viewport { flex: 1; display: grid; place-items: center; padding: 28px; background: color-mix(in srgb, var(--vscode-editor-background) 92%, var(--vscode-foreground)); }
    .placeholder { max-width: 520px; text-align: center; }
    .placeholder-mark { width: 54px; height: 54px; display: grid; place-items: center; margin: 0 auto 14px; border: 1px solid var(--vscode-editorGroup-border); border-radius: 12px; color: var(--vscode-descriptionForeground); font-size: 22px; }
    .vnc-form { max-width: 720px; display: flex; gap: 8px; margin: 22px auto; }
    @media (max-width: 700px) { .tab { padding: 0 9px; } .page { padding: 18px; } .grid { grid-template-columns: 1fr; } .browser-bar { flex-wrap: wrap; } .browser-bar input { flex-basis: 100%; order: -1; } }
  </style>
</head>
<body>
  <div class="shell">
    <nav class="solo-tabs" aria-label="SOLO 工具">
      <div class="tabs-scroll">
        <button class="tab" data-tab="settings">设置</button>
        <button class="tab active" data-tab="editor">编辑器</button>
        <button class="tab" data-tab="agent">智能体</button>
        <button class="tab" data-tab="mcp">MCP</button>
        <button class="tab" data-tab="browser">浏览器</button>
      </div>
      <div class="plus-wrap">
        <button id="plus" class="plus" aria-label="添加工具" aria-expanded="false">+</button>
        <div id="plusMenu" class="plus-menu" role="menu">
          <button class="menu-item" data-tab="editor" role="menuitem">编辑器</button>
          <button class="menu-item" data-command="newDocument" role="menuitem">文档</button>
          <button class="menu-item" data-command="terminalEditor" role="menuitem">终端</button>
          <button class="menu-item" data-tab="browser" role="menuitem">浏览器</button>
          <button class="menu-item" data-tab="changes" role="menuitem">代码变更</button>
          <button class="menu-item" data-tab="figma" role="menuitem">Figma</button>
          <button class="menu-item" data-tab="vnc" role="menuitem">VNC</button>
          <button class="menu-item" data-tab="eda" role="menuitem">EDA 预览</button>
          <button class="menu-item" data-tab="agent" role="menuitem">智能体</button>
          <button class="menu-item" data-tab="mcp" role="menuitem">MCP</button>
        </div>
      </div>
    </nav>
    <main>
      <section class="page" data-page="settings">
        <div class="hero"><div class="eyebrow">Chip OS</div><h1>设置</h1><p>配置 Agent 连接、模型与自动执行策略。</p></div>
        <div id="configuration" class="grid"></div>
        <div class="section"><h2>管理</h2><button class="action" data-command="settings"><strong>打开完整设置</strong><small>在 VS Code 设置编辑器中查看全部 ChipOS 选项</small></button></div>
      </section>
      <section class="page active" data-page="editor">
        <div class="hero"><div class="eyebrow">SOLO Workspace</div><h1>要从哪里开始？</h1><p>在右侧详情区打开工程、文件、终端或远程环境；Agent 对话会始终留在中间。</p></div>
        <div class="grid">
          <button class="action" data-command="openFolder"><strong>打开工程</strong><small>选择本地工作目录</small></button>
          <button class="action" data-command="newFile"><strong>新建文件</strong><small>创建未命名编辑器</small></button>
          <button class="action" data-command="openFile"><strong>打开文件</strong><small>预览代码与生成产物</small></button>
          <button class="action" data-command="remote"><strong>连接远程环境</strong><small>SSH、Tunnel 与远程工作区入口</small></button>
          <button class="action" data-command="terminalEditor"><strong>打开终端</strong><small>终端在详情编辑区运行，不占用底部 Panel</small></button>
          <button class="action" data-tab="eda"><strong>EDA 预览</strong><small>仿真、波形、覆盖率与 PPA 产物</small></button>
        </div>
        <div class="section"><h2>最近产物</h2><div class="artifact-list" data-artifacts="recent"></div></div>
      </section>
      <section class="page" data-page="agent">
        <div class="hero"><div class="eyebrow">Live Output</div><h1>智能体产物</h1><p>文件、Diff、报告和执行状态会在这里实时更新。</p><div class="status-line"><span class="status-dot"></span><span id="status"></span></div></div>
        <div class="section"><div class="artifact-list" data-artifacts="all"></div></div>
      </section>
      <section class="page" data-page="mcp">
        <div class="hero"><div class="eyebrow">Model Context Protocol</div><h1>MCP</h1><p>管理 ChipOS Agent 可以调用的外部工具与数据服务。</p></div>
        <div class="grid">
          <button class="action" data-command="mcpSettings"><strong>MCP Servers</strong><small>在 ChipOS 中配置、启用和检查服务器状态</small></button>
          <div class="config-card"><small>当前状态</small><code>等待 MCP 服务配置</code></div>
        </div>
      </section>
      <section class="page" data-page="browser">
        <div class="browser">
          <div class="preview-tab">预览</div>
          <div class="browser-bar"><button class="icon-button" type="button" aria-label="后退">←</button><button class="icon-button" type="button" aria-label="前进">→</button><button class="icon-button" type="button" aria-label="刷新">↻</button><input id="browserUrl" value="http://localhost:3000" aria-label="预览地址"><button id="openBrowser" class="primary" type="button">打开预览</button><button id="openExternal" class="icon-button" type="button">外部打开</button></div>
          <div class="browser-viewport"><div class="placeholder"><div class="placeholder-mark">◎</div><h1>Web 产物预览</h1><p>输入开发服务器地址后，在受 VS Code 管理的浏览器编辑器中打开；这里保留 Trae 式浏览器工具入口和地址状态。</p></div></div>
        </div>
      </section>
      <section class="page" data-page="changes">
        <div class="hero"><div class="eyebrow">Source Changes</div><h1>代码变更</h1><p>Agent 触及的文件和 Diff 会聚合到这里，点击即可用原生编辑器预览。</p></div>
        <div class="section"><div class="artifact-list" data-artifacts="files"></div></div>
      </section>
      <section class="page" data-page="figma"><div class="hero"><div class="eyebrow">Design Tool</div><h1>Figma</h1><p>已预留设计稿上下文入口；后续可在此连接 Figma MCP 或产品内置设计服务。</p></div><div class="empty">尚未连接 Figma 服务</div></section>
      <section class="page" data-page="vnc"><div class="hero"><div class="eyebrow">Remote Desktop</div><h1>VNC 预览</h1><p>为后续远程 EDA 桌面和仿真 GUI 预留的专用工具页。</p></div><div class="vnc-form"><input id="vncUrl" value="http://localhost:6080/vnc.html" aria-label="VNC 地址"><button id="openVnc" class="primary">连接预览</button></div><div class="empty">输入 noVNC HTTP 地址后，可在受管理的浏览器编辑器中打开。VNC 凭据不会由此页面保存。</div></section>
      <section class="page" data-page="eda"><div class="hero"><div class="eyebrow">Hardware Preview</div><h1>EDA 产物</h1><p>仿真、波形、覆盖率、Lint、PPA 与规格审查输出共用这一详情入口。</p></div><div class="section"><div class="artifact-list" data-artifacts="eda"></div></div></section>
    </main>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const saved = vscode.getState() || {};
    let state = ${initialState};
    let activePage = saved.activePage || 'editor';
    const plus = document.getElementById('plus');
    const plusMenu = document.getElementById('plusMenu');
    const post = (command, extra = {}) => vscode.postMessage({ command, ...extra });

    const setPage = page => {
      activePage = page;
      document.querySelectorAll('[data-page]').forEach(node => node.classList.toggle('active', node.dataset.page === page));
      document.querySelectorAll('.tab[data-tab]').forEach(node => node.classList.toggle('active', node.dataset.tab === page));
      plusMenu.classList.remove('open'); plus.setAttribute('aria-expanded', 'false');
      vscode.setState({ ...saved, activePage: page, browserUrl: document.getElementById('browserUrl').value });
    };

    const renderArtifacts = (host, items) => {
      host.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = 'Agent 生成的文件、Diff 和报告会实时显示在这里。'; host.append(empty); return;
      }
      for (const item of items) {
        const card = document.createElement(item.path ? 'button' : 'div'); card.className = 'artifact';
        const copy = document.createElement('span'); copy.className = 'copy';
        const title = document.createElement('strong'); title.textContent = item.label;
        const detail = document.createElement('small'); detail.textContent = item.detail;
        const kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = item.kind;
        copy.append(title, detail); card.append(copy, kind);
        if (item.path) card.addEventListener('click', () => post('openArtifact', { path: item.path }));
        host.append(card);
      }
    };

    const render = () => {
      document.getElementById('status').textContent = state.status;
      const files = state.artifacts.filter(item => item.path);
      const edaKinds = new Set(['report', 'simulation', 'coverage', 'lint', 'ppa', 'review']);
      document.querySelectorAll('[data-artifacts]').forEach(host => {
        const kind = host.dataset.artifacts;
        const items = kind === 'recent' ? state.artifacts.slice(-5).reverse() : kind === 'files' ? files : kind === 'eda' ? state.artifacts.filter(item => edaKinds.has(item.kind) || item.kind === 'report') : state.artifacts;
        renderArtifacts(host, items);
      });
      const config = state.configuration;
      const cards = [['Backend', config.backendUrl], ['Model', config.model], ['Provider', config.provider], ['Approval', config.approve]];
      const configurationHost = document.getElementById('configuration'); configurationHost.replaceChildren();
      for (const [label, value] of cards) { const card = document.createElement('div'); card.className = 'config-card'; const small = document.createElement('small'); small.textContent = label; const code = document.createElement('code'); code.textContent = value; card.append(small, code); configurationHost.append(card); }
    };

    document.querySelectorAll('[data-tab]').forEach(node => node.addEventListener('click', () => setPage(node.dataset.tab)));
    document.querySelectorAll('[data-command]').forEach(node => node.addEventListener('click', () => { post(node.dataset.command); plusMenu.classList.remove('open'); }));
    plus.addEventListener('click', () => { const open = !plusMenu.classList.contains('open'); plusMenu.classList.toggle('open', open); plus.setAttribute('aria-expanded', String(open)); });
    document.addEventListener('click', event => { if (!event.target.closest('.plus-wrap')) { plusMenu.classList.remove('open'); plus.setAttribute('aria-expanded', 'false'); } });
    document.getElementById('openBrowser').addEventListener('click', () => post('browserNative', { url: document.getElementById('browserUrl').value }));
    document.getElementById('openExternal').addEventListener('click', () => post('browserExternal', { url: document.getElementById('browserUrl').value }));
    document.getElementById('openVnc').addEventListener('click', () => post('browserNative', { url: document.getElementById('vncUrl').value }));
    document.getElementById('browserUrl').value = saved.browserUrl || document.getElementById('browserUrl').value;
    window.addEventListener('message', event => { if (event.data?.type === 'artifactState') { state = { ...state, ...event.data }; render(); } });
    setPage(activePage); render();
  </script>
</body>
</html>`;
  }
}
