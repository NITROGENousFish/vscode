/**
 * Centralized per-session state management.
 * Automatically saves/restores state on session switch.
 * Listeners are notified on set() and switchSession().
 */

const SESSION_DEFAULTS = {
  messages: [],
  isRunning: false,
  showThinkingPref: false,
  autoApprovePref: 'strict',
  modelRaw: '',
  thinkingRaw: '',
  todoData: [],
  fileChangesData: [],
  pendingConfirm: null,
  toolTraceCount: 0,
  taskStartedAt: 0,
  currentToolName: '',
  sessionTitle: '',
  filesExpanded: false,
};

export function createStore() {
  const _sessions = new Map();
  const _listeners = new Map();
  let _activeId = null;

  function createSession(id) {
    _sessions.set(id, { ...SESSION_DEFAULTS });
    if (!_activeId) _activeId = id;
    return id;
  }

  function removeSession(id) {
    _sessions.delete(id);
    if (_activeId === id) {
      const ids = [..._sessions.keys()];
      _activeId = ids.length ? ids[ids.length - 1] : null;
    }
  }

  function switchSession(id) {
    if (!_sessions.has(id)) return;
    _activeId = id;
    _notify('*', _sessions.get(id));
  }

  function get(key) {
    const s = _sessions.get(_activeId);
    return s ? s[key] : undefined;
  }

  function set(key, value) {
    const s = _sessions.get(_activeId);
    if (!s) return;
    s[key] = value;
    _notify(key, value);
  }

  function getSession(id) {
    return _sessions.get(id);
  }

  function getSessionOrder() {
    return [..._sessions.keys()];
  }

  function getActiveSessionId() {
    return _activeId;
  }

  function onChange(key, fn) {
    if (!_listeners.has(key)) _listeners.set(key, new Set());
    _listeners.get(key).add(fn);
    return () => {
      const s = _listeners.get(key);
      if (s) s.delete(fn);
    };
  }

  function _notify(key, value) {
    const set = _listeners.get(key);
    if (set) {
      for (const fn of set) {
        try { fn(value); }
        catch (e) { console.error(`[Store] listener error on "${key}":`, e); }
      }
    }
  }

  return {
    createSession,
    removeSession,
    switchSession,
    get,
    set,
    getSession,
    getSessionOrder,
    getActiveSessionId,
    get activeId() { return _activeId; },
    onChange,
  };
}
