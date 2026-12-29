#!/usr/bin/env node
// Is the build elo.json names the one players get? Elo Pros reads the `web`
// block .github/workflows/web.yml writes, checks every file in the zip and
// swaps the game's page over to it, or refuses it and leaves the last build it
// took where it was. GET /api/web/<game> says which: `wanted` the block it
// read, `live` the build it serves, `last` how its last try went. This waits
// for the answer and fails with the store's reason: refusals nobody saw left
// Fireplace's page two months behind its repo.
//   node tools/live.mjs [--wait 300] [--store https://elopros.com]
// Exit 0: live, or nothing to wait for (a copy the store hasn't read this
// block from, as one not listed yet; the store out of reach), said as a
// warning. Exit 1: refused, taken down, or read and not live when the wait is over.
import { readFileSync } from 'node:fs';
import { isMain } from './main.mjs';

const UNREAD_S = 30; // the store reads elo.json as it is asked to, so a block it hasn't read by then it isn't going to
const AGAIN_S = 20; // how often it is asked to try again; it takes one try a minute

// What the store's row says of the build whose zip is sha: live, down, refused, reading (read, no verdict) or unread.
// `last` doesn't say which build it was about, so a refusal counts only once it is newer than `before`, the one there at the start.
export function verdict(row, sha, before) {
  if (row.live?.sha256 === sha) return 'live';
  if (row.blocked) return 'down';
  if (row.wanted?.sha256 !== sha) return 'unread';
  return row.last?.ok === false && row.last.at !== before ? 'refused' : 'reading';
}

export async function waitLive({ store, game, sha, waitS = 300, unreadS = UNREAD_S, againS = AGAIN_S, everyMs = 4000 }) {
  const at = `${store}/api/web/${encodeURIComponent(game)}`;
  const ask = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const t0 = Date.now();
  const past = (s) => Date.now() - t0 > s * 1000;
  let row = null, before, v = 'away', again = 0;
  for (;;) {
    const got = await ask(at);
    if (got) {
      if (!row) before = got.last?.at;
      row = got;
      v = verdict(row, sha, before);
    }
    const still = row?.live ? `; players still get the build of ${new Date(row.live.at * 1000).toISOString().slice(0, 10)}` : '';
    if (v === 'live') return { ok: true, say: `live at ${row.live.url}` };
    if (v === 'down') return { ok: false, say: `the store has taken this game's page down: ${row.blocked.why}` };
    if (v === 'refused') return { ok: false, say: `the store refused this build: ${row.last.why}${still}` };
    if (v === 'unread' && past(unreadS)) return { ok: true, warn: true, say: `the store hasn't read this build from elo.json${still}; a game that isn't listed on Elo Pros yet waits here` };
    if (past(waitS)) {
      if (v === 'away') return { ok: true, warn: true, say: 'the store is out of reach, so whether this build is live is not known' };
      return { ok: false, say: `the store read this build and has not taken it in ${waitS} s${row.last?.why ? ` (its last try: ${row.last.why})` : ''}${still}` };
    }
    // a build refused before this began, or for a reason of the store's own (its disk, its scan), gets another try
    if (v === 'reading' && Date.now() - again > againS * 1000) { again = Date.now(); await ask(`${at}/build`, { method: 'POST' }); } else await new Promise((ok) => setTimeout(ok, everyMs));
  }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const elo = JSON.parse(readFileSync('elo.json', 'utf8'));
  if (!elo.web?.sha256) { console.log('elo.json names no build'); process.exit(0); }
  const v = await waitLive({ store: opt('store', 'https://elopros.com'), game: elo.game, sha: elo.web.sha256, waitS: Number(opt('wait', 300)) });
  console.log(v.ok && !v.warn ? v.say : `::${v.ok ? 'warning' : 'error'}::${v.say}`);
  process.exit(v.ok ? 0 : 1);
}
