# Fireplace

One engine, hand-written WebAssembly (no compiler), deterministic lockstep at
125 Hz: only inputs cross the network, and every machine steps the same bits.
Four games build from `src/`: golf (`build/game.wasm`), the arena with
`ARENA` set (`build/arena/`), party, every player a ball (`BUMPER`) and a
minigame a round (`PARTY`), with both set (`build/party/`); and flight, the
arena with every fighter a ship, with `ARENA` and `FLIGHT` (`build/flight/`,
"Dogfight", its own page and map). **Fireplace** (`build/fireplace/`) is the
party game made of them: all four in one module, a playlist the room plays
through, a living room for a menu (`client/fireplace.html`). (Bumper balls,
once a fifth, is party's SWISS ROLL now; `BUMPER` is never set without
`PARTY`.) README.md is the front page; the long-form docs are
`docs/<game>.md` (golf, arena, flight, party, fireplace) and
`docs/netcode.md`: read the one for whatever you touch. `docs/wire.md` is
the protocol for writing a client, `docs/hosting.md` the room pool
(`net/rooms.mjs`), `docs/discord.md` the Discord activity,
`docs/roadmap.md` the plan for what comes next, and
`docs/coin.md` the game's coin, ready to create on pump.fun and not created.

## Commands

```sh
npm ci && sh tools/install-deno.sh   # once: wabt, binaryen, Deno 2.9.7 in .tools/
npm run build                        # every sim; prints each wasm's sha256
npm test                             # node --test test/*.test.mjs, about 33 min; prints its own count
node --test test/party.test.mjs      # one file
node harness/matrix.mjs --ticks 20000 --log logs/x.qgl --wasm build/<sim>/game.wasm   # Node, Deno, Chrome x JIT tiers x 1/2/4 threads
node net/play.mjs [--arena [--mode k] | --flight [--mode k] | --party [--mg k] | --fireplace] [--bots N]   # relay + page + bots; open the URL it prints
node net/run-arena.mjs / run-flight.mjs / run-party.mjs / run-fireplace.mjs / run-chat.mjs / run-n1.mjs ...   # online gates: relay, bot host, headless Chrome, every hash checked
node net/run-arena.mjs --impair wifi --bot-impair wifi   # the same over net/impair.js's home Wi-Fi (fades, stalls); the report has each page's late words, freezes, corrections
node net/rooms.mjs net/rooms.example.json   # the room pool: one relay per room, opened and closed as players need
node tools/film.mjs record | plan | shoot   # the trailer, filmed from a replay (film/*.json are the cut lists)
node net/run-pages.mjs                      # the GitHub Pages site (tools/site.mjs) with no isolation headers: coi.js, a local room
node net/run-touch.mjs [--device "iPhone 14 landscape"]   # every page played with fingers (CDP touch) as a phone has it; the page put away and back
node net/kit-rooms.mjs net/kit-rooms.example.json   # rooms on demand for the kit's copies, each on its own wasm; node net/run-kit-rooms.mjs is its gate
node net/discord.mjs [net/discord.example.json]   # Fireplace as a Discord activity: the page, a room per instance and its socket behind one URL mapping; node net/run-discord.mjs is its gate
node tools/kit.mjs init "<Game Name>"       # a copy made from this template takes its game's name (refuses this repo)
node tools/serve.mjs                        # then /client/map-editor.html: draw a map into maps/<name>/
node tools/roblox.mjs place.rbxl [maps/<name>] [--brief]   # a Roblox place (.rbxl/.rbxlx) as a map, --brief its scripts and port.md (docs/roblox.md); the editor opens one too
node tools/obby.mjs                         # writes maps/obby/ (Sky Steps, the Obby mode's course: every kind of part); node net/play.mjs --arena --map obby plays it
node tools/vox.mjs model.vox [maps/<name>]  # a MagicaVoxel model as a map (docs/vox.md), through the same back half (tools/scene-map.mjs); the editor opens one too
node net/play.mjs --arena --map <name>      # play the arena on it, laid at run time, no build (--flight --map for Dogfight's)
node tools/serve.mjs                        # then /client/studio.html: a Party minigame edited, built (tools/asm-core.mjs in a worker), checked and played in the page
node tools/serve.mjs                        # then /client/games.html: the shelf, every game, minigame, mode and map a tile that plays it
node tools/shelf.mjs [--only id,id] [--lines]   # the shelf's pictures (client/shelf/<id>.webp, each tile's own page shot with no GPU) and index.json; packs maps/ into build/maps/
node tools/board.mjs look                   # the reference board (board/board.json): every view shot with no GPU beside its refs and the operator's marks, on one sheet (docs/look.md)
node tools/arena-shot.mjs [--views track,ships] [--scenes figures,faces [--env night]]   # the arena's and Dogfight's views of it alone (a local room on a fixed seed), or the arena renderer's demo page with no sim, into traces/
node tools/coin.mjs [--check] [--pick a|b|c]   # the coin's sheet (coin/fireplace.json) held to pump.fun's create form, and its pictures drawn into coin/art/ (docs/coin.md)
node tools/shop.mjs [--payer W | --coin MINT --cap N] [--write]   # the shop's prices, and opening it or moving it to the coin (coin/shop.json, elo.json); node tools/shop-shots.mjs draws its pictures into coin/art/items/
```

