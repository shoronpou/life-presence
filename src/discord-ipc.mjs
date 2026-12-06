import crypto from "node:crypto";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const OPCODE = Object.freeze({ HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 });

export function encodeFrame(opcode, payload) {
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const frame = Buffer.allocUnsafe(8 + json.length);
  frame.writeUInt32LE(opcode, 0);
  frame.writeUInt32LE(json.length, 4);
  json.copy(frame, 8);
  return frame;
}

export function decodeFrames(input) {
  const frames = [];
  let offset = 0;
  while (input.length - offset >= 8) {
    const opcode = input.readUInt32LE(offset);
    const length = input.readUInt32LE(offset + 4);
    if (input.length - offset - 8 < length) break;
    const text = input.subarray(offset + 8, offset + 8 + length).toString("utf8");
    frames.push({ opcode, payload: JSON.parse(text) });
    offset += 8 + length;
  }
  return { frames, remaining: input.subarray(offset) };
}

function ipcPath(index) {
  if (process.platform === "win32") return `\\\\?\\pipe\\discord-ipc-${index}`;
  const base =
    process.env.XDG_RUNTIME_DIR ??
    process.env.TMPDIR ??
    process.env.TMP ??
    process.env.TEMP ??
    os.tmpdir() ??
    "/tmp";
  return path.join(base, `discord-ipc-${index}`);
}

function connectOne(pipe, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipe);
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Discord IPC timeout: ${pipe}`));
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

export class DiscordIpcClient {
  constructor(applicationId) {
    this.applicationId = String(applicationId);
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.pending = new Map();
    this.ready = false;
    this.readyPromise = null;
  }

  async connect() {
    if (this.ready && this.socket && !this.socket.destroyed) return;
    this.close();
    let lastError;
    for (let i = 0; i < 10; i += 1) {
      try {
        this.socket = await connectOne(ipcPath(i), 500);
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!this.socket) throw new Error(`Cannot connect to the Discord IPC socket (is the Discord app running?): ${lastError?.message ?? "unknown"}`);

    this.socket.on("data", (chunk) => this.#onData(chunk));
    this.socket.on("close", () => this.#markDisconnected(new Error("Discord IPC disconnected")));
    this.socket.on("error", (error) => this.#markDisconnected(error));

    this.readyPromise = new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    this.socket.write(encodeFrame(OPCODE.HANDSHAKE, { v: 1, client_id: this.applicationId }));
    const timer = setTimeout(() => this.readyReject?.(new Error("Discord READY timeout")), 5000);
    try {
      await this.readyPromise;
      this.ready = true;
    } finally {
      clearTimeout(timer);
    }
  }

  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const decoded = decodeFrames(this.buffer);
    this.buffer = decoded.remaining;
    for (const frame of decoded.frames) {
      if (frame.opcode === OPCODE.PING) {
        this.socket?.write(encodeFrame(OPCODE.PONG, frame.payload));
        continue;
      }
      if (frame.opcode === OPCODE.CLOSE) {
        this.#markDisconnected(new Error(`Discord closed RPC: ${JSON.stringify(frame.payload)}`));
        this.socket?.destroy();
        continue;
      }
      const payload = frame.payload;
      if (payload?.cmd === "DISPATCH" && payload?.evt === "READY") {
        this.readyResolve?.(payload.data);
      }
      if (payload?.nonce && this.pending.has(payload.nonce)) {
        const { resolve, reject, timer } = this.pending.get(payload.nonce);
        clearTimeout(timer);
        this.pending.delete(payload.nonce);
        if (payload.evt === "ERROR") reject(new Error(payload.data?.message ?? "Discord RPC error"));
        else resolve(payload.data ?? payload);
      }
    }
  }

  #markDisconnected(error) {
    this.ready = false;
    this.readyReject?.(error);
    this.readyResolve = null;
    this.readyReject = null;
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.pending.clear();
  }

  async command(cmd, args) {
    await this.connect();
    const nonce = crypto.randomUUID();
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new Error(`Discord RPC command timeout: ${cmd}`));
      }, 5000);
      this.pending.set(nonce, { resolve, reject, timer });
    });
    this.socket.write(encodeFrame(OPCODE.FRAME, { cmd, args, nonce }));
    return promise;
  }

  async setActivity(activity) {
    return this.command("SET_ACTIVITY", { pid: process.pid, activity });
  }

  async clearActivity() {
    if (!this.ready) return;
    await this.command("SET_ACTIVITY", { pid: process.pid, activity: null });
  }

  close() {
    this.ready = false;
    this.readyReject?.(new Error("Discord IPC closed"));
    this.readyResolve = null;
    this.readyReject = null;
    if (this.socket && !this.socket.destroyed) this.socket.destroy();
    this.socket = null;
  }
}
