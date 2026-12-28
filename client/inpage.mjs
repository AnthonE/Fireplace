// The net and sim workers on the page's own thread, for a page that can't
// share memory with a worker. The browser hands a SharedArrayBuffer to a
// worker only from a cross-origin isolated page, and a page in someone else's
// frame (a Discord activity, client/discord.mjs) is isolated only where the
// browser knows Document-Isolation-Policy and the frame's host passes it on.
// Anywhere else client/host.mjs gives the page a plain memory, the sim's
// wasm made to import one (unshared), and each worker's script as a module
// here (inPageWorker): the same code on the same memory, one thread in all.
// The sim takes 0.2 to 0.4 ms of its 8 ms tick, so the frames keep their time.

const scopes = new Map(); // the ?inpage= of a script's url -> its side of the messages
let made = 0;

// What a worker's script takes for its own global, self: the worker's, or in
// the page the side inPageWorker made for this copy of the module.
export const scopeOf = (url) => scopes.get(new URL(url).searchParams.get('inpage')) ?? globalThis.self;

// A worker's script run in this page, with a Worker's postMessage, onmessage,
// onerror and terminate. What the page posts is handed over as it is (the
// memory can't be copied), what the script posts is copied there and then, as
// a worker's is: a script goes on writing in what it has sent.
// Each is a fresh copy of the module, its own state at the start, as a new
// worker's is. terminate() can't stop a script here, so it asks: the script's
// { leave }, then self.closed, which its loops look at, and it is heard no more.
export function inPageWorker(url) {
  const key = String(++made);
  const at = new URL(url);
  at.searchParams.set('inpage', key);
  const self = { onmessage: null, closed: false, postMessage: (m) => { const data = structuredClone(m); queueMicrotask(() => { if (!self.closed) worker.onmessage?.({ data }); }); } };
  const worker = {
    onmessage: null, onerror: null,
    postMessage: (data) => { loaded.then(() => { if (!self.closed) self.onmessage?.({ data }); }); },
    terminate: () => {
      if (self.closed) return;
      loaded.then(() => self.onmessage?.({ data: { leave: true } }));
      self.closed = true;
    },
  };
  scopes.set(key, self);
  const loaded = import(at.href).catch((e) => { worker.onerror?.({ message: String(e?.message || e) }); });
  return worker;
}

// A sim's wasm importing a plain memory instead of a shared one: one bit of
// its import. Its atomics run the same on either (only a helper thread's wait
// needs a shared one, and a page on one thread starts none).
export function unshared(bytes) {
  const u8 = new Uint8Array(bytes).slice();
  let at = 8; // past the magic and the version
  const leb = () => { let v = 0, s = 0, b; do { b = u8[at++]; v |= (b & 127) << s; s += 7; } while (b & 128); return v >>> 0; };
  while (at < u8.length) {
    const id = u8[at++], size = leb();
    if (id !== 2) { at += size; continue; }
    if (leb() !== 1) break;
    for (let k = 0; k < 2; k++) { const n = leb(); at += n; } // "env" "mem"
    if (u8[at++] !== 2 || (u8[at] & 2) === 0) break; // a memory, shared
    u8[at] &= ~2;
    return u8;
  }
  throw new Error('not a sim: its one import is not a shared memory');
}
