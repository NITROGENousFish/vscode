/**
 * Lightweight event bus for webview module communication.
 * Handler errors are caught to prevent cascading failures.
 */
export function createEventBus() {
  const _handlers = new Map();

  function on(type, handler) {
    if (!_handlers.has(type)) _handlers.set(type, new Set());
    _handlers.get(type).add(handler);
    return () => off(type, handler);
  }

  function off(type, handler) {
    const set = _handlers.get(type);
    if (set) set.delete(handler);
  }

  function emit(type, data) {
    const handlers = _handlers.get(type);
    if (handlers) {
      for (const fn of handlers) {
        try { fn(data); }
        catch (e) { console.error(`[EventBus] handler error on "${type}":`, e); }
      }
    }
  }

  function once(type, handler) {
    const unsub = on(type, (data) => { unsub(); handler(data); });
    return unsub;
  }

  return { on, off, emit, once };
}
