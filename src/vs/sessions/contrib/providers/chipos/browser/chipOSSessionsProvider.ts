/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../../../../base/common/cancellation.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { Emitter, Event } from '../../../../../base/common/event.js';
import { IMarkdownString, MarkdownString } from '../../../../../base/common/htmlContent.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { constObservable, IObservable, observableValue } from '../../../../../base/common/observable.js';
import { basename, dirname } from '../../../../../base/common/resources.js';
import { URI } from '../../../../../base/common/uri.js';
import { generateUuid } from '../../../../../base/common/uuid.js';
import { localize } from '../../../../../nls.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../../platform/log/common/log.js';
import { IProductService } from '../../../../../platform/product/common/productService.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../../../workbench/common/contributions.js';
import { ChatAgentLocation, ChatModeKind, ChatPermissionLevel } from '../../../../../workbench/contrib/chat/common/constants.js';
import { IChatService, IChatSendRequestOptions } from '../../../../../workbench/contrib/chat/common/chatService/chatService.js';
import { ChatSessionStatus, IChatSessionItem, IChatSessionsService } from '../../../../../workbench/contrib/chat/common/chatSessionsService.js';
import { ChatInteractivity, IChat, IChatCheckpoints, ISession, ISessionCapabilities, ISessionChangeset, ISessionFileChange, ISessionType, ISessionWorkspace, SESSION_WORKSPACE_GROUP_LOCAL, SessionStatus, SessionTypeAuthRequirement, toSessionId } from '../../../../services/sessions/common/session.js';
import { IDeleteChatOptions, ISendRequestOptions, ISessionChangeEvent, ISessionModelPickerOptions, ISessionModelsSnapshot, ISessionsProvider, ISessionsProviderCreateSessionOptions } from '../../../../services/sessions/common/sessionsProvider.js';
import { ISessionsProvidersService } from '../../../../services/sessions/browser/sessionsProvidersService.js';

const CHIPOS_PROVIDER_ID = 'chipos';
const CHIPOS_SESSION_TYPE = 'chipos';
const CHIPOS_LANGUAGE_MODEL_ID = 'chipos/backend';
const CHIPOS_WORKSPACE_SETTING = 'chipos.solo.workspacePath';

const ChipOSSessionType: ISessionType = {
	id: CHIPOS_SESSION_TYPE,
	chatSessionType: CHIPOS_SESSION_TYPE,
	label: localize('chipOSSessionType', "ChipOS"),
	icon: Codicon.chip,
	authRequirement: SessionTypeAuthRequirement.None,
};

function toSessionStatus(status: ChatSessionStatus | undefined): SessionStatus {
	switch (status) {
		case ChatSessionStatus.InProgress: return SessionStatus.InProgress;
		case ChatSessionStatus.NeedsInput: return SessionStatus.NeedsInput;
		case ChatSessionStatus.Failed: return SessionStatus.Error;
		default: return SessionStatus.Completed;
	}
}

function toWorkspace(uri: URI): ISessionWorkspace {
	return {
		uri,
		label: basename(uri) || uri.fsPath,
		description: dirname(uri).fsPath,
		group: SESSION_WORKSPACE_GROUP_LOCAL,
		icon: Codicon.folder,
		folders: [{
			root: uri,
			workingDirectory: uri,
			name: basename(uri) || uri.fsPath,
			description: dirname(uri).fsPath,
		}],
		requiresWorkspaceTrust: true,
		isVirtualWorkspace: false,
	};
}

class ChipOSSession extends Disposable implements ISession {

	readonly sessionId: string;
	readonly providerId = CHIPOS_PROVIDER_ID;
	readonly sessionType = CHIPOS_SESSION_TYPE;
	readonly icon = Codicon.chip;
	readonly createdAt: Date;

	private readonly _workspace;
	readonly workspace: IObservable<ISessionWorkspace | undefined>;
	readonly hasGitRepository = constObservable(false);

