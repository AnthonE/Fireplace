#!/usr/bin/env node
// The Discord gate: Fireplace as an activity (net/discord.mjs) inside a
// stand-in for Discord, in headless Chrome: http://discord.localhost, another
// site to the browser than the http://<app>.discordsays.localhost it frames
// (both this machine, and secure to Chrome without a certificate). It answers
// the page's handshake and writes down its commands; the proxy in front of the server puts Discord's Content
// Security Policy on every answer (as read off live activities' own hosts on
// 2026-12-28, with its nonce on each inline script), reaches nothing else, and
// for one app drops Document-Isolation-Policy, as an older Discord would not
// know it. Passes when
//   two friends in one instance meet in one room, one page isolated with its
//     workers and one on a single thread, their worlds' hashes equal to each
//     other's and to the relay's guests', by WebSocket;
//   a third with no WebGPU is offered a browser instead, through Discord, and
//     that address, in a tab of its own, is a seat in the same room;
//   another instance gets another room, one past max_rooms plays the local
//     room and says why, and an instance everyone left gets a room again;
//   nothing the page asked for was refused by the policy.
//   node net/run-discord.mjs [--seconds 20]     report: traces/discord.json, screenshots traces/discord-*.png
import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startDiscord } from './discord.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const seconds = Number(opt('seconds', 20));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
execFileSync('sh', ['tools/cert.sh'], { stdio: 'inherit' });
execFileSync(process.execPath, ['tools/asm.mjs'], { stdio: 'ignore' });
mkdirSync('traces', { recursive: true });

