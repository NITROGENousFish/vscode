"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __typeError = (msg) => {
    throw TypeError(msg);
  };
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
  var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
  var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);

  // frontendview/shared/main_panel/core/eventBus.js
  function createEventBus() {
    const _handlers = /* @__PURE__ */ new Map();
    function on(type, handler) {
      if (!_handlers.has(type)) _handlers.set(type, /* @__PURE__ */ new Set());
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
          try {
            fn(data);
          } catch (e) {
            console.error(`[EventBus] handler error on "${type}":`, e);
          }
        }
      }
    }
    function once(type, handler) {
      const unsub = on(type, (data) => {
        unsub();
        handler(data);
      });
      return unsub;
    }
    return { on, off, emit, once };
  }

  // frontendview/shared/main_panel/core/messageModel.js
  var _bus;
  var _messages = /* @__PURE__ */ new Map();
  var MAX_MESSAGES_PER_SESSION = 200;
  var _msgCounter = 0;
  function nextId() {
    return "m_" + Date.now() + "_" + ++_msgCounter;
  }
  function push(sessionId, msg) {
    if (!sessionId) return;
    let arr = _messages.get(sessionId);
    if (!arr) {
      arr = [];
      _messages.set(sessionId, arr);
    }
    arr.push(msg);
    if (arr.length > MAX_MESSAGES_PER_SESSION) {
      arr.splice(0, arr.length - MAX_MESSAGES_PER_SESSION);
    }
  }
  function resolveSessionId(msg, getActiveSessionId2) {
    return msg && msg.sessionId || (getActiveSessionId2 ? getActiveSessionId2() : null);
  }
  function init(deps2) {
    _bus = deps2.bus;
    let _getActiveSessionId = null;
    function getActive() {
      if (!_getActiveSessionId) {
        try {
        } catch (_) {
        }
      }
      return _getActiveSessionId ? _getActiveSessionId() : null;
    }
    _bus.on("messageModel:registerActiveGetter", (fn) => {
      _getActiveSessionId = fn;
    });
    _bus.on("ui:userMessage", (data) => {
      const sid = resolveSessionId(data, getActive);
      if (!sid) return;
      push(sid, {
        id: nextId(),
        role: "user",
        type: "text",
        content: data.text || "",
        contextFiles: Array.isArray(data.contextFiles) ? data.contextFiles : [],
        timestamp: Date.now()
      });
    });
    let _pendingModelRaw = {};
    _bus.on("modelOutput", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      const mo = msg.data || msg;
      if (mo.content) {
        if (mo.is_delta) {
          _pendingModelRaw[sid] = (_pendingModelRaw[sid] || "") + mo.content;
        } else {
          _pendingModelRaw[sid] = mo.content;
        }
      }
    });
    _bus.on("chat", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      const content = (msg.data || msg).content || "";
      if (content) {
        _pendingModelRaw[sid] = content;
      }
      flushModel(sid);
    });
    _bus.on("modelTurnEnd", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      flushModel(sid);
    });
    _bus.on("taskComplete", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      flushModel(sid);
    });
    function flushModel(sid) {
      const raw = _pendingModelRaw[sid];
      if (raw && raw.trim()) {
        push(sid, {
          id: nextId(),
          role: "assistant",
          type: "text",
          content: raw,
          timestamp: Date.now()
        });
      }
      delete _pendingModelRaw[sid];
    }
    _bus.on("toolStart", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      const d = msg.data || msg;
      push(sid, {
        id: nextId(),
        role: "tool",
        type: "tool_start",
        content: d.summary || d.tool_name || "tool",
        timestamp: Date.now(),
        metadata: { tool_name: d.tool_name, tool_id: d.tool_id }
      });
    });
    _bus.on("toolResult", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      const d = msg.data || msg;
      const summary = d.summary || (typeof d.content === "string" ? d.content.slice(0, 120) : "");
      push(sid, {
        id: nextId(),
        role: "tool",
        type: "tool_result",
        content: summary,
        timestamp: Date.now(),
        metadata: {
          tool_name: d.tool_name,
          tool_id: d.tool_id,
          is_error: !!d.is_error
        }
      });
    });
    _bus.on("error", (msg) => {
      const sid = resolveSessionId(msg, getActive);
      if (!sid) return;
      const d = msg.data || msg;
      push(sid, {
        id: nextId(),
        role: "system",
        type: "error",
        content: (typeof d === "object" ? d.message : d) || "unknown error",
        timestamp: Date.now()
      });
    });
  }
  function getMessages(sessionId) {
    return _messages.get(sessionId) || [];
  }
  function getAllMessages() {
    const result = {};
    for (const [sid, msgs] of _messages) {
      result[sid] = msgs;
    }
    return result;
  }
  function restoreMessages(sessionMessages) {
    if (!sessionMessages || typeof sessionMessages !== "object") return;
    for (const [sid, msgs] of Object.entries(sessionMessages)) {
      if (Array.isArray(msgs)) {
        _messages.set(sid, msgs);
      }
    }
  }
  function removeSession(sessionId) {
    _messages.delete(sessionId);
  }
  function clearSession(sessionId) {
    _messages.set(sessionId, []);
  }

  // frontendview/shared/main_panel/core/store.js
  var SESSION_DEFAULTS = {
    messages: [],
    isRunning: false,
    showThinkingPref: false,
    autoApprovePref: "strict",
    modelRaw: "",
    thinkingRaw: "",
    todoData: [],
    fileChangesData: [],
    pendingConfirm: null,
    toolTraceCount: 0,
    taskStartedAt: 0,
    currentToolName: "",
    sessionTitle: "",
    filesExpanded: false
  };
  function createStore() {
    const _sessions = /* @__PURE__ */ new Map();
    const _listeners = /* @__PURE__ */ new Map();
    let _activeId = null;
    function createSession(id) {
      _sessions.set(id, { ...SESSION_DEFAULTS });
      if (!_activeId) _activeId = id;
      return id;
    }
    function removeSession2(id) {
      _sessions.delete(id);
      if (_activeId === id) {
        const ids = [..._sessions.keys()];
        _activeId = ids.length ? ids[ids.length - 1] : null;
      }
    }
    function switchSession(id) {
      if (!_sessions.has(id)) return;
      _activeId = id;
      _notify("*", _sessions.get(id));
    }
    function get(key) {
      const s = _sessions.get(_activeId);
      return s ? s[key] : void 0;
    }
    function set(key, value) {
      const s = _sessions.get(_activeId);
      if (!s) return;
      s[key] = value;
      _notify(key, value);
    }
    function getSession2(id) {
      return _sessions.get(id);
    }
    function getSessionOrder() {
      return [..._sessions.keys()];
    }
    function getActiveSessionId2() {
      return _activeId;
    }
    function onChange(key, fn) {
      if (!_listeners.has(key)) _listeners.set(key, /* @__PURE__ */ new Set());
      _listeners.get(key).add(fn);
      return () => {
        const s = _listeners.get(key);
        if (s) s.delete(fn);
      };
    }
    function _notify(key, value) {
      const set2 = _listeners.get(key);
      if (set2) {
        for (const fn of set2) {
          try {
            fn(value);
          } catch (e) {
            console.error(`[Store] listener error on "${key}":`, e);
          }
        }
      }
    }
    return {
      createSession,
      removeSession: removeSession2,
      switchSession,
      get,
      set,
      getSession: getSession2,
      getSessionOrder,
      getActiveSessionId: getActiveSessionId2,
      get activeId() {
        return _activeId;
      },
      onChange
    };
  }

  // frontendview/shared/main_panel/core/utils.js
  function escHtml(s) {
    if (s == null) return "";
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function genId() {
    return "sess_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
  }
  function truncStr(s, max) {
    return !s ? "" : s.length <= max ? s : s.substring(0, max) + "\u2026";
  }
  function timeLabel() {
    var d = /* @__PURE__ */ new Date();
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2);
  }
  function fmtElapsed(ms) {
    var s = Math.floor(ms / 1e3);
    var m = Math.floor(s / 60);
    s = s % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }
  var CHEVRON_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg>';

  // frontendview/shared/main_panel/modules/dom.js
  var _msgArea = null;
  var _stickyUserInput = null;
  var _messagesHost = null;
  var _userScrolledUp = false;
  function init2(deps2) {
    _messagesHost = document.getElementById("messagesHost");
    _stickyUserInput = document.getElementById("stickyUserInput");
    deps2.bus.on("ui:sessionSwitched", (data) => {
      _msgArea = data.msgArea || null;
      _userScrolledUp = false;
    });
  }
  function getMsgArea() {
    return _msgArea;
  }
  function setMsgArea(el) {
    _msgArea = el;
  }
  function getMessagesHost() {
    return _messagesHost;
  }
  function setUserScrolledUp(v) {
    _userScrolledUp = v;
  }
  function scrollBottom() {
    if (!_userScrolledUp && _msgArea) {
      requestAnimationFrame(() => {
        if (_msgArea && _msgArea.parentNode) _msgArea.scrollTop = _msgArea.scrollHeight;
      });
    }
  }
  var _stickyRafPending = false;
  function updateStickyHeader() {
    if (_stickyRafPending) return;
    _stickyRafPending = true;
    const area = _msgArea;
    requestAnimationFrame(() => {
      _stickyRafPending = false;
      if (!area || area.style.display === "none") {
        _stickyUserInput.classList.add("hidden");
        return;
      }
      const cards = area.querySelectorAll(".user-message-card");
      if (!cards.length) {
        _stickyUserInput.classList.add("hidden");
        return;
      }
      const scrollTop = area.scrollTop;
      let found = null;
      for (let i = cards.length - 1; i >= 0; i--) {
        if (cards[i].offsetTop + cards[i].offsetHeight <= scrollTop) {
          found = cards[i];
          break;
        }
      }
      if (found) {
        let text = found.textContent || "";
        if (text.length > 80) text = text.substring(0, 80) + "\u2026";
        _stickyUserInput.textContent = text;
        _stickyUserInput.classList.add("visible");
        _stickyUserInput.classList.remove("hidden");
      } else {
        _stickyUserInput.classList.remove("visible");
        _stickyUserInput.classList.add("hidden");
      }
    });
  }
  function hideEmptyState() {
    if (!_msgArea) return;
    const es = _msgArea.querySelector(".empty-state");
    if (es) es.style.display = "none";
  }
  function showEmptyState() {
    if (!_msgArea) return;
    const es = _msgArea.querySelector(".empty-state");
    if (es) es.style.display = "";
  }
  function insertEl(el) {
    if (!_msgArea) return;
    hideEmptyState();
    const thinking = _msgArea.querySelector(".thinking-status-line");
    if (thinking) {
      _msgArea.insertBefore(el, thinking);
    } else {
      _msgArea.appendChild(el);
    }
    scrollBottom();
    updateStickyHeader();
  }

  // node_modules/marked/lib/marked.esm.js
  function _getDefaults() {
    return {
      async: false,
      breaks: false,
      extensions: null,
      gfm: true,
      hooks: null,
      pedantic: false,
      renderer: null,
      silent: false,
      tokenizer: null,
      walkTokens: null
    };
  }
  var _defaults = _getDefaults();
  function changeDefaults(newDefaults) {
    _defaults = newDefaults;
  }
  var escapeTest = /[&<>"']/;
  var escapeReplace = new RegExp(escapeTest.source, "g");
  var escapeTestNoEncode = /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/;
  var escapeReplaceNoEncode = new RegExp(escapeTestNoEncode.source, "g");
  var escapeReplacements = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  var getEscapeReplacement = (ch) => escapeReplacements[ch];
  function escape$1(html2, encode) {
    if (encode) {
      if (escapeTest.test(html2)) {
        return html2.replace(escapeReplace, getEscapeReplacement);
      }
    } else {
      if (escapeTestNoEncode.test(html2)) {
        return html2.replace(escapeReplaceNoEncode, getEscapeReplacement);
      }
    }
    return html2;
  }
  var unescapeTest = /&(#(?:\d+)|(?:#x[0-9A-Fa-f]+)|(?:\w+));?/ig;
  function unescape(html2) {
    return html2.replace(unescapeTest, (_, n) => {
      n = n.toLowerCase();
      if (n === "colon")
        return ":";
      if (n.charAt(0) === "#") {
        return n.charAt(1) === "x" ? String.fromCharCode(parseInt(n.substring(2), 16)) : String.fromCharCode(+n.substring(1));
      }
      return "";
    });
  }
  var caret = /(^|[^\[])\^/g;
  function edit(regex, opt) {
    let source = typeof regex === "string" ? regex : regex.source;
    opt = opt || "";
    const obj = {
      replace: (name, val) => {
        let valSource = typeof val === "string" ? val : val.source;
        valSource = valSource.replace(caret, "$1");
        source = source.replace(name, valSource);
        return obj;
      },
      getRegex: () => {
        return new RegExp(source, opt);
      }
    };
    return obj;
  }
  function cleanUrl(href) {
    try {
      href = encodeURI(href).replace(/%25/g, "%");
    } catch (e) {
      return null;
    }
    return href;
  }
  var noopTest = { exec: () => null };
  function splitCells(tableRow, count) {
    const row = tableRow.replace(/\|/g, (match, offset, str) => {
      let escaped = false;
      let curr = offset;
      while (--curr >= 0 && str[curr] === "\\")
        escaped = !escaped;
      if (escaped) {
        return "|";
      } else {
        return " |";
      }
    }), cells = row.split(/ \|/);
    let i = 0;
    if (!cells[0].trim()) {
      cells.shift();
    }
    if (cells.length > 0 && !cells[cells.length - 1].trim()) {
      cells.pop();
    }
    if (count) {
      if (cells.length > count) {
        cells.splice(count);
      } else {
        while (cells.length < count)
          cells.push("");
      }
    }
    for (; i < cells.length; i++) {
      cells[i] = cells[i].trim().replace(/\\\|/g, "|");
    }
    return cells;
  }
  function rtrim(str, c, invert) {
    const l = str.length;
    if (l === 0) {
      return "";
    }
    let suffLen = 0;
    while (suffLen < l) {
      const currChar = str.charAt(l - suffLen - 1);
      if (currChar === c && !invert) {
        suffLen++;
      } else if (currChar !== c && invert) {
        suffLen++;
      } else {
        break;
      }
    }
    return str.slice(0, l - suffLen);
  }
  function findClosingBracket(str, b) {
    if (str.indexOf(b[1]) === -1) {
      return -1;
    }
    let level = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "\\") {
        i++;
      } else if (str[i] === b[0]) {
        level++;
      } else if (str[i] === b[1]) {
        level--;
        if (level < 0) {
          return i;
        }
      }
    }
    return -1;
  }
  function outputLink(cap, link2, raw, lexer2) {
    const href = link2.href;
    const title = link2.title ? escape$1(link2.title) : null;
    const text = cap[1].replace(/\\([\[\]])/g, "$1");
    if (cap[0].charAt(0) !== "!") {
      lexer2.state.inLink = true;
      const token = {
        type: "link",
        raw,
        href,
        title,
        text,
        tokens: lexer2.inlineTokens(text)
      };
      lexer2.state.inLink = false;
      return token;
    }
    return {
      type: "image",
      raw,
      href,
      title,
      text: escape$1(text)
    };
  }
  function indentCodeCompensation(raw, text) {
    const matchIndentToCode = raw.match(/^(\s+)(?:```)/);
    if (matchIndentToCode === null) {
      return text;
    }
    const indentToCode = matchIndentToCode[1];
    return text.split("\n").map((node) => {
      const matchIndentInNode = node.match(/^\s+/);
      if (matchIndentInNode === null) {
        return node;
      }
      const [indentInNode] = matchIndentInNode;
      if (indentInNode.length >= indentToCode.length) {
        return node.slice(indentToCode.length);
      }
      return node;
    }).join("\n");
  }
  var _Tokenizer = class {
    // set by the lexer
    constructor(options2) {
      __publicField(this, "options");
      __publicField(this, "rules");
      // set by the lexer
      __publicField(this, "lexer");
      this.options = options2 || _defaults;
    }
    space(src) {
      const cap = this.rules.block.newline.exec(src);
      if (cap && cap[0].length > 0) {
        return {
          type: "space",
          raw: cap[0]
        };
      }
    }
    code(src) {
      const cap = this.rules.block.code.exec(src);
      if (cap) {
        const text = cap[0].replace(/^ {1,4}/gm, "");
        return {
          type: "code",
          raw: cap[0],
          codeBlockStyle: "indented",
          text: !this.options.pedantic ? rtrim(text, "\n") : text
        };
      }
    }
    fences(src) {
      const cap = this.rules.block.fences.exec(src);
      if (cap) {
        const raw = cap[0];
        const text = indentCodeCompensation(raw, cap[3] || "");
        return {
          type: "code",
          raw,
          lang: cap[2] ? cap[2].trim().replace(this.rules.inline.anyPunctuation, "$1") : cap[2],
          text
        };
      }
    }
    heading(src) {
      const cap = this.rules.block.heading.exec(src);
      if (cap) {
        let text = cap[2].trim();
        if (/#$/.test(text)) {
          const trimmed = rtrim(text, "#");
          if (this.options.pedantic) {
            text = trimmed.trim();
          } else if (!trimmed || / $/.test(trimmed)) {
            text = trimmed.trim();
          }
        }
        return {
          type: "heading",
          raw: cap[0],
          depth: cap[1].length,
          text,
          tokens: this.lexer.inline(text)
        };
      }
    }
    hr(src) {
      const cap = this.rules.block.hr.exec(src);
      if (cap) {
        return {
          type: "hr",
          raw: cap[0]
        };
      }
    }
    blockquote(src) {
      const cap = this.rules.block.blockquote.exec(src);
      if (cap) {
        let text = cap[0].replace(/\n {0,3}((?:=+|-+) *)(?=\n|$)/g, "\n    $1");
        text = rtrim(text.replace(/^ *>[ \t]?/gm, ""), "\n");
        const top = this.lexer.state.top;
        this.lexer.state.top = true;
        const tokens = this.lexer.blockTokens(text);
        this.lexer.state.top = top;
        return {
          type: "blockquote",
          raw: cap[0],
          tokens,
          text
        };
      }
    }
    list(src) {
      let cap = this.rules.block.list.exec(src);
      if (cap) {
        let bull = cap[1].trim();
        const isordered = bull.length > 1;
        const list2 = {
          type: "list",
          raw: "",
          ordered: isordered,
          start: isordered ? +bull.slice(0, -1) : "",
          loose: false,
          items: []
        };
        bull = isordered ? `\\d{1,9}\\${bull.slice(-1)}` : `\\${bull}`;
        if (this.options.pedantic) {
          bull = isordered ? bull : "[*+-]";
        }
        const itemRegex = new RegExp(`^( {0,3}${bull})((?:[	 ][^\\n]*)?(?:\\n|$))`);
        let raw = "";
        let itemContents = "";
        let endsWithBlankLine = false;
        while (src) {
          let endEarly = false;
          if (!(cap = itemRegex.exec(src))) {
            break;
          }
          if (this.rules.block.hr.test(src)) {
            break;
          }
          raw = cap[0];
          src = src.substring(raw.length);
          let line = cap[2].split("\n", 1)[0].replace(/^\t+/, (t) => " ".repeat(3 * t.length));
          let nextLine = src.split("\n", 1)[0];
          let indent = 0;
          if (this.options.pedantic) {
            indent = 2;
            itemContents = line.trimStart();
          } else {
            indent = cap[2].search(/[^ ]/);
            indent = indent > 4 ? 1 : indent;
            itemContents = line.slice(indent);
            indent += cap[1].length;
          }
          let blankLine = false;
          if (!line && /^ *$/.test(nextLine)) {
            raw += nextLine + "\n";
            src = src.substring(nextLine.length + 1);
            endEarly = true;
          }
          if (!endEarly) {
            const nextBulletRegex = new RegExp(`^ {0,${Math.min(3, indent - 1)}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`);
            const hrRegex = new RegExp(`^ {0,${Math.min(3, indent - 1)}}((?:- *){3,}|(?:_ *){3,}|(?:\\* *){3,})(?:\\n+|$)`);
            const fencesBeginRegex = new RegExp(`^ {0,${Math.min(3, indent - 1)}}(?:\`\`\`|~~~)`);
            const headingBeginRegex = new RegExp(`^ {0,${Math.min(3, indent - 1)}}#`);
            while (src) {
              const rawLine = src.split("\n", 1)[0];
              nextLine = rawLine;
              if (this.options.pedantic) {
                nextLine = nextLine.replace(/^ {1,4}(?=( {4})*[^ ])/g, "  ");
              }
              if (fencesBeginRegex.test(nextLine)) {
                break;
              }
              if (headingBeginRegex.test(nextLine)) {
                break;
              }
              if (nextBulletRegex.test(nextLine)) {
                break;
              }
              if (hrRegex.test(src)) {
                break;
              }
              if (nextLine.search(/[^ ]/) >= indent || !nextLine.trim()) {
                itemContents += "\n" + nextLine.slice(indent);
              } else {
                if (blankLine) {
                  break;
                }
                if (line.search(/[^ ]/) >= 4) {
                  break;
                }
                if (fencesBeginRegex.test(line)) {
                  break;
                }
                if (headingBeginRegex.test(line)) {
                  break;
                }
                if (hrRegex.test(line)) {
                  break;
                }
                itemContents += "\n" + nextLine;
              }
              if (!blankLine && !nextLine.trim()) {
                blankLine = true;
              }
              raw += rawLine + "\n";
              src = src.substring(rawLine.length + 1);
              line = nextLine.slice(indent);
            }
          }
          if (!list2.loose) {
            if (endsWithBlankLine) {
              list2.loose = true;
            } else if (/\n *\n *$/.test(raw)) {
              endsWithBlankLine = true;
            }
          }
          let istask = null;
          let ischecked;
          if (this.options.gfm) {
            istask = /^\[[ xX]\] /.exec(itemContents);
            if (istask) {
              ischecked = istask[0] !== "[ ] ";
              itemContents = itemContents.replace(/^\[[ xX]\] +/, "");
            }
          }
          list2.items.push({
            type: "list_item",
            raw,
            task: !!istask,
            checked: ischecked,
            loose: false,
            text: itemContents,
            tokens: []
          });
          list2.raw += raw;
        }
        list2.items[list2.items.length - 1].raw = raw.trimEnd();
        list2.items[list2.items.length - 1].text = itemContents.trimEnd();
        list2.raw = list2.raw.trimEnd();
        for (let i = 0; i < list2.items.length; i++) {
          this.lexer.state.top = false;
          list2.items[i].tokens = this.lexer.blockTokens(list2.items[i].text, []);
          if (!list2.loose) {
            const spacers = list2.items[i].tokens.filter((t) => t.type === "space");
            const hasMultipleLineBreaks = spacers.length > 0 && spacers.some((t) => /\n.*\n/.test(t.raw));
            list2.loose = hasMultipleLineBreaks;
          }
        }
        if (list2.loose) {
          for (let i = 0; i < list2.items.length; i++) {
            list2.items[i].loose = true;
          }
        }
        return list2;
      }
    }
    html(src) {
      const cap = this.rules.block.html.exec(src);
      if (cap) {
        const token = {
          type: "html",
          block: true,
          raw: cap[0],
          pre: cap[1] === "pre" || cap[1] === "script" || cap[1] === "style",
          text: cap[0]
        };
        return token;
      }
    }
    def(src) {
      const cap = this.rules.block.def.exec(src);
      if (cap) {
        const tag2 = cap[1].toLowerCase().replace(/\s+/g, " ");
        const href = cap[2] ? cap[2].replace(/^<(.*)>$/, "$1").replace(this.rules.inline.anyPunctuation, "$1") : "";
        const title = cap[3] ? cap[3].substring(1, cap[3].length - 1).replace(this.rules.inline.anyPunctuation, "$1") : cap[3];
        return {
          type: "def",
          tag: tag2,
          raw: cap[0],
          href,
          title
        };
      }
    }
    table(src) {
      const cap = this.rules.block.table.exec(src);
      if (!cap) {
        return;
      }
      if (!/[:|]/.test(cap[2])) {
        return;
      }
      const headers = splitCells(cap[1]);
      const aligns = cap[2].replace(/^\||\| *$/g, "").split("|");
      const rows = cap[3] && cap[3].trim() ? cap[3].replace(/\n[ \t]*$/, "").split("\n") : [];
      const item = {
        type: "table",
        raw: cap[0],
        header: [],
        align: [],
        rows: []
      };
      if (headers.length !== aligns.length) {
        return;
      }
      for (const align of aligns) {
        if (/^ *-+: *$/.test(align)) {
          item.align.push("right");
        } else if (/^ *:-+: *$/.test(align)) {
          item.align.push("center");
        } else if (/^ *:-+ *$/.test(align)) {
          item.align.push("left");
        } else {
          item.align.push(null);
        }
      }
      for (const header of headers) {
        item.header.push({
          text: header,
          tokens: this.lexer.inline(header)
        });
      }
      for (const row of rows) {
        item.rows.push(splitCells(row, item.header.length).map((cell) => {
          return {
            text: cell,
            tokens: this.lexer.inline(cell)
          };
        }));
      }
      return item;
    }
    lheading(src) {
      const cap = this.rules.block.lheading.exec(src);
      if (cap) {
        return {
          type: "heading",
          raw: cap[0],
          depth: cap[2].charAt(0) === "=" ? 1 : 2,
          text: cap[1],
          tokens: this.lexer.inline(cap[1])
        };
      }
    }
    paragraph(src) {
      const cap = this.rules.block.paragraph.exec(src);
      if (cap) {
        const text = cap[1].charAt(cap[1].length - 1) === "\n" ? cap[1].slice(0, -1) : cap[1];
        return {
          type: "paragraph",
          raw: cap[0],
          text,
          tokens: this.lexer.inline(text)
        };
      }
    }
    text(src) {
      const cap = this.rules.block.text.exec(src);
      if (cap) {
        return {
          type: "text",
          raw: cap[0],
          text: cap[0],
          tokens: this.lexer.inline(cap[0])
        };
      }
    }
    escape(src) {
      const cap = this.rules.inline.escape.exec(src);
      if (cap) {
        return {
          type: "escape",
          raw: cap[0],
          text: escape$1(cap[1])
        };
      }
    }
    tag(src) {
      const cap = this.rules.inline.tag.exec(src);
      if (cap) {
        if (!this.lexer.state.inLink && /^<a /i.test(cap[0])) {
          this.lexer.state.inLink = true;
        } else if (this.lexer.state.inLink && /^<\/a>/i.test(cap[0])) {
          this.lexer.state.inLink = false;
        }
        if (!this.lexer.state.inRawBlock && /^<(pre|code|kbd|script)(\s|>)/i.test(cap[0])) {
          this.lexer.state.inRawBlock = true;
        } else if (this.lexer.state.inRawBlock && /^<\/(pre|code|kbd|script)(\s|>)/i.test(cap[0])) {
          this.lexer.state.inRawBlock = false;
        }
        return {
          type: "html",
          raw: cap[0],
          inLink: this.lexer.state.inLink,
          inRawBlock: this.lexer.state.inRawBlock,
          block: false,
          text: cap[0]
        };
      }
    }
    link(src) {
      const cap = this.rules.inline.link.exec(src);
      if (cap) {
        const trimmedUrl = cap[2].trim();
        if (!this.options.pedantic && /^</.test(trimmedUrl)) {
          if (!/>$/.test(trimmedUrl)) {
            return;
          }
          const rtrimSlash = rtrim(trimmedUrl.slice(0, -1), "\\");
          if ((trimmedUrl.length - rtrimSlash.length) % 2 === 0) {
            return;
          }
        } else {
          const lastParenIndex = findClosingBracket(cap[2], "()");
          if (lastParenIndex > -1) {
            const start = cap[0].indexOf("!") === 0 ? 5 : 4;
            const linkLen = start + cap[1].length + lastParenIndex;
            cap[2] = cap[2].substring(0, lastParenIndex);
            cap[0] = cap[0].substring(0, linkLen).trim();
            cap[3] = "";
          }
        }
        let href = cap[2];
        let title = "";
        if (this.options.pedantic) {
          const link2 = /^([^'"]*[^\s])\s+(['"])(.*)\2/.exec(href);
          if (link2) {
            href = link2[1];
            title = link2[3];
          }
        } else {
          title = cap[3] ? cap[3].slice(1, -1) : "";
        }
        href = href.trim();
        if (/^</.test(href)) {
          if (this.options.pedantic && !/>$/.test(trimmedUrl)) {
            href = href.slice(1);
          } else {
            href = href.slice(1, -1);
          }
        }
        return outputLink(cap, {
          href: href ? href.replace(this.rules.inline.anyPunctuation, "$1") : href,
          title: title ? title.replace(this.rules.inline.anyPunctuation, "$1") : title
        }, cap[0], this.lexer);
      }
    }
    reflink(src, links) {
      let cap;
      if ((cap = this.rules.inline.reflink.exec(src)) || (cap = this.rules.inline.nolink.exec(src))) {
        const linkString = (cap[2] || cap[1]).replace(/\s+/g, " ");
        const link2 = links[linkString.toLowerCase()];
        if (!link2) {
          const text = cap[0].charAt(0);
          return {
            type: "text",
            raw: text,
            text
          };
        }
        return outputLink(cap, link2, cap[0], this.lexer);
      }
    }
    emStrong(src, maskedSrc, prevChar = "") {
      let match = this.rules.inline.emStrongLDelim.exec(src);
      if (!match)
        return;
      if (match[3] && prevChar.match(/[\p{L}\p{N}]/u))
        return;
      const nextChar = match[1] || match[2] || "";
      if (!nextChar || !prevChar || this.rules.inline.punctuation.exec(prevChar)) {
        const lLength = [...match[0]].length - 1;
        let rDelim, rLength, delimTotal = lLength, midDelimTotal = 0;
        const endReg = match[0][0] === "*" ? this.rules.inline.emStrongRDelimAst : this.rules.inline.emStrongRDelimUnd;
        endReg.lastIndex = 0;
        maskedSrc = maskedSrc.slice(-1 * src.length + lLength);
        while ((match = endReg.exec(maskedSrc)) != null) {
          rDelim = match[1] || match[2] || match[3] || match[4] || match[5] || match[6];
          if (!rDelim)
            continue;
          rLength = [...rDelim].length;
          if (match[3] || match[4]) {
            delimTotal += rLength;
            continue;
          } else if (match[5] || match[6]) {
            if (lLength % 3 && !((lLength + rLength) % 3)) {
              midDelimTotal += rLength;
              continue;
            }
          }
          delimTotal -= rLength;
          if (delimTotal > 0)
            continue;
          rLength = Math.min(rLength, rLength + delimTotal + midDelimTotal);
          const lastCharLength = [...match[0]][0].length;
          const raw = src.slice(0, lLength + match.index + lastCharLength + rLength);
          if (Math.min(lLength, rLength) % 2) {
            const text2 = raw.slice(1, -1);
            return {
              type: "em",
              raw,
              text: text2,
              tokens: this.lexer.inlineTokens(text2)
            };
          }
          const text = raw.slice(2, -2);
          return {
            type: "strong",
            raw,
            text,
            tokens: this.lexer.inlineTokens(text)
          };
        }
      }
    }
    codespan(src) {
      const cap = this.rules.inline.code.exec(src);
      if (cap) {
        let text = cap[2].replace(/\n/g, " ");
        const hasNonSpaceChars = /[^ ]/.test(text);
        const hasSpaceCharsOnBothEnds = /^ /.test(text) && / $/.test(text);
        if (hasNonSpaceChars && hasSpaceCharsOnBothEnds) {
          text = text.substring(1, text.length - 1);
        }
        text = escape$1(text, true);
        return {
          type: "codespan",
          raw: cap[0],
          text
        };
      }
    }
    br(src) {
      const cap = this.rules.inline.br.exec(src);
      if (cap) {
        return {
          type: "br",
          raw: cap[0]
        };
      }
    }
    del(src) {
      const cap = this.rules.inline.del.exec(src);
      if (cap) {
        return {
          type: "del",
          raw: cap[0],
          text: cap[2],
          tokens: this.lexer.inlineTokens(cap[2])
        };
      }
    }
    autolink(src) {
      const cap = this.rules.inline.autolink.exec(src);
      if (cap) {
        let text, href;
        if (cap[2] === "@") {
          text = escape$1(cap[1]);
          href = "mailto:" + text;
        } else {
          text = escape$1(cap[1]);
          href = text;
        }
        return {
          type: "link",
          raw: cap[0],
          text,
          href,
          tokens: [
            {
              type: "text",
              raw: text,
              text
            }
          ]
        };
      }
    }
    url(src) {
      let cap;
      if (cap = this.rules.inline.url.exec(src)) {
        let text, href;
        if (cap[2] === "@") {
          text = escape$1(cap[0]);
          href = "mailto:" + text;
        } else {
          let prevCapZero;
          do {
            prevCapZero = cap[0];
            cap[0] = this.rules.inline._backpedal.exec(cap[0])?.[0] ?? "";
          } while (prevCapZero !== cap[0]);
          text = escape$1(cap[0]);
          if (cap[1] === "www.") {
            href = "http://" + cap[0];
          } else {
            href = cap[0];
          }
        }
        return {
          type: "link",
          raw: cap[0],
          text,
          href,
          tokens: [
            {
              type: "text",
              raw: text,
              text
            }
          ]
        };
      }
    }
    inlineText(src) {
      const cap = this.rules.inline.text.exec(src);
      if (cap) {
        let text;
        if (this.lexer.state.inRawBlock) {
          text = cap[0];
        } else {
          text = escape$1(cap[0]);
        }
        return {
          type: "text",
          raw: cap[0],
          text
        };
      }
    }
  };
  var newline = /^(?: *(?:\n|$))+/;
  var blockCode = /^( {4}[^\n]+(?:\n(?: *(?:\n|$))*)?)+/;
  var fences = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}\1[~`]* *(?=\n|$)|$)/;
  var hr = /^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/;
  var heading = /^ {0,3}(#{1,6})(?=\s|$)(.*)(?:\n+|$)/;
  var bullet = /(?:[*+-]|\d{1,9}[.)])/;
  var lheading = edit(/^(?!bull |blockCode|fences|blockquote|heading|html)((?:.|\n(?!\s*?\n|bull |blockCode|fences|blockquote|heading|html))+?)\n {0,3}(=+|-+) *(?:\n+|$)/).replace(/bull/g, bullet).replace(/blockCode/g, / {4}/).replace(/fences/g, / {0,3}(?:`{3,}|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, / {0,3}#{1,6}/).replace(/html/g, / {0,3}<[^\n>]+>\n/).getRegex();
  var _paragraph = /^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table| +\n)[^\n]+)*)/;
  var blockText = /^[^\n]+/;
  var _blockLabel = /(?!\s*\])(?:\\.|[^\[\]\\])+/;
  var def = edit(/^ {0,3}\[(label)\]: *(?:\n *)?([^<\s][^\s]*|<.*?>)(?:(?: +(?:\n *)?| *\n *)(title))? *(?:\n+|$)/).replace("label", _blockLabel).replace("title", /(?:"(?:\\"?|[^"\\])*"|'[^'\n]*(?:\n[^'\n]+)*\n?'|\([^()]*\))/).getRegex();
  var list = edit(/^( {0,3}bull)([ \t][^\n]+?)?(?:\n|$)/).replace(/bull/g, bullet).getRegex();
  var _tag = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
  var _comment = /<!--(?:-?>|[\s\S]*?(?:-->|$))/;
  var html = edit("^ {0,3}(?:<(script|pre|style|textarea)[\\s>][\\s\\S]*?(?:</\\1>[^\\n]*\\n+|$)|comment[^\\n]*(\\n+|$)|<\\?[\\s\\S]*?(?:\\?>\\n*|$)|<![A-Z][\\s\\S]*?(?:>\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>\\n*|$)|</?(tag)(?: +|\\n|/?>)[\\s\\S]*?(?:(?:\\n *)+\\n|$)|<(?!script|pre|style|textarea)([a-z][\\w-]*)(?:attribute)*? */?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n *)+\\n|$)|</(?!script|pre|style|textarea)[a-z][\\w-]*\\s*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n *)+\\n|$))", "i").replace("comment", _comment).replace("tag", _tag).replace("attribute", / +[a-zA-Z:_][\w.:-]*(?: *= *"[^"\n]*"| *= *'[^'\n]*'| *= *[^\s"'=<>`]+)?/).getRegex();
  var paragraph = edit(_paragraph).replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("|lheading", "").replace("|table", "").replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex();
  var blockquote = edit(/^( {0,3}> ?(paragraph|[^\n]*)(?:\n|$))+/).replace("paragraph", paragraph).getRegex();
  var blockNormal = {
    blockquote,
    code: blockCode,
    def,
    fences,
    heading,
    hr,
    html,
    lheading,
    list,
    newline,
    paragraph,
    table: noopTest,
    text: blockText
  };
  var gfmTable = edit("^ *([^\\n ].*)\\n {0,3}((?:\\| *)?:?-+:? *(?:\\| *:?-+:? *)*(?:\\| *)?)(?:\\n((?:(?! *\\n|hr|heading|blockquote|code|fences|list|html).*(?:\\n|$))*)\\n*|$)").replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("blockquote", " {0,3}>").replace("code", " {4}[^\\n]").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex();
  var blockGfm = {
    ...blockNormal,
    table: gfmTable,
    paragraph: edit(_paragraph).replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("|lheading", "").replace("table", gfmTable).replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex()
  };
  var blockPedantic = {
    ...blockNormal,
    html: edit(`^ *(?:comment *(?:\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1> *(?:\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?> *(?:\\n{2,}|\\s*$))`).replace("comment", _comment).replace(/tag/g, "(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b").getRegex(),
    def: /^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/,
    heading: /^(#{1,6})(.*)(?:\n+|$)/,
    fences: noopTest,
    // fences not supported
    lheading: /^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/,
    paragraph: edit(_paragraph).replace("hr", hr).replace("heading", " *#{1,6} *[^\n]").replace("lheading", lheading).replace("|table", "").replace("blockquote", " {0,3}>").replace("|fences", "").replace("|list", "").replace("|html", "").replace("|tag", "").getRegex()
  };
  var escape = /^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/;
  var inlineCode = /^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/;
  var br = /^( {2,}|\\)\n(?!\s*$)/;
  var inlineText = /^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/;
  var _punctuation = "\\p{P}\\p{S}";
  var punctuation = edit(/^((?![*_])[\spunctuation])/, "u").replace(/punctuation/g, _punctuation).getRegex();
  var blockSkip = /\[[^[\]]*?\]\([^\(\)]*?\)|`[^`]*?`|<[^<>]*?>/g;
  var emStrongLDelim = edit(/^(?:\*+(?:((?!\*)[punct])|[^\s*]))|^_+(?:((?!_)[punct])|([^\s_]))/, "u").replace(/punct/g, _punctuation).getRegex();
  var emStrongRDelimAst = edit("^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)[punct](\\*+)(?=[\\s]|$)|[^punct\\s](\\*+)(?!\\*)(?=[punct\\s]|$)|(?!\\*)[punct\\s](\\*+)(?=[^punct\\s])|[\\s](\\*+)(?!\\*)(?=[punct])|(?!\\*)[punct](\\*+)(?!\\*)(?=[punct])|[^punct\\s](\\*+)(?=[^punct\\s])", "gu").replace(/punct/g, _punctuation).getRegex();
  var emStrongRDelimUnd = edit("^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)[punct](_+)(?=[\\s]|$)|[^punct\\s](_+)(?!_)(?=[punct\\s]|$)|(?!_)[punct\\s](_+)(?=[^punct\\s])|[\\s](_+)(?!_)(?=[punct])|(?!_)[punct](_+)(?!_)(?=[punct])", "gu").replace(/punct/g, _punctuation).getRegex();
  var anyPunctuation = edit(/\\([punct])/, "gu").replace(/punct/g, _punctuation).getRegex();
  var autolink = edit(/^<(scheme:[^\s\x00-\x1f<>]*|email)>/).replace("scheme", /[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace("email", /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex();
  var _inlineComment = edit(_comment).replace("(?:-->|$)", "-->").getRegex();
  var tag = edit("^comment|^</[a-zA-Z][\\w:-]*\\s*>|^<[a-zA-Z][\\w-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>").replace("comment", _inlineComment).replace("attribute", /\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex();
  var _inlineLabel = /(?:\[(?:\\.|[^\[\]\\])*\]|\\.|`[^`]*`|[^\[\]\\`])*?/;
  var link = edit(/^!?\[(label)\]\(\s*(href)(?:\s+(title))?\s*\)/).replace("label", _inlineLabel).replace("href", /<(?:\\.|[^\n<>\\])+>|[^\s\x00-\x1f]*/).replace("title", /"(?:\\"?|[^"\\])*"|'(?:\\'?|[^'\\])*'|\((?:\\\)?|[^)\\])*\)/).getRegex();
  var reflink = edit(/^!?\[(label)\]\[(ref)\]/).replace("label", _inlineLabel).replace("ref", _blockLabel).getRegex();
  var nolink = edit(/^!?\[(ref)\](?:\[\])?/).replace("ref", _blockLabel).getRegex();
  var reflinkSearch = edit("reflink|nolink(?!\\()", "g").replace("reflink", reflink).replace("nolink", nolink).getRegex();
  var inlineNormal = {
    _backpedal: noopTest,
    // only used for GFM url
    anyPunctuation,
    autolink,
    blockSkip,
    br,
    code: inlineCode,
    del: noopTest,
    emStrongLDelim,
    emStrongRDelimAst,
    emStrongRDelimUnd,
    escape,
    link,
    nolink,
    punctuation,
    reflink,
    reflinkSearch,
    tag,
    text: inlineText,
    url: noopTest
  };
  var inlinePedantic = {
    ...inlineNormal,
    link: edit(/^!?\[(label)\]\((.*?)\)/).replace("label", _inlineLabel).getRegex(),
    reflink: edit(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace("label", _inlineLabel).getRegex()
  };
  var inlineGfm = {
    ...inlineNormal,
    escape: edit(escape).replace("])", "~|])").getRegex(),
    url: edit(/^((?:ftp|https?):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/, "i").replace("email", /[A-Za-z0-9._+-]+(@)[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![-_])/).getRegex(),
    _backpedal: /(?:[^?!.,:;*_'"~()&]+|\([^)]*\)|&(?![a-zA-Z0-9]+;$)|[?!.,:;*_'"~)]+(?!$))+/,
    del: /^(~~?)(?=[^\s~])([\s\S]*?[^\s~])\1(?=[^~]|$)/,
    text: /^([`~]+|[^`~])(?:(?= {2,}\n)|(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|https?:\/\/|ftp:\/\/|www\.|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)))/
  };
  var inlineBreaks = {
    ...inlineGfm,
    br: edit(br).replace("{2,}", "*").getRegex(),
    text: edit(inlineGfm.text).replace("\\b_", "\\b_| {2,}\\n").replace(/\{2,\}/g, "*").getRegex()
  };
  var block = {
    normal: blockNormal,
    gfm: blockGfm,
    pedantic: blockPedantic
  };
  var inline = {
    normal: inlineNormal,
    gfm: inlineGfm,
    breaks: inlineBreaks,
    pedantic: inlinePedantic
  };
  var _Lexer = class __Lexer {
    constructor(options2) {
      __publicField(this, "tokens");
      __publicField(this, "options");
      __publicField(this, "state");
      __publicField(this, "tokenizer");
      __publicField(this, "inlineQueue");
      this.tokens = [];
      this.tokens.links = /* @__PURE__ */ Object.create(null);
      this.options = options2 || _defaults;
      this.options.tokenizer = this.options.tokenizer || new _Tokenizer();
      this.tokenizer = this.options.tokenizer;
      this.tokenizer.options = this.options;
      this.tokenizer.lexer = this;
      this.inlineQueue = [];
      this.state = {
        inLink: false,
        inRawBlock: false,
        top: true
      };
      const rules = {
        block: block.normal,
        inline: inline.normal
      };
      if (this.options.pedantic) {
        rules.block = block.pedantic;
        rules.inline = inline.pedantic;
      } else if (this.options.gfm) {
        rules.block = block.gfm;
        if (this.options.breaks) {
          rules.inline = inline.breaks;
        } else {
          rules.inline = inline.gfm;
        }
      }
      this.tokenizer.rules = rules;
    }
    /**
     * Expose Rules
     */
    static get rules() {
      return {
        block,
        inline
      };
    }
    /**
     * Static Lex Method
     */
    static lex(src, options2) {
      const lexer2 = new __Lexer(options2);
      return lexer2.lex(src);
    }
    /**
     * Static Lex Inline Method
     */
    static lexInline(src, options2) {
      const lexer2 = new __Lexer(options2);
      return lexer2.inlineTokens(src);
    }
    /**
     * Preprocessing
     */
    lex(src) {
      src = src.replace(/\r\n|\r/g, "\n");
      this.blockTokens(src, this.tokens);
      for (let i = 0; i < this.inlineQueue.length; i++) {
        const next = this.inlineQueue[i];
        this.inlineTokens(next.src, next.tokens);
      }
      this.inlineQueue = [];
      return this.tokens;
    }
    blockTokens(src, tokens = []) {
      if (this.options.pedantic) {
        src = src.replace(/\t/g, "    ").replace(/^ +$/gm, "");
      } else {
        src = src.replace(/^( *)(\t+)/gm, (_, leading, tabs) => {
          return leading + "    ".repeat(tabs.length);
        });
      }
      let token;
      let lastToken;
      let cutSrc;
      let lastParagraphClipped;
      while (src) {
        if (this.options.extensions && this.options.extensions.block && this.options.extensions.block.some((extTokenizer) => {
          if (token = extTokenizer.call({ lexer: this }, src, tokens)) {
            src = src.substring(token.raw.length);
            tokens.push(token);
            return true;
          }
          return false;
        })) {
          continue;
        }
        if (token = this.tokenizer.space(src)) {
          src = src.substring(token.raw.length);
          if (token.raw.length === 1 && tokens.length > 0) {
            tokens[tokens.length - 1].raw += "\n";
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.code(src)) {
          src = src.substring(token.raw.length);
          lastToken = tokens[tokens.length - 1];
          if (lastToken && (lastToken.type === "paragraph" || lastToken.type === "text")) {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue[this.inlineQueue.length - 1].src = lastToken.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.fences(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.heading(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.hr(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.blockquote(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.list(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.html(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.def(src)) {
          src = src.substring(token.raw.length);
          lastToken = tokens[tokens.length - 1];
          if (lastToken && (lastToken.type === "paragraph" || lastToken.type === "text")) {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.raw;
            this.inlineQueue[this.inlineQueue.length - 1].src = lastToken.text;
          } else if (!this.tokens.links[token.tag]) {
            this.tokens.links[token.tag] = {
              href: token.href,
              title: token.title
            };
          }
          continue;
        }
        if (token = this.tokenizer.table(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.lheading(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        cutSrc = src;
        if (this.options.extensions && this.options.extensions.startBlock) {
          let startIndex = Infinity;
          const tempSrc = src.slice(1);
          let tempStart;
          this.options.extensions.startBlock.forEach((getStartIndex) => {
            tempStart = getStartIndex.call({ lexer: this }, tempSrc);
            if (typeof tempStart === "number" && tempStart >= 0) {
              startIndex = Math.min(startIndex, tempStart);
            }
          });
          if (startIndex < Infinity && startIndex >= 0) {
            cutSrc = src.substring(0, startIndex + 1);
          }
        }
        if (this.state.top && (token = this.tokenizer.paragraph(cutSrc))) {
          lastToken = tokens[tokens.length - 1];
          if (lastParagraphClipped && lastToken.type === "paragraph") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue.pop();
            this.inlineQueue[this.inlineQueue.length - 1].src = lastToken.text;
          } else {
            tokens.push(token);
          }
          lastParagraphClipped = cutSrc.length !== src.length;
          src = src.substring(token.raw.length);
          continue;
        }
        if (token = this.tokenizer.text(src)) {
          src = src.substring(token.raw.length);
          lastToken = tokens[tokens.length - 1];
          if (lastToken && lastToken.type === "text") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue.pop();
            this.inlineQueue[this.inlineQueue.length - 1].src = lastToken.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (src) {
          const errMsg = "Infinite loop on byte: " + src.charCodeAt(0);
          if (this.options.silent) {
            console.error(errMsg);
            break;
          } else {
            throw new Error(errMsg);
          }
        }
      }
      this.state.top = true;
      return tokens;
    }
    inline(src, tokens = []) {
      this.inlineQueue.push({ src, tokens });
      return tokens;
    }
    /**
     * Lexing/Compiling
     */
    inlineTokens(src, tokens = []) {
      let token, lastToken, cutSrc;
      let maskedSrc = src;
      let match;
      let keepPrevChar, prevChar;
      if (this.tokens.links) {
        const links = Object.keys(this.tokens.links);
        if (links.length > 0) {
          while ((match = this.tokenizer.rules.inline.reflinkSearch.exec(maskedSrc)) != null) {
            if (links.includes(match[0].slice(match[0].lastIndexOf("[") + 1, -1))) {
              maskedSrc = maskedSrc.slice(0, match.index) + "[" + "a".repeat(match[0].length - 2) + "]" + maskedSrc.slice(this.tokenizer.rules.inline.reflinkSearch.lastIndex);
            }
          }
        }
      }
      while ((match = this.tokenizer.rules.inline.blockSkip.exec(maskedSrc)) != null) {
        maskedSrc = maskedSrc.slice(0, match.index) + "[" + "a".repeat(match[0].length - 2) + "]" + maskedSrc.slice(this.tokenizer.rules.inline.blockSkip.lastIndex);
      }
      while ((match = this.tokenizer.rules.inline.anyPunctuation.exec(maskedSrc)) != null) {
        maskedSrc = maskedSrc.slice(0, match.index) + "++" + maskedSrc.slice(this.tokenizer.rules.inline.anyPunctuation.lastIndex);
      }
      while (src) {
        if (!keepPrevChar) {
          prevChar = "";
        }
        keepPrevChar = false;
        if (this.options.extensions && this.options.extensions.inline && this.options.extensions.inline.some((extTokenizer) => {
          if (token = extTokenizer.call({ lexer: this }, src, tokens)) {
            src = src.substring(token.raw.length);
            tokens.push(token);
            return true;
          }
          return false;
        })) {
          continue;
        }
        if (token = this.tokenizer.escape(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.tag(src)) {
          src = src.substring(token.raw.length);
          lastToken = tokens[tokens.length - 1];
          if (lastToken && token.type === "text" && lastToken.type === "text") {
            lastToken.raw += token.raw;
            lastToken.text += token.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.link(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.reflink(src, this.tokens.links)) {
          src = src.substring(token.raw.length);
          lastToken = tokens[tokens.length - 1];
          if (lastToken && token.type === "text" && lastToken.type === "text") {
            lastToken.raw += token.raw;
            lastToken.text += token.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.emStrong(src, maskedSrc, prevChar)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.codespan(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.br(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.del(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.autolink(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (!this.state.inLink && (token = this.tokenizer.url(src))) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        cutSrc = src;
        if (this.options.extensions && this.options.extensions.startInline) {
          let startIndex = Infinity;
          const tempSrc = src.slice(1);
          let tempStart;
          this.options.extensions.startInline.forEach((getStartIndex) => {
            tempStart = getStartIndex.call({ lexer: this }, tempSrc);
            if (typeof tempStart === "number" && tempStart >= 0) {
              startIndex = Math.min(startIndex, tempStart);
            }
          });
          if (startIndex < Infinity && startIndex >= 0) {
            cutSrc = src.substring(0, startIndex + 1);
          }
        }
        if (token = this.tokenizer.inlineText(cutSrc)) {
          src = src.substring(token.raw.length);
          if (token.raw.slice(-1) !== "_") {
            prevChar = token.raw.slice(-1);
          }
          keepPrevChar = true;
          lastToken = tokens[tokens.length - 1];
          if (lastToken && lastToken.type === "text") {
            lastToken.raw += token.raw;
            lastToken.text += token.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (src) {
          const errMsg = "Infinite loop on byte: " + src.charCodeAt(0);
          if (this.options.silent) {
            console.error(errMsg);
            break;
          } else {
            throw new Error(errMsg);
          }
        }
      }
      return tokens;
    }
  };
  var _Renderer = class {
    constructor(options2) {
      __publicField(this, "options");
      this.options = options2 || _defaults;
    }
    code(code, infostring, escaped) {
      const lang = (infostring || "").match(/^\S*/)?.[0];
      code = code.replace(/\n$/, "") + "\n";
      if (!lang) {
        return "<pre><code>" + (escaped ? code : escape$1(code, true)) + "</code></pre>\n";
      }
      return '<pre><code class="language-' + escape$1(lang) + '">' + (escaped ? code : escape$1(code, true)) + "</code></pre>\n";
    }
    blockquote(quote) {
      return `<blockquote>
${quote}</blockquote>
`;
    }
    html(html2, block2) {
      return html2;
    }
    heading(text, level, raw) {
      return `<h${level}>${text}</h${level}>
`;
    }
    hr() {
      return "<hr>\n";
    }
    list(body, ordered, start) {
      const type = ordered ? "ol" : "ul";
      const startatt = ordered && start !== 1 ? ' start="' + start + '"' : "";
      return "<" + type + startatt + ">\n" + body + "</" + type + ">\n";
    }
    listitem(text, task, checked) {
      return `<li>${text}</li>
`;
    }
    checkbox(checked) {
      return "<input " + (checked ? 'checked="" ' : "") + 'disabled="" type="checkbox">';
    }
    paragraph(text) {
      return `<p>${text}</p>
`;
    }
    table(header, body) {
      if (body)
        body = `<tbody>${body}</tbody>`;
      return "<table>\n<thead>\n" + header + "</thead>\n" + body + "</table>\n";
    }
    tablerow(content) {
      return `<tr>
${content}</tr>
`;
    }
    tablecell(content, flags) {
      const type = flags.header ? "th" : "td";
      const tag2 = flags.align ? `<${type} align="${flags.align}">` : `<${type}>`;
      return tag2 + content + `</${type}>
`;
    }
    /**
     * span level renderer
     */
    strong(text) {
      return `<strong>${text}</strong>`;
    }
    em(text) {
      return `<em>${text}</em>`;
    }
    codespan(text) {
      return `<code>${text}</code>`;
    }
    br() {
      return "<br>";
    }
    del(text) {
      return `<del>${text}</del>`;
    }
    link(href, title, text) {
      const cleanHref = cleanUrl(href);
      if (cleanHref === null) {
        return text;
      }
      href = cleanHref;
      let out = '<a href="' + href + '"';
      if (title) {
        out += ' title="' + title + '"';
      }
      out += ">" + text + "</a>";
      return out;
    }
    image(href, title, text) {
      const cleanHref = cleanUrl(href);
      if (cleanHref === null) {
        return text;
      }
      href = cleanHref;
      let out = `<img src="${href}" alt="${text}"`;
      if (title) {
        out += ` title="${title}"`;
      }
      out += ">";
      return out;
    }
    text(text) {
      return text;
    }
  };
  var _TextRenderer = class {
    // no need for block level renderers
    strong(text) {
      return text;
    }
    em(text) {
      return text;
    }
    codespan(text) {
      return text;
    }
    del(text) {
      return text;
    }
    html(text) {
      return text;
    }
    text(text) {
      return text;
    }
    link(href, title, text) {
      return "" + text;
    }
    image(href, title, text) {
      return "" + text;
    }
    br() {
      return "";
    }
  };
  var _Parser = class __Parser {
    constructor(options2) {
      __publicField(this, "options");
      __publicField(this, "renderer");
      __publicField(this, "textRenderer");
      this.options = options2 || _defaults;
      this.options.renderer = this.options.renderer || new _Renderer();
      this.renderer = this.options.renderer;
      this.renderer.options = this.options;
      this.textRenderer = new _TextRenderer();
    }
    /**
     * Static Parse Method
     */
    static parse(tokens, options2) {
      const parser2 = new __Parser(options2);
      return parser2.parse(tokens);
    }
    /**
     * Static Parse Inline Method
     */
    static parseInline(tokens, options2) {
      const parser2 = new __Parser(options2);
      return parser2.parseInline(tokens);
    }
    /**
     * Parse Loop
     */
    parse(tokens, top = true) {
      let out = "";
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (this.options.extensions && this.options.extensions.renderers && this.options.extensions.renderers[token.type]) {
          const genericToken = token;
          const ret = this.options.extensions.renderers[genericToken.type].call({ parser: this }, genericToken);
          if (ret !== false || !["space", "hr", "heading", "code", "table", "blockquote", "list", "html", "paragraph", "text"].includes(genericToken.type)) {
            out += ret || "";
            continue;
          }
        }
        switch (token.type) {
          case "space": {
            continue;
          }
          case "hr": {
            out += this.renderer.hr();
            continue;
          }
          case "heading": {
            const headingToken = token;
            out += this.renderer.heading(this.parseInline(headingToken.tokens), headingToken.depth, unescape(this.parseInline(headingToken.tokens, this.textRenderer)));
            continue;
          }
          case "code": {
            const codeToken = token;
            out += this.renderer.code(codeToken.text, codeToken.lang, !!codeToken.escaped);
            continue;
          }
          case "table": {
            const tableToken = token;
            let header = "";
            let cell = "";
            for (let j = 0; j < tableToken.header.length; j++) {
              cell += this.renderer.tablecell(this.parseInline(tableToken.header[j].tokens), { header: true, align: tableToken.align[j] });
            }
            header += this.renderer.tablerow(cell);
            let body = "";
            for (let j = 0; j < tableToken.rows.length; j++) {
              const row = tableToken.rows[j];
              cell = "";
              for (let k = 0; k < row.length; k++) {
                cell += this.renderer.tablecell(this.parseInline(row[k].tokens), { header: false, align: tableToken.align[k] });
              }
              body += this.renderer.tablerow(cell);
            }
            out += this.renderer.table(header, body);
            continue;
          }
          case "blockquote": {
            const blockquoteToken = token;
            const body = this.parse(blockquoteToken.tokens);
            out += this.renderer.blockquote(body);
            continue;
          }
          case "list": {
            const listToken = token;
            const ordered = listToken.ordered;
            const start = listToken.start;
            const loose = listToken.loose;
            let body = "";
            for (let j = 0; j < listToken.items.length; j++) {
              const item = listToken.items[j];
              const checked = item.checked;
              const task = item.task;
              let itemBody = "";
              if (item.task) {
                const checkbox = this.renderer.checkbox(!!checked);
                if (loose) {
                  if (item.tokens.length > 0 && item.tokens[0].type === "paragraph") {
                    item.tokens[0].text = checkbox + " " + item.tokens[0].text;
                    if (item.tokens[0].tokens && item.tokens[0].tokens.length > 0 && item.tokens[0].tokens[0].type === "text") {
                      item.tokens[0].tokens[0].text = checkbox + " " + item.tokens[0].tokens[0].text;
                    }
                  } else {
                    item.tokens.unshift({
                      type: "text",
                      text: checkbox + " "
                    });
                  }
                } else {
                  itemBody += checkbox + " ";
                }
              }
              itemBody += this.parse(item.tokens, loose);
              body += this.renderer.listitem(itemBody, task, !!checked);
            }
            out += this.renderer.list(body, ordered, start);
            continue;
          }
          case "html": {
            const htmlToken = token;
            out += this.renderer.html(htmlToken.text, htmlToken.block);
            continue;
          }
          case "paragraph": {
            const paragraphToken = token;
            out += this.renderer.paragraph(this.parseInline(paragraphToken.tokens));
            continue;
          }
          case "text": {
            let textToken = token;
            let body = textToken.tokens ? this.parseInline(textToken.tokens) : textToken.text;
            while (i + 1 < tokens.length && tokens[i + 1].type === "text") {
              textToken = tokens[++i];
              body += "\n" + (textToken.tokens ? this.parseInline(textToken.tokens) : textToken.text);
            }
            out += top ? this.renderer.paragraph(body) : body;
            continue;
          }
          default: {
            const errMsg = 'Token with "' + token.type + '" type was not found.';
            if (this.options.silent) {
              console.error(errMsg);
              return "";
            } else {
              throw new Error(errMsg);
            }
          }
        }
      }
      return out;
    }
    /**
     * Parse Inline Tokens
     */
    parseInline(tokens, renderer) {
      renderer = renderer || this.renderer;
      let out = "";
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (this.options.extensions && this.options.extensions.renderers && this.options.extensions.renderers[token.type]) {
          const ret = this.options.extensions.renderers[token.type].call({ parser: this }, token);
          if (ret !== false || !["escape", "html", "link", "image", "strong", "em", "codespan", "br", "del", "text"].includes(token.type)) {
            out += ret || "";
            continue;
          }
        }
        switch (token.type) {
          case "escape": {
            const escapeToken = token;
            out += renderer.text(escapeToken.text);
            break;
          }
          case "html": {
            const tagToken = token;
            out += renderer.html(tagToken.text);
            break;
          }
          case "link": {
            const linkToken = token;
            out += renderer.link(linkToken.href, linkToken.title, this.parseInline(linkToken.tokens, renderer));
            break;
          }
          case "image": {
            const imageToken = token;
            out += renderer.image(imageToken.href, imageToken.title, imageToken.text);
            break;
          }
          case "strong": {
            const strongToken = token;
            out += renderer.strong(this.parseInline(strongToken.tokens, renderer));
            break;
          }
          case "em": {
            const emToken = token;
            out += renderer.em(this.parseInline(emToken.tokens, renderer));
            break;
          }
          case "codespan": {
            const codespanToken = token;
            out += renderer.codespan(codespanToken.text);
            break;
          }
          case "br": {
            out += renderer.br();
            break;
          }
          case "del": {
            const delToken = token;
            out += renderer.del(this.parseInline(delToken.tokens, renderer));
            break;
          }
          case "text": {
            const textToken = token;
            out += renderer.text(textToken.text);
            break;
          }
          default: {
            const errMsg = 'Token with "' + token.type + '" type was not found.';
            if (this.options.silent) {
              console.error(errMsg);
              return "";
            } else {
              throw new Error(errMsg);
            }
          }
        }
      }
      return out;
    }
  };
  var _Hooks = class {
    constructor(options2) {
      __publicField(this, "options");
      this.options = options2 || _defaults;
    }
    /**
     * Process markdown before marked
     */
    preprocess(markdown) {
      return markdown;
    }
    /**
     * Process HTML after marked is finished
     */
    postprocess(html2) {
      return html2;
    }
    /**
     * Process all tokens before walk tokens
     */
    processAllTokens(tokens) {
      return tokens;
    }
  };
  __publicField(_Hooks, "passThroughHooks", /* @__PURE__ */ new Set([
    "preprocess",
    "postprocess",
    "processAllTokens"
  ]));
  var _Marked_instances, parseMarkdown_fn, onError_fn;
  var Marked = class {
    constructor(...args) {
      __privateAdd(this, _Marked_instances);
      __publicField(this, "defaults", _getDefaults());
      __publicField(this, "options", this.setOptions);
      __publicField(this, "parse", __privateMethod(this, _Marked_instances, parseMarkdown_fn).call(this, _Lexer.lex, _Parser.parse));
      __publicField(this, "parseInline", __privateMethod(this, _Marked_instances, parseMarkdown_fn).call(this, _Lexer.lexInline, _Parser.parseInline));
      __publicField(this, "Parser", _Parser);
      __publicField(this, "Renderer", _Renderer);
      __publicField(this, "TextRenderer", _TextRenderer);
      __publicField(this, "Lexer", _Lexer);
      __publicField(this, "Tokenizer", _Tokenizer);
      __publicField(this, "Hooks", _Hooks);
      this.use(...args);
    }
    /**
     * Run callback for every token
     */
    walkTokens(tokens, callback) {
      let values = [];
      for (const token of tokens) {
        values = values.concat(callback.call(this, token));
        switch (token.type) {
          case "table": {
            const tableToken = token;
            for (const cell of tableToken.header) {
              values = values.concat(this.walkTokens(cell.tokens, callback));
            }
            for (const row of tableToken.rows) {
              for (const cell of row) {
                values = values.concat(this.walkTokens(cell.tokens, callback));
              }
            }
            break;
          }
          case "list": {
            const listToken = token;
            values = values.concat(this.walkTokens(listToken.items, callback));
            break;
          }
          default: {
            const genericToken = token;
            if (this.defaults.extensions?.childTokens?.[genericToken.type]) {
              this.defaults.extensions.childTokens[genericToken.type].forEach((childTokens) => {
                const tokens2 = genericToken[childTokens].flat(Infinity);
                values = values.concat(this.walkTokens(tokens2, callback));
              });
            } else if (genericToken.tokens) {
              values = values.concat(this.walkTokens(genericToken.tokens, callback));
            }
          }
        }
      }
      return values;
    }
    use(...args) {
      const extensions = this.defaults.extensions || { renderers: {}, childTokens: {} };
      args.forEach((pack) => {
        const opts = { ...pack };
        opts.async = this.defaults.async || opts.async || false;
        if (pack.extensions) {
          pack.extensions.forEach((ext) => {
            if (!ext.name) {
              throw new Error("extension name required");
            }
            if ("renderer" in ext) {
              const prevRenderer = extensions.renderers[ext.name];
              if (prevRenderer) {
                extensions.renderers[ext.name] = function(...args2) {
                  let ret = ext.renderer.apply(this, args2);
                  if (ret === false) {
                    ret = prevRenderer.apply(this, args2);
                  }
                  return ret;
                };
              } else {
                extensions.renderers[ext.name] = ext.renderer;
              }
            }
            if ("tokenizer" in ext) {
              if (!ext.level || ext.level !== "block" && ext.level !== "inline") {
                throw new Error("extension level must be 'block' or 'inline'");
              }
              const extLevel = extensions[ext.level];
              if (extLevel) {
                extLevel.unshift(ext.tokenizer);
              } else {
                extensions[ext.level] = [ext.tokenizer];
              }
              if (ext.start) {
                if (ext.level === "block") {
                  if (extensions.startBlock) {
                    extensions.startBlock.push(ext.start);
                  } else {
                    extensions.startBlock = [ext.start];
                  }
                } else if (ext.level === "inline") {
                  if (extensions.startInline) {
                    extensions.startInline.push(ext.start);
                  } else {
                    extensions.startInline = [ext.start];
                  }
                }
              }
            }
            if ("childTokens" in ext && ext.childTokens) {
              extensions.childTokens[ext.name] = ext.childTokens;
            }
          });
          opts.extensions = extensions;
        }
        if (pack.renderer) {
          const renderer = this.defaults.renderer || new _Renderer(this.defaults);
          for (const prop in pack.renderer) {
            if (!(prop in renderer)) {
              throw new Error(`renderer '${prop}' does not exist`);
            }
            if (prop === "options") {
              continue;
            }
            const rendererProp = prop;
            const rendererFunc = pack.renderer[rendererProp];
            const prevRenderer = renderer[rendererProp];
            renderer[rendererProp] = (...args2) => {
              let ret = rendererFunc.apply(renderer, args2);
              if (ret === false) {
                ret = prevRenderer.apply(renderer, args2);
              }
              return ret || "";
            };
          }
          opts.renderer = renderer;
        }
        if (pack.tokenizer) {
          const tokenizer = this.defaults.tokenizer || new _Tokenizer(this.defaults);
          for (const prop in pack.tokenizer) {
            if (!(prop in tokenizer)) {
              throw new Error(`tokenizer '${prop}' does not exist`);
            }
            if (["options", "rules", "lexer"].includes(prop)) {
              continue;
            }
            const tokenizerProp = prop;
            const tokenizerFunc = pack.tokenizer[tokenizerProp];
            const prevTokenizer = tokenizer[tokenizerProp];
            tokenizer[tokenizerProp] = (...args2) => {
              let ret = tokenizerFunc.apply(tokenizer, args2);
              if (ret === false) {
                ret = prevTokenizer.apply(tokenizer, args2);
              }
              return ret;
            };
          }
          opts.tokenizer = tokenizer;
        }
        if (pack.hooks) {
          const hooks = this.defaults.hooks || new _Hooks();
          for (const prop in pack.hooks) {
            if (!(prop in hooks)) {
              throw new Error(`hook '${prop}' does not exist`);
            }
            if (prop === "options") {
              continue;
            }
            const hooksProp = prop;
            const hooksFunc = pack.hooks[hooksProp];
            const prevHook = hooks[hooksProp];
            if (_Hooks.passThroughHooks.has(prop)) {
              hooks[hooksProp] = (arg) => {
                if (this.defaults.async) {
                  return Promise.resolve(hooksFunc.call(hooks, arg)).then((ret2) => {
                    return prevHook.call(hooks, ret2);
                  });
                }
                const ret = hooksFunc.call(hooks, arg);
                return prevHook.call(hooks, ret);
              };
            } else {
              hooks[hooksProp] = (...args2) => {
                let ret = hooksFunc.apply(hooks, args2);
                if (ret === false) {
                  ret = prevHook.apply(hooks, args2);
                }
                return ret;
              };
            }
          }
          opts.hooks = hooks;
        }
        if (pack.walkTokens) {
          const walkTokens2 = this.defaults.walkTokens;
          const packWalktokens = pack.walkTokens;
          opts.walkTokens = function(token) {
            let values = [];
            values.push(packWalktokens.call(this, token));
            if (walkTokens2) {
              values = values.concat(walkTokens2.call(this, token));
            }
            return values;
          };
        }
        this.defaults = { ...this.defaults, ...opts };
      });
      return this;
    }
    setOptions(opt) {
      this.defaults = { ...this.defaults, ...opt };
      return this;
    }
    lexer(src, options2) {
      return _Lexer.lex(src, options2 ?? this.defaults);
    }
    parser(tokens, options2) {
      return _Parser.parse(tokens, options2 ?? this.defaults);
    }
  };
  _Marked_instances = new WeakSet();
  parseMarkdown_fn = function(lexer2, parser2) {
    return (src, options2) => {
      const origOpt = { ...options2 };
      const opt = { ...this.defaults, ...origOpt };
      if (this.defaults.async === true && origOpt.async === false) {
        if (!opt.silent) {
          console.warn("marked(): The async option was set to true by an extension. The async: false option sent to parse will be ignored.");
        }
        opt.async = true;
      }
      const throwError = __privateMethod(this, _Marked_instances, onError_fn).call(this, !!opt.silent, !!opt.async);
      if (typeof src === "undefined" || src === null) {
        return throwError(new Error("marked(): input parameter is undefined or null"));
      }
      if (typeof src !== "string") {
        return throwError(new Error("marked(): input parameter is of type " + Object.prototype.toString.call(src) + ", string expected"));
      }
      if (opt.hooks) {
        opt.hooks.options = opt;
      }
      if (opt.async) {
        return Promise.resolve(opt.hooks ? opt.hooks.preprocess(src) : src).then((src2) => lexer2(src2, opt)).then((tokens) => opt.hooks ? opt.hooks.processAllTokens(tokens) : tokens).then((tokens) => opt.walkTokens ? Promise.all(this.walkTokens(tokens, opt.walkTokens)).then(() => tokens) : tokens).then((tokens) => parser2(tokens, opt)).then((html2) => opt.hooks ? opt.hooks.postprocess(html2) : html2).catch(throwError);
      }
      try {
        if (opt.hooks) {
          src = opt.hooks.preprocess(src);
        }
        let tokens = lexer2(src, opt);
        if (opt.hooks) {
          tokens = opt.hooks.processAllTokens(tokens);
        }
        if (opt.walkTokens) {
          this.walkTokens(tokens, opt.walkTokens);
        }
        let html2 = parser2(tokens, opt);
        if (opt.hooks) {
          html2 = opt.hooks.postprocess(html2);
        }
        return html2;
      } catch (e) {
        return throwError(e);
      }
    };
  };
  onError_fn = function(silent, async) {
    return (e) => {
      e.message += "\nPlease report this to https://github.com/markedjs/marked.";
      if (silent) {
        const msg = "<p>An error occurred:</p><pre>" + escape$1(e.message + "", true) + "</pre>";
        if (async) {
          return Promise.resolve(msg);
        }
        return msg;
      }
      if (async) {
        return Promise.reject(e);
      }
      throw e;
    };
  };
  var markedInstance = new Marked();
  function marked(src, opt) {
    return markedInstance.parse(src, opt);
  }
  marked.options = marked.setOptions = function(options2) {
    markedInstance.setOptions(options2);
    marked.defaults = markedInstance.defaults;
    changeDefaults(marked.defaults);
    return marked;
  };
  marked.getDefaults = _getDefaults;
  marked.defaults = _defaults;
  marked.use = function(...args) {
    markedInstance.use(...args);
    marked.defaults = markedInstance.defaults;
    changeDefaults(marked.defaults);
    return marked;
  };
  marked.walkTokens = function(tokens, callback) {
    return markedInstance.walkTokens(tokens, callback);
  };
  marked.parseInline = markedInstance.parseInline;
  marked.Parser = _Parser;
  marked.parser = _Parser.parse;
  marked.Renderer = _Renderer;
  marked.TextRenderer = _TextRenderer;
  marked.Lexer = _Lexer;
  marked.lexer = _Lexer.lex;
  marked.Tokenizer = _Tokenizer;
  marked.Hooks = _Hooks;
  marked.parse = marked;
  var options = marked.options;
  var setOptions = marked.setOptions;
  var use = marked.use;
  var walkTokens = marked.walkTokens;
  var parseInline = marked.parseInline;
  var parser = _Parser.parse;
  var lexer = _Lexer.lex;

  // frontendview/shared/main_panel/modules/messageRenderer.js
  var FILE_REF_RE = /\[(file|folder):([^\]]+)\]/g;
  marked.setOptions({ breaks: true, gfm: true });
  var _bus2;
  var modelBox = null;
  var modelRaw = "";
  var thinkingRaw = "";
  var thinkingEl = null;
  var thinkingBlockEl = null;
  var showThinkingPref = true;
  var RENDER_INTERVAL = 100;
  var _renderTimer = null;
  var _thinkingRenderTimer = null;
  function init3(deps2) {
    _bus2 = deps2.bus;
    _bus2.on("ui:userMessage", (data) => {
      addUserMessage(data.text);
    });
    _bus2.on("modelOutput", (msg) => {
      const mo = msg.data || msg;
      hideThinking();
      if (mo.thinking) {
        appendThinkingContent(mo.thinking, mo.thinking_is_delta);
      }
      if (mo.content) {
        finalizeThinkingBlock();
        appendModelOutput(mo.content, mo.is_delta);
      }
    });
    _bus2.on("chat", (msg) => {
      hideThinking();
      finalizeModelOutput((msg.data || msg).content || "");
    });
    _bus2.on("roundStart", (msg) => {
      hideThinking();
      resetModelBox();
      const rd = (msg.data || msg).round;
      showThinking("\u6A21\u578B\u63A8\u7406\u4E2D (step " + (rd || "?") + ")...");
    });
    _bus2.on("status", (msg) => {
      const d = msg.data || msg;
      if (d.level === "thinking") showThinking(d.text || "");
    });
    _bus2.on("taskStarted", () => {
      resetModelBox();
      showThinking("\u6A21\u578B\u63A8\u7406\u4E2D...");
    });
    _bus2.on("taskStopped", () => {
      hideThinking();
      finalizeModelOutput("");
    });
    _bus2.on("taskComplete", (msg) => {
      hideThinking();
      finalizeModelOutput("");
      const tc = msg.data || msg;
      if (tc.status === "error" && tc.message) addError(tc.message);
    });
    _bus2.on("error", (msg) => {
      const d = msg.data || msg;
      addError((typeof d === "object" ? d.message : d) || "\u672A\u77E5\u9519\u8BEF");
    });
    _bus2.on("ui:error", (data) => {
      addError(data.text || "\u672A\u77E5\u9519\u8BEF");
    });
    _bus2.on("modelTurnEnd", () => {
      if (modelBox && modelRaw.trim()) {
        if (_renderTimer) {
          clearTimeout(_renderTimer);
          _renderTimer = null;
        }
        const body = modelBox.querySelector(".model-output-text");
        if (body) {
          body.innerHTML = '<div class="markdown-body">' + renderMarkdown(modelRaw) + "</div>";
        }
      }
      finalizeThinkingBlock();
    });
    _bus2.on("ui:resetModelBox", () => {
      resetModelBox();
    });
    _bus2.on("ui:hideThinking", () => {
      hideThinking();
    });
    _bus2.on("ui:thinkingPrefChanged", (data) => {
      showThinkingPref = data.value;
      const area = getMsgArea();
      if (area) {
        const el = area.querySelector(".thinking-status-line");
        if (el) el.classList.toggle("thinking-hidden", !showThinkingPref);
      }
    });
    _bus2.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.modelBox = modelBox;
      s.modelRaw = modelRaw;
      s.thinkingRaw = thinkingRaw;
      s.thinkingEl = thinkingEl;
      s.thinkingBlockEl = thinkingBlockEl;
    });
    _bus2.on("session:load", ({ session: s }) => {
      if (!s) return;
      modelBox = s.modelBox || null;
      modelRaw = s.modelRaw || "";
      thinkingRaw = s.thinkingRaw || "";
      thinkingEl = s.thinkingEl || null;
      thinkingBlockEl = s.thinkingBlockEl || null;
      showThinkingPref = s.showThinking ?? true;
    });
    _bus2.on("ui:sessionSwitched", () => {
    });
    _bus2.on("ui:clearSession", () => {
      modelBox = null;
      modelRaw = "";
      thinkingRaw = "";
      thinkingEl = null;
      thinkingBlockEl = null;
    });
    _bus2.on("ui:todoSnapshot", (data) => {
      const { todos, wasCancelled } = data;
      if (!todos || !todos.length) return;
      const el = buildTodoSnapshotCard(todos, wasCancelled);
      if (!el) return;
      insertEl(el);
      scrollBottom();
    });
  }
  function renderMarkdown(text) {
    if (!text) return "";
    try {
      return marked.parse(text);
    } catch (e) {
      return "<p>" + escHtml(text) + "</p>";
    }
  }
  function renderTextWithChips(text) {
    const ALL_REF_RE = /\[(file|folder):([^\]]+)\]|\[snippet:([^\]]+):L(\d+)-(\d+)\]/g;
    let result = "";
    let lastIndex = 0;
    let match;
    ALL_REF_RE.lastIndex = 0;
    while ((match = ALL_REF_RE.exec(text)) !== null) {
      result += escHtml(text.slice(lastIndex, match.index));
      if (match[1]) {
        const type = match[1];
        const filePath = match[2];
        const name = filePath.split("/").pop();
        const icon = type === "folder" ? "\u{1F4C1}" : "\u{1F4C4}";
        result += `<span class="msg-mention-chip" data-path="${escHtml(filePath)}" data-type="${type}" title="${escHtml(filePath)}"><span class="chip-icon">${icon}</span><span class="chip-name">${escHtml(name)}</span></span>`;
      } else {
        const filePath = match[3];
        const startLine = match[4];
        const endLine = match[5];
        const name = filePath.split("/").pop();
        result += `<span class="msg-snippet-block" data-path="${escHtml(filePath)}" data-start="${startLine}" data-end="${endLine}" title="${escHtml(filePath)}"><span class="msg-snippet-header"><span class="chip-icon">\u{1F4CB}</span><span class="chip-name">${escHtml(name)} : ${startLine}-${endLine}</span></span></span>`;
      }
      lastIndex = match.index + match[0].length;
    }
    result += escHtml(text.slice(lastIndex));
    return result;
  }
  function bindChipClicks(container) {
    container.querySelectorAll(".msg-mention-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const filePath = chip.dataset.path;
        if (filePath && _bus2) {
          _bus2.emit("ui:openFile", { path: filePath });
        }
      });
    });
    container.querySelectorAll(".msg-snippet-block").forEach((block2) => {
      block2.addEventListener("click", () => {
        const filePath = block2.dataset.path;
        const startLine = block2.dataset.start;
        if (filePath && _bus2) {
          _bus2.emit("ui:openFile", { path: filePath, line: parseInt(startLine, 10) });
        }
      });
    });
  }
  function addUserMessage(text) {
    const el = document.createElement("div");
    el.className = "user-message-card";
    const headerHtml = '<div class="user-msg-header"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm2-3a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm4 8c0 1-1 1-1 1H3s-1 0-1-1 1-4 6-4 6 3 6 4zm-1-.004c-.001-.246-.154-.986-.832-1.664C11.516 10.68 10.289 10 8 10c-2.29 0-3.516.68-4.168 1.332-.678.678-.83 1.418-.832 1.664h10z"/></svg><span>User</span></div>';
    const hasRefs = FILE_REF_RE.test(text);
    FILE_REF_RE.lastIndex = 0;
    const lines = text.split("\n");
    let contentHtml;
    if (lines.length > 4 && !hasRefs) {
      const preview = lines.slice(0, 4).join("\n");
      contentHtml = '<div class="user-msg-content"><span class="user-msg-preview">' + escHtml(preview) + '</span><span class="user-msg-full hidden">' + escHtml(text) + '</span><a class="user-msg-toggle" href="#" style="margin-left:8px;">\u5C55\u5F00\u5168\u90E8</a></div>';
      el.innerHTML = headerHtml + contentHtml;
      el.querySelector(".user-msg-toggle").addEventListener("click", (e) => {
        e.preventDefault();
        const expanded = el.querySelector(".user-msg-full").classList.toggle("hidden");
        el.querySelector(".user-msg-preview").classList.toggle("hidden", !expanded);
        e.target.textContent = expanded ? "\u5C55\u5F00\u5168\u90E8" : "\u6536\u8D77";
      });
    } else {
      contentHtml = '<div class="user-msg-content">' + renderTextWithChips(text) + "</div>";
      el.innerHTML = headerHtml + contentHtml;
      bindChipClicks(el);
    }
    insertEl(el);
  }
  function ensureModelBox() {
    if (modelBox && modelBox.parentNode) return modelBox;
    const box = document.createElement("div");
    box.className = "model-output-stream";
    box.innerHTML = '<div class="thinking-block" style="display:none"><div class="thinking-header"><span class="thinking-spinner"></span><span class="thinking-label">Thinking...</span><span class="thinking-toggle-arrow"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg></span></div><div class="thinking-body"></div></div><div class="model-output-text"></div>';
    const thinkHeader = box.querySelector(".thinking-header");
    thinkHeader.addEventListener("click", () => {
      box.querySelector(".thinking-block").classList.toggle("collapsed");
    });
    insertEl(box);
    modelBox = box;
    thinkingBlockEl = box.querySelector(".thinking-block");
    modelRaw = "";
    thinkingRaw = "";
    return box;
  }
  function appendThinkingContent(content, isDelta) {
    if (!content) return;
    ensureModelBox();
    if (isDelta) {
      thinkingRaw += content;
    } else {
      thinkingRaw = content;
    }
    if (thinkingBlockEl) {
      thinkingBlockEl.style.display = showThinkingPref ? "" : "none";
      const body = thinkingBlockEl.querySelector(".thinking-body");
      if (body) {
        if (!_thinkingRenderTimer) {
          _thinkingRenderTimer = setTimeout(() => {
            _thinkingRenderTimer = null;
            body.innerHTML = '<div class="markdown-body thinking-markdown">' + renderMarkdown(thinkingRaw) + "</div>";
          }, RENDER_INTERVAL);
        }
      }
    }
    scrollBottom();
  }
  var _latestRaw = "";
  var _latestEl = null;
  function renderStreamingMarkdown(raw, el) {
    _latestRaw = raw;
    _latestEl = el;
    if (_renderTimer) return;
    _renderTimer = setTimeout(() => {
      _renderTimer = null;
      if (_latestEl) {
        _latestEl.innerHTML = '<div class="markdown-body">' + renderMarkdown(_latestRaw) + "</div>";
      }
    }, RENDER_INTERVAL);
  }
  function appendModelOutput(content, isDelta) {
    if (!content) return;
    const box = ensureModelBox();
    const body = box.querySelector(".model-output-text");
    if (isDelta) {
      modelRaw += content;
    } else {
      modelRaw = content;
    }
    renderStreamingMarkdown(modelRaw, body);
    scrollBottom();
  }
  function finalizeThinkingBlock() {
    if (!thinkingBlockEl) return;
    if (_thinkingRenderTimer) {
      clearTimeout(_thinkingRenderTimer);
      _thinkingRenderTimer = null;
    }
    const spinner = thinkingBlockEl.querySelector(".thinking-spinner");
    if (spinner) spinner.classList.add("done");
    const label = thinkingBlockEl.querySelector(".thinking-label");
    if (label) label.textContent = "Thinking";
    const thinkBody = thinkingBlockEl.querySelector(".thinking-body");
    if (thinkBody && thinkingRaw) {
      thinkBody.innerHTML = '<div class="markdown-body thinking-markdown">' + renderMarkdown(thinkingRaw) + "</div>";
    }
    thinkingBlockEl.classList.add("collapsed");
  }
  function finalizeModelOutput(content) {
    if (_renderTimer) {
      clearTimeout(_renderTimer);
      _renderTimer = null;
    }
    const box = ensureModelBox();
    const body = box.querySelector(".model-output-text");
    const raw = modelRaw.trim() || (content || "").trim() || "";
    modelRaw = raw;
    body.innerHTML = '<div class="markdown-body">' + renderMarkdown(raw || "(\u65E0\u8F93\u51FA)") + "</div>";
    box.classList.add("final");
    finalizeThinkingBlock();
    scrollBottom();
  }
  function resetModelBox() {
    if (_renderTimer) {
      clearTimeout(_renderTimer);
      _renderTimer = null;
    }
    if (_thinkingRenderTimer) {
      clearTimeout(_thinkingRenderTimer);
      _thinkingRenderTimer = null;
    }
    modelBox = null;
    modelRaw = "";
    thinkingRaw = "";
    thinkingBlockEl = null;
  }
  function showThinking(text) {
    const area = getMsgArea();
    if (!area) return;
    if (!thinkingEl) {
      thinkingEl = document.createElement("div");
      thinkingEl.className = "thinking-status-line";
      thinkingEl.innerHTML = '<span class="thinking-spinner"></span><span class="thinking-text">\u6A21\u578B\u63A8\u7406\u4E2D...</span>';
      area.appendChild(thinkingEl);
      scrollBottom();
    }
    if (!showThinkingPref) thinkingEl.classList.add("thinking-hidden");
    else thinkingEl.classList.remove("thinking-hidden");
    if (text) thinkingEl.querySelector(".thinking-text").textContent = text;
  }
  function hideThinking() {
    if (thinkingEl && thinkingEl.parentNode) thinkingEl.parentNode.removeChild(thinkingEl);
    thinkingEl = null;
  }
  function addError(text) {
    const el = document.createElement("div");
    el.className = "model-error-line";
    el.textContent = "\u9519\u8BEF: " + text;
    insertEl(el);
  }
  function buildTodoSnapshotCard(todos, wasCancelled) {
    const card = document.createElement("div");
    card.className = "todo-snapshot-card";
    const completed = todos.filter((t) => {
      const st = (t.status || t.task_status || "").toLowerCase();
      return st === "completed" || st === "done" || st === "cancelled";
    }).length;
    if (!wasCancelled && completed === todos.length) return null;
    const header = document.createElement("div");
    header.className = "todo-snapshot-header";
    const chevron = '<svg class="todo-snapshot-chevron" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M5.7 13.7L4.3 12.3 8.6 8 4.3 3.7 5.7 2.3 11.4 8z"/></svg>';
    const badge = wasCancelled ? '<span class="todo-snapshot-badge stopped">Stopped</span>' : '<span class="todo-snapshot-badge partial">' + completed + "/" + todos.length + "</span>";
    header.innerHTML = chevron + '<span class="todo-snapshot-title">Tasks \xB7 ' + completed + "/" + todos.length + " completed</span>" + badge;
    card.appendChild(header);
    const list2 = document.createElement("div");
    list2.className = "todo-snapshot-list";
    const autoExpand = todos.length <= 3;
    if (autoExpand) {
      list2.style.display = "block";
      card.classList.add("expanded");
    }
    todos.forEach((t) => {
      const st = (t.status || t.task_status || "").toLowerCase();
      const label = t.content || t.task_des || t.id || t.task_id || "";
      const isDone = st === "completed" || st === "done" || st === "cancelled";
      const isCurrent = st === "in_progress";
      const cls = isDone ? "done" : isCurrent ? "current" : "";
      const icon = isDone ? "\u2713" : isCurrent ? "\u25B6" : "\u25CB";
      const item = document.createElement("div");
      item.className = "todo-snapshot-item " + cls;
      item.innerHTML = '<span class="todo-snapshot-icon">' + icon + '</span><span class="todo-snapshot-text">' + escHtml(label) + "</span>";
      list2.appendChild(item);
    });
    card.appendChild(list2);
    header.addEventListener("click", () => {
      const expanded = card.classList.toggle("expanded");
      list2.style.display = expanded ? "block" : "none";
    });
    return card;
  }

  // frontendview/shared/main_panel/modules/restoreRenderer.js
  marked.setOptions({ breaks: true, gfm: true });
  var TOOL_NAME_MAP = {
    read_file: "\u8BFB\u53D6\u6587\u4EF6",
    write_file: "\u5199\u5165\u6587\u4EF6",
    semantic_search: "\u8BED\u4E49\u641C\u7D22",
    grep_search: "\u6587\u672C\u641C\u7D22",
    shell_command: "\u6267\u884C\u547D\u4EE4",
    task: "\u5B50\u4EE3\u7406\u6267\u884C",
    file_edit: "\u7F16\u8F91\u6587\u4EF6",
    run_sim: "\u6267\u884C\u4EFF\u771F",
    run_lint: "\u4EE3\u7801\u68C0\u67E5",
    str_replace: "\u66FF\u6362\u6587\u672C",
    glob: "\u641C\u7D22\u6587\u4EF6",
    web_search: "\u7F51\u7EDC\u641C\u7D22",
    web_fetch: "\u7F51\u9875\u83B7\u53D6",
    code_execution: "\u4EE3\u7801\u6267\u884C",
    verification_pipeline: "\u9A8C\u8BC1\u6D41\u6C34\u7EBF",
    sim_debug_loop: "\u4EFF\u771F\u8C03\u8BD5\u5FAA\u73AF",
    lint_fix_loop: "Lint \u4FEE\u590D\u5FAA\u73AF"
  };
  function friendlyTool(name) {
    return TOOL_NAME_MAP[name] || name || "tool";
  }
  function renderUserMessage(msg) {
    const card = document.createElement("div");
    card.className = "user-message-card restored";
    card.textContent = msg.content || "";
    return card;
  }
  function renderAssistantMessage(msg) {
    const wrap = document.createElement("div");
    wrap.className = "model-output-box restored";
    try {
      wrap.innerHTML = marked.parse(msg.content || "");
    } catch (_) {
      wrap.textContent = msg.content || "";
    }
    wrap.querySelectorAll("pre code").forEach((block2) => {
      block2.parentElement.classList.add("code-block");
    });
    return wrap;
  }
  function renderToolMessage(msg) {
    const el = document.createElement("div");
    el.className = "tool-trace-item restored";
    const meta = msg.metadata || {};
    const name = friendlyTool(meta.tool_name);
    const isError = meta.is_error;
    if (msg.type === "tool_start") {
      el.innerHTML = '<span class="tool-icon">\u{1F527}</span> <span class="tool-name">' + escHtml(name) + "</span>";
    } else {
      el.innerHTML = '<span class="tool-icon">' + (isError ? "\u274C" : "\u2705") + '</span> <span class="tool-name">' + escHtml(name) + "</span>" + (msg.content ? '<span class="tool-summary"> \u2014 ' + escHtml(truncStr(msg.content, 80)) + "</span>" : "");
    }
    return el;
  }
  function renderErrorMessage(msg) {
    const el = document.createElement("div");
    el.className = "model-error-line restored";
    el.textContent = "\u9519\u8BEF: " + (msg.content || "unknown");
    return el;
  }
  function renderMessage(msg) {
    switch (msg.role) {
      case "user":
        return renderUserMessage(msg);
      case "assistant":
        return renderAssistantMessage(msg);
      case "tool":
        return renderToolMessage(msg);
      case "system":
        if (msg.type === "error") return renderErrorMessage(msg);
        return null;
      default:
        return null;
    }
  }
  function restoreSessionMessages(container, messages) {
    if (!container || !messages || !messages.length) return 0;
    const fragment = document.createDocumentFragment();
    let toolGroup = null;
    let toolCount = 0;
    let rendered = 0;
    function flushToolGroup() {
      if (toolGroup && toolCount > 0) {
        const summary = document.createElement("div");
        summary.className = "tool-trace-group restored";
        summary.innerHTML = '<div class="tool-trace-header restored"><span class="tool-trace-toggle">\u25B6</span> \u5DE5\u5177\u8C03\u7528 (' + toolCount + ")</div>";
        const body = document.createElement("div");
        body.className = "tool-trace-body collapsed";
        while (toolGroup.firstChild) {
          body.appendChild(toolGroup.firstChild);
        }
        summary.appendChild(body);
        summary.querySelector(".tool-trace-header").addEventListener("click", () => {
          const b = summary.querySelector(".tool-trace-body");
          const t = summary.querySelector(".tool-trace-toggle");
          if (b.classList.contains("collapsed")) {
            b.classList.remove("collapsed");
            t.textContent = "\u25BC";
          } else {
            b.classList.add("collapsed");
            t.textContent = "\u25B6";
          }
        });
        fragment.appendChild(summary);
      }
      toolGroup = null;
      toolCount = 0;
    }
    for (const msg of messages) {
      if (msg.role === "tool") {
        if (!toolGroup) {
          toolGroup = document.createDocumentFragment();
        }
        const el = renderMessage(msg);
        if (el) {
          toolGroup.appendChild(el);
          toolCount++;
          rendered++;
        }
      } else {
        flushToolGroup();
        const el = renderMessage(msg);
        if (el) {
          fragment.appendChild(el);
          rendered++;
        }
      }
    }
    flushToolGroup();
    const emptyState = container.querySelector(".empty-state");
    if (emptyState && rendered > 0) {
      emptyState.style.display = "none";
    }
    container.appendChild(fragment);
    return rendered;
  }

  // frontendview/shared/main_panel/modules/session.js
  var MAX_SESSIONS = 5;
  var SESSION_VISIBLE_COUNT = 3;
  var EMPTY_STATE_HTML = '<div class="empty-state"><div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="8" y="12" width="32" height="24" rx="4" stroke="currentColor" stroke-width="2"/><path d="M16 22h16M16 28h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="38" cy="12" r="6" fill="currentColor" opacity="0.2"/><path d="M36 12l1.5 1.5L41 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div class="empty-state-title">Build with ChipOS</div><div class="empty-state-desc">AI \u9A71\u52A8\u7684\u82AF\u7247\u8BBE\u8BA1\u52A9\u624B<br/>\u4ECE Spec \u5206\u6790\u5230 RTL \u7F16\u7801\u3001\u9A8C\u8BC1\u4E0E\u8C03\u8BD5\uFF0C\u5168\u7A0B\u534F\u4F5C</div></div>';
  var _bus3;
  var _host;
  var _vscode;
  var _sessionExpanded = false;
  var _sessionCardCollapsed = false;
  var sessions = {};
  var sessionOrder = [];
  var activeSessionId = null;
  var sessionCard;
  var sessionCardHeader;
  var sessionCardTitle;
  var sessionCardBody;
  var sessionItems;
  var sessionShowMore;
  function getActiveSessionId() {
    return activeSessionId;
  }
  function getSession(sid) {
    return sessions[sid];
  }
  function init4(deps2) {
    _bus3 = deps2.bus;
    _host = deps2.host;
    _vscode = deps2.vscode;
    sessionCard = document.getElementById("sessionCard");
    sessionCardHeader = document.getElementById("sessionCardHeader");
    sessionCardTitle = document.getElementById("sessionCardTitle");
    sessionCardBody = document.getElementById("sessionCardBody");
    sessionItems = document.getElementById("sessionItems");
    sessionShowMore = document.getElementById("sessionShowMore");
    sessionCardHeader.addEventListener("click", () => {
      _sessionCardCollapsed = !_sessionCardCollapsed;
      sessionCard.classList.toggle("collapsed", _sessionCardCollapsed);
    });
    sessionShowMore.addEventListener("click", () => {
      _sessionExpanded = !_sessionExpanded;
      renderSessionList();
    });
    _bus3.on("connectionState", (msg) => {
      const sid = msg.sessionId || activeSessionId;
      if (sessions[sid]) {
        sessions[sid].connState = msg.label || "disconnected";
        renderSessionList();
      }
    });
    _bus3.on("session_restored", (msg) => {
      const sid = msg.sessionId || activeSessionId;
      const d = msg.data || {};
      console.log("[session] backend restored context:", sid, d.history_count, "messages");
    });
    _bus3.on("session_not_found", (msg) => {
      const sid = msg.sessionId || activeSessionId;
      console.log("[session] backend has no history for:", sid);
    });
    _bus3.on("trace_restored", (msg) => {
      const traceId = msg.trace_id || "";
      const d = msg.data || {};
      const messages = Array.isArray(d.messages) ? d.messages : [];
      const meta = d.meta || {};
      const error = d.error || "";
      console.log(
        "[session] trace_restored:",
        traceId,
        messages.length,
        "messages",
        error ? "(error: " + error + ")" : ""
      );
      if (error && messages.length === 0) {
        _bus3.emit("ui:error", { text: "\u65E0\u6CD5\u6062\u590D\u4F1A\u8BDD: " + error });
        return;
      }
      if (messages.length === 0) {
        _bus3.emit("ui:error", { text: "Trace \u4E2D\u6CA1\u6709\u53EF\u6062\u590D\u7684\u6D88\u606F: " + traceId });
        return;
      }
      const newSid = createNewSession();
      if (!newSid) {
        _bus3.emit("ui:error", { text: "\u65E0\u6CD5\u521B\u5EFA\u65B0\u4F1A\u8BDD\u6765\u5C55\u793A Trace \u5386\u53F2 (\u5DF2\u8FBE\u6700\u5927\u4F1A\u8BDD\u6570)" });
        return;
      }
      restoreMessages({ [newSid]: messages });
      const userQuery = meta.user_query || "";
      if (sessions[newSid]) {
        sessions[newSid].title = userQuery ? userQuery.length > 60 ? userQuery.slice(0, 60) + "..." : userQuery : "Trace: " + traceId.slice(0, 20) + "...";
        sessions[newSid].titleSet = true;
        sessions[newSid].status = "completed";
      }
      const el = sessions[newSid].messagesEl;
      restoreSessionMessages(el, messages);
      switchTo(newSid);
      _persistState();
      _bus3.emit("ui:info", {
        text: "\u5DF2\u4ECE Trace \u6062\u590D\u4F1A\u8BDD (" + messages.length + " \u6761\u6D88\u606F)"
      });
    });
    _bus3.on("restoreState", (msg) => {
      if (sessionOrder.length !== 1) return;
      const onlySession = sessions[sessionOrder[0]];
      if (!onlySession) return;
      const area = onlySession.messagesEl;
      const hasContent = area && area.querySelector(".user-message-card");
      if (hasContent) return;
      const state = msg.data;
      if (!state || !Array.isArray(state.sessions) || state.sessions.length === 0) return;
      try {
        const freshId = sessionOrder[0];
        if (onlySession.messagesEl && onlySession.messagesEl.parentNode) {
          onlySession.messagesEl.parentNode.removeChild(onlySession.messagesEl);
        }
        delete sessions[freshId];
        sessionOrder.length = 0;
        activeSessionId = null;
        if (state.sessionMessages) {
          restoreMessages(state.sessionMessages);
        }
        for (const meta of state.sessions) {
          if (!meta || !meta.id) continue;
          if (sessionOrder.length >= MAX_SESSIONS) break;
          const el = document.createElement("div");
          el.className = "assistant-messages";
          el.style.display = "none";
          el.innerHTML = EMPTY_STATE_HTML;
          getMessagesHost().appendChild(el);
          const sid = meta.id;
          el.addEventListener("scroll", () => {
            const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
            if (sessions[sid]) sessions[sid]._userScrolledUp = scrolledUp;
            if (sid === activeSessionId) {
              setUserScrolledUp(scrolledUp);
              updateStickyHeader();
            }
          });
          sessions[sid] = makeSessionObj(sid, el);
          sessions[sid].title = meta.title || "\u65B0\u4F1A\u8BDD";
          sessions[sid].titleSet = !!meta.titleSet;
          sessions[sid].status = meta.status || "idle";
          sessions[sid].createdAt = meta.createdAt || 0;
          sessions[sid].isRunning = false;
          sessions[sid].connState = "disconnected";
          sessionOrder.push(sid);
          const msgs = getMessages(sid);
          if (msgs.length > 0) {
            restoreSessionMessages(el, msgs);
          }
        }
        const targetId = state.activeSessionId && sessions[state.activeSessionId] ? state.activeSessionId : sessionOrder[0];
        if (targetId) switchTo(targetId);
        console.log("[session] restored from globalState:", sessionOrder.length, "sessions");
      } catch (e) {
        console.error("[session] globalState restore failed:", e);
        if (sessionOrder.length === 0) {
          const newId = createNewSession();
          if (newId) switchTo(newId);
        }
      }
    });
    _bus3.on("newSessionFromHost", () => {
      const id = createNewSession();
      if (id) {
        switchTo(id);
        _sessionCardCollapsed = false;
        sessionCard.classList.remove("collapsed");
      }
    });
    _bus3.on("clearHistoryFromHost", () => {
      if (!activeSessionId || !sessions[activeSessionId]) return;
      const area = getMsgArea();
      if (area) area.innerHTML = "";
      _bus3.emit("ui:clearSession", { sessionId: activeSessionId });
      showEmptyState();
      sessions[activeSessionId].todoData = [];
      sessions[activeSessionId].fileChangesData = [];
      clearSession(activeSessionId);
      _host.send("clearHistory", { sessionId: activeSessionId });
      _persistState();
    });
    _bus3.on("closeAllFromHost", () => {
      const ids = sessionOrder.slice();
      ids.forEach((sid) => {
        _host.send("closeSession", { sessionId: sid });
        const s = sessions[sid];
        if (s && s.messagesEl && s.messagesEl.parentNode) s.messagesEl.parentNode.removeChild(s.messagesEl);
        removeSession(sid);
        delete sessions[sid];
      });
      sessionOrder.length = 0;
      activeSessionId = null;
      const newId = createNewSession();
      if (newId) switchTo(newId);
      _persistState();
    });
    setInterval(() => {
      if (sessionOrder.length > 1) renderSessionList();
    }, 5e3);
    setInterval(_persistState, 1e4);
    _bus3.emit("messageModel:registerActiveGetter", () => activeSessionId);
    const restored = _tryRestore();
    if (!restored) {
      const firstId = createNewSession();
      if (firstId) switchTo(firstId);
      _vscode.postMessage({ type: "ready", sessionId: firstId });
    }
  }
  function isBackgroundSession(sid) {
    return sid && sid !== activeSessionId && !!sessions[sid];
  }
  function makeSessionObj(id, el) {
    return {
      id,
      title: "\u65B0\u4F1A\u8BDD",
      titleSet: false,
      status: "idle",
      connState: "disconnected",
      createdAt: Date.now(),
      messagesEl: el,
      isRunning: false,
      modelBox: null,
      modelRaw: "",
      toolTraceStream: null,
      toolTraceCount: 0,
      activeToolEls: {},
      taskStartedAt: 0,
      currentToolName: "",
      pendingConfirm: null,
      thinkingEl: null,
      _userScrolledUp: false,
      scrollTop: 0,
      showThinking: true,
      autoApprove: "strict",
      todoData: [],
      fileChangesData: [],
      _filesExpanded: false
    };
  }
  function createNewSession() {
    if (sessionOrder.length >= MAX_SESSIONS) {
      _bus3.emit("ui:error", {
        text: "\u5DF2\u8FBE\u6700\u5927\u5E76\u53D1\u4F1A\u8BDD\u6570 (" + MAX_SESSIONS + ")\u3002\u8BF7\u5148\u5173\u95ED\u4E00\u4E2A\u4F1A\u8BDD\u3002"
      });
      return null;
    }
    const id = genId();
    const el = document.createElement("div");
    el.className = "assistant-messages";
    el.style.display = "none";
    el.innerHTML = EMPTY_STATE_HTML;
    getMessagesHost().appendChild(el);
    el.addEventListener("scroll", () => {
      const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
      if (sessions[id]) sessions[id]._userScrolledUp = scrolledUp;
      if (id === activeSessionId) {
        setUserScrolledUp(scrolledUp);
        updateStickyHeader();
      }
    });
    sessions[id] = makeSessionObj(id, el);
    sessionOrder.push(id);
    _host.send("newSession", { sessionId: id });
    return id;
  }
  function switchTo(targetId) {
    if (targetId === activeSessionId) return;
    if (!sessions[targetId]) return;
    if (activeSessionId && sessions[activeSessionId]) {
      _bus3.emit("session:save", { sessionId: activeSessionId, session: sessions[activeSessionId] });
      saveState(activeSessionId);
      sessions[activeSessionId].messagesEl.style.display = "none";
    }
    activeSessionId = targetId;
    loadState(targetId);
    sessions[targetId].messagesEl.style.display = "";
    setMsgArea(sessions[targetId].messagesEl);
    renderSessionList();
    const realChildren = sessions[targetId].messagesEl.querySelectorAll(":scope > :not(.empty-state)");
    if (realChildren.length > 0) hideEmptyState();
    else showEmptyState();
    updateStickyHeader();
    _bus3.emit("session:load", { sessionId: targetId, session: sessions[targetId] });
    _bus3.emit("ui:sessionSwitched", {
      sessionId: targetId,
      session: sessions[targetId],
      msgArea: sessions[targetId].messagesEl
    });
  }
  function closeSessionById(sid) {
    if (!sessions[sid]) return;
    _host.send("closeSession", { sessionId: sid });
    const s = sessions[sid];
    if (s.messagesEl && s.messagesEl.parentNode) s.messagesEl.parentNode.removeChild(s.messagesEl);
    removeSession(sid);
    delete sessions[sid];
    const idx = sessionOrder.indexOf(sid);
    if (idx >= 0) sessionOrder.splice(idx, 1);
    if (sid === activeSessionId) {
      activeSessionId = null;
      if (sessionOrder.length > 0) {
        switchTo(sessionOrder[sessionOrder.length - 1]);
      } else {
        const newId = createNewSession();
        if (newId) switchTo(newId);
      }
    }
    renderSessionList();
    _persistState();
  }
  function saveState(sid) {
    const s = sessions[sid];
    if (!s) return;
    if (s.messagesEl) {
      s._userScrolledUp = s.messagesEl.scrollHeight - s.messagesEl.scrollTop - s.messagesEl.clientHeight > 60;
      s.scrollTop = s.messagesEl.scrollTop;
    }
  }
  function loadState(sid) {
    const s = sessions[sid];
    if (!s) return;
    setUserScrolledUp(s._userScrolledUp || false);
  }
  function _persistState() {
    if (!_vscode) return;
    try {
      const sessionList = sessionOrder.map((sid) => {
        const s = sessions[sid];
        if (!s) return null;
        return {
          id: sid,
          title: s.title || "\u65B0\u4F1A\u8BDD",
          titleSet: !!s.titleSet,
          status: s.status || "idle",
          createdAt: s.createdAt || 0
        };
      }).filter(Boolean);
      const state = {
        _v: 1,
        // schema version for future compat
        activeSessionId,
        sessions: sessionList,
        sessionMessages: getAllMessages()
      };
      _vscode.setState(state);
      _host.send("persistState", state);
    } catch (e) {
      console.error("[session] persistState error:", e);
    }
  }
  function _tryRestore() {
    try {
      const state = _vscode.getState();
      if (!state || state._v !== 1 || !Array.isArray(state.sessions) || state.sessions.length === 0) {
        return false;
      }
      if (state.sessionMessages) {
        restoreMessages(state.sessionMessages);
      }
      for (const meta of state.sessions) {
        if (!meta || !meta.id) continue;
        if (sessionOrder.length >= MAX_SESSIONS) break;
        const el = document.createElement("div");
        el.className = "assistant-messages";
        el.style.display = "none";
        el.innerHTML = EMPTY_STATE_HTML;
        getMessagesHost().appendChild(el);
        const sid = meta.id;
        el.addEventListener("scroll", () => {
          const scrolledUp = el.scrollHeight - el.scrollTop - el.clientHeight > 60;
          if (sessions[sid]) sessions[sid]._userScrolledUp = scrolledUp;
          if (sid === activeSessionId) {
            setUserScrolledUp(scrolledUp);
            updateStickyHeader();
          }
        });
        sessions[sid] = makeSessionObj(sid, el);
        sessions[sid].title = meta.title || "\u65B0\u4F1A\u8BDD";
        sessions[sid].titleSet = !!meta.titleSet;
        sessions[sid].status = meta.status || "idle";
        sessions[sid].createdAt = meta.createdAt || 0;
        sessions[sid].isRunning = false;
        sessions[sid].connState = "disconnected";
        sessionOrder.push(sid);
        const msgs = getMessages(sid);
        if (msgs.length > 0) {
          restoreSessionMessages(el, msgs);
        }
      }
      const targetId = state.activeSessionId && sessions[state.activeSessionId] ? state.activeSessionId : sessionOrder[0];
      if (targetId) {
        switchTo(targetId);
      }
      _vscode.postMessage({ type: "ready", sessionId: targetId, restore: true });
      return true;
    } catch (e) {
      console.error("[session] restore failed, starting fresh:", e);
      return false;
    }
  }
  function withSession(sid, fn) {
    if (!sessions[sid]) return;
    if (sid === activeSessionId) {
      fn(true);
      return;
    }
    if (activeSessionId && sessions[activeSessionId]) {
      _bus3.emit("session:save", { sessionId: activeSessionId, session: sessions[activeSessionId] });
    }
    setMsgArea(sessions[sid].messagesEl);
    setUserScrolledUp(sessions[sid]._userScrolledUp || false);
    _bus3.emit("session:load", { sessionId: sid, session: sessions[sid] });
    fn(false);
    _bus3.emit("session:save", { sessionId: sid, session: sessions[sid] });
    if (activeSessionId && sessions[activeSessionId]) {
      setMsgArea(sessions[activeSessionId].messagesEl);
      setUserScrolledUp(sessions[activeSessionId]._userScrolledUp || false);
      _bus3.emit("session:load", { sessionId: activeSessionId, session: sessions[activeSessionId] });
    }
    renderSessionList();
  }
  function buildSessionItem(sid) {
    const s = sessions[sid];
    if (!s) return null;
    const item = document.createElement("div");
    item.className = "session-item" + (sid === activeSessionId ? " active" : "");
    const dotClass = s.isRunning ? "running" : s.status === "completed" ? "completed" : s.status === "error" ? "error" : s.connState === "connecting" ? "connecting" : "idle";
    const elapsed = s.isRunning && s.taskStartedAt ? fmtElapsed(Date.now() - s.taskStartedAt) : s.taskElapsedMs ? fmtElapsed(s.taskElapsedMs) : "";
    item.innerHTML = '<span class="session-dot ' + dotClass + '"></span><span class="session-title">' + escHtml(s.title) + '</span><span class="session-time">' + elapsed + '</span><button class="session-close" title="\u5173\u95ED\u4F1A\u8BDD">\xD7</button>';
    item.addEventListener("click", (e) => {
      if (e.target.classList.contains("session-close")) {
        e.stopPropagation();
        closeSessionById(sid);
        return;
      }
      switchTo(sid);
    });
    return item;
  }
  function renderSessionList() {
    const total = sessionOrder.length;
    if (total <= 1) {
      sessionCard.classList.add("hidden");
      return;
    }
    sessionCard.classList.remove("hidden");
    sessionCardTitle.textContent = "SESSIONS (" + total + ")";
    const sorted = sessionOrder.slice().sort((a, b) => {
      const sa = sessions[a], sb = sessions[b];
      if (!sa || !sb) return 0;
      if (sa.isRunning !== sb.isRunning) return sb.isRunning ? 1 : -1;
      if (a === activeSessionId) return -1;
      if (b === activeSessionId) return 1;
      return (sb.createdAt || 0) - (sa.createdAt || 0);
    });
    const limit = _sessionExpanded ? sorted.length : SESSION_VISIBLE_COUNT;
    const visible = sorted.slice(0, limit);
    const hiddenCount = sorted.length - visible.length;
    sessionItems.innerHTML = "";
    visible.forEach((sid) => {
      const el = buildSessionItem(sid);
      if (el) sessionItems.appendChild(el);
    });
    if (hiddenCount > 0) {
      sessionShowMore.textContent = "\u663E\u793A\u66F4\u591A (" + hiddenCount + ")";
      sessionShowMore.classList.remove("hidden");
    } else if (_sessionExpanded && sorted.length > SESSION_VISIBLE_COUNT) {
      sessionShowMore.textContent = "\u6536\u8D77";
      sessionShowMore.classList.remove("hidden");
    } else {
      sessionShowMore.classList.add("hidden");
    }
  }

  // frontendview/shared/main_panel/modules/confirmCard.js
  var _bus4;
  var _vscode2;
  var actionBar;
  var actionBarTitle;
  var actionBarButtons;
  var pendingConfirm = null;
  function init5(deps2) {
    _bus4 = deps2.bus;
    _vscode2 = deps2.vscode;
    actionBar = document.getElementById("actionBar");
    actionBarTitle = document.getElementById("actionBarTitle");
    actionBarButtons = document.getElementById("actionBarButtons");
    _bus4.on("confirmRequest", (msg) => {
      const sessionId = msg.sessionId;
      const isBackground = msg._isBackground;
      renderConfirmRequest(msg.data || msg, sessionId, isBackground);
    });
    _bus4.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.pendingConfirm = pendingConfirm;
    });
    _bus4.on("session:load", ({ session: s }) => {
      if (!s) return;
      pendingConfirm = s.pendingConfirm || null;
    });
    _bus4.on("ui:sessionSwitched", (data) => {
      const s = data.session;
      if (s && s.pendingConfirm) {
        _restoreActionBar(s.pendingConfirm);
      } else {
        hideActionBar();
      }
    });
    _bus4.on("ui:clearSession", () => {
      hideActionBar();
    });
    _bus4.on("taskComplete", (msg) => {
      const sid = msg.sessionId;
      if (!sid || sid === getActiveSessionId()) {
        hideActionBar();
      }
    });
    _bus4.on("confirmAutoResolved", (msg) => {
      const data = msg.data || msg;
      const requestId = data && data.request_id;
      if (!requestId) return;
      handleAutoResolved(requestId, data.action, data.reason || "timeout");
    });
  }
  function handleAutoResolved(requestId, action, reason) {
    const card = document.querySelector('.card-container[data-request-id="' + requestId + '"]');
    if (card) {
      card.querySelectorAll(".card-btn, .agent-ask-opt").forEach((b) => {
        b.disabled = true;
      });
      if (action) {
        const chosen = card.querySelector('[data-action="' + action + '"]');
        if (chosen && !chosen.textContent.includes("\u2713")) {
          chosen.textContent += " \u2713";
        }
      }
      if (!card.classList.contains("auto-resolved")) {
        card.classList.add("auto-resolved");
        const headerLeft = card.querySelector(".card-header > span:first-child");
        if (headerLeft) {
          const badge = document.createElement("span");
          badge.className = "auto-resolved-badge";
          const reasonText = reason === "timeout" ? "\u8D85\u65F6" : reason;
          badge.textContent = " \xB7 \u5DF2\u81EA\u52A8\u786E\u8BA4\uFF08" + reasonText + "\uFF09";
          headerLeft.appendChild(badge);
        }
      }
    }
    if (pendingConfirm && pendingConfirm.requestId === requestId) {
      hideActionBar();
      pendingConfirm = null;
    }
  }
  function renderConfirmRequest(data, sessionId, isBackground) {
    _bus4.emit("ui:hideThinking", {});
    const isAgentAsk = data.card_type === "agent_ask";
    const isWorktreeApply = data.card_type === "worktree_apply";
    if (isAgentAsk) {
      renderAgentAskCard(data, sessionId, isBackground);
      return;
    }
    if (isWorktreeApply) {
      renderWorktreeApplyCard(data, sessionId, isBackground);
      return;
    }
    if (data.card_type === "verification_strategy_recommend") {
      renderVerificationStrategyCard(data, sessionId, isBackground);
      return;
    }
    if (data.card_type === "verification_upgrade_prompt") {
      renderVerificationUpgradeCard(data, sessionId, isBackground);
      return;
    }
    const el = document.createElement("div");
    el.className = "card-container";
    el.setAttribute("data-request-id", data.request_id || "");
    const titleMap = {
      spec_confirm: "Spec \u5206\u6790\u7ED3\u679C",
      arch_confirm: "\u5FAE\u67B6\u6784\u8BBE\u8BA1",
      diff_confirm: "Diff \u5BA1\u67E5",
      lint_escalation: "Lint \u5F02\u5E38",
      sim_fail_decision: "\u4EFF\u771F\u5931\u8D25\u51B3\u7B56",
      max_loops_reached: "\u5FAA\u73AF\u4E0A\u9650",
      coverage_decision: "\u8986\u76D6\u7387\u51B3\u7B56",
      error_escalation: "\u5F02\u5E38\u5347\u7EA7",
      VERIFICATION_GROUP_REVIEW: "\u9A8C\u8BC1\u9636\u6BB5\u5BA1\u67E5",
      VERIFICATION_HUMAN_CHECK: "\u9A8C\u8BC1\u4EBA\u5DE5\u5BA1\u67E5"
    };
    let title = titleMap[data.card_type] || (data.card_type || "\u786E\u8BA4");
    if (data.hook_id) title = "[" + data.hook_id + "] " + title;
    let bodyHtml = "";
    let rawContent = "";
    if (data.card_type === "diff_confirm" && data.card_data) {
      var cd = data.card_data;
      var opLabel = cd.op === "write_file" ? "\u65B0\u5EFA/\u8986\u76D6\u6587\u4EF6" : cd.op === "edit_file" ? "\u7F16\u8F91\u6587\u4EF6" : cd.op || "\u4FEE\u6539";
      var lineInfo = "";
      if (typeof cd.old_lines === "number" && typeof cd.new_lines === "number") {
        var delta = cd.new_lines - cd.old_lines;
        var sign = delta >= 0 ? "+" : "";
        lineInfo = '<span class="diff-line-stat">' + cd.old_lines + " \u2192 " + cd.new_lines + ' \u884C (<span class="' + (delta >= 0 ? "diff-add" : "diff-del") + '">' + sign + delta + "</span>)</span>";
      }
      bodyHtml = '<div class="spec-stream-body"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span class="badge info">' + escHtml(opLabel) + '</span><code style="font-size:12px">' + escHtml(cd.file_path || "") + "</code></div>" + lineInfo + (cd.diff ? '<details style="margin-top:8px"><summary>\u67E5\u770B Diff \u6587\u672C</summary><pre class="diff-block" style="max-height:200px;overflow:auto;font-size:11px;margin:4px 0">' + escHtml(cd.diff.slice(0, 3e3)) + "</pre></details>" : "") + "</div>";
    }
    if (!bodyHtml && data.card_data) {
      const specRaw = data.card_data.spec_result || data.card_data.spec || data.card_data.arch_result || "";
      if (specRaw) {
        rawContent = String(specRaw);
        bodyHtml = '<div class="spec-stream-body"><div class="markdown-body">' + renderMarkdown(rawContent) + "</div></div>";
      } else if (data.card_data.context) {
        rawContent = String(data.card_data.context);
        bodyHtml = '<div class="spec-stream-body"><div class="markdown-body">' + renderMarkdown(rawContent) + "</div></div>";
      } else {
        const nonEmptyEntries = typeof data.card_data === "object" && data.card_data !== null ? Object.entries(data.card_data).filter(([, v]) => v !== "" && v !== null && v !== void 0) : [];
        if (nonEmptyEntries.length === 0 && typeof data.card_data === "object") {
          rawContent = "";
          bodyHtml = '<div class="spec-stream-body" style="color:var(--vscode-errorForeground);padding:8px">\u5206\u6790\u672A\u80FD\u751F\u6210\u7ED3\u679C\uFF0C\u8BF7\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u9009\u62E9\u300C\u4FEE\u6539\u300D\u91CD\u8BD5\uFF0C\u6216\u68C0\u67E5\u6A21\u578B\u914D\u7F6E\u3002</div>';
        } else {
          rawContent = typeof data.card_data === "string" ? data.card_data : JSON.stringify(data.card_data, null, 2);
          let tableRows = "";
          if (nonEmptyEntries.length > 0) {
            for (const [k, val] of nonEmptyEntries) {
              const valStr = typeof val === "object" ? JSON.stringify(val) : String(val);
              tableRows += '<tr><td style="color:var(--vscode-descriptionForeground);white-space:nowrap;width:30%">' + escHtml(k) + '</td><td style="font-family:var(--mono);word-break:break-word">' + escHtml(valStr) + "</td></tr>";
            }
          } else {
            tableRows += '<tr><td style="color:var(--vscode-descriptionForeground);width:30%">Data</td><td style="font-family:var(--mono);word-break:break-word">' + escHtml(String(data.card_data)) + "</td></tr>";
          }
          bodyHtml = '<div class="spec-stream-body"><table class="mini-table" style="margin:0"><tbody>' + tableRows + "</tbody></table></div>";
        }
      }
    }
    const savable = (data.card_type === "spec_confirm" || data.card_type === "arch_confirm") && rawContent;
    const saveBtn2 = savable ? '<button class="card-save-btn" data-save="1"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M13.354 4.354l-3.708-3.708A.5.5 0 0 0 9.293.5H2.5A1.5 1.5 0 0 0 1 2v12a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 15 14V5.207a.5.5 0 0 0-.146-.354zM10 2v3H5V2h5zm4 12a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 2 14V2a.5.5 0 0 1 .5-.5H4v3.5A.5.5 0 0 0 4.5 5.5h6a.5.5 0 0 0 .5-.5V1.707L14 4.707V14z"/></svg>\u4FDD\u5B58</button>' : "";
    let actionsHtml = '<div class="card-actions">';
    let hasInput = false;
    let options2 = data.options || [];
    if (options2.length) {
      options2.forEach((opt) => {
        const cls = opt.is_default ? "card-btn primary" : "card-btn";
        actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + "</button>";
        if (opt.needs_input) hasInput = true;
      });
    } else {
      options2 = [
        { action_id: "reject", label: "\u5173\u95ED", is_default: true }
      ];
      actionsHtml += '<button class="card-btn primary" data-action="reject">\u5173\u95ED</button>';
    }
    actionsHtml += "</div>";
    const inputPlaceholder = hasInput ? "\u8F93\u5165\u5907\u6CE8..." : "\u53EF\u9009\u5907\u6CE8\uFF08\u7559\u7A7A\u4F7F\u7528\u9ED8\u8BA4\uFF09...";
    actionsHtml += '<textarea class="confirm-input" placeholder="' + inputPlaceholder + '" rows="2"></textarea>';
    el.innerHTML = '<div class="card-header"><span>' + title + '</span><span style="display:flex;align-items:center">' + saveBtn2 + '<span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div><div class="card-body">' + bodyHtml + actionsHtml + "</div>";
    el.querySelector(".card-header").addEventListener("click", (e) => {
      if (e.target.closest(".card-save-btn")) return;
      el.classList.toggle("collapsed");
    });
    if (savable) {
      el.querySelector(".card-save-btn").addEventListener("click", function(e) {
        e.stopPropagation();
        _vscode2.postMessage({ type: "saveContent", content: rawContent, suggestedName: data.card_type === "spec_confirm" ? "spec.md" : "architecture.md" });
        this.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z"/></svg>\u5DF2\u4FDD\u5B58';
        this.disabled = true;
      });
    }
    const ownerSessionId = sessionId;
    const confirmAction = (action, comment) => {
      _vscode2.postMessage({ type: "confirmResponse", sessionId: ownerSessionId, requestId: data.request_id, action, comment });
      el.querySelectorAll(".card-btn").forEach((b) => {
        b.disabled = true;
      });
      const chosen = el.querySelector('[data-action="' + action + '"]');
      if (chosen) chosen.textContent += " \u2713";
      hideActionBar();
      pendingConfirm = null;
    };
    el.querySelectorAll(".card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.getAttribute("data-action");
        const commentEl = el.querySelector(".confirm-input");
        confirmAction(action, commentEl ? commentEl.value : void 0);
      });
    });
    insertEl(el);
    const confirmInfo = { requestId: data.request_id, el, confirmAction, cardType: data.card_type || "\u786E\u8BA4", options: options2 };
    pendingConfirm = confirmInfo;
    if (!isBackground) {
      showActionBar(data.card_type || "\u786E\u8BA4", options2, data.request_id, confirmAction);
    }
  }
  function renderAgentAskCard(data, sessionId, isBackground) {
    const el = document.createElement("div");
    el.className = "card-container agent-ask-card";
    el.setAttribute("data-request-id", data.request_id || "");
    const contextText = data.card_data && data.card_data.context ? data.card_data.context : "";
    const questions = data.card_data && data.card_data.questions || [];
    const options2 = data.options || [];
    let bodyHtml = "";
    if (contextText) {
      bodyHtml += '<div class="agent-ask-context">' + escHtml(contextText) + "</div>";
    }
    if (questions.length > 0) {
      bodyHtml += '<div class="agent-ask-questions">';
      questions.forEach((q) => {
        bodyHtml += '<div class="agent-ask-question" data-qid="' + escHtml(q.question_id || "") + '">';
        bodyHtml += '<div class="agent-ask-q-prompt">' + escHtml(q.prompt || "") + "</div>";
        bodyHtml += '<div class="agent-ask-q-options">';
        (q.options || []).forEach((opt) => {
          bodyHtml += '<button class="agent-ask-opt" data-qid="' + escHtml(q.question_id || "") + '" data-val="' + escHtml(opt.action_id || opt.label || "") + '">' + escHtml(opt.label || opt.action_id || "") + "</button>";
        });
        bodyHtml += "</div></div>";
      });
      bodyHtml += "</div>";
    }
    let actionsHtml = '<div class="card-actions">';
    if (options2.length) {
      options2.forEach((opt) => {
        const cls = opt.is_default ? "card-btn primary" : "card-btn";
        actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + "</button>";
      });
    } else {
      actionsHtml += '<button class="card-btn primary" data-action="confirm">\u786E\u8BA4</button>';
      actionsHtml += '<button class="card-btn" data-action="skip">\u8DF3\u8FC7</button>';
      options2.push({ action_id: "confirm", label: "\u786E\u8BA4", is_default: true });
      options2.push({ action_id: "skip", label: "\u8DF3\u8FC7" });
    }
    actionsHtml += "</div>";
    actionsHtml += '<textarea class="confirm-input" placeholder="\u8F93\u5165\u81EA\u5B9A\u4E49\u8BF4\u660E..." rows="2"></textarea>';
    el.innerHTML = '<div class="card-body">' + bodyHtml + actionsHtml + "</div>";
    const selectedAnswers = {};
    const inputEl = el.querySelector(".confirm-input");
    const _CUSTOM_KEYS = /* @__PURE__ */ new Set(["custom", "\u81EA\u5B9A\u4E49", "\u81EA\u7531\u8F93\u5165", "\u81EA\u5B9A\u4E49\u914D\u7F6E", "\u81EA\u5B9A\u4E49\u6DF1\u5EA6", "\u81EA\u5B9A\u4E49\u4F4D\u5BBD"]);
    el.querySelectorAll(".agent-ask-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.getAttribute("data-qid");
        el.querySelectorAll('.agent-ask-opt[data-qid="' + qid + '"]').forEach((b) => b.classList.remove("selected"));
        btn.classList.add("selected");
        const val = btn.getAttribute("data-val");
        selectedAnswers[qid] = val;
        if (_CUSTOM_KEYS.has(val) && inputEl) inputEl.classList.add("visible");
      });
    });
    const ownerSessionId = sessionId;
    const confirmAction = (action, comment) => {
      const answersStr = Object.entries(selectedAnswers).map(([k, v]) => k + "=" + v).join(", ");
      const fullComment = [answersStr, comment].filter(Boolean).join("; ");
      _vscode2.postMessage({ type: "confirmResponse", sessionId: ownerSessionId, requestId: data.request_id, action, comment: fullComment });
      el.querySelectorAll(".card-btn, .agent-ask-opt").forEach((b) => {
        b.disabled = true;
      });
      const chosen = el.querySelector('[data-action="' + action + '"]');
      if (chosen) chosen.textContent += " \u2713";
      hideActionBar();
      pendingConfirm = null;
    };
    el.querySelectorAll(".card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.getAttribute("data-action");
        if (_CUSTOM_KEYS.has(action) && inputEl) {
          inputEl.classList.add("visible");
          inputEl.focus();
          return;
        }
        const commentEl = el.querySelector(".confirm-input");
        confirmAction(action, commentEl && commentEl.classList.contains("visible") ? commentEl.value : void 0);
      });
    });
    if (inputEl) {
      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          confirmAction("custom", inputEl.value);
        }
      });
    }
    insertEl(el);
    pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: "agent_ask", options: options2 };
  }
  function renderWorktreeApplyCard(data, sessionId, isBackground) {
    const el = document.createElement("div");
    el.className = "card-container wt-apply-card";
    el.setAttribute("data-request-id", data.request_id || "");
    const cd = data.card_data || {};
    const moduleName = cd.module_name || "module";
    const tracks = cd.tracks || [];
    let bodyHtml = '<div class="wt-apply-header"><span class="wt-apply-module">' + escHtml(moduleName) + '</span><span class="wt-apply-hint">\u5E76\u884C\u751F\u6210\u5B8C\u6210\uFF0C\u8BF7\u5BA1\u6838\u53D8\u66F4\u540E\u9009\u62E9\u5E94\u7528</span></div>';
    tracks.forEach(function(t) {
      const files = t.files || [];
      const addCount = t.additions || 0;
      const delCount = t.deletions || 0;
      const diffText = t.diff_text || "";
      const branchName = t.branch || "";
      bodyHtml += '<div class="wt-apply-track">';
      bodyHtml += '<div class="wt-apply-track-header"><span class="wt-apply-track-name">' + escHtml(t.name || "") + '</span><span class="wt-apply-stat"><span class="wt-stat-add">+' + addCount + '</span><span class="wt-stat-del">-' + delCount + "</span></span></div>";
      if (branchName) {
        bodyHtml += '<div class="wt-apply-branch">\u5206\u652F: <code>' + escHtml(branchName) + "</code></div>";
      }
      if (files.length) {
        bodyHtml += '<div class="wt-apply-files">';
        files.forEach(function(f) {
          const actionIcon = f.action === "A" ? "\uFF0B" : f.action === "D" ? "\uFF0D" : "\u2206";
          const actionCls = f.action === "A" ? "add" : f.action === "D" ? "del" : "mod";
          bodyHtml += '<div class="wt-apply-file ' + actionCls + '"><span class="wt-file-action">' + actionIcon + '</span><a class="file-link wt-file-link" data-path="' + escHtml(f.path) + '" href="#">' + escHtml(f.path) + '</a><span class="wt-file-stat">' + (f.additions ? '<span class="wt-stat-add">+' + f.additions + "</span>" : "") + (f.deletions ? '<span class="wt-stat-del">-' + f.deletions + "</span>" : "") + "</span></div>";
        });
        bodyHtml += "</div>";
      }
      if (diffText) {
        bodyHtml += '<details class="wt-apply-diff-details"><summary>\u67E5\u770B Diff</summary><pre class="wt-apply-diff">' + _colorDiff(diffText) + "</pre></details>";
      }
      bodyHtml += "</div>";
    });
    let actionsHtml = '<div class="card-actions wt-apply-actions">';
    const options2 = data.options || [];
    if (options2.length) {
      options2.forEach(function(opt) {
        const cls = opt.is_default ? "card-btn primary" : opt.action_id === "discard" ? "card-btn danger" : "card-btn";
        actionsHtml += '<button class="' + cls + '" data-action="' + escHtml(opt.action_id) + '">' + escHtml(opt.label || opt.action_id) + "</button>";
      });
    } else {
      actionsHtml += '<button class="card-btn danger" data-action="discard">\u5168\u90E8\u653E\u5F03</button>';
    }
    actionsHtml += "</div>";
    el.innerHTML = '<div class="card-header"><span>Worktree \u5BA1\u6838: ' + escHtml(moduleName) + '</span><span class="toggle-icon">' + CHEVRON_SVG + '</span></div><div class="card-body">' + bodyHtml + actionsHtml + "</div>";
    el.querySelector(".card-header").addEventListener("click", function(e) {
      el.classList.toggle("collapsed");
    });
    el.querySelectorAll(".wt-file-link").forEach(function(link2) {
      link2.addEventListener("click", function(e) {
        e.preventDefault();
        if (_vscode2) {
          _vscode2.postMessage({ type: "openFile", path: link2.dataset.path });
        }
      });
    });
    const ownerSessionId = sessionId;
    const confirmAction = function(action) {
      _vscode2.postMessage({
        type: "confirmResponse",
        sessionId: ownerSessionId,
        requestId: data.request_id,
        action
      });
      el.querySelectorAll(".card-btn").forEach(function(b) {
        b.disabled = true;
      });
      const chosen = el.querySelector('[data-action="' + action + '"]');
      if (chosen) chosen.textContent += " \u2713";
      hideActionBar();
      pendingConfirm = null;
    };
    el.querySelectorAll(".card-btn").forEach(function(btn) {
      btn.addEventListener("click", function() {
        confirmAction(btn.getAttribute("data-action"));
      });
    });
    const effectiveOptions = options2.length ? options2 : [
      { action_id: "discard", label: "\u5168\u90E8\u653E\u5F03", is_default: true }
    ];
    insertEl(el);
    const confirmInfo = { requestId: data.request_id, el, confirmAction, cardType: "Worktree \u5BA1\u6838", options: effectiveOptions };
    pendingConfirm = confirmInfo;
    if (!isBackground) {
      showActionBar("Worktree \u5BA1\u6838", effectiveOptions, data.request_id, confirmAction);
    }
  }
  function _colorDiff(text) {
    return text.split("\n").map(function(line) {
      var safe = escHtml(line);
      if (line.startsWith("+++") || line.startsWith("---")) {
        return '<span class="diff-meta">' + safe + "</span>";
      }
      if (line.startsWith("@@")) {
        return '<span class="diff-hunk">' + safe + "</span>";
      }
      if (line.startsWith("+")) {
        return '<span class="diff-add">' + safe + "</span>";
      }
      if (line.startsWith("-")) {
        return '<span class="diff-del">' + safe + "</span>";
      }
      return safe;
    }).join("\n");
  }
  function _restoreActionBar(info) {
    if (!info || !info.confirmAction) return;
    showActionBar(info.cardType || "\u786E\u8BA4", info.options || [], info.requestId, info.confirmAction);
  }
  function showActionBar(cardType, options2, requestId, confirmFn) {
    actionBarTitle.textContent = "\u5F85\u786E\u8BA4: " + cardType;
    actionBarButtons.innerHTML = "";
    options2.forEach((opt) => {
      const btn = document.createElement("button");
      btn.className = "action-bar-btn" + (opt.is_default ? " primary" : "");
      btn.textContent = opt.label || opt.action_id;
      btn.addEventListener("click", () => confirmFn(opt.action_id));
      actionBarButtons.appendChild(btn);
    });
    actionBar.classList.remove("hidden");
  }
  function hideActionBar() {
    actionBar.classList.add("hidden");
    actionBarButtons.innerHTML = "";
    pendingConfirm = null;
  }
  function renderVerificationStrategyCard(data, sessionId, isBackground) {
    const d = data.card_data || {};
    const el = document.createElement("div");
    el.className = "card-container";
    el.setAttribute("data-request-id", data.request_id || "");
    const complexityLabel = { low: "\u4F4E", medium: "\u4E2D", high: "\u9AD8" }[d.complexity] || d.complexity;
    const recommendedLabel = d.recommended_pattern === "verification_pipeline" ? "\u5B8C\u6574\u9A8C\u8BC1\uFF08pipeline\uFF09" : "\u5FEB\u901F\u9A8C\u8BC1\uFF08sim_flow\uFF09";
    let statsHtml = '<div style="margin:8px 0;font-size:13px;line-height:1.6">';
    statsHtml += "<div><b>RTL \u6A21\u5757\uFF1A</b>" + (d.rtl_stats || "\u672A\u68C0\u6D4B\u5230") + "</div>";
    statsHtml += "<div><b>\u590D\u6742\u5EA6\uFF1A</b>" + complexityLabel + "</div>";
    if (d.has_spec) statsHtml += "<div><b>Spec \u6587\u6863\uFF1A</b>\u5DF2\u68C0\u6D4B\u5230</div>";
    if (d.has_tag_document) statsHtml += "<div><b>\u6807\u7B7E\u6587\u6863\uFF1A</b>\u5DF2\u5B58\u5728</div>";
    if (d.has_testbench) statsHtml += "<div><b>Testbench\uFF1A</b>\u5DF2\u5B58\u5728</div>";
    statsHtml += "</div>";
    let reasonHtml = '<div style="margin:8px 0;padding:8px 12px;border-radius:4px;background:var(--vscode-textBlockQuote-background);font-size:13px"><b>\u63A8\u8350\uFF1A</b>' + recommendedLabel + "<br>" + (d.reason || "") + "</div>";
    el.innerHTML = '<div class="card-header"><span>[H18] \u9A8C\u8BC1\u7B56\u7565\u63A8\u8350</span><span style="display:flex;align-items:center"><span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div><div class="card-body">' + statsHtml + reasonHtml + '<div class="card-actions"><button class="card-btn" data-action="sim_flow">\u5FEB\u901F\u9A8C\u8BC1</button><button class="card-btn primary" data-action="verification_pipeline">\u5B8C\u6574\u9A8C\u8BC1</button><button class="card-btn" data-action="auto">AI \u51B3\u5B9A</button></div></div>';
    el.querySelector(".card-header").addEventListener("click", (e) => {
      el.classList.toggle("collapsed");
    });
    const ownerSessionId = sessionId;
    const confirmAction = (action, comment) => {
      _vscode2.postMessage({ type: "confirmResponse", sessionId: ownerSessionId, requestId: data.request_id, action, comment: comment || "" });
      el.querySelectorAll(".card-btn").forEach((b) => {
        b.disabled = true;
      });
      const chosen = el.querySelector('[data-action="' + action + '"]');
      if (chosen) chosen.textContent += " \u2713";
      hideActionBar();
      pendingConfirm = null;
    };
    el.querySelectorAll(".card-btn").forEach((btn) => {
      btn.addEventListener("click", () => confirmAction(btn.getAttribute("data-action")));
    });
    const options2 = (data.options || []).length > 0 ? data.options : [
      { action_id: "sim_flow", label: "\u5FEB\u901F\u9A8C\u8BC1" },
      { action_id: "verification_pipeline", label: "\u5B8C\u6574\u9A8C\u8BC1", is_default: true },
      { action_id: "auto", label: "AI \u51B3\u5B9A" }
    ];
    insertEl(el);
    pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: "\u9A8C\u8BC1\u7B56\u7565\u63A8\u8350", options: options2 };
    if (!isBackground) {
      showActionBar("\u9A8C\u8BC1\u7B56\u7565\u63A8\u8350", options2, data.request_id, confirmAction);
    }
  }
  function renderVerificationUpgradeCard(data, sessionId, isBackground) {
    const d = data.card_data || {};
    const el = document.createElement("div");
    el.className = "card-container";
    el.setAttribute("data-request-id", data.request_id || "");
    let bodyHtml = '<div style="margin:8px 0;font-size:13px;line-height:1.6">';
    bodyHtml += '<div style="margin-bottom:8px">' + (d.message || "\u4EFF\u771F\u5DF2\u901A\u8FC7\uFF0C\u662F\u5426\u63D0\u5347\u9A8C\u8BC1\u8D28\u91CF\uFF1F") + "</div>";
    if (d.rtl_path) bodyHtml += "<div><b>RTL\uFF1A</b><code>" + escHtml(d.rtl_path) + "</code></div>";
    if (d.tb_path) bodyHtml += "<div><b>TB\uFF1A</b><code>" + escHtml(d.tb_path) + "</code></div>";
    if (d.loops_executed) bodyHtml += "<div><b>\u4EFF\u771F\u8F6E\u6B21\uFF1A</b>" + d.loops_executed + "</div>";
    bodyHtml += "</div>";
    el.innerHTML = '<div class="card-header"><span>[H19] \u9A8C\u8BC1\u5347\u7EA7</span><span style="display:flex;align-items:center"><span class="toggle-icon">' + CHEVRON_SVG + '</span></span></div><div class="card-body">' + bodyHtml + '<div class="card-actions"><button class="card-btn" data-action="pipeline">\u542F\u52A8\u7ED3\u6784\u5316\u9A8C\u8BC1</button><button class="card-btn" data-action="coverage_boost">\u4EC5\u63D0\u5347\u8986\u76D6\u7387</button><button class="card-btn primary" data-action="done">\u5DF2\u8DB3\u591F</button></div></div>';
    el.querySelector(".card-header").addEventListener("click", (e) => {
      el.classList.toggle("collapsed");
    });
    const ownerSessionId = sessionId;
    const confirmAction = (action, comment) => {
      _vscode2.postMessage({ type: "confirmResponse", sessionId: ownerSessionId, requestId: data.request_id, action, comment: comment || "" });
      el.querySelectorAll(".card-btn").forEach((b) => {
        b.disabled = true;
      });
      const chosen = el.querySelector('[data-action="' + action + '"]');
      if (chosen) chosen.textContent += " \u2713";
      hideActionBar();
      pendingConfirm = null;
    };
    el.querySelectorAll(".card-btn").forEach((btn) => {
      btn.addEventListener("click", () => confirmAction(btn.getAttribute("data-action")));
    });
    const options2 = (data.options || []).length > 0 ? data.options : [
      { action_id: "done", label: "\u5DF2\u8DB3\u591F", is_default: true },
      { action_id: "pipeline", label: "\u542F\u52A8\u7ED3\u6784\u5316\u9A8C\u8BC1" },
      { action_id: "coverage_boost", label: "\u4EC5\u63D0\u5347\u8986\u76D6\u7387" }
    ];
    insertEl(el);
    pendingConfirm = { requestId: data.request_id, el, confirmAction, cardType: "\u9A8C\u8BC1\u5347\u7EA7", options: options2 };
    if (!isBackground) {
      showActionBar("\u9A8C\u8BC1\u5347\u7EA7", options2, data.request_id, confirmAction);
    }
  }

  // frontendview/shared/main_panel/modules/contextHud.js
  var CONTEXT_WINDOW_TABLE = [
    // OpenAI
    ["gpt-4.1", 1e6],
    ["gpt-4o-mini", 128e3],
    ["gpt-4o", 128e3],
    ["gpt-4-turbo", 128e3],
    ["gpt-4-32k", 32768],
    ["gpt-4", 8192],
    ["gpt-3.5-turbo-16k", 16385],
    ["gpt-3.5-turbo", 16385],
    ["o1-preview", 128e3],
    ["o1-mini", 128e3],
    ["o1", 2e5],
    ["o3-mini", 2e5],
    ["o3", 2e5],
    // Anthropic
    ["claude-3-7-sonnet", 2e5],
    ["claude-3-5-sonnet", 2e5],
    ["claude-3-5-haiku", 2e5],
    ["claude-3-opus", 2e5],
    ["claude-3-sonnet", 2e5],
    ["claude-3-haiku", 2e5],
    ["claude-2", 1e5],
    ["claude", 2e5],
    // DeepSeek
    ["deepseek-v4-pro", 1e6],
    ["deepseek-v4", 128e3],
    ["deepseek-r1", 65536],
    ["deepseek-v3", 65536],
    ["deepseek-coder", 16384],
    ["deepseek-chat", 65536],
    ["deepseek", 65536],
    // Zhipu GLM
    ["glm-5.1", 2e5],
    ["glm-5", 128e3],
    ["glm-4.5", 128e3],
    ["glm-4-plus", 128e3],
    ["glm-4", 128e3],
    ["glm", 128e3],
    // Google
    ["gemini-2.5-pro", 2e6],
    ["gemini-2.0", 1e6],
    ["gemini-1.5-pro", 2e6],
    ["gemini-1.5-flash", 1e6],
    ["gemini", 1e6],
    // Qwen
    ["qwen2.5-max", 32768],
    ["qwen2.5", 131072],
    ["qwen", 32768]
  ];
  var DEFAULT_CONTEXT_WINDOW = 128e3;
  var BASE_CONTEXT_TOKENS = 0;
  var RING_CIRCUMFERENCE = 2 * Math.PI * 7;
  var PER_MESSAGE_OVERHEAD = 4;
  function lookupContextWindow(model) {
    if (!model || typeof model !== "string") return DEFAULT_CONTEXT_WINDOW;
    const lower = model.toLowerCase();
    for (const [key, size] of CONTEXT_WINDOW_TABLE) {
      if (lower.includes(key)) return size;
    }
    return DEFAULT_CONTEXT_WINDOW;
  }
  function formatTokens(n) {
    if (n == null || !Number.isFinite(n)) return "\u2014";
    if (n < 1e3) return String(n);
    if (n < 1e6) return (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + "K";
    return (n / 1e6).toFixed(1) + "M";
  }
  function estimateTokens(text) {
    if (!text) return 0;
    const s = String(text);
    let asciiChars = 0;
    let cjkChars = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 128) asciiChars++;
      else cjkChars++;
    }
    const asciiTokens = asciiChars / 4;
    const cjkTokens = cjkChars * 1.5;
    return Math.ceil(asciiTokens + cjkTokens);
  }
  var _root = null;
  var _percentEl = null;
  var _tokensEl = null;
  var _ringFillEl = null;
  var _chatInput = null;
  var _bus5 = null;
  var _windowSize = DEFAULT_CONTEXT_WINDOW;
  var _currentModel = null;
  var _calibrationOffset = 0;
  var _renderThrottleId = null;
  function estimateMessageTokens(msg) {
    if (!msg) return 0;
    let n = PER_MESSAGE_OVERHEAD;
    if (msg.role !== "tool" && typeof msg.content === "string") {
      n += estimateTokens(msg.content);
    } else {
      n += estimateTokens(JSON.stringify(msg));
    }
    if (Array.isArray(msg.contextFiles)) {
      for (const f of msg.contextFiles) {
        if (f && typeof f.path === "string") n += estimateTokens(f.path);
        if (f && typeof f.content === "string") n += estimateTokens(f.content);
      }
    }
    return n;
  }
  function estimateHistoryByRole() {
    const sid = getActiveSessionId();
    if (!sid) return { messages: 0, tools: 0 };
    const msgs = getMessages(sid);
    let messages = 0;
    let tools = 0;
    for (const m of msgs) {
      const t = estimateMessageTokens(m);
      if (m && m.role === "tool") tools += t;
      else messages += t;
    }
    return { messages, tools };
  }
  function estimateDraftTokens() {
    if (!_chatInput) return 0;
    const text = _chatInput.innerText || "";
    if (!text.trim()) return 0;
    return estimateTokens(text) + PER_MESSAGE_OVERHEAD;
  }
  function computeUsedTokens() {
    const { messages, tools } = estimateHistoryByRole();
    const base = BASE_CONTEXT_TOKENS;
    const draft_input = estimateDraftTokens();
    const raw = base + messages + tools + draft_input + _calibrationOffset;
    return Math.max(0, Math.round(raw));
  }
  function calibrateFromUsage(usage) {
    if (!usage) return;
    const totalTokens = Number(usage.total_tokens);
    if (!Number.isFinite(totalTokens) || totalTokens <= 0) return;
    const sid = getActiveSessionId();
    const msgs = sid ? getMessages(sid) : [];
    const last = msgs[msgs.length - 1];
    const { messages, tools } = estimateHistoryByRole();
    let preReplyEstimate = BASE_CONTEXT_TOKENS + messages + tools;
    if (last && last.role === "assistant") {
      preReplyEstimate -= estimateMessageTokens(last);
    }
    _calibrationOffset = Math.round(totalTokens - preReplyEstimate);
    render();
  }
  function render() {
    if (!_root) return;
    const used = computeUsedTokens();
    const ratio = _windowSize > 0 ? used / _windowSize : 0;
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    _percentEl.textContent = `${pct}%`;
    _tokensEl.textContent = `${formatTokens(used)} / ${formatTokens(_windowSize)} tokens`;
    const clamped = Math.max(0, Math.min(1, ratio));
    _ringFillEl.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - clamped));
    _root.classList.toggle("danger", clamped > 0.75);
    _root.classList.toggle("warn", clamped >= 0.4 && clamped <= 0.75);
  }
  function scheduleRender() {
    if (_renderThrottleId != null) return;
    _renderThrottleId = requestAnimationFrame(() => {
      _renderThrottleId = null;
      render();
    });
  }
  function init6(deps2) {
    _root = document.getElementById("contextHud");
    _percentEl = document.getElementById("contextHudPercent");
    _tokensEl = document.getElementById("contextHudTokens");
    _ringFillEl = document.getElementById("contextHudRingFill");
    _chatInput = document.getElementById("chatInput");
    if (!_root || !_percentEl || !_tokensEl || !_ringFillEl) return;
    _bus5 = deps2.bus;
    render();
    _bus5.on("initSettings", (msg) => {
      const s = msg && (msg.data || msg);
      if (!s || typeof s.model !== "string") return;
      const newWindow = lookupContextWindow(s.model);
      const modelChanged = s.model !== _currentModel;
      _currentModel = s.model;
      _windowSize = newWindow;
      if (modelChanged) {
        _calibrationOffset = 0;
      }
      render();
    });
    _bus5.on("modelTurnEnd", (msg) => {
      if (msg && msg._isBackground) return;
      const data = msg && msg.data;
      calibrateFromUsage(data && data.usage);
    });
    _bus5.on("subagentEvent", (msg) => {
      if (msg && msg._isBackground) return;
      const data = msg && msg.data;
      if (!data || data.kind !== "model_turn_end") return;
      calibrateFromUsage(data.usage);
    });
    ["ui:userMessage", "toolResult", "chat", "modelOutput", "taskComplete", "taskStopped"].forEach((ev) => {
      _bus5.on(ev, (msg) => {
        if (msg && msg._isBackground) return;
        scheduleRender();
      });
    });
    _bus5.on("ui:sessionSwitched", () => {
      _calibrationOffset = 0;
      render();
    });
    if (_chatInput) {
      _chatInput.addEventListener("input", scheduleRender);
      _chatInput.addEventListener("keyup", scheduleRender);
    }
  }

  // frontendview/shared/main_panel/modules/execPanel.js
  var _bus6;
  var _vscode3;
  var execStrip;
  var execText;
  var execTodoSection;
  var execTodoHeader;
  var execTodoSummary;
  var execTodoBody;
  var execFilesSection;
  var execFilesHeader;
  var execFilesSummary;
  var execFilesBody;
  var execFilesReviewBtn;
  var execFilesUndoBtn;
  var execFilesShowMore;
  var taskStartedAt = 0;
  var taskElapsedMs = 0;
  var execTimerHandle = 0;
  var currentToolName = "";
  var fileChangesData = [];
  var _filesExpanded = false;
  var _todoFrozen = false;
  var _snapshotEmitted = false;
  var _isPaused = false;
  var MAX_FILES_VISIBLE = 8;
  var FILE_ICON_MAP = {
    sv: "SV",
    v: "V",
    vh: "V",
    vhd: "V",
    md: "M",
    txt: "T",
    ts: "TS",
    tsx: "TX",
    js: "JS",
    jsx: "JX",
    py: "PY",
    css: "#",
    scss: "#",
    html: "<>",
    json: "{}",
    yaml: "Y",
    yml: "Y",
    sh: "$",
    bash: "$",
    zsh: "$",
    hex: "HX",
    bin: "BN",
    f: "F",
    tcl: "TC",
    c: "C",
    cpp: "C+",
    h: "H",
    hpp: "H",
    go: "GO",
    rs: "RS",
    java: "JA",
    xml: "<>",
    toml: "TM",
    ini: "IN",
    cfg: "CF",
    log: "LG",
    csv: "CS",
    sql: "SQ"
  };
  function _fileIconClass(filename) {
    const dot = filename.lastIndexOf(".");
    const ext = dot > 0 ? filename.substring(dot + 1).toLowerCase() : "";
    return FILE_ICON_MAP[ext] ? "ficon-" + ext : "ficon-default";
  }
  function _fileIconLabel(filename) {
    const dot = filename.lastIndexOf(".");
    const ext = dot > 0 ? filename.substring(dot + 1).toLowerCase() : "";
    return FILE_ICON_MAP[ext] || ext.substring(0, 2).toUpperCase() || "?";
  }
  function _basename(filepath) {
    const slash = filepath.lastIndexOf("/");
    return slash >= 0 ? filepath.substring(slash + 1) : filepath;
  }
  function init7(deps2) {
    _bus6 = deps2.bus;
    _vscode3 = deps2.vscode;
    execStrip = document.getElementById("executionStrip");
    execText = document.getElementById("execText");
    execTodoSection = document.getElementById("execTodoSection");
    execTodoHeader = document.getElementById("execTodoHeader");
    execTodoSummary = document.getElementById("execTodoSummary");
    execTodoBody = document.getElementById("execTodoBody");
    execFilesSection = document.getElementById("execFilesSection");
    execFilesHeader = document.getElementById("execFilesHeader");
    execFilesSummary = document.getElementById("execFilesSummary");
    execFilesBody = document.getElementById("execFilesBody");
    execFilesReviewBtn = document.getElementById("execFilesReviewBtn");
    execFilesUndoBtn = document.getElementById("execFilesUndoBtn");
    execFilesShowMore = document.getElementById("execFilesShowMore");
    const execFilesClearBtn = document.getElementById("execFilesClearBtn");
    if (execTodoHeader) execTodoHeader.addEventListener("click", () => execStrip.classList.toggle("todo-collapsed"));
    if (execFilesHeader) execFilesHeader.addEventListener("click", () => execStrip.classList.toggle("files-collapsed"));
    if (execFilesShowMore) {
      execFilesShowMore.addEventListener("click", (e) => {
        e.stopPropagation();
        _filesExpanded = true;
        renderFileChangesFromData(fileChangesData);
      });
    }
    if (execFilesReviewBtn) {
      execFilesReviewBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        fileChangesData.forEach((f) => _vscode3.postMessage({ type: "openGitDiff", path: f.path }));
      });
    }
    if (execFilesUndoBtn) {
      execFilesUndoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!fileChangesData.length) return;
        _vscode3.postMessage({ type: "undoAllFileChanges", sessionId: getActiveSessionId() });
      });
    }
    if (execFilesClearBtn) {
      execFilesClearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!fileChangesData.length) return;
        _vscode3.postMessage({ type: "clearFileChanges", sessionId: getActiveSessionId() });
      });
    }
    _bus6.on("taskStarted", (msg) => {
      _todoFrozen = false;
      _snapshotEmitted = false;
      _isPaused = false;
      if (!msg._isBackground) {
        execFilesSection.classList.add("hidden");
        renderTodosFromData([]);
        showExecStrip();
      }
      const sid = msg.sessionId || getActiveSessionId();
      const s = sid ? getSession(sid) : null;
      if (s) s.todoData = [];
    });
    _bus6.on("taskStopped", (msg) => {
      if (!msg._isBackground) {
        emitTodoSnapshot(true);
        completeExecStrip("stopped");
      }
    });
    _bus6.on("taskComplete", (msg) => {
      if (!msg._isBackground) {
        const tc = msg.data || msg;
        const isErr = tc.status === "error";
        const isPaused = tc.paused === true;
        if (isPaused) {
          _todoFrozen = true;
          _isPaused = true;
          const sid = msg.sessionId || getActiveSessionId();
          const s = sid ? getSession(sid) : null;
          if (s) s._isPaused = true;
          completeExecStrip("paused");
        } else {
          emitTodoSnapshot(false);
          completeExecStrip(isErr ? "error" : "done");
        }
      }
    });
    _bus6.on("todo", (msg) => {
      if (_todoFrozen) return;
      const sid = msg.sessionId;
      const s = sid ? getSession(sid) : null;
      const todos = msg.data && msg.data.todos || msg.todos || [];
      if (s) s.todoData = todos;
      if (!msg._isBackground) renderTodosFromData(todos);
    });
    _bus6.on("fileChanges", (msg) => {
      const sid = msg.sessionId;
      const s = sid ? getSession(sid) : null;
      const files = msg.data && msg.data.files || [];
      if (s) s.fileChangesData = files;
      if (!msg._isBackground) renderFileChangesFromData(files);
    });
    _bus6.on("status", (msg) => {
      const d = msg.data || msg;
      if (d.tool_name) {
        currentToolName = d.tool_name;
        if (!msg._isBackground) updateExecText();
      }
    });
    _bus6.on("ui:toolNameChanged", (data) => {
      currentToolName = data.name || "";
      updateExecText();
    });
    _bus6.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.taskStartedAt = taskStartedAt;
      s.taskElapsedMs = taskElapsedMs;
      s.currentToolName = currentToolName;
      s.fileChangesData = fileChangesData;
      s._filesExpanded = _filesExpanded;
    });
    _bus6.on("session:load", ({ session: s }) => {
      if (!s) return;
      taskStartedAt = s.taskStartedAt || 0;
      taskElapsedMs = s.taskElapsedMs || 0;
      currentToolName = s.currentToolName || "";
      fileChangesData = s.fileChangesData || [];
      _filesExpanded = s._filesExpanded || false;
      _todoFrozen = false;
      _snapshotEmitted = false;
    });
    _bus6.on("ui:sessionSwitched", (data) => {
      const s = data.session;
      if (!s) return;
      applyExecUI(s);
      renderTodosFromData(s.todoData || []);
      renderFileChangesFromData(s.fileChangesData || []);
    });
    _bus6.on("ui:clearSession", () => {
      hideExecStrip();
      fileChangesData = [];
      _filesExpanded = false;
      _todoFrozen = false;
      _snapshotEmitted = false;
      _isPaused = false;
    });
  }
  function applyExecUI(s) {
    if (s.isRunning) {
      execStrip.classList.remove("hidden", "done", "error");
      execStrip.classList.add("active");
      taskStartedAt = s.taskStartedAt || Date.now();
      startExecTimer();
      updateExecText();
    } else if (s._isPaused) {
      execStrip.classList.remove("hidden", "active", "error");
      execStrip.classList.add("done");
      execText.textContent = "\u5DF2\u6682\u505C \u2014 \u53EF\u5728\u5BF9\u8BDD\u6846\u8F93\u5165\u7EE7\u7EED";
      _isPaused = true;
      _todoFrozen = true;
      stopExecTimer();
    } else if (s.status === "completed") {
      execStrip.classList.remove("hidden", "active", "error");
      execStrip.classList.add("done");
      const savedElapsed = s.taskElapsedMs || (s.taskStartedAt ? Date.now() - s.taskStartedAt : 0);
      execText.textContent = "\u6267\u884C\u5B8C\u6210  \u8017\u65F6 " + fmtElapsed(savedElapsed);
      stopExecTimer();
    } else if (s.status === "error") {
      execStrip.classList.remove("hidden", "active", "done");
      execStrip.classList.add("error");
      const savedElapsed = s.taskElapsedMs || 0;
      execText.textContent = "\u6267\u884C\u51FA\u9519" + (savedElapsed ? "  \u8017\u65F6 " + fmtElapsed(savedElapsed) : "");
      stopExecTimer();
    } else {
      execStrip.classList.add("hidden");
      execStrip.classList.remove("active", "done", "error");
      stopExecTimer();
    }
  }
  function showExecStrip() {
    execStrip.classList.remove("hidden", "done", "error");
    execStrip.classList.add("active");
    taskStartedAt = Date.now();
    startExecTimer();
  }
  function hideExecStrip() {
    execStrip.classList.add("hidden");
    execStrip.classList.remove("active", "done", "error");
    stopExecTimer();
  }
  function startExecTimer() {
    stopExecTimer();
    execTimerHandle = setInterval(() => updateExecText(), 1200);
  }
  function stopExecTimer() {
    if (execTimerHandle) {
      clearInterval(execTimerHandle);
      execTimerHandle = 0;
    }
  }
  function updateExecText() {
    const elapsed = fmtElapsed(Date.now() - taskStartedAt);
    let parts = "\u6267\u884C\u4E2D  \u5DF2\u8017\u65F6 " + elapsed;
    if (currentToolName) parts += " \xB7 \u6B63\u5728\u8C03\u7528 " + currentToolName;
    execText.textContent = parts;
  }
  function emitTodoSnapshot(wasCancelled) {
    if (_snapshotEmitted) return;
    _snapshotEmitted = true;
    _todoFrozen = true;
    const sid = getActiveSessionId();
    const s = sid ? getSession(sid) : null;
    const todos = s ? s.todoData || [] : [];
    if (todos.length > 0) {
      _bus6.emit("ui:todoSnapshot", { todos: [...todos], wasCancelled });
    }
    renderTodosFromData([]);
    if (s) s.todoData = [];
  }
  function completeExecStrip(status) {
    stopExecTimer();
    taskElapsedMs = taskStartedAt ? Date.now() - taskStartedAt : 0;
    if (status === "paused") {
      execStrip.classList.remove("active");
      execStrip.classList.add("done");
      execText.textContent = "\u5DF2\u6682\u505C \u2014 \u53EF\u5728\u5BF9\u8BDD\u6846\u8F93\u5165\u7EE7\u7EED  \u8017\u65F6 " + fmtElapsed(taskElapsedMs);
      return;
    }
    execStrip.classList.remove("active");
    execStrip.classList.add(status === "error" ? "error" : "done");
    execText.textContent = (status === "error" ? "\u6267\u884C\u51FA\u9519" : status === "stopped" ? "\u5DF2\u505C\u6B62" : "\u6267\u884C\u5B8C\u6210") + "  \u8017\u65F6 " + fmtElapsed(taskElapsedMs);
  }
  function renderTodosFromData(todos) {
    if (!execTodoSection) return;
    if (!todos || !todos.length) {
      execTodoSection.classList.add("hidden");
      return;
    }
    execStrip.classList.remove("hidden");
    execTodoSection.classList.remove("hidden");
    let done = 0;
    let html2 = "";
    todos.forEach((t) => {
      const st = t.status || t.task_status || "pending";
      const label = t.content || t.task_des || t.id || t.task_id || "";
      const isDone = st === "completed" || st === "cancelled" || st === "done";
      const isCurrent = st === "in_progress";
      if (isDone) done++;
      const cls = isDone ? "done" : isCurrent ? "current" : "";
      const icon = isDone ? "\u2713" : isCurrent ? "\u25B6" : "\u25CB";
      html2 += '<div class="todo-strip-item ' + cls + '"><span class="todo-icon">' + icon + '</span><span class="todo-strip-item-text">' + escHtml(label) + "</span></div>";
    });
    execTodoBody.innerHTML = html2;
    execTodoSummary.textContent = done + " / " + todos.length + " To-dos";
  }
  function renderFileChangesFromData(files) {
    fileChangesData = files || [];
    if (!execFilesSection) return;
    if (!fileChangesData.length) {
      execFilesSection.classList.add("hidden");
      return;
    }
    execStrip.classList.remove("hidden");
    execFilesSection.classList.remove("hidden");
    if (execFilesSummary) execFilesSummary.textContent = fileChangesData.length + " Files";
    const visibleFiles = _filesExpanded ? fileChangesData : fileChangesData.slice(0, MAX_FILES_VISIBLE);
    let html2 = "";
    visibleFiles.forEach((f) => {
      const name = _basename(f.path);
      const iconCls = _fileIconClass(name);
      const iconLbl = _fileIconLabel(name);
      const badge = f.action === "created" ? "U" : "M";
      const badgeCls = f.action === "created" ? "badge-created" : "badge-modified";
      let statsHtml = '<span class="stat-add">+' + f.additions + "</span>";
      if (f.deletions > 0) statsHtml += '<span class="stat-del">-' + f.deletions + "</span>";
      html2 += '<div class="file-changes-item" data-path="' + escHtml(f.path) + '"><span class="file-changes-icon ' + iconCls + '">' + iconLbl + '</span><span class="file-changes-badge ' + badgeCls + '">' + badge + '</span><span class="file-changes-name" title="' + escHtml(f.path) + '">' + escHtml(name) + '</span><span class="file-changes-stats">' + statsHtml + "</span></div>";
    });
    if (execFilesBody) execFilesBody.innerHTML = html2;
    if (execFilesShowMore) {
      if (fileChangesData.length > MAX_FILES_VISIBLE && !_filesExpanded) {
        execFilesShowMore.classList.remove("hidden");
        execFilesShowMore.textContent = "Show " + (fileChangesData.length - MAX_FILES_VISIBLE) + " more";
      } else {
        execFilesShowMore.classList.add("hidden");
      }
    }
    if (execFilesBody) {
      execFilesBody.querySelectorAll(".file-changes-item").forEach((el) => {
        el.addEventListener("click", () => {
          const p = el.getAttribute("data-path");
          if (p) _vscode3.postMessage({ type: "openGitDiff", path: p });
        });
      });
    }
  }

  // frontendview/shared/main_panel/modules/mention.js
  var _bus7;
  var _host2;
  var chatInput;
  var dropdown;
  var activeIndex = -1;
  var items = [];
  var mentionQuery = "";
  var mentionAnchorNode = null;
  var mentionAnchorOffset = 0;
  var isOpen = false;
  var MAX_REFS = 5;
  var ICON_FILE = "\u{1F4C4}";
  var ICON_FOLDER = "\u{1F4C1}";
  var ICON_SNIPPET = "\u2702\uFE0F";
  function init8(deps2) {
    _bus7 = deps2.bus;
    _host2 = deps2.host;
    chatInput = document.getElementById("chatInput");
    dropdown = document.getElementById("mentionDropdown");
    chatInput.addEventListener("input", onInput);
    chatInput.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onDocumentClick);
    _bus7.on("fileSearchResults", (msg) => {
      const data = msg.data || msg;
      items = data.items || [];
      renderDropdown();
    });
    _bus7.on("addCodeSelection", (msg) => {
      const data = msg.data || msg;
      insertSnippetChip(data);
    });
  }
  function getTotalRefCount() {
    return chatInput.querySelectorAll(".mention-chip").length;
  }
  function getExistingPaths() {
    const paths = /* @__PURE__ */ new Set();
    chatInput.querySelectorAll(".mention-chip").forEach((c) => {
      if (c.dataset.type === "snippet" && c.dataset.start) {
        paths.add(`${c.dataset.path}:${c.dataset.start}-${c.dataset.end}`);
      } else {
        paths.add(c.dataset.path);
      }
    });
    return paths;
  }
  function onInput() {
    deselectAllChips();
    const sel = window.getSelection();
    if (!sel.rangeCount) {
      close();
      return;
    }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) {
      close();
      return;
    }
    const text = node.textContent;
    const offset = range.startOffset;
    const before = text.slice(0, offset);
    const match = before.match(/(^|[\s\n])@([^\s]*)$/);
    if (!match) {
      close();
      return;
    }
    mentionQuery = match[2];
    mentionAnchorNode = node;
    mentionAnchorOffset = offset - match[0].length + match[1].length;
    _host2.send("searchFiles", { query: mentionQuery });
    isOpen = true;
    activeIndex = 0;
  }
  function onKeyDown(e) {
    if (handleChipBackspace(e)) return;
    if (!isOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, items.length - 1);
      renderDropdown();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      renderDropdown();
    } else if (e.key === "Enter" && isOpen && items.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      selectItem(activeIndex);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab" && isOpen && items.length > 0) {
      e.preventDefault();
      selectItem(activeIndex);
    }
  }
  function handleChipBackspace(e) {
    if (e.key !== "Backspace") {
      deselectAllChips();
      return false;
    }
    const selectedChip = chatInput.querySelector(".mention-chip.selected");
    if (selectedChip) {
      e.preventDefault();
      _removeChipAndAdjacentSpacer(selectedChip);
      _normalizeInputDom();
      return true;
    }
    const sel = window.getSelection();
    if (!sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    if (!range.collapsed) return false;
    const node = range.startContainer;
    const offset = range.startOffset;
    let prevNode = null;
    if (node.nodeType === Node.TEXT_NODE && offset === 0) {
      prevNode = node.previousSibling;
    } else if (node === chatInput && offset > 0) {
      prevNode = chatInput.childNodes[offset - 1];
    }
    if (_isSpacerNode(prevNode) && prevNode.previousSibling?.classList?.contains("mention-chip")) {
      prevNode = prevNode.previousSibling;
    }
    if (prevNode && prevNode.classList?.contains("mention-chip")) {
      e.preventDefault();
      deselectAllChips();
      prevNode.classList.add("selected");
      return true;
    }
    return false;
  }
  function deselectAllChips() {
    chatInput.querySelectorAll(".mention-chip.selected").forEach((c) => c.classList.remove("selected"));
  }
  function _isSpacerNode(node) {
    return !!node && node.nodeType === Node.TEXT_NODE && (node.textContent === "\xA0" || node.textContent === " ");
  }
  function _removeChipAndAdjacentSpacer(chip) {
    const sel = window.getSelection();
    const parent = chip.parentNode;
    const prev = chip.previousSibling;
    const next = chip.nextSibling;
    if (_isSpacerNode(next)) {
      next.remove();
    } else if (_isSpacerNode(prev)) {
      prev.remove();
    }
    const anchor = chip.previousSibling;
    chip.remove();
    if (!sel) return;
    const range = document.createRange();
    if (anchor && anchor.nodeType === Node.TEXT_NODE) {
      range.setStart(anchor, anchor.textContent.length);
    } else if (parent) {
      range.setStart(parent, parent.childNodes.length);
    } else {
      range.setStart(chatInput, chatInput.childNodes.length);
    }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  function _normalizeInputDom() {
    chatInput.normalize();
    if (chatInput.childNodes.length === 0) return;
    const last = chatInput.lastChild;
    if (last.nodeType === Node.TEXT_NODE && last.textContent === "\xA0") {
      last.textContent = "";
    }
  }
  function selectItem(idx) {
    if (idx < 0 || idx >= items.length) return;
    const item = items[idx];
    if (getTotalRefCount() >= MAX_REFS) {
      showLimitToast();
      close();
      return;
    }
    if (getExistingPaths().has(item.path)) {
      close();
      cleanMentionText();
      return;
    }
    insertChip(item);
    close();
  }
  function insertChip(item) {
    const chip = _buildChip({
      path: item.path,
      type: item.type,
      name: item.name,
      icon: item.type === "folder" ? ICON_FOLDER : ICON_FILE
    });
    cleanMentionText();
    const sel = window.getSelection();
    const range = document.createRange();
    if (mentionAnchorNode && mentionAnchorNode.parentNode) {
      range.setStart(mentionAnchorNode, mentionAnchorOffset);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const currentRange = sel.getRangeAt(0);
    currentRange.insertNode(chip);
    const spacer = document.createTextNode("\xA0");
    chip.after(spacer);
    range.setStartAfter(spacer);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    chatInput.focus();
  }
  function insertSnippetChip(data) {
    if (getTotalRefCount() >= MAX_REFS) {
      showLimitToast();
      return;
    }
    const dedupKey = data.startLine ? `${data.path}:${data.startLine}-${data.endLine}` : data.path;
    if (getExistingPaths().has(dedupKey)) return;
    const isSnippet = data.type === "snippet" && data.startLine;
    const label = isSnippet ? `${data.name}:${data.startLine}-${data.endLine}` : data.name;
    const chipData = {
      path: data.path,
      type: data.type || "snippet",
      name: label,
      icon: isSnippet ? ICON_SNIPPET : ICON_FILE
    };
    if (data.startLine) chipData.start = String(data.startLine);
    if (data.endLine) chipData.end = String(data.endLine);
    if (data.languageId) chipData.lang = data.languageId;
    if (data.content) chipData.content = data.content;
    const chip = _buildChip(chipData);
    const sel = window.getSelection();
    const range = document.createRange();
    chatInput.focus();
    if (chatInput.lastChild) {
      range.setStartAfter(chatInput.lastChild);
    } else {
      range.setStart(chatInput, 0);
    }
    range.collapse(true);
    range.insertNode(chip);
    const spacer = document.createTextNode("\xA0");
    chip.after(spacer);
    range.setStartAfter(spacer);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  function _buildChip({ path, type, name, icon, start, end, lang, content }) {
    const chip = document.createElement("span");
    chip.className = "mention-chip";
    chip.contentEditable = "false";
    chip.dataset.path = path;
    chip.dataset.type = type;
    chip.title = path;
    if (start) chip.dataset.start = start;
    if (end) chip.dataset.end = end;
    if (lang) chip.dataset.lang = lang;
    if (content) chip.dataset.content = content;
    const iconEl = document.createElement("span");
    iconEl.className = "chip-icon";
    iconEl.textContent = icon;
    const nameEl = document.createElement("span");
    nameEl.className = "chip-name";
    nameEl.textContent = name;
    chip.appendChild(iconEl);
    chip.appendChild(nameEl);
    return chip;
  }
  function cleanMentionText() {
    if (!mentionAnchorNode || !mentionAnchorNode.parentNode) return;
    const text = mentionAnchorNode.textContent;
    const atStart = mentionAnchorOffset;
    const sel = window.getSelection();
    let cursorOffset = sel.rangeCount ? sel.getRangeAt(0).startOffset : text.length;
    if (sel.getRangeAt(0).startContainer !== mentionAnchorNode) {
      cursorOffset = text.length;
    }
    const before = text.slice(0, atStart);
    const after = text.slice(cursorOffset);
    mentionAnchorNode.textContent = before + after;
    try {
      const range = document.createRange();
      range.setStart(mentionAnchorNode, before.length);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {
    }
  }
  function renderDropdown() {
    if (items.length === 0) {
      dropdown.innerHTML = '<div class="mention-dropdown-empty">\u65E0\u5339\u914D\u6587\u4EF6</div>';
      dropdown.classList.remove("hidden");
      return;
    }
    let html2 = '<div class="mention-dropdown-header">\u6587\u4EF6\u4E0E\u6587\u4EF6\u5939</div>';
    items.forEach((item, i) => {
      const cls = i === activeIndex ? "mention-dropdown-item active" : "mention-dropdown-item";
      const icon = item.type === "folder" ? ICON_FOLDER : ICON_FILE;
      const dir = item.dir || "";
      html2 += `<div class="${cls}" data-idx="${i}"><span class="mention-item-icon">${icon}</span><span class="mention-item-name">${escHtml2(item.name)}</span>` + (dir ? `<span class="mention-item-path">${escHtml2(dir)}</span>` : "") + `</div>`;
    });
    dropdown.innerHTML = html2;
    dropdown.classList.remove("hidden");
    dropdown.querySelectorAll(".mention-dropdown-item").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        e.preventDefault();
        selectItem(parseInt(el.dataset.idx, 10));
      });
      el.addEventListener("mouseenter", () => {
        activeIndex = parseInt(el.dataset.idx, 10);
        dropdown.querySelectorAll(".mention-dropdown-item").forEach(
          (d, i) => d.classList.toggle("active", i === activeIndex)
        );
      });
    });
    const activeEl = dropdown.querySelector(".mention-dropdown-item.active");
    if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
  }
  function showLimitToast() {
    const toast = document.createElement("div");
    toast.className = "mention-limit-toast";
    toast.textContent = `\u6700\u591A\u5F15\u7528 ${MAX_REFS} \u4E2A\u6587\u4EF6`;
    const wrapper = chatInput.closest(".input-area-wrapper");
    wrapper.appendChild(toast);
    setTimeout(() => toast.remove(), 2e3);
  }
  function close() {
    isOpen = false;
    activeIndex = -1;
    items = [];
    dropdown.classList.add("hidden");
    dropdown.innerHTML = "";
  }
  function onDocumentClick(e) {
    if (!isOpen) return;
    if (!dropdown.contains(e.target) && !chatInput.contains(e.target)) {
      close();
    }
  }
  function isDropdownOpen() {
    return isOpen;
  }
  function serializeInput() {
    const contextFiles = [];
    const queryParts = [];
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        queryParts.push(node.textContent);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.classList?.contains("mention-chip")) {
          const p = node.dataset.path;
          const t = node.dataset.type || "file";
          const entry = { path: p, type: t };
          if (t === "snippet" && node.dataset.start) {
            entry.startLine = parseInt(node.dataset.start, 10);
            entry.endLine = parseInt(node.dataset.end, 10);
            if (node.dataset.lang) entry.languageId = node.dataset.lang;
            if (node.dataset.content) entry.content = node.dataset.content;
            queryParts.push(`[snippet:${p}:L${entry.startLine}-${entry.endLine}]`);
          } else {
            queryParts.push(`[${t}:${p}]`);
          }
          contextFiles.push(entry);
        } else if (node.tagName === "BR") {
          queryParts.push("\n");
        } else if (node.tagName === "DIV" || node.tagName === "P") {
          if (queryParts.length > 0 && queryParts[queryParts.length - 1] !== "\n") {
            queryParts.push("\n");
          }
          for (const child of node.childNodes) walk(child);
        } else {
          for (const child of node.childNodes) walk(child);
        }
      }
    }
    for (const child of chatInput.childNodes) walk(child);
    return {
      query: queryParts.join("").trim(),
      contextFiles
    };
  }
  function clearInput() {
    chatInput.innerHTML = "";
    chatInput.style.height = "auto";
  }
  function loadRecallContent(text, contextFiles) {
    const TOKEN_RE = /\[(file|folder|snippet):([^\]]+)\]/g;
    const ctxMap = /* @__PURE__ */ new Map();
    if (Array.isArray(contextFiles)) {
      for (const cf of contextFiles) {
        const cfType = cf.type || "file";
        const key = cfType === "snippet" && cf.startLine ? `snippet:${cf.path}:${cf.startLine}-${cf.endLine}` : `${cfType}:${cf.path}`;
        ctxMap.set(key, cf);
      }
    }
    chatInput.innerHTML = "";
    const src = text || "";
    let lastIdx = 0;
    let m;
    while ((m = TOKEN_RE.exec(src)) !== null) {
      if (m.index > lastIdx) {
        chatInput.appendChild(document.createTextNode(src.slice(lastIdx, m.index)));
      }
      const type = m[1];
      const rest = m[2];
      let path = rest, startLine, endLine;
      if (type === "snippet") {
        const sm = rest.match(/^(.+):L(\d+)-(\d+)$/);
        if (sm) {
          path = sm[1];
          startLine = parseInt(sm[2], 10);
          endLine = parseInt(sm[3], 10);
        }
      }
      const key = type === "snippet" && startLine ? `snippet:${path}:${startLine}-${endLine}` : `${type}:${path}`;
      const cf = ctxMap.get(key) || {};
      const base = path.split("/").pop() || path;
      const chip = _buildChip({
        path,
        type,
        name: type === "snippet" && startLine ? `${base}:${startLine}-${endLine}` : base,
        icon: type === "folder" ? ICON_FOLDER : type === "snippet" ? ICON_SNIPPET : ICON_FILE,
        start: startLine ? String(startLine) : void 0,
        end: endLine ? String(endLine) : void 0,
        lang: cf.languageId,
        content: cf.content
      });
      chatInput.appendChild(chip);
      chatInput.appendChild(document.createTextNode("\xA0"));
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < src.length) {
      chatInput.appendChild(document.createTextNode(src.slice(lastIdx)));
    }
    const range = document.createRange();
    range.selectNodeContents(chatInput);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    chatInput.style.height = "auto";
    chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + "px";
  }
  function escHtml2(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  // frontendview/shared/main_panel/modules/modeSelector.js
  var _bus8;
  var currentMode = "agent";
  var modeSelectorBtn;
  var modeSelectorLabel;
  var modeDropdown;
  function init9(deps2) {
    _bus8 = deps2.bus;
    modeSelectorBtn = document.getElementById("modeSelectorBtn");
    modeSelectorLabel = document.getElementById("modeSelectorLabel");
    modeDropdown = document.getElementById("modeDropdown");
    modeSelectorBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      modeDropdown.classList.toggle("hidden");
    });
    modeDropdown.querySelectorAll(".mode-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const mode = opt.dataset.mode;
        setMode(mode);
        modeDropdown.classList.add("hidden");
      });
    });
    document.addEventListener("click", () => {
      modeDropdown.classList.add("hidden");
    });
    _bus8.on("session:save", ({ session: s }) => {
      if (s) s.currentMode = currentMode;
    });
    _bus8.on("session:load", ({ session: s }) => {
      if (s && s.currentMode) setMode(s.currentMode, true);
    });
    _bus8.on("ui:sessionSwitched", ({ session: s }) => {
      if (s) setMode(s.currentMode || "agent", true);
    });
  }
  function getMode() {
    return currentMode;
  }
  function setMode(mode, silent) {
    currentMode = mode;
    modeSelectorLabel.textContent = mode === "spec" ? "Spec" : "Agent";
    modeDropdown.querySelectorAll(".mode-option").forEach((opt) => {
      opt.classList.toggle("selected", opt.dataset.mode === mode);
    });
    const chatInput3 = document.getElementById("chatInput");
    if (chatInput3) {
      chatInput3.setAttribute(
        "data-placeholder",
        mode === "spec" ? "\u63CF\u8FF0\u8BBE\u8BA1\u9700\u6C42\uFF0CAI \u5C06\u751F\u6210 Spec \u65B9\u6848 (Enter \u53D1\u9001)" : "\u8F93\u5165\u9700\u6C42\u6216\u63D0\u95EE\uFF0C@ \u5F15\u7528\u6587\u4EF6 (Enter \u53D1\u9001, Shift+Enter \u6362\u884C)"
      );
    }
    if (!silent) _bus8.emit("ui:modeChanged", { mode });
  }

  // frontendview/shared/main_panel/modules/input.js
  var _bus9;
  var _host3;
  var _vscode4;
  var chatInput2;
  var btnAction;
  var isRunning = false;
  var historyIndex = -1;
  var savedDraftHTML = null;
  var BUILTIN_COMMANDS = [
    { name: "resume", description: "\u6062\u590D\u5386\u53F2\u4EFB\u52A1\u4F1A\u8BDD\uFF08\u76F4\u63A5\u8F93\u5165 /resume \u5F39\u51FA\u5386\u53F2\u5217\u8868\uFF0C\u6216 /resume <trace_id> \u76F4\u63A5\u590D\u539F\uFF09" }
  ];
  var slashItems = [...BUILTIN_COMMANDS];
  var slashQuery = "";
  var slashAnchorNode = null;
  var slashAnchorOffset = 0;
  var slashActiveIndex = -1;
  var isSlashOpen = false;
  var slashDropdown = document.getElementById("slashCommandDropdown");
  function setRunningUI(running) {
    isRunning = running;
    btnAction.classList.toggle("running", running);
    btnAction.title = running ? "\u505C\u6B62\u4EFB\u52A1" : "\u53D1\u9001 (Enter)";
  }
  function init10(deps2) {
    _bus9 = deps2.bus;
    _host3 = deps2.host;
    _vscode4 = deps2.vscode;
    chatInput2 = document.getElementById("chatInput");
    btnAction = document.getElementById("btnAction");
    btnAction.addEventListener("click", () => {
      if (isRunning) {
        _host3.send("stop", { sessionId: getActiveSessionId() });
      } else {
        sendTask();
      }
    });
    chatInput2.addEventListener("keydown", (e) => {
      if (isDropdownOpen()) return;
      if (isSlashOpen) {
        _onSlashKeyDown(e);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendTask();
        return;
      }
      if (e.isComposing) return;
      if (e.key === "ArrowUp") {
        const sid = getActiveSessionId();
        if (!sid) return;
        const history = getUserHistoryDesc(sid);
        if (history.length === 0) return;
        if (historyIndex === -1) {
          if (!isInputEmpty()) return;
          savedDraftHTML = chatInput2.innerHTML;
          historyIndex = 0;
          e.preventDefault();
          loadHistoryAt(history, 0);
        } else if (historyIndex < history.length - 1) {
          historyIndex++;
          e.preventDefault();
          loadHistoryAt(history, historyIndex);
        } else {
          e.preventDefault();
        }
        return;
      }
      if (e.key === "ArrowDown") {
        if (historyIndex === -1) return;
        const sid = getActiveSessionId();
        const history = sid ? getUserHistoryDesc(sid) : [];
        if (historyIndex > 0) {
          historyIndex--;
          e.preventDefault();
          loadHistoryAt(history, historyIndex);
        } else {
          historyIndex = -1;
          e.preventDefault();
          restoreDraft();
        }
        return;
      }
    });
    chatInput2.addEventListener("input", function() {
      this.style.height = "auto";
      this.style.height = Math.min(this.scrollHeight, 140) + "px";
      _onInputSlash();
    });
    document.addEventListener("click", _onSlashDocumentClick);
    chatInput2.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      if (document.execCommand("insertText", false, text)) return;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const node = document.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    });
    _bus9.on("taskStarted", (msg) => {
      const sid = msg.sessionId || getActiveSessionId();
      const s = getSession(sid);
      if (!s) return;
      s.isRunning = true;
      s.status = "running";
      isRunning = true;
      if (!msg._isBackground) setRunningUI(true);
    });
    _bus9.on("taskStopped", (msg) => {
      const sid = msg.sessionId || getActiveSessionId();
      const s = getSession(sid);
      if (!s) return;
      s.isRunning = false;
      s.status = "idle";
      isRunning = false;
      if (!msg._isBackground) setRunningUI(false);
    });
    _bus9.on("taskComplete", (msg) => {
      const sid = msg.sessionId || getActiveSessionId();
      const s = getSession(sid);
      if (!s) return;
      const tc = msg.data || msg;
      const isErr = tc.status === "error";
      s.isRunning = false;
      s.status = isErr ? "error" : "completed";
      isRunning = false;
      if (!msg._isBackground) setRunningUI(false);
    });
    _bus9.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.isRunning = isRunning;
    });
    _bus9.on("session:load", ({ session: s }) => {
      if (!s) return;
      isRunning = s.isRunning || false;
    });
    _bus9.on("ui:sessionSwitched", (data) => {
      const s = data.session;
      if (!s) return;
      setRunningUI(s.isRunning || false);
      if (historyIndex !== -1) restoreDraft();
      resetHistoryNav();
    });
    _bus9.on("skillTreeData", (msg) => {
      const data = msg.data || msg;
      if (data && data.static_skills) {
        loadSlashItems(data.static_skills);
      }
    });
  }
  function getUserHistoryDesc(sid) {
    const msgs = getMessages(sid);
    const out = [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m && m.role === "user" && m.type === "text") {
        out.push({ text: m.content || "", contextFiles: m.contextFiles || [] });
      }
    }
    return out;
  }
  function isInputEmpty() {
    if (!chatInput2) return true;
    if (chatInput2.querySelector(".mention-chip")) return false;
    return (chatInput2.innerText || "").trim() === "";
  }
  function loadHistoryAt(history, idx) {
    const entry = history[idx];
    if (!entry) return;
    loadRecallContent(entry.text, entry.contextFiles);
  }
  function restoreDraft() {
    chatInput2.innerHTML = savedDraftHTML || "";
    savedDraftHTML = null;
    const range = document.createRange();
    range.selectNodeContents(chatInput2);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    chatInput2.style.height = "auto";
    chatInput2.style.height = Math.min(chatInput2.scrollHeight, 140) + "px";
  }
  function resetHistoryNav() {
    historyIndex = -1;
    savedDraftHTML = null;
  }
  function loadSlashItems(staticSkills) {
    const seen = new Set(BUILTIN_COMMANDS.map(function(c) {
      return c.name;
    }));
    const filtered = (staticSkills || []).filter(function(s) {
      return !seen.has(s.name);
    });
    slashItems = [...BUILTIN_COMMANDS, ...filtered];
  }
  function _getFilteredItems() {
    if (!slashQuery) return slashItems;
    const q = slashQuery.toLowerCase();
    return slashItems.filter(function(s) {
      return s.name.toLowerCase().indexOf(q) !== -1;
    });
  }
  function _onInputSlash() {
    if (isDropdownOpen()) return;
    var sel = window.getSelection();
    if (!sel.rangeCount) {
      _closeSlash();
      return;
    }
    var range = sel.getRangeAt(0);
    var node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) {
      _closeSlash();
      return;
    }
    var text = node.textContent;
    var offset = range.startOffset;
    var before = text.slice(0, offset);
    var match = before.match(/(^|[\s\n])\/([^\s]*)$/);
    if (!match) {
      _closeSlash();
      return;
    }
    var fullText = (chatInput2.textContent || "").replace(/^\s+/, "");
    if (!fullText.startsWith("/")) {
      _closeSlash();
      return;
    }
    slashQuery = match[2];
    slashAnchorNode = node;
    slashAnchorOffset = match.index + match[1].length;
    isSlashOpen = true;
    slashActiveIndex = 0;
    _renderSlashDropdown();
  }
  function _renderSlashDropdown() {
    if (!slashDropdown) return;
    var items2 = _getFilteredItems();
    if (items2.length === 0) {
      slashDropdown.innerHTML = '<div class="slash-dropdown-empty">\u65E0\u5339\u914D\u547D\u4EE4</div>';
      slashDropdown.classList.remove("hidden");
      return;
    }
    var html2 = '<div class="slash-dropdown-header">\u547D\u4EE4</div>';
    items2.forEach(function(item, i) {
      var cls = i === slashActiveIndex ? "slash-dropdown-item active" : "slash-dropdown-item";
      var matchName = item.name;
      var matchDesc = item.description || "";
      if (slashQuery) {
        var idx = matchName.toLowerCase().indexOf(slashQuery.toLowerCase());
        if (idx !== -1) {
          matchName = escHtml3(matchName.slice(0, idx)) + "<b>" + escHtml3(matchName.slice(idx, idx + slashQuery.length)) + "</b>" + escHtml3(matchName.slice(idx + slashQuery.length));
        }
      }
      html2 += '<div class="' + cls + '" data-idx="' + i + '"><span class="slash-item-name">/' + matchName + "</span>" + (matchDesc ? '<span class="slash-item-desc">' + escHtml3(matchDesc) + "</span>" : "") + "</div>";
    });
    slashDropdown.innerHTML = html2;
    slashDropdown.classList.remove("hidden");
    slashDropdown.querySelectorAll(".slash-dropdown-item").forEach(function(el) {
      el.addEventListener("mousedown", function(e) {
        e.preventDefault();
        _selectSlashItem(parseInt(el.dataset.idx, 10));
      });
      el.addEventListener("mouseenter", function() {
        slashActiveIndex = parseInt(el.dataset.idx, 10);
        slashDropdown.querySelectorAll(".slash-dropdown-item").forEach(
          function(d, i) {
            d.classList.toggle("active", i === slashActiveIndex);
          }
        );
      });
    });
    var activeEl = slashDropdown.querySelector(".slash-dropdown-item.active");
    if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
  }
  function _selectSlashItem(idx) {
    var items2 = _getFilteredItems();
    if (idx < 0 || idx >= items2.length) return;
    var item = items2[idx];
    _replaceSlashText(item.name);
    _closeSlash();
    chatInput2.focus();
  }
  function _replaceSlashText(skillName) {
    if (!slashAnchorNode || !slashAnchorNode.parentNode) return;
    var sel = window.getSelection();
    var text = slashAnchorNode.textContent;
    var insertText = "/" + skillName + " ";
    var before = text.slice(0, slashAnchorOffset);
    var afterMatchLen = 1 + slashQuery.length;
    var after = text.slice(slashAnchorOffset + afterMatchLen);
    slashAnchorNode.textContent = before + insertText + after;
    try {
      var range = document.createRange();
      var newCursor = slashAnchorOffset + insertText.length;
      range.setStart(slashAnchorNode, newCursor);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {
    }
  }
  function _closeSlash() {
    isSlashOpen = false;
    slashActiveIndex = -1;
    slashQuery = "";
    slashAnchorNode = null;
    slashAnchorOffset = 0;
    if (slashDropdown) {
      slashDropdown.classList.add("hidden");
      slashDropdown.innerHTML = "";
    }
  }
  function _onSlashKeyDown(e) {
    if (!isSlashOpen) return;
    var items2 = _getFilteredItems();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      slashActiveIndex = Math.min(slashActiveIndex + 1, items2.length - 1);
      _renderSlashDropdown();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      slashActiveIndex = Math.max(slashActiveIndex - 1, 0);
      _renderSlashDropdown();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && items2.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      _selectSlashItem(slashActiveIndex);
      return;
    }
    if (e.key === "Tab" && items2.length > 0) {
      e.preventDefault();
      _selectSlashItem(slashActiveIndex);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      _closeSlash();
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      return;
    }
    if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End" || e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
    }
  }
  function _onSlashDocumentClick(e) {
    if (!isSlashOpen) return;
    if (!slashDropdown.contains(e.target) && !chatInput2.contains(e.target)) {
      _closeSlash();
    }
  }
  function escHtml3(s) {
    var d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }
  function sendTask() {
    const { query, contextFiles } = serializeInput();
    const sid = getActiveSessionId();
    if (!query || !sid) return;
    var trimmed = query.trim();
    if (trimmed === "/resume") {
      _host3.send("showSessionHistory", {});
      clearInput();
      resetHistoryNav();
      return;
    }
    var resumeMatch = trimmed.match(/^\/resume\s+(t_\S+)$/);
    if (resumeMatch) {
      var traceId = resumeMatch[1];
      _host3.send("resumeByTrace", { sessionId: sid, traceId });
      clearInput();
      resetHistoryNav();
      return;
    }
    _bus9.emit("ui:userMessage", { text: query, contextFiles });
    const s = getSession(sid);
    if (s && !s.titleSet) {
      s.title = truncStr(query, 30);
      s.titleSet = true;
    }
    _host3.send("sendTask", { sessionId: sid, query, contextFiles, mode: getMode() });
    clearInput();
    resetHistoryNav();
  }

  // frontendview/shared/main_panel/modules/mcpSettings.js
  var _bus10;
  var _host4;
  var _currentScope = "workspace";
  var _state = { global: { mcpServers: {} }, workspace: { mcpServers: {} }, resolvedPath: null };
  var overlay;
  var backdrop;
  var closeBtn;
  var serverList;
  var addBtn;
  var addForm;
  var nameInput;
  var transportSelect;
  var urlInput;
  var headersInput;
  var testBtn;
  var saveBtn;
  var cancelBtn;
  var testResult;
  var scopeTabs;
  function init11(deps2) {
    _bus10 = deps2.bus;
    _host4 = deps2.host;
    overlay = document.getElementById("mcpOverlay");
    if (!overlay) return;
    backdrop = document.getElementById("mcpOverlayBackdrop");
    closeBtn = document.getElementById("mcpOverlayClose");
    serverList = document.getElementById("mcpServerList");
    addBtn = document.getElementById("mcpAddBtn");
    addForm = document.getElementById("mcpAddForm");
    nameInput = document.getElementById("mcpNameInput");
    transportSelect = document.getElementById("mcpTransportSelect");
    urlInput = document.getElementById("mcpUrlInput");
    headersInput = document.getElementById("mcpHeadersInput");
    testBtn = document.getElementById("mcpTestBtn");
    saveBtn = document.getElementById("mcpSaveBtn");
    cancelBtn = document.getElementById("mcpCancelBtn");
    testResult = document.getElementById("mcpTestResult");
    scopeTabs = overlay.querySelectorAll(".mcp-scope-tab");
    closeBtn.addEventListener("click", _hide);
    backdrop.addEventListener("click", _hide);
    addBtn.addEventListener("click", _showAddForm);
    cancelBtn.addEventListener("click", _hideAddForm);
    const skillCreateEntryBtn = document.getElementById("skillCreateEntryBtn");
    if (skillCreateEntryBtn) {
      skillCreateEntryBtn.addEventListener("click", () => _bus10.emit("openSkillCreate"));
    }
    const skillDeleteEntryBtn = document.getElementById("skillDeleteEntryBtn");
    if (skillDeleteEntryBtn) {
      skillDeleteEntryBtn.addEventListener("click", () => _bus10.emit("openSkillDelete"));
    }
    saveBtn.addEventListener("click", _handleSave);
    testBtn.addEventListener("click", _handleTest);
    scopeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        _currentScope = tab.dataset.scope;
        scopeTabs.forEach((t) => t.classList.toggle("active", t === tab));
        _renderServerList();
      });
    });
    _bus10.on("toggleMcpPanel", () => {
      if (overlay.classList.contains("hidden")) {
        _show();
      } else {
        _hide();
      }
    });
    _bus10.on("mcpLoadState", (msg) => {
      _state = msg.data || msg;
      _renderServerList();
    });
    _bus10.on("mcpStateUpdate", (msg) => {
      const d = msg.data || msg;
      _state.global = d.global;
      _state.workspace = d.workspace;
      _state.resolvedPath = d.resolvedPath;
      _renderServerList();
      if (d.saveResult && !d.saveResult.ok) {
        _showTestResult(false, d.saveResult.error || "Save failed");
      }
    });
    _bus10.on("mcpTestResult", (msg) => {
      const d = msg.data || msg;
      _showTestResult(d.success, d.success ? `OK (${d.latencyMs}ms)` : d.error || "Failed");
    });
  }
  function _show() {
    overlay.classList.remove("hidden");
    _host4.send("mcpLoadState", {});
  }
  function _hide() {
    overlay.classList.add("hidden");
    _hideAddForm();
  }
  function _renderServerList() {
    const doc = _currentScope === "global" ? _state.global : _state.workspace;
    const otherServers = (_currentScope === "global" ? _state.workspace : _state.global).mcpServers || {};
    const servers = doc.mcpServers || {};
    if (Object.keys(servers).length === 0) {
      serverList.innerHTML = '<div class="mcp-empty">No servers configured in this scope.</div>';
      return;
    }
    serverList.innerHTML = "";
    for (const [name, cfg] of Object.entries(servers)) {
      const overridden = _currentScope === "global" && name in (_state.workspace.mcpServers || {});
      const card = document.createElement("div");
      card.className = "mcp-server-card";
      card.innerHTML = `
      <div class="mcp-server-header">
        <span class="mcp-server-name">${_esc(name)}</span>
        <span class="mcp-server-transport">${_esc(cfg.transport)}</span>
        ${overridden ? '<span class="mcp-badge mcp-badge-overridden">overridden by workspace</span>' : ""}
        ${cfg.enabled === false ? '<span class="mcp-badge mcp-badge-disabled">disabled</span>' : ""}
      </div>
      <div class="mcp-server-url">${_esc(cfg.url)}</div>
      <div class="mcp-server-actions">
        <button class="mcp-btn-sm mcp-btn-toggle" data-name="${_esc(name)}">${cfg.enabled === false ? "Enable" : "Disable"}</button>
        <button class="mcp-btn-sm mcp-btn-delete" data-name="${_esc(name)}">Delete</button>
      </div>
    `;
      serverList.appendChild(card);
    }
    serverList.querySelectorAll(".mcp-btn-delete").forEach((btn) => {
      btn.addEventListener("click", () => {
        _host4.send("mcpDeleteServer", { scope: _currentScope, serverName: btn.dataset.name });
      });
    });
    serverList.querySelectorAll(".mcp-btn-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.name;
        const doc2 = _currentScope === "global" ? _state.global : _state.workspace;
        const updated = { ...doc2.mcpServers };
        if (updated[name]) {
          updated[name] = { ...updated[name], enabled: updated[name].enabled === false ? true : false };
          _host4.send("mcpSaveConfig", { scope: _currentScope, servers: updated });
        }
      });
    });
  }
  function _showAddForm() {
    addForm.classList.remove("hidden");
    addBtn.classList.add("hidden");
    nameInput.value = "";
    urlInput.value = "";
    headersInput.value = "";
    transportSelect.value = "sse";
    testResult.classList.add("hidden");
    nameInput.focus();
  }
  function _hideAddForm() {
    addForm.classList.add("hidden");
    addBtn.classList.remove("hidden");
    testResult.classList.add("hidden");
  }
  function _handleSave() {
    const name = nameInput.value.trim();
    const url = urlInput.value.trim();
    const transport = transportSelect.value;
    if (!name || !url) {
      _showTestResult(false, "Name and URL are required");
      return;
    }
    let headers;
    const headersRaw = headersInput.value.trim();
    if (headersRaw) {
      try {
        headers = JSON.parse(headersRaw);
      } catch {
        _showTestResult(false, "Invalid headers JSON");
        return;
      }
    }
    const doc = _currentScope === "global" ? _state.global : _state.workspace;
    const updated = { ...doc.mcpServers };
    updated[name] = { transport, url, enabled: true };
    if (headers) updated[name].headers = headers;
    _host4.send("mcpSaveConfig", { scope: _currentScope, servers: updated });
    _hideAddForm();
  }
  function _handleTest() {
    const url = urlInput.value.trim();
    if (!url) {
      _showTestResult(false, "URL is required");
      return;
    }
    let headers;
    const headersRaw = headersInput.value.trim();
    if (headersRaw) {
      try {
        headers = JSON.parse(headersRaw);
      } catch {
        _showTestResult(false, "Invalid headers JSON");
        return;
      }
    }
    testResult.classList.remove("hidden");
    testResult.textContent = "Testing...";
    testResult.className = "mcp-test-result mcp-test-pending";
    _host4.send("mcpTestConnection", { url, headers, transport: transportSelect.value });
  }
  function _showTestResult(success, message) {
    testResult.classList.remove("hidden");
    testResult.textContent = message;
    testResult.className = `mcp-test-result ${success ? "mcp-test-ok" : "mcp-test-fail"}`;
  }
  function _esc(s) {
    const d = document.createElement("div");
    d.textContent = s || "";
    return d.innerHTML;
  }

  // frontendview/shared/main_panel/modules/progressCard.js
  var _bus11;
  var _vscode5;
  var _activeCards = {};
  var TOOL_LABELS = {
    sim_debug_loop: "\u4EFF\u771F\u8C03\u8BD5",
    lint_fix_loop: "Lint \u4FEE\u590D",
    coverage_boost: "\u8986\u76D6\u7387\u63D0\u5347",
    review_gate: "\u4EE3\u7801\u5BA1\u67E5",
    backend_physical_design: "\u540E\u7AEF\u7269\u7406\u8BBE\u8BA1",
    analog_auto_design: "\u6A21\u62DF\u7535\u8DEF\u8BBE\u8BA1",
    verification_pipeline: "\u5B8C\u6574\u9A8C\u8BC1\u6D41\u6C34\u7EBF",
    ppa_optimize_loop: "PPA \u4F18\u5316"
  };
  var PHASE_ICONS = {
    simulating: "\u{1F504}",
    analyzing: "\u{1F50D}",
    fixing: "\u{1F527}",
    reviewing: "\u{1F4CB}",
    running: "\u23F3"
  };
  var STATUS_CLASSES = {
    running: "progress-running",
    success: "progress-success",
    failed: "progress-failed",
    escalated: "progress-escalated"
  };
  function init12(deps2) {
    _bus11 = deps2.bus;
    _vscode5 = deps2.vscode;
    _bus11.on("loopProgress", (msg) => {
      renderProgress(msg.data || msg);
    });
    _bus11.on("verificationProgress", (msg) => {
      const d = msg.data || msg;
      renderProgress({
        tool: d.tool || "verification_pipeline",
        round: Number(d.stage_index) || 0,
        max_rounds: Number(d.total_stages) || void 0,
        phase: d.phase || "running",
        status: d.status || "running",
        summary: d.summary || (d.stage ? "\u9636\u6BB5 " + d.stage : ""),
        details: d.details
      });
    });
    _bus11.on("ui:clearSession", () => {
      Object.keys(_activeCards).forEach((k) => delete _activeCards[k]);
    });
    _bus11.on("taskComplete", () => {
      Object.values(_activeCards).forEach((el) => {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
      Object.keys(_activeCards).forEach((k) => delete _activeCards[k]);
    });
  }
  function renderProgress(data) {
    const tool = data.tool || "unknown";
    const module = data.module || data.file || "";
    const cardKey = module ? tool + "|" + module : tool;
    const rawRound = Number(data.round) || 0;
    const numericMax = Number(data.max_rounds);
    const maxRounds = Number.isFinite(numericMax) && numericMax > 0 ? numericMax : "?";
    const round = maxRounds === "?" ? rawRound : Math.min(Math.max(rawRound, 1), maxRounds);
    const phase = data.phase || "running";
    const status = data.status || "running";
    const summary = data.summary || "";
    const existing = _activeCards[cardKey];
    if (existing && existing.parentNode) {
      updateCard(existing, { tool, round, maxRounds, phase, status, summary, details: data.details });
      return;
    }
    const card = createCard({ tool, module, round, maxRounds, phase, status, summary, details: data.details });
    _activeCards[cardKey] = card;
    insertEl(card);
    scrollBottom();
  }
  function createCard({ tool, module, round, maxRounds, phase, status, summary }) {
    const el = document.createElement("div");
    el.className = "progress-card " + (STATUS_CLASSES[status] || "");
    el.setAttribute("data-tool", tool);
    const toolLabel = (TOOL_LABELS[tool] || tool) + (module ? " \xB7 " + module : "");
    const phaseIcon = PHASE_ICONS[phase] || "\u23F3";
    const pct = maxRounds !== "?" ? Math.round(round / maxRounds * 100) : 0;
    el.innerHTML = '<div class="progress-card-header"><span class="progress-card-icon">' + phaseIcon + '</span><span class="progress-card-title">' + escHtml(toolLabel) + '</span><span class="progress-card-round">\u7B2C ' + round + "/" + maxRounds + ' \u8F6E</span></div><div class="progress-card-bar-wrap"><div class="progress-card-bar" style="width:' + pct + '%"></div></div><div class="progress-card-summary">' + escHtml(summary) + "</div>";
    return el;
  }
  function updateCard(el, { round, maxRounds, phase, status, summary }) {
    el.className = "progress-card " + (STATUS_CLASSES[status] || "");
    const phaseIcon = PHASE_ICONS[phase] || "\u23F3";
    const pct = maxRounds !== "?" ? Math.round(round / maxRounds * 100) : 0;
    const iconEl = el.querySelector(".progress-card-icon");
    if (iconEl) iconEl.textContent = phaseIcon;
    const roundEl = el.querySelector(".progress-card-round");
    if (roundEl) roundEl.textContent = "\u7B2C " + round + "/" + maxRounds + " \u8F6E";
    const barEl = el.querySelector(".progress-card-bar");
    if (barEl) barEl.style.width = pct + "%";
    const summaryEl = el.querySelector(".progress-card-summary");
    if (summaryEl) summaryEl.textContent = summary;
    scrollBottom();
  }

  // frontendview/shared/main_panel/modules/reportCards.js
  var _bus12;
  var _vscode6;
  function init13(deps2) {
    _bus12 = deps2.bus;
    _vscode6 = deps2.vscode;
    _bus12.on("plan", (msg) => renderPlan(msg.data || msg));
    _bus12.on("simReport", (msg) => renderSimReport(msg.data || msg));
    _bus12.on("coverageReport", (msg) => renderCoverageReport(msg.data || msg));
    _bus12.on("lintReport", (msg) => renderLintReport(msg.data || msg));
    _bus12.on("negotiationView", (msg) => renderNegotiationView(msg.data || msg));
    _bus12.on("parallelProgress", (msg) => renderParallelProgress(msg.data || msg));
    _bus12.on("taskSummary", (msg) => renderTaskSummary(msg.data || msg));
    _bus12.on("ppaReport", (msg) => renderPPAReport(msg.data || msg));
  }
  function renderPPAReport(data) {
    if (!data || !data.stage) return;
    const stageLabels = {
      baseline: "Baseline",
      eval_round: "\u8FED\u4EE3\u8BC4\u4F30",
      improved: "\u6539\u8FDB",
      not_improved: "\u672A\u6539\u8FDB"
    };
    const stageBadges = {
      baseline: "info",
      eval_round: "info",
      improved: "pass",
      not_improved: "warn"
    };
    const stage = data.stage;
    const round = data.round != null ? ` #${data.round}` : "";
    const moduleName = data.module || (data.rtl_path ? String(data.rtl_path).split("/").pop() : "");
    const title = "PPA \u4F18\u5316" + (moduleName ? " \xB7 " + escHtml(moduleName) : "") + " \xB7 " + (stageLabels[stage] || stage) + round + ' <span class="badge ' + (stageBadges[stage] || "info") + '">' + escHtml(stage) + "</span>";
    const blocks = [];
    if (data.ppa) {
      blocks.push({ label: stage === "baseline" ? "\u521D\u59CB\u6307\u6807" : "\u672C\u8F6E\u6307\u6807", metrics: data.ppa });
    }
    if (data.baseline_ppa) {
      blocks.push({ label: "Baseline", metrics: data.baseline_ppa });
    }
    if (data.previous_best_ppa) {
      blocks.push({ label: "\u4E0A\u4E00\u6700\u4F73", metrics: data.previous_best_ppa });
    }
    if (data.best_ppa) {
      blocks.push({ label: "\u5F53\u524D\u6700\u4F73", metrics: data.best_ppa });
    }
    if (data.current_ppa) {
      blocks.push({ label: "\u672C\u8F6E\u7ED3\u679C", metrics: data.current_ppa });
    }
    const metricKeys = ["area", "delay_ns", "wns", "tns", "power_w"];
    const metricLabels = {
      area: "Area\uFF08\xB5m\xB2\uFF09",
      delay_ns: "Delay\uFF08ns\uFF09",
      wns: "WNS",
      tns: "TNS",
      power_w: "Power\uFF08W\uFF09"
    };
    const fmt = (v) => {
      if (v == null) return "N/A";
      if (typeof v === "number") {
        if (v === -1 || v === -1) return "N/A";
        return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(3);
      }
      return escHtml(String(v));
    };
    let metricsHtml = "";
    if (blocks.length) {
      const colHeaders = blocks.map((b) => "<th>" + escHtml(b.label) + "</th>").join("");
      let rows = "";
      metricKeys.forEach((k) => {
        const cells = blocks.map((b) => "<td>" + fmt(b.metrics ? b.metrics[k] : null) + "</td>").join("");
        rows += "<tr><td><strong>" + escHtml(metricLabels[k]) + "</strong></td>" + cells + "</tr>";
      });
      metricsHtml = '<table class="mini-table"><thead><tr><th>\u6307\u6807</th>' + colHeaders + "</tr></thead><tbody>" + rows + "</tbody></table>";
    }
    let improvementHtml = "";
    if (data.improvement && typeof data.improvement === "object") {
      const entries = Object.entries(data.improvement);
      if (entries.length) {
        improvementHtml = '<div class="card-section" style="margin-top:6px"><strong>\u76F8\u5BF9 Baseline \u6539\u8FDB:</strong>';
        improvementHtml += '<ul style="margin:4px 0 0 0;padding-left:18px">';
        entries.forEach(([k, v]) => {
          const numv = Number(v);
          const badge = numv > 0 ? "pass" : numv < 0 ? "fail" : "info";
          const sign = numv > 0 ? "+" : "";
          improvementHtml += "<li>" + escHtml(metricLabels[k] || k) + ': <span class="badge ' + badge + '">' + sign + numv.toFixed(2) + "%</span></li>";
        });
        improvementHtml += "</ul></div>";
      }
    }
    const meta = [];
    if (data.strategy) meta.push("\u7B56\u7565: <code>" + escHtml(data.strategy) + "</code>");
    if (typeof data.pareto_front_size === "number") {
      meta.push("Pareto \u524D\u6CBF: " + data.pareto_front_size);
    }
    const metaHtml = meta.length ? '<div style="margin-top:6px;font-size:11px;opacity:0.8">' + meta.join(" \xB7 ") + "</div>" : "";
    insertEl(createCard2(title, metricsHtml + improvementHtml + metaHtml));
    scrollBottom();
  }
  function createCard2(title, bodyHtml) {
    const el = document.createElement("div");
    el.className = "card-container";
    el.innerHTML = '<div class="card-header"><span>' + title + '</span><span class="toggle-icon">' + CHEVRON_SVG + '</span></div><div class="card-body">' + bodyHtml + "</div>";
    el.querySelector(".card-header").addEventListener("click", () => el.classList.toggle("collapsed"));
    return el;
  }
  function renderPlan(data) {
    if (!data.milestones || !data.milestones.length) return;
    let html2 = "";
    data.milestones.forEach((m) => {
      const badge = m.status === "done" ? "pass" : m.status === "active" ? "info" : "warn";
      html2 += '<div style="margin:3px 0"><span class="badge ' + badge + '">' + escHtml(m.status) + "</span> " + escHtml(m.title || m.label || "") + "</div>";
    });
    insertEl(createCard2("\u6267\u884C\u8BA1\u5212", html2));
  }
  function renderSimReport(data) {
    if (!data.tests || !data.tests.length) return;
    let rows = "";
    data.tests.forEach((t) => {
      const icon = t.status === "pass" ? '<span class="sim-pass">\u2713</span>' : '<span class="sim-fail">\u2717</span>';
      rows += "<tr><td>" + escHtml(t.name || "") + "</td><td>" + icon + " " + escHtml(t.status || "") + "</td><td>" + escHtml(t.message || t.detail || "") + "</td></tr>";
    });
    const html2 = (data.summary ? '<div class="card-section"><strong>\u6458\u8981</strong>: ' + escHtml(data.summary) + "</div>" : "") + '<table class="mini-table"><thead><tr><th>\u6D4B\u8BD5</th><th>\u72B6\u6001</th><th>\u4FE1\u606F</th></tr></thead><tbody>' + rows + "</tbody></table>";
    insertEl(createCard2("\u4EFF\u771F\u7ED3\u679C", html2));
  }
  function renderCoverageReport(data) {
    const fmtPct = (value) => value == null ? "N/A" : Number(value).toFixed(1) + "%";
    const pctBadge = (value) => {
      if (value == null) return "info";
      return value >= 90 ? "pass" : value >= 70 ? "warn" : "fail";
    };
    const rows = [];
    if (data.overall_cov != null) {
      rows.push(["\u7ED3\u6784\u603B\u8986\u76D6\u7387", fmtPct(data.overall_cov), pctBadge(data.overall_cov)]);
    }
    if (data.line_cov != null) {
      rows.push(["\u884C\u8986\u76D6\u7387", fmtPct(data.line_cov), pctBadge(data.line_cov)]);
    }
    if (data.branch_cov != null) {
      rows.push(["\u5206\u652F\u8986\u76D6\u7387", fmtPct(data.branch_cov), pctBadge(data.branch_cov)]);
    }
    if (data.toggle_cov != null) {
      rows.push(["\u7FFB\u8F6C\u8986\u76D6\u7387", fmtPct(data.toggle_cov), pctBadge(data.toggle_cov)]);
    }
    let gaps = "";
    if (data.gaps && data.gaps.length) {
      gaps = '<div style="margin-top:6px"><strong>\u8986\u76D6\u7A7A\u6D1E:</strong><ul style="margin-top:4px;padding-left:16px">';
      data.gaps.forEach((g) => {
        gaps += "<li>" + escHtml(typeof g === "string" ? g : g.description || g.file || "") + "</li>";
      });
      gaps += "</ul></div>";
    }
    const rowHtml = rows.map(
      ([label, value, badge]) => "<tr><td>" + escHtml(label) + '</td><td><span class="badge ' + badge + '">' + escHtml(value) + "</span></td></tr>"
    ).join("");
    const html2 = '<table class="mini-table"><tbody>' + rowHtml + "</tbody></table>" + gaps;
    insertEl(createCard2("\u8986\u76D6\u7387\u62A5\u544A", html2));
  }
  function renderLintReport(data) {
    if (!data.errors || !data.errors.length) return;
    var toolErrors = [];
    var lintErrors = [];
    data.errors.forEach(function(e) {
      var rule = e.rule || "";
      if (rule === "_tool_error" || rule === "_invoke_error") {
        toolErrors.push(e);
      } else {
        lintErrors.push(e);
      }
    });
    var html2 = "";
    if (toolErrors.length) {
      toolErrors.forEach(function(e) {
        html2 += '<div class="tool-error-banner" style="padding:6px 10px;margin-bottom:6px;border-radius:4px;background:color-mix(in srgb, var(--vscode-testing-iconFailed,#f14c4c) 12%, var(--vscode-editorWidget-background));border:1px solid color-mix(in srgb, var(--vscode-testing-iconFailed,#f14c4c) 40%, transparent);color:var(--vscode-testing-iconFailed,#f14c4c);font-size:12px;"><strong>\u26A0 \u5DE5\u5177\u5F02\u5E38:</strong> ' + escHtml(e.message || "\u672A\u77E5\u9519\u8BEF") + "</div>";
      });
    }
    if (lintErrors.length) {
      var rows = "";
      lintErrors.forEach(function(e) {
        var sev = e.severity === "error" ? "fail" : "warn";
        var rawFile = e.file || "";
        var fileName = rawFile.split("/").pop() || rawFile;
        var loc = fileName ? fileName + ":" + (e.line || "") : e.line ? String(e.line) : "-";
        var msg = e.message || e.rule || "";
        rows += '<tr><td style="font-family:var(--mono)">' + escHtml(loc) + '</td><td><span class="badge ' + sev + '">' + escHtml(e.severity || "error") + "</span></td><td>" + escHtml(msg) + "</td></tr>";
      });
      html2 += '<table class="mini-table"><thead><tr><th>\u4F4D\u7F6E</th><th>\u7EA7\u522B</th><th>\u4FE1\u606F</th></tr></thead><tbody>' + rows + "</tbody></table>";
    }
    var autofix = data.auto_fixable ? ' <span class="badge info">\u53EF\u81EA\u52A8\u4FEE\u590D</span>' : "";
    insertEl(createCard2("Lint \u62A5\u544A" + autofix, html2));
  }
  function renderNegotiationView(data) {
    let persps = "";
    (data.perspectives || []).forEach((p) => {
      const conf = p.confidence != null ? '<span class="confidence">(' + (p.confidence * 100).toFixed(0) + "%)</span>" : "";
      persps += '<div class="perspective"><span class="role-name">' + escHtml(p.role || "") + "</span>" + conf + '<div style="margin-top:4px">' + escHtml(p.claim || "") + "</div></div>";
    });
    const html2 = '<div class="card-section"><strong>\u8BAE\u9898:</strong> ' + escHtml(data.issue || "") + "</div>" + persps + (data.recommendation ? '<div class="card-section" style="margin-top:8px"><strong>\u63A8\u8350:</strong> ' + escHtml(data.recommendation) + "</div>" : "");
    insertEl(createCard2("\u56E2\u961F\u5206\u6790", html2));
  }
  function _ppStatusBadge(status) {
    if (status === "done" || status === "merged" || status === "completed") return "pass";
    if (status === "running" || status === "merging") return "info";
    if (status === "error" || status === "conflict") return "fail";
    if (status === "review") return "review";
    if (status === "skipped" || status === "discarded") return "muted";
    return "warn";
  }
  function _ppStatusLabel(status) {
    var labels = {
      worktree_created: "\u5DE5\u4F5C\u533A\u5C31\u7EEA",
      running: "\u751F\u6210\u4E2D",
      done: "\u5DF2\u5B8C\u6210",
      merging: "\u5408\u5E76\u4E2D",
      merged: "\u5DF2\u5408\u5E76",
      waiting: "\u7B49\u5F85\u4E2D",
      error: "\u9519\u8BEF",
      conflict: "\u51B2\u7A81",
      completed: "\u5B8C\u6210",
      review: "\u5F85\u5BA1\u6838",
      skipped: "\u5DF2\u8DF3\u8FC7",
      discarded: "\u5DF2\u653E\u5F03"
    };
    return labels[status] || status || "";
  }
  function _ppPhaseLabel(phase) {
    var labels = {
      preparing: "\u51C6\u5907\u5DE5\u4F5C\u533A",
      generating: "\u5E76\u884C\u751F\u6210\u4E2D",
      generated: "\u751F\u6210\u5B8C\u6210",
      review: "\u7B49\u5F85\u5BA1\u6838",
      merging: "\u5408\u5E76\u5206\u652F",
      completed: "\u5168\u90E8\u5B8C\u6210",
      conflict: "\u5408\u5E76\u51B2\u7A81",
      discarded: "\u5DF2\u653E\u5F03"
    };
    return labels[phase] || phase || "";
  }
  function _ppBuildBody(data) {
    var phase = data.phase || "";
    var phaseBadge = phase === "completed" ? "pass" : phase === "conflict" ? "fail" : phase === "review" ? "review" : phase === "discarded" ? "muted" : "info";
    var html2 = '<div class="pp-phase"><span class="badge ' + phaseBadge + '">' + escHtml(_ppPhaseLabel(phase)) + "</span>";
    if (data.duration_ms) {
      html2 += '<span class="pp-duration">' + (data.duration_ms / 1e3).toFixed(1) + "s</span>";
    }
    html2 += "</div>";
    (data.tracks || []).forEach(function(t) {
      var pct = t.progress != null ? t.progress : t.status === "done" || t.status === "merged" || t.status === "completed" ? 100 : t.status === "running" || t.status === "merging" ? 50 : 0;
      var badge = _ppStatusBadge(t.status);
      html2 += '<div class="pp-track">';
      html2 += '<div class="pp-track-header"><span class="pp-track-name">' + escHtml(t.name || "") + '</span><span class="badge ' + badge + '">' + escHtml(_ppStatusLabel(t.status)) + "</span></div>";
      if (t.current_step) {
        html2 += '<div class="pp-track-step">' + escHtml(t.current_step) + "</div>";
      }
      html2 += '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
      if (t.files && t.files.length) {
        html2 += '<div class="pp-track-files">';
        t.files.forEach(function(f) {
          html2 += '<a class="file-link pp-file-link" data-path="' + escHtml(f) + '" href="#">' + escHtml(f) + "</a>";
        });
        html2 += "</div>";
      }
      html2 += "</div>";
    });
    if (data.conflicts && data.conflicts.length) {
      html2 += '<div class="pp-conflicts"><strong>\u51B2\u7A81\u6587\u4EF6:</strong>';
      data.conflicts.forEach(function(f) {
        html2 += '<div class="pp-conflict-file">' + escHtml(f) + "</div>";
      });
      html2 += "</div>";
    }
    return html2;
  }
  function renderParallelProgress(data) {
    var area = getMsgArea();
    if (!area) return;
    var taskId = data.task_id || "_default";
    var selector = '.parallel-progress-card[data-task-id="' + taskId + '"]';
    var existing = area.querySelector(selector);
    if (existing) {
      var wasCollapsed = existing.classList.contains("collapsed");
      existing.querySelector(".card-body").innerHTML = _ppBuildBody(data);
      if (wasCollapsed) existing.classList.add("collapsed");
      _ppBindFileLinks(existing);
      scrollBottom();
      return;
    }
    var card = createCard2("\u5E76\u884C\u8FDB\u5EA6", _ppBuildBody(data));
    card.classList.add("parallel-progress-card");
    card.setAttribute("data-task-id", taskId);
    _ppBindFileLinks(card);
    insertEl(card);
  }
  function _ppBindFileLinks(container) {
    container.querySelectorAll(".pp-file-link").forEach(function(link2) {
      link2.addEventListener("click", function(e) {
        e.preventDefault();
        if (_vscode6) {
          _vscode6.postMessage({ type: "openFile", path: link2.dataset.path });
        }
      });
    });
  }
  function _fileLink(path) {
    if (!path) return "";
    return '<a class="file-link" data-path="' + escHtml(path) + '" href="#">' + escHtml(path) + "</a>";
  }
  function _renderRtlGeneration(sd) {
    let html2 = '<table class="mini-table"><tbody>';
    if (sd.module_name) html2 += "<tr><td>\u6A21\u5757</td><td><strong>" + escHtml(sd.module_name) + "</strong></td></tr>";
    if (sd.file_path) html2 += "<tr><td>\u6587\u4EF6</td><td>" + _fileLink(sd.file_path) + "</td></tr>";
    if (sd.port_count != null) html2 += "<tr><td>\u7AEF\u53E3</td><td>" + sd.port_count + " (" + (sd.input_count || 0) + " in, " + (sd.output_count || 0) + " out)</td></tr>";
    if (sd.line_count) html2 += "<tr><td>\u884C\u6570</td><td>" + sd.line_count + "</td></tr>";
    html2 += "</tbody></table>";
    if (sd.review_verdict) {
      const rvBadge = sd.review_verdict === "PASS" ? "pass" : sd.review_verdict === "BLOCK" ? "fail" : "warn";
      html2 += '<div style="margin-top:6px">Review: <span class="badge ' + rvBadge + '">' + escHtml(sd.review_verdict) + "</span>";
      html2 += " (" + (sd.critical_count || 0) + " critical, " + (sd.warning_count || 0) + " warning)</div>";
    }
    return html2;
  }
  function _renderSimulation(sd) {
    const passIcon = sd.sim_result === "PASS" ? '<span class="sim-pass">\u2713</span>' : '<span class="sim-fail">\u2717</span>';
    let html2 = '<div style="margin-bottom:6px">' + passIcon + " <strong>" + escHtml(sd.sim_result || "N/A") + "</strong>";
    if (sd.loops_executed != null) html2 += " (debug \u8F6E\u6570: " + sd.loops_executed + ")";
    html2 += "</div>";
    if (sd.rtl_path) html2 += "<div>RTL: " + _fileLink(sd.rtl_path) + "</div>";
    if (sd.tb_path) html2 += "<div>TB: " + _fileLink(sd.tb_path) + "</div>";
    const fixes = sd.debug_fixes_list || [];
    if (fixes.length) {
      html2 += '<div style="margin-top:6px"><strong>\u4FEE\u590D\u5386\u53F2:</strong><ul style="margin-top:2px;padding-left:16px">';
      fixes.forEach((f) => {
        html2 += "<li>" + escHtml(typeof f === "string" ? f : JSON.stringify(f)) + "</li>";
      });
      html2 += "</ul></div>";
    }
    return html2;
  }
  function _renderRtlReview(sd) {
    const rvBadge = sd.review_verdict === "PASS" ? "pass" : sd.review_verdict === "BLOCK" ? "fail" : "warn";
    let html2 = '<div style="margin-bottom:6px">\u5224\u5B9A: <span class="badge ' + rvBadge + '">' + escHtml(sd.review_verdict || "N/A") + "</span></div>";
    const findings = sd.findings || [];
    if (findings.length) {
      html2 += '<table class="mini-table"><thead><tr><th>\u68C0\u67E5\u9879</th><th>\u72B6\u6001</th><th>\u8BF4\u660E</th></tr></thead><tbody>';
      findings.forEach((f) => {
        if (typeof f !== "object") return;
        const st = (f.status || f.severity || "").toUpperCase();
        const badge = st === "PASS" ? "pass" : st === "CRITICAL" || st === "FAIL" ? "fail" : "warn";
        html2 += "<tr><td>" + escHtml(f.id || f.name || "") + '</td><td><span class="badge ' + badge + '">' + escHtml(st) + "</span></td><td>" + escHtml(f.detail || f.message || "") + "</td></tr>";
      });
      html2 += "</tbody></table>";
    }
    return html2;
  }
  function _renderLintFix(sd) {
    let html2 = "<div>\u72B6\u6001: <strong>" + escHtml(sd.success_status || "N/A") + "</strong>";
    if (sd.rounds_executed != null) html2 += " (" + sd.rounds_executed + " \u8F6E)";
    html2 += "</div>";
    if (sd.file_path) html2 += "<div>\u6587\u4EF6: " + _fileLink(sd.file_path) + "</div>";
    return html2;
  }
  function _renderDefault(sd) {
    let html2 = "";
    if (sd.file_path) html2 += "<div>\u6587\u4EF6: " + _fileLink(sd.file_path) + "</div>";
    if (sd.module_name) html2 += "<div>\u6A21\u5757: <strong>" + escHtml(sd.module_name) + "</strong></div>";
    return html2 || "<div>\u8BE6\u60C5\u89C1\u4E0A\u65B9\u5BF9\u8BDD\u3002</div>";
  }
  function renderTaskSummary(data) {
    const taskType = data.task_type || "other";
    const sd = data.structured_data || {};
    const hasUsefulData = sd.module_name && sd.module_name !== "unknown" || sd.review_verdict || sd.sim_result || sd.file_path && sd.line_count > 10;
    if (!hasUsefulData) return;
    let bodyHtml = "";
    if (taskType === "rtl_generation") bodyHtml = _renderRtlGeneration(sd);
    else if (taskType === "simulation") bodyHtml = _renderSimulation(sd);
    else if (taskType === "rtl_review") bodyHtml = _renderRtlReview(sd);
    else if (taskType === "lint_fix") bodyHtml = _renderLintFix(sd);
    else bodyHtml = _renderDefault(sd);
    const card = createCard2("\u8BE6\u7EC6\u6570\u636E", bodyHtml);
    card.classList.add("task-summary-card", "collapsed");
    card.querySelectorAll(".file-link").forEach((link2) => {
      link2.addEventListener("click", (e) => {
        e.preventDefault();
        if (_vscode6) {
          _vscode6.postMessage({ type: "openFile", path: link2.dataset.path });
        }
      });
    });
    insertEl(card);
  }

  // frontendview/shared/main_panel/modules/settings.js
  var _bus13;
  var _host5;
  var toggleThinking;
  var toggleAutoApprove;
  var showThinkingPref2 = true;
  var _workspaceConfig = {};
  function init14(deps2) {
    _bus13 = deps2.bus;
    _host5 = deps2.host;
    toggleThinking = document.getElementById("toggleThinking");
    toggleAutoApprove = document.getElementById("toggleAutoApprove");
    toggleThinking.addEventListener("change", function() {
      showThinkingPref2 = this.checked;
      _host5.send("settingChange", { key: "showThinking", value: showThinkingPref2 });
      _bus13.emit("ui:thinkingPrefChanged", { value: showThinkingPref2 });
    });
    toggleAutoApprove.addEventListener("change", function() {
      const modeVal = this.checked ? "full_auto" : "strict";
      _host5.send("settingChange", { key: "autoApproveMode", value: modeVal });
    });
    _bus13.on("initSettings", (msg) => {
      const s = msg.data || msg;
      if (s.showThinking != null) {
        showThinkingPref2 = !!s.showThinking;
        toggleThinking.checked = showThinkingPref2;
      }
      if (s.autoApproveMode != null) {
        toggleAutoApprove.checked = s.autoApproveMode === "full_auto";
      }
    });
    _bus13.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.showThinking = showThinkingPref2;
      s.autoApprove = toggleAutoApprove.checked ? "full_auto" : "strict";
    });
    _bus13.on("session:load", ({ session: s }) => {
      if (!s) return;
      showThinkingPref2 = s.showThinking ?? true;
    });
    _bus13.on("ui:sessionSwitched", (data) => {
      const s = data.session;
      if (!s) return;
      toggleThinking.checked = s.showThinking ?? showThinkingPref2;
      showThinkingPref2 = toggleThinking.checked;
      toggleAutoApprove.checked = s.autoApprove === "full_auto";
    });
    _bus13.on("settings_ack", (msg) => {
      const d = msg && msg.data || {};
      if (d.ok && d.config && typeof d.config === "object") {
        _workspaceConfig = d.config;
        console.log(
          "[settings] workspace config synced from backend, keys=",
          Object.keys(_workspaceConfig)
        );
      }
    });
  }

  // frontendview/shared/main_panel/modules/skillBar.js
  var _deps;
  var _data = null;
  var _enabled = true;
  var _expanded = false;
  var EL = {};
  function init15(deps2) {
    _deps = deps2;
    EL.bar = document.getElementById("skillBar");
    EL.header = document.getElementById("skillBarHeader");
    EL.toggle = document.getElementById("skillBarToggle");
    EL.switchInput = document.getElementById("skillBarSwitch");
    EL.count = document.getElementById("skillBarCount");
    EL.body = document.getElementById("skillBarBody");
    EL.tree = document.getElementById("skillBarTree");
    if (!EL.bar) return;
    EL.header.addEventListener("click", (e) => {
      if (e.target.closest(".skill-bar-switch-wrap")) return;
      _toggleExpand();
    });
    EL.switchInput.addEventListener("change", () => {
      _enabled = EL.switchInput.checked;
      _deps.host.send("settingChange", { key: "dynamicSkill.enabled", value: _enabled });
      _updateUI();
    });
    _deps.bus.on("skillTreeData", (msg) => {
      _data = msg.data || null;
      _updateUI();
    });
    _deps.bus.on("initSettings", (msg) => {
      if (msg.data && typeof msg.data.dynamicSkillEnabled === "boolean") {
        _enabled = msg.data.dynamicSkillEnabled;
        EL.switchInput.checked = _enabled;
      }
      _updateUI();
    });
    _updateUI();
  }
  function _toggleExpand() {
    if (!_data || _data.total_skills === 0) return;
    _expanded = !_expanded;
    _updateUI();
  }
  function _updateUI() {
    if (!EL.bar) return;
    EL.bar.classList.remove("hidden");
    EL.switchInput.checked = _enabled;
    const total = _data ? _data.total_skills : 0;
    EL.count.textContent = total > 0 ? `(${total} \u6761)` : "(\u6682\u65E0)";
    if (total === 0) {
      EL.bar.classList.add("skill-bar-empty");
      _expanded = false;
    } else {
      EL.bar.classList.remove("skill-bar-empty");
    }
    if (_expanded && total > 0) {
      EL.bar.classList.add("skill-bar-expanded");
      EL.bar.classList.remove("skill-bar-collapsed");
      EL.toggle.innerHTML = _caretUp();
      _renderTree();
    } else {
      EL.bar.classList.remove("skill-bar-expanded");
      EL.bar.classList.add("skill-bar-collapsed");
      EL.toggle.innerHTML = _caretDown();
      EL.body.style.display = "none";
    }
  }
  function _renderTree() {
    if (!_data || !EL.tree) return;
    EL.body.style.display = "block";
    EL.tree.innerHTML = "";
    for (const cat of _data.children) {
      _renderCategory(EL.tree, cat, 0);
    }
  }
  function _renderCategory(parent, cat, depth) {
    const count = cat.skill_count ?? (cat.skills?.length ?? 0);
    const catEl = document.createElement("div");
    catEl.className = "skill-tree-category";
    catEl.style.paddingLeft = `${depth * 14}px`;
    const header = document.createElement("div");
    header.className = "skill-tree-cat-header";
    header.innerHTML = `<span class="skill-tree-cat-icon">\u{1F4C1}</span><span class="skill-tree-cat-label">${_esc2(cat.label)}</span><span class="skill-tree-cat-count">(${count})</span>`;
    catEl.appendChild(header);
    const body = document.createElement("div");
    body.className = "skill-tree-cat-body";
    let catExpanded = true;
    header.addEventListener("click", () => {
      catExpanded = !catExpanded;
      body.style.display = catExpanded ? "block" : "none";
      header.querySelector(".skill-tree-cat-icon").textContent = catExpanded ? "\u{1F4C1}" : "\u{1F4C2}";
    });
    if (cat.children) {
      for (const child of cat.children) {
        _renderCategory(body, child, depth + 1);
      }
    }
    if (cat.skills) {
      for (const skill of cat.skills) {
        _renderSkill(body, skill, depth + 1);
      }
    }
    catEl.appendChild(body);
    parent.appendChild(catEl);
  }
  function _renderSkill(parent, skill, depth) {
    const el = document.createElement("div");
    el.className = "skill-tree-item";
    el.style.paddingLeft = `${depth * 14}px`;
    const icon = skill.status === "validated" ? "\u2705" : "\u25CB";
    el.innerHTML = `<span class="skill-tree-item-icon">${icon}</span><span class="skill-tree-item-text">${_esc2(skill.description)}</span>`;
    el.title = `${skill.skill_id}
\u72B6\u6001: ${skill.status} | \u7F6E\u4FE1\u5EA6: ${skill.confidence}
\u52A0\u8F7D: ${skill.stats.loaded_count} \u6B21, \u6210\u529F: ${skill.stats.success_after_load} \u6B21`;
    parent.appendChild(el);
  }
  function _esc2(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }
  function _caretDown() {
    return '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M3.7 5.7L8 10 12.3 5.7 13.7 7.1 8 12.8 2.3 7.1z"/></svg>';
  }
  function _caretUp() {
    return '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M12.3 10.3L8 6 3.7 10.3 2.3 8.9 8 3.2 13.7 8.9z"/></svg>';
  }

  // frontendview/shared/main_panel/modules/skillCreate.js
  var _bus14;
  var _host6;
  var overlay2;
  var backdrop2;
  var closeBtn2;
  var modeTabs;
  var formManual;
  var formPath;
  var formUrl;
  var nameInput2;
  var descInput;
  var pathInput;
  var urlInput2;
  var proxyInput;
  var submitBtn;
  var cancelBtn2;
  var resultEl;
  var _mode = "manual";
  var _createTimer = null;
  function init16(deps2) {
    _bus14 = deps2.bus;
    _host6 = deps2.host;
    overlay2 = document.getElementById("skillCreateOverlay");
    if (!overlay2) return;
    backdrop2 = document.getElementById("skillCreateBackdrop");
    closeBtn2 = document.getElementById("skillCreateClose");
    modeTabs = overlay2.querySelectorAll(".skill-mode-tab");
    formManual = document.getElementById("skillFormManual");
    formPath = document.getElementById("skillFormPath");
    formUrl = document.getElementById("skillFormUrl");
    nameInput2 = document.getElementById("skillNameInput");
    descInput = document.getElementById("skillDescInput");
    pathInput = document.getElementById("skillPathInput");
    urlInput2 = document.getElementById("skillUrlInput");
    proxyInput = document.getElementById("skillProxyInput");
    submitBtn = document.getElementById("skillCreateSubmitBtn");
    cancelBtn2 = document.getElementById("skillCancelBtn");
    resultEl = document.getElementById("skillCreateResult");
    closeBtn2.addEventListener("click", _hide2);
    backdrop2.addEventListener("click", _hide2);
    cancelBtn2.addEventListener("click", _hide2);
    submitBtn.addEventListener("click", _handleCreate);
    modeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        _mode = tab.dataset.mode;
        modeTabs.forEach((t) => t.classList.toggle("active", t === tab));
        formManual.classList.toggle("hidden", _mode !== "manual");
        formPath.classList.toggle("hidden", _mode !== "path");
        formUrl.classList.toggle("hidden", _mode !== "url");
        _hideResult();
      });
    });
    _bus14.on("openSkillCreate", () => _show2());
    _bus14.on("skill_created", (msg) => {
      _clearTimer();
      const d = msg && msg.data || msg || {};
      if (d.ok) {
        _showResult(true, "\u5DF2\u521B\u5EFA skill: " + (d.name || ""));
        setTimeout(_hide2, 1200);
      } else {
        _showResult(false, d.error || "\u521B\u5EFA\u5931\u8D25");
      }
    });
  }
  function _show2() {
    overlay2.classList.remove("hidden");
    nameInput2.value = "";
    descInput.value = "";
    pathInput.value = "";
    urlInput2.value = "";
    proxyInput.value = "";
    _mode = "manual";
    modeTabs.forEach((t) => t.classList.toggle("active", t.dataset.mode === "manual"));
    formManual.classList.remove("hidden");
    formPath.classList.add("hidden");
    formUrl.classList.add("hidden");
    _hideResult();
    nameInput2.focus();
  }
  function _hide2() {
    overlay2.classList.add("hidden");
    _clearTimer();
  }
  function _handleCreate() {
    const payload = { mode: _mode };
    if (_mode === "manual") {
      const name = nameInput2.value.trim();
      const description = descInput.value.trim();
      if (!name) {
        _showResult(false, "name \u4E0D\u80FD\u4E3A\u7A7A");
        return;
      }
      payload.name = name;
      payload.description = description;
    } else if (_mode === "path") {
      const p = pathInput.value.trim();
      if (!p) {
        _showResult(false, "\u8DEF\u5F84\u4E0D\u80FD\u4E3A\u7A7A");
        return;
      }
      payload.path = p;
    } else if (_mode === "url") {
      const u = urlInput2.value.trim();
      if (!u) {
        _showResult(false, "URL \u4E0D\u80FD\u4E3A\u7A7A");
        return;
      }
      payload.url = u;
      payload.proxy = proxyInput.value.trim();
    }
    resultEl.classList.remove("hidden");
    resultEl.textContent = "\u521B\u5EFA\u4E2D...";
    resultEl.className = "mcp-test-result mcp-test-pending";
    _clearTimer();
    _createTimer = setTimeout(() => {
      _createTimer = null;
      _showResult(false, "\u521B\u5EFA\u8D85\u65F6\uFF1A\u672A\u6536\u5230\u540E\u7AEF\u54CD\u5E94\u3002\u8BF7\u786E\u8BA4\u6269\u5C55\u5DF2\u8FDE\u63A5\u5230\u540E\u7AEF\uFF08\u5148\u5728\u804A\u5929\u6846\u53D1\u4E00\u6761\u6D88\u606F\uFF09\u4E14\u540E\u7AEF\u5DF2\u5347\u7EA7\u3002");
    }, 45e3);
    _host6.send("createSkill", payload);
  }
  function _showResult(success, message) {
    resultEl.classList.remove("hidden");
    resultEl.textContent = message;
    resultEl.className = "mcp-test-result " + (success ? "mcp-test-ok" : "mcp-test-fail");
  }
  function _hideResult() {
    resultEl.classList.add("hidden");
  }
  function _clearTimer() {
    if (_createTimer) {
      clearTimeout(_createTimer);
      _createTimer = null;
    }
  }

  // frontendview/shared/main_panel/modules/skillDelete.js
  var _bus15;
  var _host7;
  var overlay3;
  var backdrop3;
  var closeBtn3;
  var listEl;
  var cancelBtn3;
  var resultEl2;
  var _userSkills = [];
  var _deleteTimer = null;
  var _pendingName = null;
  function init17(deps2) {
    _bus15 = deps2.bus;
    _host7 = deps2.host;
    overlay3 = document.getElementById("skillDeleteOverlay");
    if (!overlay3) return;
    backdrop3 = document.getElementById("skillDeleteBackdrop");
    closeBtn3 = document.getElementById("skillDeleteClose");
    listEl = document.getElementById("skillDeleteList");
    cancelBtn3 = document.getElementById("skillDeleteCancelBtn");
    resultEl2 = document.getElementById("skillDeleteResult");
    closeBtn3.addEventListener("click", _hide3);
    backdrop3.addEventListener("click", _hide3);
    cancelBtn3.addEventListener("click", _hide3);
    _bus15.on("openSkillDelete", () => _show3());
    _bus15.on("skillTreeData", (msg) => {
      const data = msg && msg.data || msg || {};
      const skills = Array.isArray(data.static_skills) ? data.static_skills : [];
      _userSkills = skills.filter(function(s) {
        return s && s.source === "user";
      });
      if (overlay3 && !overlay3.classList.contains("hidden")) _renderList();
    });
    _bus15.on("skill_deleted", (msg) => {
      _clearTimer2();
      const d = msg && msg.data || msg || {};
      if (d.ok) {
        _showResult2(true, "\u5DF2\u5220\u9664 skill: " + (d.name || ""));
        setTimeout(_hide3, 1200);
      } else {
        _showResult2(false, d.error || "\u5220\u9664\u5931\u8D25");
      }
    });
  }
  function _show3() {
    overlay3.classList.remove("hidden");
    _hideResult2();
    _renderList();
  }
  function _hide3() {
    overlay3.classList.add("hidden");
    _pendingName = null;
    _clearTimer2();
  }
  function _renderList() {
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!_userSkills.length) {
      const empty = document.createElement("div");
      empty.className = "slash-dropdown-empty";
      empty.textContent = "\u6682\u65E0\u7528\u6237\u81EA\u5B9A\u4E49 skill";
      listEl.appendChild(empty);
      return;
    }
    _userSkills.forEach(function(s) {
      const item = document.createElement("div");
      item.className = "slash-dropdown-item";
      const nameEl = document.createElement("span");
      nameEl.className = "slash-item-name";
      nameEl.textContent = "/" + s.name;
      const descEl = document.createElement("span");
      descEl.className = "slash-item-desc";
      descEl.textContent = s.description || "";
      item.appendChild(nameEl);
      item.appendChild(descEl);
      item.addEventListener("click", function() {
        _handleDelete(s.name);
      });
      listEl.appendChild(item);
    });
  }
  function _handleDelete(name) {
    if (!name) return;
    _pendingName = name;
    resultEl2.classList.remove("hidden");
    resultEl2.className = "mcp-test-result mcp-test-pending";
    resultEl2.innerHTML = "";
    const txt = document.createElement("span");
    txt.textContent = "\u786E\u8BA4\u5220\u9664 skill: " + name + " \uFF1F";
    const okBtn = document.createElement("button");
    okBtn.className = "mcp-btn mcp-btn-save";
    okBtn.textContent = "\u786E\u8BA4\u5220\u9664";
    okBtn.addEventListener("click", function() {
      _doDelete(name);
    });
    const cancelBtn4 = document.createElement("button");
    cancelBtn4.className = "mcp-btn mcp-btn-cancel";
    cancelBtn4.textContent = "\u53D6\u6D88";
    cancelBtn4.addEventListener("click", _cancelConfirm);
    const actions = document.createElement("div");
    actions.className = "mcp-form-actions";
    actions.style.marginTop = "4px";
    actions.appendChild(okBtn);
    actions.appendChild(cancelBtn4);
    resultEl2.appendChild(txt);
    resultEl2.appendChild(actions);
  }
  function _cancelConfirm() {
    _pendingName = null;
    _hideResult2();
  }
  function _doDelete(name) {
    _pendingName = null;
    resultEl2.classList.remove("hidden");
    resultEl2.textContent = "\u5220\u9664\u4E2D...";
    resultEl2.className = "mcp-test-result mcp-test-pending";
    _clearTimer2();
    _deleteTimer = setTimeout(function() {
      _deleteTimer = null;
      _showResult2(false, "\u5220\u9664\u8D85\u65F6\uFF1A\u672A\u6536\u5230\u540E\u7AEF\u54CD\u5E94\u3002\u8BF7\u786E\u8BA4\u6269\u5C55\u5DF2\u8FDE\u63A5\u5230\u540E\u7AEF\uFF08\u5148\u5728\u804A\u5929\u6846\u53D1\u4E00\u6761\u6D88\u606F\uFF09\u4E14\u540E\u7AEF\u5DF2\u5347\u7EA7\u3002");
    }, 15e3);
    _host7.send("deleteSkill", { name });
  }
  function _showResult2(success, message) {
    resultEl2.classList.remove("hidden");
    resultEl2.textContent = message;
    resultEl2.className = "mcp-test-result " + (success ? "mcp-test-ok" : "mcp-test-fail");
  }
  function _hideResult2() {
    resultEl2.classList.add("hidden");
  }
  function _clearTimer2() {
    if (_deleteTimer) {
      clearTimeout(_deleteTimer);
      _deleteTimer = null;
    }
  }

  // frontendview/shared/main_panel/modules/specCard.js
  var _bus16;
  var _host8;
  var _vscode7;
  var pendingSpec = null;
  function init18(deps2) {
    _bus16 = deps2.bus;
    _host8 = deps2.host;
    _vscode7 = deps2.vscode;
    _bus16.on("specReview", (msg) => {
      const data = msg.data || msg;
      pendingSpec = {
        spec_path: data.spec_path,
        spec_name: data.spec_name,
        summary: data.summary || "",
        files: data.files || []
      };
      if (!msg._isBackground) {
        renderSpecCard(pendingSpec);
      }
    });
    _bus16.on("taskStarted", (msg) => {
      if (msg._isBackground) return;
      if (pendingSpec) pendingSpec = null;
    });
    _bus16.on("session:save", ({ session: s }) => {
      if (s) s.pendingSpec = pendingSpec;
    });
    _bus16.on("session:load", ({ session: s }) => {
      pendingSpec = s && s.pendingSpec || null;
    });
    _bus16.on("ui:sessionSwitched", ({ session: s }) => {
      pendingSpec = s && s.pendingSpec || null;
    });
    _bus16.on("ui:clearSession", () => {
      pendingSpec = null;
    });
  }
  var MAX_VISIBLE_FILES = 5;
  function renderSpecCard(spec) {
    const el = document.createElement("div");
    el.className = "card-container spec-review-card";
    let bodyHtml = "";
    if (spec.summary) {
      bodyHtml += '<div class="spec-review-summary">' + escHtml(spec.summary) + "</div>";
    }
    if (spec.files && spec.files.length) {
      bodyHtml += '<div class="spec-review-files">';
      bodyHtml += '<div class="spec-review-files-title">\u6D89\u53CA\u6587\u4EF6</div>';
      bodyHtml += '<ul class="spec-review-file-list">';
      const visible = spec.files.slice(0, MAX_VISIBLE_FILES);
      visible.forEach((f) => {
        bodyHtml += '<li class="spec-review-file-item"><span class="spec-review-file-icon">\u25C7</span><span class="spec-review-file-path">' + escHtml(f) + "</span></li>";
      });
      if (spec.files.length > MAX_VISIBLE_FILES) {
        const remaining = spec.files.length - MAX_VISIBLE_FILES;
        bodyHtml += '<li class="spec-review-file-item spec-review-more">\u2026 \u53CA\u5176\u4ED6 ' + remaining + " \u4E2A\u6587\u4EF6</li>";
      }
      bodyHtml += "</ul></div>";
    }
    bodyHtml += '<div class="card-actions spec-review-actions"><button class="card-btn spec-review-btn" data-action="view">View Plan</button><button class="card-btn spec-review-btn" data-action="regenerate">Regenerate</button><button class="card-btn primary spec-review-btn" data-action="build">Build</button></div>';
    el.innerHTML = '<div class="card-header"><span class="spec-review-header-icon">\u25C6</span><span>Spec Review: ' + escHtml(spec.spec_name) + '</span><span class="toggle-icon">' + CHEVRON_SVG + '</span></div><div class="card-body">' + bodyHtml + "</div>";
    el.querySelector(".card-header").addEventListener("click", (e) => {
      if (e.target.closest(".spec-review-btn")) return;
      el.classList.toggle("collapsed");
    });
    const viewBtn = el.querySelector('[data-action="view"]');
    const regenBtn = el.querySelector('[data-action="regenerate"]');
    const buildBtn = el.querySelector('[data-action="build"]');
    viewBtn.addEventListener("click", () => {
      _vscode7.postMessage({ type: "openFile", path: spec.spec_path });
    });
    regenBtn.addEventListener("click", () => {
      disableActions(el);
      regenBtn.textContent += " \u2713";
      const autoQuery = `\u8BF7\u91CD\u65B0\u751F\u6210 ${spec.spec_path} \u7684\u8BBE\u8BA1\u65B9\u6848\u3002\u53C2\u8003\u4E4B\u524D\u7684\u65B9\u6848\u8FDB\u884C\u6539\u8FDB\u3002`;
      _host8.send("sendTask", {
        sessionId: getActiveSessionId(),
        query: autoQuery,
        mode: "spec"
      });
    });
    buildBtn.addEventListener("click", () => {
      disableActions(el);
      buildBtn.textContent += " \u2713";
      setMode("agent");
      const autoQuery = `\u8BF7\u6309\u7167 ${spec.spec_path} \u4E2D\u5DF2\u6279\u51C6\u7684\u8BBE\u8BA1\u65B9\u6848\u6267\u884C\u3002\u5148 read_file \u8BFB\u53D6\u65B9\u6848\uFF0C\u7136\u540E\u6309\u6B65\u9AA4\u6267\u884C\u3002`;
      _host8.send("sendTask", {
        sessionId: getActiveSessionId(),
        query: autoQuery,
        mode: "agent"
      });
    });
    insertEl(el);
    scrollBottom();
  }
  function disableActions(cardEl) {
    cardEl.querySelectorAll(".spec-review-btn").forEach((b) => {
      b.disabled = true;
    });
  }

  // frontendview/shared/main_panel/modules/toolTrace.js
  var _bus17;
  var toolTraceStream = null;
  var toolTraceCount = 0;
  var activeToolEls = {};
  var currentToolName2 = "";
  var TOOL_NAME_MAP2 = {
    read_file: "\u8BFB\u53D6\u6587\u4EF6",
    write_file: "\u5199\u5165\u6587\u4EF6",
    semantic_search: "\u8BED\u4E49\u641C\u7D22",
    grep_search: "\u6587\u672C\u641C\u7D22",
    shell_command: "\u6267\u884C\u547D\u4EE4",
    task: "\u5B50\u4EE3\u7406\u6267\u884C",
    transfer_to_agent: "\u4EE3\u7406\u5207\u6362",
    list_dir: "\u5217\u51FA\u76EE\u5F55",
    ls: "\u5217\u51FA\u76EE\u5F55",
    file_edit: "\u7F16\u8F91\u6587\u4EF6",
    run_sim: "\u6267\u884C\u4EFF\u771F",
    run_lint: "\u4EE3\u7801\u68C0\u67E5",
    check_coverage: "\u68C0\u67E5\u8986\u76D6\u7387",
    ask_user: "\u8BE2\u95EE\u7528\u6237",
    read_lints: "\u8BFB\u53D6\u8BCA\u65AD",
    str_replace: "\u66FF\u6362\u6587\u672C",
    glob: "\u641C\u7D22\u6587\u4EF6",
    write_todos: "\u66F4\u65B0\u8BA1\u5212",
    search_files: "\u641C\u7D22\u6587\u4EF6",
    verification_pipeline: "\u9A8C\u8BC1\u6D41\u6C34\u7EBF",
    sim_debug_loop: "\u4EFF\u771F\u8C03\u8BD5\u5FAA\u73AF",
    lint_fix_loop: "Lint \u4FEE\u590D\u5FAA\u73AF",
    web_search: "\u{1F50D} \u7F51\u7EDC\u641C\u7D22",
    code_execution: "\u26A1 \u4EE3\u7801\u6267\u884C",
    web_fetch: "\u{1F310} \u7F51\u9875\u83B7\u53D6"
  };
  var SUBAGENT_NAME_MAP = {
    "spec-agent": "Spec \u5206\u6790\u4E13\u5BB6",
    "arch-agent": "\u67B6\u6784\u8BBE\u8BA1\u4E13\u5BB6",
    "rtl-agent": "RTL \u4EE3\u7801\u4E13\u5BB6",
    "lint-agent": "Lint \u68C0\u67E5\u4E13\u5BB6",
    "tb-agent": "\u9A8C\u8BC1\u73AF\u5883\u4E13\u5BB6",
    "debug-agent": "\u8C03\u8BD5\u5206\u6790\u4E13\u5BB6",
    "coverage-agent": "\u8986\u76D6\u7387\u4E13\u5BB6",
    "analog-agent": "\u6A21\u62DF\u8BBE\u8BA1\u4E13\u5BB6"
  };
  function getFriendlyToolName(name) {
    return TOOL_NAME_MAP2[name] || name;
  }
  function getToolLabel(name) {
    const friendly = TOOL_NAME_MAP2[name];
    return friendly ? friendly + " (" + name + ")" : name;
  }
  function getFriendlyAgentName(raw) {
    return SUBAGENT_NAME_MAP[raw] || null;
  }
  function formatToolArgs(args) {
    if (!args) return "";
    try {
      if (typeof args === "string") return truncStr(args, 40);
      const parts = [];
      if (args.path) parts.push("\u8DEF\u5F84: " + args.path);
      else if (args.file_path) parts.push("\u6587\u4EF6: " + args.file_path);
      else if (args.rtl_path) parts.push("RTL: " + args.rtl_path);
      if (args.command) parts.push("\u547D\u4EE4: " + truncStr(args.command, 30));
      if (args.pattern) parts.push("\u6B63\u5219: " + truncStr(args.pattern, 30));
      if (args.query) parts.push("\u67E5\u8BE2: " + truncStr(args.query, 30));
      if (args.subagent_type || args.agent_name) {
        const agent = (args.subagent_type || args.agent_name).replace(/-agent$/, "").replace(/_agent$/, "");
        parts.push("Agent: " + agent);
      }
      if (args.description) parts.push("\u63CF\u8FF0: " + truncStr(args.description, 30));
      if (parts.length === 0) {
        const keys = Object.keys(args);
        if (keys.length > 0) {
          const val = args[keys[0]];
          parts.push(keys[0] + ": " + (typeof val === "object" ? "[...]" : truncStr(String(val), 30)));
        }
      }
      return parts.join(", ");
    } catch (e) {
      return "";
    }
  }
  function describeToolCall(name, args) {
    if (!name) return "\u5DE5\u5177\u8C03\u7528";
    const friendly = TOOL_NAME_MAP2[name];
    let desc = friendly ? friendly + " (" + name + ")" : name;
    const af = formatToolArgs(args);
    if (af) desc += " \u2014 " + af;
    return desc;
  }
  function init19(deps2) {
    _bus17 = deps2.bus;
    _bus17.on("toolStart", (msg) => {
      renderToolStart(msg.data || msg);
    });
    _bus17.on("toolResult", (msg) => {
      renderToolResult(msg.data || msg);
    });
    _bus17.on("subagentEvent", (msg) => {
      renderSubagentEvent(msg.data || msg);
    });
    _bus17.on("modelTurnStart", () => {
      resetModelBoxRef();
      finalizeToolTrace();
    });
    _bus17.on("session:save", ({ session: s }) => {
      if (!s) return;
      s.toolTraceStream = toolTraceStream;
      s.toolTraceCount = toolTraceCount;
      s.activeToolEls = activeToolEls;
      s.currentToolName = currentToolName2;
    });
    _bus17.on("session:load", ({ session: s }) => {
      if (!s) return;
      toolTraceStream = s.toolTraceStream || null;
      toolTraceCount = s.toolTraceCount || 0;
      activeToolEls = s.activeToolEls || {};
      currentToolName2 = s.currentToolName || "";
    });
    _bus17.on("ui:clearSession", () => {
      toolTraceStream = null;
      toolTraceCount = 0;
      activeToolEls = {};
      currentToolName2 = "";
    });
    _bus17.on("taskStarted", () => {
      currentToolName2 = "";
    });
  }
  function resetModelBoxRef() {
    _bus17.emit("ui:resetModelBox", {});
  }
  function ensureToolTrace() {
    if (toolTraceStream && toolTraceStream.parentNode) return toolTraceStream;
    const box = document.createElement("div");
    box.className = "tool-trace-stream collapsed";
    box.innerHTML = '<div class="tool-trace-header"><span class="tool-trace-caret">' + CHEVRON_SVG + '</span><span class="tool-trace-meta">\u5DE5\u5177\u8FC7\u7A0B</span><span class="tool-trace-preview">\u7B49\u5F85\u5DE5\u5177\u8C03\u5EA6...</span></div><div class="tool-trace-body"></div>';
    box.querySelector(".tool-trace-header").addEventListener("click", () => box.classList.toggle("collapsed"));
    insertEl(box);
    toolTraceStream = box;
    toolTraceCount = 0;
    return box;
  }
  function finalizeToolTrace() {
    if (toolTraceStream) {
      toolTraceStream.classList.add("collapsed");
    }
    toolTraceStream = null;
    toolTraceCount = 0;
    activeToolEls = {};
  }
  function _updateToolDetail(el) {
    if (!el || el.classList.contains("tool-inline-run")) return;
    const roleLog = el.getAttribute("data-rolelog") || "";
    const resultLog = el.getAttribute("data-resultlog") || "";
    const detailDiv = el.querySelector(".tool-trace-detail");
    if (!detailDiv) return;
    const combined = roleLog && resultLog ? roleLog + "\n\n" + resultLog : roleLog || resultLog;
    detailDiv.textContent = truncStr(combined, 4e3);
    if (roleLog) el.classList.add("expanded");
  }
  function _appendRoleInvokerLine(parentEl, line) {
    if (!parentEl || parentEl.classList.contains("tool-inline-run")) return;
    const prev = parentEl.getAttribute("data-rolelog") || "";
    const next = prev ? prev + "\n" + line : line;
    parentEl.setAttribute("data-rolelog", next);
    _updateToolDetail(parentEl);
  }
  function renderToolStart(data) {
    try {
      const name = data.tool_name || "";
      const id = data.tool_id || "t_" + Date.now();
      let args = data.args || {};
      if (typeof args === "string") {
        try {
          args = JSON.parse(args);
        } catch (e) {
          args = {};
        }
      }
      const summary = data.summary || describeToolCall(name, args);
      currentToolName2 = name;
      const isTask = name === "task" || name === "transfer_to_agent";
      if (isTask) {
        const card = document.createElement("div");
        card.className = "tool-inline-run collapsed";
        card.setAttribute("data-tool-id", id);
        const rawAgentName = String(args.subagent_type || args.agent_name || name);
        const friendlyAgent = getFriendlyAgentName(rawAgentName);
        let agentLabel = friendlyAgent || rawAgentName.replace(/-agent$/, "").replace(/_agent$/, "").toUpperCase();
        if (agentLabel === "TASK" || agentLabel === "TRANSFER_TO_AGENT") agentLabel = "\u5B50\u4EE3\u7406";
        const taskDesc = args.description || (typeof args.prompt === "string" ? truncStr(args.prompt, 80) : summary);
        const agentIcon = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM2.5 8a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0z"/><path d="M5.5 6a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1h-5zM5.5 9a.5.5 0 0 0 0 1h3a.5.5 0 0 0 0-1h-3z"/></svg>';
        card.innerHTML = '<div class="tool-inline-head"><span class="tool-inline-icon">' + agentIcon + '</span><span class="tool-inline-title">' + escHtml(agentLabel) + '</span><span class="tool-inline-state running">\u8FD0\u884C\u4E2D</span><button class="tool-inline-toggle">' + CHEVRON_SVG + '</button></div><div class="tool-inline-body"><div class="tool-inline-desc">' + escHtml(taskDesc) + '</div><pre class="tool-inline-result">\u7B49\u5F85\u5B50\u4EE3\u7406\u8F93\u51FA...</pre></div>';
        card.querySelector(".tool-inline-head").addEventListener("click", () => card.classList.toggle("collapsed"));
        insertEl(card);
        activeToolEls[id] = card;
        _bus17.emit("ui:toolNameChanged", { name: friendlyAgent || name });
        return;
      }
      const box = ensureToolTrace();
      const body = box.querySelector(".tool-trace-body");
      toolTraceCount++;
      const item = document.createElement("div");
      item.className = "tool-trace-item pending";
      item.setAttribute("data-tool-id", id);
      item.setAttribute("data-rolelog", "");
      item.setAttribute("data-resultlog", "");
      item.innerHTML = '<div class="tool-trace-main">[' + timeLabel() + "] " + escHtml(summary) + '</div><div class="tool-trace-detail"></div>';
      item.addEventListener("click", () => item.classList.toggle("expanded"));
      body.appendChild(item);
      activeToolEls[id] = item;
      box.querySelector(".tool-trace-meta").textContent = "\u5DE5\u5177\u8FC7\u7A0B \xB7 " + toolTraceCount + " \u6761";
      box.querySelector(".tool-trace-preview").textContent = summary;
      _bus17.emit("ui:toolNameChanged", { name });
      scrollBottom();
    } catch (err) {
      console.error("renderToolStart error:", err);
    }
  }
  function renderToolResult(data) {
    const id = data.tool_id || "";
    const name = data.tool_name || "";
    const friendlyName = getFriendlyToolName(name);
    const rawContent = data.content || "";
    const isError = data.is_error;
    const el = activeToolEls[id];
    currentToolName2 = "";
    let displayContent = rawContent;
    if (typeof rawContent === "object") displayContent = JSON.stringify(rawContent);
    const summaryText = data.summary || truncStr(displayContent, 80);
    if (!el) {
      const box = ensureToolTrace();
      const body = box.querySelector(".tool-trace-body");
      const item = document.createElement("div");
      item.className = "tool-trace-item " + (isError ? "error" : "done");
      item.innerHTML = '<div class="tool-trace-main">[' + timeLabel() + "] " + escHtml(friendlyName) + " \xB7 " + escHtml(summaryText) + '</div><div class="tool-trace-detail">' + escHtml(truncStr(displayContent, 2e3)) + "</div>";
      item.addEventListener("click", () => item.classList.toggle("expanded"));
      body.appendChild(item);
      scrollBottom();
      return;
    }
    if (el.classList.contains("tool-inline-run")) {
      const stateEl = el.querySelector(".tool-inline-state");
      stateEl.textContent = isError ? "\u9519\u8BEF" : "\u5B8C\u6210";
      stateEl.className = "tool-inline-state " + (isError ? "error" : "done");
      const resultEl3 = el.querySelector(".tool-inline-result");
      if (resultEl3 && name !== "task" && name !== "transfer_to_agent") {
        resultEl3.textContent = truncStr(displayContent, 2e3);
      }
      delete activeToolEls[id];
      scrollBottom();
      return;
    }
    el.classList.remove("pending");
    el.classList.add(isError ? "error" : "done");
    const mainDiv = el.querySelector(".tool-trace-main");
    const currentMainText = mainDiv ? mainDiv.textContent : "";
    const titlePart = currentMainText.split(" \xB7 ")[0] || "[" + timeLabel() + "] " + friendlyName;
    if (mainDiv) mainDiv.textContent = titlePart + " \xB7 " + escHtml(summaryText);
    el.setAttribute("data-resultlog", truncStr(displayContent, 2e3));
    _updateToolDetail(el);
    if (toolTraceStream) {
      const preview = toolTraceStream.querySelector(".tool-trace-preview");
      if (preview) preview.textContent = (isError ? "\u2717 " : "\u2713 ") + escHtml(truncStr(summaryText, 60));
    }
    delete activeToolEls[id];
    scrollBottom();
  }
  function renderSubagentEvent(data) {
    const area = getMsgArea();
    if (!data || !area) return;
    if (data.is_role_invoker && data.parent_tool_id) {
      const parentEl = activeToolEls[data.parent_tool_id] || area.querySelector('[data-tool-id="' + data.parent_tool_id + '"]');
      if (!parentEl) return;
      const roleName = getFriendlyAgentName(data.role_name || "") || (data.role_name || "\u5B50\u89D2\u8272");
      const toolLabel = data.tool_name ? getToolLabel(data.tool_name) : "";
      let line = "";
      if (data.kind === "role_start") {
        line = "[\u89D2\u8272] " + roleName + " \u542F\u52A8";
      } else if (data.kind === "role_end") {
        line = "[\u89D2\u8272] " + roleName + " \u5B8C\u6210: " + truncStr(data.summary || "", 200);
      } else if (data.kind === "tool_start") {
        line = "[" + roleName + "] " + toolLabel + "...";
      } else if (data.kind === "tool_end") {
        line = "[" + roleName + "] " + toolLabel + ": " + truncStr(data.summary || "", 200);
      }
      if (line) {
        _appendRoleInvokerLine(parentEl, line);
        scrollBottom();
      }
      return;
    }
    const cards = area.querySelectorAll(".tool-inline-run");
    if (!cards.length) return;
    const card = data.task_id ? area.querySelector('[data-tool-id="' + data.task_id + '"]') || cards[cards.length - 1] : cards[cards.length - 1];
    const resultEl3 = card.querySelector(".tool-inline-result");
    if (!resultEl3) return;
    const kind = data.kind || "";
    if (kind === "stream" || data.is_delta) {
      let prev = resultEl3.getAttribute("data-raw") || "";
      if (prev === "\u7B49\u5F85\u5B50\u4EE3\u7406\u8F93\u51FA...") prev = "";
      const next = prev + (data.content || "");
      resultEl3.setAttribute("data-raw", next);
      resultEl3.textContent = next;
    } else if (kind === "tool_start") {
      let prev = resultEl3.getAttribute("data-raw") || "";
      if (prev === "\u7B49\u5F85\u5B50\u4EE3\u7406\u8F93\u51FA...") prev = "";
      const line = "\n[\u5DE5\u5177] " + getToolLabel(data.tool_name || "") + "...";
      resultEl3.setAttribute("data-raw", prev + line);
      resultEl3.textContent = prev + line;
    } else if (kind === "tool_end") {
      let prev = resultEl3.getAttribute("data-raw") || "";
      const line = "\n[\u7ED3\u679C] " + getToolLabel(data.tool_name || "") + ": " + truncStr(data.summary || data.preview || "", 200);
      resultEl3.setAttribute("data-raw", prev + line);
      resultEl3.textContent = prev + line;
    } else if (data.content) {
      resultEl3.setAttribute("data-raw", data.content);
      resultEl3.textContent = data.content;
    }
    scrollBottom();
  }

  // frontendview/shared/title_bar/index.js
  var ICONS = Object.freeze({
    newSession: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M7 2h2v5h5v2H9v5H7V9H2V7h5V2z"/></svg>',
    history: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 2a6 6 0 1 1-5.2 3H1l2.5-2.5L6 5H3.9A4.5 4.5 0 1 0 8 3.5V2Zm-.75 3h1.5v3.1l2.1 1.25-.75 1.3-2.85-1.7V5Z"/></svg>',
    settings: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9 1v1.1c.6.2 1.1.5 1.6.9l1-.6 1.4 2.4-1 .6c.1.3.1.7.1 1s0 .7-.1 1l1 .6-1.4 2.4-1-.6c-.5.4-1 .7-1.6.9V14H7v-1.1c-.6-.2-1.1-.5-1.6-.9l-1 .6L3 10.2l1-.6a4.9 4.9 0 0 1 0-2l-1-.6 1.4-2.4 1 .6c.5-.4 1-.7 1.6-.9V1h2ZM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/></svg>',
    mcp: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6 1h1.5v4H9V1h1.5v4H12v1.5h-1v1A3.5 3.5 0 0 1 8.75 10.8V15h-1.5v-4.2A3.5 3.5 0 0 1 5 7.5v-1H4V5h2V1Zm.5 5.5v1a2 2 0 0 0 4 0v-1h-4Z"/></svg>',
    clear: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3 2h10v1.5H3V2Zm1 3h8l-.7 9H4.7L4 5Zm2 1.5.4 6h3.2l.4-6H6Z"/></svg>',
    closeAll: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="m4.7 3.6 3.3 3.3 3.3-3.3 1.1 1.1L9.1 8l3.3 3.3-1.1 1.1L8 9.1l-3.3 3.3-1.1-1.1L6.9 8 3.6 4.7l1.1-1.1Z"/></svg>',
    disconnect: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M7.25 1h1.5v7h-1.5V1ZM4.4 3.1l.9 1.2a4.5 4.5 0 1 0 5.4 0l.9-1.2a6 6 0 1 1-7.2 0Z"/></svg>'
  });
  var TITLE_BAR_ACTIONS = Object.freeze([
    { command: "chipos.newSession", icon: ICONS.newSession, label: "\u65B0\u5EFA\u4F1A\u8BDD" },
    { command: "chipos.sessionHistory", icon: ICONS.history, label: "\u4F1A\u8BDD\u5386\u53F2", showInSolo: false },
    { command: "chipos.openSettings", icon: ICONS.settings, label: "\u8BBE\u7F6E" },
    { command: "chipos.openMcpSettings", icon: ICONS.mcp, label: "MCP Servers" },
    { command: "chipos.clearHistory", icon: ICONS.clear, label: "\u6E05\u7406\u5F53\u524D\u5BF9\u8BDD" },
    { command: "chipos.closeAllSessions", icon: ICONS.closeAll, label: "\u5173\u95ED\u6240\u6709\u4F1A\u8BDD" },
    { command: "chipos.disconnect", icon: ICONS.disconnect, label: "\u65AD\u5F00\u8FDE\u63A5" }
  ]);
  function createSharedTitleBar({ bus: bus2, host: host2, layout: layout2 }) {
    let layoutRequestFrame = 0;
    function renderActions() {
      const container = document.getElementById("soloConversationTitleActions");
      if (!container) {
        return;
      }
      const solo = layout2.state.surfaceMode === "solo";
      container.replaceChildren(...TITLE_BAR_ACTIONS.filter((action) => !solo || action.showInSolo !== false).map((action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "solo-bar-action solo-conversation-title-action";
        button.dataset.command = action.command;
        button.title = action.label;
        button.setAttribute("aria-label", action.label);
        button.innerHTML = action.icon;
        button.addEventListener("click", () => host2.send("executeTitleBarCommand", { command: action.command }));
        return button;
      }));
    }
    function applyTitleBarLayout(message) {
      const data = message?.data ?? message ?? {};
      const titleBarHeight = Number(data.titleBarHeight);
      const modeSwitcherLeft = Number(data.modeSwitcherLeft);
      const modeSwitcherWidth = Number(data.modeSwitcherWidth);
      if (Number.isFinite(titleBarHeight) && titleBarHeight >= 24 && titleBarHeight <= 64) {
        document.body.style.setProperty("--solo-title-bar-height", `${titleBarHeight}px`);
      }
      if (Number.isFinite(modeSwitcherLeft) && modeSwitcherLeft >= 0) {
        document.body.style.setProperty("--solo-mode-switcher-left", `${modeSwitcherLeft}px`);
      }
      if (Number.isFinite(modeSwitcherWidth) && modeSwitcherWidth > 0) {
        document.body.style.setProperty("--solo-mode-switcher-width", `${modeSwitcherWidth}px`);
      }
    }
    function requestTitleBarLayout() {
      if (layoutRequestFrame) {
        cancelAnimationFrame(layoutRequestFrame);
      }
      layoutRequestFrame = requestAnimationFrame(() => {
        layoutRequestFrame = 0;
        host2.send("requestTitleBarLayout");
      });
    }
    function initialize() {
      document.getElementById("soloConversationHistoryBack")?.addEventListener("click", () => {
        document.getElementById("soloHistoryBack")?.click();
      });
      bus2.on("titleBarLayout", applyTitleBarLayout);
      for (const eventName of ["surfaceModePrepare", "surfaceModeCommit"]) {
        bus2.on(eventName, () => {
          requestAnimationFrame(renderActions);
          requestTitleBarLayout();
        });
      }
      window.addEventListener("resize", requestTitleBarLayout);
      renderActions();
      requestTitleBarLayout();
    }
    return { initialize, renderActions, requestTitleBarLayout };
  }

  // frontendview/solo_view/artifact_region/index.js
  var TOOL_DEFINITIONS = Object.freeze({
    files: { label: "Editor", itemTabs: true, supportsCloseItem: true, supportsNewItem: true },
    terminal: { label: "Terminal" },
    browser: { label: "Browser", itemTabs: true, supportsCloseItem: true, supportsNewItem: true },
    changes: { label: "Changes", itemTabs: true }
  });
  var NATIVE_TOOL_KINDS = /* @__PURE__ */ new Set(["files", "terminal", "browser"]);
  function createArtifactRegion({ bus: bus2, host: host2, layout: layout2 }) {
    const artifactOutputs = /* @__PURE__ */ new Map();
    const toolGroups = /* @__PURE__ */ new Map();
    let activeToolKind = "";
    let layoutFrame = 0;
    let lastLayout = "";
    let lastBarHeight = 0;
    let nativeBottomPanelVisible = false;
    let nativeRightSideBarVisible = false;
    function itemId(item, fallbackIndex = 0) {
      if (item == null) {
        return `item-${fallbackIndex}`;
      }
      if (typeof item === "string" || typeof item === "number") {
        return String(item);
      }
      return String(item.id ?? item.item ?? item.path ?? item.uri ?? item.name ?? `item-${fallbackIndex}`);
    }
    function normalizeItem(item, fallbackIndex = 0) {
      const id = itemId(item, fallbackIndex);
      if (item == null || typeof item === "string" || typeof item === "number") {
        return { id, label: String(item ?? id) };
      }
      return { ...item, id, label: String(item.label ?? item.name ?? item.title ?? item.path ?? item.uri ?? id) };
    }
    function ensureGroup(kind) {
      const definition = TOOL_DEFINITIONS[kind];
      if (!definition) {
        return void 0;
      }
      let group = toolGroups.get(kind);
      if (!group) {
        group = {
          activeItemId: "",
          items: /* @__PURE__ */ new Map(),
          kind,
          label: definition.label,
          supportsCloseItem: definition.supportsCloseItem === true,
          supportsNewItem: definition.supportsNewItem === true
        };
        toolGroups.set(kind, group);
      }
      return group;
    }
    function upsertItem(kind, item, activate = false) {
      const group = ensureGroup(kind);
      if (!group || item == null) {
        return;
      }
      const normalized = normalizeItem(item, group.items.size);
      group.items.set(normalized.id, normalized);
      if (activate || !group.activeItemId) {
        group.activeItemId = normalized.id;
      }
      if (!activeToolKind) {
        activeToolKind = kind;
      }
    }
    function isArtifactNativeToolVisible(kind = activeToolKind) {
      return layout2.state.surfaceMode === "solo" && layout2.state.artifactVisible && toolGroups.has(kind) && NATIVE_TOOL_KINDS.has(kind);
    }
    function emitLayout(force = false, visibleOverride) {
      const region = document.getElementById("soloArtifactRegion");
      const chrome = document.getElementById("soloArtifactChrome");
      const main = document.getElementById("soloArtifactMain");
      if (!region || !chrome || !main) {
        return;
      }
      const regionVisible = layout2.state.surfaceMode === "solo" && layout2.state.artifactVisible;
      const visible = typeof visibleOverride === "boolean" ? visibleOverride : isArtifactNativeToolVisible();
      const regionRect = region.getBoundingClientRect();
      const chromeRect = chrome.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      if (regionVisible && (chromeRect.height > 0 || mainRect.top > regionRect.top)) {
        lastBarHeight = Math.round(Math.max(chromeRect.bottom, mainRect.top) - regionRect.top);
      }
      const barHeight = Math.max(0, lastBarHeight);
      const width = regionVisible ? Math.max(0, Math.round(regionRect.width)) : 0;
      main.dataset.barHeight = String(barHeight);
      const payload = {
        barHeight,
        bottomPanelVisible: nativeBottomPanelVisible,
        rightSideBarVisible: nativeRightSideBarVisible,
        visible,
        width
      };
      const serialized = JSON.stringify(payload);
      if (force || serialized !== lastLayout) {
        lastLayout = serialized;
        host2.send("soloArtifactLayout", payload);
      }
    }
    function flushLayout(force = false, visibleOverride) {
      if (layoutFrame) {
        cancelAnimationFrame(layoutFrame);
      }
      layoutFrame = 0;
      emitLayout(force, visibleOverride);
    }
    function scheduleLayout(force = false) {
      if (layoutFrame) {
        cancelAnimationFrame(layoutFrame);
      }
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0;
        emitLayout(force);
      });
    }
    function sendTool(kind, action, item) {
      if (!TOOL_DEFINITIONS[kind]) {
        return;
      }
      const payload = { action, kind };
      if (item != null && item !== "") {
        payload.item = typeof item === "object" ? item.id : item;
      }
      host2.send("soloArtifactTool", payload);
      flushLayout();
    }
    function activateTool(kind, selectedItemId, notifyHost = true) {
      const group = toolGroups.get(kind);
      if (!group) {
        return;
      }
      activeToolKind = kind;
      if (selectedItemId != null && group.items.has(String(selectedItemId))) {
        group.activeItemId = String(selectedItemId);
      }
      renderToolState();
      if (notifyHost) {
        sendTool(kind, "activate", group.activeItemId || void 0);
      }
    }
    function createTool(kind) {
      if (toolGroups.has(kind)) {
        activateTool(kind);
        return;
      }
      if (!ensureGroup(kind)) {
        return;
      }
      activeToolKind = kind;
      renderToolState();
      sendTool(kind, kind === "files" ? "activate" : "new");
    }
    function closeTool(kind) {
      const group = toolGroups.get(kind);
      if (!group) {
        return;
      }
      const wasActive = activeToolKind === kind;
      toolGroups.delete(kind);
      if (wasActive) {
        const remainingKinds = Array.from(toolGroups.keys());
        activeToolKind = remainingKinds[remainingKinds.length - 1] || "";
      }
      renderToolState();
      if (wasActive && activeToolKind) {
        const nextGroup = toolGroups.get(activeToolKind);
        sendTool(activeToolKind, "activate", nextGroup?.activeItemId || void 0);
      }
      host2.send("soloArtifactTool", { action: "close", kind });
      if (!wasActive || !activeToolKind) {
        flushLayout();
      }
    }
    function createToolItem() {
      const group = toolGroups.get(activeToolKind);
      if (!group?.supportsNewItem) {
        return;
      }
      host2.send("soloArtifactTool", { action: "new", kind: activeToolKind });
    }
    function closeToolItem(kind, itemId2) {
      const group = toolGroups.get(kind);
      if (!group?.supportsCloseItem) {
        return;
      }
      host2.send("soloArtifactTool", { action: "closeItem", item: itemId2, kind });
    }
    function toggleNativeCompanion(companion) {
      if (companion === "bottomPanel") {
        nativeBottomPanelVisible = !nativeBottomPanelVisible;
      } else {
        nativeRightSideBarVisible = !nativeRightSideBarVisible;
      }
      renderToolState();
      flushLayout(true);
    }
    function renderToolState() {
      const toolTabs = document.getElementById("soloArtifactToolTabs");
      const toolItemTabs = document.getElementById("soloArtifactToolItemTabs");
      const newToolItem = document.getElementById("soloArtifactNewToolItem");
      const editorCompanionActions = document.getElementById("soloArtifactEditorCompanionActions");
      if (!toolTabs || !toolItemTabs) {
        return;
      }
      toolTabs.replaceChildren(...Array.from(toolGroups.values()).map((group) => {
        const shell = document.createElement("div");
        shell.className = "solo-artifact-tool-tab-shell";
        const button = document.createElement("button");
        const selected = group.kind === activeToolKind;
        button.type = "button";
        button.className = "solo-artifact-tool-tab";
        button.dataset.soloArtifactToolKind = group.kind;
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
        button.textContent = group.label;
        button.addEventListener("click", () => activateTool(group.kind));
        const close2 = document.createElement("button");
        close2.type = "button";
        close2.className = "solo-artifact-tool-close";
        close2.setAttribute("aria-label", `\u5173\u95ED ${group.label}`);
        close2.title = `\u5173\u95ED ${group.label}`;
        close2.textContent = "\xD7";
        close2.addEventListener("click", () => closeTool(group.kind));
        shell.append(button, close2);
        return shell;
      }));
      const activeGroup = toolGroups.get(activeToolKind);
      const activeDefinition = TOOL_DEFINITIONS[activeToolKind];
      const activeItems = activeGroup ? Array.from(activeGroup.items.values()) : [];
      toolItemTabs.replaceChildren(...activeItems.map((item) => {
        const shell = document.createElement("div");
        shell.className = "solo-artifact-inner-tab-shell";
        shell.setAttribute("role", "presentation");
        const button = document.createElement("button");
        const selected = item.id === activeGroup.activeItemId;
        button.type = "button";
        button.className = "solo-artifact-inner-tab";
        button.dataset.soloArtifactToolItem = item.id;
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
        button.textContent = item.label;
        button.title = item.title || item.path || item.uri || item.label;
        button.addEventListener("click", () => activateTool(activeGroup.kind, item.id));
        shell.append(button);
        if (activeGroup.supportsCloseItem) {
          const close2 = document.createElement("button");
          close2.type = "button";
          close2.className = "solo-artifact-inner-tab-close";
          close2.setAttribute("aria-label", `\u5173\u95ED ${item.label}`);
          close2.title = `\u5173\u95ED ${item.label}`;
          close2.textContent = "\xD7";
          close2.addEventListener("click", (event) => {
            event.stopPropagation();
            closeToolItem(activeGroup.kind, item.id);
          });
          shell.append(close2);
        }
        return shell;
      }));
      newToolItem?.classList.toggle("hidden", !activeGroup?.supportsNewItem);
      newToolItem?.setAttribute("title", `\u65B0\u5EFA ${activeGroup?.label || "\u9879\u76EE"}`);
      newToolItem?.setAttribute("aria-label", `\u65B0\u5EFA ${activeGroup?.label || "\u9879\u76EE"}`);
      document.body.classList.toggle("solo-artifact-has-tool", !!activeGroup);
      document.body.classList.toggle("solo-artifact-has-active-tool-bar", !!activeDefinition?.itemTabs || activeToolKind === "files");
      editorCompanionActions?.classList.toggle("hidden", activeToolKind !== "files");
      const bottomPanelButton = document.getElementById("soloArtifactToggleBottomPanel");
      bottomPanelButton?.setAttribute("aria-pressed", String(nativeBottomPanelVisible));
      bottomPanelButton?.setAttribute("title", nativeBottomPanelVisible ? "\u6536\u8D77\u5E95\u90E8\u9762\u677F" : "\u5C55\u5F00\u5E95\u90E8\u9762\u677F");
      bottomPanelButton?.setAttribute("aria-label", nativeBottomPanelVisible ? "\u6536\u8D77\u5E95\u90E8\u9762\u677F" : "\u5C55\u5F00\u5E95\u90E8\u9762\u677F");
      const rightSideBarButton = document.getElementById("soloArtifactToggleRightSideBar");
      rightSideBarButton?.setAttribute("aria-pressed", String(nativeRightSideBarVisible));
      rightSideBarButton?.setAttribute("title", nativeRightSideBarVisible ? "\u6536\u8D77\u53F3\u4FA7\u8FB9\u680F" : "\u5C55\u5F00\u53F3\u4FA7\u8FB9\u680F");
      rightSideBarButton?.setAttribute("aria-label", nativeRightSideBarVisible ? "\u6536\u8D77\u53F3\u4FA7\u8FB9\u680F" : "\u5C55\u5F00\u53F3\u4FA7\u8FB9\u680F");
      layout2.apply();
      scheduleLayout();
    }
    function applyToolState(data) {
      if (!data || typeof data !== "object") {
        return;
      }
      const groups = Array.isArray(data.groups) ? data.groups : data.kind ? [data] : [];
      if (data.replaceEditorGroups === true) {
        const incomingKinds = new Set(groups.map((group) => group?.kind));
        for (const kind of ["files", "browser"]) {
          if (!incomingKinds.has(kind)) {
            toolGroups.delete(kind);
          }
        }
        if (!toolGroups.has(activeToolKind)) {
          const remainingKinds = Array.from(toolGroups.keys());
          activeToolKind = remainingKinds[remainingKinds.length - 1] || "";
        }
      }
      for (const incoming of groups) {
        const group = ensureGroup(incoming?.kind);
        if (!group) {
          continue;
        }
        if (typeof incoming.supportsCloseItem === "boolean") {
          group.supportsCloseItem = incoming.supportsCloseItem;
        }
        if (typeof incoming.supportsNewItem === "boolean") {
          group.supportsNewItem = incoming.supportsNewItem;
        }
        if (incoming.replace !== false) {
          group.items.clear();
        }
        const items2 = Array.isArray(incoming.items) ? incoming.items : [];
        items2.forEach((item, index) => upsertItem(group.kind, item, false, index));
        const activeItemId = incoming.activeItemId ?? incoming.activeItem ?? incoming.item;
        if (activeItemId != null) {
          const normalizedId = itemId(activeItemId);
          if (group.items.has(normalizedId)) {
            group.activeItemId = normalizedId;
          }
        }
        if (!group.items.has(group.activeItemId)) {
          group.activeItemId = group.items.keys().next().value || "";
        }
      }
      if (TOOL_DEFINITIONS[data.activeKind]) {
        ensureGroup(data.activeKind);
        activeToolKind = data.activeKind;
      }
      renderToolState();
      flushLayout();
    }
    function renderArtifactOutputs() {
      const hostElement = document.getElementById("soloArtifactOutputItems");
      const countElement = document.getElementById("soloArtifactOutputCount");
      if (!hostElement || !countElement) {
        return;
      }
      const items2 = Array.from(artifactOutputs.values()).slice(-12).reverse();
      countElement.textContent = String(items2.length);
      if (!items2.length) {
        hostElement.innerHTML = '<p class="solo-artifact-output-empty">\u9884\u89C8\u3001\u62A5\u544A\u548C\u751F\u6210\u6587\u4EF6\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002</p>';
        return;
      }
      hostElement.replaceChildren(...items2.map((item) => {
        const button = document.createElement("button");
        button.className = "solo-artifact-output-item";
        button.type = "button";
        button.textContent = item.label;
        button.title = item.path || item.label;
        if (item.path) {
          button.addEventListener("click", () => {
            const filesGroup = ensureGroup("files");
            upsertItem("files", { id: item.path, label: String(item.path).split(/[\\/]/).pop() || item.path, path: item.path }, true);
            activeToolKind = "files";
            renderToolState();
            sendTool("files", "activate", filesGroup?.activeItemId || item.path);
            host2.send("openFile", { path: item.path });
          });
        }
        return button;
      }));
    }
    function rememberArtifactOutput(key, label, path) {
      artifactOutputs.set(key, { label, path });
      renderArtifactOutputs();
    }
    function handleFileChanges(message) {
      const files = message?.data?.files || [];
      const filesGroup = toolGroups.get("files");
      const changesGroup = toolGroups.get("changes");
      filesGroup?.items.clear();
      changesGroup?.items.clear();
      for (const file of files) {
        if (!file?.path) {
          continue;
        }
        const added = Number(file.additions || file.added || 0);
        const removed = Number(file.deletions || file.removed || 0);
        const summary = added || removed ? `  +${added} \u2212${removed}` : "";
        rememberArtifactOutput(`file:${file.path}`, `${file.path}${summary}`, file.path);
        const label = String(file.path).split(/[\\/]/).pop() || file.path;
        upsertItem("files", { id: file.path, label, path: file.path });
        if (changesGroup) {
          upsertItem("changes", { id: file.path, label: `${label}${summary}`, path: file.path });
        }
      }
      renderToolState();
    }
    function requestToolMenu() {
      const button = document.getElementById("soloArtifactAddTool");
      if (!button) {
        return;
      }
      const rect = button.getBoundingClientRect();
      host2.send("soloArtifactToolMenu", {
        openKinds: Array.from(toolGroups.keys()),
        x: Math.round(rect.right),
        y: Math.round(rect.bottom + 4)
      });
    }
    function initialize() {
      layout2.configure({
        isArtifactNativeToolVisible,
        // layoutState already frame-coalesces sash movement. Forward its result
        // in that same frame instead of adding another RAF before the native Part.
        onApplied: (force) => flushLayout(force)
      });
      document.getElementById("soloArtifactCollapse")?.addEventListener("click", () => void layout2.toggle("artifact"));
      document.getElementById("soloArtifactRestore")?.addEventListener("click", () => void layout2.toggle("artifact", true));
      document.getElementById("soloArtifactAddTool")?.addEventListener("click", (event) => {
        event.stopPropagation();
        requestToolMenu();
      });
      document.getElementById("soloArtifactToggleBottomPanel")?.addEventListener("click", () => toggleNativeCompanion("bottomPanel"));
      document.getElementById("soloArtifactToggleRightSideBar")?.addEventListener("click", () => toggleNativeCompanion("rightSideBar"));
      document.getElementById("soloArtifactNewToolItem")?.addEventListener("click", createToolItem);
      for (const button of document.querySelectorAll("[data-solo-artifact-create-tool]")) {
        button.addEventListener("click", () => createTool(button.dataset.soloArtifactCreateTool));
      }
      bus2.on("toggleArtifact", () => void layout2.toggle("artifact"));
      bus2.on("soloArtifactToolMenuSelection", (message) => {
        const data = message?.data ?? message;
        if (TOOL_DEFINITIONS[data?.kind]) {
          createTool(data.kind);
        }
      });
      bus2.on("toggleSoloArtifactCompanion", (message) => {
        const data = message?.data ?? message;
        if (activeToolKind === "files" && (data?.companion === "bottomPanel" || data?.companion === "rightSideBar")) {
          toggleNativeCompanion(data.companion);
        }
      });
      bus2.on("soloArtifactToolState", (message) => applyToolState(message?.data ?? message));
      bus2.on("fileChanges", handleFileChanges);
      for (const eventName of ["simReport", "coverageReport", "lintReport", "taskSummary", "specReview"]) {
        bus2.on(eventName, (message) => {
          const data = message?.data || message || {};
          const label = data.title || data.name || eventName.replace(/([A-Z])/g, " $1");
          const path = data.path || data.file || data.uri;
          rememberArtifactOutput(`${eventName}:${path || label}`, label, path);
        });
      }
      if (typeof ResizeObserver === "function") {
        const observer = new ResizeObserver(() => scheduleLayout());
        for (const id of ["soloArtifactRegion", "soloArtifactChrome", "soloArtifactMain"]) {
          const element = document.getElementById(id);
          if (element) {
            observer.observe(element);
          }
        }
      }
      renderToolState();
    }
    function snapshot() {
      return {
        activeToolKind,
        bottomPanelVisible: nativeBottomPanelVisible,
        nativeToolVisible: isArtifactNativeToolVisible(),
        rightSideBarVisible: nativeRightSideBarVisible
      };
    }
    return { flushLayout, initialize, isArtifactNativeToolVisible, scheduleLayout, snapshot };
  }

  // frontendview/ide_extension_view/history/index.js
  function createIdeHistoryView({ host: host2, renderHistory }) {
    let open = false;
    function show(entries) {
      if (Array.isArray(entries)) {
        renderHistory(entries);
      }
      open = true;
      document.body.classList.add("chipos-history-page");
      document.getElementById("soloHistoryRegion")?.setAttribute("aria-hidden", "false");
      host2.send("requestSoloHistory");
      requestAnimationFrame(() => document.getElementById("soloHistoryBack")?.focus({ preventScroll: true }));
    }
    function close2() {
      if (!open) {
        return;
      }
      open = false;
      document.body.classList.remove("chipos-history-page");
      document.getElementById("soloHistoryRegion")?.setAttribute("aria-hidden", "true");
      requestAnimationFrame(() => document.getElementById("chatInput")?.focus({ preventScroll: true }));
    }
    return { close: close2, isOpen: () => open, show };
  }

  // frontendview/solo_view/history_region/index.js
  function relativeTime(value) {
    let timestamp = Number(value || 0);
    if (!timestamp) {
      return "";
    }
    if (timestamp < 1e12) {
      timestamp *= 1e3;
    }
    const difference = Math.max(0, Date.now() - timestamp);
    if (difference < 6e4) {
      return "\u521A\u521A";
    }
    if (difference < 36e5) {
      return `${Math.floor(difference / 6e4)}\u5206\u949F\u524D`;
    }
    if (difference < 864e5) {
      return `${Math.floor(difference / 36e5)}\u5C0F\u65F6\u524D`;
    }
    if (difference < 1728e5) {
      return "\u6628\u5929";
    }
    if (difference < 2592e6) {
      return `${Math.floor(difference / 864e5)}\u5929\u524D`;
    }
    return new Date(timestamp).toLocaleDateString();
  }
  function createHistoryRegion({ bus: bus2, host: host2, layout: layout2 }) {
    let ideHistoryView;
    function render2(entries) {
      const container = document.getElementById("soloHistoryItems");
      if (!container) {
        return;
      }
      const items2 = Array.isArray(entries) ? entries : [];
      if (!items2.length) {
        container.innerHTML = '<p class="solo-history-empty">\u8FD8\u6CA1\u6709\u4FDD\u5B58\u7684\u4F1A\u8BDD\u3002\u65B0\u5EFA\u4F1A\u8BDD\u540E\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002</p>';
        return;
      }
      container.replaceChildren(...items2.map((entry) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "solo-history-item";
        const label = document.createElement("span");
        label.className = "solo-history-label";
        label.textContent = entry.label || "\u672A\u547D\u540D\u4F1A\u8BDD";
        const time = document.createElement("span");
        time.className = "solo-history-time";
        time.textContent = relativeTime(entry.timestamp);
        button.append(label, time);
        button.title = label.textContent;
        button.addEventListener("click", () => {
          host2.send("resumeByTrace", { traceId: entry.traceId });
          ideHistoryView.close();
        });
        return button;
      }));
    }
    function open(entries) {
      if (layout2.state.surfaceMode === "solo") {
        if (Array.isArray(entries)) {
          render2(entries);
        }
        void layout2.toggle("history", true);
        document.getElementById("soloHistoryRegion")?.focus({ preventScroll: true });
        host2.send("requestSoloHistory");
        return;
      }
      ideHistoryView.show(entries);
    }
    function initialize() {
      ideHistoryView = createIdeHistoryView({ host: host2, renderHistory: render2 });
      document.getElementById("soloHistoryCollapse")?.addEventListener("click", () => void layout2.toggle("history"));
      document.getElementById("soloHistoryRestore")?.addEventListener("click", () => void layout2.toggle("history", true));
      document.getElementById("soloHistoryBack")?.addEventListener("click", ideHistoryView.close);
      bus2.on("toggleHistory", () => layout2.state.surfaceMode === "solo" ? void layout2.toggle("history") : open());
      bus2.on("soloHistory", (message) => render2(message?.data?.entries));
      bus2.on("openHistory", (message) => open(message?.data?.entries ?? message?.entries));
      host2.send("requestSoloHistory");
    }
    return { closeIdeHistory: () => ideHistoryView?.close(), initialize, isIdeHistoryOpen: () => ideHistoryView?.isOpen() ?? false, open, render: render2 };
  }

  // frontendview/solo_view/layoutGeometry.mjs
  var HISTORY_DEFAULT_WIDTH = 320;
  var ARTIFACT_DEFAULT_WIDTH = 340;
  var REGION_MIN_WIDTH = 280;
  var REGION_MAX_WIDTH = 520;
  var CONVERSATION_MIN_WIDTH = 420;
  var SASH_WIDTH = 4;
  var CASCADE_COLLAPSE_DISTANCE = 48;
  var CASCADE_RESTORE_HYSTERESIS = 16;
  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }
  function finiteWidth(value, fallback) {
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
  }
  function resolveSoloLayout(options2) {
    const viewportWidth = finiteWidth(options2.viewportWidth, 0);
    const historyRequestedVisible = options2.historyRequestedVisible !== false;
    const artifactRequestedVisible = options2.artifactRequestedVisible !== false;
    let historyVisible = historyRequestedVisible;
    let artifactVisible = artifactRequestedVisible;
    const threeRegionMinimum = CONVERSATION_MIN_WIDTH + REGION_MIN_WIDTH * 2 + SASH_WIDTH * 2;
    const twoRegionMinimum = CONVERSATION_MIN_WIDTH + REGION_MIN_WIDTH + SASH_WIDTH;
    if (historyVisible && artifactVisible && viewportWidth < threeRegionMinimum) {
      historyVisible = false;
    }
    if (historyVisible && viewportWidth < twoRegionMinimum) {
      historyVisible = false;
    }
    if (artifactVisible && viewportWidth < twoRegionMinimum) {
      artifactVisible = false;
    }
    const sashWidth = (historyVisible ? SASH_WIDTH : 0) + (artifactVisible ? SASH_WIDTH : 0);
    const sideRegionSpace = Math.max(0, viewportWidth - CONVERSATION_MIN_WIDTH - sashWidth);
    let historyWidth = 0;
    let artifactWidth = 0;
    if (historyVisible && artifactVisible) {
      historyWidth = clamp(finiteWidth(options2.historyWidth, HISTORY_DEFAULT_WIDTH), REGION_MIN_WIDTH, REGION_MAX_WIDTH);
      artifactWidth = Math.max(REGION_MIN_WIDTH, finiteWidth(options2.artifactWidth, ARTIFACT_DEFAULT_WIDTH));
      artifactWidth = Math.min(artifactWidth, Math.max(REGION_MIN_WIDTH, sideRegionSpace - historyWidth));
      if (historyWidth + artifactWidth > sideRegionSpace) {
        historyWidth = Math.max(REGION_MIN_WIDTH, sideRegionSpace - artifactWidth);
      }
    } else if (historyVisible) {
      historyWidth = Math.min(
        clamp(finiteWidth(options2.historyWidth, HISTORY_DEFAULT_WIDTH), REGION_MIN_WIDTH, REGION_MAX_WIDTH),
        sideRegionSpace
      );
    } else if (artifactVisible) {
      artifactWidth = Math.min(
        Math.max(REGION_MIN_WIDTH, finiteWidth(options2.artifactWidth, ARTIFACT_DEFAULT_WIDTH)),
        sideRegionSpace
      );
    }
    const conversationWidth = Math.max(0, viewportWidth - historyWidth - artifactWidth - sashWidth);
    return {
      artifactAutoCollapsed: artifactRequestedVisible && !artifactVisible,
      artifactVisible,
      artifactWidth,
      conversationWidth,
      historyAutoCollapsed: historyRequestedVisible && !historyVisible,
      historyVisible,
      historyWidth,
      viewportWidth
    };
  }
  function resolveArtifactDrag(options2) {
    const viewportWidth = finiteWidth(options2.viewportWidth, 0);
    const historyWidth = finiteWidth(options2.historyWidth, HISTORY_DEFAULT_WIDTH);
    const historyEligible = options2.historyEligible === true;
    const maximumBoundary = Math.max(CONVERSATION_MIN_WIDTH, viewportWidth - SASH_WIDTH - REGION_MIN_WIDTH);
    const minimumBoundary = historyEligible ? historyWidth + SASH_WIDTH + CONVERSATION_MIN_WIDTH : CONVERSATION_MIN_WIDTH;
    const collapseBoundary = minimumBoundary - CASCADE_COLLAPSE_DISTANCE;
    const restoreBoundary = collapseBoundary + CASCADE_RESTORE_HYSTERESIS;
    const pointerX = clamp(finiteWidth(options2.pointerX, minimumBoundary), CONVERSATION_MIN_WIDTH, maximumBoundary);
    let phase = "normal";
    let effectiveHistoryWidth = historyEligible ? historyWidth : 0;
    let conversationWidth;
    let cascadeProgress = 0;
    if (!historyEligible) {
      conversationWidth = pointerX;
    } else if (options2.cascadeCollapsed === true && pointerX < minimumBoundary) {
      if (pointerX <= restoreBoundary) {
        phase = "collapsed";
        effectiveHistoryWidth = 0;
        conversationWidth = pointerX;
        cascadeProgress = 1;
      } else {
        phase = "restoring";
        const restoreProgress = (pointerX - restoreBoundary) / (minimumBoundary - restoreBoundary);
        effectiveHistoryWidth = historyWidth * restoreProgress;
        conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
        cascadeProgress = 1 - restoreProgress;
      }
    } else if (pointerX < minimumBoundary) {
      const collapseProgress = (minimumBoundary - pointerX) / CASCADE_COLLAPSE_DISTANCE;
      if (collapseProgress >= 1) {
        phase = "collapsed";
        effectiveHistoryWidth = 0;
        conversationWidth = pointerX;
        cascadeProgress = 1;
      } else {
        phase = "preview";
        effectiveHistoryWidth = historyWidth * (1 - collapseProgress);
        conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
        cascadeProgress = collapseProgress;
      }
    } else {
      conversationWidth = pointerX - effectiveHistoryWidth - SASH_WIDTH;
    }
    const historyVisible = historyEligible && phase !== "collapsed";
    const historySashWidth = historyVisible ? SASH_WIDTH : 0;
    const artifactWidth = Math.max(0, viewportWidth - pointerX - SASH_WIDTH);
    return {
      artifactWidth,
      boundaryX: pointerX,
      cascadeCollapsed: phase === "collapsed" || phase === "restoring",
      cascadeProgress,
      conversationWidth,
      historySashWidth,
      historyVisible,
      historyWidth: effectiveHistoryWidth,
      phase
    };
  }

  // frontendview/solo_view/layoutState.js
  var REGION_ANIMATION_DURATION = 150;
  var SETTLE_ANIMATION_DURATION = 120;
  function createSoloLayoutState() {
    const preferences = {
      artifactVisible: true,
      artifactWidth: ARTIFACT_DEFAULT_WIDTH,
      historyVisible: true,
      historyWidth: HISTORY_DEFAULT_WIDTH
    };
    const state = {
      artifactAutoCollapsed: false,
      artifactRequestedVisible: true,
      artifactVisible: true,
      artifactWidth: ARTIFACT_DEFAULT_WIDTH,
      conversationWidth: CONVERSATION_MIN_WIDTH,
      historyAutoCollapsed: false,
      historyRequestedVisible: true,
      historyVisible: true,
      historyWidth: HISTORY_DEFAULT_WIDTH,
      surfaceMode: document.body.classList.contains("chipos-solo") ? "solo" : "ide",
      transitioning: false,
      viewportWidth: Math.max(0, window.innerWidth)
    };
    const animationGeneration = { history: 0, artifact: 0 };
    let appliedLayout;
    let dragLayout;
    let isArtifactNativeToolVisible = () => false;
    let lastAppliedHistoryVisible;
    let onApplied = () => {
    };
    let onHistoryShown = () => {
    };
    let settleTimer = 0;
    let cancelActiveDrag = () => {
    };
    function configure(callbacks) {
      isArtifactNativeToolVisible = callbacks.isArtifactNativeToolVisible ?? isArtifactNativeToolVisible;
      onApplied = callbacks.onApplied ?? onApplied;
      onHistoryShown = callbacks.onHistoryShown ?? onHistoryShown;
    }
    function stableLayout() {
      return resolveSoloLayout({
        artifactRequestedVisible: preferences.artifactVisible,
        artifactWidth: preferences.artifactWidth,
        historyRequestedVisible: preferences.historyVisible,
        historyWidth: preferences.historyWidth,
        viewportWidth: state.viewportWidth
      });
    }
    function setStateFromLayout(layout2) {
      state.artifactAutoCollapsed = layout2.artifactAutoCollapsed;
      state.artifactRequestedVisible = preferences.artifactVisible;
      state.artifactVisible = layout2.artifactVisible;
      state.artifactWidth = layout2.artifactWidth;
      state.conversationWidth = layout2.conversationWidth;
      state.historyAutoCollapsed = layout2.historyAutoCollapsed;
      state.historyRequestedVisible = preferences.historyVisible;
      state.historyVisible = layout2.historyVisible;
      state.historyWidth = layout2.historyWidth;
    }
    function apply(force = false) {
      const body = document.body;
      const layout2 = dragLayout ?? stableLayout();
      const previousHistoryVisible = lastAppliedHistoryVisible;
      appliedLayout = layout2;
      setStateFromLayout(layout2);
      body.style.setProperty("--solo-viewport-width", `${layout2.viewportWidth}px`);
      body.style.setProperty("--solo-history-width", `${layout2.historyWidth}px`);
      body.style.setProperty("--solo-history-sash-width", layout2.historyVisible ? `${SASH_WIDTH}px` : "0px");
      body.style.setProperty("--solo-conversation-width", `${layout2.conversationWidth}px`);
      body.style.setProperty("--solo-artifact-width", `${layout2.artifactWidth}px`);
      body.style.setProperty("--solo-artifact-sash-width", layout2.artifactVisible ? `${SASH_WIDTH}px` : "0px");
      const cascadeProgress = layout2.cascadeProgress ?? 0;
      body.style.setProperty("--solo-history-cascade-progress", String(cascadeProgress));
      body.style.setProperty("--solo-history-cascade-opacity", String(1 - cascadeProgress));
      body.style.setProperty("--solo-history-cascade-offset", `${-16 * cascadeProgress}px`);
      body.classList.toggle("solo-artifact-native-tool-active", isArtifactNativeToolVisible());
      body.classList.toggle("solo-history-collapsed", !layout2.historyVisible);
      body.classList.toggle("solo-history-auto-collapsed", layout2.historyAutoCollapsed === true);
      body.classList.toggle("solo-artifact-collapsed", !layout2.artifactVisible);
      body.classList.toggle("solo-artifact-auto-collapsed", layout2.artifactAutoCollapsed === true);
      const solo = state.surfaceMode === "solo";
      for (const id of ["soloHistoryCollapse", "soloHistoryRestore"]) {
        document.getElementById(id)?.setAttribute("aria-expanded", String(solo && layout2.historyVisible));
      }
      for (const id of ["soloArtifactCollapse", "soloArtifactRestore"]) {
        document.getElementById(id)?.setAttribute("aria-expanded", String(solo && layout2.artifactVisible));
      }
      const historySash = document.getElementById("soloHistorySash");
      historySash?.setAttribute("aria-valuemin", String(REGION_MIN_WIDTH));
      historySash?.setAttribute("aria-valuemax", String(REGION_MAX_WIDTH));
      historySash?.setAttribute("aria-valuenow", String(Math.round(layout2.historyWidth)));
      const artifactSash = document.getElementById("soloArtifactSash");
      artifactSash?.setAttribute("aria-valuemin", String(REGION_MIN_WIDTH));
      artifactSash?.setAttribute("aria-valuemax", String(Math.max(REGION_MIN_WIDTH, Math.round(state.viewportWidth - CONVERSATION_MIN_WIDTH - SASH_WIDTH))));
      artifactSash?.setAttribute("aria-valuenow", String(Math.round(layout2.artifactWidth)));
      lastAppliedHistoryVisible = layout2.historyVisible;
      if (previousHistoryVisible === false && layout2.historyVisible) {
        onHistoryShown();
      }
      onApplied(force);
    }
    function isMotionReduced() {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    function regionFor(regionRole) {
      return document.getElementById(regionRole === "history" ? "soloHistoryRegion" : "soloArtifactRegion");
    }
    function travel(region, regionRole) {
      const rect = region.getBoundingClientRect();
      return regionRole === "history" ? -Math.max(rect.width, rect.right) : Math.max(rect.width, window.innerWidth - rect.left);
    }
    async function animateRegion(regionRole, entering) {
      const region = regionFor(regionRole);
      if (!region || state.surfaceMode !== "solo" || isMotionReduced()) {
        return;
      }
      const offset = travel(region, regionRole);
      const frames = entering ? [{ opacity: 0, transform: `translateX(${offset}px)` }, { opacity: 1, transform: "translateX(0)" }] : [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${offset}px)` }];
      try {
        await region.animate(frames, { duration: REGION_ANIMATION_DURATION, easing: "ease-out" }).finished;
      } catch {
      }
    }
    function startSettling() {
      window.clearTimeout(settleTimer);
      if (isMotionReduced()) {
        document.body.classList.remove("solo-layout-settling");
        return;
      }
      document.body.classList.add("solo-layout-settling");
      settleTimer = window.setTimeout(() => {
        document.body.classList.remove("solo-layout-settling");
      }, SETTLE_ANIMATION_DURATION + 32);
    }
    function maximumHistoryWidth() {
      const layout2 = stableLayout();
      const artifactSpace = layout2.artifactVisible ? layout2.artifactWidth + SASH_WIDTH : 0;
      return Math.max(REGION_MIN_WIDTH, Math.min(REGION_MAX_WIDTH, state.viewportWidth - artifactSpace - CONVERSATION_MIN_WIDTH - SASH_WIDTH));
    }
    function setHistoryWidth(width) {
      preferences.historyWidth = Math.max(REGION_MIN_WIDTH, Math.min(maximumHistoryWidth(), width));
      apply();
    }
    function maximumArtifactWidth() {
      const layout2 = stableLayout();
      const historySpace = layout2.historyVisible ? layout2.historyWidth + SASH_WIDTH : 0;
      return Math.max(REGION_MIN_WIDTH, state.viewportWidth - historySpace - CONVERSATION_MIN_WIDTH - SASH_WIDTH);
    }
    function setArtifactWidth(width) {
      preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, Math.min(maximumArtifactWidth(), width));
      apply();
    }
    async function toggle(regionRole, requestedVisible) {
      const preferenceKey = regionRole === "history" ? "historyVisible" : "artifactVisible";
      const nextVisible = typeof requestedVisible === "boolean" ? requestedVisible : !preferences[preferenceKey];
      if (nextVisible === preferences[preferenceKey]) {
        return;
      }
      const generation = ++animationGeneration[regionRole];
      const wasVisible = appliedLayout?.[preferenceKey] === true;
      if (!nextVisible && wasVisible) {
        await animateRegion(regionRole, false);
        if (generation !== animationGeneration[regionRole]) {
          return;
        }
      }
      preferences[preferenceKey] = nextVisible;
      startSettling();
      apply(true);
      const isVisible = appliedLayout?.[preferenceKey] === true;
      if (nextVisible && isVisible) {
        await animateRegion(regionRole, true);
      }
    }
    function attachHistorySash() {
      const sash = document.getElementById("soloHistorySash");
      if (!sash) {
        return;
      }
      let pointerId;
      let startX = 0;
      let startWidth = 0;
      sash.addEventListener("pointerdown", (event) => {
        pointerId = event.pointerId;
        startX = event.clientX;
        startWidth = preferences.historyWidth;
        sash.classList.add("dragging");
        sash.setPointerCapture(pointerId);
        event.preventDefault();
      });
      sash.addEventListener("pointermove", (event) => {
        if (pointerId === event.pointerId && sash.hasPointerCapture(pointerId)) {
          setHistoryWidth(startWidth + event.clientX - startX);
        }
      });
      const finish = (event) => {
        if (pointerId !== event.pointerId) {
          return;
        }
        if (sash.hasPointerCapture(pointerId)) {
          sash.releasePointerCapture(pointerId);
        }
        pointerId = void 0;
        sash.classList.remove("dragging");
      };
      sash.addEventListener("pointerup", finish);
      sash.addEventListener("pointercancel", finish);
      sash.addEventListener("dblclick", () => setHistoryWidth(HISTORY_DEFAULT_WIDTH));
      sash.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
          return;
        }
        setHistoryWidth(preferences.historyWidth + (event.key === "ArrowRight" ? 16 : -16));
        event.preventDefault();
      });
    }
    function attachArtifactSash() {
      const sash = document.getElementById("soloArtifactSash");
      const surface = document.getElementById("soloSurface");
      if (!sash || !surface) {
        return;
      }
      let session;
      let pointerFrame = 0;
      let pendingClientX;
      const updateDrag = (clientX) => {
        if (!session) {
          return;
        }
        const result = resolveArtifactDrag({
          cascadeCollapsed: session.cascadeCollapsed,
          historyEligible: session.historyEligible,
          historyWidth: session.historyWidth,
          pointerX: clientX - session.surfaceLeft,
          viewportWidth: session.viewportWidth
        });
        session.cascadeCollapsed = result.cascadeCollapsed;
        session.result = result;
        dragLayout = {
          artifactAutoCollapsed: false,
          artifactVisible: true,
          artifactWidth: result.artifactWidth,
          cascadeProgress: result.cascadeProgress,
          conversationWidth: result.conversationWidth,
          historyAutoCollapsed: false,
          historyVisible: result.historyVisible,
          historyWidth: result.historyWidth,
          viewportWidth: session.viewportWidth
        };
        apply();
      };
      const flushPointerFrame = () => {
        if (pointerFrame) {
          cancelAnimationFrame(pointerFrame);
          pointerFrame = 0;
        }
        if (pendingClientX !== void 0) {
          updateDrag(pendingClientX);
          pendingClientX = void 0;
        }
      };
      const finish = (event, cancelled = false) => {
        if (!session || event && event.pointerId !== session.pointerId) {
          return;
        }
        if (event && !cancelled) {
          pendingClientX = event.clientX;
        }
        flushPointerFrame();
        const finishedSession = session;
        session = void 0;
        cancelActiveDrag = () => {
        };
        if (sash.hasPointerCapture(finishedSession.pointerId)) {
          sash.releasePointerCapture(finishedSession.pointerId);
        }
        sash.classList.remove("dragging");
        document.body.classList.remove("solo-cascade-dragging");
        if (cancelled || !finishedSession.result) {
          Object.assign(preferences, finishedSession.preferences);
          startSettling();
        } else {
          const result = finishedSession.result;
          const restoresHistory = result.phase === "restoring" || result.phase === "preview" || result.phase === "normal";
          preferences.historyVisible = finishedSession.historyEligible ? restoresHistory : finishedSession.preferences.historyVisible;
          preferences.historyWidth = finishedSession.preferences.historyWidth;
          if (finishedSession.historyEligible && restoresHistory && result.boundaryX < finishedSession.minimumBoundary) {
            preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, finishedSession.viewportWidth - finishedSession.minimumBoundary - SASH_WIDTH);
            startSettling();
          } else {
            preferences.artifactWidth = Math.max(REGION_MIN_WIDTH, result.artifactWidth);
          }
        }
        dragLayout = void 0;
        apply(true);
      };
      sash.addEventListener("pointerdown", (event) => {
        const surfaceRect = surface.getBoundingClientRect();
        const layout2 = appliedLayout ?? stableLayout();
        const historyEligible = layout2.historyVisible && preferences.historyVisible;
        session = {
          cascadeCollapsed: false,
          historyEligible,
          historyWidth: layout2.historyWidth,
          minimumBoundary: historyEligible ? layout2.historyWidth + SASH_WIDTH + CONVERSATION_MIN_WIDTH : CONVERSATION_MIN_WIDTH,
          pointerId: event.pointerId,
          preferences: { ...preferences },
          result: void 0,
          surfaceLeft: surfaceRect.left,
          viewportWidth: surfaceRect.width
        };
        state.viewportWidth = surfaceRect.width;
        sash.classList.add("dragging");
        document.body.classList.add("solo-cascade-dragging");
        sash.setPointerCapture(event.pointerId);
        cancelActiveDrag = () => finish(void 0, true);
        updateDrag(event.clientX);
        event.preventDefault();
      });
      sash.addEventListener("pointermove", (event) => {
        if (!session || event.pointerId !== session.pointerId || !sash.hasPointerCapture(event.pointerId)) {
          return;
        }
        pendingClientX = event.clientX;
        if (!pointerFrame) {
          pointerFrame = requestAnimationFrame(() => {
            pointerFrame = 0;
            if (pendingClientX !== void 0) {
              updateDrag(pendingClientX);
              pendingClientX = void 0;
            }
          });
        }
      });
      sash.addEventListener("pointerup", (event) => finish(event));
      sash.addEventListener("pointercancel", (event) => finish(event, true));
      sash.addEventListener("dblclick", () => setArtifactWidth(ARTIFACT_DEFAULT_WIDTH));
      sash.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
          return;
        }
        setArtifactWidth(preferences.artifactWidth + (event.key === "ArrowLeft" ? 16 : -16));
        event.preventDefault();
      });
    }
    function initialize() {
      attachHistorySash();
      attachArtifactSash();
      window.addEventListener("resize", () => {
        cancelActiveDrag();
        if (state.surfaceMode === "solo" && !state.transitioning) {
          state.viewportWidth = Math.max(0, window.innerWidth);
        }
        const nextLayout = stableLayout();
        if (appliedLayout && (appliedLayout.historyVisible !== nextLayout.historyVisible || appliedLayout.artifactVisible !== nextLayout.artifactVisible)) {
          startSettling();
        }
        apply();
      });
      apply();
    }
    function beginTransition() {
      cancelActiveDrag();
      state.transitioning = true;
    }
    function completeTransition() {
      state.transitioning = false;
      if (state.surfaceMode === "solo") {
        state.viewportWidth = Math.max(0, window.innerWidth);
      }
      apply();
    }
    function enterSolo(options2 = {}) {
      if (Number.isFinite(options2.viewportWidth) && options2.viewportWidth > 0) {
        state.viewportWidth = options2.viewportWidth;
      }
      if (Number.isFinite(options2.conversationWidth) && options2.conversationWidth > 0 && preferences.artifactVisible) {
        const historySpace = preferences.historyVisible ? preferences.historyWidth + SASH_WIDTH : 0;
        preferences.artifactWidth = Math.max(
          REGION_MIN_WIDTH,
          state.viewportWidth - historySpace - SASH_WIDTH - Math.max(CONVERSATION_MIN_WIDTH, options2.conversationWidth)
        );
      }
      state.surfaceMode = "solo";
      apply();
    }
    function enterIde() {
      cancelActiveDrag();
      state.surfaceMode = "ide";
      apply();
    }
    function snapshot() {
      return {
        artifactVisible: preferences.artifactVisible,
        artifactWidth: preferences.artifactWidth,
        historyVisible: preferences.historyVisible,
        historyWidth: preferences.historyWidth
      };
    }
    return { apply, beginTransition, completeTransition, configure, enterIde, enterSolo, initialize, snapshot, state, toggle, travel };
  }

  // frontendview/ide_extension_view/main_panel/index.js
  function activateIdeMainPanel() {
    const conversationMain = document.getElementById("soloConversationMain");
    conversationMain?.setAttribute("aria-label", "ChipOS IDE conversation");
  }

  // frontendview/ide_extension_view/ide_extension_top_bar/index.js
  function activateIdeSurface() {
    document.body.classList.add("chipos-ide");
    document.body.classList.remove("chipos-solo");
    activateIdeMainPanel();
  }

  // frontendview/solo_view/conversation_region/index.js
  function activateSoloConversationMain() {
    const conversationMain = document.getElementById("soloConversationMain");
    conversationMain?.setAttribute("aria-label", "ChipOS Solo conversation");
  }

  // frontendview/solo_view/surface_transition/index.js
  var TRANSITION_EASING = "cubic-bezier(0.2, 0, 0, 1)";
  function createSurfaceTransition({ layout: layout2, prepareSolo }) {
    let activeAnimations = [];
    let activeTransition;
    let dockingBounds;
    let preparedFrames = [];
    function element(id) {
      return document.getElementById(id);
    }
    function cancelAnimations() {
      for (const animation of activeAnimations) {
        animation.cancel();
      }
      activeAnimations = [];
    }
    function clearFrameStyles() {
      for (const frame of preparedFrames) {
        frame.target.style.removeProperty("clip-path");
        frame.target.style.removeProperty("transform");
      }
      preparedFrames = [];
    }
    function clearDockingBridge() {
      dockingBounds = void 0;
      document.body.classList.remove("chipos-surface-docking");
      for (const property of [
        "--chipos-surface-dock-height",
        "--chipos-surface-dock-left",
        "--chipos-surface-dock-top",
        "--chipos-surface-dock-width"
      ]) {
        document.body.style.removeProperty(property);
      }
    }
    function cancel() {
      cancelAnimations();
      clearFrameStyles();
      clearDockingBridge();
      activeTransition = void 0;
      document.body.classList.remove("chipos-surface-transitioning");
    }
    function releaseDockingBridgeIfReady() {
      if (!dockingBounds || Math.abs(window.innerWidth - dockingBounds.width) > 1 || Math.abs(window.innerHeight - dockingBounds.height) > 1) {
        return;
      }
      clearDockingBridge();
      document.body.classList.remove("chipos-surface-transitioning");
    }
    window.addEventListener("resize", releaseDockingBridgeIfReady);
    function nextPaint() {
      return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }
    function waitForStart(startTime) {
      const target = Number(startTime || 0);
      const delay = Number.isFinite(target) ? Math.max(0, target - Date.now()) : 0;
      return delay ? new Promise((resolve) => setTimeout(resolve, delay)) : Promise.resolve();
    }
    function translateX(offset) {
      return `translate3d(${Math.round(offset)}px, 0, 0)`;
    }
    function addTrack(target, enteringSolo, displacedTransform, displacedClipPath) {
      if (!target) {
        return;
      }
      const resting = { transform: "translate3d(0, 0, 0)", clipPath: "inset(0)" };
      const displaced = { transform: displacedTransform, clipPath: displacedClipPath || "inset(0)" };
      const from = enteringSolo ? displaced : resting;
      const to = enteringSolo ? resting : displaced;
      preparedFrames.push({ from, target, to });
      target.style.setProperty("transform", from.transform);
      target.style.setProperty("clip-path", from.clipPath);
    }
    function buildFrames(options2) {
      const enteringSolo = options2.mode === "solo";
      const conversation = element("soloConversationRegion");
      const history = element("soloHistoryRegion");
      const artifact = element("soloArtifactRegion");
      const conversationRect = conversation?.getBoundingClientRect();
      const historyRect = history?.getBoundingClientRect();
      const source = options2.conversationBounds;
      const viewportWidth = Math.max(1, Number(options2.viewportWidth || window.innerWidth));
      const viewportHeight = Math.max(1, Number(options2.viewportHeight || window.innerHeight));
      const conversationOffset = source && conversationRect ? Number(source.left || 0) - conversationRect.left : 0;
      const historyOffset = historyRect ? viewportWidth - historyRect.left : viewportWidth;
      const sourceTop = source ? Math.max(0, Math.min(viewportHeight, Number(source.top || 0))) : 0;
      const sourceBottom = source ? Math.max(0, viewportHeight - sourceTop - Math.max(0, Number(source.height || 0))) : 0;
      const conversationClip = `inset(${Math.round(sourceTop)}px 0 ${Math.round(sourceBottom)}px 0)`;
      addTrack(history, enteringSolo, translateX(historyOffset));
      addTrack(element("soloHistorySash"), enteringSolo, translateX(historyOffset));
      addTrack(element("soloHistoryRestore"), enteringSolo, translateX(historyOffset));
      addTrack(conversation, enteringSolo, translateX(conversationOffset), conversationClip);
      addTrack(element("soloArtifactSash"), enteringSolo, translateX(conversationOffset));
      addTrack(artifact, enteringSolo, translateX(conversationOffset));
      addTrack(element("soloArtifactRestore"), enteringSolo, translateX(conversationOffset));
    }
    async function prepare(options2) {
      cancel();
      activeTransition = String(options2.transitionId || "");
      layout2.beginTransition();
      document.body.classList.add("chipos-surface-transitioning");
      if (options2.mode === "solo") {
        prepareSolo(options2);
      }
      buildFrames(options2);
      await nextPaint();
    }
    async function animate(options2) {
      if (String(options2.transitionId || "") !== activeTransition) {
        return;
      }
      const duration = options2.reduceMotion ? 0 : Math.max(0, Number(options2.duration || 0));
      if (!duration) {
        for (const frame of preparedFrames) {
          frame.target.style.setProperty("transform", frame.to.transform);
          frame.target.style.setProperty("clip-path", frame.to.clipPath);
        }
        return;
      }
      await waitForStart(options2.startTime);
      if (String(options2.transitionId || "") !== activeTransition) {
        return;
      }
      activeAnimations = preparedFrames.map((frame) => frame.target.animate([
        { clipPath: frame.from.clipPath, transform: frame.from.transform },
        { clipPath: frame.to.clipPath, transform: frame.to.transform }
      ], {
        duration,
        easing: TRANSITION_EASING,
        fill: "both"
      }));
      await Promise.allSettled(activeAnimations.map((animation) => animation.finished));
      if (String(options2.transitionId || "") !== activeTransition) {
        return;
      }
      for (const frame of preparedFrames) {
        frame.target.style.setProperty("transform", frame.to.transform);
        frame.target.style.setProperty("clip-path", frame.to.clipPath);
      }
      cancelAnimations();
    }
    function commit(options2 = {}) {
      const bounds = options2.mode === "ide" ? options2.conversationBounds : void 0;
      const canBridgeDock = bounds && Number.isFinite(bounds.height) && bounds.height > 0 && Number.isFinite(bounds.left) && bounds.left >= 0 && Number.isFinite(bounds.top) && bounds.top >= 0 && Number.isFinite(bounds.width) && bounds.width > 0;
      if (!canBridgeDock) {
        cancel();
        return;
      }
      cancelAnimations();
      clearFrameStyles();
      activeTransition = void 0;
      dockingBounds = bounds;
      document.body.style.setProperty("--chipos-surface-dock-height", `${bounds.height}px`);
      document.body.style.setProperty("--chipos-surface-dock-left", `${bounds.left}px`);
      document.body.style.setProperty("--chipos-surface-dock-top", `${bounds.top}px`);
      document.body.style.setProperty("--chipos-surface-dock-width", `${bounds.width}px`);
      document.body.classList.add("chipos-surface-docking");
      requestAnimationFrame(releaseDockingBridgeIfReady);
    }
    return { animate, cancel, commit, prepare };
  }

  // frontendview/solo_view/surface_controller/index.js
  function initializeSoloSurfaceController({ artifactRegion: artifactRegion2, bus: bus2, historyRegion: historyRegion2, host: host2, layout: layout2 }) {
    function activateSoloSurface() {
      document.body.classList.add("chipos-solo");
      document.body.classList.remove("chipos-ide");
      activateSoloConversationMain();
    }
    function setFinalMode(solo, options2 = {}) {
      if (solo) {
        activateSoloSurface();
        layout2.enterSolo(options2);
      } else {
        activateIdeSurface();
        layout2.enterIde();
      }
      layout2.completeTransition();
      artifactRegion2.scheduleLayout(true);
    }
    const transition = createSurfaceTransition({
      layout: layout2,
      prepareSolo(options2) {
        historyRegion2.closeIdeHistory();
        activateSoloSurface();
        layout2.enterSolo(options2);
        host2.send("requestSoloHistory");
      }
    });
    function transitionOptions(message) {
      return {
        conversationBounds: message?.data?.conversationBounds,
        conversationWidth: Number(message?.data?.conversationWidth || 0),
        duration: Number(message?.data?.duration || 0),
        mode: message?.data?.mode === "solo" ? "solo" : "ide",
        reduceMotion: !!message?.data?.reduceMotion,
        startTime: Number(message?.data?.startTime || 0),
        transitionId: String(message?.data?.transitionId || ""),
        viewportHeight: Number(message?.data?.viewportHeight || 0),
        viewportWidth: Number(message?.data?.viewportWidth || 0)
      };
    }
    function afterNextPaint(callback) {
      requestAnimationFrame(() => requestAnimationFrame(callback));
    }
    bus2.on("surfaceModePrepare", (message) => {
      const options2 = transitionOptions(message);
      void transition.prepare(options2).finally(() => {
        host2.send("surfaceModePrepared", { transitionId: options2.transitionId });
      });
    });
    bus2.on("surfaceModeAnimate", (message) => {
      const options2 = transitionOptions(message);
      void transition.animate(options2).finally(() => {
        host2.send("surfaceModeAnimationComplete", { transitionId: options2.transitionId });
      });
    });
    bus2.on("surfaceModeCommit", (message) => {
      const options2 = transitionOptions(message);
      transition.commit(options2);
      const solo = options2.mode === "solo";
      setFinalMode(solo, {
        conversationWidth: options2.conversationWidth,
        viewportWidth: options2.viewportWidth
      });
      afterNextPaint(() => {
        host2.send("surfaceModeCommitComplete", { transitionId: String(message?.data?.transitionId || "") });
      });
    });
    document.getElementById("soloConversationExitToIde")?.addEventListener("click", () => {
      host2.send("toggleSurfaceMode", {
        soloLayout: { ...layout2.snapshot(), ...artifactRegion2.snapshot() }
      });
    });
    setFinalMode(layout2.state.surfaceMode === "solo");
  }

  // frontendview/main.js
  var vscode = acquireVsCodeApi();
  var bus = createEventBus();
  var store = createStore();
  var host = {
    send(type, payload = {}) {
      vscode.postMessage({ type, ...payload });
    }
  };
  var deps = { bus, host, store, vscode };
  var layout = createSoloLayoutState();
  var artifactRegion = createArtifactRegion({ bus, host, layout });
  var historyRegion = createHistoryRegion({ bus, host, layout });
  var sharedTitleBar = createSharedTitleBar({ bus, host, layout });
  var SESSION_EVENTS = /* @__PURE__ */ new Set([
    "taskStarted",
    "taskStopped",
    "taskComplete",
    "modelOutput",
    "chat",
    "roundStart",
    "status",
    "toolStart",
    "toolResult",
    "subagentEvent",
    "confirmRequest",
    "confirmAutoResolved",
    "todo",
    "fileChanges",
    "simReport",
    "coverageReport",
    "lintReport",
    "negotiationView",
    "parallelProgress",
    "plan",
    "error",
    "loopProgress",
    "verificationProgress",
    "taskSummary",
    "modelTurnStart",
    "modelTurnEnd",
    "specReview"
  ]);
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (!message?.type) {
      return;
    }
    const sessionId = message.sessionId;
    if (SESSION_EVENTS.has(message.type) && isBackgroundSession(sessionId)) {
      withSession(sessionId, (isActive) => {
        message._isBackground = !isActive;
        bus.emit(message.type, message);
      });
    } else {
      bus.emit(message.type, message);
    }
  });
  init2(deps);
  init(deps);
  init4(deps);
  init9(deps);
  init10(deps);
  init8(deps);
  init14(deps);
  init19(deps);
  init3(deps);
  init5(deps);
  init7(deps);
  init13(deps);
  init12(deps);
  init18(deps);
  init15(deps);
  init11(deps);
  init16(deps);
  init17(deps);
  init6(deps);
  sharedTitleBar.initialize();
  artifactRegion.initialize();
  layout.configure({
    onHistoryShown: () => host.send("requestSoloHistory")
  });
  layout.initialize();
  historyRegion.initialize();
  initializeSoloSurfaceController({ artifactRegion, bus, historyRegion, host, layout });
  bus.on("ui:openFile", (data) => {
    if (data.path) {
      host.send("openFile", { line: data.line, path: data.path });
    }
  });
})();
//# sourceMappingURL=chat.js.map
