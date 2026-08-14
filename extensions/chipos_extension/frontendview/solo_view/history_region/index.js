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

	function render(entries) {
		const container = document.getElementById('soloHistoryItems');
		if (!container) {
			return;
		}
		const items = Array.isArray(entries) ? entries : [];
		if (!items.length) {
			container.innerHTML = '<p class="solo-history-empty">还没有保存的会话。新建会话后会显示在这里。</p>';
			return;
		}
		container.replaceChildren(...items.map(entry => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'solo-history-item';
			const label = document.createElement('span');
			label.className = 'solo-history-label';
			label.textContent = entry.label || '未命名会话';
			const time = document.createElement('span');
			time.className = 'solo-history-time';
			time.textContent = relativeTime(entry.timestamp);
			button.append(label, time);
			button.title = label.textContent;
			button.addEventListener('click', () => {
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
