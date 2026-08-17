import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => readFile(path.join(extensionRoot, relativePath), 'utf8');
const readRepo = relativePath => readFile(path.resolve(extensionRoot, '..', '..', relativePath), 'utf8');
const [manifestText, terminology, html, css, frontendBundle, backendBundle, workbenchContribution, artifactPanelModel, editorGroupRegistry, partRegistry, browserTabs, browserWelcome] = await Promise.all([
	read('package.json'),
	read('docs/solo-page-terminology.md'),
	read('dist/webview/media/chat.html'),
	read('dist/webview/media/chat.css'),
	read('dist/webview/media/chat.js'),
	read('dist/extension.js'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/chipOSSoloWorkbenchContribution.ts'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/artifact/chipOSSoloArtifactPanelModel.ts'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/artifact/chipOSSoloArtifactEditorGroups.ts'),
	readRepo('src/vs/workbench/contrib/chat/electron-browser/agentSessions/artifact/chipOSSoloArtifactPartRegistry.ts'),
	readRepo('src/vs/workbench/contrib/browserView/electron-browser/features/browserTabManagementFeatures.ts'),
	readRepo('src/vs/workbench/contrib/browserView/electron-browser/features/browserWelcomeFeature.ts'),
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
for (const artifactBarPart of ['soloArtifactToolTabs', 'soloArtifactAddTool', 'soloArtifactActiveToolBar', 'soloArtifactEditorCompanionActions', 'soloArtifactCollapse']) {
	assert(html.includes(`id="${artifactBarPart}"`), `Artifact Bar is missing ${artifactBarPart}.`);
}
assert(!html.includes('id="soloArtifactNewToolItem"'), 'Artifact Bar must not duplicate Browser page creation with a Webview plus button.');
assert(html.includes('<strong>Artifact</strong>'), 'Artifact Bar must keep the fixed Artifact title.');
assert(!html.includes('id="soloArtifactBarSubtitle"'), 'Artifact Bar must not duplicate the active tool name beneath its title.');
for (const artifactMainPart of ['soloArtifactToolChooser', 'soloArtifactOutputs']) {
	assert(html.includes(`id="${artifactMainPart}"`), `Artifact Main is missing ${artifactMainPart}.`);
}
for (const panelKind of ['default', 'files', 'terminal', 'browser', 'changes']) {
	assert(html.includes(`data-solo-artifact-panel="${panelKind}"`), `Artifact Main is missing its persistent ${panelKind} panel.`);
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

for (const eventName of ['surfaceModePrepare', 'surfaceModePrepared', 'surfaceModeAnimate', 'surfaceModeAnimationComplete', 'surfaceModeCommit', 'surfaceModeCommitComplete', 'toggleHistory', 'toggleArtifact', 'soloArtifactState']) {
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
assert(frontendBundle.includes('createArtifactPanelModel'), 'Artifact must use a dedicated panel state model.');
assert(frontendBundle.includes('toolTabsByKind') && frontendBundle.includes('insertBefore'), 'Artifact Bar must reconcile mounted Tool Tabs instead of replaying their entrance animation on every state update.');
assert(frontendBundle.includes('openKinds.includes(kind)') && frontendBundle.includes('activeKind = kind'), 'Artifact Tool types must activate singleton panel containers instead of creating duplicates.');
assert(frontendBundle.includes('openKinds: model.snapshot().openKinds'), 'Add Tool must report open singleton panels for menu filtering.');
assert(!frontendBundle.includes('closeItem') && !frontendBundle.includes('soloArtifactToolItemTabs'), 'Artifact must leave editor item tabs and close actions to the native EditorPart.');
assert(!frontendBundle.includes('supportsNewItem') && !frontendBundle.includes('soloArtifactNewToolItem'), 'Browser page creation must live only in the native editor title row.');
assert(frontendBundle.includes('mainBounds') && frontendBundle.includes('main?.getBoundingClientRect()'), 'Native Artifact viewports must use the exact Artifact Main rectangle.');
assert(frontendBundle.includes('activeKind = openKinds[Math.min(index, openKinds.length - 1)] || "default"'), 'Closing the active Artifact Tool must atomically select its neighbor or Default panel.');
assert(frontendBundle.includes('onApplied: (force) => projection.flush(force)'), 'Artifact sash geometry must reach native Workbench Parts without a second animation frame.');
assert(backendBundle.includes('openKinds: Array.from(new Set(openKinds))'), 'The backend must relay a validated, deduplicated Add Tool state.');
assert(backendBundle.includes('workbench.action.chipos.soloArtifactState'), 'The backend must relay one atomic Artifact state command.');
assert(!backendBundle.includes('workbench.action.chipos.soloArtifactLayout') && !backendBundle.includes('workbench.action.chipos.soloArtifactTool"'), 'The backend must not race separate Artifact layout and tool commands.');
assert(artifactPanelModel.includes('revision < this.revision') && artifactPanelModel.includes('lastIntentId'), 'Workbench Artifact state must reject stale revisions and consume intent once.');
assert(artifactPanelModel.includes('sourceId !== this.sourceId'), 'A reloaded Artifact Webview must be able to begin a fresh revision sequence.');
assert(workbenchContribution.includes('topologyChanged') && workbenchContribution.includes('soloArtifactLayoutTopology') && workbenchContribution.includes('soloArtifactLayoutGeometry'), 'Artifact layout must distinguish topology, geometry and state-only updates.');
assert(workbenchContribution.includes('this.soloArtifactToolVisible') && workbenchContribution.includes('this.activeSoloArtifactNativeToolKind === kind'), 'Native editor focus must not resurrect a closed outer Artifact panel.');
assert(browserTabs.includes("ContextKeyExpr.has('chiposSoloArtifactBrowserActive')"), 'Browser must expose its native New Tab action inside the active Artifact Browser group.');
assert(browserTabs.includes('BrowserViewCommandId.NewTab'), 'Artifact Browser plus must reuse the native blank Browser tab command.');
assert(browserWelcome.includes('暂无网页预览') && browserWelcome.includes("'chiposSoloArtifactBrowserActive'"), 'A blank Artifact Browser tab must render the dedicated no-preview state.');
assert(workbenchContribution.includes("kind: 'terminal'") && workbenchContribution.includes('soloArtifactParts.register'), 'Terminal must register its shared Workbench Part projection.');
assert(partRegistry.includes('shouldRestorePartVisible') && partRegistry.includes('revealInIdeAfterUse'), 'Workbench Part projections must preserve SOLO-created native content in IDE.');
assert(editorGroupRegistry.includes('editor.editorId ?? editor.typeId'), 'Editor projection must classify inputs by editor metadata.');
assert(editorGroupRegistry.includes('originalEditorPlacements') && editorGroupRegistry.includes('originalGroupLockStates'), 'SOLO grouping must capture IDE tab and lock state before projection.');
assert(editorGroupRegistry.includes('enforcePartOptions({ closeEmptyGroups: false })'), 'SOLO grouping must retain original empty IDE groups until restoration.');
assert(editorGroupRegistry.includes('GroupsArrangement.MAXIMIZE') && editorGroupRegistry.includes('ensureGroup(kind'), 'SOLO must expose one maximized native Editor Group per type.');
assert(editorGroupRegistry.indexOf('mainPart.arrangeGroups(GroupsArrangement.MAXIMIZE, group)') < editorGroupRegistry.indexOf('mainPart.activateGroup(group)'), 'Artifact group switching must maximize before fallback activation so sibling groups never flash between panels.');
assert(editorGroupRegistry.indexOf('await target.openEditor(editor') < editorGroupRegistry.indexOf('await source.closeEditor(editor'), 'Editor relocation must open the target before closing the source.');
assert(editorGroupRegistry.includes('const orderedEditors =') && editorGroupRegistry.includes('mainPart.activateGroup(destination)'), 'SOLO must merge every classified input into the IDE main editor group.');
assert(workbenchContribution.includes('soloArtifactEditorGroups.routeEditor') && workbenchContribution.includes('soloArtifactEditorGroups.enter()') && workbenchContribution.includes('soloArtifactEditorGroups.leave()'), 'Workbench must route editors through the complete SOLO group lifecycle.');
assert(workbenchContribution.indexOf('const groupedKinds = await this.soloArtifactEditorGroups.enter();') < workbenchContribution.indexOf("root.classList.add('chipos-solo-mode');"), 'SOLO must classify and prepaint native Artifact content before exposing its target layout.');
assert(workbenchContribution.indexOf('this.soloHostTransition.prepareNativeParts(this.getNativeTransitionParts(), false);') < workbenchContribution.lastIndexOf('await this.soloArtifactEditorGroups.leave();'), 'IDE must arm the displaced target frame before merging and prepainting Artifact editor groups.');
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
for (const commandName of ['chipos.setSurfaceMode', 'workbench.action.chipos.soloArtifactState', 'requestSoloHistory']) {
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
