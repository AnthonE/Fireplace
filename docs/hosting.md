# Hosting rooms

`net/rooms.mjs` runs a game's rooms: one relay per room, as many as players
need. It keeps `min_free` rooms with nobody in them, so a newcomer always has
one to join, opens another when those fill (up to `max_rooms`), and stops an
extra empty room once it has sat idle for `idle_s`. Each room is capped at
`max_players`; a joiner past that is refused, never squeezed in.

```sh
node net/rooms.mjs net/rooms.example.json   # Fireplace's rooms on game.elopros.com, ports 61290-61297
```

Each room writes its status to `status_dir/<port>.json` every 2 s
(`relay.ts --status`): `players`, `max_players`, `spectators`, the sim `tick`
and `tick_hz`, written whole so a reader never sees half a file. The pool
writes the game's server list to `list`, one row per room (`id`, `game`,
`name`, `addr`, `max_players`, `status_url`), the shape the Elo Pros launcher
and store read. A page host serves both over https, the status at `status_base`:

```nginx
location /fireplace/rooms/ { alias /srv/fireplace/traces/rooms/; add_header Cache-Control no-store; }
```

The relays' certificate is the 13-day one `tools/cert.sh` makes, its hash in
`certs/hash.txt` for the page. Run `tools/cert.sh` from cron every 12 days:
the pool stops each room still on the old certificate once it is empty, and a
fresh room takes its place.

**Rated rooms.** A Fireplace relay can sign players in and report each game
to Elo Pros's ratings (`net/elo.mjs`; [wire.md](wire.md) has the client's
half). Its flags, through `relay_args`:
- `--signin-domains game.elopros.com`: the page hosts a sign-in may be made
  on; each is checked with `POST https://elopros.com/api/signin/check`.
- `--elo-key certs/elo-<id>.key --elo-key-id fireplace/<id>`: the private
  half of a server key whose public half Elo Pros holds for Fireplace
  (`/api/store/serverkeys/fireplace`). `node tools/elo.mjs --server-key <id>`
  makes one: the private half to `certs/` (git ignores it), the public half
  into `elo.json`'s `server_keys`, which Elo Pros takes with the manifest once
  it is committed. Until Elo Pros holds a key, it refuses every report.
- `--elo`: where Elo Pros is, `https://elopros.com` unless a test says otherwise.

When a game ends, the referee reads the places it gave (`FP_LAST`) and the
relay reports the players signed in at that tick, each at their place, to
`POST /api/ratings/fireplace/report`, one ladder per game (golf, arena,
party, dogfight; bumper balls' is retired with it). A game with fewer than two signed in isn't reported. The
match's id names the room and the game, so a report sent twice, or sent again
by a standby that took the room over, is rated once.

The same relay keeps each signed-in wallet's achievements on Elo Pros's game
stats (`/api/gamestats/fireplace`). At a wallet's first game in the room it
reads back what Elo Pros holds for it (`GET .../of/<wallet>`), rebuilds the
page's tally from that (`client/achievements.mjs` `tallyOfStats`), runs the
page's own tests on each game it plays, and reports what the game added (the
counts, the unlocks, the marshmallow board) in one signed call per game to
`POST /api/gamestats/fireplace/report`. Elo Pros takes the stats `elo.json`
declares in its `stats` block, which `node tools/elo.mjs` writes from the
achievements, and the day's and the week's challenges count from the same
reports ([coin.md](coin.md)). A wallet of either chain: Elo Pros keeps a Solana
wallet's stats as its own, or as the Ethereum wallet's it is linked to.
If Elo Pros can't be read, that game counts from nothing (it opens fewer
achievements, never a wrong one) and the wallet is read again at its next.
`node net/run-elo.mjs` is the gate for both, against a stand-in for Elo Pros.

