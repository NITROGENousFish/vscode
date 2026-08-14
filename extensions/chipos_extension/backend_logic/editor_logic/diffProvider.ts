import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { execFile } from 'child_process';
import type { DiffPreviewData } from '../protocol_logic/protocol';

/**
 * Opens a native VSCode diff editor from a diff_preview server message.
 *
 * Two paths:
 * - Backend supplied ``old_content`` + ``new_content`` (the new flow for
 *   requirement #3): write both to temp files and diff them. We never
 *   touch the real file — the backend defers the disk write until the
 *   user clicks Approve, so reading from disk would either show empty
 *   (file doesn't exist yet) or the OLD content (already-written +
 *   identical to "new" → empty diff).
 * - Legacy fallback: reconstruct the "old" side from disk and diff
 *   against the real file. Kept for any caller that still emits the
 *   minimal {file_path, hunks} payload.
 */
export async function openDiffEditor(
  data: DiffPreviewData,
  workspacePath?: string,
): Promise<void> {
  if (!data.file_path) {
    return;
  }

  // Auto-approve path: backend already wrote (or will silently write)
  // the file. Per the user's spec, do not interrupt with a diff editor —
  // the simple inline diff card in the chat panel still renders.
  if (data.auto) {
    return;
  }

  const ws = (workspacePath ?? '').replace(/\/+$/, '');
  const filePath = resolveArgPath(data.file_path, ws);

  const tmpDir = path.join(os.tmpdir(), 'chipos-diff');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  // New flow: backend supplied both sides → diff temp vs temp, never
  // touching the real file.
  if (typeof data.new_content === 'string') {
    const baseName = path.basename(filePath);
    const oldTmp = path.join(tmpDir, baseName + '.old');
    const newTmp = path.join(tmpDir, baseName + '.proposed');
    fs.writeFileSync(oldTmp, data.old_content ?? '', 'utf8');
    fs.writeFileSync(newTmp, data.new_content, 'utf8');
    const leftUri = vscode.Uri.file(oldTmp);
    const rightUri = vscode.Uri.file(newTmp);
    const title = `ChipOS Diff: ${baseName} (proposed)`;
    await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, title);
    return;
  }

  // Legacy path: hunks-only payload. Reconstruct old from disk, diff
  // against the real file.
  const rightUri = vscode.Uri.file(filePath);
  let originalExists = false;
  let originalContent = '';
  try {
    originalContent = fs.readFileSync(filePath, 'utf8');
    originalExists = true;
  } catch {
    // File may not exist yet (new file)
  }

  if (!originalExists || !data.hunks?.length) {
    // Just open the file normally
    await vscode.window.showTextDocument(rightUri, { preview: true });
    return;
  }

  const tmpFile = path.join(tmpDir, path.basename(filePath) + '.orig');
  fs.writeFileSync(tmpFile, originalContent, 'utf8');

  const leftUri = vscode.Uri.file(tmpFile);
  const title = `ChipOS Diff: ${path.basename(filePath)}`;

  await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, title);
}

/**
 * Resolve a tool-arg path against the workspace.
 *
 * Mirrors the backend's path semantics: an absolute path that already
 * lives inside the workspace (e.g. '/home/xx/wd/rtl/a.sv' with workspace
 * '/home/xx/wd') is used as-is; any other '/…' path is a workspace-virtual
 * path (backend virtual_mode) and is joined onto the workspace; relative
 * paths join as before. Without the workspace-prefix check, absolute args
 * were double-joined ('<ws>/home/xx/wd/…') and virtual paths were mistaken
 * for host-absolute paths.
 */
function resolveArgPath(filePath: string, workspacePath: string): string {
  if (!filePath.startsWith('/')) {
    return path.join(workspacePath || '.', filePath);
  }
  for (const ws of workspacePrefixes(workspacePath)) {
    if (filePath === ws || filePath.startsWith(ws + '/')) {
      return filePath;
    }
  }
  if (!workspacePath) {
    return filePath;
  }
  return path.join(workspacePath, filePath);
}

function workspacePrefixes(workspacePath: string): string[] {
  const ws = workspacePath.replace(/\/+$/, '');
  const out = ws ? [ws] : [];
  // The backend resolves root_dir (Path.resolve), so absolute paths it
  // reports may use the realpath form of a symlinked workspace.
  try {
    const real = fs.realpathSync(ws).replace(/\/+$/, '');
    if (real && real !== ws) {
      out.push(real);
    }
  } catch { /* keep the lexical form only */ }
  return out;
}