	private readonly _title;
	readonly title: IObservable<string>;
	private readonly _updatedAt;
	readonly updatedAt: IObservable<Date>;
	private readonly _status;
	readonly status: IObservable<SessionStatus>;
	private readonly _changes;
	readonly changes: IObservable<readonly ISessionFileChange[]>;
	readonly changesets = constObservable<readonly ISessionChangeset[] | undefined>(undefined);
	private readonly _modelId = observableValue<string | undefined>(this, undefined);
	readonly modelId: IObservable<string | undefined> = this._modelId;
	readonly mode = constObservable<{ readonly id: string; readonly kind: string } | undefined>({ id: ChatModeKind.Agent, kind: ChatModeKind.Agent });
	readonly loading = constObservable(false);
	private readonly _isArchived;
	readonly isArchived: IObservable<boolean>;
	private readonly _isRead;
	readonly isRead: IObservable<boolean>;
	private readonly _description;
	readonly description: IObservable<IMarkdownString | undefined>;
	private readonly _lastTurnEnd;
	readonly lastTurnEnd: IObservable<Date | undefined>;
	readonly capabilities = constObservable<ISessionCapabilities>({
		supportsMultipleChats: false,
		supportsRename: false,
		supportsDelete: false,
	});

	readonly mainChat: IObservable<IChat>;
	readonly chats: IObservable<readonly IChat[]>;

	constructor(
		readonly resource: URI,
		workspace: ISessionWorkspace | undefined,
		title: string,
		status: SessionStatus,
		createdAt = new Date(),
	) {
		super();
		this.sessionId = toSessionId(CHIPOS_PROVIDER_ID, resource);
		this.createdAt = createdAt;
		this._workspace = observableValue<ISessionWorkspace | undefined>(this, workspace);
		this.workspace = this._workspace;
		this._title = observableValue(this, title);
		this.title = this._title;
		this._updatedAt = observableValue(this, createdAt);
		this.updatedAt = this._updatedAt;
		this._status = observableValue(this, status);
		this.status = this._status;
		this._changes = observableValue<readonly ISessionFileChange[]>(this, []);
		this.changes = this._changes;
		this._isArchived = observableValue(this, false);
		this.isArchived = this._isArchived;
		this._isRead = observableValue(this, true);
		this.isRead = this._isRead;
		this._description = observableValue<IMarkdownString | undefined>(this, undefined);
		this.description = this._description;
		this._lastTurnEnd = observableValue<Date | undefined>(this, undefined);
		this.lastTurnEnd = this._lastTurnEnd;

		const checkpoints = constObservable<IChatCheckpoints | undefined>(undefined);
		const chat: IChat = {
			resource,
			createdAt,
			title: this.title,
			updatedAt: this.updatedAt,
			status: this.status,
			changes: this.changes,
			checkpoints,
			modelId: this.modelId,
			mode: this.mode,
			isArchived: this.isArchived,
			isRead: this.isRead,
			interactivity: constObservable(ChatInteractivity.Full),
			description: this.description,
			lastTurnEnd: this.lastTurnEnd,
		};
		this.mainChat = constObservable(chat);
		this.chats = constObservable([chat]);
	}

	applyItem(item: IChatSessionItem): void {
		this._title.set(item.label || this._title.get(), undefined);
		const updated = item.timing.lastRequestEnded ?? item.timing.lastRequestStarted ?? item.timing.created;
		this._updatedAt.set(new Date(updated), undefined);
		this._status.set(toSessionStatus(item.status), undefined);
		this._isArchived.set(!!item.archived, undefined);
		this._isRead.set(item.isRead ?? true, undefined);
		this._lastTurnEnd.set(item.timing.lastRequestEnded ? new Date(item.timing.lastRequestEnded) : undefined, undefined);
		this._description.set(typeof item.description === 'string' ? new MarkdownString(item.description) : item.description, undefined);
		this._changes.set(Array.isArray(item.changes) ? item.changes : [], undefined);

		if (!this._workspace.get()) {
			const workspacePath = typeof item.metadata?.workspacePath === 'string'
				? item.metadata.workspacePath
				: typeof item.metadata?.workingDirectoryPath === 'string' ? item.metadata.workingDirectoryPath : undefined;
			if (workspacePath) {
				this._workspace.set(toWorkspace(URI.file(workspacePath)), undefined);
			}
		}
	}

	setStatus(status: SessionStatus): void {
		this._status.set(status, undefined);
		this._updatedAt.set(new Date(), undefined);
	}

	setModel(modelId: string | undefined): void {
		this._modelId.set(modelId, undefined);
	}

	setArchived(archived: boolean): void {
		this._isArchived.set(archived, undefined);
	}

