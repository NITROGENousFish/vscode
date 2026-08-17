import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => readFile(path.join(extensionRoot, relativePath), 'utf8');
const readRepo = relativePath => readFile(path.resolve(extensionRoot, '..', '..', relativePath), 'utf8');
const [manifestText, terminology, html, css, frontendBundle, backendBundle, workbenchContribution, editorGroupRegistry, partRegistry] = await Promise.all([
	read('package.json'),
	read('docs/solo-page-terminology.md'),
	read('dist/webview/media/chat.html'),
	read('dist/webview/media/chat.css'),
	read('dist/webview/media/chat.js'),
	read('dist/extension.js'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/chipOSSoloWorkbenchContribution.ts'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/chipOSSoloArtifactEditorGroups.ts'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/chipOSSoloArtifactPartRegistry.ts'),
]);
const manifest = JSON.parse(manifestText);

function assert(condition, message) {
	if (!condition) {
		throw new Error(message);
	}
}

assert(manifest.main === './dist/entry.js', 'The extension entry must remain the IDE/Solo dispatcher.');
for (const term of ['Solo Surface', 'History Region', 'Conversation Region', 'Artifact Region', 'Artifact Bar', 'Artifact Main']) {
	assert(terminology.includes(term), `Solo terminology is missing ${term}.`);
}
assert(html.includes('id="soloSurface"'), 'Solo must expose one persistent horizontal Surface.');
assert(html.indexOf('id="soloHistoryRegion"') < html.indexOf('id="soloConversationRegion"'), 'History must be the first Solo Region.');
assert(html.indexOf('id="soloConversationRegion"') < html.indexOf('id="soloArtifactRegion"'), 'Artifact must be the third Solo Region.');
for (const regionName of ['History', 'Conversation', 'Artifact']) {
	assert(html.includes(`id="solo${regionName}TitleBar"`), `${regionName} must expose a named Solo Bar.`);
	assert(html.includes(`id="solo${regionName}Main"`), `${regionName} must expose a named Solo Main.`);
}
assert(!html.includes('id="soloConversationExitToIde"'), 'The Webview must not duplicate the Workbench-owned IDE/SOLO mode switch.');
assert(html.includes('id="soloConversationTitleActions"'), 'Conversation Bar is missing the shared title actions.');
for (const artifactBarPart of ['soloArtifactToolTabs', 'soloArtifactAddTool', 'soloArtifactActiveToolBar', 'soloArtifactNewToolItem', 'soloArtifactEditorCompanionActions', 'soloArtifactCollapse']) {
	assert(html.includes(`id="${artifactBarPart}"`), `Artifact Bar is missing ${artifactBarPart}.`);
}
assert(html.includes('<strong>Artifact</strong>'), 'Artifact Bar must keep the fixed Artifact title.');
assert(!html.includes('id="soloArtifactBarSubtitle"'), 'Artifact Bar must not duplicate the active tool name beneath its title.');
for (const artifactMainPart of ['soloArtifactToolChooser', 'soloArtifactOutputs']) {
	assert(html.includes(`id="${artifactMainPart}"`), `Artifact Main is missing ${artifactMainPart}.`);
}
for (const legacyId of ['app', 'soloExitToIde', 'soloArtifactOpenTools', 'soloArtifactToolItems', 'soloArtifactBarState', 'soloArtifactEditorLayoutActions']) {
	assert(!html.includes(`id="${legacyId}"`), `Generated webview still contains legacy Solo id ${legacyId}.`);
}

const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), match => match[1]);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
assert(duplicateIds.length === 0, `Generated webview contains duplicate ids: ${duplicateIds.join(', ')}`);
const referencedSoloIds = Array.from(frontendBundle.matchAll(/getElementById\(["'](solo[A-Z][A-Za-z0-9]+)["']\)/g), match => match[1]);
const missingSoloIds = Array.from(new Set(referencedSoloIds.filter(id => !ids.includes(id))));
assert(missingSoloIds.length === 0, `Frontend references missing Solo ids: ${missingSoloIds.join(', ')}`);

for (const eventName of ['surfaceModePrepare', 'surfaceModePrepared', 'surfaceModeAnimate', 'surfaceModeAnimationComplete', 'surfaceModeCommit', 'surfaceModeCommitComplete', 'toggleHistory', 'toggleArtifact', 'soloArtifactLayout']) {
	assert(frontendBundle.includes(eventName), `Frontend bundle is missing ${eventName}.`);
}
for (const eventName of ['soloArtifactToolMenu', 'soloArtifactToolMenuSelection', 'toggleSoloArtifactCompanion']) {
	assert(frontendBundle.includes(eventName), `Frontend bundle is missing ${eventName}.`);
	assert(backendBundle.includes(eventName), `Backend bundle is missing ${eventName}.`);
}
assert(backendBundle.includes('soloArtifactEditorState'), 'Backend bundle is missing the editor state bridge.');
assert(frontendBundle.includes('soloArtifactEditorState'), 'Frontend bundle is missing the editor state projection.');
assert(!css.includes('.solo-artifact-tool-menu {'), 'Add Tool must use the Workbench overlay instead of a Webview-local menu.');
assert(css.includes('height: var(--solo-title-bar-height, 35px);'), 'Artifact Tool Tabs must share the top Title Bar height.');
assert(frontendBundle.includes('solo-artifact-has-active-tool-bar'), 'Artifact must suppress an empty Active Tool Bar.');
assert(frontendBundle.includes('kind === "files"') && frontendBundle.includes('? "activate" : "new"'), 'Editor must open the default Workbench state without forcing Quick Open.');
assert(frontendBundle.includes('toolGroups.has(kind)') && frontendBundle.includes('activateTool(kind)'), 'Artifact Tool types must activate their singleton container instead of creating duplicates.');
assert(frontendBundle.includes('openKinds: Array.from(toolGroups.keys())'), 'Add Tool must report open singleton containers for menu filtering.');
assert(!frontendBundle.includes('closeItem') && !frontendBundle.includes('soloArtifactToolItemTabs'), 'Artifact must leave editor item tabs and close actions to the native EditorPart.');
assert(frontendBundle.includes('supportsNewItem'), 'Editor and Browser must retain their native new-item entry.');
assert(frontendBundle.includes('mainBounds') && frontendBundle.includes('main.getBoundingClientRect()'), 'Native Artifact viewports must use the exact Artifact Main rectangle.');
const activateNeighborIndex = frontendBundle.indexOf('sendTool(activeToolKind, "activate"');
assert(activateNeighborIndex >= 0 && activateNeighborIndex < frontendBundle.indexOf('action: "close", kind', activateNeighborIndex), 'Closing an Artifact Tool must activate its neighbor before hiding the old outer entry.');
assert(frontendBundle.includes('onApplied: (force) => flushLayout(force)'), 'Artifact sash geometry must reach native Workbench Parts without a second animation frame.');
assert(backendBundle.includes('openKinds: Array.from(new Set(openKinds))'), 'The backend must relay a validated, deduplicated Add Tool state.');
assert(workbenchContribution.includes("kind: 'terminal'") && workbenchContribution.includes('soloArtifactParts.register'), 'Terminal must register its shared Workbench Part projection.');
assert(partRegistry.includes('shouldRestorePartVisible') && partRegistry.includes('revealInIdeAfterUse'), 'Workbench Part projections must preserve SOLO-created native content in IDE.');
assert(editorGroupRegistry.includes('editor.editorId ?? editor.typeId'), 'Editor projection must classify inputs by editor metadata.');
assert(editorGroupRegistry.includes('originalEditorPlacements') && editorGroupRegistry.includes('originalGroupLockStates'), 'SOLO grouping must capture the complete IDE placement state.');
assert(editorGroupRegistry.includes('enforcePartOptions({ closeEmptyGroups: false })'), 'SOLO grouping must retain original empty IDE groups until restoration.');
assert(editorGroupRegistry.includes('GroupsArrangement.MAXIMIZE') && editorGroupRegistry.includes('ensureGroup(kind'), 'SOLO must expose one maximized native Editor Group per type.');
assert(editorGroupRegistry.indexOf('await target.openEditor(editor') < editorGroupRegistry.indexOf('await source.closeEditor(editor'), 'Editor relocation must open the target before closing the source.');
assert(editorGroupRegistry.includes('this.originalEditorPlacements.has(editor)') && editorGroupRegistry.includes('mainPart.applyLayout(this.originalLayout)'), 'SOLO must merge new inputs and restore the captured IDE layout.');
assert(workbenchContribution.includes('soloArtifactEditorGroups.routeEditor') && workbenchContribution.includes('soloArtifactEditorGroups.enter()') && workbenchContribution.includes('soloArtifactEditorGroups.leave()'), 'Workbench must route editors through the complete SOLO group lifecycle.');
assert(workbenchContribution.includes('onWillShutdown') && workbenchContribution.includes('join.chiposSoloArtifactEditorGroups'), 'Temporary SOLO groups must be released before workbench persistence.');
assert(!editorGroupRegistry.includes("viewState: { url: 'about:blank' }"), 'SOLO Browser new tabs must keep the native Integrated Browser empty-tab state.');
assert(!editorGroupRegistry.includes('moveEditor('), 'SOLO relocation must not use moveEditor because it pins native previews.');
for (const geometryField of ['conversationBounds', 'conversationWidth', 'viewportHeight', 'viewportWidth', '--solo-conversation-width', '--solo-viewport-width']) {
	assert(frontendBundle.includes(geometryField), `Frontend bundle is missing transition geometry field ${geometryField}.`);
}
for (const responsivePrimitive of ['artifactAutoCollapsed', 'historyAutoCollapsed', 'cascadeCollapsed', 'solo-cascade-dragging']) {
	assert(frontendBundle.includes(responsivePrimitive) || css.includes(responsivePrimitive), `Solo layout is missing responsive primitive ${responsivePrimitive}.`);
}
assert(!css.includes('body.chipos-solo {\n  min-width: 760px;'), 'Solo Surface must use the real viewport width.');
for (const transitionPrimitive of ['translate3d', 'clipPath', 'cubic-bezier(0.2, 0, 0, 1)']) {
	assert(frontendBundle.includes(transitionPrimitive), `Frontend bundle is missing synchronized transition primitive ${transitionPrimitive}.`);
}
for (const legacyEventName of ['toggleArtifacts', 'soloToolLayout']) {
	assert(!frontendBundle.includes(legacyEventName), `Frontend bundle still contains legacy event ${legacyEventName}.`);
}
for (const commandName of ['chipos.setSurfaceMode', 'workbench.action.chipos.soloArtifactTool', 'requestSoloHistory']) {
	assert(backendBundle.includes(commandName), `Backend bundle is missing ${commandName}.`);
}
for (const titleBarCommand of ['chipos.newSession', 'chipos.sessionHistory', 'chipos.openSettings', 'chipos.openMcpSettings', 'chipos.clearHistory', 'chipos.closeAllSessions', 'chipos.disconnect']) {
	assert(frontendBundle.includes(titleBarCommand), `Shared title bar is missing ${titleBarCommand}.`);
}
assert(frontendBundle.includes('showInSolo: false'), 'Solo must disable the History title action through shared configuration.');
assert(!manifest.contributes.menus['view/title'], 'ChipOS must not duplicate shared title actions in the native view/title menu.');
for (const titleBarVariable of ['--solo-title-bar-height', '--solo-mode-switcher-left', '--solo-mode-switcher-width']) {
	assert(css.includes(titleBarVariable), `Generated styles are missing ${titleBarVariable}.`);
}
assert(css.includes('body.chipos-solo:not(.solo-history-collapsed) .solo-history-title-bar'), 'History Bar must reserve the global mode switch footprint.');
assert(css.includes('body.chipos-solo.solo-history-collapsed .solo-conversation-title-bar'), 'Conversation Bar must reserve the global mode switch footprint when History is collapsed.');
assert(workbenchContribution.includes('chipos-global-mode-switcher-floating'), 'Workbench must preserve one floating mode switch across IDE/Solo transitions.');
assert(backendBundle.includes('conversationWidth'), 'Backend bundle must relay the stable Conversation Region width.');
for (const forbiddenAnimationPrimitive of ['startViewTransition', '::view-transition-', 'duration: 380']) {
	assert(!frontendBundle.includes(forbiddenAnimationPrimitive), `Frontend bundle still contains legacy animation primitive ${forbiddenAnimationPrimitive}.`);
}
