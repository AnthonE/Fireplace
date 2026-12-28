// Fireplace as a Discord activity: the page in a frame inside Discord, served
// by net/discord.mjs through Discord's proxy (docs/discord.md). Discord opens
// it with ?instance_id=, the same for everyone in the voice channel who joined,
// and ?frame_id=, and talks to it with postMessage: [op, data], the protocol
// of Discord's Embedded App SDK 2.5.0, of which this is the little the page
// needs. No sign-in and no scopes: nothing here says who the player is.
//   The proxy lets the page reach its own host and nothing else, by https and
// wss, so the room is the relay's WebSocket door at ws/<instance>, which
// net/discord.mjs opens on a relay of that instance's own (activityRoom).
const HANDSHAKE = 0, FRAME = 1;
const ORIGINS = ['discord.com', 'ptb.discord.com', 'canary.discord.com', 'discordapp.com', 'ptb.discordapp.com', 'canary.discordapp.com'].map((h) => `https://${h}`);
const STAND_IN = /^http:\/\/discord\.localhost(:\d+)?$/; // net/run-discord.mjs's, for a page on this machine alone
const isDiscord = (origin) => ORIGINS.includes(origin) || (location.hostname.endsWith('.localhost') && STAND_IN.test(origin));
const LANDSCAPE = 3; // OrientationLockState

export const inDiscord = (q) => q.has('frame_id') && q.has('instance_id');

// where net/discord.mjs is reached outside Discord, as it wrote it into the page ('' elsewhere)
const home = () => document.querySelector('meta[name="fireplace-home"]')?.content || '';
const site = () => new URL('..', import.meta.url);
const doorAt = (base, instance) => { const u = new URL(`ws/${encodeURIComponent(instance)}`, base); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; return u.href; };

// The instance's room, as client/kit.mjs relayFor answers it: only ever by the
// WebSocket door, though Discord's Chromium has WebTransport. away: what the
// page says where the server gave it none (its rooms all taken, usually).
export const activityRoom = (q) => ({ url: site().href, hash: '', ws: doorAt(site(), q.get('instance_id')), forceWs: true, pool: true, away: 'no room is free for this call just now, so nobody else is here' });

// The same room from an ordinary browser tab, for a Discord that can't draw the
// page (no WebGPU); '' if the page doesn't know its own address outside.
export function outsideLink(q) {
  if (!home()) return '';
  const u = new URL('client/fireplace.html', home());
  u.searchParams.set('url', home());
  u.searchParams.set('ws', doorAt(home(), q.get('instance_id')));
  return u.href;
}

// The handshake, sent at once: Discord takes a page that never sends one as
// broken. command(cmd, args) waits for READY, then for Discord's answer, and
// throws its error. The app's id is its proxy host's first label.
export function openDiscord(q) {
  const parent = window.parent.opener ?? window.parent; // a popped-out activity's frame talks to the window that opened it
  const waiting = new Map(); // nonce -> its command's promise
  let origin = '', ready;
  const isReady = new Promise((ok) => { ready = ok; });
  addEventListener('message', (e) => {
    if (!isDiscord(e.origin) || !Array.isArray(e.data) || e.data[0] !== FRAME) return;
    const m = e.data[1] || {};
    if (m.cmd === 'DISPATCH') { if (m.evt === 'READY') { origin = e.origin; ready(); } return; }
    const w = waiting.get(m.nonce);
    if (!w) return;
    waiting.delete(m.nonce);
    if (m.evt === 'ERROR') w.no(new Error(m.data?.message || `Discord refused ${m.cmd}`)); else w.ok(m.data);
  });
  // to any origin: which Discord this is comes with its answer, and there is nothing here to keep from another
  parent.postMessage([HANDSHAKE, { v: 1, encoding: 'json', client_id: location.hostname.split('.')[0], frame_id: q.get('frame_id') }], '*');
  const command = async (cmd, args) => {
    await isReady;
    const nonce = crypto.randomUUID();
    return new Promise((ok, no) => { waiting.set(nonce, { ok, no }); parent.postMessage([FRAME, { cmd, args, nonce }], origin); });
  };
  // a phone's Discord holds the page sideways, as the games are drawn
  if (q.get('platform') === 'mobile') command('SET_ORIENTATION_LOCK_STATE', { lock_state: LANDSCAPE }).catch(() => {});
  return {
    ready: isReady, command,
    openLink: (url) => command('OPEN_EXTERNAL_LINK', { url }),
    // Discord's own dialog, where its hardware acceleration is off (which leaves the page no GPU)
    askForGpu: () => (q.get('platform') === 'desktop' ? command('ENCOURAGE_HW_ACCELERATION').catch(() => {}) : null),
  };
}

// The page can't start here (no WebGPU, say): why, and the way to the same room in a browser.
export function cantPlay(q, discord, note, why) {
  discord.askForGpu();
  const link = outsideLink(q);
  note.replaceChildren(Object.assign(document.createElement('div'), { textContent: why }));
  if (!link) return;
  const b = Object.assign(document.createElement('button'), { id: 'outside', type: 'button', textContent: 'play in your browser' });
  b.addEventListener('click', () => discord.openLink(link).catch(() => window.open(link, '_blank', 'noopener')));
  note.firstChild.append(document.createElement('br'), document.createElement('br'), b);
}
