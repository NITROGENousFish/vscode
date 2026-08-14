import { activateIdeMainPanel } from '../main_panel/index.js';

/** Applies the extension-owned part of the IDE surface. The Workbench owns the actual title bar. */
export function activateIdeSurface() {
	document.body.classList.add('chipos-ide');
	document.body.classList.remove('chipos-solo');
	activateIdeMainPanel();
}
