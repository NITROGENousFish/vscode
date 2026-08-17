/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as esbuild from 'esbuild';
import { watch } from 'node:fs';
import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendRoot = path.join(extensionRoot, 'frontendview');
const outputRoot = path.join(extensionRoot, '.preview');
const argumentsList = process.argv.slice(2);

function argumentValue(name, fallback) {
	const prefix = `--${name}=`;
	const value = argumentsList.find(argument => argument.startsWith(prefix));
	return value ? value.slice(prefix.length) : fallback;
}

const buildOnly = argumentsList.includes('--build-only');
const shouldOpen = argumentsList.includes('--open');
const requestedPort = Number(argumentValue('port', '4173'));
const initialScenario = argumentValue('scenario', 'full-trace');
const initialSurface = argumentValue('surface', 'solo');
const initialTheme = argumentValue('theme', 'dark');
const reloadClients = new Set();

const read = relativePath => readFile(path.join(extensionRoot, relativePath), 'utf8');

async function buildPreview() {
	console.log('[chipos-preview] Building static preview...');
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

	let html = shell
		.replace('<!-- SOLO_HISTORY_REGION -->', historyRegion.trim())
		.replace('<!-- SOLO_CONVERSATION_MAIN -->', conversationMain.trim())
		.replace('<!-- SOLO_ARTIFACT_REGION -->', artifactRegion.trim())
		.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>\s*/, '\n')
		.replace('<!-- CSS_URI -->', './chat.css')
		.replace('<!-- SURFACE_MODE -->', 'chipos-solo chipos-preview')
		.replace('<!-- NONCE -->', 'preview')
		.replace('<!-- JS_URI -->', './chat.js');
	html = html
		.replace('</head>', '  <link rel="stylesheet" href="./preview.css" />\n</head>')
		.replace('<script nonce="preview" src="./chat.js"></script>', '<script src="./previewHost.js"></script>\n  <script src="./chat.js"></script>');

	const css = [conversationStyles, historyStyles, soloStyles, artifactStyles, surfaceTransitionStyles].join('\n');
	await mkdir(outputRoot, { recursive: true });
	await Promise.all([
		writeFile(path.join(outputRoot, 'index.html'), html),
		writeFile(path.join(outputRoot, 'chat.css'), css),
		cp(path.join(frontendRoot, 'dev_preview', 'preview.css'), path.join(outputRoot, 'preview.css')),
		cp(path.join(frontendRoot, 'dev_preview', 'previewHost.js'), path.join(outputRoot, 'previewHost.js')),
		esbuild.build({
			entryPoints: [path.join(frontendRoot, 'main.js')],
			bundle: true,
			outfile: path.join(outputRoot, 'chat.js'),
			format: 'iife',
			sourcemap: true,
			target: ['es2020'],
		}),
	]);
}

function contentType(filePath) {
	switch (path.extname(filePath)) {
		case '.html': return 'text/html; charset=utf-8';
		case '.css': return 'text/css; charset=utf-8';
		case '.js': return 'text/javascript; charset=utf-8';
		case '.map': return 'application/json; charset=utf-8';
		case '.svg': return 'image/svg+xml';
		default: return 'application/octet-stream';
	}
}

function openUrl(url) {
	const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
	const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
	const child = spawn(command, args, { detached: true, stdio: 'ignore' });
	child.unref();
}

async function listen(server, port) {
	return new Promise((resolve, reject) => {
		const handleError = error => {
			server.off('listening', handleListening);
			reject(error);
		};
		const handleListening = () => {
			server.off('error', handleError);
			resolve();
		};
		server.once('error', handleError);
		server.once('listening', handleListening);
		server.listen(port, '127.0.0.1');
	});
}

await buildPreview();

if (buildOnly) {
	console.log(`[chipos-preview] Built ${path.join(outputRoot, 'index.html')}`);
	process.exit(0);
}

const server = http.createServer(async (request, response) => {
	try {
		const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
		if (requestUrl.pathname === '/__preview/events') {
			response.writeHead(200, {
				'Cache-Control': 'no-cache',
				'Connection': 'keep-alive',
				'Content-Type': 'text/event-stream',
			});
			response.write(': connected\n\n');
			reloadClients.add(response);
			request.on('close', () => reloadClients.delete(response));
			return;
		}

		const relativePath = requestUrl.pathname === '/' ? 'index.html' : decodeURIComponent(requestUrl.pathname.slice(1));
		const filePath = path.resolve(outputRoot, relativePath);
		if (!filePath.startsWith(`${outputRoot}${path.sep}`) && filePath !== path.join(outputRoot, 'index.html')) {
			response.writeHead(403).end('Forbidden');
			return;
		}
		const fileStats = await stat(filePath);
		if (!fileStats.isFile()) {
			response.writeHead(404).end('Not found');
			return;
		}
		response.writeHead(200, {
			'Cache-Control': 'no-store',
			'Content-Type': contentType(filePath),
		});
		response.end(await readFile(filePath));
	} catch (error) {
		response.writeHead(error?.code === 'ENOENT' ? 404 : 500).end(error?.code === 'ENOENT' ? 'Not found' : String(error));
	}
});

try {
	await listen(server, Number.isFinite(requestedPort) ? requestedPort : 4173);
} catch (error) {
	if (error?.code !== 'EADDRINUSE') {
		throw error;
	}
	console.warn(`[chipos-preview] Port ${requestedPort} is busy; selecting a free port.`);
	await listen(server, 0);
}

const address = server.address();
const port = typeof address === 'object' && address ? address.port : requestedPort;
const query = new URLSearchParams({ scenario: initialScenario, surface: initialSurface, theme: initialTheme });
const previewUrl = `http://127.0.0.1:${port}/?${query}`;
console.log(`[chipos-preview] Ready at ${previewUrl}`);

if (shouldOpen) {
	openUrl(previewUrl);
}

let rebuildTimer;
let rebuilding = false;
let rebuildQueued = false;

async function rebuildAndReload() {
	if (rebuilding) {
		rebuildQueued = true;
		return;
	}
	rebuilding = true;
	try {
		await buildPreview();
		for (const client of reloadClients) {
			client.write('data: reload\n\n');
		}
		console.log('[chipos-preview] Rebuilt; browser reloaded.');
	} catch (error) {
		console.error('[chipos-preview] Rebuild failed:', error);
	} finally {
		rebuilding = false;
		if (rebuildQueued) {
			rebuildQueued = false;
			void rebuildAndReload();
		}
	}
}

const sourceWatcher = watch(frontendRoot, { recursive: true }, () => {
	clearTimeout(rebuildTimer);
	rebuildTimer = setTimeout(() => void rebuildAndReload(), 80);
});

function shutdown() {
	sourceWatcher.close();
	for (const client of reloadClients) {
		client.end();
	}
	server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