Logs for the matrix come from `tools/genlog.mjs`, `gengame.mjs`,
`genarena.mjs`, `genflight.mjs`, `genparty.mjs`, `genfireplace.mjs`. Gates write `traces/`
(screenshots included). Headless Chrome is Playwright's preinstalled Chromium
on SwiftShader: pictures are right, frame rates mean nothing, and drawing to an
on-screen canvas destroys the GPU device, so gate pages run with `?present=0`
(renderers then draw only into capture textures). Don't `pkill -f <name>` in a
shell whose own command line contains the name: it kills that shell.

## The sim's rules (the build refuses some; the rest are on you)

- No `memory.grow`, relaxed SIMD, mutable globals or active data segments
  (`tools/asm.mjs` checks source and binary).
- Floats: explicit multiply then add (`(!madd a b c)`), never fused; angles
  through `$sincos` (1/16384 turn), never JS math; `f32.sqrt` is fine.
- `$rand` (the header's PRNG) only from serial code. Everything gameplay is
  serial and in slot order; only ball contacts and integration run on threads,
  and those are Jacobi so any split gives the same bits.
- All gameplay state lives in the 512 KiB region (`src/layout.mjs`), which is
  hashed in 128 slices and snapshotted whole. Scratch outside it must be
  rebuilt from the region (or be per-call), never carried tick to tick. A
  moving box is the map's row (`MAP_MOVE`) and the tick's: every box query
  takes the asking bank's tick (`$mv`), and never writes where a box is.
- Player and projectile accesses take a bank offset `d`: 0 the confirmed
  world, `PRED_D` the prediction's copy. Code the prediction runs (`$move`,
  `$b_move`, ...) writes only its own record and its bank's FX ring; anything
  that touches other players is confirmed-only (`if d == 0`).
- Debug builds (`game.debug.wasm`) trap on any NaN/infinity (`(!chk ...)`):
  test on them.
- JS that mirrors sim math (views, bots, renderers) is for drawing and
  steering only, never fed back. Mirror the sim's integer semantics, e.g. i32
  subtraction wraps (`(a - b) | 0`).

## Layout and the games

- `src/layout.mjs` is the one memory map for the WAT (`@NAME`, `@(expr)`),
  the harness, the net code and the clients. Physics literals sit in `PHYS`
  (and `BPHYS` for the ball) as strings, inlined as `f32.const`.
- Mode code goes in its own file (`arena.wat`, `bumper.wat`); shared files keep
  their differences behind `#if ARENA` / `#if BUMPER` (nesting works, `#if !X`
  too). Changing a mode must leave the other builds bit-identical: compare the
  sha256s `npm run build` prints before and after.
