#!/usr/bin/env node
// Fireplace as a Discord activity: one server behind one URL mapping. Discord
// opens the page in a frame through its proxy, which reaches this server and
// nothing else, by https and wss (docs/discord.md has the steps on Discord's
// side). It serves:
//   GET /                 Fireplace's page (client/fireplace.html), told where
//                         this server is outside Discord (the page's way out
//                         for a Discord with no WebGPU, client/discord.mjs)
//   GET /<path>           the static site (tools/site.mjs), from memory
//   /ws/<instance>        a WebSocket, handed to that instance's relay
// An instance is everyone who joined the activity in one channel; Discord
// names it in the page's ?instance_id=. The first socket for one starts its
// room: a relay (net/rooms.mjs startRoom) on this machine's loopback, its
// WebSocket door open, and a bot host with `bots` guests in it, so two friends
// have a roomful. A room nobody has had a socket to for idle_s is stopped, and
// one asked for again starts afresh, so a page that comes back finds a room.
// At most max_rooms at once; an ask past that is answered 503 and the page
// plays its local room.
//   node net/discord.mjs [net/discord.example.json]   (every setting has a default)
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { startRoom } from './rooms.mjs';
import { buildSite } from '../tools/site.mjs';
import { isMain } from '../tools/main.mjs';

const DEFAULTS = {
  listen: '127.0.0.1:61270', home: '', // home: this server's own address, https://.../; from each request's Host unless set
  ports: [61320, 61335], native_offset: 20, // a relay's port, and its door for the bots
  max_rooms: 8, max_players: 32, bots: 7, idle_s: 60,
  site: 'traces/discord-site', status_dir: 'traces/discord-rooms', relay_args: [],
};
const START_MS = 20000; // a relay not up by then has failed to start
const INSTANCE = /^[A-Za-z0-9_-]{1,128}$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.wat': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const PACKED = new Set(['.png', '.webp']); // no smaller gzipped
// Shared memory, and with it the workers, needs the page isolated. In a frame
// COOP and COEP can't do that; Document-Isolation-Policy can, where the
// browser knows it (Chromium 137 on). Elsewhere the page runs on one thread.
const ISOLATED = {
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Document-Isolation-Policy': 'isolate-and-require-corp',
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// The page at the server's root: its own files are a folder down, and home is
// where the same page is outside Discord.
export const rootPage = (html, home) => html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<base href="client/">\n<meta name="fireplace-home" content="${home}">`);

// Every file of the site as it is sent: { body, gz, type, etag } by its path.
function loadSite(dir) {
  const files = new Map();
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      const body = readFileSync(path), ext = extname(name);
      files.set(relative(dir, path).split(sep).join('/'), {
        body, gz: PACKED.has(ext) ? null : gzipSync(body), type: TYPES[ext] || 'application/octet-stream', etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 20)}"`,
      });
    }
  };
  walk(dir);
  return files;
}

