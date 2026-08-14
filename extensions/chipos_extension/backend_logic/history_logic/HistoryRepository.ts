import * as fs from 'fs';
import * as path from 'path';

export interface HistoryEntry {
	readonly label: string;
	readonly sessionId?: string;
	readonly timestamp: number;
	readonly traceId: string;
}

interface StoredHistoryEntry {
	readonly archived_at?: number;
	readonly created_at?: number;
	readonly id?: string;
	readonly initial_query?: string;
	readonly session_id?: string;
	readonly timestamp?: number;
	readonly title?: string;
	readonly trace_id?: string;
	readonly updated_at?: number;
}

/** Reads and normalizes ChipOS' append-only workspace history. */
export function readHistoryEntries(workspacePath: string): HistoryEntry[] {
	const historyPath = path.join(workspacePath, '.coderust', 'history.jsonl');
	const entries = new Map<string, HistoryEntry>();
	if (!fs.existsSync(historyPath)) {
		return [];
	}

	let raw = '';
	try {
		raw = fs.readFileSync(historyPath, 'utf8');
	} catch (error) {
		console.warn(`[ChipOS] Unable to read session history: ${String(error)}`);
		return [];
	}

	for (const line of raw.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed) {
			continue;
		}
		try {
			const stored = JSON.parse(trimmed) as StoredHistoryEntry;
			const traceId = typeof stored.trace_id === 'string' ? stored.trace_id.trim() : '';
			const sessionId = typeof stored.session_id === 'string' ? stored.session_id.trim() : '';
			if (!traceId) {
				continue;
			}
			const rawTimestamp = Number(stored.archived_at ?? stored.updated_at ?? stored.created_at ?? stored.timestamp ?? 0);
			const timestamp = Number.isFinite(rawTimestamp) && rawTimestamp > 0
				? rawTimestamp < 1e12 ? rawTimestamp * 1000 : rawTimestamp
				: 0;
			const label = String(stored.initial_query || stored.title || sessionId || traceId || '未命名会话')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 80) || '未命名会话';
			entries.set(sessionId ? `session:${sessionId}` : `trace:${traceId}`, { label, sessionId: sessionId || undefined, timestamp, traceId });
		} catch {
			// Ignore a malformed JSONL row while preserving the remaining history.
		}
	}

	return Array.from(entries.values()).sort((left, right) => right.timestamp - left.timestamp).slice(0, 100);
}
