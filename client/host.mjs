// What a page's games share: the sim's wasm and one shared memory, the net
// worker (the session, the clocks, the input words) and the sim worker (the
// confirmed world), the main thread's own instance for the prediction, the
// sound, the chat, and one GPU device for every renderer the page has. A game's
// frontend (client/<game>-game.mjs) mounts on a host and draws from it; a
// page with one game (party.html, arena.html) mounts one and keeps it, and
// Fireplace mounts each game as the room moves into it.
//   q: the page's query (?url=, ?hash=, ?ws=1 the relay's WebSocket door whatever the browser has, ?impair=, ?threads=, ?music=0, ?replay=<url>: a
//      replay file (net/replay.mjs) in the net worker's place, as a spectator)
// With no relay to join (client/kit.mjs relayFor: ?local=1, or none set and no
// room from the kit's pool, ?room= an invite's) the room is local
// (client/local.mjs): this page's player and ?bots= AI players (7 by default),
// on ?seed=, or ?mg=k (a party room playing only minigame k) or ?mode=k (an
// arena or flight room in mode k). A pool's room that won't let the page in before its
// welcome gives way to the local room too, kit.mjs's room.why saying why.
// A page that isn't cross-origin isolated can't share its memory with a
// worker: both workers' scripts run in the page then (client/inpage.mjs;
// ?inpage=1 has them there anyway), on a plain memory, one thread in all.
import * as L from '../src/layout.mjs';
import { View } from '../src/view.mjs';
import { wasmPrefix } from '../net/wire.mjs';
import { loadMap } from '../harness/core.mjs';
import { createSound } from './sound.mjs';
import { slotLabel } from './looks.mjs';
import { parseImpair } from '../net/impair.js';
import { relayFor, wsForced, room, mapUrl } from './kit.mjs';
import { forcedSeed } from '../src/arena-view.mjs';
import { savedLook, wearable, guestLook } from './looks.mjs';
import { savedDress, wearableDress } from './dress.mjs';
import { guestAvatar } from './avatar.mjs';
import { loadTally } from './achievements.mjs';
import { loadPurse, openSet } from './purse.mjs';
import { createChat } from './chat.mjs';
import { touchWanted } from './touch.mjs';
import { inPageWorker, unshared } from './inpage.mjs';

export const epoch = () => performance.timeOrigin + performance.now();

// A canvas's size: the window's own resolution (up to `max`), at scale of it (client/mobile.mjs's, for a slow
// phone), or ?res=WxH.
export function fitSize(q, max = [1600, 1000], scale = 1) {
  if (q.has('res')) return q.get('res').split('x').map(Number);
  const dpr = Math.min(devicePixelRatio || 1, 2) * scale;
  const w = innerWidth * dpr, h = innerHeight * dpr;
  const k = Math.min(1, max[0] / w, max[1] / h);
  return [Math.max(320, Math.round(w * k)), Math.max(200, Math.round(h * k))];
}

