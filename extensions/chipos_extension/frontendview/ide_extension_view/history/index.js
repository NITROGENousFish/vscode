export function createIdeHistoryView({ host, renderHistory }) {
	let open = false;

	function show(entries) {
		if (Array.isArray(entries)) {
			renderHistory(entries);
		}
		open = true;
		document.body.classList.add('chipos-history-page');
		document.getElementById('soloHistoryRegion')?.setAttribute('aria-hidden', 'false');
		host.send('requestSoloHistory');
		requestAnimationFrame(() => document.getElementById('soloHistoryBack')?.focus({ preventScroll: true }));
	}

	function close() {
		if (!open) {
			return;
		}
		open = false;
		document.body.classList.remove('chipos-history-page');
		document.getElementById('soloHistoryRegion')?.setAttribute('aria-hidden', 'true');
		requestAnimationFrame(() => document.getElementById('chatInput')?.focus({ preventScroll: true }));
	}

	return { close, isOpen: () => open, show };
}
