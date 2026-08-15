const ICONS = Object.freeze({
	newSession: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M7 2h2v5h5v2H9v5H7V9H2V7h5V2z"/></svg>',
	history: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 2a6 6 0 1 1-5.2 3H1l2.5-2.5L6 5H3.9A4.5 4.5 0 1 0 8 3.5V2Zm-.75 3h1.5v3.1l2.1 1.25-.75 1.3-2.85-1.7V5Z"/></svg>',
	settings: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9 1v1.1c.6.2 1.1.5 1.6.9l1-.6 1.4 2.4-1 .6c.1.3.1.7.1 1s0 .7-.1 1l1 .6-1.4 2.4-1-.6c-.5.4-1 .7-1.6.9V14H7v-1.1c-.6-.2-1.1-.5-1.6-.9l-1 .6L3 10.2l1-.6a4.9 4.9 0 0 1 0-2l-1-.6 1.4-2.4 1 .6c.5-.4 1-.7 1.6-.9V1h2ZM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/></svg>',
	mcp: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6 1h1.5v4H9V1h1.5v4H12v1.5h-1v1A3.5 3.5 0 0 1 8.75 10.8V15h-1.5v-4.2A3.5 3.5 0 0 1 5 7.5v-1H4V5h2V1Zm.5 5.5v1a2 2 0 0 0 4 0v-1h-4Z"/></svg>',
	clear: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3 2h10v1.5H3V2Zm1 3h8l-.7 9H4.7L4 5Zm2 1.5.4 6h3.2l.4-6H6Z"/></svg>',
	closeAll: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="m4.7 3.6 3.3 3.3 3.3-3.3 1.1 1.1L9.1 8l3.3 3.3-1.1 1.1L8 9.1l-3.3 3.3-1.1-1.1L6.9 8 3.6 4.7l1.1-1.1Z"/></svg>',
	disconnect: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M7.25 1h1.5v7h-1.5V1ZM4.4 3.1l.9 1.2a4.5 4.5 0 1 0 5.4 0l.9-1.2a6 6 0 1 1-7.2 0Z"/></svg>',
});

const TITLE_BAR_ACTIONS = Object.freeze([
	{ command: 'chipos.newSession', icon: ICONS.newSession, label: '新建会话' },
	{ command: 'chipos.sessionHistory', icon: ICONS.history, label: '会话历史', showInSolo: false },
	{ command: 'chipos.openSettings', icon: ICONS.settings, label: '设置' },
	{ command: 'chipos.openMcpSettings', icon: ICONS.mcp, label: 'MCP Servers' },
	{ command: 'chipos.clearHistory', icon: ICONS.clear, label: '清理当前对话' },
	{ command: 'chipos.closeAllSessions', icon: ICONS.closeAll, label: '关闭所有会话' },
	{ command: 'chipos.disconnect', icon: ICONS.disconnect, label: '断开连接' },
]);

export function createSharedTitleBar({ bus, host, layout }) {
	let layoutRequestFrame = 0;

	function renderActions() {
		const container = document.getElementById('soloConversationTitleActions');
		if (!container) {
			return;
		}
		const solo = layout.state.surfaceMode === 'solo';
		container.replaceChildren(...TITLE_BAR_ACTIONS
			.filter(action => !solo || action.showInSolo !== false)
			.map(action => {
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'solo-bar-action solo-conversation-title-action';
				button.dataset.command = action.command;
				button.title = action.label;
				button.setAttribute('aria-label', action.label);
				button.innerHTML = action.icon;
				button.addEventListener('click', () => host.send('executeTitleBarCommand', { command: action.command }));
				return button;
			}));
	}

	function applyTitleBarLayout(message) {
		const data = message?.data ?? message ?? {};
		const titleBarHeight = Number(data.titleBarHeight);
		const modeSwitcherLeft = Number(data.modeSwitcherLeft);
		const modeSwitcherWidth = Number(data.modeSwitcherWidth);
		if (Number.isFinite(titleBarHeight) && titleBarHeight >= 24 && titleBarHeight <= 64) {
			document.body.style.setProperty('--solo-title-bar-height', `${titleBarHeight}px`);
		}
		if (Number.isFinite(modeSwitcherLeft) && modeSwitcherLeft >= 0) {
			document.body.style.setProperty('--solo-mode-switcher-left', `${modeSwitcherLeft}px`);
		}
		if (Number.isFinite(modeSwitcherWidth) && modeSwitcherWidth > 0) {
			document.body.style.setProperty('--solo-mode-switcher-width', `${modeSwitcherWidth}px`);
		}
	}

	function requestTitleBarLayout() {
		if (layoutRequestFrame) {
			cancelAnimationFrame(layoutRequestFrame);
		}
		layoutRequestFrame = requestAnimationFrame(() => {
			layoutRequestFrame = 0;
			host.send('requestTitleBarLayout');
		});
	}

	function initialize() {
		document.getElementById('soloConversationHistoryBack')?.addEventListener('click', () => {
			document.getElementById('soloHistoryBack')?.click();
		});
		bus.on('titleBarLayout', applyTitleBarLayout);
		for (const eventName of ['surfaceModePrepare', 'surfaceModeCommit']) {
			bus.on(eventName, () => {
				requestAnimationFrame(renderActions);
				requestTitleBarLayout();
			});
		}
		window.addEventListener('resize', requestTitleBarLayout);
		renderActions();
		requestTitleBarLayout();
	}

	return { initialize, renderActions, requestTitleBarLayout };
}
