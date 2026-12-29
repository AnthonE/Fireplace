// The static site as Elo Pros takes it (tools/site.mjs, .github/workflows/web.yml):
// every file a kind its web builds may hold, and whether a build went live (tools/live.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { buildSite, KINDS } from '../tools/site.mjs';
import { verdict, waitLive } from '../tools/live.mjs';
import { wasmBytes } from './helpers.mjs';

test('every file in the site is a kind Elo Pros takes, and the board\'s marks are there under a name it does', () => {
  wasmBytes();
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    const { out } = buildSite(join(dir, 'site'));
    const all = [];
    const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else all.push(relative(out, p)); } };
    walk(out);
    assert.ok(all.length > 300, `${all.length} files`);
    // as the store sorts them: by what follows the last dot, a name with none refused, and a hidden file
    assert.deepEqual(all.filter((p) => { const n = p.split('/').at(-1); return n.startsWith('.') || !n.includes('.') || !KINDS.includes(n.split('.').at(-1).toLowerCase()); }), []);
    if (existsSync('board/marks.jsonl')) assert.equal(readFileSync(join(out, 'board/marks.jsonl.txt'), 'utf8'), readFileSync('board/marks.jsonl', 'utf8'));
    assert.match(readFileSync(join(out, 'client/look.mjs'), 'utf8'), /text\('marks\.jsonl'\)\) \|\| \(await text\('marks\.jsonl\.txt'\)\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the store\'s row: a refusal counts once it is newer than the one there before', () => {
  const old = { sha256: 'old', at: 1793373052, url: 'https://x/' };
  assert.equal(verdict({ live: { sha256: 'new' } }, 'new'), 'live');
  assert.equal(verdict({ live: old, wanted: { sha256: 'old' } }, 'new'), 'unread');
  assert.equal(verdict({ wanted: null, live: null, last: null }, 'new'), 'unread');
  assert.equal(verdict({ live: old, wanted: { sha256: 'new' }, last: { ok: false, at: 5 } }, 'new', 5), 'reading');
  assert.equal(verdict({ live: old, wanted: { sha256: 'new' }, last: { ok: false, at: 6 } }, 'new', 5), 'refused');
  assert.equal(verdict({ live: null, wanted: { sha256: 'new' }, blocked: { why: 'terms' } }, 'new'), 'down');
});

// a store of a few lines: its row, and what being asked to build does to it
async function store(row, build = () => {}) {
  const s = createServer((req, res) => {
    if (req.method === 'POST') { s.asks++; build(row); }
    res.writeHead(row ? 200 : 503, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
  });
  s.asks = 0;
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  s.wait = (more = {}) => waitLive({ store: `http://127.0.0.1:${s.address().port}`, game: 'g', sha: 'new', waitS: 0.4, unreadS: 0.1, againS: 0.05, everyMs: 20, ...more }).finally(() => s.close());
  return s;
}
const live = { sha256: 'old', at: 1793373052, url: 'https://g.example/' };

test('waiting for the store: live, refused with its reason, not listed, and out of reach', async () => {
  const taken = await store({ wanted: { sha256: 'new' }, live, last: { ok: true, at: 1 } }, (r) => { r.live = { ...live, sha256: 'new' }; });
  assert.deepEqual(await taken.wait(), { ok: true, say: 'live at https://g.example/' });

  // refused before the wait began (the row's old refusal reads the same): asked again, and the new answer believed
  const refused = await store({ wanted: { sha256: 'new' }, live, last: { ok: false, at: 1, why: 'a.jsonl: not a kind' } }, (r) => { r.last = { ...r.last, at: 2 }; });
  const r = await refused.wait();
  assert.equal(r.ok, false);
  assert.match(r.say, /refused this build: a\.jsonl: not a kind; players still get the build of 2026-10-30/);
  assert.equal(refused.asks, 1);

  const slow = await (await store({ wanted: { sha256: 'new' }, live, last: null })).wait();
  assert.equal(slow.ok, false);
  assert.match(slow.say, /has not taken it/);
  const unlisted = await store({ wanted: null, live: null, last: null });
  const u = await unlisted.wait();
  assert.deepEqual([u.ok, u.warn, unlisted.asks], [true, true, 0]);
  const away = await (await store(null)).wait();
  assert.deepEqual([away.ok, away.warn], [true, true]);
});

test('the web workflow asks, after the store has been told', () => {
  const y = readFileSync('.github/workflows/web.yml', 'utf8');
  assert.ok(y.indexOf('node tools/live.mjs') > y.indexOf('/api/store/repo/pull'));
});
