"use strict";

/**
 * Zero-dependency Node.js 20 Stream Deck Plugin for SC StreamDeck Switcher.
 *
 * Connects to:
 *   1) Elgato Stream Deck host WebSocket (passed via -port / -pluginUUID / -registerEvent)
 *   2) Local SC StreamDeck Switcher companion app (ws://127.0.0.1:8765/ws/streamdeck)
 *
 * When the companion app sends { type: "switchProfile", profile: "SC_InShip", deviceType: 0 },
 * this plugin calls Elgato's native `switchToProfile` on matching connected devices.
 */

const net = require("net");
const crypto = require("crypto");
const { EventEmitter } = require("events");

class SimpleWS extends EventEmitter {
  constructor(url) {
    super();
    this.url = new URL(url);
    this.socket = null;
    this.connected = false;
    this.buffer = Buffer.alloc(0);
    this._closed = false;
    this._connect();
  }

  _connect() {
    const host = this.url.hostname || "127.0.0.1";
    const port = Number(this.url.port) || 80;
    const path = (this.url.pathname || "/") + (this.url.search || "");
    const key = crypto.randomBytes(16).toString("base64");

    this.socket = net.createConnection({ host, port }, () => {
      const req = [
        `GET ${path} HTTP/1.1`,
        `Host: ${host}:${port}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${key}`,
        "Sec-WebSocket-Version: 13",
        "",
        "",
      ].join("\r\n");
      this.socket.write(req);
    });

    this.socket.on("data", (chunk) => this._onData(chunk));
    this.socket.on("error", (err) => {
      this.emit("error", err);
    });
    this.socket.on("close", () => {
      if (!this._closed) {
        this._closed = true;
        this.connected = false;
        this.emit("close");
      }
    });
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    if (!this.connected) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const headerText = this.buffer.slice(0, headerEnd).toString("utf8");
      this.buffer = this.buffer.slice(headerEnd + 4);
      if (!headerText.includes(" 101 ")) {
        this.close();
        return;
      }
      this.connected = true;
      this.emit("open");
    }

    this._parseFrames();
  }

  _parseFrames() {
    while (this.buffer.length >= 2) {
      const first = this.buffer[0];
      const second = this.buffer[1];
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let payloadLen = second & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        payloadLen = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) return;

      let payload = this.buffer.slice(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const mask = this.buffer.slice(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i % 4];
        }
        payload = unmasked;
      }

      this.buffer = this.buffer.slice(offset + maskLen + payloadLen);

      if (opcode === 0x1) {
        this.emit("message", payload.toString("utf8"));
      } else if (opcode === 0x8) {
        this.close();
        return;
      } else if (opcode === 0x9) {
        // Ping -> reply Pong
        this._sendFrame(0x0a, payload);
      }
    }
  }

  _sendFrame(opcode, payloadBuf) {
    if (!this.socket || !this.connected || this.socket.destroyed) return;
    const len = payloadBuf.length;
    const mask = crypto.randomBytes(4);
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    const masked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) {
      masked[i] = payloadBuf[i] ^ mask[i % 4];
    }
    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  send(text) {
    this._sendFrame(0x1, Buffer.from(String(text), "utf8"));
  }

  close() {
    if (this.socket && !this.socket.destroyed) {
      try {
        this.socket.end();
      } catch (_) {}
    }
  }
}

// Parse Stream Deck launch arguments: -port <n> -pluginUUID <uuid> -registerEvent <evt> -info <json>
function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("-") && i + 1 < argv.length) {
      out[arg.slice(1)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv);
const sdPort = args.port;
const pluginUUID = args.pluginUUID;
const registerEvent = args.registerEvent || "registerPlugin";

const devices = new Map(); // deviceId -> { id, name, type }
let sdWs = null;
let bridgeWs = null;

function sendToBridge(obj) {
  if (bridgeWs && bridgeWs.connected) {
    bridgeWs.send(JSON.stringify(obj));
  }
}

function sendToStreamDeck(obj) {
  if (sdWs && sdWs.connected) {
    sdWs.send(JSON.stringify(obj));
  }
}

function broadcastDevices() {
  sendToBridge({
    type: "devices",
    devices: Array.from(devices.values()),
  });
}

function handleSwitchProfile(profileName, targetDeviceType) {
  let switchedCount = 0;
  for (const dev of devices.values()) {
    if (
      targetDeviceType === null ||
      targetDeviceType === undefined ||
      dev.type === targetDeviceType
    ) {
      sendToStreamDeck({
        event: "switchToProfile",
        context: pluginUUID,
        device: dev.id,
        payload: {
          profile: profileName,
        },
      });
      switchedCount++;
    }
  }

  // Fallback: if no device matched the exact deviceType, try all connected devices
  if (switchedCount === 0 && devices.size > 0) {
    for (const dev of devices.values()) {
      sendToStreamDeck({
        event: "switchToProfile",
        context: pluginUUID,
        device: dev.id,
        payload: {
          profile: profileName,
        },
      });
      switchedCount++;
    }
  }

  sendToBridge({
    type: "switched",
    profile: profileName,
    count: switchedCount,
  });
}

function connectStreamDeck() {
  if (!sdPort || !pluginUUID) return;
  sdWs = new SimpleWS(`ws://127.0.0.1:${sdPort}`);

  sdWs.on("open", () => {
    sendToStreamDeck({
      event: registerEvent,
      uuid: pluginUUID,
    });
  });

  sdWs.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.event === "deviceDidConnect") {
        devices.set(msg.device, {
          id: msg.device,
          name: (msg.deviceInfo && msg.deviceInfo.name) || "Stream Deck",
          type:
            msg.deviceInfo && typeof msg.deviceInfo.type === "number"
              ? msg.deviceInfo.type
              : 0,
        });
        broadcastDevices();
      } else if (msg.event === "deviceDidDisconnect") {
        devices.delete(msg.device);
        broadcastDevices();
      }
    } catch (_) {}
  });

  sdWs.on("error", () => {});
  sdWs.on("close", () => {
    process.exit(0);
  });
}

function connectBridge() {
  const bridgeUrl = "ws://127.0.0.1:8765/ws/streamdeck";
  bridgeWs = new SimpleWS(bridgeUrl);

  bridgeWs.on("open", () => {
    sendToBridge({
      type: "hello",
      pluginUUID,
      devices: Array.from(devices.values()),
    });
  });

  bridgeWs.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === "switchProfile" && msg.profile) {
        handleSwitchProfile(msg.profile, msg.deviceType);
      } else if (msg.type === "ping") {
        sendToBridge({ type: "pong" });
      }
    } catch (_) {}
  });

  bridgeWs.on("error", () => {});
  bridgeWs.on("close", () => {
    bridgeWs = null;
    setTimeout(connectBridge, 2000);
  });
}

connectStreamDeck();
connectBridge();

