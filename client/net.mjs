// The net worker: owns the session (WebTransport, or in a browser without it
// the relay's WebSocket door) and the clocks. Every tick of
// the predicted clock (the server's tick plus the input lead) it samples the
// input slots in shared memory into one word, kept in a ring the prediction
// reads; every second tick it sends the words the relay hasn't closed, its
// per-tick acks and the newest interval hash. Closed ticks from bundles,
// repairs and fills go to the sim worker still coded, once all their parts
// are in; keyframes go unpacked. It keeps
// the playout clock: the earliest arrival less 2 ticks and the p95 jitter of
// first arrivals, run up to 3% fast or slow to stay on that target.
// ?url= may list several relays: when the session's relay goes away, it tries
// the next, a few times a second for up to 10 s, asking for its slot back (a
// resume), which a standby relay that took the room over holds for it.
// ws: each relay's WebSocket door, in the same order (client/kit.mjs wsDoor),
// used when the browser has no WebTransport, or always with forceWs (?ws=1).
import * as W from '../net/wire.mjs';
import * as L from '../src/layout.mjs';
import { createImpair } from '../net/impair.js';
import { writeClock } from './clock.mjs';
import { sampler } from './input.mjs';
import { writeName } from './looks.mjs';
import { cleanLine } from '../net/chat.mjs';
import { openWebTransport, openWebSocket } from './transport.mjs';
import { Lead } from './lead.mjs';
import { scopeOf } from './inpage.mjs';

const self = scopeOf(import.meta.url); // the worker's, or the page's where there is no worker

const epoch = () => performance.timeOrigin + performance.now();

let leave = () => {};
let leaving = false;
// a sign-in the page's wallet signed, to the relay (net/elo.mjs)
let signin = (_m) => {};
// a line of chat the page's player typed (client/chat.mjs), once the relay has said this session may speak
let say = (_text) => {};
self.onmessage = (e) => {
  if (e.data.leave) { leaving = true; leave(); return; }
  if (e.data.signedMessage) { signin(e.data.signedMessage); return; }
  if (e.data.say !== undefined) { say(e.data.say); return; }
  connect(e.data);
};

const FAILOVER_MS = 10000;
async function connect(args) {
  const urls = args.url.split(',');
  const doors = (args.ws || '').split(',');
  let k = 0, back = null, lostAt = -1;
  for (;;) {
    try {
      back = await run({ ...args, url: urls[k], ws: doors[k] || '', back, failover: urls.length > 1 });
      lostAt = epoch();
    } catch (err) {
      // a relay that's down, or not holding the room yet, mid-failover: the next
      if (!back || epoch() - lostAt > FAILOVER_MS) {
        if (self.closed) return;
        Atomics.store(new Int32Array(args.memory.buffer), L.CL_STATE >> 2, 3);
        self.postMessage({ error: String(err?.stack || err), reject: !!err?.reject });
        return;
      }
    }
    if (leaving || urls.length < 2 || epoch() - lostAt > FAILOVER_MS) break;
    k = (k + 1) % urls.length;
    await new Promise((ok) => setTimeout(ok, 250));
  }
  if (self.closed) return; // the page has moved on to another session on this memory
  Atomics.store(new Int32Array(args.memory.buffer), L.CL_STATE >> 2, 3);
  self.postMessage({ closed: true });
}