- Party (`src/party.wat`) is the ball (`src/bumper.wat`: its power-ups,
  bumps, blasts and rockets) and the round around it. Each minigame is `src/mg/<key>.wat` (nine hooks under
  its prefix, called through `(!mg)`), its constants in `src/mg/<key>.mjs`
  (literal numbers, no imports; the WAT sees them through
  `src/mg/consts.mjs`'s `MG_CONSTS`, which layout.mjs must not import: every
  page loads it; JS imports the file itself), its client module
  `client/mg/<key>.mjs`, its tests `test/mg-<key>.test.mjs`. State only in
  `PG_H` (header, in the prediction's copy), `PG_S`, `PG_BIG` and the record's
  party fields. `begin` (a ball's own start), `ground` and `push` run on the
  prediction's bank too: they read bank d's header, confirmed state fixed at
  least as far ahead as the prediction runs (the host's 201 ticks), and bank
  d's FX ring (what its own ball did this run: Thin Ice's own cracks), and
  write only that ball's record and that ring. A seed whose top byte is 0xA7
  forces a minigame (`--mg k`). `node tools/new-mg.mjs <key> <prefix> NAME`
  writes a new one and appends it to every list that names them
  (`test/new-mg.test.mjs` holds its anchors); ids are append-only. A
  minigame may be Rust (`rust/mg/<key>/`, `--rust`, `docs/rust.md`):
  `node tools/rust.mjs` writes its `src/mg/<key>.wat`, checked in; never edit
  that file by hand. A minigame plays red against blue by setting `PGF_TEAMS`
  in setup: the framework deals the sides (`PF_BLUE`), keeps `PG_TSCORE`, and
  places the winning side first (Dodgeball, Volleyball, Soccer).
- The arena's match modes (`M_*`: Fiesta, Infection, gun game, Juggernaut,
  and the team modes Team Slayer, Capture the Flag, Oddball, King of the
  Hill, Headhunter, Territories, VIP, Assault, and the kit modes without
  sides Lucky Blocks, Evade, Escape and Battle Royale (`M_ROYALE`, 16:
  crates and a zone in `AO`, the dead out for the match), and Crossroads
  and Obby (`M_OBBY`, 17: a course over the map's parts, checkpoints and a
  finish), which only a map naming one plays) are picked per match at run time, not built: `AH_MODE` to `AH_END`
  at `REGION + 0x48..0x74` (the team modes' scores, target and winner
  included), a side in `P_FL` (`PF_ZOMBIE`, `PF_JUGG`, `PF_BLUE`, and
  `PF_CARRY` for a flag's, the skull's or the bomb's carrier, `PF_FAST` for
  a zombie's legs, both together `PF_DOWN`, Evade's and Escape's downed:
  `P_FL` has no bit left), per-fighter state at
  `MODE_REC`, a team mode's objective in `AO` (`REGION + 0xcc00`, 1 KiB).
  A Fiesta must leave all of it 0, so its region stays what it was;
  `forcedSeed(m)` (`arena-view.mjs`) makes a room play one mode. The team
  modes are a kit: the core in `arena.wat` (sides, spawns, scores, the end,
  carrying), each mode `src/am/<key>.wat` (four hooks under its prefix,
  `start`, `tick`, `kill`, `bar`, called through `(!am)`, all on the
  confirmed world), its constants and AO fields in `src/am/<key>.mjs`
  (literal numbers; gathered into `AM_CONSTS` for the assembler as
  `MG_CONSTS` is, and read in JS from `src/am/consts.mjs`), its
  client module `client/am/<key>.mjs` (drawing, HUD, news, board, the AI
  fighter's goal), its tests `test/arena-<key>.test.mjs`. A kit mode with
  `team: 0` in `MODES` has no sides; an AM entry may name optional hooks
  (`strike`, `spawn`, `hurt`). The map's
  objectives (flags, skull, hills) are `MAP_OBJ`, from `map.json`. The
  map compiler's core (`tools/map-compile.mjs`, with `tools/png-codec.mjs`)
  imports nothing from Node, because the map editor
  (`client/map-editor.html`) runs it in the page to check a map as it is
  drawn; `tools/map.mjs` and `tools/png.mjs` give it the disk and zlib.
  The editor's own building half (`client/map-build.mjs`: the 3D view's
  camera, ray and drag maths, a box's part read and written, the course's
  check, the starter obby) has no page in it either, and
  `test/map-build.test.mjs` runs it; what the editor draws over the 3D view
  is its own canvas, never the arena's renderer.
  The arena's and flight's builds also take a map at run time: `packMap`,
  then the `map_load` export before init (`loadMap` in harness/core.mjs),
  which checks everything in it and sets `MAP_HOSTED` so init leaves MAP to
  NET alone; a hello's hash covers the map (`wasmPrefix(wasm, map)`).
  Anything that reads the map reads it from memory, never from a
  `MAPSEG_*`/`MAPIMG_*`/`MAP_CEIL` constant outside `$arena_gen`'s
  built-in half. A map's rules (`MAP_RULES`: map.json `movement`, a Roblox
  place's Humanoid that `$move` runs through `$a_gait`, and `mode`, played
  every match) are 0 for a map without them, so `$move` takes its old path.
  After the rules sit the map's parts (`MAP_PARTS`: a box's eighth element
  in map.json, a row each: `PK_KILL`, bounce, ice, conveyor, ladder, an
  obby's checkpoint and finish; the kinds that move a body run in `$move` on
  either bank, killing is confirmed-only) and the fighter's body
  (`MAP_BODY`, map.json `body`): arena code reads the body through
  `(!body r)`, `(!body top)`..., never `P_R` or `P_TOP`, and a map with
  neither parts nor a body of its own must step the bits it always has.
