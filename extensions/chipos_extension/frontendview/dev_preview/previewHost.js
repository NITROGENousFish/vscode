/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

(() => {
	'use strict';

	const parameters = new URLSearchParams(window.location.search);
	const initialScenario = parameters.get('scenario') || 'full-trace';
	const initialSurface = parameters.get('surface') === 'ide' ? 'ide' : 'solo';
	const initialTheme = parameters.get('theme') === 'light' ? 'light' : 'dark';
	const scenarioPrompts = Object.freeze({
		empty: '',
		stream: 'Mock_stream',
		confirm: 'Mock_confirm card=agent_ask',
		diff: 'Mock_file_edit interactive=true',
		reports: 'Mock_report_gallery',
		'full-trace': 'Mock_full_trace',
		history: '/resume',
		running: 'Mock_slow ticks=100 delay_ms=100',
		error: 'Mock_error',
	});
	const fixturePaths = Object.freeze({
		report: '.chipos-mock/reports/mock_review.md',
		rtl: '.chipos-mock/rtl/mock_counter.sv',
		spec: '.chipos-mock/spec/mock_counter_spec.md',
		tb: '.chipos-mock/tb/mock_counter_tb.sv',
	});
	const historyEntries = [
		{ label: 'Mock_file_edit interactive=true', timestamp: Date.now() - 2 * 60_000, traceId: 'preview-trace-diff' },
		{ label: 'Mock_full_trace', timestamp: Date.now() - 8 * 60_000, traceId: 'preview-trace-full' },
		{ label: 'Mock_confirm card=agent_ask', timestamp: Date.now() - 55 * 60_000, traceId: 'preview-trace-confirm' },
		{ label: 'Mock_slow (cancelled)', timestamp: Date.now() - 26 * 60 * 60_000, traceId: 'preview-trace-cancelled' },
	];

	let activeSessionId = '';
	let generation = 0;
	let initialRunStarted = false;
	let pendingConfirmation;
	let previewState;
	let artifactPanelKind = 'default';
	let currentTheme = initialTheme;
	let currentSurface = initialSurface;
	const bootstrappedSessions = new Set();
	let mcpState = {
		global: { mcpServers: { documentation: { transport: 'sse', url: 'https://example.test/mcp' } } },
		workspace: { mcpServers: {} },
		resolvedPath: '/preview/.vscode/mcp.json',
	};
	let settingsState = { autoApproveMode: 'strict', dynamicSkillEnabled: true, model: 'mock-model', showThinking: true };

	document.body.classList.toggle('chipos-solo', currentSurface === 'solo');
	document.body.classList.toggle('chipos-ide', currentSurface === 'ide');
	document.body.classList.add(`preview-theme-${currentTheme}`);

	function dispatch(type, data = {}, sessionId = activeSessionId, extra = {}) {
		window.postMessage({ type, sessionId, data, ...extra }, '*');
	}

	function wait(milliseconds, expectedGeneration = generation) {
		return new Promise(resolve => {
			window.setTimeout(() => resolve(expectedGeneration === generation), milliseconds);
		});
	}

	async function emitSteps(steps, sessionId, expectedGeneration = generation) {
		for (const step of steps) {
			if (!await wait(step.delay ?? 180, expectedGeneration)) {
				return;
			}
			dispatch(step.type, step.data || {}, sessionId, step.extra || {});
		}
	}

	function taskStartSteps() {
		return [
			{ type: 'taskStarted', data: { trace_id: `preview-${Date.now()}` }, delay: 20 },
			{ type: 'status', data: { level: 'info', text: 'Static preview scenario started', tool_name: 'preview_orchestrator' }, delay: 60 },
		];
	}

	function streamSteps() {
		return [
			{ type: 'roundStart', data: { round: 1 }, delay: 80 },
			{ type: 'modelTurnStart', data: { step: 1 }, delay: 70 },
			{
				type: 'modelOutput',
				data: { content: '', is_delta: true, thinking: '读取预览场景并构造确定性计划……', thinking_is_delta: true },
				delay: 120,
			},
			{ type: 'modelOutput', data: { content: '## ChipOS UI Preview\n\n', is_delta: true }, delay: 170 },
			{ type: 'modelOutput', data: { content: '这是一条**确定性**流式消息，用于修改样式时观察排版。\n\n', is_delta: true }, delay: 170 },
			{ type: 'modelOutput', data: { content: `- 复用生产 renderer\n- 不连接后端\n- 支持 [file:${fixturePaths.rtl}] 点击\n`, is_delta: true }, delay: 170 },
			{
				type: 'modelTurnEnd',
				data: { step: 1, usage: { prompt_tokens: 512, completion_tokens: 144, total_tokens: 656 } },
				delay: 120,
			},
		];
	}

	function planData() {
		return {
			plan_id: 'preview-plan-001',
			milestones: [
				{ milestone_id: 'm1', title: '准备静态场景', description: '挂载 browser host adapter', status: 'done' },
				{ milestone_id: 'm2', title: '验证消息与卡片', description: '流、工具、确认与报告', status: 'active' },
				{ milestone_id: 'm3', title: '调整视觉样式', description: '只修改原 CSS', status: 'pending' },
			],
		};
	}

	function todoData() {
		return {
			todos: [
				{ task_id: 't1', task_des: '渲染用户消息与流式输出', task_status: 'completed' },
				{ task_id: 't2', task_des: '检查确认卡与 Artifact', task_status: 'in_progress' },
				{ task_id: 't3', task_des: '完成视觉回归', task_status: 'pending' },
			],
		};
	}

	function reportSteps() {
		return [
			{ type: 'plan', data: planData(), delay: 120 },
			{ type: 'todo', data: todoData(), delay: 90 },
			{
				type: 'loopProgress',
				data: { tool: 'sim_debug_loop', module: 'mock_counter', round: 2, max_rounds: 3, phase: 'fixing', status: 'running', summary: '修复后重新运行仿真' },
				delay: 120,
			},
			{
				type: 'lintReport',
				data: {
					title: 'Lint Report',
					path: fixturePaths.report,
					auto_fixable: true,
					errors: [
						{ file: fixturePaths.rtl, line: 9, column: 7, severity: 'warning', rule: 'MOCK_UNUSED_ENABLE', message: 'Preview warning for diagnostics styling' },
						{ file: fixturePaths.rtl, line: 1, severity: 'error', rule: '_tool_error', message: 'Recoverable preview banner' },
					],
				},
				delay: 140,
			},
			{
				type: 'simReport',
				data: {
					title: 'Simulation Report',
					path: fixturePaths.report,
					summary: '2/3 通过（包含一个用于错误态样式的确定性失败）',
					tests: [
						{ name: 'test_reset', status: 'pass', detail: 'reset observed at cycle 1' },
						{ name: 'test_enable', status: 'pass', detail: 'count increments only when enabled' },
						{ name: 'test_wrap', status: 'fail', detail: 'intentional preview failure at cycle 256' },
					],
				},
				delay: 140,
			},
			{
				type: 'coverageReport',
				data: { title: 'Coverage Report', path: fixturePaths.report, line_cov: 94.5, branch_cov: 88, toggle_cov: 91.2, overall_cov: 91.8, target: 95, round: 1, gaps: ['counter wrap-around cross coverage'] },
				delay: 140,
			},
			{
				type: 'ppaReport',
				data: { stage: 'improved', round: 1, module: 'mock_counter', rtl_path: fixturePaths.rtl, baseline_ppa: { area: 1042, delay_ns: 2.42, wns: 0.58, tns: 0, power_w: 0.012 }, best_ppa: { area: 998, delay_ns: 2.31, wns: 0.69, tns: 0, power_w: 0.011 }, improvement: { area: 4.22, delay_ns: 4.55, power_w: 8.33 }, strategy: 'PREVIEW-RULE-AREA-01', pareto_front_size: 2 },
				delay: 140,
			},
		];
	}

	function standardOptions() {
		return [
			{ action_id: 'approve', label: 'Approve 接受', is_default: true },
			{ action_id: 'reject', label: 'Reject 拒绝' },
			{ action_id: 'modify', label: 'Modify 提交意见', needs_input: true },
			{ action_id: 'stop', label: 'Stop 停止' },
		];
	}

	function diffConfirmationData(requestId = 'preview-diff-confirm') {
		return {
			card_type: 'diff_confirm',
			card_data: {
				file_path: fixturePaths.rtl,
				op: 'edit_file',
				diff: `--- a/${fixturePaths.rtl}\n+++ b/${fixturePaths.rtl}\n@@ -6,3 +6,4 @@\n+  input logic enable;\n`,
				old_lines: 13,
				new_lines: 16,
			},
			hook_id: 'H4-PREVIEW',
			options: standardOptions(),
			request_id: requestId,
			skippable: false,
			timeout_ms: 60_000,
		};
	}

	function agentAskData(requestId = 'preview-agent-ask-confirm') {
		return {
			card_type: 'agent_ask',
			card_data: {
				context: '选择这次静态预览要重点检查的视觉状态。',
				questions: [
					{
						question_id: 'focus',
						prompt: '你要先检查哪一部分？',
						options: [
							{ action_id: 'conversation', label: 'Conversation' },
							{ action_id: 'artifact', label: 'Artifact' },
							{ action_id: 'history', label: 'History' },
						],
					},
				],
			},
			hook_id: 'PREVIEW-ASK',
			options: [
				{ action_id: 'confirm', label: '确认', is_default: true },
				{ action_id: 'skip', label: '跳过' },
			],
			request_id: requestId,
			skippable: false,
			timeout_ms: 60_000,
		};
	}

	function completeSteps(status = 'success') {
		return [
			{
				type: 'todo',
				data: {
					todos: [
						{ task_id: 't1', task_des: '渲染用户消息与流式输出', task_status: 'completed' },
						{ task_id: 't2', task_des: '检查确认卡与 Artifact', task_status: 'completed' },
						{ task_id: 't3', task_des: '完成视觉回归', task_status: 'completed' },
					],
				},
				delay: 80,
			},
			{ type: 'taskComplete', data: { status, message: status === 'error' ? 'Static preview error branch' : undefined }, delay: 90 },
		];
	}

	async function startScenario(name, sessionId = activeSessionId) {
		generation++;
		const expectedGeneration = generation;
		pendingConfirmation = undefined;
		document.body.classList.remove('preview-native-artifact-visible');

		if (name === 'empty' || name === 'history') {
			if (name === 'history') {
				dispatch('openHistory', { entries: historyEntries }, sessionId);
			}
			return;
		}

		if (name === 'stream') {
			await emitSteps([...taskStartSteps(), ...streamSteps(), { type: 'chat', data: { content: 'Mock stream completed.' }, delay: 140 }, ...completeSteps()], sessionId, expectedGeneration);
			return;
		}

		if (name === 'confirm') {
			await emitSteps(taskStartSteps(), sessionId, expectedGeneration);
			if (expectedGeneration !== generation) {
				return;
			}
			pendingConfirmation = { kind: 'confirm', requestId: 'preview-agent-ask-confirm', sessionId };
			dispatch('confirmRequest', agentAskData(pendingConfirmation.requestId), sessionId);
			return;
		}

		if (name === 'diff') {
			await emitSteps([
				...taskStartSteps(),
				{ type: 'toolStart', data: { tool_name: 'edit_file', tool_id: 'preview-edit-001', args: { file_path: fixturePaths.rtl }, summary: '增加 enable 与异步复位' }, delay: 100 },
			], sessionId, expectedGeneration);
			if (expectedGeneration !== generation) {
				return;
			}
			showNativeEditor(fixturePaths.rtl, true);
			dispatch('soloArtifactEditorState', { activeKind: 'files', hasBrowserEditors: false, hasEditorEditors: true }, sessionId);
			pendingConfirmation = { kind: 'diff', requestId: 'preview-diff-confirm', sessionId };
			dispatch('confirmRequest', diffConfirmationData(pendingConfirmation.requestId), sessionId);
			return;
		}

		if (name === 'reports') {
			await emitSteps([
				...taskStartSteps(),
				...reportSteps(),
				{ type: 'chat', data: { content: '报告画廊已完成，可展开每个卡片检查密度与层级。' }, delay: 120 },
				...completeSteps(),
			], sessionId, expectedGeneration);
			return;
		}

		if (name === 'running') {
			await emitSteps([...taskStartSteps(), { type: 'todo', data: todoData(), delay: 100 }], sessionId, expectedGeneration);
			for (let index = 1; index <= 100; index++) {
				if (!await wait(160, expectedGeneration)) {
					return;
				}
				dispatch('loopProgress', { tool: 'sim_debug_loop', round: index, max_rounds: 100, phase: 'running', status: 'running', summary: `Static cancellable tick ${index}/100` }, sessionId);
			}
			return;
		}

		if (name === 'error') {
			await emitSteps([
				...taskStartSteps(),
				{ type: 'toolStart', data: { tool_name: 'mock_failing_tool', tool_id: 'preview-error-001', args: { fail: true } }, delay: 120 },
				{ type: 'toolResult', data: { tool_name: 'mock_failing_tool', tool_id: 'preview-error-001', content: 'PREVIEW_DETERMINISTIC_FAILURE', summary: 'Intentional preview failure', is_error: true }, delay: 150 },
				{ type: 'error', data: { message: 'PREVIEW_DETERMINISTIC_FAILURE: static error scenario' }, delay: 120 },
				{ type: 'taskComplete', data: { status: 'error', message: 'PREVIEW_DETERMINISTIC_FAILURE' }, delay: 120 },
			], sessionId, expectedGeneration);
			return;
		}

		showNativeEditor(fixturePaths.rtl, false);
		dispatch('soloArtifactEditorState', { activeKind: 'files', hasBrowserEditors: false, hasEditorEditors: true }, sessionId);
		await emitSteps([
			...taskStartSteps(),
			...streamSteps(),
			...reportSteps().slice(0, 2),
			{ type: 'toolStart', data: { tool_name: 'read_file', tool_id: 'preview-read-001', args: { file_path: fixturePaths.rtl }, summary: '读取旧版 Mock RTL' }, delay: 120 },
			{ type: 'toolResult', data: { tool_name: 'read_file', tool_id: 'preview-read-001', content: 'module mock_counter; endmodule', summary: '读取 13 行 SystemVerilog', file_path: fixturePaths.rtl, is_error: false }, delay: 120 },
			{ type: 'toolStart', data: { tool_name: 'edit_file', tool_id: 'preview-edit-001', args: { file_path: fixturePaths.rtl }, summary: '增加 enable 与异步复位' }, delay: 120 },
			{ type: 'confirmRequest', data: diffConfirmationData('preview-auto-diff'), delay: 100 },
			{ type: 'confirmAutoResolved', data: { request_id: 'preview-auto-diff', action: 'approve', reason: 'static_preview' }, delay: 180 },
			{ type: 'toolResult', data: { tool_name: 'edit_file', tool_id: 'preview-edit-001', content: 'Replaced 2 deterministic regions', summary: 'Mock RTL 修改已应用', file_path: fixturePaths.rtl, change_applied: true, is_error: false }, delay: 120 },
			{ type: 'fileChanges', data: { files: [{ path: fixturePaths.rtl, additions: 16, deletions: 3 }, { path: fixturePaths.tb, additions: 21, deletions: 0 }] }, delay: 120 },
			...reportSteps().slice(2),
			{ type: 'specReview', data: { spec_path: fixturePaths.spec, spec_name: 'Mock Counter Specification', summary: '规格覆盖 reset、enable、参数化位宽和 wrap-around。', files: [fixturePaths.spec, fixturePaths.rtl, fixturePaths.tb] }, delay: 120 },
			{ type: 'error', data: { message: 'PREVIEW_NON_FATAL_RENDER_TEST: the trace continues intentionally', recoverable: true }, delay: 120 },
			{ type: 'taskSummary', data: { title: 'Task Summary', path: fixturePaths.report, task_type: 'rtl_generation', verdict: 'success', summary: 'Complete deterministic static interaction trace', structured_data: { module_name: 'mock_counter', port_count: 4, line_count: 16, review_verdict: 'PASS', warning_count: 1 }, files: Object.values(fixturePaths) }, delay: 130 },
			{ type: 'chat', data: { content: `## Preview Trace 完成\n\n- Trace ID: \`preview-trace-full\`\n- RTL: \`${fixturePaths.rtl}\`\n- Testbench: \`${fixturePaths.tb}\`\n- 核心前端状态均已触发` }, delay: 140 },
			...completeSteps(),
		], sessionId, expectedGeneration);
	}

	function scenarioFromQuery(query) {
		const normalized = String(query || '').trim().toLowerCase();
		if (normalized === '/resume') return 'history';
		if (normalized.includes('full_trace')) return 'full-trace';
		if (normalized.includes('file_edit') || normalized.includes('diff')) return 'diff';
		if (normalized.includes('confirm')) return 'confirm';
		if (normalized.includes('report')) return 'reports';
		if (normalized.includes('slow') || normalized.includes('running')) return 'running';
		if (normalized.includes('error')) return 'error';
		if (normalized.includes('stream')) return 'stream';
		return document.getElementById('previewScenario')?.value || 'stream';
	}

	function finishConfirmation(message) {
		const confirmation = pendingConfirmation;
		if (!confirmation || confirmation.requestId !== message.requestId) {
			return;
		}
		pendingConfirmation = undefined;
		const action = message.action || 'confirm';
		if (action === 'stop') {
			generation++;
			dispatch('taskStopped', { status: 'cancelled' }, confirmation.sessionId);
			return;
		}
		if (confirmation.kind === 'diff') {
			dispatch('toolResult', { tool_name: 'edit_file', tool_id: 'preview-edit-001', content: 'Preview edit accepted', summary: 'Mock RTL 修改已应用', file_path: fixturePaths.rtl, change_applied: true, is_error: false }, confirmation.sessionId);
			dispatch('fileChanges', { files: [{ path: fixturePaths.rtl, additions: 16, deletions: 3 }] }, confirmation.sessionId);
		}
		dispatch('chat', { content: `Static confirmation received: \`action=${action}\`; comment=\`${message.comment || ''}\`` }, confirmation.sessionId);
		window.setTimeout(() => dispatch('taskComplete', { status: 'success' }, confirmation.sessionId), 120);
	}

	function restoredMessages(traceId) {
		return [
			{ id: `${traceId}-1`, role: 'user', type: 'text', content: traceId.includes('diff') ? 'Mock_file_edit interactive=true' : 'Mock_full_trace', timestamp: Date.now() - 10_000 },
			{ id: `${traceId}-2`, role: 'assistant', type: 'text', content: `## Restored Preview Trace\n\n已从 \`${traceId}\` 恢复静态历史。`, timestamp: Date.now() - 9_000 },
			{ id: `${traceId}-3`, role: 'tool', type: 'tool_start', content: 'read_file', metadata: { tool_name: 'read_file', tool_id: 'restored-tool' }, timestamp: Date.now() - 8_000 },
			{ id: `${traceId}-4`, role: 'tool', type: 'tool_result', content: '读取 13 行 SystemVerilog', metadata: { tool_name: 'read_file', tool_id: 'restored-tool', is_error: false }, timestamp: Date.now() - 7_000 },
			{ id: `${traceId}-5`, role: 'assistant', type: 'text', content: `产物：\`${fixturePaths.rtl}\``, timestamp: Date.now() - 6_000 },
		];
	}

	function setSurface(surface) {
		const target = surface === 'ide' ? 'ide' : 'solo';
		if (target === currentSurface) {
			return;
		}
		currentSurface = target;
		const transitionId = `preview-surface-${Date.now()}`;
		const data = { mode: target, transitionId, duration: 0, reduceMotion: true, viewportHeight: window.innerHeight, viewportWidth: window.innerWidth };
		dispatch('surfaceModePrepare', data, activeSessionId);
		window.setTimeout(() => {
			dispatch('surfaceModeAnimate', data, activeSessionId);
			dispatch('surfaceModeCommit', data, activeSessionId);
		}, 20);
		const select = document.getElementById('previewSurface');
		if (select) select.value = target;
	}

	function setTheme(theme) {
		currentTheme = theme === 'light' ? 'light' : 'dark';
		document.body.classList.toggle('preview-theme-light', currentTheme === 'light');
		document.body.classList.toggle('preview-theme-dark', currentTheme === 'dark');
		const select = document.getElementById('previewTheme');
		if (select) select.value = currentTheme;
	}

	function showNativeEditor(filePath, diff) {
		if (artifactPanelKind !== 'files' && artifactPanelKind !== 'browser') {
			return;
		}
		const editor = document.getElementById('previewNativeEditor');
		if (!editor) {
			return;
		}
		document.body.classList.add('preview-native-artifact-visible');
		editor.querySelector('.preview-native-editor-tab-name').textContent = diff ? `Diff: ${filePath.split('/').pop()}` : filePath.split('/').pop();
		editor.querySelector('.preview-native-editor-badge').textContent = diff ? 'static diff placeholder' : 'static editor placeholder';
	}

	function hideNativeEditor() {
		document.body.classList.remove('preview-native-artifact-visible');
	}

	function runFromControls() {
		const scenario = document.getElementById('previewScenario')?.value || 'full-trace';
		if (scenario === 'empty') {
			const url = new URL(window.location.href);
			url.searchParams.set('scenario', 'empty');
			window.location.assign(url);
			return;
		}
		const chatInput = document.getElementById('chatInput');
		const actionButton = document.getElementById('btnAction');
		if (!chatInput || !actionButton) {
			return;
		}
		if (actionButton.classList.contains('running')) {
			actionButton.click();
			window.setTimeout(runFromControls, 80);
			return;
		}
		chatInput.textContent = scenarioPrompts[scenario] || scenarioPrompts.stream;
		chatInput.dispatchEvent(new Event('input', { bubbles: true }));
		chatInput.focus();
		actionButton.click();
	}

	function reloadPreview() {
		const url = new URL(window.location.href);
		url.searchParams.set('scenario', document.getElementById('previewScenario')?.value || 'full-trace');
		url.searchParams.set('surface', currentSurface);
		url.searchParams.set('theme', currentTheme);
		window.location.assign(url);
	}

	function mountNativeEditor() {
		const main = document.getElementById('soloArtifactMain');
		if (!main || document.getElementById('previewNativeEditor')) {
			return;
		}
		const editor = document.createElement('div');
		editor.id = 'previewNativeEditor';
		editor.className = 'preview-native-editor';
		editor.innerHTML = `
			<div class="preview-native-editor-tabs">
				<div class="preview-native-editor-tab">
					<span class="preview-native-editor-tab-name">mock_counter.sv</span>
					<span class="preview-native-editor-badge">static editor placeholder</span>
				</div>
			</div>
			<code class="preview-native-editor-code" aria-label="Static native editor placeholder">
				<span>module mock_counter #(parameter WIDTH = 8) (</span>
				<span>  input  logic             clk,</span>
				<span>  input  logic             rst_n,</span>
				<span>  input  logic             enable,</span>
				<span>  output logic [WIDTH-1:0] count</span>
				<span>);</span>
				<span>  always_ff @(posedge clk or negedge rst_n) begin</span>
				<span>    if (!rst_n) count &lt;= '0;</span>
				<span>    else if (enable) count &lt;= count + 1'b1;</span>
				<span>  end</span>
				<span>endmodule</span>
			</code>`;
		main.appendChild(editor);
	}

	function mountControls() {
		if (document.getElementById('previewControlDock')) {
			return;
		}
		const dock = document.createElement('aside');
		dock.id = 'previewControlDock';
		dock.className = 'preview-control-dock';
		if (parameters.get('controls') === '0') {
			dock.classList.add('preview-controls-collapsed');
		}
		dock.innerHTML = `
			<div class="preview-control-header">
				<span>ChipOS UI Preview <span class="preview-control-title-detail">· no backend</span></span>
				<button id="previewControlsToggle" type="button" title="折叠预览控制器">⌄</button>
			</div>
			<div class="preview-control-body">
				<label class="preview-control-row"><span>Scenario</span><select id="previewScenario">
					<option value="full-trace">Full trace</option>
					<option value="stream">Streaming</option>
					<option value="confirm">Agent confirm</option>
					<option value="diff">Diff confirm</option>
					<option value="reports">Report gallery</option>
					<option value="history">History</option>
					<option value="running">Running / stop</option>
					<option value="error">Error</option>
					<option value="empty">Empty</option>
				</select></label>
				<label class="preview-control-row"><span>Surface</span><select id="previewSurface"><option value="solo">Solo</option><option value="ide">IDE webview</option></select></label>
				<label class="preview-control-row"><span>Theme</span><select id="previewTheme"><option value="dark">Dark</option><option value="light">Light</option></select></label>
				<div class="preview-control-actions"><button id="previewRun" class="preview-primary" type="button">Run</button><button id="previewReload" type="button">Reload clean</button></div>
				<div class="preview-control-hint">在真实输入框中也可发送 Mock_*。修改 production CSS 后页面会自动重建并刷新。</div>
			</div>`;
		document.body.appendChild(dock);
		const scenarioSelect = document.getElementById('previewScenario');
		if (scenarioSelect && scenarioPrompts[initialScenario] !== undefined) {
			scenarioSelect.value = initialScenario;
		}
		document.getElementById('previewSurface').value = currentSurface;
		document.getElementById('previewTheme').value = currentTheme;
		document.getElementById('previewControlsToggle').addEventListener('click', () => dock.classList.toggle('preview-controls-collapsed'));
		document.getElementById('previewRun').addEventListener('click', runFromControls);
		document.getElementById('previewReload').addEventListener('click', reloadPreview);
		document.getElementById('previewSurface').addEventListener('change', event => setSurface(event.target.value));
		document.getElementById('previewTheme').addEventListener('change', event => setTheme(event.target.value));
	}

	function bootstrapSession(sessionId) {
		if (!sessionId || bootstrappedSessions.has(sessionId)) {
			return;
		}
		bootstrappedSessions.add(sessionId);
		dispatch('connectionState', {}, sessionId, { label: 'connected' });
		dispatch('initSettings', settingsState, sessionId);
		dispatch('skillTreeData', {
			enabled: true,
			static_skills: [
				{ name: 'rtl-review', description: 'Review RTL structure and reset semantics' },
				{ name: 'verification-plan', description: 'Create a deterministic verification plan' },
			],
			user_skills: [],
		}, sessionId);
		dispatch('soloHistory', { entries: historyEntries }, sessionId);
		dispatch('titleBarLayout', { titleBarHeight: 35, modeSwitcherLeft: 86, modeSwitcherWidth: 104 }, sessionId);
		if (!initialRunStarted) {
			initialRunStarted = true;
			window.setTimeout(() => {
				if (initialScenario === 'history') {
					dispatch('openHistory', { entries: historyEntries }, sessionId);
				} else if (initialScenario !== 'empty') {
					runFromControls();
				}
			}, 180);
		}
	}

	function handleTitleBarCommand(command) {
		switch (command) {
			case 'chipos.newSession':
				dispatch('newSessionFromHost');
				break;
			case 'chipos.sessionHistory':
				dispatch('openHistory', { entries: historyEntries });
				break;
			case 'chipos.openMcpSettings':
				dispatch('toggleMcpPanel');
				break;
			case 'chipos.clearHistory':
				dispatch('clearHistoryFromHost');
				break;
			case 'chipos.closeAllSessions':
				dispatch('closeAllFromHost');
				break;
			case 'chipos.disconnect':
				dispatch('connectionState', {}, activeSessionId, { label: 'disconnected' });
				break;
			case 'chipos.openSettings':
				setTheme(currentTheme === 'dark' ? 'light' : 'dark');
				break;
		}
	}

	function handleHostMessage(message) {
		switch (message.type) {
			case 'newSession':
				activeSessionId = message.sessionId;
				window.setTimeout(() => bootstrapSession(message.sessionId), 0);
				break;
			case 'ready':
				activeSessionId = message.sessionId || activeSessionId;
				window.setTimeout(() => bootstrapSession(activeSessionId), 0);
				break;
			case 'sendTask':
				activeSessionId = message.sessionId || activeSessionId;
				void startScenario(scenarioFromQuery(message.query), activeSessionId);
				break;
			case 'stop':
				generation++;
				pendingConfirmation = undefined;
				dispatch('taskStopped', { status: 'cancelled' }, message.sessionId || activeSessionId);
				break;
			case 'confirmResponse':
				finishConfirmation(message);
				break;
			case 'requestSoloHistory':
				dispatch('soloHistory', { entries: historyEntries });
				break;
			case 'showSessionHistory':
				dispatch('openHistory', { entries: historyEntries });
				break;
			case 'resumeByTrace':
				dispatch('trace_restored', { messages: restoredMessages(message.traceId), meta: { user_query: historyEntries.find(entry => entry.traceId === message.traceId)?.label || `Trace ${message.traceId}` } }, message.sessionId || activeSessionId, { trace_id: message.traceId });
				break;
			case 'executeTitleBarCommand':
				handleTitleBarCommand(message.command);
				break;
			case 'toggleSurfaceMode':
				setSurface(currentSurface === 'solo' ? 'ide' : 'solo');
				break;
			case 'requestTitleBarLayout':
				dispatch('titleBarLayout', { titleBarHeight: 35, modeSwitcherLeft: 86, modeSwitcherWidth: 104 });
				break;
			case 'settingChange':
				settingsState = message.key === 'dynamicSkill.enabled'
					? { ...settingsState, dynamicSkillEnabled: message.value }
					: { ...settingsState, [message.key]: message.value };
				dispatch('initSettings', settingsState);
				dispatch('settings_ack', { ok: true, config: settingsState });
				break;
			case 'searchFiles':
				dispatch('fileSearchResults', { items: [
					{ name: 'mock_counter.sv', path: fixturePaths.rtl, type: 'file' },
					{ name: 'mock_counter_tb.sv', path: fixturePaths.tb, type: 'file' },
					{ name: 'reports', path: '.chipos-mock/reports', type: 'folder' },
				].filter(item => !message.query || item.name.includes(message.query)) });
				break;
			case 'soloArtifactToolMenu':
				dispatch('soloArtifactToolMenuSelection', { kind: message.openKinds?.includes('files') ? 'terminal' : 'files' });
				break;
			case 'soloArtifactState':
				artifactPanelKind = message.activeKind || 'default';
				if (!message.nativeToolVisible || message.activeKind === 'default' || message.activeKind === 'changes' || message.activeKind === 'terminal') {
					hideNativeEditor();
				} else if (message.activeKind === 'files' || message.activeKind === 'browser') {
					showNativeEditor(message.activeKind === 'browser' ? 'preview://chipos-artifact' : fixturePaths.rtl, false);
					dispatch('soloArtifactEditorState', { activeKind: message.activeKind, hasBrowserEditors: message.activeKind === 'browser', hasEditorEditors: message.activeKind === 'files' });
				}
				break;
			case 'openFile':
			case 'openGitDiff':
				if (artifactPanelKind === 'files') {
					showNativeEditor(message.path || fixturePaths.rtl, message.type === 'openGitDiff');
				}
				dispatch('soloArtifactEditorState', { activeKind: 'files', hasBrowserEditors: false, hasEditorEditors: true });
				break;
			case 'clearFileChanges':
			case 'undoAllFileChanges':
				dispatch('fileChanges', { files: [] }, message.sessionId || activeSessionId);
				break;
			case 'mcpLoadState':
				dispatch('mcpLoadState', mcpState);
				break;
			case 'mcpSaveConfig':
				mcpState = { ...mcpState, [message.scope]: { mcpServers: message.servers || {} } };
				dispatch('mcpStateUpdate', { ...mcpState, saveResult: { ok: true } });
				break;
			case 'mcpTestConnection':
				dispatch('mcpTestResult', { success: true, latencyMs: 18 });
				break;
			case 'createSkill':
				dispatch('skill_created', { ok: true, name: message.name || 'preview-skill' });
				break;
			case 'deleteSkill':
				dispatch('skill_deleted', { ok: true, name: message.name });
				break;
			case 'persistState':
				previewState = message;
				break;
			default:
				console.debug('[chipos-preview] Host message:', message);
		}
	}

	const vscodeApi = Object.freeze({
		getState: () => undefined,
		postMessage: handleHostMessage,
		setState: state => {
			previewState = state;
		},
	});

	window.acquireVsCodeApi = () => vscodeApi;
	window.chiposPreview = Object.freeze({ dispatch, reload: reloadPreview, run: runFromControls, setSurface, setTheme, state: () => previewState });

	window.addEventListener('DOMContentLoaded', () => {
		mountNativeEditor();
		mountControls();
	});

	if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
		const reloadEvents = new EventSource('/__preview/events');
		reloadEvents.onmessage = event => {
			if (event.data === 'reload') {
				window.location.reload();
			}
		};
	}
})();