// wasm: the sim's URL; watch: a spectator; arena: the arena's input words; fireplace: whichever the game on now reads
// kind names the game for a local room when wasm's URL doesn't (a studio build's blob:)
export async function createHost({ wasm, q = new URLSearchParams(location.search), watch = false, arena = false, fireplace = false, connect = true, kind = '' }) {
  // ../coi.js reloads the page once its service worker isolates it: wait for that, unless it gives up
  while (!crossOriginIsolated && globalThis.coi?.reloading) await new Promise((ok) => setTimeout(ok, 100));
  const shared = crossOriginIsolated && q.get('inpage') !== '1';
  const bytes = await (await fetch(wasm)).arrayBuffer();
  const module = await WebAssembly.compile(shared ? bytes : unshared(bytes));
  // ?map=<url>: a map from outside the build (tools/map-compile.mjs packMap:
  // the map editor's play button, net/play.mjs --map), or ?map=<name>, one the
  // site publishes (client/kit.mjs mapUrl), laid in the shared memory before
  // the sim starts; the hello's hash names it, so a room on another map turns
  // the page away
  const map = q.get('map') ? new Uint8Array(await (await fetch(mapUrl(q.get('map')))).arrayBuffer()) : null;
  const prefix = await wasmPrefix(bytes, map);
  const memory = new WebAssembly.Memory({ initial: L.PAGES, maximum: L.PAGES, shared });
  const i32 = new Int32Array(memory.buffer);
  const h = {
    q, watch, module, bytes, map, prefix, memory, shared,
    u8: new Uint8Array(memory.buffer), i32, u32: new Uint32Array(memory.buffer), f32: new Float32Array(memory.buffer), f64: new Float64Array(memory.buffer),
    view: new View(memory.buffer), pview: new View(memory.buffer, L.PRED_D),
    set: (a, v) => Atomics.store(i32, a >> 2, v),
    get: (a) => Atomics.load(i32, a >> 2),
    press: (a) => Atomics.add(i32, a >> 2, 1),
    error: '', welcome: null, hashes: [], keys: [], desyncs: [],
    sound: createSound({ music: q.get('music') !== '0' }),
    device: null,
    renderers: new Map(), // a frontend's renderer (the promise of it: h.renderer below), kept for when it mounts again
    connected: false,
    transport: '', // how the session reaches its relay, once it does: 'webtransport', or 'websocket' (a browser without the first, or ?ws=1)
    // the relay's sign-in (net/elo.mjs): the nonce it handed this session, and its answer to the last one
    signin: { nonce: '', status: 0, address: '' },
  };
  h.set(L.CL_SLOT, -1);
  h.set(L.CL_PITCH, 512);
  // this player's look, as this browser keeps it (Fireplace's TV picks it; ?look=<word> for this visit), worn on every page; what it has neither earned nor bought comes off
  h.set(L.CL_LOOK, watch ? 0 : q.has('look') ? Number(q.get('look')) >>> 0 : wearable(savedLook(), openSet(loadTally(), loadPurse())));
  // the dress word (client/dress.mjs: a worn face, a shirt's print, a back item), kept and worn like the look; ?dress=<word> for this visit
  h.set(L.CL_DRESS, watch ? 0 : q.has('dress') ? Number(q.get('dress')) >>> 0 : wearableDress(savedDress(), openSet(loadTally(), loadPurse())));
  h.dress = (p) => (p < 0 || p >= L.NPLAYER ? 0 : p === h.get(L.CL_SLOT) ? h.get(L.CL_DRESS) : h.u32[(L.CL_DRESSES >> 2) + p]) >>> 0;
  // a slot's look word (client/looks.mjs): this player's own as picked, the rest as the relay sent them
  h.look = (p) => (p === h.get(L.CL_SLOT) ? h.get(L.CL_LOOK) : h.u32[(L.CL_LOOKS >> 2) + p]) >>> 0;
  // what a label calls a slot: the name its wallet goes by on Elo Pros, as the relay sent it, or P<n>
  h.label = (p) => slotLabel(h.u8, p);
  // a slot's Elo Pros avatar (client/avatar.mjs) as the relay sent it once it signed in; ?avatar=<word> wears one on this page
  const myAvatar = q.has('avatar') ? Number(q.get('avatar')) >>> 0 : 0;
  h.avatar = (p) => (p < 0 || p >= L.NPLAYER ? 0 : p === h.get(L.CL_SLOT) && myAvatar ? myAvatar : h.u32[(L.CL_AVATARS >> 2) + p] >>> 0);
  // a slot's badges as the relay sent them, what it read off the wallet's items (net/wire.mjs BADGE_*)
  h.badges = (p) => (p < 0 || p >= L.NPLAYER ? 0 : h.u32[(L.CL_BADGES >> 2) + p] >>> 0);
  // chat (client/chat.mjs): the log and the input, the same on every page. A relay's room has it once the relay
  // says so; a local room or a replay never does. A frontend that draws bubbles asks h.chat.bubbles() each frame.
  h.chat = createChat({ q, label: h.label, me: () => h.get(L.CL_SLOT), live: (p) => h.view.player(p).live,
    send: (text) => { if (h.net && h.local === false && !q.get('replay')) h.net.postMessage({ say: text }); } });
  // a replay keeps no looks (the relay never records them): with ?guests=1 every
  // seat is dressed as a local room's AI players are, from its slot (the film's "guests")
  if (q.get('replay') && q.get('guests') === '1') {
    for (let p = 0; p < L.NPLAYER; p++) { h.u32[(L.CL_LOOKS >> 2) + p] = guestLook(p); h.u32[(L.CL_AVATARS >> 2) + p] = guestAvatar(p); }
  }
  // the prediction's own instance: it writes only PRED
  h.px = (await WebAssembly.instantiate(module, { env: { mem: memory } })).exports;
  if (map) loadMap(h.px, h.u8, map);
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU is not available in this browser');
  h.device = await adapter.requestDevice();
  h.device.lost.then((info) => { h.error = `GPU device lost (${info.reason}): ${info.message}`; console.error(h.error, performance.now()); });
  // A frontend's renderer, made once a page and the host's from then on: by
  // the frontend's first mount, or ahead of it by its warm() (Fireplace, for
  // the game after this one, so its pipelines are compiled before the room
  // gets there). Nothing else is made ahead: one warmed and never mounted is
  // only this, and the host keeps it as it keeps one whose frontend unmounted.
  h.renderer = (key, make) => once(h.renderers, key, make);

  // the session: connect() opens it (a page may show something first)
  h.connect = async () => {
    if (h.connected) return;
    h.connected = true;
    const replay = q.get('replay');
    let relay = null;
    try { relay = replay ? null : await relayFor(q, { wasm, bytes, map }); } catch (e) { h.error = e.message; throw e; }
    const cores = navigator.hardwareConcurrency || 4;
    const threads = shared ? Number(q.get('threads') || (cores >= 8 ? 2 : 1)) : 1;
    const worker = (file) => { const url = new URL(file, import.meta.url); return shared ? new Worker(url, { type: 'module' }) : inPageWorker(url); };
    const open = (relay) => {
      h.local = !replay && !relay;
      const ch = new MessageChannel();
      h.net = worker(replay ? './replay.mjs' : relay ? './net.mjs' : './local.mjs');
      h.sim = worker('./sim.mjs');
      h.net.onmessage = (e) => {
        // a pool's room that turns this page away, or can't be reached (UDP blocked, say), before it is in: the local room instead
        const m = e.data;
        if (m.error && relay?.pool && !h.welcome) { local(m.error.split('\n')[0], m.reject); return; }
        if (m.error) h.error = m.error.split('\n')[0];
        if (m.reject) h.refused = true;
        if (m.error || m.closed) { ended = true; rejoin(); }
        // a new session (a failover's and a rejoin's included) is signed in to nothing yet
        if (m.welcome) { h.welcome = m.welcome; ended = false; tries = 0; Object.assign(h.signin, { nonce: '', status: 0, address: '' }); h.chat.reset(); }
        if (m.chat) h.chat.heard(m.chat);
        if (m.transport) h.transport = m.transport;
        if (m.replay) h.replay = m.replay;
        if (m.signinNonce) h.signin.nonce = m.signinNonce;
        if (m.signed) Object.assign(h.signin, m.signed);
      };
      h.sim.onmessage = (e) => {
        const m = e.data;
        if (m.error) h.error = m.error.split('\n')[0];
        if (m.hashes) h.hashes.push(...m.hashes);
        if (m.key) h.keys.push({ ...m.key, at: performance.now() });
        if (m.desync) h.desyncs.push(m.desync);
      };
      for (const w of [h.net, h.sim]) w.onerror = (e) => { h.error = String(e.message || e); e.preventDefault?.(); };
      if (replay) h.net.postMessage({ replay: new URL(replay, location.href).href, memory, prefix, simPort: ch.port1 }, [ch.port1]);
      else if (relay) {
        const certHash = relay.hash ? Uint8Array.from(atob(relay.hash), (c) => c.charCodeAt(0)) : null;
        h.net.postMessage({ url: relay.url, ws: relay.ws, forceWs: relay.forceWs || wsForced(q), certHash, memory, prefix, simPort: ch.port1, impair: parseImpair(q.get('impair')), watch, arena, fireplace, looks: true, names: true, chat: true, signin: fireplace }, [ch.port1]);
      } else h.net.postMessage({ local: localRoom(q, wasm, { arena, fireplace, kind }), memory, prefix, simPort: ch.port1, watch, arena, fireplace }, [ch.port1]);
      h.sim.postMessage({ module, memory, netPort: ch.port2, threads }, [ch.port2]);
    };
    const local = (why, reject) => {
      h.net.terminate();
      h.sim.terminate();
      Object.assign(room, { id: '', invite: '', why: (!reject && relay.away) || `the online room didn't let this page in (${why})` });
      h.set(L.CL_STATE, 0);
      open(null);
    };
    // A session the relay let in can end under the page: a phone's page out of view goes quiet and the relay lets
    // its slot go 2 s on (net/relay.ts SILENT_MS), and so does a network that drops. Once the page is in view it
    // joins again, a new player on the same relay: both workers made afresh, the world from the join's keyframe,
    // tried again less often each time it fails. A refusal (the room full, another build) stays as it is.
    // (ended: the net worker said its session is over; CL_STATE can't say, the sim worker writes it as it steps)
    let tries = 0, waiting = 0, gone = false, ended = false;
    function rejoin() {
      if (!relay || replay || h.local || h.refused || gone || waiting || document.hidden || !h.welcome || !ended) return;
      waiting = setTimeout(() => {
        waiting = 0;
        if (gone || document.hidden || !ended) return;
        tries++;
        h.net.terminate();
        h.sim.terminate();
        h.error = '';
        h.set(L.CL_STATE, 0);
        open(relay);
      }, Math.min(8000, 400 * 2 ** Math.min(tries, 4)));
    }
    document.addEventListener('visibilitychange', () => {
      rejoin();
      // a local room on a phone is held still while its page is out of view (client/local.mjs pause)
      if (h.local && touchWanted(q)) h.net.postMessage({ pause: document.hidden });
    });
    open(relay);
    addEventListener('pagehide', () => { gone = true; h.net.postMessage({ leave: true }); });
    addEventListener('pageshow', (e) => { if (e.persisted) { gone = false; rejoin(); } });
  };
  // Sign in with the player's wallet through the Elo Pros web SDK (window.Elo),
  // on the nonce the relay handed out; the relay checks it and answers.
  h.signIn = async (Elo) => {
    if (!h.signin.nonce) throw new Error('the relay has not offered a sign-in');
    const { message, signature } = await Elo.signIn({ nonce: h.signin.nonce });
    h.net.postMessage({ signedMessage: { message, signature } });
  };
  if (connect) await h.connect();
  return h;
}

