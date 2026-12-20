// Preloaded into a gallery process with --import. It stands in for the one part of Vercel that a new process
// depends on: a cache that outlives every process and can be reached only while a request is being handled.
// @vercel/functions finds it through this symbol and otherwise falls back to memory, as it does on Vercel.
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const folder = process.env.SHARED_CACHE_DIR;
const fileOf = (key) => path.join(folder, encodeURIComponent(key));
const cache = {
  async get(key) {
    const stored = await fs.readFile(fileOf(key), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    return stored === null ? null : JSON.parse(stored);
  },
  set: (key, value) => fs.writeFile(fileOf(key), JSON.stringify(value)),
  delete: (key) => fs.rm(fileOf(key), { force: true }),
};

const requests = new AsyncLocalStorage();
globalThis[Symbol.for('@vercel/request-context')] = { get: () => requests.getStore() };
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function emitInRequest(event, ...args) {
  const send = () => emit.call(this, event, ...args);
  return event === 'request' ? requests.run({ cache }, send) : send();
};

// A process that starts long after the library was saved has to ask Backblaze whether it changed.
const aheadMs = Number(process.env.CLOCK_AHEAD_MS ?? 0);
const now = Date.now.bind(Date);
Date.now = () => now() + aheadMs;