- Flight (`src/flight.wat`) is the arena build with `#if FLIGHT` where a
  ship differs: `$move` hands its tick to `$f_move`, charge shots and bombs
  fly in `$f_proj`, `$a_spawn` ends in `$f_spawn`, no pads, the match picks
  from `FLIGHT_MODES`. Its constants are `src/flight.mjs` (`FLIGHT_CONSTS`
  to the assembler, as `MG_CONSTS`); a ship's own fields (`F_*`) sit over
  the arena's gun bytes in the record, so arena code that arms a fighter
  (`$a_arm`, pickups) must stay off a ship. A ship's position is its
  centre. It builds on its own map (`FLIGHT_MAP`, `maps/skyways/`,
  drawn by `tools/skyways.mjs`; `--flight-map` gives it another);
  `MAP_CEILING` holds its ceiling. Its own mode, Ring Race (`M_RACE`, 18: `MODES.length`, its news past every kit
  mode's MX codes (128 and 129), which `test/flight.test.mjs` checks), sits past the arena's `MODES` so the
  arena's build never sees it: its clock is `FLIGHT_TICKS`, its course the
  map's `race` gates (`MAP_RACE`), its progress `MODE_REC` points. Ships
  meeting (`$f_collide`) touch two records, so they are confirmed-only.
- Fireplace (`src/fireplace.wat`): each game is its own build under a prefix
  (`tools/asm.mjs` `prefixed()`; a function two games hold alike is kept
  once, `mergeTwins`), listed in `FP_SETS` (`src/layout.mjs`: its
  flags, world, join, input word, matches, score, seed), from which the `fp`
  macros write the playlist's game-by-game code; a new game is an entry there
  and a row in `client/fireplace.mjs`'s `PAGES`. Numbers are append-only: a
  game taken out stays as `{ name, retired: true }` (bumper balls, 2), a
  `null` row in `PAGES`, built and played nowhere (`FP_PLAYS` lists the rest),
  its number still in browsers' achievement tallies and Elo Pros' stats. A change to a game changes
  Fireplace too. The playlist's state is the header's last 16 bytes
  (`FP_GAME`...) and `REGION + 0xe000` (8 KiB no game uses: marshmallows,
  `FP_NEXT`, `FP_MODE`): keep games out of both. `PLAYLIST` goes by position
  (games played mod its length), so a game may come twice; the next seed is
  drawn as a game ends (the arena's and Dogfight's force a mode, party's
  never a minigame). A seed with `FP_START` on top starts at an entry
  (`--start k` on `play.mjs` and `run-fireplace.mjs`).
  A game's static world (terrain, map) is rebuilt by `regrid` when a keyframe
  from another game arrives (`FP_WORLD`, `FP_STASH` at `0x360000`); the map
  area is cleared first, so two maps never mix.
- Inputs are one u32 word per player per tick (golf's layout in
  `src/view.mjs`; the arena's in `arena-view.mjs`; party reuses golf's).
  Keep fields that rarely change still: wire v4 codes deltas. A word that
  comes too late is closed as the slot's last one repeated, and the relay
  marks the ticks a slot's words turn into repeats and back (`EV_LATE`,
  `EV_ONTIME`): a field spread over several ticks (the arena's frame) must
  drop what a repeat fell in (`AL_STALE`) and be sent again (`FrameLog`).

## Clients

- `client/host.mjs` owns what a page shares (memory, net and sim workers, the
  prediction's instance, sound, one GPU device); each game's frontend
  (`client/<game>-game.mjs`) exports `mount(host, opts)` returning
  `{ frame(now, target), unmount(), capture(), state() }`, with every listener
  on an AbortController. `party.html`, `arena.html` and `flight.html` mount one alone
  (flight's renderer, `client/flight-render.mjs`, has a full camera basis and ray-traces its ships);
  Fireplace mounts each in turn. Golf's own page, `client/main.mjs`, is
  separate (the CI gates drive its `window.__qg` hooks); `golf-game.mjs` is
  the lean frontend for Fireplace.
- A page fetches a minigame's or a kit mode's client module as its round or
  match comes up (`client/mg/load.mjs`, `client/am/load.mjs`, on
  `client/lazy.mjs`): frontends and bots read those registries, never the
  lists (`index.mjs`), import a bot only for `?bot=1`, and draw or play
  without a module for the frames before it arrives. Outside a page the
  registries are whole from the start, so a bot's words stay a function of
  its seed and the world.
- On a phone (a coarse pointer, `?touch=1`) a frontend's input is
  `client/touch.mjs`: a stick into its own held keys, a drag into its own
  mouse look, buttons named for what they do and shown while they do it
  (`show`, `label` and `lit` read the world a few times a second, as the HUD
  does, and change nothing in it), so a frontend's TOUCH path writes the same
  input slots its keys do. A HUD
  line that names a key or the mouse says it a phone's way there
  (`touchWords`). `client/mobile.mjs` is the page's half: held still, the
  whole screen and the wake lock on the first touch, the upright card, and
  `fitted`/`refit`, which mount a frontend again on a fresh renderer when the
  window settles at another size (renderers take their size once, at
  creation; `destroy()` frees it). `net/run-touch.mjs` is its gate.
- The room is a relay's (`client/net.mjs`; `client/transport.mjs` opens its
  WebTransport, or where the browser has none, or with `?ws=1`, the relay's
  WebSocket door, `--ws-port`, found by `client/kit.mjs` `wsDoor`): one named, or on a copy's
  GitHub Pages site, once someone presses play online with friends or opens
  an invite (`?room=`), one the kit's room pool starts on that copy's wasm
  (`net/kit-rooms.mjs`, `relay.pool`). Otherwise (`client/kit.mjs`:
  `?local=1`, or no relay and no invite) it is a local one: `client/local.mjs` in the net
  worker's place closes every tick itself, the page's player in slot 0 and AI
  players after. Both sample the input slots through `client/input.mjs`.
  `coi.js` makes a page cross-origin isolated where the host can't send the
  headers. A page that can't be isolated (another site's frame, as Discord's)
  runs the net and sim workers' scripts in itself, on a plain memory
  (`client/inpage.mjs`): a worker script takes its global from `scopeOf`, ends
  its loops on `self.closed`, and never `Atomics.wait`s.
- The shelf (`client/games.html`, `client/games.mjs`) draws the catalogue
  `client/shelf.mjs` builds, which touches no page and no network
  (`test/shelf.test.mjs`): its tiles come from `FP_SETS`, `PLAYLIST`,
  `MINIGAMES`, `MODES`, `ARENA_MODES`, `FLIGHT_MODES` and the maps
  `tools/site.mjs` packs (`build/maps/index.json`), so a new minigame, mode
  or map is on it by being in its list, and a whole new game by a row in its
  `PAGES`. A tile's link is its page's own query for a local room
  (`?local=1`, `&mg=`, `&mode=`, `&map=`): a page that changes one changes
  the catalogue with it. `client/golf.html` is golf on the host (a local room
  with bred golfers; `index.html` stays the relay's page), and
  `client/shelf-link.mjs` each page's link back. Counts come from the pools
  (docs/hosting.md, "What the shelf reads"), never from a relay.
- The studio (`client/studio.html`, its worker `client/studio-worker.mjs`)
  builds party in the page: `tools/asm-core.mjs` (the assembler's
  preprocessor, checks and prefixer, the file reader passed in) and
  `tools/party-play.mjs` (a room of AI balls) import nothing from Node, and
  `tools/site.mjs` ships them with `src/`'s WAT and wabt's one script;
  `test/studio.test.mjs` holds the page's build to `npm run build`'s bytes.
- Renderers take `{ device }` to share the page's GPU device, and draw into
  `target` (a texture) when given one: that is how the TV shows a game.
  A renderer's pipelines are made by `client/pipelines.mjs` `compile()`
  (`createRenderPipelineAsync`, each drawn with once), never
  `createRenderPipeline` in line, and a frontend exports `warm(host, opts)`
  beside `mount`: it makes the renderer on the host (`host.renderer()`), so
  Fireplace readies the game after this one while this one plays. The TV
  sends a game no frame while three are still to be drawn.
  Golf's, the arena's and Dogfight's share a cartoon's look (docs/look.md):
  `client/lowpoly.mjs` is the paint (three tones through `cel`/`light`, the
  hills' shadows, the sky, what glows), `client/figure.mjs` the person
  (the arena's fighter, golf's golfer, and party's rider too, in party's own
  light: a distance field, dressed by each renderer's `kitOf`, party's from
  JS), `client/post.mjs` the finish (ink from depth,
  bloom, FXAA). The hour (day, dusk, night) is a uniform, `env`: a
  renderer's WGSL names the light as `SUN`, `TONE_LIT`, `HAZE`... and goes
  through `withEnv()`; a match's hour is its seed's (`envOf`), drawing only. Their world's pipelines draw into the post's float texture,
  colours past 1 allowed, with depth written linear (metres ahead over far);
  the HUD's pipeline draws in the post's last pass, straight onto the frame.
- A frontend sends the ground and the map to the GPU at a new seed and again
  after every keyframe (`CL_KEYS`): the sim lays them afresh on one, in its
  own time.
- The room's look is a theme (`client/themes/<id>.json`, `client/themes.mjs`):
  data only the room's shader reads, local to the viewer, never the sim.
  Grandma's writes out every default. A new colour goes in `COLORS`, the
  shader and CONTRIBUTING.md's table (`test/themes.test.mjs` checks all
  three); `elo.json`'s mods are written from the themes (`node tools/elo.mjs`).
- A player's look (`client/looks.mjs`: a ball, a hat and a body) and dress
  (`client/dress.mjs`: a worn face, a shirt's print, a back item) are drawing
  only: the relay carries each slot's words beside the ticks (hello flag 4,
  `T_LOOK`, the dress in its spare bytes and `T_DRESS`), never in a tick,
  record or hash. Every game draws a player as one cartoon figure
  (`client/figure.mjs`): party's rider on its ball (`client/rider.mjs`, sprite
  kind 13, its record in `figs`), the arena's fighter, golf's golfer, the
  cards' (`drawLook`, 2D). It wears them through `WEAR_WGSL` and `kitOf`, so a
  new piece is drawn in `figureRay` and on the cards. The lists are
  append-only (a look's number goes on the wire); the house ball draws exactly
  as the balls always have, and a new pattern goes in party's shader
  (`lookBall`; `test/looks.test.mjs` and `test/figure.test.mjs` check). The
  riding (`act`, `air`, `jolt`, `lean` in the `Kit`) is 0 in the arena and
  golf, which then draw as they always have. Achievements (`client/achievements.mjs`)
  test results read from the confirmed world while a game's end is held, and
  are kept in the browser, like the look.
- A look may have a `price` in marshmallows in place of an `unlock`: the
  purse (`client/purse.mjs`: what the tally has won less what was spent) is
  the browser's, like the tally; the relay cannot see it.
- The arena's third-person camera is `client/chase.mjs` (pure: the boom
  against the map, the reticle's point as `$a_ray` finds it, with the map's
  body), drawing only: the sim fires from the eye whatever the camera does.
  The frontend takes the eye, the hit shape and the figure's size from
  `view.map().body`, never a constant.
- Chat (`client/chat.mjs`, one log and one input the host makes for every
  page; `/` opens it) is drawing only too: the relay carries a line beside
  the ticks (hello flag 128, `T_CHAT`), cleaned and rate-limited by
  `net/chat.mjs`, whose word list is `net/chat-words.mjs`. While the input is
  open it stops keys and the locked mouse before a frontend's listeners; a
  frontend that draws bubbles asks `host.chat.bubbles()` (the arena's
  markers, Party's HUD). A key a frontend takes must stay off `/`
  (`test/chat.test.mjs` checks).
- `elo.json` is Fireplace's manifest for its Elo Pros store row (jobs, mods);
  CONTRIBUTING.md is the outside contributor's guide, pay included.
- The coin (`docs/coin.md`) is outside every sim, like a look: no tick,
  record or hash knows it. `coin/fireplace.json` is what pump.fun's create
  form is typed from, in the shape of Elo Pros' launch kit, and its name,
  ticker, description, picture and links are welded at the create, so they
  change there first or never; `tools/coin.mjs` checks it and draws
  `coin/art/` (`test/coin.test.mjs` holds the doc to the sheet). What a daily
  pot pays on is the challenges' pool, `CHALLENGES` in
  `client/achievements.mjs`, written into `elo.json` with the stats and
  append-only like the achievements. The amounts are the house's: no text
  here, a description or a challenge, names one. Tickers are bare, no `$`.
  The priced looks and dress pieces are also the shop's items (`client/shop.mjs`,
  `docs/coin.md#skins`): a look's key is its item's key, its place in
  `BADGE_ITEMS` (`net/wire.mjs`, append-only) its bit in a badge word, and
  `elo.json`'s `economy` is written from that table by `tools/elo.mjs` for
  Fireplace's own manifest only, and only once `coin/shop.json` names the
  wallet that is paid (`tools/shop.mjs`); give a piece a `price` and it needs a
  tier there (`test/shop.test.mjs`).

## Style

- Comments are prose, terse and concrete, saying what and why in the code's
  own terms; match the density around them. The docs follow the same
  voice, with measured numbers, not adjectives.
- No new npm dependencies; the whole stack is wabt, binaryen (measurement
  only), Node, Deno and Chrome. The gates load `playwright` or
  `playwright-core`, whichever resolves; CI adds the latter with `--no-save`.
- Tests use `node:test` with helpers in `test/helpers.mjs` (`newSim`,
  `newArena`, `newFlight`, `newParty`, `newFireplace`); a new mode gets its own test file, a recorded
  log for the matrix, a CI step in `.github/workflows/determinism.yml`, and an
  online gate.