/**
 * Opens a native VS Code diff editor comparing the file's HEAD version
 * against the current working copy, using the built-in Git extension API.
 */
export async function openGitDiff(
  relativePath: string,
  workspacePath: string,
): Promise<void> {
  const fullPath = path.join(workspacePath, relativePath);
  const rightUri = vscode.Uri.file(fullPath);

  try {
    const gitExt = vscode.extensions.getExtension('vscode.git');
    if (gitExt) {
      if (!gitExt.isActive) {
        await gitExt.activate();
      }
      const api = gitExt.exports.getAPI(1);
      const repo = api.repositories.find(
        (r: { rootUri: vscode.Uri }) => fullPath.startsWith(r.rootUri.fsPath),
      );
      if (repo) {
        const headUri = repo.toGitUri(vscode.Uri.file(fullPath), 'HEAD');
        const title = `${path.basename(relativePath)} (HEAD vs Working)`;
        await vscode.commands.executeCommand('vscode.diff', headUri, rightUri, title);
        return;
      }
    }
  } catch {
    // Git extension API unavailable or failed; fall back to opening the file directly
  }

  await vscode.window.showTextDocument(rightUri, { preview: true });
}

/**
 * Get git diff statistics (additions/deletions) for a file against HEAD.
 */
export function getGitDiffStats(
  relativePath: string,
  workspacePath: string,
): Promise<{ additions: number; deletions: number }> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['diff', '--numstat', 'HEAD', '--', relativePath],
      { cwd: workspacePath, timeout: 5000 },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve({ additions: 0, deletions: 0 });
          return;
        }
        const parts = stdout.trim().split('\t');
        const additions = parts[0] === '-' ? 0 : parseInt(parts[0], 10) || 0;
        const deletions = parts[1] === '-' ? 0 : parseInt(parts[1], 10) || 0;
        resolve({ additions, deletions });
      },
    );
  });
}

/**
 * Check whether a file is tracked by git.
 */
export function isGitTracked(
  relativePath: string,
  workspacePath: string,
): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['ls-files', '--error-unmatch', relativePath],
      { cwd: workspacePath, timeout: 3000 },
      (err) => resolve(!err),
    );
  });
}

/**
 * Run `git diff --numstat HEAD` to get all changed files with their stats.
 * Also includes untracked files via `git ls-files --others --exclude-standard`.
 */
export function getAllGitChangedFiles(
  workspacePath: string,
): Promise<{ path: string; additions: number; deletions: number; action: 'created' | 'modified' }[]> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['diff', '--numstat', 'HEAD'],
      { cwd: workspacePath, timeout: 10000 },
      (err, stdout) => {
        const results: { path: string; additions: number; deletions: number; action: 'created' | 'modified' }[] = [];
        if (!err && stdout.trim()) {
          for (const line of stdout.trim().split('\n')) {
            const parts = line.split('\t');
            if (parts.length >= 3) {
              const additions = parts[0] === '-' ? 0 : parseInt(parts[0], 10) || 0;
              const deletions = parts[1] === '-' ? 0 : parseInt(parts[1], 10) || 0;
              results.push({ path: parts[2], additions, deletions, action: 'modified' });
            }
          }
        }
        // Also get untracked (new) files
        execFile(
          'git',
          ['ls-files', '--others', '--exclude-standard'],
          { cwd: workspacePath, timeout: 5000 },
          (err2, stdout2) => {
            if (!err2 && stdout2.trim()) {
              const untracked = stdout2.trim().split('\n').filter(
                (fp) => fp && !results.some((r) => r.path === fp),
              );
              if (untracked.length) {
                Promise.all(
                  untracked.map((fp) =>
                    getFileLineCount(path.join(workspacePath, fp)).then((lines) => ({
                      path: fp,
                      additions: lines,
                      deletions: 0,
                      action: 'created' as const,
                    })),
                  ),
                ).then((items) => {
                  results.push(...items);
                  resolve(results);
                });
                return;
              }
            }
            resolve(results);
          },
        );
      },
    );
  });
}

export function getFileLineCount(fullPath: string): Promise<number> {
  return new Promise((resolve) => {
    try {
      const content = fs.readFileSync(fullPath, 'utf8');
      resolve(content.split('\n').length);
    } catch {
      resolve(0);
    }
  });
}
