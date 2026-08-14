import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import type { McpLoadStateData, McpServerConfig, McpSourceDocument, McpSourceScope } from '../protocol_logic/protocol';

const EMPTY_DOC: McpSourceDocument = { version: 1, mcpServers: {} };
const VALID_TRANSPORTS = new Set(['sse', 'streamable_http', 'http']);

export class MCPRegistryService {
  private _globalConfigDir: string;
  private _resolvedDir: string;
  private _currentResolvedPath: string | null = null;
  private _lastContentHash: string | null = null;

  constructor(private _context: vscode.ExtensionContext) {
    const globalUri = _context.globalStorageUri.fsPath;
    this._globalConfigDir = path.join(globalUri, 'mcp');
    this._resolvedDir = path.join(globalUri, 'mcp', 'resolved');
    this._ensureDirs();
  }

  private _ensureDirs(): void {
    for (const dir of [this._globalConfigDir, this._resolvedDir]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  private get _globalConfigPath(): string {
    return path.join(this._globalConfigDir, 'global_mcp.json');
  }

  private get _workspaceConfigPath(): string | null {
    const ws = this._getWorkspacePath();
    if (!ws) return null;
    return path.join(ws, '.chipos', 'mcp.json');
  }

  private _getWorkspacePath(): string | null {
    const folders = vscode.workspace.workspaceFolders;
    return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
  }

  // ── Read / Write source configs ──────────────────────────────────────

  readSourceConfig(scope: McpSourceScope): McpSourceDocument {
    const filePath = scope === 'global' ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath || !fs.existsSync(filePath)) return { ...EMPTY_DOC, mcpServers: {} };
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(raw);
      if (data && typeof data.mcpServers === 'object') {
        return { version: data.version ?? 1, mcpServers: data.mcpServers };
      }
    } catch { /* ignore parse errors */ }
    return { ...EMPTY_DOC, mcpServers: {} };
  }

  saveSourceConfig(
    scope: McpSourceScope,
    servers: Record<string, McpServerConfig>,
  ): { ok: boolean; error?: string } {
    const validation = this._validateServers(servers);
    if (!validation.ok) return validation;

    const filePath = scope === 'global' ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath) return { ok: false, error: 'No workspace open' };

    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const doc: McpSourceDocument = { version: 1, mcpServers: servers };
    fs.writeFileSync(filePath, JSON.stringify(doc, null, 2) + '\n', 'utf-8');

    this.rebuildResolved();
    return { ok: true };
  }

  deleteServer(scope: McpSourceScope, serverName: string): { ok: boolean } {
    const doc = this.readSourceConfig(scope);
    if (!(serverName in doc.mcpServers)) return { ok: false };
    delete doc.mcpServers[serverName];
    const filePath = scope === 'global' ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath) return { ok: false };
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(doc, null, 2) + '\n', 'utf-8');
    this.rebuildResolved();
    return { ok: true };
  }

  // ── Merge & Resolve ──────────────────────────────────────────────────

  rebuildResolved(): void {
    const globalDoc = this.readSourceConfig('global');
    const workspaceDoc = this.readSourceConfig('workspace');

    const merged: Record<string, McpServerConfig> = {
      ...globalDoc.mcpServers,
      ...workspaceDoc.mcpServers,
    };

    const filtered: Record<string, McpServerConfig> = {};
    for (const [name, cfg] of Object.entries(merged)) {
      if (cfg.enabled !== false) {
        filtered[name] = cfg;
      }
    }

    const contentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(filtered, Object.keys(filtered).sort()))
      .digest('hex')
      .slice(0, 16);

    if (contentHash === this._lastContentHash && this._currentResolvedPath) {
      return;
    }

    if (Object.keys(filtered).length === 0) {
      this._currentResolvedPath = null;
      this._lastContentHash = contentHash;
      return;
    }

    const revision = Date.now();
    const resolvedPath = path.join(this._resolvedDir, `rev-${revision}.json`);
    const resolvedDoc = { version: 1, mcpServers: filtered };
    fs.writeFileSync(resolvedPath, JSON.stringify(resolvedDoc, null, 2) + '\n', 'utf-8');

    this._cleanOldRevisions(resolvedPath);
    this._currentResolvedPath = resolvedPath;
    this._lastContentHash = contentHash;
  }

  getCurrentResolvedPath(): string | null {
    return this._currentResolvedPath;
  }

  getLoadState(): McpLoadStateData {
    return {
      global: this.readSourceConfig('global'),
      workspace: this.readSourceConfig('workspace'),
      resolvedPath: this._currentResolvedPath,
    };
  }

  // ── Test Connection ──────────────────────────────────────────────────

  async testConnection(
    url: string,
    headers?: Record<string, string>,
  ): Promise<{ success: boolean; error?: string; latencyMs: number }> {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      const resp = await fetch(url, {
        method: 'GET',
        headers: headers ?? {},
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const latencyMs = Date.now() - start;
      if (resp.ok || resp.status === 405) {
        return { success: true, latencyMs };
      }
      return { success: false, error: `HTTP ${resp.status}`, latencyMs };
    } catch (e: any) {
      return { success: false, error: e.message ?? String(e), latencyMs: Date.now() - start };
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────

  private _validateServers(
    servers: Record<string, McpServerConfig>,
  ): { ok: boolean; error?: string } {
    for (const [name, cfg] of Object.entries(servers)) {
      if (!cfg.transport || !VALID_TRANSPORTS.has(cfg.transport)) {
        return { ok: false, error: `Server "${name}": invalid transport "${cfg.transport}"` };
      }
      if (!cfg.url) {
        return { ok: false, error: `Server "${name}": url is required` };
      }
    }
    return { ok: true };
  }

  private _cleanOldRevisions(keepPath: string): void {
    try {
      const files = fs.readdirSync(this._resolvedDir)
        .filter(f => f.startsWith('rev-') && f.endsWith('.json'))
        .map(f => path.join(this._resolvedDir, f))
        .filter(f => f !== keepPath);
      for (const f of files.slice(0, -2)) {
        try { fs.unlinkSync(f); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }
}
