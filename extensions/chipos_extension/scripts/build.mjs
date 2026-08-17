import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = path.join(extensionRoot, 'dist');
const mediaOutput = path.join(outputRoot, 'webview', 'media');

const read = relativePath => readFile(path.join(extensionRoot, relativePath), 'utf8');

async function buildWebviewAssets() {
	const [shell, historyRegion, conversationMain, artifactRegion, conversationStyles, historyStyles, soloStyles, artifactStyles, surfaceTransitionStyles] = await Promise.all([
		read('frontendview/shell/chat.template.html'),
		read('frontendview/solo_view/history_region/history_region.html'),
		read('frontendview/shared/main_panel/main_panel.html'),
		read('frontendview/solo_view/artifact_region/artifact_region.html'),
		read('frontendview/shared/main_panel/main_panel.css'),
		read('frontendview/ide_extension_view/history/history.css'),
		read('frontendview/solo_view/solo_view.css'),
		read('frontendview/solo_view/artifact_region/artifact_region.css'),
		read('frontendview/solo_view/surface_transition/surface_transition.css'),
	]);

	const html = shell
		.replace('<!-- SOLO_HISTORY_REGION -->', historyRegion.trim())
		.replace('<!-- SOLO_CONVERSATION_MAIN -->', conversationMain.trim())
		.replace('<!-- SOLO_ARTIFACT_REGION -->', artifactRegion.trim());
	const css = [conversationStyles, historyStyles, soloStyles, artifactStyles, surfaceTransitionStyles].join('\n');

	await Promise.all([
		writeFile(path.join(mediaOutput, 'chat.html'), html),
		writeFile(path.join(mediaOutput, 'chat.css'), css),
		esbuild.build({
			entryPoints: [path.join(extensionRoot, 'frontendview', 'main.js')],
			bundle: true,
			outfile: path.join(mediaOutput, 'chat.js'),
			format: 'iife',
			sourcemap: true,
			target: ['es2020'],
		}),
	]);
}

async function buildBackend() {
	await esbuild.build({
		entryPoints: [path.join(extensionRoot, 'backend_logic', 'extension.ts')],
		bundle: true,
		outfile: path.join(outputRoot, 'extension.js'),
		format: 'cjs',
		platform: 'node',
		target: ['node20'],
		sourcemap: true,
		external: ['vscode', 'bufferutil', 'utf-8-validate'],
	});
	await Promise.all([
		cp(path.join(extensionRoot, 'backend_logic', 'entry.js'), path.join(outputRoot, 'entry.js')),
		cp(path.join(extensionRoot, 'backend_logic', 'solo_session_logic', 'solo.js'), path.join(outputRoot, 'solo.js')),
	]);
}

await rm(outputRoot, { recursive: true, force: true });
await mkdir(mediaOutput, { recursive: true });
await Promise.all([buildWebviewAssets(), buildBackend()]);