// p-th fraction of a list of numbers
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// impair: { delay, jitter, loss } on this client's own datagrams, both ways (?impair=)
// watch: a spectator, with no slot and no words to send; back: { slot, room }
// of a session that went away, to resume. Returns this session's, once it ends.
// failover: a relay silent for SILENT_MS is gone (a dead one's QUIC session would idle for far longer)
const SILENT_MS = 1500;
// One relay silent for GONE_MS has let this session go: it drops a player it hasn't heard from in 2 s
// (net/relay.ts SILENT_MS), a phone's page out of view the usual one, and the close it sends may not end
// the datagrams here before QUIC's idle timeout. The session ends, and the page joins again (client/host.mjs).
const GONE_MS = 3000;
// arena: the arena's input words (src/layout.mjs), with its frames; fireplace:
// the arena's while it or Dogfight is the game on (FP_GAME in the confirmed world), else golf's
// looks: ask the relay for the room's looks (W.HELLO_LOOKS) and send this player's (CL_LOOK), and for its avatars (W.HELLO_AVATARS: CL_AVATARS)
// names: ask for the signed-in players' names (W.HELLO_NAMES), into CL_NAMES, and their badges (W.HELLO_BADGES), into CL_BADGES
// chat: ask for the room's chat (W.HELLO_CHAT); the page hears each message as { chat: { kind, slot, text } } and sends a line with { say }
// signin: ask the relay for a sign-in nonce (W.HELLO_SIGNIN); the page hears it, and the answer, as { signinNonce } and { signed }
async function run({ url, ws = '', forceWs = false, certHash, memory, prefix, simPort, impair = {}, watch = false, back = null, failover = false, arena = false, fireplace = false, looks = false, names = false, chat = false, signin: wantSignin = false }) {
  const imp = createImpair({ ...impair, seed: (Math.random() * 2 ** 32) >>> 0 });
  const i32 = new Int32Array(memory.buffer);
  const u32 = new Uint32Array(memory.buffer);
  const u8 = new Uint8Array(memory.buffer);
  const f32 = new Float32Array(memory.buffer);
  const f64 = new Float64Array(memory.buffer);
  const rd = (a) => Atomics.load(i32, a >> 2);
  Atomics.store(i32, L.CL_SLOT >> 2, -1);

  const quic = typeof WebTransport !== 'undefined';
  if (!quic && !ws) throw new Error('this browser has no WebTransport, and no WebSocket door is named for the relay');
  const t = ws && (forceWs || !quic) ? await openWebSocket(ws) : await openWebTransport(url, certHash);
  self.postMessage({ transport: t.kind });
  const { sw, sr } = t;
  const tHello = epoch();
  const resume = back && !watch ? back.slot : -1;
  await sw.write(W.encodeHello({ maxDatagram: t.maxDatagram, wasmPrefix: prefix, nonce: (Math.random() * 2 ** 32) >>> 0, watch, room: back?.room ?? 0, resume, looks, signin: wantSignin && !watch, avatars: looks, names, badges: names, chat, dress: looks }));
  const head = await sr.read(4);
  if (head[0] === W.T_REJECT) throw Object.assign(new Error(['', 'game.wasm differs from the server\'s: reload', 'the room is full', 'protocol mismatch', 'this relay only has a room to watch', 'nothing to watch yet'][head[1]] || 'rejected'), { reject: true });
  const wb = new Uint8Array(32);
  wb.set(head, 0);
  wb.set(await sr.read(28), 4);
  const welcome = W.decodeWelcome(wb);
  const t0 = epoch();
  // The server's tick: from the welcome (sent mid-tick, half the handshake's
  // round trip ago) until the pings refine it with their fastest round trip.
  let sBase = welcome.serverTick + 0.5 + (t0 - tHello) / 2 / W.TICK_MS, sEpoch = t0, bestRtt = t0 - tHello;
  const serverTick = (now) => sBase + (now - sEpoch) / W.TICK_MS;
  // Inputs for tick t must reach the relay before t closes, a send interval
  // early so a lost datagram's repeat still does: a one-way trip, plus margin.
  let lead = bestRtt / 2 / W.TICK_MS + W.SEND_EVERY + 1;
  const publishPred = (now) => { writeClock(i32, f64, L.CL_PRED, serverTick(now) + lead, now); f32[L.CL_LEAD >> 2] = lead; };
  Atomics.store(i32, L.CL_ROOM >> 2, welcome.roomStart);
  Atomics.store(i32, L.CL_SLOT >> 2, welcome.slot);
  Atomics.store(i32, L.CL_NEXT >> 2, welcome.joinTick);
  writeClock(i32, f64, L.CL_PLAY, welcome.serverTick - 8, t0);
  publishPred(t0);
  simPort.postMessage({ welcome });
  self.postMessage({ welcome });
  // a new session's room: no looks until the relay sends its table; ours goes now and on each change
  u32.fill(0, L.CL_LOOKS >> 2, (L.CL_LOOKS >> 2) + L.NPLAYER);
  u32.fill(0, L.CL_DRESSES >> 2, (L.CL_DRESSES >> 2) + L.NPLAYER);
  u8.fill(0, L.CL_NAMES, L.CL_NAMES + L.NPLAYER * L.NAME_BYTES);
  u32.fill(0, L.CL_AVATARS >> 2, (L.CL_AVATARS >> 2) + L.NPLAYER);
  u32.fill(0, L.CL_BADGES >> 2, (L.CL_BADGES >> 2) + L.NPLAYER);
  let lookSent = -1, dressSent = -1;
  const sendLook = () => {
    const w = rd(L.CL_LOOK) >>> 0, d = rd(L.CL_DRESS) >>> 0;
    if (!looks || welcome.watch || (w === lookSent && d === dressSent)) return;
    lookSent = w;
    dressSent = d;
    sw.write(W.encodeLook(w, d)).catch(() => {});
  };
  sendLook();
  signin = ({ message, signature }) => { sw.write(W.encodeSignin(message, signature)).catch(() => {}); };
  // no line goes until this relay says the session may speak: one from before chat would read the text as messages
  let maySay = false;
  say = (text) => { const line = cleanLine(text); if (maySay && line) sw.write(W.encodeChat(line)).catch(() => {}); };
  // closing the control stream is how the relay hears we left
  let left = false;
  leave = async () => {
    if (left) return;
    left = true;
    try { await sw.close(); } catch { /* gone */ }
    try { t.close(); } catch { /* gone */ }
  };

  // Five pings at join, the countdown's clock sync: the fastest sets the server tick.
  const pings = new Map();
  for (let k = 0; k < 5; k++) setTimeout(() => { pings.set(k, epoch()); sw.write(W.encodePing(k)).catch(() => {}); }, 50 * k);
  const onPong = (m) => {
    const now = epoch();
    const rtt = now - pings.get(m.nonce);
    if (!(rtt < bestRtt)) return;
    bestRtt = rtt;
    sBase = m.serverTick + rtt / 2 / W.TICK_MS;
    sEpoch = now;
    lead = rtt / 2 / W.TICK_MS + W.SEND_EVERY + 1;
    leadCtl = null; // the controller starts again from this, at the next bundle
    publishPred(now);
  };

  // what this worker has seen, for the runs
  const seen = { transport: t.kind, pongs: 0, keys: 0, fills: 0, bundles: 0, repairs: 0, late: 0, rtt: bestRtt, ctlError: '', holes: [], gaps: [] };
  const repairedAt = new Map(); // tick -> repair datagrams that carried it, the last 512 ticks
  const seenTimer = setInterval(() => self.postMessage({ seen: { ...seen, rtt: bestRtt, lead } }), 1000);
  // The control stream: keyframes (unpacked here), the fills after them, pongs.
  const recv = new W.Received();
  const parts = new W.Parts(); // ticks that came in parts, until each is whole
  let report = null; // the newest interval hash, sent on the next 8 datagrams
  simPort.onmessage = (e) => {
    if (e.data.sync) {
      sw.write(W.encodeSync(...e.data.sync)).catch(() => {});
      // for the runs: had this worker heard the tick the sim worker lacks?
      const t = e.data.sync[1];
      seen.holes.push({ tick: t, heard: recv.has(t), newest: recv.newest, repairsForIt: repairedAt.get(t) ?? null });
    }
    if (e.data.report) report = { ...e.data.report, hash: BigInt('0x' + e.data.report.hash), left: 8 };
  };
  (async () => {
    for (;;) {
      const m = await W.readControl(sr);
      if (!m) break;
      if (m.type === W.T_PONG) { seen.pongs++; onPong(m); }
      if (m.type === W.T_LOOK) for (const [p, w] of m.looks) if (p < L.NPLAYER) u32[(L.CL_LOOKS >> 2) + p] = w;
      if (m.type === W.T_DRESS) for (const [p, w] of m.dresses) if (p < L.NPLAYER) u32[(L.CL_DRESSES >> 2) + p] = w;
      if (m.type === W.T_NAMES) for (const [p, n] of m.names) if (p < L.NPLAYER) writeName(u8, p, n);
      if (m.type === W.T_AVATAR) for (const [p, w] of m.avatars) if (p < L.NPLAYER) u32[(L.CL_AVATARS >> 2) + p] = w;
      if (m.type === W.T_BADGE) for (const [p, w] of m.badges) if (p < L.NPLAYER) u32[(L.CL_BADGES >> 2) + p] = w;
      if (m.type === W.T_CHAT) { if (m.kind !== W.CHAT.LINE) maySay = m.kind === W.CHAT.OPEN; self.postMessage({ chat: { kind: m.kind, slot: m.slot, text: m.text } }); }
      if (m.type === W.T_SIGNIN) self.postMessage({ signinNonce: m.nonce });
      if (m.type === W.T_SIGNED) self.postMessage({ signed: { status: m.status, address: m.address } });
      if (m.type === W.T_KEY) {
        seen.keys++;
        Atomics.add(i32, L.CL_RX_STREAM >> 2, 16 + m.packed.length + (m.digests ? 1032 : 0));
        const region = m.raw ? await W.unpackKey(m.packed) : null;
        simPort.postMessage({ key: { tick: m.tick, reason: m.reason, region, interval: m.interval, digests: m.digests } }, region ? [region.buffer] : []);
      }
      if (m.type === W.T_FILL) {
        seen.fills++;
        Atomics.add(i32, L.CL_RX_STREAM >> 2, 16 + m.body.length);
        const ticks = W.decodeFillBody(m.from, m.n, m.body).map((t) => ({ t: t.tick, parts: t.parts }));
        for (const t of ticks) if (recv.add(t.t)) Atomics.add(i32, L.CL_HEARD >> 2, 1);
        simPort.postMessage({ ticks, fill: true });
      }
    }
  })().catch((err) => { seen.ctlError = String(err?.message || err); });

  // Inputs: one word a tick from joinTick on, as the predicted clock passes it.
  const words = new Map();
  let nextTick = welcome.joinTick;
  let lastSent = nextTick;
  // the input slots sampled into one word a tick (client/input.mjs)
  const sample = sampler({ memory, roomStart: welcome.roomStart, arena, fireplace });
  let inAck = 0, lastBundleT = -1, seq = 0;
  // the relay's count of this session's words it closed without (a u8 that wraps), as the last bundle had it
  let lateSeen = 0;
  const dw = t.dw;
  const send = () => {
    const first = Math.max(inAck, lastBundleT, welcome.joinTick - 1) + 1;
    const from = Math.max(first, nextTick - W.MAX_INPUTS);
    const list = [];
    for (let t = from; t < nextTick; t++) list.push(words.get(t));
    for (const t of words.keys()) if (t < from - 8) words.delete(t); else break;
    if (!list.length) return;
    const r = report?.left > 0 ? report : null;
    if (r) r.left--;
    const buf = W.encodeInput({ seq: seq++, firstTick: from, ...recv.ack(), words: list, report: r });
    Atomics.add(i32, L.CL_TX >> 2, buf.length);
    imp.send(() => dw.write(buf).catch(() => {}));
  };
  let lastTimer = epoch();
  let heardAt = epoch();
  // a spectator's datagrams: only its acks and the newest hash, every second tick
  const sendWatch = () => {
    const r = report?.left > 0 ? report : null;
    if (r) r.left--;
    const buf = W.encodeInput({ seq: seq++, firstTick: 0, ...recv.ack(), words: [], report: r });
    Atomics.add(i32, L.CL_TX >> 2, buf.length);
    imp.send(() => dw.write(buf).catch(() => {}));
  };
  const timer = setInterval(() => {
    const now = epoch();
    // how late this 4 ms timer runs: a starved worker samples, sends and acks late
    if (now - lastTimer > 50) seen.gaps.push(Math.round(now - lastTimer));
    lastTimer = now;
    if (now - heardAt > (failover ? SILENT_MS : GONE_MS)) { try { t.close(); } catch { /* gone */ } }
    sendLook();
    if (welcome.watch) {
      const t = Math.floor(serverTick(now));
      if (t - lastSent >= W.SEND_EVERY) { lastSent = t; sendWatch(); }
      return;
    }
    const predicted = Math.floor(serverTick(now) + lead);
    if (nextTick > predicted) return;
    while (nextTick <= predicted) {
      const w = sample(nextTick);
      words.set(nextTick, w);
      u32[(L.CL_WORDS >> 2) + (nextTick & 255)] = w;
      nextTick++;
    }
    Atomics.store(i32, L.CL_NEXT >> 2, nextTick);
    if (nextTick - lastSent >= W.SEND_EVERY) { lastSent = nextTick; send(); }
  }, W.TICK_MS / 2);

  // First arrivals: how many ticks after it closed each tick reached us, the last 256.
  const offsets = new Float64Array(256);
  let nOff = 0;
  let play = { base: welcome.serverTick - 8, epoch: t0, rate: 1 };
  let leadCtl = null; // the lead's controller, from the first bundle on
  const arrived = (t, now) => { offsets[nOff++ & 255] = serverTick(now) - (t + 1); };
  const steer = (now) => {
    const n = Math.min(nOff, 256);
    if (!n) return;
    const off = Array.from(offsets.subarray(0, n));
    const early = Math.min(...off);
    const jitter = pct(off, 0.95) - early;
    const delay = L.PLAY_BASE + jitter;
    const target = serverTick(now) - early - delay;
    const at = play.base + (now - play.epoch) * play.rate / W.TICK_MS;
    const err = target - at;
    // a large error (the first arrivals, a stall) snaps; otherwise re-centre within 3%
    play = Math.abs(err) > 16 || n < 16 ? { base: target, epoch: now, rate: 1 } : { base: at, epoch: now, rate: 1 + Math.max(-0.03, Math.min(0.03, err / 16)) };
    writeClock(i32, f64, L.CL_PLAY, play.base, play.epoch, play.rate);
    f32[L.CL_DELAY >> 2] = early + delay;
    f32[L.CL_JITTER >> 2] = jitter;
  };

  for await (const buf of t.datagrams) imp.recv(() => onDatagram(buf));
  clearInterval(timer);
  clearInterval(seenTimer);
  return { slot: welcome.slot, room: welcome.roomStart };

  function onDatagram(buf) {
    const now = epoch();
    heardAt = now;
    const d = W.decodeTicks(buf);
    if (!d) return;
    Atomics.add(i32, (d.type === W.T_REPAIR ? L.CL_RX_REPAIR : L.CL_RX_BUNDLE) >> 2, buf.length);
    const ticks = [];
    let newestHere = -1;
    for (const e of d.entries) {
      newestHere = Math.max(newestHere, e.tick);
      if (d.type === W.T_REPAIR) repairedAt.set(e.tick, (repairedAt.get(e.tick) || 0) + 1);
      if (e.tick < welcome.roomStart || recv.has(e.tick)) continue;
      const whole = parts.add(e);
      if (!whole || !recv.add(e.tick)) continue;
      arrived(e.tick, now);
      Atomics.add(i32, L.CL_HEARD >> 2, 1);
      ticks.push({ t: e.tick, parts: whole });
    }
    parts.forget(recv.newest - 512);
    if (d.type === W.T_REPAIR) {
      for (const t of repairedAt.keys()) if (t < recv.newest - 512) repairedAt.delete(t);
      seen.repairs++;
      if (ticks.length) { simPort.postMessage({ ticks }); Atomics.add(i32, L.CL_REPAIRS >> 2, ticks.length); }
      return;
    }
    seen.bundles++;
    if (ticks.length) simPort.postMessage({ ticks });
    steer(now);
    // a bundle that needed several datagrams stamps the same trailer on each: take it once, with its newest tick
    if (newestHere <= lastBundleT) return;
    const b = d.trailer;
    const since = lastBundleT;
    lastBundleT = newestHere;
    inAck = Math.max(inAck, b.inAck);
    const late = (b.late - lateSeen) & 255;
    lateSeen = b.late;
    // some word since the last bundle was the relay's repeat: an arena frame over it was dropped, and goes again
    if (late) { seen.late += late; Atomics.add(i32, L.CL_LATE >> 2, late); sample.lost(Math.max(since + 1, welcome.joinTick), newestHere); }
    // The lead: the relay's slack (how early our words land) toward its own
    // jitter plus a send interval, down 2% slow at most, up fast when words
    // land late (client/lead.mjs). The pings' lead seeds it on the first bundle.
    leadCtl ||= new Lead(lead);
    lead = leadCtl.update(b.slack, newestHere, serverTick(now));
    seen.raises = leadCtl.raises;
    seen.givenBack = leadCtl.givenBack;
    publishPred(now);
    f32[L.CL_PING >> 2] = b.slack;
  }
}