	setRead(isRead: boolean): void {
		this._isRead.set(isRead, undefined);
	}
}

export class ChipOSSessionsProvider extends Disposable implements ISessionsProvider {

	readonly id = CHIPOS_PROVIDER_ID;
	readonly label = localize('chipOSSessionsProvider', "ChipOS");
	readonly icon = Codicon.chip;
	readonly order = -1000;
	readonly sessionTypes = [ChipOSSessionType];
	readonly onDidChangeSessionTypes = Event.None;
	readonly onDidChangeModels = Event.None;
	readonly browseActions = [];
	readonly supportsLocalWorkspaces = true;

	private readonly _onDidChangeSessions = this._register(new Emitter<ISessionChangeEvent>());
	readonly onDidChangeSessions = this._onDidChangeSessions.event;
	private readonly _onDidReplaceSession = this._register(new Emitter<{ readonly from: ISession; readonly to: ISession }>());
	readonly onDidReplaceSession = this._onDidReplaceSession.event;
	private readonly sessions = new Map<string, ChipOSSession>();
	private readonly drafts = new Map<string, ChipOSSession>();

	constructor(
		@IChatService private readonly chatService: IChatService,
		@IChatSessionsService private readonly chatSessionsService: IChatSessionsService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		this._register(this.chatSessionsService.onDidChangeSessionItems(delta => {
			for (const item of delta.addedOrUpdated ?? []) {
				if (item.resource.scheme === CHIPOS_SESSION_TYPE) {
					this.upsertItem(item);
				}
			}
			for (const resource of delta.removed ?? []) {
				if (resource.scheme === CHIPOS_SESSION_TYPE) {
					this.removeItem(resource);
				}
			}
		}));
		void this.initialize().catch(error => this.logService.error('[ChipOSSessionsProvider] Failed to initialize:', error));
	}

	private async initialize(): Promise<void> {
		await this.chatSessionsService.activateChatSessionItemProvider(CHIPOS_SESSION_TYPE);
		await this.chatSessionsService.refreshChatSessionItems([CHIPOS_SESSION_TYPE], CancellationToken.None);
		for await (const group of this.chatSessionsService.getChatSessionItems([CHIPOS_SESSION_TYPE], CancellationToken.None)) {
			for (const item of group.items) {
				this.upsertItem(item);
			}
		}
	}

	private upsertItem(item: IChatSessionItem, workspace?: ISessionWorkspace): ChipOSSession {
		const key = item.resource.toString();
		let session = this.sessions.get(key);
		if (session) {
			session.applyItem(item);
			this._onDidChangeSessions.fire({ added: [], removed: [], changed: [session] });
			return session;
		}

		const workspacePath = typeof item.metadata?.workspacePath === 'string' ? item.metadata.workspacePath : undefined;
		session = this._register(new ChipOSSession(
			item.resource,
			workspace ?? (workspacePath ? toWorkspace(URI.file(workspacePath)) : undefined),
			item.label || localize('chipOSNewTask', "New ChipOS task"),
			toSessionStatus(item.status),
			new Date(item.timing.created),
		));
		session.applyItem(item);
		this.sessions.set(key, session);
		this._onDidChangeSessions.fire({ added: [session], removed: [], changed: [] });
		return session;
	}

	private removeItem(resource: URI): void {
		const session = this.sessions.get(resource.toString());
		if (!session) {
			return;
		}
		this.sessions.delete(resource.toString());
		this._onDidChangeSessions.fire({ added: [], removed: [session], changed: [] });
		session.dispose();
	}

	getSessions(): ISession[] {
		return [...this.sessions.values()];
	}

	resolveWorkspace(workspaceUri: URI): ISessionWorkspace | undefined {
		return workspaceUri.scheme === 'file' ? toWorkspace(workspaceUri) : undefined;
	}

	createNewSession(workspaceUri: URI, sessionTypeId: string, _options?: ISessionsProviderCreateSessionOptions): ISession {
		if (sessionTypeId !== CHIPOS_SESSION_TYPE) {
			throw new Error(`Unsupported ChipOS session type '${sessionTypeId}'.`);
		}
		const workspace = this.resolveWorkspace(workspaceUri);
		if (!workspace) {
			throw new Error('ChipOS Solo requires a local file-system workspace.');
		}
		const resource = URI.from({ scheme: CHIPOS_SESSION_TYPE, path: `/untitled-${generateUuid()}` });
		const session = this._register(new ChipOSSession(resource, workspace, localize('chipOSNewTask', "New ChipOS task"), SessionStatus.Untitled));
		this.drafts.set(session.sessionId, session);
		return session;
	}