**The WebSocket door.** Not every browser has WebTransport; one without it
can still play through a relay started with `--ws-port`
(off unless given): the same session over one WebSocket, on TCP
([wire.md](wire.md#transports)). It is a fallback: ordered delivery means a
lost packet holds up everything behind it. `"ws": true` in a pool's config
(`net/rooms.mjs`, `net/kit-rooms.mjs`) opens each room's door on the room's
own port number, TCP beside the relay's UDP, so open both in the firewall. A
page looks for the door there: the relay's host and port, `wss://` from an
https page.

That is the catch. WebTransport pins our 13-day self-signed certificate by
its hash (`serverCertificateHashes`), and WebSocket has nothing like it: a
page on https will only open a `wss://` door whose certificate the browser
already trusts. Either give the relay a real one for its host, through
`relay_args` (`--ws-cert fullchain.pem --ws-key privkey.pem`: the door is
then `wss://`, and the relay reads the files once, at start, so a renewed
certificate reaches a room when the room is next started), or leave the door
plain and put a proxy that ends the TLS in front, and tell the page where
with `relay.ws` in `client/kit.json`, `{port}` standing for the room's (a
sketch for Fireplace's rooms: the door has run here as `ws://` from Chrome,
and as `wss://` on the relay's own certificate from Node, never behind a
proxy):

```nginx
location ~ ^/ws/(6129[0-7])$ {
  proxy_pass http://127.0.0.1:$1;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_read_timeout 1h;
}
```

```json
"relay": { "ws": "wss://game.elopros.com/ws/{port}" }
```

A page on plain http (a dev server, `node net/play.mjs`, which opens the
door) uses `ws://` and needs none of this; `?ws=1` makes a browser that has
WebTransport use the door anyway, and `?ws=0` never. The kit pool's answer
names no door: a copy's page looks at the room's host and port like any
other, so its rooms need the certificate or the proxy too.

**In Discord.** `net/discord.mjs` runs rooms for a Discord activity, one per
call, and serves the page and their WebSocket doors from the one address
Discord's proxy reaches ([discord.md](discord.md)).

**Chat.** A room carries text chat unless its relay is started with
`--no-chat` (through `relay_args`): a line a player sends goes to everyone in
the room who asked for chat, cut to 120 bytes, with control characters
stripped and the words in `net/chat-words.mjs` masked, at most one a second
from a slot after a burst of three. That file is the whole filter, a short
list to add to; the page imports it too. Spectators hear a room and may not
speak. Nothing is logged or kept: a line is in no record or replay. A viewer
can turn chat off for themselves, or mute a slot, in the page.

**Someone else's game.** The referee runs the room's wasm, so a pool can host
a game we did not write. The relay gives that wasm its shared memory and
nothing else, so it cannot open a file or a socket. It refuses at start
(exit 2) a module that imports anything more, or that lacks an export the
referee calls (`init`, `step`, `snapshot`, `regrid`; `step_mt` and
`worker_run` with referee threads). It ends a room (exit 3) whose referee falls
`--referee-lag` seconds behind, which a sim that never returns would do. After
three such endings in a row (or rooms that die within 10 s of starting, a port
in use say) the pool stops starting rooms and says why in the list's `why`. A
room that ends for any reason has its status file removed, so it never reads
as up. A game whose input word differs from golf's passes its own
`--tap-mask` (bits cleared on every tick a player's input is missing) and
`--hold-mask` (cleared after 30) through `relay_args`.

**A room that never empties.** A room with bots always in it (or a busy
pool's) runs for days, so nothing the relay keeps may grow with the room's
age. A relay that saves no replay and feeds no edge keeps only the last
`--referee-lag` + 20 s of the record, all a joiner's fill or a repair asks
for; the timing samples and hash lists keep their newest entries. Before
that, 128 bots grew a relay by about 1.1 GB an hour, and the slack samples
passed V8's array limit and killed it after 2 h 20 min. With replays on, the
record is kept whole, as the replay needs it.

What a room costs, measured on this repo's 4-core dev container with
Fireplace's wasm: an empty room 5% of one core (12% before an empty room
stopped using the precise clock), a room of 4 guests 16%, about 115 MB
resident either way. `node net/run-rooms.mjs` is the gate: the refusals, the
stopped referee, and a pool opening, capping, listing and closing rooms with
bots at its doors.

## Rooms for the kit's copies

A copy of this repo made from the template ("Use this template") has a page
on GitHub Pages and no relay, so it plays a local room with AI players
(skills 0.2 to 0.65, with a person's slips: `client/local.mjs`).
`net/kit-rooms.mjs` gives it rooms: **play online with friends**, at the
foot of the screen while the living room is in view, asks the pool
(`relay.pool` in `client/kit.json`, `https://game.elopros.com/kit/` by
default) for a room for its own site, and the pool fetches that copy's
wasm from the site at the path `tools/site.mjs` publishes
(`build/fireplace/game.wasm`, or another game's), checks it as the relay does
(`net/sim-check.mjs`), and starts a relay on it, one room per sha256, as
`net/rooms.mjs` starts them. The page then moves to the site's address with
`?room=<id>`, which is the invite: a page opened with it asks the pool for
that room, `{room, url, hash, hash_url}`, and joins (**copy invite link**
copies it). A pool that can't be reached or refuses (every refusal has a
`why`), or a room the page can't reach (UDP blocked, say), leaves the page in
its local room, the reason on that line. Nobody lands in an empty online room
without asking for one. A page on the pool's own host never offers, so
Fireplace's own page keeps its relay; nor does a page off https (a dev
server) unless its pool is set (`?pool=`, or a `relay.pool` other than the
default), and `?pool=0` turns the offer off.

The arena's and flight's pages go online on a map too. `tools/site.mjs`
packs every map in `maps/` into `build/maps/<name>.qgmap` on the site, a
page opened with `?map=<name>` plays it, and its **play online with
friends** asks for `{game, map, map_sha256}` beside the wasm's: the pool
fetches the map from the site as it fetches the wasm, has the sim's own
`map_load` check it (`mapRefusal`, `net/sim-check.mjs`), and starts the
relay with `--map`. A room is its wasm's and its map's hashes together, so a
copy's map, a Roblox place among them ([roblox.md](roblox.md)), gets a room
the way its wasm does, and the invite keeps `?map=`. A map the site does not
serve (the map editor's own, not yet saved and published) can't go online:
the line says so.

```sh
node net/kit-rooms.mjs net/kit-rooms.example.json   # on the game box, from the repo, beside rooms.mjs
```

```nginx
location /kit/ {
  proxy_pass http://127.0.0.1:61280;
  proxy_set_header X-Real-IP $remote_addr;
  client_max_body_size 4k;
  proxy_read_timeout 40s;
}
```

The relays are the same Deno relays on the same 13-day certificate
(`tools/cert.sh` from cron): a room answers with the hash of the certificate
it started on, `cert-hash?room=<id>` serves it, and an empty room on an old
certificate is stopped. The relays listen on `ports` (61300-61315 in the
example, UDP, open in the firewall); the API listens on `listen`, behind nginx.

The wasm is someone else's. It is fetched with no redirects, at most
`max_wasm_bytes` (2 MiB; Fireplace's is 750 KiB), a map at most
`max_map_bytes` (1 MiB, what `map_load` takes), within `fetch_timeout_s`,
only from `fetch_from` (`https://*.github.io`), and written only to
`wasm_dir/<sha256>.wasm` (a map `<sha256>.qgmap`) for the relay to read; it runs only in the referee,
which gives it its shared memory and nothing else. No JavaScript from a copy
runs on the box, so a pool room has no AI players; that is why a page
starts in its local room, with bots, and goes online only when asked. The caps:
`max_rooms` rooms in all (8), `per_site_rooms` for one copy (2),
`max_players` a room (8), `per_ip_per_min` asks (30). A copy whose wasm
matches an open room's joins that room whatever its site. A wasm whose rooms
end `refuse_after` times (3) with a refusal or a referee behind (exit 2 or 3)
within `refuse_s` (an hour) is refused by its sha256 until an hour after the
last; on a map, the wasm and the map together, so one bad map doesn't refuse
its game. A room with nobody in it and no seat held (`hold_s`, a seat for each
answer until its player comes) stops after `idle_s` (120 s).

What it costs, from the numbers above (Fireplace's wasm on a 4-core box): a
room 115 MB resident, 5% of a core empty and 16% with 4 in, so the example's
8 rooms full of 4 come to about 0.9 GB and 1.3 cores. A copy's own wasm may
step slower; the referee watchdog ends a room whose sim falls 10 s behind.
`node net/run-kit-rooms.mjs` is the gate: a fake Pages host, the pool, a
page going online at the button, a second meeting it by invite, bots at the
door, the shelf counting them on Fireplace's tile and a page opened from that
tile landing in the room, the arena's page doing the same on a map the site
publishes (its two players counted on the map's tile), the refusals and the
caps.

## What the shelf reads

The shelf (`client/games.html`) shows how many are playing on a tile, and
makes the tile's click a seat among them, from what the two pools already
serve; it asks nothing of a relay. With neither, every tile is a local room
with AI players.

- **The list beside the page**, `rooms/servers.json` with each row's
  `status_url`. A row's `game` (the pool's `game`; added for this, and read
  from the status or the row's `id` where a list has none) puts its room on
  that game's tile: `players` summed over the game's rooms, the link the
  fullest room with a seat, `<page>?url=https://<addr>/`, which the page pins
  with `certs/hash.txt` as it does its own relay. Rooms all full: the count
  shows and the tile plays its local room. A pool plays its game's rotation
  on the build's own map, so its rooms count on the game's tile (and on its
  built-in map's), never on a mode's or a minigame's.
- **The kit pool**, `GET <pool>`: beside `rooms`, `max_rooms` and `players`
  it now answers `open`, a row for each room that is up, `{room, game,
  game_sha256, map, map_sha256, players, max_players}` (no address, which
  `rooms/<room>` gives to who asks for it). A room counts on this site's
  shelf only where both hashes are the site's own (`build/<game>/manifest.json`
  and `build/maps/index.json`, which `tools/site.mjs` writes with each map's
  sha256), so another copy's rooms are nobody else's tiles. The link is the
  invite, `<page>?room=<id>` with `&map=` for a map's room. A map's room
  counts on the map's tile, and on the tile of the mode the map plays
  (Sky Steps and Obby are one room).

The shelf reads both when it opens and every 20 s while it is in view: one
fetch of the list and one per room's status, or one `GET` of the pool, and
the five manifests once if the pool has any room. A mode's or a minigame's
tile is a seed (`?mode=`, `?mg=`) a pool's room is not started with, so those
tiles are local rooms until a pool takes a seed with the ask.
