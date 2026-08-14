import * as vscode from 'vscode';
import type { AutoApproveMode, LLMConfig } from '../protocol_logic/protocol';

const SECTION = 'chipos';

export function getBackendUrl(): string {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<string>('backendUrl', 'ws://127.0.0.1:8000/ws/agent');
}

export function getModel(): string {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<string>('model', '');
}

export function getAutoApproveMode(): AutoApproveMode {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<AutoApproveMode>('autoApproveMode', 'standard');
}

export function getShowThinking(): boolean {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<boolean>('showThinking', false);
}

export function getRejectUnauthorized(): boolean {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<boolean>('rejectUnauthorized', true);
}

export function getProvider(): string {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<string>('provider', 'auto');
}

export function getEnableBuiltinTools(): boolean {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<boolean>('enableBuiltinTools', true);
}

export function getLLMConfig(): LLMConfig | undefined {
  const model = getModel();
  // api_key and base_url are no longer configurable via VS Code settings —
  // they are resolved from environment variables on the backend side.
  // Only model is required from the user.
  if (!model) {
    return undefined;
  }

  let provider = getProvider();
  if (provider === 'auto') {
    provider = model.toLowerCase().startsWith('claude') ? 'anthropic' : 'openai';
  }

  return {
    api_key: '',
    provider: provider,
    base_url: '',
    model: model,
    enable_builtin_tools: getEnableBuiltinTools(),
  };
}

export interface MissingLLMFields {
  model: boolean;
}

export function getMissingLLMFields(): MissingLLMFields {
  return {
    model: !getModel(),
  };
}

export function getDynamicSkillEnabled(): boolean {
  return vscode.workspace
    .getConfiguration(SECTION)
    .get<boolean>('dynamicSkill.enabled', true);
}

export function getWorkspacePath(): string {
  const folders = vscode.workspace.workspaceFolders;
  if (folders && folders.length > 0) {
    return folders[0].uri.fsPath;
  }
  return '.';
}