	createQuickChat(_sessionTypeId: string): ISession {
		throw new Error('ChipOS Solo requires a workspace.');
	}

	deleteNewSession(sessionId: string): void {
		const session = this.drafts.get(sessionId);
		if (session) {
			this.drafts.delete(sessionId);
			session.dispose();
		}
	}

	getSessionTypes(workspaceUri: URI): ISessionType[] {
		return workspaceUri.scheme === 'file' ? [ChipOSSessionType] : [];
	}

	getModelsSnapshot(_sessionId: string, desiredModelId?: string): ISessionModelsSnapshot {
		return {
			models: [],
			desiredModelResolution: desiredModelId ? { kind: 'unavailable', identifier: desiredModelId } : { kind: 'notRequested' },
			modelTarget: CHIPOS_SESSION_TYPE,
		};
	}

	getModelPickerOptions(_sessionId: string): ISessionModelPickerOptions {
		return {
			showModelPicker: false,
			useGroupedModelPicker: false,
			showFeatured: false,
			showUnavailableFeatured: false,
			showManageModelsAction: false,
			showAutoModel: true,
		};
	}

	setModel(sessionId: string, modelId: string): void {
		this.findSession(sessionId)?.setModel(modelId);
	}

	async renameChat(_sessionId: string, chatUri: URI, title: string): Promise<void> {
		if (this.chatSessionsService.sessionSupportsRename(chatUri)) {
			await this.chatSessionsService.renameChatSession(chatUri, title, CancellationToken.None);
		}
	}

	async renameSession(sessionId: string, title: string): Promise<void> {
		const session = this.findSession(sessionId);
		if (session) {
			await this.renameChat(sessionId, session.resource, title);
		}
	}

	async archiveSession(sessionId: string): Promise<void> {
		const session = this.findSession(sessionId);
		if (!session) {
			return;
		}
		if (this.chatSessionsService.canSetChatSessionItemArchived(session.resource)) {
			this.chatSessionsService.setChatSessionItemArchived(session.resource, true);
		}
		session.setArchived(true);
		this._onDidChangeSessions.fire({ added: [], removed: [], changed: [session] });
	}

	async unarchiveSession(sessionId: string): Promise<void> {
		const session = this.findSession(sessionId);
		if (!session) {
			return;
		}
		if (this.chatSessionsService.canSetChatSessionItemArchived(session.resource)) {
			this.chatSessionsService.setChatSessionItemArchived(session.resource, false);
		}
		session.setArchived(false);
		this._onDidChangeSessions.fire({ added: [], removed: [], changed: [session] });
	}

	async setSessionReadState(sessionId: string, isRead: boolean): Promise<void> {
		const session = this.findSession(sessionId);
		if (!session) {
			return;
		}
		if (this.chatSessionsService.canSetChatSessionItemRead(session.resource)) {
			this.chatSessionsService.setChatSessionItemRead(session.resource, isRead);
		}
		session.setRead(isRead);
		this._onDidChangeSessions.fire({ added: [], removed: [], changed: [session] });
	}

	async deleteSession(sessionId: string): Promise<void> {
		const session = this.findSession(sessionId);
		if (session) {
			await this.chatSessionsService.deleteChatSessionItem(session.resource, CancellationToken.None);
		}
	}

	async deleteSessions(sessionIds: readonly string[]): Promise<void> {
		await Promise.all(sessionIds.map(id => this.deleteSession(id)));
	}

	async deleteChat(_sessionId: string, _chatUri: URI, _options?: IDeleteChatOptions): Promise<boolean> {
		return false;
	}

	async createNewChat(sessionId: string, _prompt?: string): Promise<IChat> {
		const session = this.findSession(sessionId);
		if (!session) {
			throw new Error(`ChipOS session '${sessionId}' not found.`);
		}
		return session.mainChat.get();
	}

