"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/constants.js
var require_constants = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/constants.js"(exports2, module2) {
    "use strict";
    var BINARY_TYPES = ["nodebuffer", "arraybuffer", "fragments"];
    var hasBlob = typeof Blob !== "undefined";
    if (hasBlob) BINARY_TYPES.push("blob");
    module2.exports = {
      BINARY_TYPES,
      CLOSE_TIMEOUT: 3e4,
      EMPTY_BUFFER: Buffer.alloc(0),
      GUID: "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
      hasBlob,
      kForOnEventAttribute: /* @__PURE__ */ Symbol("kIsForOnEventAttribute"),
      kListener: /* @__PURE__ */ Symbol("kListener"),
      kStatusCode: /* @__PURE__ */ Symbol("status-code"),
      kWebSocket: /* @__PURE__ */ Symbol("websocket"),
      NOOP: () => {
      }
    };
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/buffer-util.js
var require_buffer_util = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/buffer-util.js"(exports2, module2) {
    "use strict";
    var { EMPTY_BUFFER } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    function concat(list, totalLength) {
      if (list.length === 0) return EMPTY_BUFFER;
      if (list.length === 1) return list[0];
      const target = Buffer.allocUnsafe(totalLength);
      let offset = 0;
      for (let i = 0; i < list.length; i++) {
        const buf = list[i];
        target.set(buf, offset);
        offset += buf.length;
      }
      if (offset < totalLength) {
        return new FastBuffer(target.buffer, target.byteOffset, offset);
      }
      return target;
    }
    function _mask(source, mask, output, offset, length) {
      for (let i = 0; i < length; i++) {
        output[offset + i] = source[i] ^ mask[i & 3];
      }
    }
    function _unmask(buffer, mask) {
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] ^= mask[i & 3];
      }
    }
    function toArrayBuffer(buf) {
      if (buf.length === buf.buffer.byteLength) {
        return buf.buffer;
      }
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    }
    function toBuffer(data) {
      toBuffer.readOnly = true;
      if (Buffer.isBuffer(data)) return data;
      let buf;
      if (data instanceof ArrayBuffer) {
        buf = new FastBuffer(data);
      } else if (ArrayBuffer.isView(data)) {
        buf = new FastBuffer(data.buffer, data.byteOffset, data.byteLength);
      } else {
        buf = Buffer.from(data);
        toBuffer.readOnly = false;
      }
      return buf;
    }
    module2.exports = {
      concat,
      mask: _mask,
      toArrayBuffer,
      toBuffer,
      unmask: _unmask
    };
    if (!process.env.WS_NO_BUFFER_UTIL) {
      try {
        const bufferUtil = require("bufferutil");
        module2.exports.mask = function(source, mask, output, offset, length) {
          if (length < 48) _mask(source, mask, output, offset, length);
          else bufferUtil.mask(source, mask, output, offset, length);
        };
        module2.exports.unmask = function(buffer, mask) {
          if (buffer.length < 32) _unmask(buffer, mask);
          else bufferUtil.unmask(buffer, mask);
        };
      } catch (e) {
      }
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/limiter.js
var require_limiter = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/limiter.js"(exports2, module2) {
    "use strict";
    var kDone = /* @__PURE__ */ Symbol("kDone");
    var kRun = /* @__PURE__ */ Symbol("kRun");
    var Limiter = class {
      /**
       * Creates a new `Limiter`.
       *
       * @param {Number} [concurrency=Infinity] The maximum number of jobs allowed
       *     to run concurrently
       */
      constructor(concurrency) {
        this[kDone] = () => {
          this.pending--;
          this[kRun]();
        };
        this.concurrency = concurrency || Infinity;
        this.jobs = [];
        this.pending = 0;
      }
      /**
       * Adds a job to the queue.
       *
       * @param {Function} job The job to run
       * @public
       */
      add(job) {
        this.jobs.push(job);
        this[kRun]();
      }
      /**
       * Removes a job from the queue and runs it if possible.
       *
       * @private
       */
      [kRun]() {
        if (this.pending === this.concurrency) return;
        if (this.jobs.length) {
          const job = this.jobs.shift();
          this.pending++;
          job(this[kDone]);
        }
      }
    };
    module2.exports = Limiter;
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/permessage-deflate.js
var require_permessage_deflate = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/permessage-deflate.js"(exports2, module2) {
    "use strict";
    var zlib = require("zlib");
    var bufferUtil = require_buffer_util();
    var Limiter = require_limiter();
    var { kStatusCode } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    var TRAILER = Buffer.from([0, 0, 255, 255]);
    var kPerMessageDeflate = /* @__PURE__ */ Symbol("permessage-deflate");
    var kTotalLength = /* @__PURE__ */ Symbol("total-length");
    var kCallback = /* @__PURE__ */ Symbol("callback");
    var kBuffers = /* @__PURE__ */ Symbol("buffers");
    var kError = /* @__PURE__ */ Symbol("error");
    var zlibLimiter;
    var PerMessageDeflate2 = class {
      /**
       * Creates a PerMessageDeflate instance.
       *
       * @param {Object} [options] Configuration options
       * @param {(Boolean|Number)} [options.clientMaxWindowBits] Advertise support
       *     for, or request, a custom client window size
       * @param {Boolean} [options.clientNoContextTakeover=false] Advertise/
       *     acknowledge disabling of client context takeover
       * @param {Number} [options.concurrencyLimit=10] The number of concurrent
       *     calls to zlib
       * @param {Boolean} [options.isServer=false] Create the instance in either
       *     server or client mode
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {(Boolean|Number)} [options.serverMaxWindowBits] Request/confirm the
       *     use of a custom server window size
       * @param {Boolean} [options.serverNoContextTakeover=false] Request/accept
       *     disabling of server context takeover
       * @param {Number} [options.threshold=1024] Size (in bytes) below which
       *     messages should not be compressed if context takeover is disabled
       * @param {Object} [options.zlibDeflateOptions] Options to pass to zlib on
       *     deflate
       * @param {Object} [options.zlibInflateOptions] Options to pass to zlib on
       *     inflate
       */
      constructor(options) {
        this._options = options || {};
        this._threshold = this._options.threshold !== void 0 ? this._options.threshold : 1024;
        this._maxPayload = this._options.maxPayload | 0;
        this._isServer = !!this._options.isServer;
        this._deflate = null;
        this._inflate = null;
        this.params = null;
        if (!zlibLimiter) {
          const concurrency = this._options.concurrencyLimit !== void 0 ? this._options.concurrencyLimit : 10;
          zlibLimiter = new Limiter(concurrency);
        }
      }
      /**
       * @type {String}
       */
      static get extensionName() {
        return "permessage-deflate";
      }
      /**
       * Create an extension negotiation offer.
       *
       * @return {Object} Extension parameters
       * @public
       */
      offer() {
        const params = {};
        if (this._options.serverNoContextTakeover) {
          params.server_no_context_takeover = true;
        }
        if (this._options.clientNoContextTakeover) {
          params.client_no_context_takeover = true;
        }
        if (this._options.serverMaxWindowBits) {
          params.server_max_window_bits = this._options.serverMaxWindowBits;
        }
        if (this._options.clientMaxWindowBits) {
          params.client_max_window_bits = this._options.clientMaxWindowBits;
        } else if (this._options.clientMaxWindowBits == null) {
          params.client_max_window_bits = true;
        }
        return params;
      }
      /**
       * Accept an extension negotiation offer/response.
       *
       * @param {Array} configurations The extension negotiation offers/reponse
       * @return {Object} Accepted configuration
       * @public
       */
      accept(configurations) {
        configurations = this.normalizeParams(configurations);
        this.params = this._isServer ? this.acceptAsServer(configurations) : this.acceptAsClient(configurations);
        return this.params;
      }
      /**
       * Releases all resources used by the extension.
       *
       * @public
       */
      cleanup() {
        if (this._inflate) {
          this._inflate.close();
          this._inflate = null;
        }
        if (this._deflate) {
          const callback = this._deflate[kCallback];
          this._deflate.close();
          this._deflate = null;
          if (callback) {
            callback(
              new Error(
                "The deflate stream was closed while data was being processed"
              )
            );
          }
        }
      }
      /**
       *  Accept an extension negotiation offer.
       *
       * @param {Array} offers The extension negotiation offers
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsServer(offers) {
        const opts = this._options;
        const accepted = offers.find((params) => {
          if (opts.serverNoContextTakeover === false && params.server_no_context_takeover || params.server_max_window_bits && (opts.serverMaxWindowBits === false || typeof opts.serverMaxWindowBits === "number" && opts.serverMaxWindowBits > params.server_max_window_bits) || typeof opts.clientMaxWindowBits === "number" && (typeof params.client_max_window_bits === "number" ? opts.clientMaxWindowBits > params.client_max_window_bits : !params.client_max_window_bits)) {
            return false;
          }
          return true;
        });
        if (!accepted) {
          throw new Error("None of the extension offers can be accepted");
        }
        if (opts.serverNoContextTakeover) {
          accepted.server_no_context_takeover = true;
        }
        if (opts.clientNoContextTakeover) {
          accepted.client_no_context_takeover = true;
        }
        if (typeof opts.serverMaxWindowBits === "number") {
          accepted.server_max_window_bits = opts.serverMaxWindowBits;
        }
        if (typeof opts.clientMaxWindowBits === "number") {
          accepted.client_max_window_bits = opts.clientMaxWindowBits;
        } else if (accepted.client_max_window_bits === true || opts.clientMaxWindowBits === false) {
          delete accepted.client_max_window_bits;
        }
        return accepted;
      }
      /**
       * Accept the extension negotiation response.
       *
       * @param {Array} response The extension negotiation response
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsClient(response) {
        const params = response[0];
        if (this._options.clientNoContextTakeover === false && params.client_no_context_takeover) {
          throw new Error('Unexpected parameter "client_no_context_takeover"');
        }
        if (!params.client_max_window_bits) {
          if (typeof this._options.clientMaxWindowBits === "number") {
            params.client_max_window_bits = this._options.clientMaxWindowBits;
          }
        } else if (this._options.clientMaxWindowBits === false || typeof this._options.clientMaxWindowBits === "number" && params.client_max_window_bits > this._options.clientMaxWindowBits) {
          throw new Error(
            'Unexpected or invalid parameter "client_max_window_bits"'
          );
        }
        return params;
      }
      /**
       * Normalize parameters.
       *
       * @param {Array} configurations The extension negotiation offers/reponse
       * @return {Array} The offers/response with normalized parameters
       * @private
       */
      normalizeParams(configurations) {
        configurations.forEach((params) => {
          Object.keys(params).forEach((key) => {
            let value = params[key];
            if (value.length > 1) {
              throw new Error(`Parameter "${key}" must have only a single value`);
            }
            value = value[0];
            if (key === "client_max_window_bits") {
              if (value !== true) {
                const num = +value;
                if (!Number.isInteger(num) || num < 8 || num > 15) {
                  throw new TypeError(
                    `Invalid value for parameter "${key}": ${value}`
                  );
                }
                value = num;
              } else if (!this._isServer) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else if (key === "server_max_window_bits") {
              const num = +value;
              if (!Number.isInteger(num) || num < 8 || num > 15) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
              value = num;
            } else if (key === "client_no_context_takeover" || key === "server_no_context_takeover") {
              if (value !== true) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else {
              throw new Error(`Unknown parameter "${key}"`);
            }
            params[key] = value;
          });
        });
        return configurations;
      }
      /**
       * Decompress data. Concurrency limited.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      decompress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._decompress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Compress data. Concurrency limited.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      compress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._compress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Decompress data.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _decompress(data, fin, callback) {
        const endpoint = this._isServer ? "client" : "server";
        if (!this._inflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._inflate = zlib.createInflateRaw({
            ...this._options.zlibInflateOptions,
            windowBits
          });
          this._inflate[kPerMessageDeflate] = this;
          this._inflate[kTotalLength] = 0;
          this._inflate[kBuffers] = [];
          this._inflate.on("error", inflateOnError);
          this._inflate.on("data", inflateOnData);
        }
        this._inflate[kCallback] = callback;
        this._inflate.write(data);
        if (fin) this._inflate.write(TRAILER);
        this._inflate.flush(() => {
          const err = this._inflate[kError];
          if (err) {
            this._inflate.close();
            this._inflate = null;
            callback(err);
            return;
          }
          const data2 = bufferUtil.concat(
            this._inflate[kBuffers],
            this._inflate[kTotalLength]
          );
          if (this._inflate._readableState.endEmitted) {
            this._inflate.close();
            this._inflate = null;
          } else {
            this._inflate[kTotalLength] = 0;
            this._inflate[kBuffers] = [];
            if (fin && this.params[`${endpoint}_no_context_takeover`]) {
              this._inflate.reset();
            }
          }
          callback(null, data2);
        });
      }
      /**
       * Compress data.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _compress(data, fin, callback) {
        const endpoint = this._isServer ? "server" : "client";
        if (!this._deflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._deflate = zlib.createDeflateRaw({
            ...this._options.zlibDeflateOptions,
            windowBits
          });
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          this._deflate.on("data", deflateOnData);
        }
        this._deflate[kCallback] = callback;
        this._deflate.write(data);
        this._deflate.flush(zlib.Z_SYNC_FLUSH, () => {
          if (!this._deflate) {
            return;
          }
          let data2 = bufferUtil.concat(
            this._deflate[kBuffers],
            this._deflate[kTotalLength]
          );
          if (fin) {
            data2 = new FastBuffer(data2.buffer, data2.byteOffset, data2.length - 4);
          }
          this._deflate[kCallback] = null;
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          if (fin && this.params[`${endpoint}_no_context_takeover`]) {
            this._deflate.reset();
          }
          callback(null, data2);
        });
      }
    };
    module2.exports = PerMessageDeflate2;
    function deflateOnData(chunk) {
      this[kBuffers].push(chunk);
      this[kTotalLength] += chunk.length;
    }
    function inflateOnData(chunk) {
      this[kTotalLength] += chunk.length;
      if (this[kPerMessageDeflate]._maxPayload < 1 || this[kTotalLength] <= this[kPerMessageDeflate]._maxPayload) {
        this[kBuffers].push(chunk);
        return;
      }
      this[kError] = new RangeError("Max payload size exceeded");
      this[kError].code = "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH";
      this[kError][kStatusCode] = 1009;
      this.removeListener("data", inflateOnData);
      this.reset();
    }
    function inflateOnError(err) {
      this[kPerMessageDeflate]._inflate = null;
      if (this[kError]) {
        this[kCallback](this[kError]);
        return;
      }
      err[kStatusCode] = 1007;
      this[kCallback](err);
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/validation.js
var require_validation = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/validation.js"(exports2, module2) {
    "use strict";
    var { isUtf8 } = require("buffer");
    var { hasBlob } = require_constants();
    var tokenChars = [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 0 - 15
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 16 - 31
      0,
      1,
      0,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      1,
      1,
      0,
      1,
      1,
      0,
      // 32 - 47
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      0,
      0,
      0,
      // 48 - 63
      0,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 64 - 79
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      1,
      1,
      // 80 - 95
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 96 - 111
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      1,
      0,
      1,
      0
      // 112 - 127
    ];
    function isValidStatusCode(code) {
      return code >= 1e3 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006 || code >= 3e3 && code <= 4999;
    }
    function _isValidUTF8(buf) {
      const len = buf.length;
      let i = 0;
      while (i < len) {
        if ((buf[i] & 128) === 0) {
          i++;
        } else if ((buf[i] & 224) === 192) {
          if (i + 1 === len || (buf[i + 1] & 192) !== 128 || (buf[i] & 254) === 192) {
            return false;
          }
          i += 2;
        } else if ((buf[i] & 240) === 224) {
          if (i + 2 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || buf[i] === 224 && (buf[i + 1] & 224) === 128 || // Overlong
          buf[i] === 237 && (buf[i + 1] & 224) === 160) {
            return false;
          }
          i += 3;
        } else if ((buf[i] & 248) === 240) {
          if (i + 3 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || (buf[i + 3] & 192) !== 128 || buf[i] === 240 && (buf[i + 1] & 240) === 128 || // Overlong
          buf[i] === 244 && buf[i + 1] > 143 || buf[i] > 244) {
            return false;
          }
          i += 4;
        } else {
          return false;
        }
      }
      return true;
    }
    function isBlob(value) {
      return hasBlob && typeof value === "object" && typeof value.arrayBuffer === "function" && typeof value.type === "string" && typeof value.stream === "function" && (value[Symbol.toStringTag] === "Blob" || value[Symbol.toStringTag] === "File");
    }
    module2.exports = {
      isBlob,
      isValidStatusCode,
      isValidUTF8: _isValidUTF8,
      tokenChars
    };
    if (isUtf8) {
      module2.exports.isValidUTF8 = function(buf) {
        return buf.length < 24 ? _isValidUTF8(buf) : isUtf8(buf);
      };
    } else if (!process.env.WS_NO_UTF_8_VALIDATE) {
      try {
        const isValidUTF8 = require("utf-8-validate");
        module2.exports.isValidUTF8 = function(buf) {
          return buf.length < 32 ? _isValidUTF8(buf) : isValidUTF8(buf);
        };
      } catch (e) {
      }
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/receiver.js
var require_receiver = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/receiver.js"(exports2, module2) {
    "use strict";
    var { Writable } = require("stream");
    var PerMessageDeflate2 = require_permessage_deflate();
    var {
      BINARY_TYPES,
      EMPTY_BUFFER,
      kStatusCode,
      kWebSocket
    } = require_constants();
    var { concat, toArrayBuffer, unmask } = require_buffer_util();
    var { isValidStatusCode, isValidUTF8 } = require_validation();
    var FastBuffer = Buffer[Symbol.species];
    var GET_INFO = 0;
    var GET_PAYLOAD_LENGTH_16 = 1;
    var GET_PAYLOAD_LENGTH_64 = 2;
    var GET_MASK = 3;
    var GET_DATA = 4;
    var INFLATING = 5;
    var DEFER_EVENT = 6;
    var Receiver2 = class extends Writable {
      /**
       * Creates a Receiver instance.
       *
       * @param {Object} [options] Options object
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {String} [options.binaryType=nodebuffer] The type for binary data
       * @param {Object} [options.extensions] An object containing the negotiated
       *     extensions
       * @param {Boolean} [options.isServer=false] Specifies whether to operate in
       *     client or server mode
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       */
      constructor(options = {}) {
        super();
        this._allowSynchronousEvents = options.allowSynchronousEvents !== void 0 ? options.allowSynchronousEvents : true;
        this._binaryType = options.binaryType || BINARY_TYPES[0];
        this._extensions = options.extensions || {};
        this._isServer = !!options.isServer;
        this._maxBufferedChunks = options.maxBufferedChunks | 0;
        this._maxFragments = options.maxFragments | 0;
        this._maxPayload = options.maxPayload | 0;
        this._skipUTF8Validation = !!options.skipUTF8Validation;
        this[kWebSocket] = void 0;
        this._bufferedBytes = 0;
        this._buffers = [];
        this._compressed = false;
        this._payloadLength = 0;
        this._mask = void 0;
        this._fragmented = 0;
        this._masked = false;
        this._fin = false;
        this._opcode = 0;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._numFragments = 0;
        this._fragments = [];
        this._errored = false;
        this._loop = false;
        this._state = GET_INFO;
      }
      /**
       * Implements `Writable.prototype._write()`.
       *
       * @param {Buffer} chunk The chunk of data to write
       * @param {String} encoding The character encoding of `chunk`
       * @param {Function} cb Callback
       * @private
       */
      _write(chunk, encoding, cb) {
        if (this._opcode === 8 && this._state == GET_INFO) return cb();
        if (this._maxBufferedChunks > 0 && this._buffers.length >= this._maxBufferedChunks) {
          cb(
            this.createError(
              RangeError,
              "Too many buffered chunks",
              false,
              1008,
              "WS_ERR_TOO_MANY_BUFFERED_PARTS"
            )
          );
          return;
        }
        this._bufferedBytes += chunk.length;
        this._buffers.push(chunk);
        this.startLoop(cb);
      }
      /**
       * Consumes `n` bytes from the buffered data.
       *
       * @param {Number} n The number of bytes to consume
       * @return {Buffer} The consumed bytes
       * @private
       */
      consume(n) {
        this._bufferedBytes -= n;
        if (n === this._buffers[0].length) return this._buffers.shift();
        if (n < this._buffers[0].length) {
          const buf = this._buffers[0];
          this._buffers[0] = new FastBuffer(
            buf.buffer,
            buf.byteOffset + n,
            buf.length - n
          );
          return new FastBuffer(buf.buffer, buf.byteOffset, n);
        }
        const dst = Buffer.allocUnsafe(n);
        do {
          const buf = this._buffers[0];
          const offset = dst.length - n;
          if (n >= buf.length) {
            dst.set(this._buffers.shift(), offset);
          } else {
            dst.set(new Uint8Array(buf.buffer, buf.byteOffset, n), offset);
            this._buffers[0] = new FastBuffer(
              buf.buffer,
              buf.byteOffset + n,
              buf.length - n
            );
          }
          n -= buf.length;
        } while (n > 0);
        return dst;
      }
      /**
       * Starts the parsing loop.
       *
       * @param {Function} cb Callback
       * @private
       */
      startLoop(cb) {
        this._loop = true;
        do {
          switch (this._state) {
            case GET_INFO:
              this.getInfo(cb);
              break;
            case GET_PAYLOAD_LENGTH_16:
              this.getPayloadLength16(cb);
              break;
            case GET_PAYLOAD_LENGTH_64:
              this.getPayloadLength64(cb);
              break;
            case GET_MASK:
              this.getMask();
              break;
            case GET_DATA:
              this.getData(cb);
              break;
            case INFLATING:
            case DEFER_EVENT:
              this._loop = false;
              return;
          }
        } while (this._loop);
        if (!this._errored) cb();
      }
      /**
       * Reads the first two bytes of a frame.
       *
       * @param {Function} cb Callback
       * @private
       */
      getInfo(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        const buf = this.consume(2);
        if ((buf[0] & 48) !== 0) {
          const error = this.createError(
            RangeError,
            "RSV2 and RSV3 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_2_3"
          );
          cb(error);
          return;
        }
        const compressed = (buf[0] & 64) === 64;
        if (compressed && !this._extensions[PerMessageDeflate2.extensionName]) {
          const error = this.createError(
            RangeError,
            "RSV1 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_1"
          );
          cb(error);
          return;
        }
        this._fin = (buf[0] & 128) === 128;
        this._opcode = buf[0] & 15;
        this._payloadLength = buf[1] & 127;
        if (this._opcode === 0) {
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (!this._fragmented) {
            const error = this.createError(
              RangeError,
              "invalid opcode 0",
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._opcode = this._fragmented;
        } else if (this._opcode === 1 || this._opcode === 2) {
          if (this._fragmented) {
            const error = this.createError(
              RangeError,
              `invalid opcode ${this._opcode}`,
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._compressed = compressed;
        } else if (this._opcode > 7 && this._opcode < 11) {
          if (!this._fin) {
            const error = this.createError(
              RangeError,
              "FIN must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_FIN"
            );
            cb(error);
            return;
          }
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (this._payloadLength > 125 || this._opcode === 8 && this._payloadLength === 1) {
            const error = this.createError(
              RangeError,
              `invalid payload length ${this._payloadLength}`,
              true,
              1002,
              "WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH"
            );
            cb(error);
            return;
          }
        } else {
          const error = this.createError(
            RangeError,
            `invalid opcode ${this._opcode}`,
            true,
            1002,
            "WS_ERR_INVALID_OPCODE"
          );
          cb(error);
          return;
        }
        if (!this._fin && !this._fragmented) this._fragmented = this._opcode;
        this._masked = (buf[1] & 128) === 128;
        if (this._isServer) {
          if (!this._masked) {
            const error = this.createError(
              RangeError,
              "MASK must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_MASK"
            );
            cb(error);
            return;
          }
        } else if (this._masked) {
          const error = this.createError(
            RangeError,
            "MASK must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_MASK"
          );
          cb(error);
          return;
        }
        if (this._payloadLength === 126) this._state = GET_PAYLOAD_LENGTH_16;
        else if (this._payloadLength === 127) this._state = GET_PAYLOAD_LENGTH_64;
        else this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+16).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength16(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        this._payloadLength = this.consume(2).readUInt16BE(0);
        this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+64).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength64(cb) {
        if (this._bufferedBytes < 8) {
          this._loop = false;
          return;
        }
        const buf = this.consume(8);
        const num = buf.readUInt32BE(0);
        if (num > Math.pow(2, 53 - 32) - 1) {
          const error = this.createError(
            RangeError,
            "Unsupported WebSocket frame: payload length > 2^53 - 1",
            false,
            1009,
            "WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH"
          );
          cb(error);
          return;
        }
        this._payloadLength = num * Math.pow(2, 32) + buf.readUInt32BE(4);
        this.haveLength(cb);
      }
      /**
       * Payload length has been read.
       *
       * @param {Function} cb Callback
       * @private
       */
      haveLength(cb) {
        if (this._payloadLength && this._opcode < 8) {
          this._totalPayloadLength += this._payloadLength;
          if (this._totalPayloadLength > this._maxPayload && this._maxPayload > 0) {
            const error = this.createError(
              RangeError,
              "Max payload size exceeded",
              false,
              1009,
              "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
            );
            cb(error);
            return;
          }
        }
        if (this._masked) this._state = GET_MASK;
        else this._state = GET_DATA;
      }
      /**
       * Reads mask bytes.
       *
       * @private
       */
      getMask() {
        if (this._bufferedBytes < 4) {
          this._loop = false;
          return;
        }
        this._mask = this.consume(4);
        this._state = GET_DATA;
      }
      /**
       * Reads data bytes.
       *
       * @param {Function} cb Callback
       * @private
       */
      getData(cb) {
        let data = EMPTY_BUFFER;
        if (this._payloadLength) {
          if (this._bufferedBytes < this._payloadLength) {
            this._loop = false;
            return;
          }
          data = this.consume(this._payloadLength);
          if (this._masked && (this._mask[0] | this._mask[1] | this._mask[2] | this._mask[3]) !== 0) {
            unmask(data, this._mask);
          }
        }
        if (this._opcode > 7) {
          this.controlMessage(data, cb);
          return;
        }
        if (this._maxFragments > 0 && ++this._numFragments > this._maxFragments) {
          const error = this.createError(
            RangeError,
            "Too many message fragments",
            false,
            1008,
            "WS_ERR_TOO_MANY_BUFFERED_PARTS"
          );
          cb(error);
          return;
        }
        if (this._compressed) {
          this._state = INFLATING;
          this.decompress(data, cb);
          return;
        }
        if (data.length) {
          this._messageLength = this._totalPayloadLength;
          this._fragments.push(data);
        }
        this.dataMessage(cb);
      }
      /**
       * Decompresses data.
       *
       * @param {Buffer} data Compressed data
       * @param {Function} cb Callback
       * @private
       */
      decompress(data, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate2.extensionName];
        perMessageDeflate.decompress(data, this._fin, (err, buf) => {
          if (err) return cb(err);
          if (buf.length) {
            this._messageLength += buf.length;
            if (this._messageLength > this._maxPayload && this._maxPayload > 0) {
              const error = this.createError(
                RangeError,
                "Max payload size exceeded",
                false,
                1009,
                "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
              );
              cb(error);
              return;
            }
            this._fragments.push(buf);
          }
          this.dataMessage(cb);
          if (this._state === GET_INFO) this.startLoop(cb);
        });
      }
      /**
       * Handles a data message.
       *
       * @param {Function} cb Callback
       * @private
       */
      dataMessage(cb) {
        if (!this._fin) {
          this._state = GET_INFO;
          return;
        }
        const messageLength = this._messageLength;
        const fragments = this._fragments;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._fragmented = 0;
        this._numFragments = 0;
        this._fragments = [];
        if (this._opcode === 2) {
          let data;
          if (this._binaryType === "nodebuffer") {
            data = concat(fragments, messageLength);
          } else if (this._binaryType === "arraybuffer") {
            data = toArrayBuffer(concat(fragments, messageLength));
          } else if (this._binaryType === "blob") {
            data = new Blob(fragments);
          } else {
            data = fragments;
          }
          if (this._allowSynchronousEvents) {
            this.emit("message", data, true);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", data, true);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        } else {
          const buf = concat(fragments, messageLength);
          if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
            const error = this.createError(
              Error,
              "invalid UTF-8 sequence",
              true,
              1007,
              "WS_ERR_INVALID_UTF8"
            );
            cb(error);
            return;
          }
          if (this._state === INFLATING || this._allowSynchronousEvents) {
            this.emit("message", buf, false);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", buf, false);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        }
      }
      /**
       * Handles a control message.
       *
       * @param {Buffer} data Data to handle
       * @return {(Error|RangeError|undefined)} A possible error
       * @private
       */
      controlMessage(data, cb) {
        if (this._opcode === 8) {
          if (data.length === 0) {
            this._loop = false;
            this.emit("conclude", 1005, EMPTY_BUFFER);
            this.end();
          } else {
            const code = data.readUInt16BE(0);
            if (!isValidStatusCode(code)) {
              const error = this.createError(
                RangeError,
                `invalid status code ${code}`,
                true,
                1002,
                "WS_ERR_INVALID_CLOSE_CODE"
              );
              cb(error);
              return;
            }
            const buf = new FastBuffer(
              data.buffer,
              data.byteOffset + 2,
              data.length - 2
            );
            if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
              const error = this.createError(
                Error,
                "invalid UTF-8 sequence",
                true,
                1007,
                "WS_ERR_INVALID_UTF8"
              );
              cb(error);
              return;
            }
            this._loop = false;
            this.emit("conclude", code, buf);
            this.end();
          }
          this._state = GET_INFO;
          return;
        }
        if (this._allowSynchronousEvents) {
          this.emit(this._opcode === 9 ? "ping" : "pong", data);
          this._state = GET_INFO;
        } else {
          this._state = DEFER_EVENT;
          setImmediate(() => {
            this.emit(this._opcode === 9 ? "ping" : "pong", data);
            this._state = GET_INFO;
            this.startLoop(cb);
          });
        }
      }
      /**
       * Builds an error object.
       *
       * @param {function(new:Error|RangeError)} ErrorCtor The error constructor
       * @param {String} message The error message
       * @param {Boolean} prefix Specifies whether or not to add a default prefix to
       *     `message`
       * @param {Number} statusCode The status code
       * @param {String} errorCode The exposed error code
       * @return {(Error|RangeError)} The error
       * @private
       */
      createError(ErrorCtor, message, prefix, statusCode, errorCode) {
        this._loop = false;
        this._errored = true;
        const err = new ErrorCtor(
          prefix ? `Invalid WebSocket frame: ${message}` : message
        );
        Error.captureStackTrace(err, this.createError);
        err.code = errorCode;
        err[kStatusCode] = statusCode;
        return err;
      }
    };
    module2.exports = Receiver2;
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/sender.js
var require_sender = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/sender.js"(exports2, module2) {
    "use strict";
    var { Duplex } = require("stream");
    var { randomFillSync } = require("crypto");
    var {
      types: { isUint8Array }
    } = require("util");
    var PerMessageDeflate2 = require_permessage_deflate();
    var { EMPTY_BUFFER, kWebSocket, NOOP } = require_constants();
    var { isBlob, isValidStatusCode } = require_validation();
    var { mask: applyMask, toBuffer } = require_buffer_util();
    var kByteLength = /* @__PURE__ */ Symbol("kByteLength");
    var maskBuffer = Buffer.alloc(4);
    var RANDOM_POOL_SIZE = 8 * 1024;
    var randomPool;
    var randomPoolPointer = RANDOM_POOL_SIZE;
    var DEFAULT = 0;
    var DEFLATING = 1;
    var GET_BLOB_DATA = 2;
    var Sender2 = class _Sender {
      /**
       * Creates a Sender instance.
       *
       * @param {Duplex} socket The connection socket
       * @param {Object} [extensions] An object containing the negotiated extensions
       * @param {Function} [generateMask] The function used to generate the masking
       *     key
       */
      constructor(socket, extensions2, generateMask) {
        this._extensions = extensions2 || {};
        if (generateMask) {
          this._generateMask = generateMask;
          this._maskBuffer = Buffer.alloc(4);
        }
        this._socket = socket;
        this._firstFragment = true;
        this._compress = false;
        this._bufferedBytes = 0;
        this._queue = [];
        this._state = DEFAULT;
        this.onerror = NOOP;
        this[kWebSocket] = void 0;
      }
      /**
       * Frames a piece of data according to the HyBi WebSocket protocol.
       *
       * @param {(Buffer|String)} data The data to frame
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @return {(Buffer|String)[]} The framed data
       * @public
       */
      static frame(data, options) {
        let mask;
        let merge = false;
        let offset = 2;
        let skipMasking = false;
        if (options.mask) {
          mask = options.maskBuffer || maskBuffer;
          if (options.generateMask) {
            options.generateMask(mask);
          } else {
            if (randomPoolPointer === RANDOM_POOL_SIZE) {
              if (randomPool === void 0) {
                randomPool = Buffer.alloc(RANDOM_POOL_SIZE);
              }
              randomFillSync(randomPool, 0, RANDOM_POOL_SIZE);
              randomPoolPointer = 0;
            }
            mask[0] = randomPool[randomPoolPointer++];
            mask[1] = randomPool[randomPoolPointer++];
            mask[2] = randomPool[randomPoolPointer++];
            mask[3] = randomPool[randomPoolPointer++];
          }
          skipMasking = (mask[0] | mask[1] | mask[2] | mask[3]) === 0;
          offset = 6;
        }
        let dataLength;
        if (typeof data === "string") {
          if ((!options.mask || skipMasking) && options[kByteLength] !== void 0) {
            dataLength = options[kByteLength];
          } else {
            data = Buffer.from(data);
            dataLength = data.length;
          }
        } else {
          dataLength = data.length;
          merge = options.mask && options.readOnly && !skipMasking;
        }
        let payloadLength = dataLength;
        if (dataLength >= 65536) {
          offset += 8;
          payloadLength = 127;
        } else if (dataLength > 125) {
          offset += 2;
          payloadLength = 126;
        }
        const target = Buffer.allocUnsafe(merge ? dataLength + offset : offset);
        target[0] = options.fin ? options.opcode | 128 : options.opcode;
        if (options.rsv1) target[0] |= 64;
        target[1] = payloadLength;
        if (payloadLength === 126) {
          target.writeUInt16BE(dataLength, 2);
        } else if (payloadLength === 127) {
          target[2] = target[3] = 0;
          target.writeUIntBE(dataLength, 4, 6);
        }
        if (!options.mask) return [target, data];
        target[1] |= 128;
        target[offset - 4] = mask[0];
        target[offset - 3] = mask[1];
        target[offset - 2] = mask[2];
        target[offset - 1] = mask[3];
        if (skipMasking) return [target, data];
        if (merge) {
          applyMask(data, mask, target, offset, dataLength);
          return [target];
        }
        applyMask(data, mask, data, 0, dataLength);
        return [target, data];
      }
      /**
       * Sends a close message to the other peer.
       *
       * @param {Number} [code] The status code component of the body
       * @param {(String|Buffer)} [data] The message component of the body
       * @param {Boolean} [mask=false] Specifies whether or not to mask the message
       * @param {Function} [cb] Callback
       * @public
       */
      close(code, data, mask, cb) {
        let buf;
        if (code === void 0) {
          buf = EMPTY_BUFFER;
        } else if (typeof code !== "number" || !isValidStatusCode(code)) {
          throw new TypeError("First argument must be a valid error code number");
        } else if (data === void 0 || !data.length) {
          buf = Buffer.allocUnsafe(2);
          buf.writeUInt16BE(code, 0);
        } else {
          const length = Buffer.byteLength(data);
          if (length > 123) {
            throw new RangeError("The message must not be greater than 123 bytes");
          }
          buf = Buffer.allocUnsafe(2 + length);
          buf.writeUInt16BE(code, 0);
          if (typeof data === "string") {
            buf.write(data, 2);
          } else if (isUint8Array(data)) {
            buf.set(data, 2);
          } else {
            throw new TypeError("Second argument must be a string or a Uint8Array");
          }
        }
        const options = {
          [kByteLength]: buf.length,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 8,
          readOnly: false,
          rsv1: false
        };
        if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, buf, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(buf, options), cb);
        }
      }
      /**
       * Sends a ping message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      ping(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 9,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a pong message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      pong(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 10,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a data message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Object} options Options object
       * @param {Boolean} [options.binary=false] Specifies whether `data` is binary
       *     or text
       * @param {Boolean} [options.compress=false] Specifies whether or not to
       *     compress `data`
       * @param {Boolean} [options.fin=false] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Function} [cb] Callback
       * @public
       */
      send(data, options, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate2.extensionName];
        let opcode = options.binary ? 2 : 1;
        let rsv1 = options.compress;
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (this._firstFragment) {
          this._firstFragment = false;
          if (rsv1 && perMessageDeflate && perMessageDeflate.params[perMessageDeflate._isServer ? "server_no_context_takeover" : "client_no_context_takeover"]) {
            rsv1 = byteLength >= perMessageDeflate._threshold;
          }
          this._compress = rsv1;
        } else {
          rsv1 = false;
          opcode = 0;
        }
        if (options.fin) this._firstFragment = true;
        const opts = {
          [kByteLength]: byteLength,
          fin: options.fin,
          generateMask: this._generateMask,
          mask: options.mask,
          maskBuffer: this._maskBuffer,
          opcode,
          readOnly,
          rsv1
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, this._compress, opts, cb]);
          } else {
            this.getBlobData(data, this._compress, opts, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, this._compress, opts, cb]);
        } else {
          this.dispatch(data, this._compress, opts, cb);
        }
      }
      /**
       * Gets the contents of a blob as binary data.
       *
       * @param {Blob} blob The blob
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     the data
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      getBlobData(blob, compress, options, cb) {
        this._bufferedBytes += options[kByteLength];
        this._state = GET_BLOB_DATA;
        blob.arrayBuffer().then((arrayBuffer) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while the blob was being read"
            );
            process.nextTick(callCallbacks, this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          const data = toBuffer(arrayBuffer);
          if (!compress) {
            this._state = DEFAULT;
            this.sendFrame(_Sender.frame(data, options), cb);
            this.dequeue();
          } else {
            this.dispatch(data, compress, options, cb);
          }
        }).catch((err) => {
          process.nextTick(onError, this, err, cb);
        });
      }
      /**
       * Dispatches a message.
       *
       * @param {(Buffer|String)} data The message to send
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     `data`
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      dispatch(data, compress, options, cb) {
        if (!compress) {
          this.sendFrame(_Sender.frame(data, options), cb);
          return;
        }
        const perMessageDeflate = this._extensions[PerMessageDeflate2.extensionName];
        this._bufferedBytes += options[kByteLength];
        this._state = DEFLATING;
        perMessageDeflate.compress(data, options.fin, (_, buf) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while data was being compressed"
            );
            callCallbacks(this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          this._state = DEFAULT;
          options.readOnly = false;
          this.sendFrame(_Sender.frame(buf, options), cb);
          this.dequeue();
        });
      }
      /**
       * Executes queued send operations.
       *
       * @private
       */
      dequeue() {
        while (this._state === DEFAULT && this._queue.length) {
          const params = this._queue.shift();
          this._bufferedBytes -= params[3][kByteLength];
          Reflect.apply(params[0], this, params.slice(1));
        }
      }
      /**
       * Enqueues a send operation.
       *
       * @param {Array} params Send operation parameters.
       * @private
       */
      enqueue(params) {
        this._bufferedBytes += params[3][kByteLength];
        this._queue.push(params);
      }
      /**
       * Sends a frame.
       *
       * @param {(Buffer | String)[]} list The frame to send
       * @param {Function} [cb] Callback
       * @private
       */
      sendFrame(list, cb) {
        if (list.length === 2) {
          this._socket.cork();
          this._socket.write(list[0]);
          this._socket.write(list[1], cb);
          this._socket.uncork();
        } else {
          this._socket.write(list[0], cb);
        }
      }
    };
    module2.exports = Sender2;
    function callCallbacks(sender, err, cb) {
      if (typeof cb === "function") cb(err);
      for (let i = 0; i < sender._queue.length; i++) {
        const params = sender._queue[i];
        const callback = params[params.length - 1];
        if (typeof callback === "function") callback(err);
      }
    }
    function onError(sender, err, cb) {
      callCallbacks(sender, err, cb);
      sender.onerror(err);
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/event-target.js
var require_event_target = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/event-target.js"(exports2, module2) {
    "use strict";
    var { kForOnEventAttribute, kListener } = require_constants();
    var kCode = /* @__PURE__ */ Symbol("kCode");
    var kData = /* @__PURE__ */ Symbol("kData");
    var kError = /* @__PURE__ */ Symbol("kError");
    var kMessage = /* @__PURE__ */ Symbol("kMessage");
    var kReason = /* @__PURE__ */ Symbol("kReason");
    var kTarget = /* @__PURE__ */ Symbol("kTarget");
    var kType = /* @__PURE__ */ Symbol("kType");
    var kWasClean = /* @__PURE__ */ Symbol("kWasClean");
    var Event = class {
      /**
       * Create a new `Event`.
       *
       * @param {String} type The name of the event
       * @throws {TypeError} If the `type` argument is not specified
       */
      constructor(type) {
        this[kTarget] = null;
        this[kType] = type;
      }
      /**
       * @type {*}
       */
      get target() {
        return this[kTarget];
      }
      /**
       * @type {String}
       */
      get type() {
        return this[kType];
      }
    };
    Object.defineProperty(Event.prototype, "target", { enumerable: true });
    Object.defineProperty(Event.prototype, "type", { enumerable: true });
    var CloseEvent = class extends Event {
      /**
       * Create a new `CloseEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {Number} [options.code=0] The status code explaining why the
       *     connection was closed
       * @param {String} [options.reason=''] A human-readable string explaining why
       *     the connection was closed
       * @param {Boolean} [options.wasClean=false] Indicates whether or not the
       *     connection was cleanly closed
       */
      constructor(type, options = {}) {
        super(type);
        this[kCode] = options.code === void 0 ? 0 : options.code;
        this[kReason] = options.reason === void 0 ? "" : options.reason;
        this[kWasClean] = options.wasClean === void 0 ? false : options.wasClean;
      }
      /**
       * @type {Number}
       */
      get code() {
        return this[kCode];
      }
      /**
       * @type {String}
       */
      get reason() {
        return this[kReason];
      }
      /**
       * @type {Boolean}
       */
      get wasClean() {
        return this[kWasClean];
      }
    };
    Object.defineProperty(CloseEvent.prototype, "code", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "reason", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "wasClean", { enumerable: true });
    var ErrorEvent = class extends Event {
      /**
       * Create a new `ErrorEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.error=null] The error that generated this event
       * @param {String} [options.message=''] The error message
       */
      constructor(type, options = {}) {
        super(type);
        this[kError] = options.error === void 0 ? null : options.error;
        this[kMessage] = options.message === void 0 ? "" : options.message;
      }
      /**
       * @type {*}
       */
      get error() {
        return this[kError];
      }
      /**
       * @type {String}
       */
      get message() {
        return this[kMessage];
      }
    };
    Object.defineProperty(ErrorEvent.prototype, "error", { enumerable: true });
    Object.defineProperty(ErrorEvent.prototype, "message", { enumerable: true });
    var MessageEvent = class extends Event {
      /**
       * Create a new `MessageEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.data=null] The message content
       */
      constructor(type, options = {}) {
        super(type);
        this[kData] = options.data === void 0 ? null : options.data;
      }
      /**
       * @type {*}
       */
      get data() {
        return this[kData];
      }
    };
    Object.defineProperty(MessageEvent.prototype, "data", { enumerable: true });
    var EventTarget = {
      /**
       * Register an event listener.
       *
       * @param {String} type A string representing the event type to listen for
       * @param {(Function|Object)} handler The listener to add
       * @param {Object} [options] An options object specifies characteristics about
       *     the event listener
       * @param {Boolean} [options.once=false] A `Boolean` indicating that the
       *     listener should be invoked at most once after being added. If `true`,
       *     the listener would be automatically removed when invoked.
       * @public
       */
      addEventListener(type, handler, options = {}) {
        for (const listener of this.listeners(type)) {
          if (!options[kForOnEventAttribute] && listener[kListener] === handler && !listener[kForOnEventAttribute]) {
            return;
          }
        }
        let wrapper;
        if (type === "message") {
          wrapper = function onMessage(data, isBinary) {
            const event = new MessageEvent("message", {
              data: isBinary ? data : data.toString()
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "close") {
          wrapper = function onClose(code, message) {
            const event = new CloseEvent("close", {
              code,
              reason: message.toString(),
              wasClean: this._closeFrameReceived && this._closeFrameSent
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "error") {
          wrapper = function onError(error) {
            const event = new ErrorEvent("error", {
              error,
              message: error.message
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "open") {
          wrapper = function onOpen() {
            const event = new Event("open");
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else {
          return;
        }
        wrapper[kForOnEventAttribute] = !!options[kForOnEventAttribute];
        wrapper[kListener] = handler;
        if (options.once) {
          this.once(type, wrapper);
        } else {
          this.on(type, wrapper);
        }
      },
      /**
       * Remove an event listener.
       *
       * @param {String} type A string representing the event type to remove
       * @param {(Function|Object)} handler The listener to remove
       * @public
       */
      removeEventListener(type, handler) {
        for (const listener of this.listeners(type)) {
          if (listener[kListener] === handler && !listener[kForOnEventAttribute]) {
            this.removeListener(type, listener);
            break;
          }
        }
      }
    };
    module2.exports = {
      CloseEvent,
      ErrorEvent,
      Event,
      EventTarget,
      MessageEvent
    };
    function callListener(listener, thisArg, event) {
      if (typeof listener === "object" && listener.handleEvent) {
        listener.handleEvent.call(listener, event);
      } else {
        listener.call(thisArg, event);
      }
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/extension.js
var require_extension = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/extension.js"(exports2, module2) {
    "use strict";
    var { tokenChars } = require_validation();
    function push(dest, name, elem) {
      if (dest[name] === void 0) dest[name] = [elem];
      else dest[name].push(elem);
    }
    function parse(header) {
      const offers = /* @__PURE__ */ Object.create(null);
      let params = /* @__PURE__ */ Object.create(null);
      let mustUnescape = false;
      let isEscaping = false;
      let inQuotes = false;
      let extensionName;
      let paramName;
      let start = -1;
      let code = -1;
      let end = -1;
      let i = 0;
      for (; i < header.length; i++) {
        code = header.charCodeAt(i);
        if (extensionName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (i !== 0 && (code === 32 || code === 9)) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            const name = header.slice(start, end);
            if (code === 44) {
              push(offers, name, params);
              params = /* @__PURE__ */ Object.create(null);
            } else {
              extensionName = name;
            }
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else if (paramName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (code === 32 || code === 9) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            push(params, header.slice(start, end), true);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            start = end = -1;
          } else if (code === 61 && start !== -1 && end === -1) {
            paramName = header.slice(start, i);
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else {
          if (isEscaping) {
            if (tokenChars[code] !== 1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (start === -1) start = i;
            else if (!mustUnescape) mustUnescape = true;
            isEscaping = false;
          } else if (inQuotes) {
            if (tokenChars[code] === 1) {
              if (start === -1) start = i;
            } else if (code === 34 && start !== -1) {
              inQuotes = false;
              end = i;
            } else if (code === 92) {
              isEscaping = true;
            } else {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
          } else if (code === 34 && header.charCodeAt(i - 1) === 61) {
            inQuotes = true;
          } else if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (start !== -1 && (code === 32 || code === 9)) {
            if (end === -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            let value = header.slice(start, end);
            if (mustUnescape) {
              value = value.replace(/\\/g, "");
              mustUnescape = false;
            }
            push(params, paramName, value);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            paramName = void 0;
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        }
      }
      if (start === -1 || inQuotes || code === 32 || code === 9) {
        throw new SyntaxError("Unexpected end of input");
      }
      if (end === -1) end = i;
      const token = header.slice(start, end);
      if (extensionName === void 0) {
        push(offers, token, params);
      } else {
        if (paramName === void 0) {
          push(params, token, true);
        } else if (mustUnescape) {
          push(params, paramName, token.replace(/\\/g, ""));
        } else {
          push(params, paramName, token);
        }
        push(offers, extensionName, params);
      }
      return offers;
    }
    function format(extensions2) {
      return Object.keys(extensions2).map((extension2) => {
        let configurations = extensions2[extension2];
        if (!Array.isArray(configurations)) configurations = [configurations];
        return configurations.map((params) => {
          return [extension2].concat(
            Object.keys(params).map((k) => {
              let values = params[k];
              if (!Array.isArray(values)) values = [values];
              return values.map((v) => v === true ? k : `${k}=${v}`).join("; ");
            })
          ).join("; ");
        }).join(", ");
      }).join(", ");
    }
    module2.exports = { format, parse };
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/websocket.js
var require_websocket = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/websocket.js"(exports2, module2) {
    "use strict";
    var EventEmitter3 = require("events");
    var https = require("https");
    var http = require("http");
    var net = require("net");
    var tls = require("tls");
    var { randomBytes, createHash: createHash2 } = require("crypto");
    var { Duplex, Readable } = require("stream");
    var { URL } = require("url");
    var PerMessageDeflate2 = require_permessage_deflate();
    var Receiver2 = require_receiver();
    var Sender2 = require_sender();
    var { isBlob } = require_validation();
    var {
      BINARY_TYPES,
      CLOSE_TIMEOUT,
      EMPTY_BUFFER,
      GUID,
      kForOnEventAttribute,
      kListener,
      kStatusCode,
      kWebSocket,
      NOOP
    } = require_constants();
    var {
      EventTarget: { addEventListener, removeEventListener }
    } = require_event_target();
    var { format, parse } = require_extension();
    var { toBuffer } = require_buffer_util();
    var kAborted = /* @__PURE__ */ Symbol("kAborted");
    var protocolVersions = [8, 13];
    var readyStates = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"];
    var subprotocolRegex = /^[!#$%&'*+\-.0-9A-Z^_`|a-z~]+$/;
    var WebSocket2 = class _WebSocket extends EventEmitter3 {
      /**
       * Create a new `WebSocket`.
       *
       * @param {(String|URL)} address The URL to which to connect
       * @param {(String|String[])} [protocols] The subprotocols
       * @param {Object} [options] Connection options
       */
      constructor(address, protocols, options) {
        super();
        this._binaryType = BINARY_TYPES[0];
        this._closeCode = 1006;
        this._closeFrameReceived = false;
        this._closeFrameSent = false;
        this._closeMessage = EMPTY_BUFFER;
        this._closeTimer = null;
        this._errorEmitted = false;
        this._extensions = {};
        this._paused = false;
        this._protocol = "";
        this._readyState = _WebSocket.CONNECTING;
        this._receiver = null;
        this._sender = null;
        this._socket = null;
        if (address !== null) {
          this._bufferedAmount = 0;
          this._isServer = false;
          this._redirects = 0;
          if (protocols === void 0) {
            protocols = [];
          } else if (!Array.isArray(protocols)) {
            if (typeof protocols === "object" && protocols !== null) {
              options = protocols;
              protocols = [];
            } else {
              protocols = [protocols];
            }
          }
          initAsClient(this, address, protocols, options);
        } else {
          this._autoPong = options.autoPong;
          this._closeTimeout = options.closeTimeout;
          this._isServer = true;
        }
      }
      /**
       * For historical reasons, the custom "nodebuffer" type is used by the default
       * instead of "blob".
       *
       * @type {String}
       */
      get binaryType() {
        return this._binaryType;
      }
      set binaryType(type) {
        if (!BINARY_TYPES.includes(type)) return;
        this._binaryType = type;
        if (this._receiver) this._receiver._binaryType = type;
      }
      /**
       * @type {Number}
       */
      get bufferedAmount() {
        if (!this._socket) return this._bufferedAmount;
        return this._socket._writableState.length + this._sender._bufferedBytes;
      }
      /**
       * @type {String}
       */
      get extensions() {
        return Object.keys(this._extensions).join();
      }
      /**
       * @type {Boolean}
       */
      get isPaused() {
        return this._paused;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onclose() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onerror() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onopen() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onmessage() {
        return null;
      }
      /**
       * @type {String}
       */
      get protocol() {
        return this._protocol;
      }
      /**
       * @type {Number}
       */
      get readyState() {
        return this._readyState;
      }
      /**
       * @type {String}
       */
      get url() {
        return this._url;
      }
      /**
       * Set up the socket and the internal resources.
       *
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Object} options Options object
       * @param {Boolean} [options.allowSynchronousEvents=false] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message size
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @private
       */
      setSocket(socket, head, options) {
        const receiver = new Receiver2({
          allowSynchronousEvents: options.allowSynchronousEvents,
          binaryType: this.binaryType,
          extensions: this._extensions,
          isServer: this._isServer,
          maxBufferedChunks: options.maxBufferedChunks,
          maxFragments: options.maxFragments,
          maxPayload: options.maxPayload,
          skipUTF8Validation: options.skipUTF8Validation
        });
        const sender = new Sender2(socket, this._extensions, options.generateMask);
        this._receiver = receiver;
        this._sender = sender;
        this._socket = socket;
        receiver[kWebSocket] = this;
        sender[kWebSocket] = this;
        socket[kWebSocket] = this;
        receiver.on("conclude", receiverOnConclude);
        receiver.on("drain", receiverOnDrain);
        receiver.on("error", receiverOnError);
        receiver.on("message", receiverOnMessage);
        receiver.on("ping", receiverOnPing);
        receiver.on("pong", receiverOnPong);
        sender.onerror = senderOnError;
        if (socket.setTimeout) socket.setTimeout(0);
        if (socket.setNoDelay) socket.setNoDelay();
        if (head.length > 0) socket.unshift(head);
        socket.on("close", socketOnClose);
        socket.on("data", socketOnData);
        socket.on("end", socketOnEnd);
        socket.on("error", socketOnError);
        this._readyState = _WebSocket.OPEN;
        this.emit("open");
      }
      /**
       * Emit the `'close'` event.
       *
       * @private
       */
      emitClose() {
        if (!this._socket) {
          this._readyState = _WebSocket.CLOSED;
          this.emit("close", this._closeCode, this._closeMessage);
          return;
        }
        if (this._extensions[PerMessageDeflate2.extensionName]) {
          this._extensions[PerMessageDeflate2.extensionName].cleanup();
        }
        this._receiver.removeAllListeners();
        this._readyState = _WebSocket.CLOSED;
        this.emit("close", this._closeCode, this._closeMessage);
      }
      /**
       * Start a closing handshake.
       *
       *          +----------+   +-----------+   +----------+
       *     - - -|ws.close()|-->|close frame|-->|ws.close()|- - -
       *    |     +----------+   +-----------+   +----------+     |
       *          +----------+   +-----------+         |
       * CLOSING  |ws.close()|<--|close frame|<--+-----+       CLOSING
       *          +----------+   +-----------+   |
       *    |           |                        |   +---+        |
       *                +------------------------+-->|fin| - - - -
       *    |         +---+                      |   +---+
       *     - - - - -|fin|<---------------------+
       *              +---+
       *
       * @param {Number} [code] Status code explaining why the connection is closing
       * @param {(String|Buffer)} [data] The reason why the connection is
       *     closing
       * @public
       */
      close(code, data) {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this.readyState === _WebSocket.CLOSING) {
          if (this._closeFrameSent && (this._closeFrameReceived || this._receiver._writableState.errorEmitted)) {
            this._socket.end();
          }
          return;
        }
        this._readyState = _WebSocket.CLOSING;
        this._sender.close(code, data, !this._isServer, (err) => {
          if (err) return;
          this._closeFrameSent = true;
          if (this._closeFrameReceived || this._receiver._writableState.errorEmitted) {
            this._socket.end();
          }
        });
        setCloseTimer(this);
      }
      /**
       * Pause the socket.
       *
       * @public
       */
      pause() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = true;
        this._socket.pause();
      }
      /**
       * Send a ping.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the ping is sent
       * @public
       */
      ping(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.ping(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Send a pong.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the pong is sent
       * @public
       */
      pong(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.pong(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Resume the socket.
       *
       * @public
       */
      resume() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = false;
        if (!this._receiver._writableState.needDrain) this._socket.resume();
      }
      /**
       * Send a data message.
       *
       * @param {*} data The message to send
       * @param {Object} [options] Options object
       * @param {Boolean} [options.binary] Specifies whether `data` is binary or
       *     text
       * @param {Boolean} [options.compress] Specifies whether or not to compress
       *     `data`
       * @param {Boolean} [options.fin=true] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when data is written out
       * @public
       */
      send(data, options, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof options === "function") {
          cb = options;
          options = {};
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        const opts = {
          binary: typeof data !== "string",
          mask: !this._isServer,
          compress: true,
          fin: true,
          ...options
        };
        if (!this._extensions[PerMessageDeflate2.extensionName]) {
          opts.compress = false;
        }
        this._sender.send(data || EMPTY_BUFFER, opts, cb);
      }
      /**
       * Forcibly close the connection.
       *
       * @public
       */
      terminate() {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this._socket) {
          this._readyState = _WebSocket.CLOSING;
          this._socket.destroy();
        }
      }
    };
    Object.defineProperty(WebSocket2, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket2.prototype, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket2, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket2.prototype, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket2, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket2.prototype, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket2, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    Object.defineProperty(WebSocket2.prototype, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    [
      "binaryType",
      "bufferedAmount",
      "extensions",
      "isPaused",
      "protocol",
      "readyState",
      "url"
    ].forEach((property) => {
      Object.defineProperty(WebSocket2.prototype, property, { enumerable: true });
    });
    ["open", "error", "close", "message"].forEach((method) => {
      Object.defineProperty(WebSocket2.prototype, `on${method}`, {
        enumerable: true,
        get() {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) return listener[kListener];
          }
          return null;
        },
        set(handler) {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) {
              this.removeListener(method, listener);
              break;
            }
          }
          if (typeof handler !== "function") return;
          this.addEventListener(method, handler, {
            [kForOnEventAttribute]: true
          });
        }
      });
    });
    WebSocket2.prototype.addEventListener = addEventListener;
    WebSocket2.prototype.removeEventListener = removeEventListener;
    module2.exports = WebSocket2;
    function initAsClient(websocket, address, protocols, options) {
      const opts = {
        allowSynchronousEvents: true,
        autoPong: true,
        closeTimeout: CLOSE_TIMEOUT,
        protocolVersion: protocolVersions[1],
        maxBufferedChunks: 256 * 1024,
        maxFragments: 16 * 1024,
        maxPayload: 100 * 1024 * 1024,
        skipUTF8Validation: false,
        perMessageDeflate: true,
        followRedirects: false,
        maxRedirects: 10,
        ...options,
        socketPath: void 0,
        hostname: void 0,
        protocol: void 0,
        timeout: void 0,
        method: "GET",
        host: void 0,
        path: void 0,
        port: void 0
      };
      websocket._autoPong = opts.autoPong;
      websocket._closeTimeout = opts.closeTimeout;
      if (!protocolVersions.includes(opts.protocolVersion)) {
        throw new RangeError(
          `Unsupported protocol version: ${opts.protocolVersion} (supported versions: ${protocolVersions.join(", ")})`
        );
      }
      let parsedUrl;
      if (address instanceof URL) {
        parsedUrl = address;
      } else {
        try {
          parsedUrl = new URL(address);
        } catch {
          throw new SyntaxError(`Invalid URL: ${address}`);
        }
      }
      if (parsedUrl.protocol === "http:") {
        parsedUrl.protocol = "ws:";
      } else if (parsedUrl.protocol === "https:") {
        parsedUrl.protocol = "wss:";
      }
      websocket._url = parsedUrl.href;
      const isSecure = parsedUrl.protocol === "wss:";
      const isIpcUrl = parsedUrl.protocol === "ws+unix:";
      let invalidUrlMessage;
      if (parsedUrl.protocol !== "ws:" && !isSecure && !isIpcUrl) {
        invalidUrlMessage = `The URL's protocol must be one of "ws:", "wss:", "http:", "https:", or "ws+unix:"`;
      } else if (isIpcUrl && !parsedUrl.pathname) {
        invalidUrlMessage = "The URL's pathname is empty";
      } else if (parsedUrl.hash) {
        invalidUrlMessage = "The URL contains a fragment identifier";
      }
      if (invalidUrlMessage) {
        const err = new SyntaxError(invalidUrlMessage);
        if (websocket._redirects === 0) {
          throw err;
        } else {
          emitErrorAndClose(websocket, err);
          return;
        }
      }
      const defaultPort = isSecure ? 443 : 80;
      const key = randomBytes(16).toString("base64");
      const request = isSecure ? https.request : http.request;
      const protocolSet = /* @__PURE__ */ new Set();
      let perMessageDeflate;
      opts.createConnection = opts.createConnection || (isSecure ? tlsConnect : netConnect);
      opts.defaultPort = opts.defaultPort || defaultPort;
      opts.port = parsedUrl.port || defaultPort;
      opts.host = parsedUrl.hostname.startsWith("[") ? parsedUrl.hostname.slice(1, -1) : parsedUrl.hostname;
      opts.headers = {
        ...opts.headers,
        "Sec-WebSocket-Version": opts.protocolVersion,
        "Sec-WebSocket-Key": key,
        Connection: "Upgrade",
        Upgrade: "websocket"
      };
      opts.path = parsedUrl.pathname + parsedUrl.search;
      opts.timeout = opts.handshakeTimeout;
      if (opts.perMessageDeflate) {
        perMessageDeflate = new PerMessageDeflate2({
          ...opts.perMessageDeflate,
          isServer: false,
          maxPayload: opts.maxPayload
        });
        opts.headers["Sec-WebSocket-Extensions"] = format({
          [PerMessageDeflate2.extensionName]: perMessageDeflate.offer()
        });
      }
      if (protocols.length) {
        for (const protocol of protocols) {
          if (typeof protocol !== "string" || !subprotocolRegex.test(protocol) || protocolSet.has(protocol)) {
            throw new SyntaxError(
              "An invalid or duplicated subprotocol was specified"
            );
          }
          protocolSet.add(protocol);
        }
        opts.headers["Sec-WebSocket-Protocol"] = protocols.join(",");
      }
      if (opts.origin) {
        if (opts.protocolVersion < 13) {
          opts.headers["Sec-WebSocket-Origin"] = opts.origin;
        } else {
          opts.headers.Origin = opts.origin;
        }
      }
      if (parsedUrl.username || parsedUrl.password) {
        opts.auth = `${parsedUrl.username}:${parsedUrl.password}`;
      }
      if (isIpcUrl) {
        const parts = opts.path.split(":");
        opts.socketPath = parts[0];
        opts.path = parts[1];
      }
      let req;
      if (opts.followRedirects) {
        if (websocket._redirects === 0) {
          websocket._originalIpc = isIpcUrl;
          websocket._originalSecure = isSecure;
          websocket._originalHostOrSocketPath = isIpcUrl ? opts.socketPath : parsedUrl.host;
          const headers = options && options.headers;
          options = { ...options, headers: {} };
          if (headers) {
            for (const [key2, value] of Object.entries(headers)) {
              options.headers[key2.toLowerCase()] = value;
            }
          }
        } else if (websocket.listenerCount("redirect") === 0) {
          const isSameHost = isIpcUrl ? websocket._originalIpc ? opts.socketPath === websocket._originalHostOrSocketPath : false : websocket._originalIpc ? false : parsedUrl.host === websocket._originalHostOrSocketPath;
          if (!isSameHost || websocket._originalSecure && !isSecure) {
            delete opts.headers.authorization;
            delete opts.headers.cookie;
            if (!isSameHost) delete opts.headers.host;
            opts.auth = void 0;
          }
        }
        if (opts.auth && !options.headers.authorization) {
          options.headers.authorization = "Basic " + Buffer.from(opts.auth).toString("base64");
        }
        req = websocket._req = request(opts);
        if (websocket._redirects) {
          websocket.emit("redirect", websocket.url, req);
        }
      } else {
        req = websocket._req = request(opts);
      }
      if (opts.timeout) {
        req.on("timeout", () => {
          abortHandshake(websocket, req, "Opening handshake has timed out");
        });
      }
      req.on("error", (err) => {
        if (req === null || req[kAborted]) return;
        req = websocket._req = null;
        emitErrorAndClose(websocket, err);
      });
      req.on("response", (res) => {
        const location = res.headers.location;
        const statusCode = res.statusCode;
        if (location && opts.followRedirects && statusCode >= 300 && statusCode < 400) {
          if (++websocket._redirects > opts.maxRedirects) {
            abortHandshake(websocket, req, "Maximum redirects exceeded");
            return;
          }
          req.abort();
          let addr;
          try {
            addr = new URL(location, address);
          } catch (e) {
            const err = new SyntaxError(`Invalid URL: ${location}`);
            emitErrorAndClose(websocket, err);
            return;
          }
          initAsClient(websocket, addr, protocols, options);
        } else if (!websocket.emit("unexpected-response", req, res)) {
          abortHandshake(
            websocket,
            req,
            `Unexpected server response: ${res.statusCode}`
          );
        }
      });
      req.on("upgrade", (res, socket, head) => {
        websocket.emit("upgrade", res);
        if (websocket.readyState !== WebSocket2.CONNECTING) return;
        req = websocket._req = null;
        const upgrade = res.headers.upgrade;
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          abortHandshake(websocket, socket, "Invalid Upgrade header");
          return;
        }
        const digest = createHash2("sha1").update(key + GUID).digest("base64");
        if (res.headers["sec-websocket-accept"] !== digest) {
          abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Accept header");
          return;
        }
        const serverProt = res.headers["sec-websocket-protocol"];
        let protError;
        if (serverProt !== void 0) {
          if (!protocolSet.size) {
            protError = "Server sent a subprotocol but none was requested";
          } else if (!protocolSet.has(serverProt)) {
            protError = "Server sent an invalid subprotocol";
          }
        } else if (protocolSet.size) {
          protError = "Server sent no subprotocol";
        }
        if (protError) {
          abortHandshake(websocket, socket, protError);
          return;
        }
        if (serverProt) websocket._protocol = serverProt;
        const secWebSocketExtensions = res.headers["sec-websocket-extensions"];
        if (secWebSocketExtensions !== void 0) {
          if (!perMessageDeflate) {
            const message = "Server sent a Sec-WebSocket-Extensions header but no extension was requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          let extensions2;
          try {
            extensions2 = parse(secWebSocketExtensions);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          const extensionNames = Object.keys(extensions2);
          if (extensionNames.length !== 1 || extensionNames[0] !== PerMessageDeflate2.extensionName) {
            const message = "Server indicated an extension that was not requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          try {
            perMessageDeflate.accept(extensions2[PerMessageDeflate2.extensionName]);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          websocket._extensions[PerMessageDeflate2.extensionName] = perMessageDeflate;
        }
        websocket.setSocket(socket, head, {
          allowSynchronousEvents: opts.allowSynchronousEvents,
          generateMask: opts.generateMask,
          maxBufferedChunks: opts.maxBufferedChunks,
          maxFragments: opts.maxFragments,
          maxPayload: opts.maxPayload,
          skipUTF8Validation: opts.skipUTF8Validation
        });
      });
      if (opts.finishRequest) {
        opts.finishRequest(req, websocket);
      } else {
        req.end();
      }
    }
    function emitErrorAndClose(websocket, err) {
      websocket._readyState = WebSocket2.CLOSING;
      websocket._errorEmitted = true;
      websocket.emit("error", err);
      websocket.emitClose();
    }
    function netConnect(options) {
      options.path = options.socketPath;
      return net.connect(options);
    }
    function tlsConnect(options) {
      options.path = void 0;
      if (!options.servername && options.servername !== "") {
        options.servername = net.isIP(options.host) ? "" : options.host;
      }
      return tls.connect(options);
    }
    function abortHandshake(websocket, stream, message) {
      websocket._readyState = WebSocket2.CLOSING;
      const err = new Error(message);
      Error.captureStackTrace(err, abortHandshake);
      if (stream.setHeader) {
        stream[kAborted] = true;
        stream.abort();
        if (stream.socket && !stream.socket.destroyed) {
          stream.socket.destroy();
        }
        process.nextTick(emitErrorAndClose, websocket, err);
      } else {
        stream.destroy(err);
        stream.once("error", websocket.emit.bind(websocket, "error"));
        stream.once("close", websocket.emitClose.bind(websocket));
      }
    }
    function sendAfterClose(websocket, data, cb) {
      if (data) {
        const length = isBlob(data) ? data.size : toBuffer(data).length;
        if (websocket._socket) websocket._sender._bufferedBytes += length;
        else websocket._bufferedAmount += length;
      }
      if (cb) {
        const err = new Error(
          `WebSocket is not open: readyState ${websocket.readyState} (${readyStates[websocket.readyState]})`
        );
        process.nextTick(cb, err);
      }
    }
    function receiverOnConclude(code, reason) {
      const websocket = this[kWebSocket];
      websocket._closeFrameReceived = true;
      websocket._closeMessage = reason;
      websocket._closeCode = code;
      if (websocket._socket[kWebSocket] === void 0) return;
      websocket._socket.removeListener("data", socketOnData);
      process.nextTick(resume, websocket._socket);
      if (code === 1005) websocket.close();
      else websocket.close(code, reason);
    }
    function receiverOnDrain() {
      const websocket = this[kWebSocket];
      if (!websocket.isPaused) websocket._socket.resume();
    }
    function receiverOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket._socket[kWebSocket] !== void 0) {
        websocket._socket.removeListener("data", socketOnData);
        process.nextTick(resume, websocket._socket);
        websocket.close(err[kStatusCode]);
      }
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function receiverOnFinish() {
      this[kWebSocket].emitClose();
    }
    function receiverOnMessage(data, isBinary) {
      this[kWebSocket].emit("message", data, isBinary);
    }
    function receiverOnPing(data) {
      const websocket = this[kWebSocket];
      if (websocket._autoPong) websocket.pong(data, !this._isServer, NOOP);
      websocket.emit("ping", data);
    }
    function receiverOnPong(data) {
      this[kWebSocket].emit("pong", data);
    }
    function resume(stream) {
      stream.resume();
    }
    function senderOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket.readyState === WebSocket2.CLOSED) return;
      if (websocket.readyState === WebSocket2.OPEN) {
        websocket._readyState = WebSocket2.CLOSING;
        setCloseTimer(websocket);
      }
      this._socket.end();
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function setCloseTimer(websocket) {
      websocket._closeTimer = setTimeout(
        websocket._socket.destroy.bind(websocket._socket),
        websocket._closeTimeout
      );
    }
    function socketOnClose() {
      const websocket = this[kWebSocket];
      this.removeListener("close", socketOnClose);
      this.removeListener("data", socketOnData);
      this.removeListener("end", socketOnEnd);
      websocket._readyState = WebSocket2.CLOSING;
      if (!this._readableState.endEmitted && !websocket._closeFrameReceived && !websocket._receiver._writableState.errorEmitted && this._readableState.length !== 0) {
        const chunk = this.read(this._readableState.length);
        websocket._receiver.write(chunk);
      }
      websocket._receiver.end();
      this[kWebSocket] = void 0;
      clearTimeout(websocket._closeTimer);
      if (websocket._receiver._writableState.finished || websocket._receiver._writableState.errorEmitted) {
        websocket.emitClose();
      } else {
        websocket._receiver.on("error", receiverOnFinish);
        websocket._receiver.on("finish", receiverOnFinish);
      }
    }
    function socketOnData(chunk) {
      if (!this[kWebSocket]._receiver.write(chunk)) {
        this.pause();
      }
    }
    function socketOnEnd() {
      const websocket = this[kWebSocket];
      websocket._readyState = WebSocket2.CLOSING;
      websocket._receiver.end();
      this.end();
    }
    function socketOnError() {
      const websocket = this[kWebSocket];
      this.removeListener("error", socketOnError);
      this.on("error", NOOP);
      if (websocket) {
        websocket._readyState = WebSocket2.CLOSING;
        this.destroy();
      }
    }
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/stream.js
var require_stream = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/stream.js"(exports2, module2) {
    "use strict";
    var WebSocket2 = require_websocket();
    var { Duplex } = require("stream");
    function emitClose(stream) {
      stream.emit("close");
    }
    function duplexOnEnd() {
      if (!this.destroyed && this._writableState.finished) {
        this.destroy();
      }
    }
    function duplexOnError(err) {
      this.removeListener("error", duplexOnError);
      this.destroy();
      if (this.listenerCount("error") === 0) {
        this.emit("error", err);
      }
    }
    function createWebSocketStream2(ws, options) {
      let terminateOnDestroy = true;
      const duplex = new Duplex({
        ...options,
        autoDestroy: false,
        emitClose: false,
        objectMode: false,
        writableObjectMode: false
      });
      ws.on("message", function message(msg, isBinary) {
        const data = !isBinary && duplex._readableState.objectMode ? msg.toString() : msg;
        if (!duplex.push(data)) ws.pause();
      });
      ws.once("error", function error(err) {
        if (duplex.destroyed) return;
        terminateOnDestroy = false;
        duplex.destroy(err);
      });
      ws.once("close", function close() {
        if (duplex.destroyed) return;
        duplex.push(null);
      });
      duplex._destroy = function(err, callback) {
        if (ws.readyState === ws.CLOSED) {
          callback(err);
          process.nextTick(emitClose, duplex);
          return;
        }
        let called = false;
        ws.once("error", function error(err2) {
          called = true;
          callback(err2);
        });
        ws.once("close", function close() {
          if (!called) callback(err);
          process.nextTick(emitClose, duplex);
        });
        if (terminateOnDestroy) ws.terminate();
      };
      duplex._final = function(callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._final(callback);
          });
          return;
        }
        if (ws._socket === null) return;
        if (ws._socket._writableState.finished) {
          callback();
          if (duplex._readableState.endEmitted) duplex.destroy();
        } else {
          ws._socket.once("finish", function finish() {
            callback();
          });
          ws.close();
        }
      };
      duplex._read = function() {
        if (ws.isPaused) ws.resume();
      };
      duplex._write = function(chunk, encoding, callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._write(chunk, encoding, callback);
          });
          return;
        }
        ws.send(chunk, callback);
      };
      duplex.on("end", duplexOnEnd);
      duplex.on("error", duplexOnError);
      return duplex;
    }
    module2.exports = createWebSocketStream2;
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/subprotocol.js
var require_subprotocol = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/subprotocol.js"(exports2, module2) {
    "use strict";
    var { tokenChars } = require_validation();
    function parse(header) {
      const protocols = /* @__PURE__ */ new Set();
      let start = -1;
      let end = -1;
      let i = 0;
      for (i; i < header.length; i++) {
        const code = header.charCodeAt(i);
        if (end === -1 && tokenChars[code] === 1) {
          if (start === -1) start = i;
        } else if (i !== 0 && (code === 32 || code === 9)) {
          if (end === -1 && start !== -1) end = i;
        } else if (code === 44) {
          if (start === -1) {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
          if (end === -1) end = i;
          const protocol2 = header.slice(start, end);
          if (protocols.has(protocol2)) {
            throw new SyntaxError(`The "${protocol2}" subprotocol is duplicated`);
          }
          protocols.add(protocol2);
          start = end = -1;
        } else {
          throw new SyntaxError(`Unexpected character at index ${i}`);
        }
      }
      if (start === -1 || end !== -1) {
        throw new SyntaxError("Unexpected end of input");
      }
      const protocol = header.slice(start, i);
      if (protocols.has(protocol)) {
        throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
      }
      protocols.add(protocol);
      return protocols;
    }
    module2.exports = { parse };
  }
});

// ../../../vscode/extensions/chipos_extension/node_modules/ws/lib/websocket-server.js
var require_websocket_server = __commonJS({
  "../../../vscode/extensions/chipos_extension/node_modules/ws/lib/websocket-server.js"(exports2, module2) {
    "use strict";
    var EventEmitter3 = require("events");
    var http = require("http");
    var { Duplex } = require("stream");
    var { createHash: createHash2 } = require("crypto");
    var extension2 = require_extension();
    var PerMessageDeflate2 = require_permessage_deflate();
    var subprotocol2 = require_subprotocol();
    var WebSocket2 = require_websocket();
    var { CLOSE_TIMEOUT, GUID, kWebSocket } = require_constants();
    var keyRegex = /^[+/0-9A-Za-z]{22}==$/;
    var RUNNING = 0;
    var CLOSING = 1;
    var CLOSED = 2;
    var WebSocketServer2 = class extends EventEmitter3 {
      /**
       * Create a `WebSocketServer` instance.
       *
       * @param {Object} options Configuration options
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Boolean} [options.autoPong=true] Specifies whether or not to
       *     automatically send a pong in response to a ping
       * @param {Number} [options.backlog=511] The maximum length of the queue of
       *     pending connections
       * @param {Boolean} [options.clientTracking=true] Specifies whether or not to
       *     track clients
       * @param {Number} [options.closeTimeout=30000] Duration in milliseconds to
       *     wait for the closing handshake to finish after `websocket.close()` is
       *     called
       * @param {Function} [options.handleProtocols] A hook to handle protocols
       * @param {String} [options.host] The hostname where to bind the server
       * @param {Number} [options.maxBufferedChunks=262144] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=16384] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=104857600] The maximum allowed message
       *     size
       * @param {Boolean} [options.noServer=false] Enable no server mode
       * @param {String} [options.path] Accept only connections matching this path
       * @param {(Boolean|Object)} [options.perMessageDeflate=false] Enable/disable
       *     permessage-deflate
       * @param {Number} [options.port] The port where to bind the server
       * @param {(http.Server|https.Server)} [options.server] A pre-created HTTP/S
       *     server to use
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @param {Function} [options.verifyClient] A hook to reject connections
       * @param {Function} [options.WebSocket=WebSocket] Specifies the `WebSocket`
       *     class to use. It must be the `WebSocket` class or class that extends it
       * @param {Function} [callback] A listener for the `listening` event
       */
      constructor(options, callback) {
        super();
        options = {
          allowSynchronousEvents: true,
          autoPong: true,
          maxBufferedChunks: 256 * 1024,
          maxFragments: 16 * 1024,
          maxPayload: 100 * 1024 * 1024,
          skipUTF8Validation: false,
          perMessageDeflate: false,
          handleProtocols: null,
          clientTracking: true,
          closeTimeout: CLOSE_TIMEOUT,
          verifyClient: null,
          noServer: false,
          backlog: null,
          // use default (511 as implemented in net.js)
          server: null,
          host: null,
          path: null,
          port: null,
          WebSocket: WebSocket2,
          ...options
        };
        if (options.port == null && !options.server && !options.noServer || options.port != null && (options.server || options.noServer) || options.server && options.noServer) {
          throw new TypeError(
            'One and only one of the "port", "server", or "noServer" options must be specified'
          );
        }
        if (options.port != null) {
          this._server = http.createServer((req, res) => {
            const body = http.STATUS_CODES[426];
            res.writeHead(426, {
              "Content-Length": body.length,
              "Content-Type": "text/plain"
            });
            res.end(body);
          });
          this._server.listen(
            options.port,
            options.host,
            options.backlog,
            callback
          );
        } else if (options.server) {
          this._server = options.server;
        }
        if (this._server) {
          const emitConnection = this.emit.bind(this, "connection");
          this._removeListeners = addListeners(this._server, {
            listening: this.emit.bind(this, "listening"),
            error: this.emit.bind(this, "error"),
            upgrade: (req, socket, head) => {
              this.handleUpgrade(req, socket, head, emitConnection);
            }
          });
        }
        if (options.perMessageDeflate === true) options.perMessageDeflate = {};
        if (options.clientTracking) {
          this.clients = /* @__PURE__ */ new Set();
          this._shouldEmitClose = false;
        }
        this.options = options;
        this._state = RUNNING;
      }
      /**
       * Returns the bound address, the address family name, and port of the server
       * as reported by the operating system if listening on an IP socket.
       * If the server is listening on a pipe or UNIX domain socket, the name is
       * returned as a string.
       *
       * @return {(Object|String|null)} The address of the server
       * @public
       */
      address() {
        if (this.options.noServer) {
          throw new Error('The server is operating in "noServer" mode');
        }
        if (!this._server) return null;
        return this._server.address();
      }
      /**
       * Stop the server from accepting new connections and emit the `'close'` event
       * when all existing connections are closed.
       *
       * @param {Function} [cb] A one-time listener for the `'close'` event
       * @public
       */
      close(cb) {
        if (this._state === CLOSED) {
          if (cb) {
            this.once("close", () => {
              cb(new Error("The server is not running"));
            });
          }
          process.nextTick(emitClose, this);
          return;
        }
        if (cb) this.once("close", cb);
        if (this._state === CLOSING) return;
        this._state = CLOSING;
        if (this.options.noServer || this.options.server) {
          if (this._server) {
            this._removeListeners();
            this._removeListeners = this._server = null;
          }
          if (this.clients) {
            if (!this.clients.size) {
              process.nextTick(emitClose, this);
            } else {
              this._shouldEmitClose = true;
            }
          } else {
            process.nextTick(emitClose, this);
          }
        } else {
          const server = this._server;
          this._removeListeners();
          this._removeListeners = this._server = null;
          server.close(() => {
            emitClose(this);
          });
        }
      }
      /**
       * See if a given request should be handled by this server instance.
       *
       * @param {http.IncomingMessage} req Request object to inspect
       * @return {Boolean} `true` if the request is valid, else `false`
       * @public
       */
      shouldHandle(req) {
        if (this.options.path) {
          const index = req.url.indexOf("?");
          const pathname = index !== -1 ? req.url.slice(0, index) : req.url;
          if (pathname !== this.options.path) return false;
        }
        return true;
      }
      /**
       * Handle a HTTP Upgrade request.
       *
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @public
       */
      handleUpgrade(req, socket, head, cb) {
        socket.on("error", socketOnError);
        const key = req.headers["sec-websocket-key"];
        const upgrade = req.headers.upgrade;
        const version = +req.headers["sec-websocket-version"];
        if (req.method !== "GET") {
          const message = "Invalid HTTP method";
          abortHandshakeOrEmitwsClientError(this, req, socket, 405, message);
          return;
        }
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          const message = "Invalid Upgrade header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (key === void 0 || !keyRegex.test(key)) {
          const message = "Missing or invalid Sec-WebSocket-Key header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (version !== 13 && version !== 8) {
          const message = "Missing or invalid Sec-WebSocket-Version header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message, {
            "Sec-WebSocket-Version": "13, 8"
          });
          return;
        }
        if (!this.shouldHandle(req)) {
          abortHandshake(socket, 400);
          return;
        }
        const secWebSocketProtocol = req.headers["sec-websocket-protocol"];
        let protocols = /* @__PURE__ */ new Set();
        if (secWebSocketProtocol !== void 0) {
          try {
            protocols = subprotocol2.parse(secWebSocketProtocol);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Protocol header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        const secWebSocketExtensions = req.headers["sec-websocket-extensions"];
        const extensions2 = {};
        if (this.options.perMessageDeflate && secWebSocketExtensions !== void 0) {
          const perMessageDeflate = new PerMessageDeflate2({
            ...this.options.perMessageDeflate,
            isServer: true,
            maxPayload: this.options.maxPayload
          });
          try {
            const offers = extension2.parse(secWebSocketExtensions);
            if (offers[PerMessageDeflate2.extensionName]) {
              perMessageDeflate.accept(offers[PerMessageDeflate2.extensionName]);
              extensions2[PerMessageDeflate2.extensionName] = perMessageDeflate;
            }
          } catch (err) {
            const message = "Invalid or unacceptable Sec-WebSocket-Extensions header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        if (this.options.verifyClient) {
          const info = {
            origin: req.headers[`${version === 8 ? "sec-websocket-origin" : "origin"}`],
            secure: !!(req.socket.authorized || req.socket.encrypted),
            req
          };
          if (this.options.verifyClient.length === 2) {
            this.options.verifyClient(info, (verified, code, message, headers) => {
              if (!verified) {
                return abortHandshake(socket, code || 401, message, headers);
              }
              this.completeUpgrade(
                extensions2,
                key,
                protocols,
                req,
                socket,
                head,
                cb
              );
            });
            return;
          }
          if (!this.options.verifyClient(info)) return abortHandshake(socket, 401);
        }
        this.completeUpgrade(extensions2, key, protocols, req, socket, head, cb);
      }
      /**
       * Upgrade the connection to WebSocket.
       *
       * @param {Object} extensions The accepted extensions
       * @param {String} key The value of the `Sec-WebSocket-Key` header
       * @param {Set} protocols The subprotocols
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @throws {Error} If called more than once with the same socket
       * @private
       */
      completeUpgrade(extensions2, key, protocols, req, socket, head, cb) {
        if (!socket.readable || !socket.writable) return socket.destroy();
        if (socket[kWebSocket]) {
          throw new Error(
            "server.handleUpgrade() was called more than once with the same socket, possibly due to a misconfiguration"
          );
        }
        if (this._state > RUNNING) return abortHandshake(socket, 503);
        const digest = createHash2("sha1").update(key + GUID).digest("base64");
        const headers = [
          "HTTP/1.1 101 Switching Protocols",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Accept: ${digest}`
        ];
        const ws = new this.options.WebSocket(null, void 0, this.options);
        if (protocols.size) {
          const protocol = this.options.handleProtocols ? this.options.handleProtocols(protocols, req) : protocols.values().next().value;
          if (protocol) {
            headers.push(`Sec-WebSocket-Protocol: ${protocol}`);
            ws._protocol = protocol;
          }
        }
        if (extensions2[PerMessageDeflate2.extensionName]) {
          const params = extensions2[PerMessageDeflate2.extensionName].params;
          const value = extension2.format({
            [PerMessageDeflate2.extensionName]: [params]
          });
          headers.push(`Sec-WebSocket-Extensions: ${value}`);
          ws._extensions = extensions2;
        }
        this.emit("headers", headers, req);
        socket.write(headers.concat("\r\n").join("\r\n"));
        socket.removeListener("error", socketOnError);
        ws.setSocket(socket, head, {
          allowSynchronousEvents: this.options.allowSynchronousEvents,
          maxBufferedChunks: this.options.maxBufferedChunks,
          maxFragments: this.options.maxFragments,
          maxPayload: this.options.maxPayload,
          skipUTF8Validation: this.options.skipUTF8Validation
        });
        if (this.clients) {
          this.clients.add(ws);
          ws.on("close", () => {
            this.clients.delete(ws);
            if (this._shouldEmitClose && !this.clients.size) {
              process.nextTick(emitClose, this);
            }
          });
        }
        cb(ws, req);
      }
    };
    module2.exports = WebSocketServer2;
    function addListeners(server, map) {
      for (const event of Object.keys(map)) server.on(event, map[event]);
      return function removeListeners() {
        for (const event of Object.keys(map)) {
          server.removeListener(event, map[event]);
        }
      };
    }
    function emitClose(server) {
      server._state = CLOSED;
      server.emit("close");
    }
    function socketOnError() {
      this.destroy();
    }
    function abortHandshake(socket, code, message, headers) {
      message = message || http.STATUS_CODES[code];
      headers = {
        Connection: "close",
        "Content-Type": "text/html",
        "Content-Length": Buffer.byteLength(message),
        ...headers
      };
      socket.once("finish", socket.destroy);
      socket.end(
        `HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r
` + Object.keys(headers).map((h) => `${h}: ${headers[h]}`).join("\r\n") + "\r\n\r\n" + message
      );
    }
    function abortHandshakeOrEmitwsClientError(server, req, socket, code, message, headers) {
      if (server.listenerCount("wsClientError")) {
        const err = new Error(message);
        Error.captureStackTrace(err, abortHandshakeOrEmitwsClientError);
        server.emit("wsClientError", err, socket, req);
      } else {
        abortHandshake(socket, code, message, headers);
      }
    }
  }
});

// backend_logic/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode12 = __toESM(require("vscode"));

// backend_logic/artifacts_logic/ArtifactSurfaces.ts
var path = __toESM(require("path"));
var vscode = __toESM(require("vscode"));
var ArtifactSurfaces = class {
  constructor(_extensionUri, chatProvider2) {
    this._extensionUri = _extensionUri;
    this._disposables = [];
    this._artifacts = /* @__PURE__ */ new Map();
    this._status = "\u7B49\u5F85 Agent \u8F93\u51FA";
    this._disposables.push(chatProvider2.onDidPostMessage((message) => {
      this._ingest(message);
      this._broadcast();
    }));
  }
  showTools() {
    if (this._toolsPanel) {
      this._toolsPanel.reveal(vscode.ViewColumn.Active, true);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "chipos.soloDetail",
      "Chip OS Solo",
      { viewColumn: vscode.ViewColumn.Active, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [this._extensionUri]
      }
    );
    this._toolsPanel = panel;
    this._configure(panel.webview);
    panel.onDidDispose(() => {
      if (this._toolsPanel === panel) {
        this._toolsPanel = void 0;
      }
    });
  }
  closeTools() {
    this._toolsPanel?.dispose();
    this._toolsPanel = void 0;
  }
  dispose() {
    this.closeTools();
    for (const disposable of this._disposables) {
      disposable.dispose();
    }
  }
  _configure(webview) {
    webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri]
    };
    webview.html = this._html(webview);
    webview.onDidReceiveMessage((message) => this._handleMessage(message));
  }
  async _handleMessage(message) {
    switch (message.command) {
      case "openArtifact":
        await this._openArtifact(message.path);
        return;
      case "newFile":
        await vscode.commands.executeCommand("workbench.action.files.newUntitledFile");
        return;
      case "openFile":
        await vscode.commands.executeCommand("workbench.action.files.openFile");
        return;
      case "openFolder":
        await vscode.commands.executeCommand("workbench.action.files.openFolder");
        return;
      case "remote":
        await vscode.commands.executeCommand("workbench.action.remote.showMenu");
        return;
      case "terminalEditor":
        await vscode.commands.executeCommand("workbench.action.createTerminalEditor");
        return;
      case "newDocument": {
        const document = await vscode.workspace.openTextDocument({
          language: "markdown",
          content: "# Chip OS Document\n\n"
        });
        await vscode.window.showTextDocument(document, { preview: false });
        return;
      }
      case "settings":
        await vscode.commands.executeCommand("workbench.action.openSettings", "chipos");
        return;
      case "mcpSettings":
        await vscode.commands.executeCommand("chipos.openMcpSettings");
        return;
      case "browserNative":
        await this._openBrowser(message.url, false);
        return;
      case "browserExternal":
        await this._openBrowser(message.url, true);
        return;
    }
  }
  async _openArtifact(filePath) {
    if (!filePath) {
      return;
    }
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
    const uri = path.isAbsolute(filePath) ? vscode.Uri.file(filePath) : folder ? vscode.Uri.joinPath(folder, filePath) : void 0;
    if (!uri) {
      await vscode.window.showWarningMessage("\u8BF7\u5148\u6253\u5F00\u5DE5\u7A0B\u76EE\u5F55\uFF0C\u518D\u9884\u89C8 Agent \u4EA7\u7269\u3002");
      return;
    }
    await vscode.window.showTextDocument(uri, { preview: true });
  }
  async _openBrowser(rawUrl, external) {
    const input = rawUrl?.trim();
    if (!input) {
      return;
    }
    const value = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `http://${input}`;
    let uri;
    try {
      uri = vscode.Uri.parse(value, true);
    } catch {
      await vscode.window.showWarningMessage("\u8BF7\u8F93\u5165\u6709\u6548\u7684 HTTP \u6216 HTTPS \u5730\u5740\u3002");
      return;
    }
    if (uri.scheme !== "http" && uri.scheme !== "https") {
      await vscode.window.showWarningMessage("\u9884\u89C8\u4EC5\u652F\u6301 HTTP \u6216 HTTPS \u5730\u5740\u3002");
      return;
    }
    if (external) {
      await vscode.env.openExternal(uri);
    } else {
      await vscode.commands.executeCommand("simpleBrowser.show", uri.toString(true));
    }
  }
  _ingest(message) {
    const type = typeof message.type === "string" ? message.type : "";
    const data = message.data && typeof message.data === "object" ? message.data : message;
    if (type === "connectionState") {
      this._status = typeof message.label === "string" ? message.label : "\u8FDE\u63A5\u72B6\u6001\u5DF2\u66F4\u65B0";
    } else if (type === "status" || type === "model_output" || type === "tool_start") {
      this._status = this._firstString(data, ["message", "status", "name", "tool"]) ?? "Agent \u6B63\u5728\u6267\u884C";
    } else if (type === "task_complete") {
      this._status = "\u4EFB\u52A1\u5DF2\u5B8C\u6210";
    } else if (type === "error") {
      this._status = this._firstString(data, ["message", "error"]) ?? "\u4EFB\u52A1\u6267\u884C\u5931\u8D25";
    }
    if (type === "fileChanges") {
      const files = Array.isArray(data.files) ? data.files : [];
      for (const file of files) {
        if (!file || typeof file !== "object") {
          continue;
        }
        const entry = file;
        const filePath = this._firstString(entry, ["path", "file", "filePath", "relativePath"]);
        if (filePath) {
          this._addFile(filePath, this._firstString(entry, ["status", "kind"]) ?? "changed");
        }
      }
      return;
    }
    if (type === "diff_preview" || type === "tool_result") {
      const filePath = this._firstString(data, ["path", "file", "file_path", "filePath", "relativePath"]);
      if (filePath) {
        this._addFile(filePath, type === "diff_preview" ? "diff" : "output");
      }
    }
    const reportLabels = {
      sim_report: "Simulation Report",
      coverage_report: "Coverage Report",
      lint_report: "Lint Report",
      ppa_report: "PPA Report",
      spec_review: "Specification Review",
      pre_review_report: "Review Report",
      task_summary: "Task Summary",
      negotiation_view: "Negotiation Result"
    };
    const reportLabel = reportLabels[type];
    if (reportLabel) {
      const id = `${type}:${String(message.sessionId ?? "active")}`;
      this._artifacts.set(id, {
        id,
        label: reportLabel,
        detail: this._firstString(data, ["summary", "message", "title"]) ?? "Agent output",
        kind: "report"
      });
    }
  }
  _addFile(filePath, kind) {
    const id = `file:${filePath}`;
    this._artifacts.set(id, {
      id,
      label: path.basename(filePath),
      detail: filePath,
      path: filePath,
      kind
    });
  }
  _firstString(data, keys) {
    for (const key of keys) {
      if (typeof data[key] === "string" && data[key]) {
        return data[key];
      }
    }
    return void 0;
  }
  _broadcast() {
    this._toolsPanel?.webview.postMessage({
      type: "artifactState",
      status: this._status,
      artifacts: Array.from(this._artifacts.values())
    });
  }
  _html(webview) {
    const nonce = `${Date.now()}${Math.random().toString(16).slice(2)}`;
    const configuration = vscode.workspace.getConfiguration("chipos");
    const initialState = JSON.stringify({
      status: this._status,
      artifacts: Array.from(this._artifacts.values()),
      configuration: {
        backendUrl: configuration.get("backendUrl", "ws://127.0.0.1:8000/ws/agent"),
        model: configuration.get("model", "") || "\u672A\u914D\u7F6E",
        provider: configuration.get("provider", "auto"),
        approve: configuration.get("autoApproveMode", "standard")
      }
    }).replace(/</g, "\\u003c");
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <style>
    :root { color-scheme: light dark; }
    * { box-sizing: border-box; }
    body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size)/1.45 var(--vscode-font-family); }
    button, input { color: inherit; font: inherit; }
    button { cursor: pointer; }
    .shell { min-height: 100vh; display: flex; flex-direction: column; }
    .solo-tabs { position: sticky; top: 0; z-index: 5; min-height: 42px; display: flex; align-items: stretch; padding: 0 10px; border-bottom: 1px solid var(--vscode-editorGroup-border); background: var(--vscode-editorGroupHeader-tabsBackground); }
    .tabs-scroll { display: flex; min-width: 0; overflow-x: auto; }
    .tab, .plus { min-width: 0; padding: 0 14px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--vscode-tab-inactiveForeground); white-space: nowrap; }
    .tab:hover, .plus:hover { color: var(--vscode-tab-activeForeground); background: var(--vscode-toolbar-hoverBackground); }
    .tab.active { color: var(--vscode-tab-activeForeground); border-bottom-color: var(--vscode-focusBorder); background: var(--vscode-tab-activeBackground); }
    .tab:focus-visible, .plus:focus-visible, .action:focus-visible, .artifact:focus-visible, .primary:focus-visible, input:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
    .plus-wrap { position: relative; margin-left: auto; flex: 0 0 auto; }
    .plus { height: 100%; min-width: 38px; padding: 0 12px; font-size: 19px; }
    .plus-menu { position: absolute; top: 38px; right: 0; width: 220px; display: none; padding: 5px; border: 1px solid var(--vscode-menu-border, var(--vscode-editorGroup-border)); border-radius: 6px; background: var(--vscode-menu-background); color: var(--vscode-menu-foreground); box-shadow: 0 8px 24px var(--vscode-widget-shadow); }
    .plus-menu.open { display: grid; }
    .menu-item { padding: 7px 9px; border: 0; border-radius: 4px; background: transparent; color: inherit; text-align: left; }
    .menu-item:hover { background: var(--vscode-menu-selectionBackground); color: var(--vscode-menu-selectionForeground); }
    main { flex: 1; min-height: 0; }
    .page { display: none; min-height: calc(100vh - 43px); padding: clamp(20px, 4vw, 52px); }
    .page.active { display: block; }
    .hero { max-width: 760px; margin: 0 auto 28px; }
    .eyebrow { margin-bottom: 7px; color: var(--vscode-descriptionForeground); font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
    h1 { margin: 0 0 8px; font-size: clamp(23px, 3vw, 34px); line-height: 1.18; font-weight: 600; }
    h2 { margin: 28px 0 10px; font-size: 13px; font-weight: 600; }
    p { margin: 0; color: var(--vscode-descriptionForeground); }
    .status-line { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--vscode-testing-iconPassed); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; max-width: 900px; margin: 0 auto; }
    .action, .config-card, .artifact { min-height: 96px; padding: 15px; border: 1px solid var(--vscode-widget-border, var(--vscode-editorGroup-border)); border-radius: 8px; background: var(--vscode-sideBar-background); text-align: left; }
    .action { display: flex; flex-direction: column; justify-content: space-between; }
    .action:hover, .artifact:hover { border-color: var(--vscode-focusBorder); background: var(--vscode-list-hoverBackground); }
    .action strong, .artifact strong { display: block; margin-bottom: 5px; font-weight: 600; }
    .action small, .artifact small, .config-card small { display: block; color: var(--vscode-descriptionForeground); }
    .config-card code { display: block; margin-top: 9px; overflow: hidden; color: var(--vscode-textPreformat-foreground); text-overflow: ellipsis; white-space: nowrap; }
    .section { max-width: 900px; margin: 0 auto; }
    .artifact-list { display: grid; gap: 7px; }
    .artifact { width: 100%; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; padding: 11px 13px; }
    .artifact .copy { min-width: 0; overflow: hidden; }
    .artifact strong, .artifact small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kind { align-self: center; padding: 2px 7px; border-radius: 10px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-size: 10px; text-transform: uppercase; }
    .empty { padding: 28px; border: 1px dashed var(--vscode-widget-border, var(--vscode-editorGroup-border)); border-radius: 8px; color: var(--vscode-descriptionForeground); text-align: center; }
    .browser { max-width: 1100px; height: calc(100vh - 120px); min-height: 420px; margin: 0 auto; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--vscode-editorGroup-border); border-radius: 8px; background: var(--vscode-editor-background); }
    .preview-tab { width: max-content; padding: 9px 16px; border-right: 1px solid var(--vscode-editorGroup-border); border-bottom: 1px solid var(--vscode-focusBorder); background: var(--vscode-tab-activeBackground); }
    .browser-bar { display: flex; gap: 7px; padding: 8px; border-bottom: 1px solid var(--vscode-editorGroup-border); background: var(--vscode-sideBar-background); }
    .browser-bar input, .vnc-form input { min-width: 0; flex: 1; height: 30px; padding: 0 10px; border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); }
    .icon-button, .primary { min-height: 30px; padding: 4px 10px; border: 1px solid var(--vscode-button-border, transparent); border-radius: 5px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
    .icon-button:hover { background: var(--vscode-button-secondaryHoverBackground); }
    .primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
    .primary:hover { background: var(--vscode-button-hoverBackground); }
    .browser-viewport { flex: 1; display: grid; place-items: center; padding: 28px; background: color-mix(in srgb, var(--vscode-editor-background) 92%, var(--vscode-foreground)); }
    .placeholder { max-width: 520px; text-align: center; }
    .placeholder-mark { width: 54px; height: 54px; display: grid; place-items: center; margin: 0 auto 14px; border: 1px solid var(--vscode-editorGroup-border); border-radius: 12px; color: var(--vscode-descriptionForeground); font-size: 22px; }
    .vnc-form { max-width: 720px; display: flex; gap: 8px; margin: 22px auto; }
    @media (max-width: 700px) { .tab { padding: 0 9px; } .page { padding: 18px; } .grid { grid-template-columns: 1fr; } .browser-bar { flex-wrap: wrap; } .browser-bar input { flex-basis: 100%; order: -1; } }
  </style>
</head>
<body>
  <div class="shell">
    <nav class="solo-tabs" aria-label="SOLO \u5DE5\u5177">
      <div class="tabs-scroll">
        <button class="tab" data-tab="settings">\u8BBE\u7F6E</button>
        <button class="tab active" data-tab="editor">\u7F16\u8F91\u5668</button>
        <button class="tab" data-tab="agent">\u667A\u80FD\u4F53</button>
        <button class="tab" data-tab="mcp">MCP</button>
        <button class="tab" data-tab="browser">\u6D4F\u89C8\u5668</button>
      </div>
      <div class="plus-wrap">
        <button id="plus" class="plus" aria-label="\u6DFB\u52A0\u5DE5\u5177" aria-expanded="false">+</button>
        <div id="plusMenu" class="plus-menu" role="menu">
          <button class="menu-item" data-tab="editor" role="menuitem">\u7F16\u8F91\u5668</button>
          <button class="menu-item" data-command="newDocument" role="menuitem">\u6587\u6863</button>
          <button class="menu-item" data-command="terminalEditor" role="menuitem">\u7EC8\u7AEF</button>
          <button class="menu-item" data-tab="browser" role="menuitem">\u6D4F\u89C8\u5668</button>
          <button class="menu-item" data-tab="changes" role="menuitem">\u4EE3\u7801\u53D8\u66F4</button>
          <button class="menu-item" data-tab="figma" role="menuitem">Figma</button>
          <button class="menu-item" data-tab="vnc" role="menuitem">VNC</button>
          <button class="menu-item" data-tab="eda" role="menuitem">EDA \u9884\u89C8</button>
          <button class="menu-item" data-tab="agent" role="menuitem">\u667A\u80FD\u4F53</button>
          <button class="menu-item" data-tab="mcp" role="menuitem">MCP</button>
        </div>
      </div>
    </nav>
    <main>
      <section class="page" data-page="settings">
        <div class="hero"><div class="eyebrow">Chip OS</div><h1>\u8BBE\u7F6E</h1><p>\u914D\u7F6E Agent \u8FDE\u63A5\u3001\u6A21\u578B\u4E0E\u81EA\u52A8\u6267\u884C\u7B56\u7565\u3002</p></div>
        <div id="configuration" class="grid"></div>
        <div class="section"><h2>\u7BA1\u7406</h2><button class="action" data-command="settings"><strong>\u6253\u5F00\u5B8C\u6574\u8BBE\u7F6E</strong><small>\u5728 VS Code \u8BBE\u7F6E\u7F16\u8F91\u5668\u4E2D\u67E5\u770B\u5168\u90E8 ChipOS \u9009\u9879</small></button></div>
      </section>
      <section class="page active" data-page="editor">
        <div class="hero"><div class="eyebrow">SOLO Workspace</div><h1>\u8981\u4ECE\u54EA\u91CC\u5F00\u59CB\uFF1F</h1><p>\u5728\u53F3\u4FA7\u8BE6\u60C5\u533A\u6253\u5F00\u5DE5\u7A0B\u3001\u6587\u4EF6\u3001\u7EC8\u7AEF\u6216\u8FDC\u7A0B\u73AF\u5883\uFF1BAgent \u5BF9\u8BDD\u4F1A\u59CB\u7EC8\u7559\u5728\u4E2D\u95F4\u3002</p></div>
        <div class="grid">
          <button class="action" data-command="openFolder"><strong>\u6253\u5F00\u5DE5\u7A0B</strong><small>\u9009\u62E9\u672C\u5730\u5DE5\u4F5C\u76EE\u5F55</small></button>
          <button class="action" data-command="newFile"><strong>\u65B0\u5EFA\u6587\u4EF6</strong><small>\u521B\u5EFA\u672A\u547D\u540D\u7F16\u8F91\u5668</small></button>
          <button class="action" data-command="openFile"><strong>\u6253\u5F00\u6587\u4EF6</strong><small>\u9884\u89C8\u4EE3\u7801\u4E0E\u751F\u6210\u4EA7\u7269</small></button>
          <button class="action" data-command="remote"><strong>\u8FDE\u63A5\u8FDC\u7A0B\u73AF\u5883</strong><small>SSH\u3001Tunnel \u4E0E\u8FDC\u7A0B\u5DE5\u4F5C\u533A\u5165\u53E3</small></button>
          <button class="action" data-command="terminalEditor"><strong>\u6253\u5F00\u7EC8\u7AEF</strong><small>\u7EC8\u7AEF\u5728\u8BE6\u60C5\u7F16\u8F91\u533A\u8FD0\u884C\uFF0C\u4E0D\u5360\u7528\u5E95\u90E8 Panel</small></button>
          <button class="action" data-tab="eda"><strong>EDA \u9884\u89C8</strong><small>\u4EFF\u771F\u3001\u6CE2\u5F62\u3001\u8986\u76D6\u7387\u4E0E PPA \u4EA7\u7269</small></button>
        </div>
        <div class="section"><h2>\u6700\u8FD1\u4EA7\u7269</h2><div class="artifact-list" data-artifacts="recent"></div></div>
      </section>
      <section class="page" data-page="agent">
        <div class="hero"><div class="eyebrow">Live Output</div><h1>\u667A\u80FD\u4F53\u4EA7\u7269</h1><p>\u6587\u4EF6\u3001Diff\u3001\u62A5\u544A\u548C\u6267\u884C\u72B6\u6001\u4F1A\u5728\u8FD9\u91CC\u5B9E\u65F6\u66F4\u65B0\u3002</p><div class="status-line"><span class="status-dot"></span><span id="status"></span></div></div>
        <div class="section"><div class="artifact-list" data-artifacts="all"></div></div>
      </section>
      <section class="page" data-page="mcp">
        <div class="hero"><div class="eyebrow">Model Context Protocol</div><h1>MCP</h1><p>\u7BA1\u7406 ChipOS Agent \u53EF\u4EE5\u8C03\u7528\u7684\u5916\u90E8\u5DE5\u5177\u4E0E\u6570\u636E\u670D\u52A1\u3002</p></div>
        <div class="grid">
          <button class="action" data-command="mcpSettings"><strong>MCP Servers</strong><small>\u5728 ChipOS \u4E2D\u914D\u7F6E\u3001\u542F\u7528\u548C\u68C0\u67E5\u670D\u52A1\u5668\u72B6\u6001</small></button>
          <div class="config-card"><small>\u5F53\u524D\u72B6\u6001</small><code>\u7B49\u5F85 MCP \u670D\u52A1\u914D\u7F6E</code></div>
        </div>
      </section>
      <section class="page" data-page="browser">
        <div class="browser">
          <div class="preview-tab">\u9884\u89C8</div>
          <div class="browser-bar"><button class="icon-button" type="button" aria-label="\u540E\u9000">\u2190</button><button class="icon-button" type="button" aria-label="\u524D\u8FDB">\u2192</button><button class="icon-button" type="button" aria-label="\u5237\u65B0">\u21BB</button><input id="browserUrl" value="http://localhost:3000" aria-label="\u9884\u89C8\u5730\u5740"><button id="openBrowser" class="primary" type="button">\u6253\u5F00\u9884\u89C8</button><button id="openExternal" class="icon-button" type="button">\u5916\u90E8\u6253\u5F00</button></div>
          <div class="browser-viewport"><div class="placeholder"><div class="placeholder-mark">\u25CE</div><h1>Web \u4EA7\u7269\u9884\u89C8</h1><p>\u8F93\u5165\u5F00\u53D1\u670D\u52A1\u5668\u5730\u5740\u540E\uFF0C\u5728\u53D7 VS Code \u7BA1\u7406\u7684\u6D4F\u89C8\u5668\u7F16\u8F91\u5668\u4E2D\u6253\u5F00\uFF1B\u8FD9\u91CC\u4FDD\u7559 Trae \u5F0F\u6D4F\u89C8\u5668\u5DE5\u5177\u5165\u53E3\u548C\u5730\u5740\u72B6\u6001\u3002</p></div></div>
        </div>
      </section>
      <section class="page" data-page="changes">
        <div class="hero"><div class="eyebrow">Source Changes</div><h1>\u4EE3\u7801\u53D8\u66F4</h1><p>Agent \u89E6\u53CA\u7684\u6587\u4EF6\u548C Diff \u4F1A\u805A\u5408\u5230\u8FD9\u91CC\uFF0C\u70B9\u51FB\u5373\u53EF\u7528\u539F\u751F\u7F16\u8F91\u5668\u9884\u89C8\u3002</p></div>
        <div class="section"><div class="artifact-list" data-artifacts="files"></div></div>
      </section>
      <section class="page" data-page="figma"><div class="hero"><div class="eyebrow">Design Tool</div><h1>Figma</h1><p>\u5DF2\u9884\u7559\u8BBE\u8BA1\u7A3F\u4E0A\u4E0B\u6587\u5165\u53E3\uFF1B\u540E\u7EED\u53EF\u5728\u6B64\u8FDE\u63A5 Figma MCP \u6216\u4EA7\u54C1\u5185\u7F6E\u8BBE\u8BA1\u670D\u52A1\u3002</p></div><div class="empty">\u5C1A\u672A\u8FDE\u63A5 Figma \u670D\u52A1</div></section>
      <section class="page" data-page="vnc"><div class="hero"><div class="eyebrow">Remote Desktop</div><h1>VNC \u9884\u89C8</h1><p>\u4E3A\u540E\u7EED\u8FDC\u7A0B EDA \u684C\u9762\u548C\u4EFF\u771F GUI \u9884\u7559\u7684\u4E13\u7528\u5DE5\u5177\u9875\u3002</p></div><div class="vnc-form"><input id="vncUrl" value="http://localhost:6080/vnc.html" aria-label="VNC \u5730\u5740"><button id="openVnc" class="primary">\u8FDE\u63A5\u9884\u89C8</button></div><div class="empty">\u8F93\u5165 noVNC HTTP \u5730\u5740\u540E\uFF0C\u53EF\u5728\u53D7\u7BA1\u7406\u7684\u6D4F\u89C8\u5668\u7F16\u8F91\u5668\u4E2D\u6253\u5F00\u3002VNC \u51ED\u636E\u4E0D\u4F1A\u7531\u6B64\u9875\u9762\u4FDD\u5B58\u3002</div></section>
      <section class="page" data-page="eda"><div class="hero"><div class="eyebrow">Hardware Preview</div><h1>EDA \u4EA7\u7269</h1><p>\u4EFF\u771F\u3001\u6CE2\u5F62\u3001\u8986\u76D6\u7387\u3001Lint\u3001PPA \u4E0E\u89C4\u683C\u5BA1\u67E5\u8F93\u51FA\u5171\u7528\u8FD9\u4E00\u8BE6\u60C5\u5165\u53E3\u3002</p></div><div class="section"><div class="artifact-list" data-artifacts="eda"></div></div></section>
    </main>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const saved = vscode.getState() || {};
    let state = ${initialState};
    let activePage = saved.activePage || 'editor';
    const plus = document.getElementById('plus');
    const plusMenu = document.getElementById('plusMenu');
    const post = (command, extra = {}) => vscode.postMessage({ command, ...extra });

    const setPage = page => {
      activePage = page;
      document.querySelectorAll('[data-page]').forEach(node => node.classList.toggle('active', node.dataset.page === page));
      document.querySelectorAll('.tab[data-tab]').forEach(node => node.classList.toggle('active', node.dataset.tab === page));
      plusMenu.classList.remove('open'); plus.setAttribute('aria-expanded', 'false');
      vscode.setState({ ...saved, activePage: page, browserUrl: document.getElementById('browserUrl').value });
    };

    const renderArtifacts = (host, items) => {
      host.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = 'Agent \u751F\u6210\u7684\u6587\u4EF6\u3001Diff \u548C\u62A5\u544A\u4F1A\u5B9E\u65F6\u663E\u793A\u5728\u8FD9\u91CC\u3002'; host.append(empty); return;
      }
      for (const item of items) {
        const card = document.createElement(item.path ? 'button' : 'div'); card.className = 'artifact';
        const copy = document.createElement('span'); copy.className = 'copy';
        const title = document.createElement('strong'); title.textContent = item.label;
        const detail = document.createElement('small'); detail.textContent = item.detail;
        const kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = item.kind;
        copy.append(title, detail); card.append(copy, kind);
        if (item.path) card.addEventListener('click', () => post('openArtifact', { path: item.path }));
        host.append(card);
      }
    };

    const render = () => {
      document.getElementById('status').textContent = state.status;
      const files = state.artifacts.filter(item => item.path);
      const edaKinds = new Set(['report', 'simulation', 'coverage', 'lint', 'ppa', 'review']);
      document.querySelectorAll('[data-artifacts]').forEach(host => {
        const kind = host.dataset.artifacts;
        const items = kind === 'recent' ? state.artifacts.slice(-5).reverse() : kind === 'files' ? files : kind === 'eda' ? state.artifacts.filter(item => edaKinds.has(item.kind) || item.kind === 'report') : state.artifacts;
        renderArtifacts(host, items);
      });
      const config = state.configuration;
      const cards = [['Backend', config.backendUrl], ['Model', config.model], ['Provider', config.provider], ['Approval', config.approve]];
      const configurationHost = document.getElementById('configuration'); configurationHost.replaceChildren();
      for (const [label, value] of cards) { const card = document.createElement('div'); card.className = 'config-card'; const small = document.createElement('small'); small.textContent = label; const code = document.createElement('code'); code.textContent = value; card.append(small, code); configurationHost.append(card); }
    };

    document.querySelectorAll('[data-tab]').forEach(node => node.addEventListener('click', () => setPage(node.dataset.tab)));
    document.querySelectorAll('[data-command]').forEach(node => node.addEventListener('click', () => { post(node.dataset.command); plusMenu.classList.remove('open'); }));
    plus.addEventListener('click', () => { const open = !plusMenu.classList.contains('open'); plusMenu.classList.toggle('open', open); plus.setAttribute('aria-expanded', String(open)); });
    document.addEventListener('click', event => { if (!event.target.closest('.plus-wrap')) { plusMenu.classList.remove('open'); plus.setAttribute('aria-expanded', 'false'); } });
    document.getElementById('openBrowser').addEventListener('click', () => post('browserNative', { url: document.getElementById('browserUrl').value }));
    document.getElementById('openExternal').addEventListener('click', () => post('browserExternal', { url: document.getElementById('browserUrl').value }));
    document.getElementById('openVnc').addEventListener('click', () => post('browserNative', { url: document.getElementById('vncUrl').value }));
    document.getElementById('browserUrl').value = saved.browserUrl || document.getElementById('browserUrl').value;
    window.addEventListener('message', event => { if (event.data?.type === 'artifactState') { state = { ...state, ...event.data }; render(); } });
    setPage(activePage); render();
  </script>
</body>
</html>`;
  }
};

// backend_logic/command_logic/registerCommands.ts
var path2 = __toESM(require("path"));
var vscode3 = __toESM(require("vscode"));

// backend_logic/configuration_logic/settings.ts
var vscode2 = __toESM(require("vscode"));
var SECTION = "chipos";
function getBackendUrl() {
  return vscode2.workspace.getConfiguration(SECTION).get("backendUrl", "ws://127.0.0.1:8000/ws/agent");
}
function getModel() {
  return vscode2.workspace.getConfiguration(SECTION).get("model", "");
}
function getAutoApproveMode() {
  return vscode2.workspace.getConfiguration(SECTION).get("autoApproveMode", "standard");
}
function getShowThinking() {
  return vscode2.workspace.getConfiguration(SECTION).get("showThinking", false);
}
function getRejectUnauthorized() {
  return vscode2.workspace.getConfiguration(SECTION).get("rejectUnauthorized", true);
}
function getProvider() {
  return vscode2.workspace.getConfiguration(SECTION).get("provider", "auto");
}
function getEnableBuiltinTools() {
  return vscode2.workspace.getConfiguration(SECTION).get("enableBuiltinTools", true);
}
function getLLMConfig() {
  const model = getModel();
  if (!model) {
    return void 0;
  }
  let provider = getProvider();
  if (provider === "auto") {
    provider = model.toLowerCase().startsWith("claude") ? "anthropic" : "openai";
  }
  return {
    api_key: "",
    provider,
    base_url: "",
    model,
    enable_builtin_tools: getEnableBuiltinTools()
  };
}
function getMissingLLMFields() {
  return {
    model: !getModel()
  };
}
function getWorkspacePath() {
  const folders = vscode2.workspace.workspaceFolders;
  if (folders && folders.length > 0) {
    return folders[0].uri.fsPath;
  }
  return ".";
}

// backend_logic/command_logic/registerCommands.ts
function isSoloArtifactToolKind(kind) {
  return kind === "files" || kind === "terminal" || kind === "browser" || kind === "changes";
}
function isSoloArtifactCompanion(companion) {
  return companion === "bottomPanel" || companion === "rightSideBar";
}
function registerCommands(context, chatProvider2, artifactSurfaces2) {
  context.subscriptions.push(
    vscode3.commands.registerCommand("chipos.openChat", () => {
      vscode3.commands.executeCommand("chipos.chatView.focus");
    }),
    vscode3.commands.registerCommand("chipos.disconnect", () => {
      chatProvider2.disconnect();
      vscode3.window.showInformationMessage("ChipOS: All sessions disconnected.");
    }),
    vscode3.commands.registerCommand("chipos.stopTask", () => {
      chatProvider2.stopTask();
      vscode3.window.showInformationMessage("ChipOS: Stop requested for all sessions.");
    }),
    vscode3.commands.registerCommand("chipos.newSession", () => {
      chatProvider2.postCommand("newSessionFromHost");
    }),
    vscode3.commands.registerCommand("chipos.sessionHistory", async () => {
      await vscode3.commands.executeCommand("chipos.chatView.focus");
      chatProvider2.openHistory();
    }),
    vscode3.commands.registerCommand("chipos.openSettings", () => {
      vscode3.commands.executeCommand("workbench.action.openSettings", "chipos");
    }),
    vscode3.commands.registerCommand("chipos.openMcpSettings", () => {
      chatProvider2.postCommand("toggleMcpPanel");
    }),
    vscode3.commands.registerCommand("chipos.setSurfaceMode", (mode) => {
      return chatProvider2.setSurfaceMode(mode);
    }),
    vscode3.commands.registerCommand("chipos.soloArtifactToolMenuSelection", (kind) => {
      if (isSoloArtifactToolKind(kind)) {
        chatProvider2.selectSoloArtifactTool(kind);
      }
    }),
    vscode3.commands.registerCommand("chipos.soloArtifactEditorState", (state) => {
      chatProvider2.setSoloArtifactEditorState(state);
    }),
    vscode3.commands.registerCommand("chipos.toggleSoloArtifactCompanion", (companion) => {
      if (isSoloArtifactCompanion(companion)) {
        chatProvider2.toggleSoloArtifactCompanion(companion);
      }
    }),
    vscode3.commands.registerCommand("chipos.openSoloArtifactTools", () => {
      artifactSurfaces2.showTools();
    }),
    vscode3.commands.registerCommand("chipos.closeSoloArtifactTools", () => {
      artifactSurfaces2.closeTools();
    }),
    vscode3.commands.registerCommand("chipos.clearHistory", () => {
      chatProvider2.postCommand("clearHistoryFromHost");
    }),
    vscode3.commands.registerCommand("chipos.closeAllSessions", () => {
      chatProvider2.postCommand("closeAllFromHost");
    }),
    vscode3.commands.registerCommand("chipos.addToChat", () => {
      const editor = vscode3.window.activeTextEditor;
      if (!editor) {
        return;
      }
      const workspacePath = getWorkspacePath();
      const filePath = editor.document.uri.fsPath;
      const relativePath = path2.relative(workspacePath, filePath);
      const fileName = path2.basename(filePath);
      const selection = editor.selection;
      if (selection.isEmpty) {
        chatProvider2.postAddToChat({ path: relativePath, type: "file", name: fileName });
      } else {
        chatProvider2.postAddToChat({
          content: editor.document.getText(selection),
          endLine: selection.end.line + 1,
          languageId: editor.document.languageId,
          name: fileName,
          path: relativePath,
          startLine: selection.start.line + 1,
          type: "snippet"
        });
      }
      vscode3.commands.executeCommand("chipos.chatView.focus");
    })
  );
}

// backend_logic/editor_logic/fileWatcher.ts
var vscode4 = __toESM(require("vscode"));
var AgentFileWatcher = class {
  constructor() {
    this._enabled = false;
  }
  enable() {
    if (this._enabled) {
      return;
    }
    this._enabled = true;
    this.watcher = vscode4.workspace.createFileSystemWatcher(
      "**/*.{v,sv,svh,vh}"
    );
    this.watcher.onDidCreate((uri) => {
      vscode4.window.showTextDocument(uri, { preview: true, preserveFocus: true });
    });
  }
  disable() {
    this._enabled = false;
    this.watcher?.dispose();
    this.watcher = void 0;
  }
  dispose() {
    this.disable();
  }
};

// backend_logic/main_panel_logic/ChatPanelProvider.ts
var vscode10 = __toESM(require("vscode"));
var path7 = __toESM(require("path"));
var fs5 = __toESM(require("fs"));
var import_child_process2 = require("child_process");

// ../../../vscode/extensions/chipos_extension/node_modules/ws/wrapper.mjs
var import_stream = __toESM(require_stream(), 1);
var import_extension = __toESM(require_extension(), 1);
var import_permessage_deflate = __toESM(require_permessage_deflate(), 1);
var import_receiver = __toESM(require_receiver(), 1);
var import_sender = __toESM(require_sender(), 1);
var import_subprotocol = __toESM(require_subprotocol(), 1);
var import_websocket = __toESM(require_websocket(), 1);
var import_websocket_server = __toESM(require_websocket_server(), 1);
var wrapper_default = import_websocket.default;

// backend_logic/connection_logic/WebSocketClient.ts
var import_events = require("events");
var STATE_LABELS = {
  [0 /* DISCONNECTED */]: "disconnected",
  [1 /* CONNECTING */]: "connecting",
  [2 /* CONNECTED */]: "connected",
  [3 /* RECONNECTING */]: "reconnecting"
};
function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
function asRecord(value) {
  return value && typeof value === "object" ? value : null;
}
function getFieldText(value, key) {
  const record = asRecord(value);
  const field = record?.[key];
  if (typeof field === "string") {
    return field;
  }
  if (typeof field === "number" || typeof field === "boolean") {
    return String(field);
  }
  return void 0;
}
function formatError(err) {
  return err instanceof Error ? err.message : String(err);
}
function formatMessageSummary(type, data) {
  const parts = [type];
  const toolName = getFieldText(data, "tool_name");
  const requestId = getFieldText(data, "request_id");
  const action = getFieldText(data, "action");
  const cardType = getFieldText(data, "card_type");
  const round = getFieldText(data, "round");
  if (toolName) {
    parts.push(`tool=${toolName}`);
  }
  if (requestId) {
    parts.push(`request=${requestId}`);
  }
  if (action) {
    parts.push(`action=${action}`);
  }
  if (cardType) {
    parts.push(`card=${cardType}`);
  }
  if (round) {
    parts.push(`round=${round}`);
  }
  return parts.join(" ");
}
var WebSocketClient = class extends import_events.EventEmitter {
  constructor(options) {
    super();
    this.ws = null;
    this._state = 0 /* DISCONNECTED */;
    this._intentionalClose = false;
    this._reconnectAttempt = 0;
    this._reconnectTimer = null;
    this._keepAliveTimer = null;
    this._awaitingPong = false;
    this._lastPingAt = 0;
    this._lastActivityAt = 0;
    this.url = options.url;
    this.sessionId = options.sessionId ?? makeId("s");
    this.userId = options.userId ?? makeId("u");
    this.autoReconnect = options.autoReconnect !== false;
    this.reconnectBaseMs = options.reconnectBaseMs ?? 1e3;
    this.reconnectMaxMs = options.reconnectMaxMs ?? 3e4;
    this.rejectUnauthorized = options.rejectUnauthorized !== false;
    this.keepAliveIntervalMs = options.keepAliveIntervalMs ?? 15e3;
    this.pongTimeoutMs = options.pongTimeoutMs ?? 1e4;
  }
  get _logPrefix() {
    return `[${this.sessionId}]`;
  }
  get state() {
    return this._state;
  }
  get stateLabel() {
    return STATE_LABELS[this._state] ?? "unknown";
  }
  get isConnected() {
    return this._state === 2 /* CONNECTED */;
  }
  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------
  connect() {
    this._intentionalClose = false;
    if (this.ws && this.ws.readyState === wrapper_default.OPEN) {
      return Promise.resolve();
    }
    this._setState(
      this._reconnectAttempt > 0 ? 3 /* RECONNECTING */ : 1 /* CONNECTING */
    );
    return new Promise((resolve, reject) => {
      let settled = false;
      const finishResolve = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const finishReject = (err) => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };
      const reconnecting = this._reconnectAttempt > 0;
      try {
        this.ws = new wrapper_default(this.url, {
          rejectUnauthorized: this.rejectUnauthorized
        });
      } catch (err) {
        console.error(`${this._logPrefix} WS connect failed: ${formatError(err)}`);
        this._setState(0 /* DISCONNECTED */);
        finishReject(err);
        return;
      }
      const socket = this.ws;
      this.ws.on("open", () => {
        if (this.ws !== socket) {
          return;
        }
        this._reconnectAttempt = 0;
        this._markAlive();
        this._startKeepAlive();
        this._setState(2 /* CONNECTED */);
        console.log(`${this._logPrefix} WS connected to ${this.url}`);
        if (reconnecting) {
          try {
            this.sendResume();
          } catch (err) {
            console.warn(`${this._logPrefix} WS auto-resume failed: ${formatError(err)}`);
          }
        }
        finishResolve();
      });
      this.ws.on("error", (err) => {
        if (this.ws !== socket) {
          return;
        }
        if (this._state !== 2 /* CONNECTED */) {
          console.error(`${this._logPrefix} WS connect failed: ${formatError(err)}`);
        }
        if (this._state === 1 /* CONNECTING */ && this._reconnectAttempt === 0) {
          finishReject(err);
        }
      });
      this.ws.on("ping", () => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
      });
      this.ws.on("pong", () => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
      });
      this.ws.on("close", (code, reason) => {
        if (this.ws === socket) {
          this.ws = null;
        }
        this._stopKeepAlive();
        const reasonText = reason?.toString() || "";
        if (!this._intentionalClose) {
          console.log(`${this._logPrefix} WS disconnected code=${code} reason=${reasonText || "<none>"}`);
        }
        this._setState(0 /* DISCONNECTED */);
        if (!settled) {
          finishReject(
            new Error(
              `WebSocket closed before ready (code=${code}${reasonText ? `, reason=${reasonText}` : ""})`
            )
          );
        }
        if (!this._intentionalClose && this.autoReconnect) {
          this._scheduleReconnect();
        }
      });
      this.ws.on("message", (raw) => {
        if (this.ws !== socket) {
          return;
        }
        this._markAlive();
        try {
          const msg = JSON.parse(raw.toString());
          this._handleMessage(msg);
        } catch {
          this.emit("error", "Invalid JSON from server");
        }
      });
    });
  }
  close() {
    this._intentionalClose = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._stopKeepAlive();
    console.log(`${this._logPrefix} WS disconnected`);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this._setState(0 /* DISCONNECTED */);
  }
  // -------------------------------------------------------------------------
  // Sending messages
  // -------------------------------------------------------------------------
  sendTask(userQuery, workspacePath, contextFiles, llmConfig, autoApproveMode, mode) {
    const payload = {
      type: "task",
      session_id: this.sessionId,
      user_id: this.userId,
      user_query: userQuery,
      workspace_path: workspacePath
    };
    if (contextFiles && contextFiles.length > 0) {
      payload.context_files = contextFiles;
    }
    if (llmConfig) {
      payload.llm_config = llmConfig;
    }
    if (autoApproveMode) {
      payload.auto_approve_mode = autoApproveMode;
    }
    if (mode) {
      payload.mode = mode;
    }
    this._send(payload);
  }
  sendStop() {
    const payload = {
      type: "stop",
      session_id: this.sessionId,
      user_id: this.userId
    };
    this._send(payload);
  }
  sendConfirmResponse(requestId, action, comment) {
    const payload = {
      type: "confirm_response",
      request_id: requestId,
      action,
      comment: comment ?? null,
      session_id: this.sessionId,
      user_id: this.userId
    };
    this._send(payload);
  }
  sendGetSkillTree() {
    this._send({ type: "get_skill_tree" });
  }
  /**
   * Requirement #5: push settings (model / api_key / base_url / provider …)
   * to the backend so they get persisted into <workspace>/config.json. The
   * backend then resolves the model with priority workspace > env > defaults.
   */
  sendSettings(workspacePath, data) {
    this._send({
      type: "settings",
      workspace_path: workspacePath,
      data
    });
  }
  /**
   * Gap fix (req #5 reverse sync): pull the current workspace/config.json
   * back to the extension. Backend replies on `settings_ack` with
   * `{ok: true, config, kind: 'get'}`.
   */
  sendGetSettings(workspacePath) {
    this._send({
      type: "get_settings",
      workspace_path: workspacePath
    });
  }
  /** Send resume message to restore backend session context after reconnect. */
  sendResume() {
    this._send({
      type: "resume",
      session_id: this.sessionId
    });
  }
  /** Resume by trace_id: load historical conversation from .trace/full/<trace_id>/ */
  sendResumeByTrace(workspacePath, traceId) {
    this._send({
      type: "resume_by_trace",
      workspace_path: workspacePath,
      trace_id: traceId
    });
  }
  /** Create a new static skill under backend/skills/<name>/SKILL.md. */
  sendCreateSkill(payload) {
    this._send({ type: "create_skill", ...payload });
  }
  /** Delete a user-created skill under <cwd>/.coderust/skills/<name>/. */
  sendDeleteSkill(name) {
    this._send({ type: "delete_skill", name });
  }
  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------
  _send(payload) {
    if (!this.ws || this.ws.readyState !== wrapper_default.OPEN) {
      throw new Error("WebSocket is not connected");
    }
    const message = payload;
    console.log(`${this._logPrefix} >>> ${formatMessageSummary(message.type ?? "unknown", payload)}`);
    this.ws.send(JSON.stringify(payload));
  }
  _setState(state) {
    this._state = state;
    this.emit("connectionChange", state, STATE_LABELS[state] ?? "unknown");
  }
  _markAlive() {
    this._awaitingPong = false;
    this._lastPingAt = 0;
    this._lastActivityAt = Date.now();
  }
  _startKeepAlive() {
    this._stopKeepAlive();
    this._markAlive();
    this._keepAliveTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== wrapper_default.OPEN) {
        return;
      }
      const now = Date.now();
      if (this._awaitingPong && this._lastPingAt > 0 && now - this._lastPingAt > this.pongTimeoutMs) {
        console.warn(`${this._logPrefix} WS pong timeout after ${now - this._lastPingAt}ms, terminating stale socket`);
        this.ws.terminate();
        return;
      }
      try {
        this._awaitingPong = true;
        this._lastPingAt = now;
        this.ws.ping();
      } catch (err) {
        console.warn(`${this._logPrefix} WS ping failed: ${formatError(err)}`);
        this.ws.terminate();
      }
    }, this.keepAliveIntervalMs);
  }
  _stopKeepAlive() {
    if (this._keepAliveTimer) {
      clearInterval(this._keepAliveTimer);
      this._keepAliveTimer = null;
    }
    this._awaitingPong = false;
    this._lastPingAt = 0;
  }
  _scheduleReconnect() {
    if (this._reconnectTimer) {
      return;
    }
    this._reconnectAttempt++;
    const delay = Math.min(
      this.reconnectBaseMs * Math.pow(2, this._reconnectAttempt - 1),
      this.reconnectMaxMs
    );
    const jitter = Math.random() * delay * 0.3;
    const totalDelay = Math.round(delay + jitter);
    console.log(
      `${this._logPrefix} WS reconnecting in ${totalDelay}ms (attempt ${this._reconnectAttempt})`
    );
    this._setState(3 /* RECONNECTING */);
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.connect().catch(() => {
      });
    }, totalDelay);
  }
  _handleMessage(msg) {
    const type = msg.type;
    console.log(`${this._logPrefix} <<< ${formatMessageSummary(type, msg.data)}`);
    if (type === "heartbeat") {
      try {
        this._send({ type: "heartbeat_ack" });
      } catch {
      }
    }
    this.emit(type, msg.data);
  }
};

// backend_logic/editor_logic/diffProvider.ts
var vscode5 = __toESM(require("vscode"));
var path3 = __toESM(require("path"));
var os = __toESM(require("os"));
var fs = __toESM(require("fs"));
var import_child_process = require("child_process");
async function openDiffEditor(data, workspacePath) {
  if (!data.file_path) {
    return;
  }
  if (data.auto) {
    return;
  }
  const ws = (workspacePath ?? "").replace(/\/+$/, "");
  const filePath = resolveArgPath(data.file_path, ws);
  const tmpDir = path3.join(os.tmpdir(), "chipos-diff");
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }
  if (typeof data.new_content === "string") {
    const baseName = path3.basename(filePath);
    const oldTmp = path3.join(tmpDir, baseName + ".old");
    const newTmp = path3.join(tmpDir, baseName + ".proposed");
    fs.writeFileSync(oldTmp, data.old_content ?? "", "utf8");
    fs.writeFileSync(newTmp, data.new_content, "utf8");
    const leftUri2 = vscode5.Uri.file(oldTmp);
    const rightUri2 = vscode5.Uri.file(newTmp);
    const title2 = `ChipOS Diff: ${baseName} (proposed)`;
    await vscode5.commands.executeCommand("vscode.diff", leftUri2, rightUri2, title2);
    return;
  }
  const rightUri = vscode5.Uri.file(filePath);
  let originalExists = false;
  let originalContent = "";
  try {
    originalContent = fs.readFileSync(filePath, "utf8");
    originalExists = true;
  } catch {
  }
  if (!originalExists || !data.hunks?.length) {
    await vscode5.window.showTextDocument(rightUri, { preview: true });
    return;
  }
  const tmpFile = path3.join(tmpDir, path3.basename(filePath) + ".orig");
  fs.writeFileSync(tmpFile, originalContent, "utf8");
  const leftUri = vscode5.Uri.file(tmpFile);
  const title = `ChipOS Diff: ${path3.basename(filePath)}`;
  await vscode5.commands.executeCommand("vscode.diff", leftUri, rightUri, title);
}
function resolveArgPath(filePath, workspacePath) {
  if (!filePath.startsWith("/")) {
    return path3.join(workspacePath || ".", filePath);
  }
  for (const ws of workspacePrefixes(workspacePath)) {
    if (filePath === ws || filePath.startsWith(ws + "/")) {
      return filePath;
    }
  }
  if (!workspacePath) {
    return filePath;
  }
  return path3.join(workspacePath, filePath);
}
function workspacePrefixes(workspacePath) {
  const ws = workspacePath.replace(/\/+$/, "");
  const out = ws ? [ws] : [];
  try {
    const real = fs.realpathSync(ws).replace(/\/+$/, "");
    if (real && real !== ws) {
      out.push(real);
    }
  } catch {
  }
  return out;
}
async function openGitDiff(relativePath, workspacePath) {
  const fullPath = path3.join(workspacePath, relativePath);
  const rightUri = vscode5.Uri.file(fullPath);
  try {
    const gitExt = vscode5.extensions.getExtension("vscode.git");
    if (gitExt) {
      if (!gitExt.isActive) {
        await gitExt.activate();
      }
      const api = gitExt.exports.getAPI(1);
      const repo = api.repositories.find(
        (r) => fullPath.startsWith(r.rootUri.fsPath)
      );
      if (repo) {
        const headUri = repo.toGitUri(vscode5.Uri.file(fullPath), "HEAD");
        const title = `${path3.basename(relativePath)} (HEAD vs Working)`;
        await vscode5.commands.executeCommand("vscode.diff", headUri, rightUri, title);
        return;
      }
    }
  } catch {
  }
  await vscode5.window.showTextDocument(rightUri, { preview: true });
}
function getGitDiffStats(relativePath, workspacePath) {
  return new Promise((resolve) => {
    (0, import_child_process.execFile)(
      "git",
      ["diff", "--numstat", "HEAD", "--", relativePath],
      { cwd: workspacePath, timeout: 5e3 },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve({ additions: 0, deletions: 0 });
          return;
        }
        const parts = stdout.trim().split("	");
        const additions = parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0;
        const deletions = parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0;
        resolve({ additions, deletions });
      }
    );
  });
}
function isGitTracked(relativePath, workspacePath) {
  return new Promise((resolve) => {
    (0, import_child_process.execFile)(
      "git",
      ["ls-files", "--error-unmatch", relativePath],
      { cwd: workspacePath, timeout: 3e3 },
      (err) => resolve(!err)
    );
  });
}
function getAllGitChangedFiles(workspacePath) {
  return new Promise((resolve) => {
    (0, import_child_process.execFile)(
      "git",
      ["diff", "--numstat", "HEAD"],
      { cwd: workspacePath, timeout: 1e4 },
      (err, stdout) => {
        const results = [];
        if (!err && stdout.trim()) {
          for (const line of stdout.trim().split("\n")) {
            const parts = line.split("	");
            if (parts.length >= 3) {
              const additions = parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0;
              const deletions = parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0;
              results.push({ path: parts[2], additions, deletions, action: "modified" });
            }
          }
        }
        (0, import_child_process.execFile)(
          "git",
          ["ls-files", "--others", "--exclude-standard"],
          { cwd: workspacePath, timeout: 5e3 },
          (err2, stdout2) => {
            if (!err2 && stdout2.trim()) {
              const untracked = stdout2.trim().split("\n").filter(
                (fp) => fp && !results.some((r) => r.path === fp)
              );
              if (untracked.length) {
                Promise.all(
                  untracked.map(
                    (fp) => getFileLineCount(path3.join(workspacePath, fp)).then((lines) => ({
                      path: fp,
                      additions: lines,
                      deletions: 0,
                      action: "created"
                    }))
                  )
                ).then((items) => {
                  results.push(...items);
                  resolve(results);
                });
                return;
              }
            }
            resolve(results);
          }
        );
      }
    );
  });
}
function getFileLineCount(fullPath) {
  return new Promise((resolve) => {
    try {
      const content = fs.readFileSync(fullPath, "utf8");
      resolve(content.split("\n").length);
    } catch {
      resolve(0);
    }
  });
}

// backend_logic/event_logic/EventPipeline.ts
var EVENT_TYPE_MAP = {
  model_output: "modelOutput",
  tool_start: "toolStart",
  tool_result: "toolResult",
  round_start: "roundStart",
  timing_highlight: "timingHighlight",
  confirm_request: "confirmRequest",
  confirm_auto_resolved: "confirmAutoResolved",
  parallel_progress: "parallelProgress",
  sim_report: "simReport",
  negotiation_view: "negotiationView",
  coverage_report: "coverageReport",
  lint_report: "lintReport",
  task_complete: "taskComplete",
  task_summary: "taskSummary",
  loop_progress: "loopProgress",
  verification_progress: "verificationProgress",
  subagent_event: "subagentEvent",
  model_turn_start: "modelTurnStart",
  model_turn_end: "modelTurnEnd",
  spec_review: "specReview",
  worktree_files_applied: "worktreeFilesApplied",
  pre_review_report: "preReviewReport",
  ppa_report: "ppaReport"
};
var EventPipeline = class {
  constructor() {
    this._blockingMiddlewares = [];
    this._backgroundMiddlewares = [];
  }
  use(mw) {
    this._blockingMiddlewares.push(mw);
    return this;
  }
  /** Register middleware that runs AFTER the message is forwarded to the webview. */
  useBackground(mw) {
    this._backgroundMiddlewares.push(mw);
    return this;
  }
  async process(eventType, data, sessionId, forward) {
    const ctx = { eventType, data, sessionId };
    for (const mw of this._blockingMiddlewares) {
      if (mw.matches(eventType, data)) {
        try {
          await mw.handle(ctx);
        } catch (err) {
          console.error(`[${sessionId}][EventPipeline] ${mw.name} error:`, err);
        }
      }
    }
    const webviewType = EVENT_TYPE_MAP[eventType] ?? eventType;
    forward({ type: webviewType, sessionId, data });
    for (const mw of this._backgroundMiddlewares) {
      if (mw.matches(eventType, data)) {
        Promise.resolve(mw.handle(ctx)).catch((err) => {
          console.error(`[${sessionId}][EventPipeline:bg] ${mw.name} error:`, err);
        });
      }
    }
  }
};

// backend_logic/event_logic/middlewares/DiffPreviewMiddleware.ts
var DiffPreviewMiddleware = class {
  constructor() {
    this.name = "DiffPreview";
  }
  matches(eventType) {
    return eventType === "diff_preview";
  }
  async handle(ctx) {
    const workspacePath = getWorkspacePath();
    await openDiffEditor(ctx.data, workspacePath);
  }
};

// backend_logic/event_logic/middlewares/FileSyncMiddleware.ts
var FileSyncMiddleware = class {
  constructor(_getSessions, _postToWebview) {
    this._getSessions = _getSessions;
    this._postToWebview = _postToWebview;
    this.name = "FileSync";
  }
  matches(eventType, data) {
    if (eventType === "task_complete" || eventType === "confirm_request") return true;
    if (eventType === "tool_result") {
      return data.tool_name === "task";
    }
    return false;
  }
  async handle(ctx) {
    const session = this._getSessions().get(ctx.sessionId);
    if (!session || !session.fileChanges.size) return;
    const workspacePath = getWorkspacePath();
    const gitFiles = await getAllGitChangedFiles(workspacePath);
    if (!gitFiles.length) return;
    let updated = false;
    for (const f of gitFiles) {
      const existing = session.fileChanges.get(f.path);
      if (!existing) continue;
      const newEntry = {
        path: f.path,
        action: existing.action === "created" ? "created" : f.action,
        additions: f.additions,
        deletions: f.deletions
      };
      if (existing.additions !== newEntry.additions || existing.deletions !== newEntry.deletions) {
        session.fileChanges.set(f.path, newEntry);
        updated = true;
      }
    }
    if (updated) {
      this._postToWebview({
        type: "fileChanges",
        sessionId: ctx.sessionId,
        data: { files: Array.from(session.fileChanges.values()) }
      });
    }
  }
};

// backend_logic/event_logic/middlewares/FileTrackerMiddleware.ts
var path4 = __toESM(require("path"));
var fs2 = __toESM(require("fs"));
var vscode6 = __toESM(require("vscode"));
var FileTrackerMiddleware = class {
  constructor(_getSessions, _postToWebview) {
    this._getSessions = _getSessions;
    this._postToWebview = _postToWebview;
    this.name = "FileTracker";
  }
  matches(eventType, data) {
    if (eventType === "worktree_files_applied") return true;
    if (eventType === "tool_result") {
      const d = data;
      if (d.is_error) return false;
      return _isFileWriteTool(d.tool_name);
    }
    if (eventType === "subagent_event") {
      const d = data;
      return d.kind === "tool_end" && _isFileWriteTool(d.tool_name);
    }
    return false;
  }
  async handle(ctx) {
    const session = this._getSessions().get(ctx.sessionId);
    if (!session) return;
    if (ctx.eventType === "worktree_files_applied") {
      await this._handleWorktreeFiles(ctx, session);
      return;
    }
    const d = ctx.data;
    if (!_hasMaterialFileChange(d)) return;
    let rawPath = d.file_path;
    if (!rawPath) {
      const content = d.content ?? d.summary ?? "";
      rawPath = extractFilePath(content);
    }
    if (!rawPath) return;
    const workspacePath = getWorkspacePath();
    const relativePath = normalizePath(rawPath, workspacePath);
    const isNew = !session.fileChanges.has(relativePath) && !await isGitTracked(relativePath, workspacePath);
    const stats = isNew ? { additions: await getFileLineCount(path4.join(workspacePath, relativePath)), deletions: 0 } : await getGitDiffStats(relativePath, workspacePath);
    session.fileChanges.set(relativePath, {
      path: relativePath,
      action: isNew ? "created" : "modified",
      additions: stats.additions,
      deletions: stats.deletions
    });
    this._postToWebview({
      type: "fileChanges",
      sessionId: ctx.sessionId,
      data: { files: Array.from(session.fileChanges.values()) }
    });
  }
  async _handleWorktreeFiles(ctx, session) {
    const d = ctx.data;
    const files = d.files;
    if (!files?.length) return;
    const workspacePath = getWorkspacePath();
    for (const f of files) {
      const relativePath = normalizePath(f.path, workspacePath);
      const stats = await getGitDiffStats(relativePath, workspacePath);
      session.fileChanges.set(relativePath, {
        path: relativePath,
        action: f.action === "A" ? "created" : "modified",
        additions: stats.additions || f.additions || 0,
        deletions: stats.deletions || f.deletions || 0
      });
    }
    this._postToWebview({
      type: "fileChanges",
      sessionId: ctx.sessionId,
      data: { files: Array.from(session.fileChanges.values()) }
    });
  }
};
var _FILE_WRITE_TOOLS = /* @__PURE__ */ new Set([
  "write_file",
  "edit_file",
  "file_edit",
  "str_replace"
]);
function _isFileWriteTool(name) {
  return !!name && _FILE_WRITE_TOOLS.has(name);
}
var AutoOpenFileMiddleware = class {
  constructor() {
    this.name = "AutoOpenFile";
  }
  matches(eventType, data) {
    if (eventType !== "tool_result") return false;
    const d = data;
    return !d.is_error && _isFileWriteTool(d.tool_name);
  }
  handle(ctx) {
    const d = ctx.data;
    if (!_hasMaterialFileChange(d)) return;
    let rawPath = d.file_path;
    if (!rawPath) {
      rawPath = extractFilePath(d.content ?? "");
    }
    if (!rawPath) return;
    const workspacePath = getWorkspacePath();
    const relativePath = normalizePath(rawPath, workspacePath);
    const fullPath = path4.join(workspacePath, relativePath);
    if (fs2.existsSync(fullPath)) {
      vscode6.window.showTextDocument(vscode6.Uri.file(fullPath), {
        preview: true,
        preserveFocus: true
      });
    }
  }
};
function extractFilePath(content) {
  try {
    const parsed = JSON.parse(content);
    if (parsed.path) return parsed.path;
    if (parsed.file_path) return parsed.file_path;
    if (parsed.file_name) return parsed.file_name;
  } catch {
  }
  const jsonPathMatch = content.match(/"path"\s*:\s*"([^"]+)"/);
  if (jsonPathMatch) return jsonPathMatch[1];
  const pyPathMatch = content.match(/'path'\s*:\s*'([^']+)'/);
  if (pyPathMatch) return pyPathMatch[1];
  const updatedMatch = content.match(/Updated file\s+(\/[^\s'"]+)/);
  if (updatedMatch) return updatedMatch[1];
  const editMatch = content.match(/in '([^']+)'/);
  if (editMatch) return editMatch[1];
  return void 0;
}
function normalizePath(filePath, workspacePath) {
  if (!filePath.startsWith("/")) {
    return filePath;
  }
  for (const ws of workspacePrefixes2(workspacePath)) {
    if (filePath === ws) {
      return ".";
    }
    if (filePath.startsWith(ws + "/")) {
      return filePath.slice(ws.length + 1);
    }
  }
  return filePath.slice(1);
}
function workspacePrefixes2(workspacePath) {
  const ws = workspacePath.replace(/\/+$/, "");
  const out = ws ? [ws] : [];
  try {
    const real = fs2.realpathSync(ws).replace(/\/+$/, "");
    if (real && real !== ws) {
      out.push(real);
    }
  } catch {
  }
  return out;
}
function _hasMaterialFileChange(data) {
  const toolName = String(data.tool_name || "");
  const directApplied = data.change_applied;
  if (typeof directApplied === "boolean") return directApplied;
  const parsed = _parseStructuredContent(data.content);
  if (typeof parsed.change_applied === "boolean") return parsed.change_applied;
  if (toolName === "write_file") {
    return !parsed.error;
  }
  const replaced = typeof data.replaced === "number" ? data.replaced : typeof parsed.replaced === "number" ? parsed.replaced : null;
  if (toolName === "edit_file" || toolName === "file_edit" || toolName === "str_replace") {
    if (typeof replaced === "number") return replaced > 0;
  }
  return true;
}
function _parseStructuredContent(content) {
  if (typeof content !== "string") return {};
  try {
    const parsed = JSON.parse(content);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

// backend_logic/event_logic/middlewares/LintDiagnosticsMiddleware.ts
var vscode8 = __toESM(require("vscode"));

// backend_logic/editor_logic/lintDiagnostics.ts
var vscode7 = __toESM(require("vscode"));
function applyLintDiagnostics(diagnostics, report, workspacePath) {
  diagnostics.clear();
  if (!report?.errors?.length) {
    return;
  }
  const byFile = /* @__PURE__ */ new Map();
  for (const err of report.errors) {
    const file = resolveFilePath(err, workspacePath);
    const line = Math.max((err.line ?? 1) - 1, 0);
    const col = Math.max((err.column ?? 1) - 1, 0);
    const severity = mapSeverity(err.severity);
    const diag = new vscode7.Diagnostic(
      new vscode7.Range(line, col, line, Number.MAX_SAFE_INTEGER),
      err.message,
      severity
    );
    diag.source = "ChipOS Lint";
    if (err.rule) {
      diag.code = err.rule;
    }
    const list = byFile.get(file) ?? [];
    list.push(diag);
    byFile.set(file, list);
  }
  for (const [file, diags] of byFile) {
    diagnostics.set(vscode7.Uri.file(file), diags);
  }
}
function resolveFilePath(err, workspacePath) {
  const raw = err.file ?? "unknown";
  if (raw.startsWith("/")) {
    return raw;
  }
  if (workspacePath) {
    return `${workspacePath}/${raw}`;
  }
  return raw;
}
function mapSeverity(sev) {
  switch (sev) {
    case "error":
      return vscode7.DiagnosticSeverity.Error;
    case "warning":
      return vscode7.DiagnosticSeverity.Warning;
    case "info":
    case "note":
      return vscode7.DiagnosticSeverity.Information;
    default:
      return vscode7.DiagnosticSeverity.Error;
  }
}

// backend_logic/event_logic/middlewares/LintDiagnosticsMiddleware.ts
var LintDiagnosticsMiddleware = class {
  constructor() {
    this.name = "LintDiagnostics";
    this._collections = /* @__PURE__ */ new Map();
  }
  matches(eventType) {
    return eventType === "lint_report";
  }
  handle(ctx) {
    const workspacePath = getWorkspacePath();
    const coll = this._getCollection(ctx.sessionId);
    applyLintDiagnostics(coll, ctx.data, workspacePath);
  }
  clearSession(sessionId) {
    const coll = this._collections.get(sessionId);
    if (coll) {
      coll.clear();
    }
  }
  clearAll() {
    for (const coll of this._collections.values()) {
      coll.clear();
    }
  }
  disposeSession(sessionId) {
    const coll = this._collections.get(sessionId);
    if (coll) {
      coll.dispose();
      this._collections.delete(sessionId);
    }
  }
  disposeAll() {
    for (const coll of this._collections.values()) {
      coll.dispose();
    }
    this._collections.clear();
  }
  _getCollection(sessionId) {
    let coll = this._collections.get(sessionId);
    if (!coll) {
      coll = vscode8.languages.createDiagnosticCollection(`chipos-lint-${sessionId}`);
      this._collections.set(sessionId, coll);
    }
    return coll;
  }
};

// backend_logic/history_logic/HistoryRepository.ts
var fs3 = __toESM(require("fs"));
var path5 = __toESM(require("path"));
function readHistoryEntries(workspacePath) {
  const historyPath = path5.join(workspacePath, ".coderust", "history.jsonl");
  const entries = /* @__PURE__ */ new Map();
  if (!fs3.existsSync(historyPath)) {
    return [];
  }
  let raw = "";
  try {
    raw = fs3.readFileSync(historyPath, "utf8");
  } catch (error) {
    console.warn(`[ChipOS] Unable to read session history: ${String(error)}`);
    return [];
  }
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    try {
      const stored = JSON.parse(trimmed);
      const traceId = typeof stored.trace_id === "string" ? stored.trace_id.trim() : "";
      const sessionId = typeof stored.session_id === "string" ? stored.session_id.trim() : "";
      if (!traceId) {
        continue;
      }
      const rawTimestamp = Number(stored.archived_at ?? stored.updated_at ?? stored.created_at ?? stored.timestamp ?? 0);
      const timestamp = Number.isFinite(rawTimestamp) && rawTimestamp > 0 ? rawTimestamp < 1e12 ? rawTimestamp * 1e3 : rawTimestamp : 0;
      const label = String(stored.initial_query || stored.title || sessionId || traceId || "\u672A\u547D\u540D\u4F1A\u8BDD").replace(/\s+/g, " ").trim().slice(0, 80) || "\u672A\u547D\u540D\u4F1A\u8BDD";
      entries.set(sessionId ? `session:${sessionId}` : `trace:${traceId}`, { label, sessionId: sessionId || void 0, timestamp, traceId });
    } catch {
    }
  }
  return Array.from(entries.values()).sort((left, right) => right.timestamp - left.timestamp).slice(0, 100);
}

// backend_logic/mcp_logic/MCPRegistryService.ts
var vscode9 = __toESM(require("vscode"));
var fs4 = __toESM(require("fs"));
var path6 = __toESM(require("path"));
var crypto = __toESM(require("crypto"));
var EMPTY_DOC = { version: 1, mcpServers: {} };
var VALID_TRANSPORTS = /* @__PURE__ */ new Set(["sse", "streamable_http", "http"]);
var MCPRegistryService = class {
  constructor(_context) {
    this._context = _context;
    this._currentResolvedPath = null;
    this._lastContentHash = null;
    const globalUri = _context.globalStorageUri.fsPath;
    this._globalConfigDir = path6.join(globalUri, "mcp");
    this._resolvedDir = path6.join(globalUri, "mcp", "resolved");
    this._ensureDirs();
  }
  _ensureDirs() {
    for (const dir of [this._globalConfigDir, this._resolvedDir]) {
      if (!fs4.existsSync(dir)) {
        fs4.mkdirSync(dir, { recursive: true });
      }
    }
  }
  get _globalConfigPath() {
    return path6.join(this._globalConfigDir, "global_mcp.json");
  }
  get _workspaceConfigPath() {
    const ws = this._getWorkspacePath();
    if (!ws) return null;
    return path6.join(ws, ".chipos", "mcp.json");
  }
  _getWorkspacePath() {
    const folders = vscode9.workspace.workspaceFolders;
    return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
  }
  // ── Read / Write source configs ──────────────────────────────────────
  readSourceConfig(scope) {
    const filePath = scope === "global" ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath || !fs4.existsSync(filePath)) return { ...EMPTY_DOC, mcpServers: {} };
    try {
      const raw = fs4.readFileSync(filePath, "utf-8");
      const data = JSON.parse(raw);
      if (data && typeof data.mcpServers === "object") {
        return { version: data.version ?? 1, mcpServers: data.mcpServers };
      }
    } catch {
    }
    return { ...EMPTY_DOC, mcpServers: {} };
  }
  saveSourceConfig(scope, servers) {
    const validation = this._validateServers(servers);
    if (!validation.ok) return validation;
    const filePath = scope === "global" ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath) return { ok: false, error: "No workspace open" };
    const dir = path6.dirname(filePath);
    if (!fs4.existsSync(dir)) fs4.mkdirSync(dir, { recursive: true });
    const doc = { version: 1, mcpServers: servers };
    fs4.writeFileSync(filePath, JSON.stringify(doc, null, 2) + "\n", "utf-8");
    this.rebuildResolved();
    return { ok: true };
  }
  deleteServer(scope, serverName) {
    const doc = this.readSourceConfig(scope);
    if (!(serverName in doc.mcpServers)) return { ok: false };
    delete doc.mcpServers[serverName];
    const filePath = scope === "global" ? this._globalConfigPath : this._workspaceConfigPath;
    if (!filePath) return { ok: false };
    const dir = path6.dirname(filePath);
    if (!fs4.existsSync(dir)) fs4.mkdirSync(dir, { recursive: true });
    fs4.writeFileSync(filePath, JSON.stringify(doc, null, 2) + "\n", "utf-8");
    this.rebuildResolved();
    return { ok: true };
  }
  // ── Merge & Resolve ──────────────────────────────────────────────────
  rebuildResolved() {
    const globalDoc = this.readSourceConfig("global");
    const workspaceDoc = this.readSourceConfig("workspace");
    const merged = {
      ...globalDoc.mcpServers,
      ...workspaceDoc.mcpServers
    };
    const filtered = {};
    for (const [name, cfg] of Object.entries(merged)) {
      if (cfg.enabled !== false) {
        filtered[name] = cfg;
      }
    }
    const contentHash = crypto.createHash("sha256").update(JSON.stringify(filtered, Object.keys(filtered).sort())).digest("hex").slice(0, 16);
    if (contentHash === this._lastContentHash && this._currentResolvedPath) {
      return;
    }
    if (Object.keys(filtered).length === 0) {
      this._currentResolvedPath = null;
      this._lastContentHash = contentHash;
      return;
    }
    const revision = Date.now();
    const resolvedPath = path6.join(this._resolvedDir, `rev-${revision}.json`);
    const resolvedDoc = { version: 1, mcpServers: filtered };
    fs4.writeFileSync(resolvedPath, JSON.stringify(resolvedDoc, null, 2) + "\n", "utf-8");
    this._cleanOldRevisions(resolvedPath);
    this._currentResolvedPath = resolvedPath;
    this._lastContentHash = contentHash;
  }
  getCurrentResolvedPath() {
    return this._currentResolvedPath;
  }
  getLoadState() {
    return {
      global: this.readSourceConfig("global"),
      workspace: this.readSourceConfig("workspace"),
      resolvedPath: this._currentResolvedPath
    };
  }
  // ── Test Connection ──────────────────────────────────────────────────
  async testConnection(url, headers) {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1e4);
      const resp = await fetch(url, {
        method: "GET",
        headers: headers ?? {},
        signal: controller.signal
      });
      clearTimeout(timeout);
      const latencyMs = Date.now() - start;
      if (resp.ok || resp.status === 405) {
        return { success: true, latencyMs };
      }
      return { success: false, error: `HTTP ${resp.status}`, latencyMs };
    } catch (e) {
      return { success: false, error: e.message ?? String(e), latencyMs: Date.now() - start };
    }
  }
  // ── Private helpers ──────────────────────────────────────────────────
  _validateServers(servers) {
    for (const [name, cfg] of Object.entries(servers)) {
      if (!cfg.transport || !VALID_TRANSPORTS.has(cfg.transport)) {
        return { ok: false, error: `Server "${name}": invalid transport "${cfg.transport}"` };
      }
      if (!cfg.url) {
        return { ok: false, error: `Server "${name}": url is required` };
      }
    }
    return { ok: true };
  }
  _cleanOldRevisions(keepPath) {
    try {
      const files = fs4.readdirSync(this._resolvedDir).filter((f) => f.startsWith("rev-") && f.endsWith(".json")).map((f) => path6.join(this._resolvedDir, f)).filter((f) => f !== keepPath);
      for (const f of files.slice(0, -2)) {
        try {
          fs4.unlinkSync(f);
        } catch {
        }
      }
    } catch {
    }
  }
};

// backend_logic/main_panel_logic/ChatPanelProvider.ts
var SOLO_ARTIFACT_TOOL_KINDS = /* @__PURE__ */ new Set(["files", "terminal", "browser", "changes"]);
function isSoloArtifactToolKind2(value) {
  return typeof value === "string" && SOLO_ARTIFACT_TOOL_KINDS.has(value);
}
var TITLE_BAR_COMMANDS = /* @__PURE__ */ new Set([
  "chipos.newSession",
  "chipos.sessionHistory",
  "chipos.openSettings",
  "chipos.openMcpSettings",
  "chipos.clearHistory",
  "chipos.closeAllSessions",
  "chipos.disconnect"
]);
var ChatPanelProvider = class _ChatPanelProvider {
  constructor(extensionUri, context) {
    this._sessions = /* @__PURE__ */ new Map();
    this._surfaceMode = "ide";
    this._surfaceTransitionResolvers = /* @__PURE__ */ new Map();
    /** Fires whenever any session's connection state changes (for StatusBar). */
    this._onConnectionChange = new vscode10.EventEmitter();
    this.onConnectionChange = this._onConnectionChange.event;
    this._onSkillTreeData = new vscode10.EventEmitter();
    this.onSkillTreeData = this._onSkillTreeData.event;
    /** Mirrors backend/UI events to the dedicated SOLO artifact surfaces. */
    this._onDidPostMessage = new vscode10.EventEmitter();
    this.onDidPostMessage = this._onDidPostMessage.event;
    this._extensionUri = extensionUri;
    this._context = context;
    this._lintMiddleware = new LintDiagnosticsMiddleware();
    this._mcpRegistry = new MCPRegistryService(context);
    this._mcpRegistry.rebuildResolved();
    this._pipeline = this._buildPipeline();
    context.subscriptions.push(this._onDidPostMessage);
  }
  static {
    this.viewType = "chipos.chatView";
  }
  static {
    this._STATE_KEY = "chipos.sessionState";
  }
  _buildPipeline() {
    const getSessions = () => this._sessions;
    const postToWebview = (msg) => this._postToWebview(msg);
    return new EventPipeline().use(this._lintMiddleware).use(new DiffPreviewMiddleware()).use(new AutoOpenFileMiddleware()).useBackground(new FileTrackerMiddleware(getSessions, postToWebview)).useBackground(new FileSyncMiddleware(getSessions, postToWebview));
  }
  // -----------------------------------------------------------------------
  // WebviewViewProvider
  // -----------------------------------------------------------------------
  resolveWebviewView(webviewView, _context, _token) {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode10.Uri.joinPath(this._extensionUri, "dist", "webview", "media")
      ]
    };
    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
    webviewView.webview.onDidReceiveMessage(
      (msg) => this._onWebviewMessage(msg)
    );
    const cfgSub = vscode10.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration("chipos")) return;
      this._postToWebview({
        type: "initSettings",
        data: {
          showThinking: getShowThinking(),
          autoApproveMode: getAutoApproveMode(),
          dynamicSkillEnabled: vscode10.workspace.getConfiguration("chipos").get("dynamicSkill.enabled", true),
          model: getModel()
        }
      });
      const workspacePath = getWorkspacePath();
      const settingsPayload = {
        model: getModel(),
        provider: getProvider(),
        auto_approve_mode: getAutoApproveMode()
      };
      for (const [, entry] of this._sessions) {
        try {
          entry.ws.sendSettings(workspacePath, settingsPayload);
        } catch {
        }
      }
    });
    webviewView.onDidDispose(() => cfgSub.dispose());
  }
  // -----------------------------------------------------------------------
  // Public API (called from commands)
  // -----------------------------------------------------------------------
  async connect() {
  }
  disconnect() {
    for (const [sid, entry] of this._sessions) {
      entry.ws.close();
      entry.ws.removeAllListeners();
    }
    this._sessions.clear();
    this._lintMiddleware.disposeAll();
  }
  stopTask(sessionId) {
    if (sessionId) {
      const entry = this._sessions.get(sessionId);
      if (entry) {
        entry.ws.sendStop();
        this._postToWebview({ type: "taskStopped", sessionId });
      }
    } else {
      for (const [sid, entry] of this._sessions) {
        entry.ws.sendStop();
        this._postToWebview({ type: "taskStopped", sessionId: sid });
      }
    }
  }
  postCommand(cmd) {
    this._postToWebview({ type: cmd });
  }
  postAddToChat(data) {
    this._postToWebview({ type: "addCodeSelection", data });
  }
  selectSoloArtifactTool(kind) {
    this._postToWebview({ type: "soloArtifactToolMenuSelection", data: { kind } });
  }
  setSoloArtifactEditorState(state) {
    if (typeof state === "object" && state !== null) {
      this._postToWebview({ type: "soloArtifactEditorState", data: state });
    }
  }
  toggleSoloArtifactCompanion(companion) {
    this._postToWebview({ type: "toggleSoloArtifactCompanion", data: { companion } });
  }
  openHistory() {
    this._postToWebview({ type: "openHistory" });
    this._postHistory();
  }
  async setSurfaceMode(command) {
    const mode = typeof command === "object" ? command.mode : command;
    const conversationWidth = typeof command === "object" ? Number(command.conversationWidth || 0) : 0;
    const viewportHeight = typeof command === "object" ? Number(command.viewportHeight || 0) : 0;
    const viewportWidth = typeof command === "object" ? Number(command.viewportWidth || 0) : 0;
    if (mode === "toggleHistory" || mode === "toggleArtifact") {
      this._postToWebview({ type: mode });
      return;
    }
    const targetMode = mode === "solo" ? "solo" : "ide";
    const phase = typeof command === "object" ? command.phase : void 0;
    const transitionId = typeof command === "object" ? String(command.transitionId || "") : "";
    const data = {
      conversationBounds: typeof command === "object" ? command.conversationBounds : void 0,
      conversationWidth,
      duration: typeof command === "object" ? Math.max(0, Number(command.duration || 0)) : 0,
      mode: targetMode,
      reduceMotion: typeof command === "object" && !!command.reduceMotion,
      startTime: typeof command === "object" && Number.isFinite(command.startTime) ? Math.max(0, Number(command.startTime)) : 0,
      transitionId,
      viewportHeight,
      viewportWidth
    };
    if (phase && transitionId) {
      if (phase === "prepare") {
        for (const [id, pending] of this._surfaceTransitionResolvers) {
          clearTimeout(pending.timer);
          pending.resolve();
          this._surfaceTransitionResolvers.delete(id);
        }
      }
      if (phase === "commit") {
        this._surfaceMode = targetMode;
      }
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          this._surfaceTransitionResolvers.delete(`${transitionId}:${phase}`);
          resolve();
        }, phase === "animate" ? data.duration + 500 : 500);
        this._surfaceTransitionResolvers.set(`${transitionId}:${phase}`, { resolve, timer });
        const messageType = phase === "prepare" ? "surfaceModePrepare" : phase === "animate" ? "surfaceModeAnimate" : "surfaceModeCommit";
        this._postToWebview({ type: messageType, data });
      });
      if (phase === "commit" && targetMode === "solo") {
        this._postHistory();
      }
      return;
    }
    this._surfaceMode = targetMode;
    this._postToWebview({ type: "surfaceModeCommit", data });
    if (targetMode === "solo") {
      this._postHistory();
    }
  }
  _postHistory() {
    this._postToWebview({
      type: "soloHistory",
      data: { entries: readHistoryEntries(getWorkspacePath()) }
    });
  }
  updateViewTitle(title) {
    if (this._view) {
      this._view.title = title;
    }
  }
  /**
   * Resume a historical conversation by trace_id: ask the backend to load
   * `.trace/full/<trace_id>/` and replay it. Reused by both the webview
   * `resumeByTrace` message and the `chipos.sessionHistory` command so the
   * `/resume` flow stays identical. Relays through any connected session,
   * connecting a temporary one if none exists.
   */
  async resumeByTrace(traceId, sessionId) {
    const workspacePath = getWorkspacePath();
    if (!traceId) {
      return;
    }
    let relayEntry;
    for (const e of this._sessions.values()) {
      if (e.ws.isConnected) {
        relayEntry = e;
        break;
      }
    }
    if (!relayEntry) {
      const tempSid = sessionId || `resume_${Date.now()}`;
      try {
        await this._connectSession(tempSid);
        relayEntry = this._sessions.get(tempSid);
      } catch (err) {
        console.error("[resumeByTrace] failed to connect relay session:", err);
      }
    }
    try {
      relayEntry?.ws.sendResumeByTrace(workspacePath, traceId);
    } catch (err) {
      console.error("[resumeByTrace] send failed:", err);
      this._postToWebview({
        type: "trace_restored",
        trace_id: traceId,
        data: { error: String(err), messages: [] }
      });
    }
  }
  // -----------------------------------------------------------------------
  // Session management
  // -----------------------------------------------------------------------
  async _connectSession(sessionId) {
    if (this._sessions.has(sessionId)) {
      return;
    }
    const url = getBackendUrl();
    const rejectUnauthorized = getRejectUnauthorized();
    console.log(`[${sessionId}] session created, connecting to ${url}`);
    const ws = new WebSocketClient({
      url,
      rejectUnauthorized,
      sessionId
    });
    this._sessions.set(sessionId, { ws, fileChanges: /* @__PURE__ */ new Map() });
    this._wireWsEvents(ws, sessionId);
    try {
      await ws.connect();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      vscode10.window.showErrorMessage(`ChipOS: Connection failed \u2013 ${msg}`);
    }
  }
  _disconnectSession(sessionId) {
    const entry = this._sessions.get(sessionId);
    if (entry) {
      console.log(`[${sessionId}] session disconnected`);
      entry.ws.close();
      entry.ws.removeAllListeners();
      this._sessions.delete(sessionId);
    }
    this._lintMiddleware.disposeSession(sessionId);
  }
  // -----------------------------------------------------------------------
  // Webview -> Extension Host messages
  // -----------------------------------------------------------------------
  async _onWebviewMessage(msg) {
    const sessionId = msg.sessionId;
    switch (msg.type) {
      case "surfaceModePrepared":
      case "surfaceModeAnimationComplete":
      case "surfaceModeCommitComplete": {
        const transitionId = String(msg.transitionId || "");
        const phase = msg.type === "surfaceModePrepared" ? "prepare" : msg.type === "surfaceModeAnimationComplete" ? "animate" : "commit";
        const resolverKey = `${transitionId}:${phase}`;
        const pending = this._surfaceTransitionResolvers.get(resolverKey);
        if (pending) {
          clearTimeout(pending.timer);
          this._surfaceTransitionResolvers.delete(resolverKey);
          pending.resolve();
        }
        break;
      }
      case "ready": {
        const isRestore = !!msg.restore;
        const savedState = this._context.globalState.get(_ChatPanelProvider._STATE_KEY);
        const hasGlobalState = savedState && Array.isArray(savedState.sessions) && savedState.sessions.length > 0;
        if (sessionId && !isRestore && !hasGlobalState) {
          this._connectSession(sessionId);
        }
        if (isRestore) {
          console.log(`[${sessionId}] session restored from vscode.getState() (no WS connection)`);
        }
        this._postToWebview({
          type: "initSettings",
          data: {
            showThinking: getShowThinking(),
            autoApproveMode: getAutoApproveMode(),
            dynamicSkillEnabled: vscode10.workspace.getConfiguration("chipos").get("dynamicSkill.enabled", true),
            model: getModel()
          }
        });
        if (savedState) {
          this._postToWebview({ type: "restoreState", data: savedState });
        }
        this._postToWebview({ type: "mcpLoadState", data: this._mcpRegistry.getLoadState() });
        break;
      }
      case "newSession": {
        if (sessionId) {
          this._connectSession(sessionId);
        }
        break;
      }
      case "closeSession": {
        if (sessionId) {
          this._disconnectSession(sessionId);
        }
        break;
      }
      case "showSessionHistory": {
        vscode10.commands.executeCommand("chipos.sessionHistory");
        break;
      }
      case "requestSoloHistory": {
        this._postHistory();
        break;
      }
      case "executeTitleBarCommand": {
        const command = String(msg.command || "");
        if (!TITLE_BAR_COMMANDS.has(command)) {
          console.warn(`[ChipOS] Ignoring unknown title bar command '${command}'`);
          break;
        }
        await vscode10.commands.executeCommand(command);
        break;
      }
      case "requestTitleBarLayout": {
        const data = await vscode10.commands.executeCommand("workbench.action.chipos.getTitleBarLayout");
        this._postToWebview({
          type: "titleBarLayout",
          data: data ?? { modeSwitcherLeft: 12, modeSwitcherWidth: 104, titleBarHeight: 35 }
        });
        break;
      }
      case "resumeByTrace": {
        const traceId = msg.traceId || "";
        if (traceId) {
          await this.resumeByTrace(traceId, msg.sessionId);
        }
        break;
      }
      case "createSkill": {
        const payload = {
          mode: msg.mode || "manual",
          name: msg.name,
          description: msg.description,
          path: msg.path,
          url: msg.url,
          proxy: msg.proxy
        };
        let sent = false;
        for (const [, entry] of this._sessions) {
          if (entry.ws.isConnected) {
            try {
              entry.ws.sendCreateSkill(payload);
              sent = true;
            } catch {
            }
            break;
          }
        }
        if (!sent) {
          this._postToWebview({
            type: "skill_created",
            data: { ok: false, error: "\u672A\u8FDE\u63A5\u5230\u540E\u7AEF\uFF0C\u8BF7\u5148\u5728\u804A\u5929\u6846\u53D1\u9001\u4E00\u6761\u6D88\u606F\u5EFA\u7ACB\u8FDE\u63A5" }
          });
        }
        break;
      }
      case "deleteSkill": {
        const name = msg.name || "";
        let sent = false;
        for (const [, entry] of this._sessions) {
          if (entry.ws.isConnected) {
            try {
              entry.ws.sendDeleteSkill(name);
              sent = true;
            } catch {
            }
            break;
          }
        }
        if (!sent) {
          this._postToWebview({
            type: "skill_deleted",
            data: { ok: false, error: "\u672A\u8FDE\u63A5\u5230\u540E\u7AEF\uFF0C\u8BF7\u5148\u5728\u804A\u5929\u6846\u53D1\u9001\u4E00\u6761\u6D88\u606F\u5EFA\u7ACB\u8FDE\u63A5" }
          });
        }
        break;
      }
      case "searchFiles": {
        const query = msg.query || "";
        this._handleSearchFiles(query);
        break;
      }
      case "sendTask": {
        const query = msg.query;
        if (!query?.trim() || !sessionId) {
          return;
        }
        let entry = this._sessions.get(sessionId);
        if (!entry) {
          console.log(`[${sessionId}] lazy connect: session not yet connected, connecting now`);
          await this._connectSession(sessionId);
          entry = this._sessions.get(sessionId);
          if (entry?.ws.isConnected) {
            entry.ws.sendResume();
          }
        }
        if (!entry?.ws.isConnected) {
          vscode10.window.showWarningMessage(
            "ChipOS: Not connected. Session may still be connecting."
          );
          return;
        }
        const workspacePath = getWorkspacePath();
        const llmConfig = getLLMConfig();
        const autoApprove = getAutoApproveMode();
        const mode = msg.mode || "agent";
        if (!llmConfig) {
          const missing = getMissingLLMFields();
          const missingList = [
            missing.model ? "chipos.model" : null
          ].filter(Boolean).join(", ");
          const pick = await vscode10.window.showWarningMessage(
            `ChipOS: LLM not configured. Missing: ${missingList}`,
            "Open Settings"
          );
          if (pick === "Open Settings") {
            vscode10.commands.executeCommand("workbench.action.openSettings", "chipos");
          }
          return;
        }
        const mcpPath = this._mcpRegistry.getCurrentResolvedPath();
        if (mcpPath) {
          llmConfig.mcp_config_path = mcpPath;
        }
        const rawContextFiles = msg.contextFiles || [];
        this._resolveContextFiles(rawContextFiles, workspacePath).then((resolved) => {
          entry.ws.sendTask(query, workspacePath, resolved, llmConfig, autoApprove, mode);
        });
        this._postToWebview({ type: "taskStarted", sessionId, query });
        break;
      }
      case "confirmResponse": {
        const { requestId, action, comment } = msg;
        if (sessionId) {
          const entry = this._sessions.get(sessionId);
          entry?.ws.sendConfirmResponse(requestId, action, comment);
        }
        break;
      }
      case "stop":
        if (sessionId) {
          this.stopTask(sessionId);
        }
        break;
      case "openSettings":
        vscode10.commands.executeCommand(
          "workbench.action.openSettings",
          "chipos"
        );
        break;
      case "soloArtifactToolMenu": {
        const data = typeof msg.data === "object" && msg.data ? msg.data : msg;
        const x = Number(data.x);
        const y = Number(data.y);
        const openKinds = Array.isArray(data.openKinds) ? data.openKinds.filter(isSoloArtifactToolKind2) : [];
        try {
          await vscode10.commands.executeCommand("workbench.action.chipos.soloArtifactToolMenu", {
            openKinds: Array.from(new Set(openKinds)),
            x: Number.isFinite(x) ? x : void 0,
            y: Number.isFinite(y) ? y : void 0
          });
        } catch (error) {
          console.warn(`[ChipOS] SOLO tool menu relay failed: ${String(error)}`);
        }
        break;
      }
      case "soloArtifactState": {
        const data = typeof msg.data === "object" && msg.data ? msg.data : msg;
        const rawMainBounds = typeof data.mainBounds === "object" && data.mainBounds !== null ? data.mainBounds : void 0;
        const height = Number(rawMainBounds?.height);
        const left = Number(rawMainBounds?.left);
        const top = Number(rawMainBounds?.top);
        const width = Number(rawMainBounds?.width);
        const mainBounds = Number.isFinite(height) && Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(width) ? { height, left, top, width } : void 0;
        const activeKind = data.activeKind === "default" || isSoloArtifactToolKind2(data.activeKind) ? data.activeKind : "default";
        const openKinds = Array.isArray(data.openKinds) ? Array.from(new Set(data.openKinds.filter(isSoloArtifactToolKind2))) : [];
        const rawIntent = typeof data.intent === "object" && data.intent !== null ? data.intent : void 0;
        const intentKind = rawIntent?.kind;
        const intentAction = rawIntent?.action;
        const intentId = Number(rawIntent?.id);
        const intent = isSoloArtifactToolKind2(intentKind) && (intentAction === "activate" || intentAction === "close" || intentAction === "new") && Number.isFinite(intentId) ? { action: intentAction, id: intentId, kind: intentKind } : void 0;
        const revision = Number(data.revision);
        try {
          await vscode10.commands.executeCommand("workbench.action.chipos.soloArtifactState", {
            activeKind,
            artifactVisible: data.artifactVisible === true,
            bottomPanelVisible: !!data.bottomPanelVisible,
            intent,
            mainBounds,
            nativeToolVisible: data.nativeToolVisible === true,
            openKinds,
            revision: Number.isFinite(revision) ? revision : 0,
            rightSideBarVisible: !!data.rightSideBarVisible,
            sourceId: typeof data.sourceId === "string" ? data.sourceId : "legacy"
          });
        } catch (error) {
          console.warn(`[ChipOS] SOLO Artifact state relay failed: ${String(error)}`);
        }
        break;
      }
      case "toggleSurfaceMode":
        await vscode10.commands.executeCommand("workbench.action.chipos.toggleInlineSolo", {
          soloLayout: typeof msg.soloLayout === "object" && msg.soloLayout ? msg.soloLayout : void 0
        });
        break;
      case "settingChange": {
        const key = msg.key;
        const value = msg.value;
        const config = vscode10.workspace.getConfiguration("chipos");
        if (key === "showThinking") {
          config.update("showThinking", value, vscode10.ConfigurationTarget.Global);
        } else if (key === "autoApproveMode") {
          config.update("autoApproveMode", value, vscode10.ConfigurationTarget.Global);
        } else if (key === "dynamicSkill.enabled") {
          config.update("dynamicSkill.enabled", value, vscode10.ConfigurationTarget.Global);
        }
        break;
      }
      case "clearHistory":
        if (sessionId) {
          this._lintMiddleware.clearSession(sessionId);
        } else {
          this._lintMiddleware.clearAll();
        }
        break;
      case "persistState": {
        const stateData = msg;
        const { type: _type, ...payload } = stateData;
        this._context.globalState.update(_ChatPanelProvider._STATE_KEY, payload);
        break;
      }
      case "saveContent": {
        const content = msg.content;
        const suggestedName = msg.suggestedName || "output.md";
        const workspacePath = getWorkspacePath();
        const defaultUri = vscode10.Uri.file(path7.join(workspacePath, suggestedName));
        vscode10.window.showSaveDialog({
          defaultUri,
          filters: { Markdown: ["md"], "All Files": ["*"] }
        }).then((uri) => {
          if (uri) {
            const encoder = new TextEncoder();
            vscode10.workspace.fs.writeFile(uri, encoder.encode(content)).then(
              () => {
                vscode10.window.showTextDocument(uri, { preview: true });
                vscode10.window.showInformationMessage(
                  `ChipOS: Saved to ${uri.fsPath}`
                );
              },
              (err) => {
                vscode10.window.showErrorMessage(
                  `ChipOS: Save failed \u2013 ${err}`
                );
              }
            );
          }
        });
        break;
      }
      case "openFile": {
        const filePath = msg.path;
        if (filePath) {
          const workspacePath = getWorkspacePath();
          const fullPath = path7.isAbsolute(filePath) ? filePath : path7.join(workspacePath, filePath);
          const uri = vscode10.Uri.file(fullPath);
          const line = typeof msg.line === "number" ? msg.line : void 0;
          if (line) {
            const pos = new vscode10.Position(line - 1, 0);
            vscode10.window.showTextDocument(uri, { preview: true, selection: new vscode10.Range(pos, pos) });
          } else {
            vscode10.window.showTextDocument(uri, { preview: true });
          }
        }
        break;
      }
      case "openDiff": {
        const { leftUri, rightUri, title } = msg;
        vscode10.commands.executeCommand(
          "vscode.diff",
          vscode10.Uri.file(leftUri),
          vscode10.Uri.file(rightUri),
          title || "ChipOS Diff"
        );
        break;
      }
      case "openGitDiff": {
        const relativePath = msg.path;
        if (relativePath) {
          const workspacePath = getWorkspacePath();
          openGitDiff(relativePath, workspacePath).catch(() => {
          });
        }
        break;
      }
      case "undoAllFileChanges": {
        this._undoAllFileChanges(sessionId ?? "");
        break;
      }
      case "clearFileChanges": {
        this._clearFileChanges(sessionId ?? "");
        break;
      }
      // ── MCP dynamic injection messages ──────────────────────────────
      case "mcpLoadState": {
        this._postToWebview({ type: "mcpLoadState", data: this._mcpRegistry.getLoadState() });
        break;
      }
      case "mcpSaveConfig": {
        const scope = msg.scope;
        const servers = msg.servers;
        const result = this._mcpRegistry.saveSourceConfig(scope, servers);
        this._postToWebview({
          type: "mcpStateUpdate",
          data: { ...this._mcpRegistry.getLoadState(), saveResult: result }
        });
        break;
      }
      case "mcpDeleteServer": {
        const scope = msg.scope;
        const serverName = msg.serverName;
        this._mcpRegistry.deleteServer(scope, serverName);
        this._postToWebview({
          type: "mcpStateUpdate",
          data: this._mcpRegistry.getLoadState()
        });
        break;
      }
      case "mcpTestConnection": {
        const url = msg.url;
        const headers = msg.headers;
        this._mcpRegistry.testConnection(url, headers).then((result) => {
          this._postToWebview({
            type: "mcpTestResult",
            data: { url, ...result }
          });
        });
        break;
      }
    }
  }
  static {
    // -----------------------------------------------------------------------
    // WebSocket -> Extension Host -> Webview (per-session)
    // -----------------------------------------------------------------------
    this._WS_EVENTS = [
      "status",
      "todo",
      "chat",
      "model_output",
      "tool_start",
      "tool_result",
      "round_start",
      "plan",
      "timing_highlight",
      "confirm_request",
      "confirm_auto_resolved",
      "parallel_progress",
      "diff_preview",
      "sim_report",
      "negotiation_view",
      "coverage_report",
      "lint_report",
      "task_complete",
      "task_summary",
      "loop_progress",
      "verification_progress",
      "subagent_event",
      "error",
      "heartbeat",
      "spec_review",
      "worktree_files_applied",
      "pre_review_report",
      "ppa_report",
      "model_turn_start",
      "model_turn_end",
      "session_restored",
      "session_not_found",
      "trace_restored",
      // Gap fix: route per-subgoal sync events through the same pipeline so
      // the webview receives them via the bus.
      "subgoal_synced",
      "settings_ack"
    ];
  }
  _wireWsEvents(ws, sessionId) {
    ws.on("connectionChange", (state, label) => {
      console.log(`[StatusBar] session=${sessionId} state=${state} label=${label}`);
      this._postToWebview({ type: "connectionState", sessionId, state, label });
      let aggregated = 0 /* DISCONNECTED */;
      for (const [sid, entry] of this._sessions) {
        const s = entry.ws.state;
        console.log(`[StatusBar]   session=${sid} ws.state=${s}`);
        if (s === 2 /* CONNECTED */) {
          aggregated = 2 /* CONNECTED */;
          break;
        }
        if (s === 1 /* CONNECTING */ || s === 3 /* RECONNECTING */) {
          aggregated = s;
        }
      }
      console.log(`[StatusBar] aggregated=${aggregated}`);
      this._onConnectionChange.fire(aggregated);
      const suffix = aggregated === 2 /* CONNECTED */ ? " \xB7 \u5DF2\u8FDE\u63A5" : aggregated === 1 /* CONNECTING */ ? " \xB7 \u8FDE\u63A5\u4E2D\u2026" : "";
      this.updateViewTitle(`ChipOS${suffix}`);
      if (state === 2 /* CONNECTED */) {
        try {
          ws.sendGetSkillTree();
        } catch {
        }
        try {
          ws.sendGetSettings(getWorkspacePath());
        } catch {
        }
      }
    });
    const forward = (msg) => this._postToWebview(msg);
    for (const eventType of _ChatPanelProvider._WS_EVENTS) {
      ws.on(eventType, (data) => {
        this._pipeline.process(eventType, data, sessionId, forward);
      });
    }
    ws.on("skill_tree", (data) => {
      if (data && typeof data === "object") {
        this._onSkillTreeData.fire(data);
        this._postToWebview({ type: "skillTreeData", data });
      }
    });
    ws.on("task_complete", () => {
      setTimeout(() => {
        try {
          ws.sendGetSkillTree();
        } catch {
        }
      }, 2e3);
    });
    ws.on("skill_created", (data) => {
      const d = data && typeof data === "object" ? data : {};
      this._postToWebview({ type: "skill_created", data });
      if (d.ok) {
        try {
          ws.sendGetSkillTree();
        } catch {
        }
      }
    });
    ws.on("skill_deleted", (data) => {
      const d = data && typeof data === "object" ? data : {};
      this._postToWebview({ type: "skill_deleted", data });
      if (d.ok) {
        try {
          ws.sendGetSkillTree();
        } catch {
        }
      }
    });
  }
  requestSkillTree() {
    for (const [, entry] of this._sessions) {
      if (entry.ws.isConnected) {
        try {
          entry.ws.sendGetSkillTree();
        } catch {
        }
        return;
      }
    }
  }
  static {
    // -----------------------------------------------------------------------
    // @ mention: file search + content resolution
    // -----------------------------------------------------------------------
    this._BINARY_EXTS = /* @__PURE__ */ new Set([
      ".png",
      ".jpg",
      ".jpeg",
      ".gif",
      ".bmp",
      ".ico",
      ".webp",
      ".svg",
      ".woff",
      ".woff2",
      ".ttf",
      ".eot",
      ".otf",
      ".zip",
      ".tar",
      ".gz",
      ".bz2",
      ".7z",
      ".rar",
      ".exe",
      ".dll",
      ".so",
      ".dylib",
      ".o",
      ".a",
      ".pdf",
      ".doc",
      ".docx",
      ".xls",
      ".xlsx",
      ".mp3",
      ".mp4",
      ".wav",
      ".avi",
      ".mov",
      ".pyc",
      ".class",
      ".wasm"
    ]);
  }
  static {
    this._IGNORE_DIRS = /* @__PURE__ */ new Set([
      "node_modules",
      ".git",
      "__pycache__",
      ".venv",
      "venv",
      "dist",
      "build",
      ".next",
      ".nuxt",
      "target"
    ]);
  }
  static {
    this.MAX_FILE_LINES = 500;
  }
  async _handleSearchFiles(query) {
    const workspacePath = getWorkspacePath();
    if (!workspacePath) {
      this._postToWebview({ type: "fileSearchResults", data: { items: [] } });
      return;
    }
    try {
      const pattern = query ? `**/*${query}*` : "**/*";
      const exclude = "{**/node_modules/**,**/.git/**,**/__pycache__/**,**/dist/**,**/build/**}";
      const uris = await vscode10.workspace.findFiles(pattern, exclude, 30);
      const recentPaths = /* @__PURE__ */ new Set();
      for (const group of vscode10.window.tabGroups.all) {
        for (const tab of group.tabs) {
          const uri = tab.input?.uri?.fsPath;
          if (uri) {
            recentPaths.add(uri);
          }
        }
      }
      const items = [];
      const dirSet = /* @__PURE__ */ new Set();
      for (const uri of uris) {
        const rel = path7.relative(workspacePath, uri.fsPath);
        const dir = path7.dirname(rel);
        if (dir && dir !== "." && !dirSet.has(dir)) {
          const dirName = path7.basename(dir);
          if (query && dirName.toLowerCase().includes(query.toLowerCase())) {
            dirSet.add(dir);
            items.push({ name: dirName, path: dir, type: "folder", dir: path7.dirname(dir) === "." ? "" : path7.dirname(dir) });
          }
        }
      }
      for (const uri of uris) {
        const rel = path7.relative(workspacePath, uri.fsPath);
        const fileName = path7.basename(rel);
        const dir = path7.dirname(rel);
        items.push({
          name: fileName,
          path: rel,
          type: "file",
          dir: dir === "." ? "" : dir
        });
      }
      items.sort((a, b) => {
        const aRecent = recentPaths.has(path7.join(workspacePath, a.path)) ? 0 : 1;
        const bRecent = recentPaths.has(path7.join(workspacePath, b.path)) ? 0 : 1;
        if (aRecent !== bRecent) {
          return aRecent - bRecent;
        }
        if (a.type !== b.type) {
          return a.type === "folder" ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
      this._postToWebview({ type: "fileSearchResults", data: { items: items.slice(0, 15) } });
    } catch {
      this._postToWebview({ type: "fileSearchResults", data: { items: [] } });
    }
  }
  async _resolveContextFiles(rawFiles, workspacePath) {
    const resolved = [];
    for (const ref of rawFiles) {
      const refPath = ref.path;
      const refType = ref.type;
      const fullPath = path7.join(workspacePath, refPath);
      if (refType === "snippet") {
        resolved.push({
          path: refPath,
          type: "snippet",
          content: ref.content || null,
          start_line: ref.startLine,
          end_line: ref.endLine,
          language_id: ref.languageId || void 0
        });
        continue;
      }
      if (refType === "folder") {
        try {
          const tree = this._buildDirTree(fullPath, workspacePath, 0, 3);
          resolved.push({ path: refPath, type: "folder", content: tree });
        } catch {
          resolved.push({ path: refPath, type: "folder", content: null });
        }
        continue;
      }
      const ext = path7.extname(refPath).toLowerCase();
      if (_ChatPanelProvider._BINARY_EXTS.has(ext)) {
        resolved.push({ path: refPath, type: "file", binary: true });
        continue;
      }
      try {
        const raw = fs5.readFileSync(fullPath, "utf-8");
        const lines = raw.split("\n");
        const truncated = lines.length > _ChatPanelProvider.MAX_FILE_LINES;
        const content = truncated ? lines.slice(0, _ChatPanelProvider.MAX_FILE_LINES).join("\n") + "\n... (truncated)" : raw;
        resolved.push({
          path: refPath,
          type: "file",
          content,
          truncated,
          line_count: lines.length
        });
      } catch {
        resolved.push({ path: refPath, type: "file", content: null });
      }
    }
    return resolved;
  }
  _buildDirTree(dirPath, workspacePath, depth, maxDepth) {
    if (depth >= maxDepth) {
      return "";
    }
    const entries = fs5.readdirSync(dirPath, { withFileTypes: true });
    const indent = "  ".repeat(depth);
    const lines = [];
    for (const entry of entries) {
      if (_ChatPanelProvider._IGNORE_DIRS.has(entry.name)) {
        continue;
      }
      if (entry.name.startsWith(".")) {
        continue;
      }
      if (entry.isDirectory()) {
        lines.push(`${indent}${entry.name}/`);
        const sub = this._buildDirTree(path7.join(dirPath, entry.name), workspacePath, depth + 1, maxDepth);
        if (sub) {
          lines.push(sub);
        }
      } else {
        lines.push(`${indent}${entry.name}`);
      }
    }
    return lines.join("\n");
  }
  /**
   * Undo all file changes by running git checkout/clean, then clear tracking.
   */
  async _undoAllFileChanges(sessionId) {
    const session = this._sessions.get(sessionId);
    if (!session || !session.fileChanges.size) {
      return;
    }
    const workspacePath = getWorkspacePath();
    const files = Array.from(session.fileChanges.values());
    const tracked = files.filter((f) => f.action === "modified").map((f) => f.path);
    const untracked = files.filter((f) => f.action === "created").map((f) => f.path);
    const confirm = await vscode10.window.showWarningMessage(
      `Undo all ${files.length} file changes? This cannot be undone.`,
      { modal: true },
      "Undo All"
    );
    if (confirm !== "Undo All") {
      return;
    }
    try {
      if (tracked.length) {
        await new Promise((resolve, reject) => {
          (0, import_child_process2.execFile)("git", ["checkout", "HEAD", "--", ...tracked], { cwd: workspacePath, timeout: 1e4 }, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }
      if (untracked.length) {
        for (const f of untracked) {
          const fullPath = path7.join(workspacePath, f);
          try {
            fs5.unlinkSync(fullPath);
          } catch {
          }
        }
      }
      session.fileChanges.clear();
      this._postToWebview({
        type: "fileChanges",
        sessionId,
        data: { files: [] }
      });
      vscode10.window.showInformationMessage(`ChipOS: Reverted ${files.length} file(s).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      vscode10.window.showErrorMessage(`ChipOS: Undo failed \u2013 ${msg}`);
    }
  }
  /**
   * Clear file change tracking for a session without reverting files on disk.
   */
  _clearFileChanges(sessionId) {
    const session = this._sessions.get(sessionId);
    if (!session || !session.fileChanges.size) return;
    session.fileChanges.clear();
    this._postToWebview({
      type: "fileChanges",
      sessionId,
      data: { files: [] }
    });
  }
  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------
  _postToWebview(msg) {
    this._onDidPostMessage.fire(msg);
    this._view?.webview.postMessage(msg);
  }
  _getHtmlForWebview(webview) {
    const mediaDirs = [
      path7.join(this._extensionUri.fsPath, "dist", "webview", "media")
    ];
    let htmlContent = "";
    let mediaDir = "";
    for (const dir of mediaDirs) {
      const htmlPath = path7.join(dir, "chat.html");
      if (fs5.existsSync(htmlPath)) {
        htmlContent = fs5.readFileSync(htmlPath, "utf8");
        mediaDir = dir;
        break;
      }
    }
    if (!htmlContent) {
      return `<!DOCTYPE html><html><body><p>Error: chat.html not found.</p></body></html>`;
    }
    const nonce = getNonce();
    const cssUri = webview.asWebviewUri(
      vscode10.Uri.file(path7.join(mediaDir, "chat.css"))
    );
    const jsUri = webview.asWebviewUri(
      vscode10.Uri.file(path7.join(mediaDir, "chat.js"))
    );
    const cspSource = webview.cspSource;
    htmlContent = htmlContent.replace(/<!-- NONCE -->/g, nonce);
    htmlContent = htmlContent.replace(/<!-- CSS_URI -->/g, cssUri.toString());
    htmlContent = htmlContent.replace(/<!-- JS_URI -->/g, jsUri.toString());
    htmlContent = htmlContent.replace(/<!-- CSP_SOURCE -->/g, cspSource);
    htmlContent = htmlContent.replace(/<!-- SURFACE_MODE -->/g, this._surfaceMode === "solo" ? "chipos-solo" : "chipos-ide");
    return htmlContent;
  }
};
function getNonce() {
  let text = "";
  const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

// backend_logic/status_logic/StatusBarManager.ts
var vscode11 = __toESM(require("vscode"));
var ICONS = {
  [0 /* DISCONNECTED */]: "$(debug-disconnect)",
  [1 /* CONNECTING */]: "$(sync~spin)",
  [2 /* CONNECTED */]: "$(pass-filled)",
  [3 /* RECONNECTING */]: "$(sync~spin)"
};
var COLORS = {
  [0 /* DISCONNECTED */]: "statusBarItem.errorBackground",
  [1 /* CONNECTING */]: void 0,
  [2 /* CONNECTED */]: void 0,
  [3 /* RECONNECTING */]: "statusBarItem.warningBackground"
};
var StatusBarManager = class {
  constructor() {
    this.item = vscode11.window.createStatusBarItem(
      vscode11.StatusBarAlignment.Left,
      100
    );
    this.item.command = "chipos.openChat";
    this.update(0 /* DISCONNECTED */);
    this.item.show();
  }
  update(state) {
    const icon = ICONS[state];
    const labels = {
      [0 /* DISCONNECTED */]: "Disconnected",
      [1 /* CONNECTING */]: "Connecting...",
      [2 /* CONNECTED */]: "Connected",
      [3 /* RECONNECTING */]: "Reconnecting..."
    };
    this.item.text = `${icon} ChipOS: ${labels[state]}`;
    this.item.backgroundColor = COLORS[state] ? new vscode11.ThemeColor(COLORS[state]) : void 0;
    this.item.tooltip = `ChipOS Agent \u2013 ${labels[state]}. Click to open chat.`;
  }
  dispose() {
    this.item.dispose();
  }
};

// backend_logic/extension.ts
var statusBar;
var chatProvider;
var fileWatcher;
var artifactSurfaces;
function syncDynamicSkillContext() {
  const enabled = vscode12.workspace.getConfiguration("chipos").get("dynamicSkill.enabled", true);
  vscode12.commands.executeCommand("setContext", "chipos.dynamicSkillEnabled", enabled);
}
function activate(context) {
  syncDynamicSkillContext();
  context.subscriptions.push(
    vscode12.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("chipos.dynamicSkill.enabled")) {
        syncDynamicSkillContext();
      }
    })
  );
  chatProvider = new ChatPanelProvider(context.extensionUri, context);
  context.subscriptions.push(
    vscode12.window.registerWebviewViewProvider(
      ChatPanelProvider.viewType,
      chatProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );
  artifactSurfaces = new ArtifactSurfaces(context.extensionUri, chatProvider);
  context.subscriptions.push(artifactSurfaces);
  statusBar = new StatusBarManager();
  context.subscriptions.push({ dispose: () => statusBar?.dispose() });
  chatProvider.onConnectionChange((state) => {
    statusBar?.update(state);
  });
  fileWatcher = new AgentFileWatcher();
  fileWatcher.enable();
  context.subscriptions.push({ dispose: () => fileWatcher?.dispose() });
  registerCommands(context, chatProvider, artifactSurfaces);
}
function deactivate() {
  chatProvider?.disconnect();
  statusBar?.dispose();
  fileWatcher?.dispose();
  artifactSurfaces?.dispose();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
//# sourceMappingURL=extension.js.map