// A local room's AI players (their brain by the page's game) and its seed.
function localRoom(q, wasm, { arena, fireplace, kind: named = '' }) {
  const kind = named || (fireplace ? 'fireplace' : /\/flight\//.test(wasm) ? 'flight' : arena ? 'arena' : /\/party\//.test(wasm) ? 'party' : '');
  const rand = crypto.getRandomValues(new Uint32Array(1))[0];
  const seed = q.has('seed') ? Number(q.get('seed')) >>> 0
    : q.has('mg') && kind === 'party' ? ((0xa7 << 24) | ((Number(q.get('mg')) & 0xff) << 16) | (rand & 0xffff)) >>> 0
      : q.has('mode') && (kind === 'arena' || kind === 'flight') ? forcedSeed(Number(q.get('mode')), rand) : undefined;
  // a studio build's edited constants (client/party.mjs checks them), for the AI balls' sense of the stage
  const consts = kind === 'party' && q.get('consts') && q.has('mg') ? { mg: Number(q.get('mg')), url: q.get('consts') } : null;
  return { kind, bots: q.has('bots') ? Number(q.get('bots')) : 7, seed, consts };
}

// The prediction for slot: the newest confirmed tick plus every input sampled
// since, then the tick in progress with live() as the word for it, stepped on
// the copy. A copy the sim worker stepped under is made again. Returns the
// ticks predicted, or -1 for none.
export function predict(h, slot, live) {
  const { get, i32, u32, view, px } = h;
  const room = get(L.CL_ROOM);
  for (let tries = 0; tries < 4; tries++) {
    const t = performance.now();
    let s0;
    while (((s0 = Atomics.load(i32, L.CL_SEQ >> 2)) & 1) && performance.now() - t < 2);
    if (s0 & 1) return -1;
    const from = room + view.tick;
    const n = get(L.CL_NEXT) - from;
    if (n < 0 || n > 200) return -1;
    for (let i = 0; i < n; i++) u32[(L.PWORDS >> 2) + i] = u32[(L.CL_WORDS >> 2) + ((from + i) & 255)];
    u32[(L.PWORDS >> 2) + n] = live();
    px.predict(slot, n + 1);
    if (Atomics.load(i32, L.CL_SEQ >> 2) === s0) return n + 1;
  }
  return -1;
}

// What the netcode did to this page, for the gates: its words the relay
// closed without, the confirmed world's freezes and the ms they lasted, and
// the prediction's corrections (client/host.mjs corrector) past 10 cm.
export function netStats(h) {
  const c = h.corrections || { n: 0, big: 0, max: 0 };
  return { late: h.get(L.CL_LATE) >>> 0, freezes: h.get(L.CL_FREEZES) >>> 0, frozenMs: h.get(L.CL_FROZEN) >>> 0, corrections: c.n, bigCorrections: c.big, maxCorrection: Number(c.max.toFixed(3)) };
}

// For the gates, in the arena and Dogfight: whether the view lag the confirmed
// world holds for this page's fighter is one its frames sent in the last 3 s
// (CL_LAGSENT). A frame some of whose words the relay closed without, the
// last word repeated in their place, could decode to a lag never sent.
export function lagCheck(h) {
  const sent = []; // [ms, lag]: each value CL_LAGSENT took, the one in effect 3 s ago the oldest kept
  const c = { frames: 0, wrong: 0, episodes: 0, worst: 0 };
  let matched = false, was = false;
  c.update = (me, now) => {
    const v = h.get(L.CL_LAGSENT);
    if (!sent.length || sent.at(-1)[1] !== v) sent.push([now, v]);
    while (sent.length > 1 && sent[1][0] < now - 3000) sent.shift();
    if (!me?.live) { was = false; return; }
    const ok = sent.some(([, l]) => l === me.lag);
    matched ||= ok;
    if (!matched) return;
    c.frames++;
    if (!ok) { c.wrong++; if (!was) c.episodes++; c.worst = Math.max(c.worst, Math.abs(me.lag - v)); }
    was = !ok;
  };
  c.stats = () => ({ frames: c.frames, wrong: c.wrong, episodes: c.episodes, worst: c.worst });
  return c;
}

// Corrections ease in: where this rebuild puts the newest tick the last one
// also predicted, against where that one put it, goes into a render-only
// offset that decays over 100 ms. A jump past 4 m (a respawn) snaps. Each
// one past 10 cm is counted on the host (netStats), and past 50 cm as big.
export function corrector(h) {
  const { u32, f32 } = h;
  let track = new Map();
  const c = { off: [0, 0, 0] };
  const seen = h.corrections ||= { n: 0, big: 0, max: 0 };
  c.update = (n, ms) => {
    const now = new Map();
    for (let i = 0; i < n; i++) { const o = (L.PTRACK >> 2) + 4 * i; now.set(u32[o + 3], [f32[o], f32[o + 1], f32[o + 2]]); }
    let t = -1;
    for (const k of now.keys()) if (track.has(k) && k > t) t = k;
    if (t >= 0) {
      const a = track.get(t), b = now.get(t);
      const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const m = Math.hypot(...d);
      if (m > 4) c.off = [0, 0, 0];
      else {
        c.off = c.off.map((v, k) => v + d[k]);
        if (m > 0.1) { seen.n++; if (m > 0.5) seen.big++; seen.max = Math.max(seen.max, m); }
      }
    }
    if (n) track = now;
    const f = Math.exp(-ms / 100);
    c.off = c.off.map((v) => v * f);
  };
  return c;
}

// The camera on a ball you're watching, not driving (you're out, or a
// spectator): an AI ball's word turns to any of 16 headings in a tick, so the
// camera's heading eases round to the watched ball's, at most TURN_RATE
// radians a second; a cut to another ball pans there over a quarter second
// rather than jumping, and so does the first one after your own goes out.
// update() returns where to put the focus and the yaw.
export function follower() {
  const TURN_RATE = 3;
  const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  let who = -1, yaw = 0, off = [0, 0, 0], shown = null;
  return {
    // your own ball, as the camera has it: where the next one watched pans from
    drive(at, face) { who = -1; yaw = face; off = [0, 0, 0]; shown = at; },
    // slot: the ball watched; at: where it's drawn; face: its heading, radians; ms: since the last frame
    update(slot, at, face, ms) {
      if (slot !== who) {
        // a cut keeps the heading and pans from the last ball shown; with none, square behind this one
        if (shown) off = [0, 1, 2].map((k) => shown[k] - at[k]);
        else yaw = face;
        if (!shown || Math.hypot(...off) > 120) off = [0, 0, 0];
        who = slot;
      }
      const d = wrap(face - yaw) * (1 - Math.exp(-ms / 450));
      const cap = TURN_RATE * ms / 1000;
      yaw = wrap(yaw + Math.max(-cap, Math.min(cap, d)));
      const f = Math.exp(-ms / 250);
      off = off.map((v) => v * f);
      shown = [0, 1, 2].map((k) => at[k] + off[k]);
      return { at: shown, yaw };
    },
    // nobody to show (the stage's overview): the next ball starts square behind it
    reset() { who = -1; shown = null; },
  };
}

// A PNG (base64) of a renderer's next frame, read back from the GPU (headless browsers can't composite WebGPU).
export async function capturePng(renderer, u8, s, scale = 1) {
  const { width, height, rgba } = await renderer.capture(u8, s);
  const small = new OffscreenCanvas(width, height);
  small.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  const big = new OffscreenCanvas(width * scale, height * scale);
  const g = big.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, 0, width * scale, height * scale);
  const out = new Uint8Array(await (await big.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let bin = '';
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return btoa(bin);
}

// kept[key], made by make() the first time it is asked for and kept as its
// promise: whoever asks while it is still being made waits for the same one.
// One that failed is forgotten, so the next to ask makes it again and hears why.
export function once(kept, key, make) {
  let r = kept.get(key);
  if (!r) {
    r = make();
    kept.set(key, r);
    r.catch(() => { if (kept.get(key) === r) kept.delete(key); });
  }
  return r;
}

// Listeners that go when the frontend does: on(target, type, fn, opts).
export function listeners() {
  const ac = new AbortController();
  const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
  return { on, off: () => ac.abort() };
}