	async forkChat(_sessionId: string, _sourceChat: URI, _turnId: string): Promise<IChat> {
		throw new Error('ChipOS Solo does not support chat forks.');
	}

	async createSideChat(_sessionId: string, _sourceChat: URI, _turnId: string): Promise<IChat> {
		throw new Error('ChipOS Solo does not support side chats.');
	}

	async sendRequest(sessionId: string, chatResource: URI, options: ISendRequestOptions): Promise<ISession> {
		const session = this.findSession(sessionId);
		if (!session || session.resource.toString() !== chatResource.toString()) {
			throw new Error(`ChipOS session '${sessionId}' does not own '${chatResource.toString()}'.`);
		}

		await this.chatSessionsService.activateChatSessionItemProvider(CHIPOS_SESSION_TYPE);
		const workspace = session.workspace.get();
		const workingDirectory = workspace?.folders[0]?.workingDirectory;
		if (!workingDirectory || workingDirectory.scheme !== 'file') {
			throw new Error('ChipOS Solo requires an explicit local working directory.');
		}
		await this.configurationService.updateValue(CHIPOS_WORKSPACE_SETTING, workingDirectory.fsPath, ConfigurationTarget.USER_LOCAL);

		session.setStatus(SessionStatus.InProgress);
		const reference = await this.chatService.acquireOrLoadSession(chatResource, ChatAgentLocation.Chat, CancellationToken.None, 'ChipOSSessionsProvider.sendRequest');
		if (!reference) {
			session.setStatus(SessionStatus.Error);
			throw new Error(`Unable to load ChipOS chat session '${chatResource.toString()}'.`);
		}

		const sendOptions: IChatSendRequestOptions = {
			location: ChatAgentLocation.Chat,
			// The ChipOS participant delegates inference to its own WebSocket
			// backend. This session-scoped descriptor satisfies the chat API contract
			// without relying on Copilot or another VS Code model provider.
			userSelectedModelId: CHIPOS_LANGUAGE_MODEL_ID,
			modeInfo: {
				kind: ChatModeKind.Agent,
				isBuiltin: true,
				modeInstructions: undefined,
				telemetryModeId: 'agent',
				applyCodeBlockSuggestionId: undefined,
				permissionLevel: ChatPermissionLevel.Default,
			},
			agentIdSilent: CHIPOS_SESSION_TYPE,
			attachedContext: options.attachedContext,
			hideFromTranscript: options.hideFromTranscript,
		};

		try {
			let result = await this.chatService.sendRequest(chatResource, options.query, sendOptions);
			while (result.kind === 'queued') {
				result = await result.deferred;
			}
			if (result.kind === 'rejected') {
				session.setStatus(SessionStatus.Error);
				throw new Error(`ChipOS request rejected: ${result.reason}`);
			}

			const committedResource = result.newSessionResource;
			if (!committedResource) {
				return session;
			}

			this.drafts.delete(sessionId);
			let committed = this.sessions.get(committedResource.toString());
			if (!committed) {
				committed = this._register(new ChipOSSession(committedResource, workspace, options.title || options.query.split('\n')[0] || session.title.get(), SessionStatus.InProgress));
				this.sessions.set(committedResource.toString(), committed);
				this._onDidChangeSessions.fire({ added: [committed], removed: [], changed: [] });
			}
			this._onDidReplaceSession.fire({ from: session, to: committed });
			session.dispose();
			return committed;
		} finally {
			reference.dispose();
		}
	}

	private findSession(sessionId: string): ChipOSSession | undefined {
		return this.drafts.get(sessionId) ?? [...this.sessions.values()].find(session => session.sessionId === sessionId);
	}
}

class ChipOSSessionsProviderContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'sessions.contrib.chipOSSessionsProvider';

	constructor(
		@IInstantiationService instantiationService: IInstantiationService,
		@ISessionsProvidersService sessionsProvidersService: ISessionsProvidersService,
		@IProductService productService: IProductService,
	) {
		super();
		if (!productService.chipOSWelcome) {
			return;
		}
		const provider = this._register(instantiationService.createInstance(ChipOSSessionsProvider));
		this._register(sessionsProvidersService.registerProvider(provider));
	}
}

registerWorkbenchContribution2(ChipOSSessionsProviderContribution.ID, ChipOSSessionsProviderContribution, WorkbenchPhase.AfterRestored);
