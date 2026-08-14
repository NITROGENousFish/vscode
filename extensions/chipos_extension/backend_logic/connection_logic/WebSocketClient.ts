import WebSocket from 'ws';
import { EventEmitter } from 'events';
import type {
  ServerMessage,
  ServerMsgType,
  TaskMessage,
  StopMessage,
  ConfirmResponseMessage,
  LLMConfig,
  AutoApproveMode,
  AgentMode,
  ContextFile,
} from '../protocol_logic/protocol';

export enum ConnectionState {
  DISCONNECTED = 0,
  CONNECTING = 1,
  CONNECTED = 2,
  RECONNECTING = 3,
}

const STATE_LABELS: Record<ConnectionState, string> = {
  [ConnectionState.DISCONNECTED]: 'disconnected',
  [ConnectionState.CONNECTING]: 'connecting',
  [ConnectionState.CONNECTED]: 'connected',
  [ConnectionState.RECONNECTING]: 'reconnecting',
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function getFieldText(value: unknown, key: string): string | undefined {
  const record = asRecord(value);
  const field = record?.[key];

  if (typeof field === 'string') {
    return field;
  }

  if (typeof field === 'number' || typeof field === 'boolean') {
    return String(field);
  }

  return undefined;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function formatMessageSummary(type: string, data?: unknown): string {
  const parts = [type];
  const toolName = getFieldText(data, 'tool_name');
  const requestId = getFieldText(data, 'request_id');
  const action = getFieldText(data, 'action');
  const cardType = getFieldText(data, 'card_type');
  const round = getFieldText(data, 'round');

  if (toolName) {
    parts.push(`tool=${toolName}`);
  }
  if (requestId) {
    parts.push(`request=${requestId}`);
  }
  if (action) {
    parts.push(`action=${action}`);
  }
  if (cardType) {
    parts.push(`card=${cardType}`);
  }
  if (round) {
    parts.push(`round=${round}`);
  }

  return parts.join(' ');
}

export interface WebSocketClientOptions {
  url: string;
  sessionId?: string;
  userId?: string;
  autoReconnect?: boolean;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  rejectUnauthorized?: boolean;
  keepAliveIntervalMs?: number;
  pongTimeoutMs?: number;
}

/**
 * TypeScript WebSocket client for the ChipOS backend agent.
 * Mirrors the protocol of frontend/src/ws_agent_client.js
 * but runs in Node.js (Extension Host) using the `ws` library.
 *
 * Emits typed events for each server message type, plus 'connectionChange'.
 */
export class WebSocketClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private _state: ConnectionState = ConnectionState.DISCONNECTED;
  private _intentionalClose = false;
  private _reconnectAttempt = 0;
  private _reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private _keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private _awaitingPong = false;
  private _lastPingAt = 0;
  private _lastActivityAt = 0;

  private get _logPrefix(): string {
    return `[${this.sessionId}]`;
  }

  readonly url: string;
  readonly sessionId: string;
  readonly userId: string;
  private readonly autoReconnect: boolean;
  private readonly reconnectBaseMs: number;
  private readonly reconnectMaxMs: number;
  private readonly rejectUnauthorized: boolean;
  private readonly keepAliveIntervalMs: number;
  private readonly pongTimeoutMs: number;

  constructor(options: WebSocketClientOptions) {
    super();
    this.url = options.url;
    this.sessionId = options.sessionId ?? makeId('s');
    this.userId = options.userId ?? makeId('u');
    this.autoReconnect = options.autoReconnect !== false;
    this.reconnectBaseMs = options.reconnectBaseMs ?? 1000;
    this.reconnectMaxMs = options.reconnectMaxMs ?? 30000;
    this.rejectUnauthorized = options.rejectUnauthorized !== false;
    this.keepAliveIntervalMs = options.keepAliveIntervalMs ?? 15000;
    this.pongTimeoutMs = options.pongTimeoutMs ?? 10000;
  }

  get state(): ConnectionState {
    return this._state;
  }

  get stateLabel(): string {
    return STATE_LABELS[this._state] ?? 'unknown';
  }

  get isConnected(): boolean {
    return this._state === ConnectionState.CONNECTED;
  }

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  connect(): Promise<void> {
    this._intentionalClose = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    this._setState(
      this._reconnectAttempt > 0
        ? ConnectionState.RECONNECTING
        : ConnectionState.CONNECTING,
    );

    return new Promise((resolve, reject) => {
      let settled = false;
      const finishResolve = (): void => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const finishReject = (err: unknown): void => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      const reconnecting = this._reconnectAttempt > 0;
      try {
        this.ws = new WebSocket(this.url, {
          rejectUnauthorized: this.rejectUnauthorized,
        });
      } catch (err) {
        console.error(`${this._logPrefix} WS connect failed: ${formatError(err)}`);
        this._setState(ConnectionState.DISCONNECTED);
        finishReject(err);
        return;
      }

      const socket = this.ws;

      this.ws.on('open', () => {
        if (this.ws !== socket) {
          return;
        }
        this._reconnectAttempt = 0;
        this._markAlive();
        this._startKeepAlive();
        this._setState(ConnectionState.CONNECTED);
        console.log(`${this._logPrefix} WS connected to ${this.url}`);
        if (reconnecting) {
          try {
            this.sendResume();
          } catch (err) {
            console.warn(`${this._logPrefix} WS auto-resume failed: ${formatError(err)}`);
          }
        }
        finishResolve();
      });

      this.ws.on('error', (err) => {
        if (this.ws !== socket) {
          return;
        }
        if (this._state !== ConnectionState.CONNECTED) {
          console.error(`${this._logPrefix} WS connect failed: ${formatError(err)}`);
        }

        if (
          this._state === ConnectionState.CONNECTING &&
          this._reconnectAttempt === 0
        ) {
          finishReject(err);
        }
      });

      this.ws.on('ping', () => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
      });

      this.ws.on('pong', () => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
      });

      this.ws.on('close', (code, reason) => {
        if (this.ws === socket) {
          this.ws = null;
        }
        this._stopKeepAlive();
        const reasonText = reason?.toString() || '';
        if (!this._intentionalClose) {
          console.log(`${this._logPrefix} WS disconnected code=${code} reason=${reasonText || '<none>'}`);
        }
        this._setState(ConnectionState.DISCONNECTED);
        if (!settled) {
          finishReject(
            new Error(
              `WebSocket closed before ready (code=${code}${reasonText ? `, reason=${reasonText}` : ''})`,
            ),
          );
        }
        if (!this._intentionalClose && this.autoReconnect) {
          this._scheduleReconnect();
        }
      });

      this.ws.on('message', (raw: WebSocket.Data) => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
        try {
          const msg: ServerMessage = JSON.parse(raw.toString());
          this._handleMessage(msg);
        } catch {
          this.emit('error', 'Invalid JSON from server');
        }
      });
    });
  }

  close(): void {
    this._intentionalClose = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._stopKeepAlive();
    console.log(`${this._logPrefix} WS disconnected`);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this._setState(ConnectionState.DISCONNECTED);
  }

  // -------------------------------------------------------------------------
  // Sending messages
  // -------------------------------------------------------------------------

  sendTask(
    userQuery: string,
    workspacePath: string,
    contextFiles?: ContextFile[],
    llmConfig?: LLMConfig,
    autoApproveMode?: AutoApproveMode,
    mode?: string,
  ): void {
    const payload: TaskMessage = {
      type: 'task',
      session_id: this.sessionId,
      user_id: this.userId,
      user_query: userQuery,
      workspace_path: workspacePath,
    };
    if (contextFiles && contextFiles.length > 0) {
      payload.context_files = contextFiles;
    }
    if (llmConfig) {
      payload.llm_config = llmConfig;
    }
    if (autoApproveMode) {
      payload.auto_approve_mode = autoApproveMode;
    }
    if (mode) {
      payload.mode = mode as AgentMode;
    }
    this._send(payload);
  }

  sendStop(): void {
    const payload: StopMessage = {
      type: 'stop',
      session_id: this.sessionId,
      user_id: this.userId,
    };
    this._send(payload);
  }

  sendConfirmResponse(
    requestId: string,
    action: string,
    comment?: string,
  ): void {
    const payload: ConfirmResponseMessage = {
      type: 'confirm_response',
      request_id: requestId,
      action,
      comment: comment ?? null,
      session_id: this.sessionId,
      user_id: this.userId,
    };
    this._send(payload);
  }

  sendGetSkillTree(): void {
    this._send({ type: 'get_skill_tree' });
  }

  /**
   * Requirement #5: push settings (model / api_key / base_url / provider …)
   * to the backend so they get persisted into <workspace>/config.json. The
   * backend then resolves the model with priority workspace > env > defaults.
   */
  sendSettings(workspacePath: string, data: Record<string, unknown>): void {
    this._send({
      type: 'settings',
      workspace_path: workspacePath,
      data,
    });
  }

  /**
   * Gap fix (req #5 reverse sync): pull the current workspace/config.json
   * back to the extension. Backend replies on `settings_ack` with
   * `{ok: true, config, kind: 'get'}`.
   */
  sendGetSettings(workspacePath: string): void {
    this._send({
      type: 'get_settings',
      workspace_path: workspacePath,
    });
  }

  /** Send resume message to restore backend session context after reconnect. */
  sendResume(): void {
    this._send({
      type: 'resume',
      session_id: this.sessionId,
    });
  }

  /** Resume by trace_id: load historical conversation from .trace/full/<trace_id>/ */
  sendResumeByTrace(workspacePath: string, traceId: string): void {
    this._send({
      type: 'resume_by_trace',
      workspace_path: workspacePath,
      trace_id: traceId,
    });
  }

  /** Create a new static skill under backend/skills/<name>/SKILL.md. */
  sendCreateSkill(payload: {
    mode: 'manual' | 'path' | 'url';
    name?: string;
    description?: string;
    path?: string;
    url?: string;
    proxy?: string;
  }): void {
    this._send({ type: 'create_skill', ...payload });
  }

  /** Delete a user-created skill under <cwd>/.coderust/skills/<name>/. */
  sendDeleteSkill(name: string): void {
    this._send({ type: 'delete_skill', name });
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _send(payload: object): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket is not connected');
    }

    const message = payload as { type?: string };
    console.log(`${this._logPrefix} >>> ${formatMessageSummary(message.type ?? 'unknown', payload)}`);
    this.ws.send(JSON.stringify(payload));
  }

  private _setState(state: ConnectionState): void {
    this._state = state;
    this.emit('connectionChange', state, STATE_LABELS[state] ?? 'unknown');
  }

  private _markAlive(): void {
    this._awaitingPong = false;
    this._lastPingAt = 0;
    this._lastActivityAt = Date.now();
  }

  private _startKeepAlive(): void {
    this._stopKeepAlive();
    this._markAlive();
    this._keepAliveTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const now = Date.now();
      if (this._awaitingPong && this._lastPingAt > 0 && now - this._lastPingAt > this.pongTimeoutMs) {
        console.warn(`${this._logPrefix} WS pong timeout after ${now - this._lastPingAt}ms, terminating stale socket`);
        this.ws.terminate();
        return;
      }

      try {
        this._awaitingPong = true;
        this._lastPingAt = now;
        this.ws.ping();
      } catch (err) {
        console.warn(`${this._logPrefix} WS ping failed: ${formatError(err)}`);
        this.ws.terminate();
      }
    }, this.keepAliveIntervalMs);
  }

  private _stopKeepAlive(): void {
    if (this._keepAliveTimer) {
      clearInterval(this._keepAliveTimer);
      this._keepAliveTimer = null;
    }
    this._awaitingPong = false;
    this._lastPingAt = 0;
  }

  private _scheduleReconnect(): void {
    if (this._reconnectTimer) {
      return;
    }
    this._reconnectAttempt++;
    const delay = Math.min(
      this.reconnectBaseMs * Math.pow(2, this._reconnectAttempt - 1),
      this.reconnectMaxMs,
    );
    const jitter = Math.random() * delay * 0.3;
    const totalDelay = Math.round(delay + jitter);

    console.log(
      `${this._logPrefix} WS reconnecting in ${totalDelay}ms (attempt ${this._reconnectAttempt})`,
    );
    this._setState(ConnectionState.RECONNECTING);

    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.connect().catch(() => {
        // onclose will trigger next reconnect
      });
    }, totalDelay);
  }

  private _handleMessage(msg: ServerMessage): void {
    const type = msg.type as ServerMsgType;
    console.log(`${this._logPrefix} <<< ${formatMessageSummary(type, msg.data)}`);

    // issue #92: reply to server's application-layer heartbeat so the backend
    // watchdog can tell us apart from a half-open TCP connection. Best-effort;
    // a failed ack just means the next server timeout will catch it.
    if (type === 'heartbeat') {
      try {
        this._send({ type: 'heartbeat_ack' });
      } catch {
        /* socket already gone — onclose will handle it */
      }
    }

    this.emit(type, msg.data);
  }
}
