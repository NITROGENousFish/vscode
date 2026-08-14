'use strict';

const crypto = require('crypto');
const path = require('path');
const vscode = require('vscode');

const SESSION_TYPE = 'chipos';
const LANGUAGE_MODEL_VENDOR = 'chipos';
const LANGUAGE_MODEL_ID = 'backend';
const STORE_KEY = 'chipos.solo.sessions.v1';
const USER_KEY = 'chipos.solo.userId.v1';
const MAX_SESSIONS = 100;
const MAX_TURNS = 200;
const MAX_CONTEXT_BYTES = 64 * 1024;
const TERMINAL_EVENT_TYPES = new Set(['task_complete', 'error']);
const REPORT_EVENT_TYPES = new Set([
	'sim_report',
	'coverage_report',
	'lint_report',
	'ppa_report',
	'pre_review_report',
	'spec_review',
	'task_summary',
	'negotiation_view',
	'review_gate',
]);

let activeService;

function makeId(prefix) {
	const id = typeof crypto.randomUUID === 'function'
		? crypto.randomUUID()
		: `${Date.now()}-${Math.random().toString(36).slice(2)}`;
	return `${prefix}-${id}`;
}

function asRecord(value) {
	return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function textField(value, ...keys) {
	if (typeof value === 'string') {
		return value;
	}
	const record = asRecord(value);
	for (const key of keys) {
		const field = record[key];
		if (typeof field === 'string') {
			return field;
		}
		if (typeof field === 'number' || typeof field === 'boolean') {
			return String(field);
		}
	}
	return '';
}

function shorten(value, limit = 80) {
	const normalized = String(value ?? '').replace(/\s+/g, ' ').trim();
	return normalized.length > limit ? `${normalized.slice(0, limit - 1)}…` : normalized;
}

function fencedJson(value, limit = 6000) {
	let serialized;
	try {
		serialized = JSON.stringify(value, null, 2);
	} catch {
		serialized = String(value);
	}
	if (serialized.length > limit) {
		serialized = `${serialized.slice(0, limit)}\n…`;
	}
	return `\n\n\`\`\`json\n${serialized}\n\`\`\`\n`;
}

function sessionUri(id) {
	return vscode.Uri.parse(`${SESSION_TYPE}://solo/${encodeURIComponent(id)}`);
}

function sessionId(resource) {
	const lastSegment = resource.path.split('/').filter(Boolean).pop();
	return lastSegment ? decodeURIComponent(lastSegment) : resource.toString();
}

function statusForRecord(record) {
	if (typeof record.status === 'number') {
		return record.status;
	}
	return vscode.ChatSessionStatus.Completed;
}

function configuration() {
	return vscode.workspace.getConfiguration('chipos');
}

function configuredWorkspacePath() {
	const configured = configuration().get('solo.workspacePath', '').trim();
	if (!configured) {
		return undefined;
	}
	return path.isAbsolute(configured) ? path.normalize(configured) : undefined;
}

function fallbackWorkspacePath() {
	// A Sessions window uses a synthetic workspace. Only regular workspaces are
	// a valid fallback; Solo must never silently turn an empty workspace into '.'.
	if (vscode.workspace.isAgentSessionsWorkspace) {
		return undefined;
	}
	return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function resolveWorkingDirectory(record) {
	const fromMetadata = typeof record.workspacePath === 'string' && record.workspacePath.trim()
		? record.workspacePath.trim()
		: undefined;
	return fromMetadata || configuredWorkspacePath() || fallbackWorkspacePath();
}

function llmConfig() {
	const config = configuration();
	const model = config.get('model', '').trim();
	if (!model) {
		return undefined;
	}
	let provider = config.get('provider', 'auto');
	if (provider === 'auto') {
		provider = model.toLowerCase().startsWith('claude') ? 'anthropic' : 'openai';
	}
	return {
		api_key: '',
		base_url: '',
		model,
		provider,
		enable_builtin_tools: config.get('enableBuiltinTools', true),
	};
}

class ChipOSSoloService {
	constructor(context) {
		this.context = context;
		this.output = vscode.window.createOutputChannel('ChipOS Solo');
		this.records = new Map();
		this.runtimes = new Map();
		this.saveChain = Promise.resolve();
		this.disposables = [];
		this.userId = context.globalState.get(USER_KEY);
		if (!this.userId) {
			this.userId = makeId('u');
			void context.globalState.update(USER_KEY, this.userId);
		}
		this.load();
	}

	activate() {
		// Chat participants always receive a LanguageModelChat object from the
		// workbench, even when the participant delegates inference to an external
		// service. Publish a session-scoped descriptor so ChipOS never depends on
		// Copilot entitlement or a separately installed VS Code model provider.
		this.disposables.push(vscode.lm.registerLanguageModelChatProvider(LANGUAGE_MODEL_VENDOR, {
			provideLanguageModelChatInformation: async () => [{
				id: LANGUAGE_MODEL_ID,
				name: 'ChipOS Backend',
				family: 'chipos-agent',
				version: '1.0',
				maxInputTokens: 200000,
				maxOutputTokens: 32000,
				capabilities: {},
				isDefault: true,
				isUserSelectable: true,
				targetChatSessionType: SESSION_TYPE,
			}],
			provideLanguageModelChatResponse: async () => {
				throw new Error('ChipOS requests are handled by the native session participant.');
			},
			provideTokenCount: async (_model, value) => Math.ceil(String(value).length / 4),
		}));

		this.controller = vscode.chat.createChatSessionItemController(SESSION_TYPE, async () => this.refresh());
		this.disposables.push(this.controller);

		this.controller.newChatSessionItemHandler = async ({ request }) => {
			const id = makeId('session');
			const now = Date.now();
			const record = {
				id,
				backendSessionId: id,
				label: shorten(request.prompt || request.command || 'New ChipOS task') || 'New ChipOS task',
				created: now,
				updated: now,
				workspacePath: configuredWorkspacePath() || fallbackWorkspacePath(),
				status: vscode.ChatSessionStatus.Completed,
				archived: false,
				turns: [],
				artifacts: [],
				changes: [],
			};
			this.records.set(id, record);
			const item = this.toItem(record);
			this.controller.items.add(item);
			this.queueSave();
			return item;
		};

		this.controller.getChatSessionInputState = () => this.controller.createChatSessionInputState([]);

		if (this.controller.onDidChangeChatSessionItemState) {
			this.disposables.push(this.controller.onDidChangeChatSessionItemState(item => {
				const record = this.getRecord(item.resource);
				if (record) {
					record.archived = !!item.archived;
					record.updated = Date.now();
					this.queueSave();
				}
			}));
		}

		this.participant = vscode.chat.createChatParticipant(
			SESSION_TYPE,
			(request, chatContext, stream, token) => this.handleRequest(request, chatContext, stream, token),
		);
		this.participant.iconPath = new vscode.ThemeIcon('chip');
		this.disposables.push(this.participant);

		this.disposables.push(vscode.chat.registerChatSessionContentProvider(
			SESSION_TYPE,
			{ provideChatSessionContent: (resource, token, providerContext) => this.provideContent(resource, token, providerContext) },
			this.participant,
			{ supportsInterruptions: true },
		));

		this.registerCommands();
		this.refresh();
		this.context.subscriptions.push(this);
		this.output.appendLine(`[Solo] Native ChipOS session provider activated with ${this.records.size} saved session(s).`);
	}

	registerCommands() {
		const register = (id, handler) => this.disposables.push(vscode.commands.registerCommand(id, handler));

		register('chipos.stopTask', resource => this.stop(resource));
		register('chipos.disconnect', resource => this.disconnect(resource));
		register('chipos.solo.confirm', (resource, requestId, action) => this.confirm(resource, requestId, action));
		register('chipos.solo.configureWorkspace', () => this.configureWorkspace());
		register('chipos.openSettings', () => vscode.commands.executeCommand('workbench.action.openSettings', '@ext:chipos.chipos'));
		register('chipos.openChat', () => vscode.commands.executeCommand('workbench.action.sessions.newChat'));
		register('chipos.newSession', () => vscode.commands.executeCommand('workbench.action.sessions.newChat'));
	}

	dispose() {
		for (const runtime of this.runtimes.values()) {
			runtime.dispose();
		}
		this.runtimes.clear();
		for (const disposable of this.disposables.splice(0)) {
			try {
				disposable.dispose();
			} catch (error) {
				this.output.appendLine(`[Solo] Dispose failed: ${String(error)}`);
			}
		}
		this.output.dispose();
	}

	load() {
		const stored = this.context.globalState.get(STORE_KEY, []);
		if (!Array.isArray(stored)) {
			return;
		}
		for (const candidate of stored) {
			const record = asRecord(candidate);
			if (!record.id || typeof record.id !== 'string') {
				continue;
			}
			record.turns = Array.isArray(record.turns) ? record.turns.slice(-MAX_TURNS) : [];
			record.artifacts = Array.isArray(record.artifacts) ? record.artifacts : [];
			record.changes = Array.isArray(record.changes) ? record.changes : [];
			// An extension-host restart cannot preserve a live socket or stream.
			if (record.status === vscode.ChatSessionStatus.InProgress || record.status === vscode.ChatSessionStatus.NeedsInput) {
				record.status = vscode.ChatSessionStatus.Failed;
			}
			this.records.set(record.id, record);
		}
	}

	queueSave() {
		const snapshot = [...this.records.values()]
			.sort((a, b) => (b.updated || 0) - (a.updated || 0))
			.slice(0, MAX_SESSIONS)
			.map(record => ({ ...record, turns: record.turns.slice(-MAX_TURNS) }));
		this.saveChain = this.saveChain
			.then(() => this.context.globalState.update(STORE_KEY, snapshot))
			.catch(error => this.output.appendLine(`[Solo] Failed to save history: ${String(error)}`));
		return this.saveChain;
	}

	refresh() {
		this.controller.items.replace(
			[...this.records.values()]
				.sort((a, b) => (b.updated || 0) - (a.updated || 0))
				.map(record => this.toItem(record)),
		);
	}

	toItem(record) {
		const resource = sessionUri(record.id);
		const item = this.controller.createChatSessionItem(resource, record.label || 'ChipOS task');
		item.iconPath = new vscode.ThemeIcon('chip');
		item.status = statusForRecord(record);
		item.archived = !!record.archived;
		item.description = record.workspacePath ? path.basename(record.workspacePath) : 'Working directory required';
		item.tooltip = record.workspacePath
			? `ChipOS working directory: ${record.workspacePath}`
			: 'Configure chipos.solo.workspacePath before running this task.';
		item.timing = {
			created: record.created || record.updated || Date.now(),
			lastRequestStarted: record.lastRequestStarted,
			lastRequestEnded: record.lastRequestEnded,
		};
		item.metadata = {
			backendSessionId: record.backendSessionId || record.id,
			workspacePath: record.workspacePath,
			artifactCount: record.artifacts.length,
		};
		item.changes = record.changes
			.map(change => this.changedFile(record, change))
			.filter(Boolean);
		return item;
	}

	changedFile(record, change) {
		const resource = this.fileUri(record, change.path, false);
		if (!resource) {
			return undefined;
		}
		const created = change.action === 'created';
		return new vscode.ChatSessionChangedFile(
			resource,
			created ? undefined : resource,
			resource,
			Number(change.additions) || 0,
			Number(change.deletions) || 0,
		);
	}

	getRecord(resource) {
		if (!resource) {
			return undefined;
		}
		const uri = typeof resource === 'string' ? vscode.Uri.parse(resource) : resource;
		return this.records.get(sessionId(uri));
	}

	provideContent(resource, _token, _context) {
		const record = this.getRecord(resource);
		if (!record) {
			// The workbench first loads a synthetic contributed-session resource before
			// ChatService materializes it through newChatSessionItemHandler on Send.
			// There is intentionally no persisted ChipOS record for this draft yet.
			if (resource.scheme === SESSION_TYPE && resource.path.startsWith('/untitled-')) {
				return {
					history: [],
					requestHandler: undefined,
				};
			}
			throw new Error(`ChipOS session not found: ${resource.toString()}`);
		}
		return {
			title: record.label,
			history: this.deserializeHistory(record),
			requestHandler: undefined,
		};
	}

	deserializeHistory(record) {
		const history = [];
		for (const turn of record.turns) {
			history.push(new vscode.ChatRequestTurn(turn.prompt || '', undefined, [], SESSION_TYPE, []));
			const parts = [];
			if (turn.response) {
				parts.push(new vscode.ChatResponseMarkdownPart(turn.response));
			}
			for (const artifact of Array.isArray(turn.artifacts) ? turn.artifacts : []) {
				try {
					parts.push(new vscode.ChatResponseAnchorPart(vscode.Uri.parse(artifact.uri), artifact.label));
				} catch {
					// Ignore a malformed artifact saved by an older bridge version.
				}
			}
			history.push(new vscode.ChatResponseTurn(parts, turn.result || {}, SESSION_TYPE));
		}
		return history;
	}

	async handleRequest(request, chatContext, stream, token) {
		const item = chatContext.chatSessionContext?.chatSessionItem;
		const record = item ? this.getRecord(item.resource) : undefined;
		if (!record) {
			return { errorDetails: { message: 'ChipOS could not resolve this Solo session.' } };
		}

		const workspacePath = resolveWorkingDirectory(record);
		if (!workspacePath) {
			const message = 'ChipOS Solo needs an explicit absolute working directory. Configure `chipos.solo.workspacePath`, then retry this message.';
			stream.markdown(`> **Working directory required**\n> ${message}`);
			stream.button({ command: 'chipos.solo.configureWorkspace', title: 'Configure Working Directory' });
			record.status = vscode.ChatSessionStatus.Failed;
			record.updated = Date.now();
			this.updateItem(record);
			this.queueSave();
			return { errorDetails: { message } };
		}

		if (!record.workspacePath) {
			record.workspacePath = workspacePath;
		}
		record.status = vscode.ChatSessionStatus.InProgress;
		record.lastRequestStarted = Date.now();
		record.lastRequestEnded = undefined;
		record.updated = Date.now();
		this.updateItem(record);
		this.queueSave();

		const runtime = this.runtime(record);
		let outcome;
		try {
			const contextFiles = await this.contextFiles(request, record, token);
			outcome = await runtime.run(request, stream, token, contextFiles);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			stream.markdown(`\n\n> **ChipOS connection error:** ${message}`);
			outcome = { status: 'error', message, response: `> **ChipOS connection error:** ${message}`, artifacts: [] };
		}

		const failed = outcome.status === 'error';
		record.status = failed ? vscode.ChatSessionStatus.Failed : vscode.ChatSessionStatus.Completed;
		record.lastRequestEnded = Date.now();
		record.updated = record.lastRequestEnded;
		record.turns.push({
			prompt: request.prompt,
			response: outcome.response || outcome.message || '',
			artifacts: outcome.artifacts || [],
			created: record.lastRequestStarted,
			result: failed ? { errorDetails: { message: outcome.message || 'ChipOS task failed.' } } : {},
		});
		record.turns = record.turns.slice(-MAX_TURNS);
		this.updateItem(record);
		await this.queueSave();

		if (failed) {
			return { errorDetails: { message: outcome.message || 'ChipOS task failed.' } };
		}
		return { metadata: { chiposSessionId: record.backendSessionId, artifactCount: record.artifacts.length } };
	}

	runtime(record) {
		let runtime = this.runtimes.get(record.id);
		if (!runtime) {
			runtime = new SessionRuntime(this, record);
			this.runtimes.set(record.id, runtime);
		}
		return runtime;
	}

	updateItem(record) {
		this.controller.items.add(this.toItem(record));
	}

	markNeedsInput(record) {
		record.status = vscode.ChatSessionStatus.NeedsInput;
		record.updated = Date.now();
		this.updateItem(record);
		this.queueSave();
	}

	markInProgress(record) {
		record.status = vscode.ChatSessionStatus.InProgress;
		record.updated = Date.now();
		this.updateItem(record);
		this.queueSave();
	}

	async addArtifact(record, label, uri, type, active) {
		if (uri.scheme === 'file') {
			try {
				await vscode.workspace.fs.stat(uri);
			} catch {
				return undefined;
			}
		}
		const key = uri.toString();
		let artifact = record.artifacts.find(candidate => candidate.uri === key);
		if (!artifact) {
			artifact = { label: shorten(label, 48) || path.basename(uri.path) || 'Artifact', uri: key, type };
			record.artifacts.push(artifact);
		} else {
			artifact.label = shorten(label, 48) || artifact.label;
			artifact.type = type || artifact.type;
		}
		active.artifacts = record.artifacts.slice();
		active.stream.reference(uri, uri.scheme === 'file' ? new vscode.ThemeIcon('file') : new vscode.ThemeIcon('link-external'));
		active.stream.anchor(uri, artifact.label);
		record.updated = Date.now();
		this.updateItem(record);
		this.queueSave();
		await this.publishArtifacts(active);
		return artifact;
	}

	async publishArtifacts(active) {
		if (!active.request.toolInvocationToken || active.token.isCancellationRequested) {
			return;
		}
		if (!vscode.lm.tools.some(tool => tool.name === 'setArtifacts')) {
			return;
		}
		try {
			await vscode.lm.invokeTool('setArtifacts', {
				input: { artifacts: active.artifacts.map(({ label, uri, type }) => ({ label, uri, type })) },
				toolInvocationToken: active.request.toolInvocationToken,
			}, active.token);
		} catch (error) {
			this.output.appendLine(`[Solo] setArtifacts unavailable for ${active.record.id}: ${String(error)}`);
		}
	}

	fileUri(record, candidate, allowVirtual = true) {
		if (typeof candidate !== 'string' || !candidate.trim()) {
			return undefined;
		}
		const value = candidate.trim();
		if (/^https?:\/\//i.test(value) || /^file:\/\//i.test(value)) {
			try {
				return vscode.Uri.parse(value);
			} catch {
				return undefined;
			}
		}
		const workspacePath = resolveWorkingDirectory(record);
		if (!workspacePath) {
			return undefined;
		}
		if (!path.isAbsolute(value)) {
			return vscode.Uri.file(path.resolve(workspacePath, value));
		}
		const normalizedWorkspace = path.resolve(workspacePath);
		const normalizedCandidate = path.normalize(value);
		if (normalizedCandidate === normalizedWorkspace || normalizedCandidate.startsWith(`${normalizedWorkspace}${path.sep}`)) {
			return vscode.Uri.file(normalizedCandidate);
		}
		return allowVirtual
			? vscode.Uri.file(path.join(normalizedWorkspace, value.replace(/^[/\\]+/, '')))
			: vscode.Uri.file(normalizedCandidate);
	}

	async resourceArtifact(record, label, value, active) {
		const uri = this.fileUri(record, value, true);
		if (!uri) {
			return;
		}
		const extension = path.extname(uri.path).toLowerCase();
		const type = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(extension)
			? 'screenshot'
			: (uri.scheme === 'http' || uri.scheme === 'https' ? 'devServer' : 'plan');
		await this.addArtifact(record, label, uri, type, active);
	}

	async recordChange(record, data, active) {
		const filePath = textField(data, 'file_path', 'path');
		if (!filePath) {
			return;
		}
		const hunks = Array.isArray(asRecord(data).hunks) ? asRecord(data).hunks : [];
		let additions = 0;
		let deletions = 0;
		for (const hunk of hunks) {
			const hunkRecord = asRecord(hunk);
			const lines = Array.isArray(hunkRecord.lines) ? hunkRecord.lines : [];
			additions += lines.filter(line => typeof line === 'string' && line.startsWith('+') && !line.startsWith('+++')).length;
			deletions += lines.filter(line => typeof line === 'string' && line.startsWith('-') && !line.startsWith('---')).length;
			if (lines.length === 0) {
				additions += Array.isArray(hunkRecord.new_lines) ? hunkRecord.new_lines.length : 0;
				deletions += Array.isArray(hunkRecord.old_lines) ? hunkRecord.old_lines.length : 0;
			}
		}
		let change = record.changes.find(candidate => candidate.path === filePath);
		if (!change) {
			change = { path: filePath, action: asRecord(data).old_content === '' ? 'created' : 'modified', additions: 0, deletions: 0 };
			record.changes.push(change);
		}
		change.additions = Math.max(change.additions || 0, additions);
		change.deletions = Math.max(change.deletions || 0, deletions);
		await this.resourceArtifact(record, `Changed: ${path.basename(filePath)}`, filePath, active);
		this.updateItem(record);
	}

	async contextFiles(request, record, token) {
		const workspacePath = resolveWorkingDirectory(record);
		if (!workspacePath) {
			return [];
		}
		const contextFiles = [];
		for (const reference of request.references || []) {
			if (token.isCancellationRequested) {
				break;
			}
			let uri;
			let range;
			if (reference.value instanceof vscode.Uri) {
				uri = reference.value;
			} else if (reference.value instanceof vscode.Location) {
				uri = reference.value.uri;
				range = reference.value.range;
			}
			if (!uri || uri.scheme !== 'file') {
				continue;
			}
			try {
				const stat = await vscode.workspace.fs.stat(uri);
				const relative = path.relative(workspacePath, uri.fsPath) || path.basename(uri.fsPath);
				if (stat.type & vscode.FileType.Directory) {
					contextFiles.push({ path: relative, type: 'folder' });
					continue;
				}
				const raw = await vscode.workspace.fs.readFile(uri);
				const truncated = raw.byteLength > MAX_CONTEXT_BYTES;
				let content = new TextDecoder().decode(raw.slice(0, MAX_CONTEXT_BYTES));
				let startLine;
				let endLine;
				if (range) {
					const lines = content.split(/\r?\n/);
					startLine = range.start.line + 1;
					endLine = range.end.line + 1;
					content = lines.slice(range.start.line, range.end.line + 1).join('\n');
				}
				contextFiles.push({
					path: relative,
					type: range ? 'snippet' : 'file',
					content,
					truncated,
					binary: false,
					start_line: startLine,
					end_line: endLine,
				});
			} catch (error) {
				this.output.appendLine(`[Solo] Ignored unreadable context ${uri.toString()}: ${String(error)}`);
			}
		}
		return contextFiles;
	}

	stop(resource) {
		const record = resource ? this.getRecord(resource) : undefined;
		if (record) {
			this.runtimes.get(record.id)?.stop();
			return;
		}
		for (const runtime of this.runtimes.values()) {
			runtime.stop();
		}
	}

	disconnect(resource) {
		const record = resource ? this.getRecord(resource) : undefined;
		if (record) {
			this.runtimes.get(record.id)?.dispose();
			this.runtimes.delete(record.id);
			return;
		}
		for (const runtime of this.runtimes.values()) {
			runtime.dispose();
		}
		this.runtimes.clear();
	}

	confirm(resource, requestId, action) {
		const record = this.getRecord(resource);
		const runtime = record && this.runtimes.get(record.id);
		if (!runtime || !requestId || !action) {
			void vscode.window.showWarningMessage('The ChipOS confirmation is no longer active.');
			return;
		}
		runtime.confirm(requestId, action);
		this.markInProgress(record);
	}

	async configureWorkspace() {
		const current = configuredWorkspacePath() || '';
		const value = await vscode.window.showInputBox({
			title: 'ChipOS Solo Working Directory',
			prompt: 'Enter the absolute project directory sent to the ChipOS backend for new Solo sessions.',
			value: current,
			ignoreFocusOut: true,
			validateInput: input => input && path.isAbsolute(input) ? undefined : 'Enter an absolute path.',
		});
		if (!value) {
			return;
		}
		const normalized = path.normalize(value);
		try {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(normalized));
			if (!(stat.type & vscode.FileType.Directory)) {
				throw new Error('The selected path is not a directory.');
			}
			await configuration().update('solo.workspacePath', normalized, vscode.ConfigurationTarget.Global);
			void vscode.window.showInformationMessage(`ChipOS Solo will use ${normalized} for new sessions.`);
		} catch (error) {
			void vscode.window.showErrorMessage(`Cannot use this working directory: ${String(error)}`);
		}
	}
}

class SessionRuntime {
	constructor(service, record) {
		this.service = service;
		this.record = record;
		this.socket = undefined;
		this.connectPromise = undefined;
		this.active = undefined;
		this.eventChain = Promise.resolve();
		this.disposed = false;
	}

	async run(request, stream, token, contextFiles) {
		if (this.active) {
			return { status: 'error', message: 'This ChipOS session is already running a task.', response: '', artifacts: this.record.artifacts.slice() };
		}
		await this.ensureConnected(token);
		if (token.isCancellationRequested) {
			return { status: 'cancelled', message: 'Task cancelled.', response: '', artifacts: this.record.artifacts.slice() };
		}

		const result = new Promise(resolve => {
			this.active = {
				record: this.record,
				request,
				stream,
				token,
				resolve,
				response: '',
				modelText: '',
				artifacts: this.record.artifacts.slice(),
				finished: false,
			};
		});

		const runningRequest = this.active;
		const cancellation = token.onCancellationRequested(() => {
			this.stop();
			setTimeout(() => {
				if (this.active === runningRequest) {
					this.finish('cancelled', 'Task cancelled.');
				}
			}, 1500);
		});
		this.active.cancellation = cancellation;

		const config = configuration();
		const payload = {
			type: 'task',
			session_id: this.record.backendSessionId || this.record.id,
			user_id: this.service.userId,
			user_query: request.prompt,
			workspace_path: resolveWorkingDirectory(this.record),
			auto_approve_mode: config.get('autoApproveMode', 'standard'),
			mode: 'agent',
		};
		if (contextFiles.length) {
			payload.context_files = contextFiles;
		}
		const model = llmConfig();
		if (model) {
			payload.llm_config = model;
		}
		try {
			this.send(payload);
			stream.progress('Connected to ChipOS. Starting task…');
			this.service.output.appendLine(`[Solo:${this.record.id}] >>> task`);
		} catch (error) {
			this.finish('error', error instanceof Error ? error.message : String(error));
		}

		try {
			return await result;
		} finally {
			cancellation.dispose();
			if (this.active?.finished) {
				this.active = undefined;
			}
		}
	}

	async ensureConnected(token) {
		if (this.socket && this.socket.readyState === 1) {
			return;
		}
		if (this.connectPromise) {
			return this.connectPromise;
		}
		this.disposed = false;
		const url = configuration().get('backendUrl', 'ws://127.0.0.1:8000/ws/agent');
		this.connectPromise = new Promise((resolve, reject) => {
			let settled = false;
			let timeout;
			let cancellation;
			const finish = (error) => {
				if (settled) {
					return;
				}
				settled = true;
				clearTimeout(timeout);
				cancellation?.dispose();
				this.connectPromise = undefined;
				error ? reject(error) : resolve();
			};

			let Socket;
			let nodeSocket = false;
			try {
				Socket = require('ws');
				nodeSocket = true;
			} catch {
				Socket = globalThis.WebSocket;
			}
			if (!Socket) {
				finish(new Error('No WebSocket implementation is available in the extension host.'));
				return;
			}

			let socket;
			try {
				socket = nodeSocket
					? new Socket(url, { rejectUnauthorized: configuration().get('rejectUnauthorized', true) })
					: new Socket(url);
			} catch (error) {
				finish(error instanceof Error ? error : new Error(String(error)));
				return;
			}
			this.socket = socket;

			this.listen(socket, 'open', () => {
				if (this.socket !== socket) {
					return;
				}
				this.service.output.appendLine(`[Solo:${this.record.id}] Connected to ${url}`);
				finish();
			});
			this.listen(socket, 'message', event => {
				if (this.socket !== socket) {
					return;
				}
				const raw = event && typeof event === 'object' && 'data' in event ? event.data : event;
				let message;
				try {
					message = JSON.parse(typeof raw === 'string' ? raw : raw.toString());
				} catch {
					this.service.output.appendLine(`[Solo:${this.record.id}] Ignored invalid JSON from backend.`);
					return;
				}
				this.eventChain = this.eventChain
					.then(() => this.handleMessage(message))
					.catch(error => {
						this.service.output.appendLine(`[Solo:${this.record.id}] Event mapping failed: ${String(error)}`);
						if (TERMINAL_EVENT_TYPES.has(message.type)) {
							this.finish('error', String(error));
						}
					});
			});
			this.listen(socket, 'error', error => {
				const message = error?.message || String(error);
				this.service.output.appendLine(`[Solo:${this.record.id}] WebSocket error: ${message}`);
				if (!settled) {
					finish(new Error(message));
				}
			});
			this.listen(socket, 'close', event => {
				if (this.socket === socket) {
					this.socket = undefined;
				}
				const code = typeof event === 'number' ? event : event?.code;
				this.service.output.appendLine(`[Solo:${this.record.id}] WebSocket closed${code ? ` (${code})` : ''}.`);
				if (!settled) {
					finish(new Error('ChipOS backend closed the connection before it became ready.'));
				} else if (this.active && !this.active.finished && !this.disposed) {
					this.finish('error', 'ChipOS backend disconnected before the task completed.');
				}
			});

			timeout = setTimeout(() => {
				try {
					socket.close();
				} catch {
					// Ignore close errors after a connection timeout.
				}
				finish(new Error(`Timed out connecting to ChipOS backend at ${url}.`));
			}, 15000);
			cancellation = token.onCancellationRequested(() => {
				try {
					socket.close();
				} catch {
					// Ignore close errors during cancellation.
				}
				finish(new Error('ChipOS connection cancelled.'));
			});
		});
		return this.connectPromise;
	}

	listen(socket, event, handler) {
		if (typeof socket.on === 'function') {
			socket.on(event, handler);
		} else {
			socket.addEventListener(event, handler);
		}
	}

	send(payload) {
		if (!this.socket || this.socket.readyState !== 1) {
			throw new Error('ChipOS backend is not connected.');
		}
		this.socket.send(JSON.stringify(payload));
	}

	stop() {
		if (!this.active || this.active.finished || !this.socket || this.socket.readyState !== 1) {
			return;
		}
		this.send({
			type: 'stop',
			session_id: this.record.backendSessionId || this.record.id,
			user_id: this.service.userId,
		});
		this.active.stream.progress('Stopping ChipOS task…');
	}

	confirm(requestId, action) {
		this.send({
			type: 'confirm_response',
			request_id: requestId,
			action,
			comment: null,
			session_id: this.record.backendSessionId || this.record.id,
			user_id: this.service.userId,
		});
	}

	dispose() {
		this.disposed = true;
		if (this.active && !this.active.finished) {
			this.finish('cancelled', 'ChipOS session disconnected.');
		}
		try {
			this.socket?.close();
		} catch {
			// Socket may already be closing.
		}
		this.socket = undefined;
	}

	append(markdown) {
		if (!this.active || !markdown) {
			return;
		}
		this.active.response += markdown;
		this.active.stream.markdown(markdown);
	}

	progress(message) {
		if (this.active && message) {
			this.active.stream.progress(shorten(message, 180));
		}
	}

	async handleMessage(message) {
		const active = this.active;
		if (!active || active.finished) {
			return;
		}
		const type = textField(message, 'type');
		const data = message.data;
		this.service.output.appendLine(`[Solo:${this.record.id}] <<< ${type || 'unknown'}`);

		switch (type) {
			case 'heartbeat':
				return;
			case 'status': {
				this.progress(textField(data, 'text', 'message', 'status'));
				return;
			}
			case 'chat': {
				this.append(textField(data, 'content', 'message', 'text'));
				return;
			}
			case 'model_output': {
				const record = asRecord(data);
				const thinking = textField(record, 'thinking');
				if (thinking && configuration().get('showThinking', false)) {
					this.progress(thinking);
				}
				const content = textField(record, 'content', 'text');
				if (!content) {
					return;
				}
				let chunk = content;
				if (record.is_delta === false && active.modelText && content.startsWith(active.modelText)) {
					chunk = content.slice(active.modelText.length);
					active.modelText = content;
				} else {
					active.modelText += content;
				}
				this.append(chunk);
				return;
			}
			case 'tool_start': {
				const tool = textField(data, 'tool_name', 'name') || 'tool';
				const summary = textField(data, 'summary');
				this.progress(summary || `Running ${tool}…`);
				this.append(`\n\n**${tool}**${summary ? ` — ${summary}` : ''}\n`);
				return;
			}
			case 'tool_result': {
				const record = asRecord(data);
				const tool = textField(record, 'tool_name', 'name') || 'tool';
				const summary = textField(record, 'summary');
				const content = textField(record, 'content', 'message');
				if (summary || content) {
					const body = summary || shorten(content, 3000);
					this.append(`\n${record.is_error ? '⚠️' : '✓'} **${tool}:** ${body}\n`);
				}
				if (record.file_path) {
					await this.service.resourceArtifact(this.record, `${tool}: ${path.basename(record.file_path)}`, record.file_path, active);
				}
				return;
			}
			case 'diff_preview': {
				const filePath = textField(data, 'file_path', 'path') || 'file';
				this.progress(`Prepared changes for ${filePath}`);
				this.append(`\n\n**Change ready:** ${filePath}\n`);
				await this.service.recordChange(this.record, data, active);
				return;
			}
			case 'confirm_request': {
				const record = asRecord(data);
				const requestId = textField(record, 'request_id');
				const card = asRecord(record.card_data);
				const title = textField(card, 'title') || textField(record, 'card_type') || 'Confirmation required';
				const body = textField(card, 'content', 'message');
				this.append(`\n\n> **${title}**${body ? `\n> ${body.replace(/\n/g, '\n> ')}` : ''}\n`);
				for (const option of Array.isArray(record.options) ? record.options : []) {
					const optionRecord = asRecord(option);
					const action = textField(optionRecord, 'action_id');
					if (action) {
						active.stream.button({
							command: 'chipos.solo.confirm',
							title: textField(optionRecord, 'label') || action,
							arguments: [sessionUri(this.record.id).toString(), requestId, action],
						});
					}
				}
				this.service.markNeedsInput(this.record);
				return;
			}
			case 'todo': {
				const todos = Array.isArray(asRecord(data).todos) ? asRecord(data).todos : [];
				if (todos.length) {
					const completed = todos.filter(todo => asRecord(todo).status === 'completed').length;
					this.progress(`Plan progress: ${completed}/${todos.length}`);
				}
				return;
			}
			case 'task_complete': {
				const status = textField(data, 'status') || 'success';
				const messageText = textField(data, 'message');
				if (messageText) {
					this.append(`\n\n${messageText}\n`);
				}
				// Each artifact is published when it is discovered. Re-invoking the
				// hidden setArtifacts tool with the same invocation token can remain
				// pending after a streamed request has already produced tool output,
				// which would prevent the task from reaching its terminal state.
				this.finish(status === 'error' ? 'error' : status, messageText || `Task ${status}.`);
				return;
			}
			case 'error': {
				const error = textField(data, 'message', 'error', 'detail') || 'ChipOS backend reported an error.';
				this.append(`\n\n> **Error:** ${error}\n`);
				this.finish('error', error);
				return;
			}
			default:
				if (REPORT_EVENT_TYPES.has(type)) {
					await this.report(type, data, active);
				} else if (type === 'plan' || type === 'parallel_progress' || type === 'verification_progress' || type === 'loop_progress') {
					this.progress(textField(data, 'summary', 'message', 'status', 'phase') || type.replace(/_/g, ' '));
				}
		}
	}

	async report(type, data, active) {
		const title = type.split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
		const summary = textField(data, 'summary', 'message', 'recommendation');
		this.append(`\n\n### ${title}${summary ? `\n\n${summary}` : ''}${fencedJson(data)}\n`);
		const record = asRecord(data);
		for (const [key, value] of Object.entries(record)) {
			if (typeof value !== 'string') {
				continue;
			}
			if (/(^|_)(url|path)$/.test(key) || ['file_path', 'spec_path', 'report_path'].includes(key)) {
				await this.service.resourceArtifact(this.record, `${title}: ${path.basename(value) || key}`, value, active);
			}
		}
		if (Array.isArray(record.files)) {
			for (const value of record.files) {
				if (typeof value === 'string') {
					await this.service.resourceArtifact(this.record, `${title}: ${path.basename(value)}`, value, active);
				}
			}
		}
	}

	finish(status, message) {
		const active = this.active;
		if (!active || active.finished) {
			return;
		}
		active.finished = true;
		active.cancellation?.dispose();
		active.resolve({
			status,
			message,
			response: active.response,
			artifacts: active.artifacts.slice(),
		});
	}
}

function activate(context) {
	activeService = new ChipOSSoloService(context);
	activeService.activate();
}

function deactivate() {
	activeService?.dispose();
	activeService = undefined;
}

module.exports = { activate, deactivate };