const report = { seconds, checks: {}, errors: [] };
const check = (name, ok, more) => { report.checks[name] = more === undefined ? !!ok : { ok: !!ok, ...more }; if (!ok) report.errors.push(name); console.error(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` ${JSON.stringify(more)}` : ''}`); };

const activity = startDiscord({ listen: '127.0.0.1:0', ports: [61820, 61829], max_rooms: 2, bots: 3, idle_s: 3, site: 'traces/discord-gate-site', status_dir: 'traces/discord-gate-rooms' }, { log: (m) => console.error(`  [server] ${m}`) });
await activity.listening;
const at = { host: '127.0.0.1', port: activity.server.address().port };

const NEW = '100000000000000001', OLD = '100000000000000002'; // the app as a new Discord has it, and as one that isolates nothing
const CSP = (id, nonce) => {
  const me = `http://${id}.discordsays.localhost:${P}/ ws://${id}.discordsays.localhost:${P}/`;
  const cdn = 'https://cdn.discordapp.com https://media.discordapp.net https://*.cdn.discordapp.com https://*.media.discordapp.net';
  return `default-src 'self'; script-src 'self' 'unsafe-eval' 'nonce-${nonce}' blob:; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data: ${cdn}; font-src 'self' data:; connect-src ${me} https://discord.com https://canary.discord.com https://ptb.discord.com ${cdn} data: blob:; media-src 'self' blob: data:; frame-src ${me}; child-src ${me} blob:; worker-src ${me} blob:;`;
};
const CLIENT = `<!doctype html><title>Discord</title><style>body{margin:0;background:#313338}iframe{border:0;width:640px;height:400px}</style><script>
window.said = [];
addEventListener('message', (e) => {
  if (!Array.isArray(e.data) || !new URL(e.origin).hostname.endsWith('.discordsays.localhost')) return;
  const [op, m] = e.data;
  said.push({ op, ...m });
  const answer = (x) => e.source.postMessage([1, x], e.origin);
  if (op === 0) answer({ cmd: 'DISPATCH', evt: 'READY', data: { v: 1, config: {} }, nonce: null });
  if (op === 1) answer({ cmd: m.cmd, evt: null, data: m.cmd === 'OPEN_EXTERNAL_LINK' ? { opened: true } : null, nonce: m.nonce });
});
const q = new URLSearchParams(location.search), app = q.get('app');
q.delete('app');
document.write('<iframe id="activity" sandbox="allow-forms allow-modals allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts" allow="autoplay; encrypted-media; fullscreen; clipboard-write" src="http://' + app + '.discordsays.localhost:' + location.port + '/?' + q + '"></iframe>');
</script>`;
const discord = http.createServer((req, res) => {
  const host = req.headers.host.split(':')[0];
  if (host === 'discord.localhost') { res.writeHead(200, { 'Content-Type': 'text/html' }).end(CLIENT); return; }
  const id = host.split('.')[0];
  const headers = { ...req.headers, host: `${at.host}:${at.port}`, 'accept-encoding': 'identity' };
  http.get({ ...at, path: req.url, headers }, (r) => {
    const h = { ...r.headers };
    const nonce = randomBytes(12).toString('base64');
    h['content-security-policy'] = CSP(id, nonce);
    if (id === OLD) delete h['document-isolation-policy'];
    if (!/text\/html/.test(h['content-type'] || '')) { res.writeHead(r.statusCode, h); r.pipe(res); return; }
    delete h['content-length'];
    h['cache-control'] = 'no-store, max-age=0';
    const parts = [];
    r.on('data', (d) => parts.push(d)).on('end', () => res.writeHead(r.statusCode, h).end(Buffer.concat(parts).toString('utf8').replace(/<script(?![^>]*\bsrc=)/g, `<script nonce="${nonce}"`)));
  }).on('error', () => res.writeHead(502).end());
});
discord.on('upgrade', (req, socket, head) => {
  const up = net.connect(at.port, at.host, () => {
    up.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries({ ...req.headers, host: `${at.host}:${at.port}` }).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`);
    if (head.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  for (const [a, b] of [[socket, up], [up, socket]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
});
await new Promise((ok) => discord.listen(0, '127.0.0.1', ok));
const P = discord.address().port;

const require = createRequire(import.meta.url);
const { chromium } = (() => { for (const n of ['playwright', 'playwright-core']) { try { return require(n); } catch { /* next */ } } throw new Error('playwright not found'); })();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  // --site-per-process: a site a process, as Chrome on a desktop always runs. Document-Isolation-Policy does nothing
  // without it, and Playwright's headless shell of Chromium 141 (CI's) leaves it off
  args: ['--no-sandbox', '--site-per-process', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const blocked = [];
const PLAY = 'bot=1&present=0&res=240x150&music=0';
// one friend's Discord: its window, and the activity's frame in it once Discord's page has made it
async function friend(name, app, instance, { gpu = true, ready = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
  if (!gpu) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(`${name}: ${m.text()}`); else if (m.type() === 'error' && !/404/.test(m.text())) console.error(`  [${name}] ${m.text()}`); });
  page.on('pageerror', (e) => { report.errors.push(`${name}: ${e.message}`); console.error(`  [${name}] ${e.stack}`); });
  await page.goto(`http://discord.localhost:${P}/?app=${app}&instance_id=${instance}&frame_id=f-${name}&platform=desktop&channel_id=1&guild_id=2&${PLAY}`);
  const frame = await (await page.waitForSelector('#activity')).contentFrame();
  if (ready) await frame.waitForFunction(() => window.__qa?.state, null, { timeout: 40000 });
  return { ctx, page, frame, said: () => page.evaluate(() => window.said), state: () => frame.evaluate(() => ({ ...window.__qa.state(), hashes: [...window.__qa.hashes], desyncs: window.__qa.desyncs.length, isolated: crossOriginIsolated })) };
}
const until = async (f, ms = 40000) => { const t = Date.now(); for (;;) { const v = await f().catch(() => null); if (v) return v; if (Date.now() - t > ms) return null; await sleep(250); } };
const playing = (x) => until(async () => { const s = await x.state(); return s.clState === 2 && s.hashes.length > 2 ? s : null; });

try {
  const [a, b, c] = await Promise.all([friend('ann', NEW, 'i-1-gc-1-1'), friend('ben', OLD, 'i-1-gc-1-1'), friend('cat', NEW, 'i-1-gc-1-1', { gpu: false, ready: false })]);
  const hello = (await a.said()).find((m) => m.op === 0);
  check('the handshake names the app and the frame', hello?.client_id === NEW && hello?.frame_id === 'f-ann' && hello?.v === 1);
  await Promise.all([playing(a), playing(b)]);

  // no WebGPU: Discord is asked for its hardware acceleration, and the page offers the room in a browser
  await c.frame.waitForSelector('#outside', { timeout: 40000 });
  await c.frame.click('#outside');
  const link = (await until(async () => (await c.said()).find((m) => m.cmd === 'OPEN_EXTERNAL_LINK')))?.args?.url;
  check('no WebGPU: Discord opens the room in a browser', link && (await c.said()).some((m) => m.cmd === 'ENCOURAGE_HW_ACCELERATION'), { link });
  await c.ctx.close();
  const tab = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
  await tab.goto(`${link}&${PLAY}`);
  await tab.waitForFunction(() => window.__qa?.state, null, { timeout: 40000 });
  const d = { state: () => tab.evaluate(() => ({ ...window.__qa.state(), hashes: [...window.__qa.hashes], isolated: crossOriginIsolated })) };
  await playing(d);

  const was = await Promise.all([a, b, d].map((x) => x.state()));
  await sleep(seconds * 1000);
  const [sa, sb, sd] = await Promise.all([a.state(), b.state(), d.state()]);
  const brief = (s) => ({ slot: s.slot, shared: s.shared, isolated: s.isolated, transport: s.transport, game: s.gameName, scene: s.scene, hashes: s.hashes.length, net: s.net, lateHere: s.net.late - was.find((w) => w.slot === s.slot).net.late }); // lateHere: over these seconds, the games' shaders built
  check('ann: isolated in the frame, her workers sharing its memory', sa.isolated && sa.shared && sa.transport === 'websocket' && !sa.pool.local, brief(sa));
  check('ben: not isolated, everything on one thread', !sb.isolated && !sb.shared && sb.transport === 'websocket' && !sb.pool.local, brief(sb));
  check('the browser tab: the same room', !sd.pool.local && sd.transport === 'websocket', brief(sd));
  const same = (x, y) => { const m = new Map(x.hashes); const both = y.hashes.filter(([k]) => m.has(k)); return { compared: both.length, equal: both.filter(([k, h]) => m.get(k) === h).length }; };
  for (const [name, x, y] of [['ann and ben', sa, sb], ['ann and the tab', sa, sd]]) { const s = same(x, y); check(`${name}: one world`, s.compared > 5 && s.equal === s.compared && x.slot !== y.slot, s); }
  check('no desyncs', !sa.desyncs && !sb.desyncs);
  check('one room for the instance', activity.rooms.size === 1);
  for (const [name, x] of [['ann', a], ['ben', b]]) { const png = await x.frame.evaluate(() => window.__qa.capture()); if (png) writeFileSync(`traces/discord-${name}.png`, Buffer.from(png, 'base64')); }

  // everyone goes; the room stops; and the instance's next page gets a fresh one. Beside it a second instance, and one past the cap.
  await Promise.all([a.ctx.close(), b.ctx.close(), tab.context().close()]);
  check('a room everyone left is stopped', await until(async () => activity.rooms.size === 0, 15000));
  const [e, f] = await Promise.all([friend('eve', NEW, 'i-1-gc-1-1'), friend('fay', NEW, 'i-2-gc-1-2')]);
  const [se, sf] = await Promise.all([playing(e), playing(f)]);
  check('the instance gets a room again, another instance another', se && sf && !se.pool.local && !sf.pool.local && activity.rooms.size === 2 && !same(se, sf).equal);
  const g = await friend('gus', NEW, 'i-3-gc-1-3');
  const sg = await playing(g);
  check('past max_rooms: the local room, and why', sg?.pool.local && /no room is free/.test(sg.pool.why) && sg.hashes.length > 2, { why: sg?.pool.why });
  check('the policy refused nothing', !blocked.length, { blocked });
} catch (e) { report.errors.push(String(e?.stack || e)); console.error(e); }
await browser.close();
discord.close();
await activity.close();
writeFileSync('traces/discord.json', JSON.stringify(report, null, 1) + '\n');
console.log(report.errors.length ? `FAIL: ${report.errors.join('; ')}` : 'pass');
process.exit(report.errors.length ? 1 : 0);
