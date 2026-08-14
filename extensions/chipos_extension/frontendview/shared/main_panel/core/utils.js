/**
 * Shared utility functions for webview modules.
 */

export function escHtml(s) {
  if (s == null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function genId() {
  return 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

export function truncStr(s, max) {
  return !s ? '' : s.length <= max ? s : s.substring(0, max) + '\u2026';
}

export function timeLabel() {
  var d = new Date();
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
}

export function fmtElapsed(ms) {
  var s = Math.floor(ms / 1000);
  var m = Math.floor(s / 60);
  s = s % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

export const CHEVRON_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg>';