export function startDiscord(config = {}, { log = (m) => console.error(`[discord] ${m}`) } = {}) {
  const c = { ...DEFAULTS, ...config };
  mkdirSync(c.status_dir, { recursive: true });
  const files = loadSite(buildSite(resolve(c.site)).out);
  const page = files.get('client/fireplace.html').body.toString('utf8');
  const rooms = new Map(); // instance -> { port, r, bots, sockets, emptySince, up }
  const held = new Set(); // the ports whose relay's process hasn't gone yet

  function stop(instance, m, why) {
    if (rooms.get(instance) === m) rooms.delete(instance);
    if (m.stopped) return;
    m.stopped = true;
    m.r.stopping = true;
    m.bots?.kill();
    m.r.p.kill('SIGTERM');
    log(`room on ${m.port} stopped: ${why}`);
  }

  // the instance's room, started if it has none; throws why it can't be
  function roomFor(instance) {
    const was = rooms.get(instance);
    if (was) return was;
    if (rooms.size >= c.max_rooms) throw new Error(`${rooms.size} rooms open, the most here`);
    let port = c.ports[0];
    while (held.has(port)) port++;
    if (port > c.ports[1]) throw new Error('no port free');
    const m = { port, bots: null, sockets: new Set(), emptySince: Date.now(), stopped: false };
    held.add(port);
    m.r = startRoom({ wasm: 'build/fireplace/game.wasm', game: 'fireplace', bind: '127.0.0.1', native_offset: c.native_offset, ws: true, max_players: c.max_players, status_dir: c.status_dir, relay_args: c.relay_args }, port, (code, why) => {
      held.delete(port);
      if (!m.stopped) stop(instance, m, why || `the relay ended (exit ${code})`);
    });
    m.up = (async () => {
      const until = Date.now() + START_MS;
      while (!m.stopped && !existsSync(`${c.status_dir}/${port}.json`)) {
        if (Date.now() > until) stop(instance, m, `not up in ${START_MS / 1000} s`);
        await sleep(50);
      }
      if (m.stopped) throw new Error('the room did not start');
      if (c.bots) m.bots = spawn(process.execPath, ['net/bot-host.mjs', '--fireplace', '--slips', '--relay', `127.0.0.1:${port + c.native_offset}`, '--bots', String(Math.min(c.bots, c.max_players - 1)), '--out', `${c.status_dir}/${port}.bots.log`], { stdio: 'ignore' });
    })();
    m.up.catch(() => {});
    rooms.set(instance, m);
    log(`room on ${port} for ${instance}`);
    return m;
  }

  const timer = setInterval(() => {
    for (const [instance, m] of rooms) if (!m.sockets.size && Date.now() - m.emptySince > c.idle_s * 1000) stop(instance, m, `nobody in it for ${c.idle_s} s`);
  }, 1000);

  const homeOf = (req) => {
    if (c.home) return c.home;
    const host = req.headers.host || '';
    if (!/^[\w.-]+(:\d+)?$/.test(host)) return '';
    return `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}/`;
  };

  const server = http.createServer((req, res) => {
    for (const [k, v] of Object.entries(ISOLATED)) res.setHeader(k, v);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1); } catch { res.writeHead(400).end(); return; }
    if (path === '') {
      res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' }).end(rootPage(page, homeOf(req)));
      return;
    }
    const f = files.get(path);
    if (!f) { res.writeHead(404).end(); return; }
    // asked about each time, sent again only when it has changed: a page and its wasm are one build
    const head = { 'Cache-Control': 'no-cache', ETag: f.etag, Vary: 'Accept-Encoding' };
    if ((req.headers['if-none-match'] || '').includes(f.etag)) { res.writeHead(304, head).end(); return; }
    const gz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { ...head, 'Content-Type': f.type, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }).end(gz ? f.gz : f.body);
  });

  // a socket for an instance: the request as it came, to its relay's door, then bytes both ways
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const refuse = (status, why) => { log(`socket refused: ${why}`); socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${why}\n`); };
    const instance = /^\/ws\/([^/?]+)$/.exec(req.url.split('?')[0])?.[1] ?? '';
    if (!INSTANCE.test(instance)) { refuse('404 Not Found', 'no such instance'); return; }
    let m;
    try { m = roomFor(instance); } catch (e) { refuse('503 Service Unavailable', e.message); return; }
    m.sockets.add(socket);
    socket.on('close', () => { m.sockets.delete(socket); if (!m.sockets.size) m.emptySince = Date.now(); });
    try { await m.up; } catch (e) { refuse('503 Service Unavailable', e.message); return; }
    if (socket.destroyed) return;
    const door = net.connect(m.port, '127.0.0.1', () => {
      let ask = `GET / HTTP/1.1\r\n`;
      for (let k = 0; k < req.rawHeaders.length; k += 2) ask += `${req.rawHeaders[k]}: ${req.rawHeaders[k + 1]}\r\n`;
      door.write(`${ask}\r\n`);
      if (head.length) door.write(head);
      socket.pipe(door).pipe(socket);
    });
    // a tick's bundle goes when it is written, not when the next one fills the segment
    socket.setNoDelay(true);
    door.setNoDelay(true);
    door.on('error', () => socket.destroy());
    door.on('close', () => socket.destroy());
    socket.on('close', () => door.destroy());
  });

  const [host, port] = c.listen.split(':');
  const listening = new Promise((ok) => server.listen(Number(port), host, ok));
  return {
    rooms, server, listening,
    url: () => `http://${host}:${server.address().port}/`,
    async close() {
      clearInterval(timer);
      server.close();
      const left = [...rooms.entries()];
      for (const [instance, m] of left) { for (const s of m.sockets) s.destroy(); stop(instance, m, 'closing'); }
      await Promise.all(left.map(([, m]) => (m.r.exited ? null : new Promise((ok) => { m.r.p.once('exit', ok); setTimeout(ok, 5000); }))));
    },
  };
}

if (isMain(import.meta.url)) {
  const path = process.argv[2];
  execFileSync('sh', ['tools/cert.sh'], { stdio: 'inherit' }); // a relay won't start without one, though its WebSocket door never shows it
  // it serves the build that is there (npm run build after a pull), so a restart takes a second or two
  if (!existsSync('build/fireplace/game.wasm')) execFileSync(process.execPath, ['tools/asm.mjs'], { stdio: 'inherit' });
  const d = startDiscord(path ? JSON.parse(readFileSync(path, 'utf8')) : {});
  d.listening.then(() => console.error(`[discord] on ${d.url()}: map / to it on Discord's side (docs/discord.md)`));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await d.close(); process.exit(0); });
}
