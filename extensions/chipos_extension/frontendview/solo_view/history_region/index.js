import { createIdeHistoryView } from '../../ide_extension_view/history/index.js';

function relativeTime(value) {
	let timestamp = Number(value || 0);
	if (!timestamp) {
		return '';
	}
	if (timestamp < 1e12) {
		timestamp *= 1000;
	}
	const difference = Math.max(0, Date.now() - timestamp);
	if (difference < 60_000) {
		return '刚刚';
	}
	if (difference < 3_600_000) {
		return `${Math.floor(difference / 60_000)}分钟前`;
	}
	if (difference < 86_400_000) {
		return `${Math.floor(difference / 3_600_000)}小时前`;
	}
	if (difference < 172_800_000) {
		return '昨天';
	}
	if (difference < 2_592_000_000) {
		return `${Math.floor(difference / 86_400_000)}天前`;
	}
	return new Date(timestamp).toLocaleDateString();
}

export function createHistoryRegion({ bus, host, layout }) {
	let ideHistoryView;
	let activeTraceId = '';

	function createEmptyState() {
		const empty = document.createElement('div');
		empty.className = 'solo-history-empty';
		const icon = document.createElementNS?.('http://www.w3.org/2000/svg', 'svg') ?? document.createElement('svg');
		icon.setAttribute('width', '28');
		icon.setAttribute('height', '28');
		icon.setAttribute('viewBox', '0 0 16 16');
		icon.setAttribute('fill', 'currentColor');
		icon.setAttribute('aria-hidden', 'true');
		const path = document.createElementNS?.('http://www.w3.org/2000/svg', 'path') ?? document.createElement('path');
		path.setAttribute('d', 'M2 2h12v9H8.7L5 14v-3H2V2Zm1.5 1.5v6h3V11l1.7-1.5h4.3v-6h-9Z');
		icon.append(path);
		const title = document.createElement('strong');
		title.textContent = '和智能体对话';
		const description = document.createElement('span');
		description.textContent = '开始你的第一个任务吧';
		empty.append(icon, title, description);
		return empty;
	}

	function render(entries) {
		const container = document.getElementById('soloHistoryItems');
		const count = document.getElementById('soloHistoryCount');
		if (!container) {
			return;
		}
		const items = Array.isArray(entries) ? entries : [];
		if (count) {
			count.textContent = String(items.length);
		}
		if (!items.length) {
			container.replaceChildren(createEmptyState());
			return;
		}
		container.replaceChildren(...items.map((entry, index) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'solo-history-item';
			button.style.setProperty('--solo-history-item-index', String(Math.min(index, 8)));
			const selected = entry.traceId && entry.traceId === activeTraceId;
			button.classList.toggle('active', !!selected);
			button.setAttribute('aria-current', selected ? 'true' : 'false');
			const label = document.createElement('span');
			label.className = 'solo-history-label';
			label.textContent = entry.label || '未命名会话';
			const time = document.createElement('span');
			time.className = 'solo-history-time';
			time.textContent = relativeTime(entry.timestamp);
			button.append(label, time);
			button.title = label.textContent;
			button.addEventListener('click', () => {
				activeTraceId = entry.traceId || '';
				host.send('resumeByTrace', { traceId: entry.traceId });
				ideHistoryView.close();
			});
			return button;
		}));
	}

	function open(entries) {
		if (layout.state.surfaceMode === 'solo') {
			if (Array.isArray(entries)) {
				render(entries);
			}
			void layout.toggle('history', true);
			document.getElementById('soloHistoryRegion')?.focus({ preventScroll: true });
			host.send('requestSoloHistory');
			return;
		}
		ideHistoryView.show(entries);
	}

	function initialize() {
		ideHistoryView = createIdeHistoryView({ host, renderHistory: render });
		document.getElementById('soloHistoryNewSession')?.addEventListener('click', () => {
			activeTraceId = '';
			host.send('executeTitleBarCommand', { command: 'chipos.newSession' });
			requestAnimationFrame(() => document.getElementById('chatInput')?.focus({ preventScroll: true }));
		});
		document.getElementById('soloHistoryCollapse')?.addEventListener('click', () => void layout.toggle('history'));
		document.getElementById('soloHistoryRestore')?.addEventListener('click', () => void layout.toggle('history', true));
		document.getElementById('soloHistoryBack')?.addEventListener('click', ideHistoryView.close);
		bus.on('toggleHistory', () => layout.state.surfaceMode === 'solo' ? void layout.toggle('history') : open());
		bus.on('soloHistory', message => render(message?.data?.entries));
		bus.on('openHistory', message => open(message?.data?.entries ?? message?.entries));
		host.send('requestSoloHistory');
	}

	return { closeIdeHistory: () => ideHistoryView?.close(), initialize, isIdeHistoryOpen: () => ideHistoryView?.isOpen() ?? false, open, render };
}
