export const ARTIFACT_TOOL_DEFINITIONS = Object.freeze({
	files: { iconPath: 'M2 2h12v12H2V2Zm1.5 1.5v9h3v-9h-3Zm4.5 0v9h4v-9h-4Z', label: 'Editor' },
	terminal: { iconPath: 'M2 3h12v10H2V3Zm1.5 1.5v7h9v-7h-9Zm1 1 2 2-2 2 1 1 3-3-3-3-1 1Zm4 4h3V11h-3V9.5Z', label: 'Terminal' },
	browser: { iconPath: 'M8 1.5A6.5 6.5 0 1 1 8 14.5 6.5 6.5 0 0 1 8 1.5Zm-4.7 5.75h2.05c.08-1.5.42-2.87.95-3.86a5.03 5.03 0 0 0-3 3.86Zm0 1.5a5.03 5.03 0 0 0 3 3.86 9.6 9.6 0 0 1-.95-3.86H3.3Zm3.56-1.5h2.28C9 4.62 8.28 3 8 3s-1 1.62-1.14 4.25Zm0 1.5C7 11.38 7.72 13 8 13s1-1.62 1.14-4.25H6.86Zm3.79-1.5h2.05a5.03 5.03 0 0 0-3-3.86c.53.99.87 2.36.95 3.86Zm0 1.5a9.6 9.6 0 0 1-.95 3.86 5.03 5.03 0 0 0 3-3.86h-2.05Z', label: 'Browser' },
	changes: { iconPath: 'M3 2h1.5v8.4l1.8-1.8 1.05 1.05L3.75 13.3.15 9.65 1.2 8.6 3 10.4V2Zm8.5.7 3.6 3.65-1.05 1.05-1.8-1.8V14h-1.5V5.6L8.95 7.4 7.9 6.35 11.5 2.7Z', label: 'Changes' },
});

export const ARTIFACT_NATIVE_TOOL_KINDS = new Set(['files', 'terminal', 'browser']);

export function isArtifactToolKind(kind) {
	return Object.hasOwn(ARTIFACT_TOOL_DEFINITIONS, kind);
}
