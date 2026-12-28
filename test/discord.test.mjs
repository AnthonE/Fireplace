// Fireplace as a Discord activity: the page on one thread where the frame
// isn't isolated (client/inpage.mjs), and what net/discord.mjs serves.
// net/run-discord.mjs is the gate for the rest, in Chrome, with rooms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connect } from 'node:net';
import * as L from '../src/layout.mjs';
import { instantiate, newMemory, Sim, parseLog } from '../harness/core.mjs';
import { playFireplace } from '../tools/genfireplace.mjs';
import { inPageWorker, unshared } from '../client/inpage.mjs';
import { startDiscord } from '../net/discord.mjs';
import { fireplaceBytes, wasmBytes, hashes } from './helpers.mjs';

const plain = () => new WebAssembly.Memory({ initial: L.PAGES, maximum: L.PAGES });

test('a sim on a plain memory steps the bits it steps on a shared one', async () => {
  const bytes = fireplaceBytes(), copy = Uint8Array.from(bytes);
  const log = parseLog((await playFireplace({ bytes, ticks: 600 })).log);
  const run = async (wasm, memory) => {
    const sim = new Sim(await instantiate(await WebAssembly.compile(wasm), memory), memory);
    sim.init(log.courseSeed);
    return hashes(sim, log, 0, 600);
  };
  const [a, b] = [await run(bytes, newMemory()), await run(unshared(bytes), plain())];
  assert.deepEqual(a, b);
  assert.deepEqual(Uint8Array.from(bytes), copy, 'the bytes the hello\'s hash is made from are left alone');
  await assert.rejects(instantiate(await WebAssembly.compile(bytes), plain()), 'and the wasm as built takes only a shared memory');
  assert.throws(() => unshared(unshared(wasmBytes())), /not a shared memory/);
});

test('a worker\'s script in the page: a fresh copy each, its messages copied as it sends them, silent once ended', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'inpage-'));
  try {
    writeFileSync(join(dir, 'w.mjs'), `import { scopeOf } from ${JSON.stringify(new URL('../client/inpage.mjs', import.meta.url).href)};
const self = scopeOf(import.meta.url);
let n = 0;
const sent = [];
self.onmessage = (e) => { if (e.data.leave) { e.data.left?.(); return; } sent.push(++n); self.postMessage({ sent, same: e.data.ref === globalThis.inpageRef }); sent.length = 0; };
`);
    globalThis.inpageRef = { memory: plain() };
    const make = () => { const w = inPageWorker(pathToFileURL(join(dir, 'w.mjs'))); w.got = []; w.onmessage = (e) => w.got.push(e.data); return w; };
    const a = make(), b = make();
    a.postMessage({ ref: globalThis.inpageRef });
    a.postMessage({ ref: globalThis.inpageRef });
    b.postMessage({ ref: null });
    await new Promise((ok) => setTimeout(ok, 200));
    assert.deepEqual(a.got, [{ sent: [1], same: true }, { sent: [2], same: true }]);
    assert.deepEqual(b.got, [{ sent: [1], same: false }]);
    a.terminate();
    a.postMessage({ ref: null });
    await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(a.got.length, 2);
  } finally { delete globalThis.inpageRef; rmSync(dir, { recursive: true, force: true }); }
});

test('the server gives the page at its root, the site under it, and a socket only to an instance', async () => {
  wasmBytes();
  const dir = mkdtempSync(join(tmpdir(), 'discord-'));
  const d = startDiscord({ listen: '127.0.0.1:0', site: join(dir, 'site'), status_dir: join(dir, 'rooms'), max_rooms: 0 }, { log: () => {} });
  try {
    await d.listening;
    const base = d.url();
    const root = await fetch(base, { headers: { 'x-forwarded-proto': 'https' } });
    const html = await root.text();
    assert.match(html, /<base href="client\/">/);
    assert.ok(html.includes(`<meta name="fireplace-home" content="${base.replace('http:', 'https:')}">`));
    assert.equal(root.headers.get('document-isolation-policy'), 'isolate-and-require-corp');
    // every file the page names is there from the root, as the browser resolves it
    for (const m of html.matchAll(/(?:src|href)="(\.[^"]+)"/g)) assert.equal((await fetch(new URL(m[1], `${base}client/`))).status, 200, m[1]);
    const wasm = await fetch(`${base}build/fireplace/game.wasm`);
    assert.equal(wasm.headers.get('content-type'), 'application/wasm');
    assert.deepEqual(Buffer.from(await wasm.arrayBuffer()), fireplaceBytes());
    assert.equal((await fetch(`${base}build/fireplace/game.wasm`, { headers: { 'if-none-match': wasm.headers.get('etag') } })).status, 304);
    for (const p of ['certs/key.pem', 'net/relay.ts', '..%2fpackage.json', 'nothing']) assert.equal((await fetch(base + p)).status, 404, p);
    assert.equal((await fetch(base, { method: 'POST' })).status, 405);
    const ask = (path) => new Promise((ok) => {
      let got = '';
      const s = connect(d.server.address().port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`));
      s.on('data', (b) => { got += b; }).on('close', () => ok(got.split('\r\n')[0]));
    });
    assert.match(await ask('/ws/i-1-gc-2-3'), / 503 /); // no rooms here
    for (const p of ['/ws/', '/ws/a/b', '/ws/a%20b', `/ws/${'a'.repeat(129)}`, '/']) assert.match(await ask(p), / 404 /, p);
  } finally { await d.close(); rmSync(dir, { recursive: true, force: true }); }
});
