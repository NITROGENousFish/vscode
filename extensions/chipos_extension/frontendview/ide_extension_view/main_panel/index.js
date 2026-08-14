export function activateIdeMainPanel() {
	const conversationMain = document.getElementById('soloConversationMain');
	conversationMain?.setAttribute('aria-label', 'ChipOS IDE conversation');
}
