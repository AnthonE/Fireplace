# Fireplace

A party game for up to 256 people in one room, in the browser. You sit down in
a living room at night, the fire going, snow at the window, and the TV is
playing whatever the room is on: a Party minigame, an arena match, a
Dogfight, a hole of golf. Click and the camera closes in until the
TV fills the screen and you're in it. When a game ends it pulls back to the
room, hands out marshmallows to the top three and tunes in the next. Come and
go as you like.

![The living room: the fire going, the TV on, Fireplace's title card](docs/f1-fireplace.png)

Fireplace is on the [Elo Pros](https://elopros.com) store. This repository is
all of it, released into the public domain (CC0).

## Make your own game from this

Fireplace is also a starter kit: start your own multiplayer browser game from
it, with a GitHub account and nothing installed. You get your own copy with
its own web page, a plan for your game, and Claude to help build it.

1. **Copy it.** Press **Use this template** at the top of this page, then
   **Create a new repository**, named after your game.
2. **Add Claude (optional).** Either sign in with GitHub on
   [Elo Pros](https://elopros.com/login.html) and add credits on the
   [dev console](https://elopros.com/dev-console.html#credits): Claude is
   paid by the token from your balance, with nothing to paste here. Or use
   your own Claude: in your new repo, **Settings > Secrets and variables >
   Actions > New repository secret**: `ANTHROPIC_API_KEY` (a key from
   [console.anthropic.com](https://console.anthropic.com)) or
   `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`, if you have a Claude
   plan). Either way, **Settings > Actions > General**, tick "Allow GitHub
   Actions to create and approve pull requests".
3. **Plan your game.** **Issues > New issue > Plan my game**, and answer the
   questions. Claude names your copy after your game, writes its design and a
   step-by-step plan as a pull request, and opens your first steps as issues.
   Comment `@claude` on one and Claude builds it as a pull request. Without
   Claude: `node tools/kit.mjs init "My Game"` renames it, and
   `node tools/new-mg.mjs` starts a minigame ([CONTRIBUTING.md](CONTRIBUTING.md)).
4. **See it live.** **Settings > Pages > Source: GitHub Actions**, then
   **Actions > pages > Run workflow**. When it finishes, your game is at
   `https://<you>.github.io/<repo>/`: you and AI players, no server needed.
   Every push updates it. To play with friends, press **play online with
   friends** at the foot of the room: Elo Pros' room pool starts a room
   running your game, the page moves into it, and its address is the
   invite to send (**copy invite link**). An online room has no AI players;
   if the pool can't give one, the page says why and you stay with the AI
   players ([docs/hosting.md](docs/hosting.md)).
5. **Put it on Elo Pros.** On the [dev console](https://elopros.com/dev-console.html),
   list your game straight from your repo; no wallet needed. A `sell` line
   in `elo.json` sells copies, 100% of the price to you; we hold the money
   until a `wallet` line says where to send it. The store's shelves show a
   game by its capsule, `elo/capsule.png` (616×353): a copy starts with
   Fireplace's, so draw your own.
4. **Put it on Elo Pros.** On the [dev console](https://elopros.com/dev-console.html),
   list your game straight from your repo; no wallet needed. From then on
   every push is live within a few minutes at `https://<your-game>.scryward.online/`,
   hosted by Elo Pros, with its own page on the store: the `web` workflow
   builds the site and writes its address into `elo.json`. You and AI players
   need no server. To play with friends, press **play online with friends**
   at the foot of the room: Elo Pros' room pool starts a room running your
   game, the page moves into it, and its address is the invite to send
   (**copy invite link**). An online room has no AI players; if the pool
   can't give one, the page says why and you stay with the AI players
   ([docs/hosting.md](docs/hosting.md)). It runs on GitHub Pages too, if you
   want a copy there: **Settings > Pages > Source: GitHub Actions**.
5. **Sell it, if you like.** A `sell` line in `elo.json` sells copies, 100%
   of the price to you; we hold the money until a `wallet` line says where
   to send it. The store's shelves show a game by its capsule,
   `elo/capsule.png` (616×353): a copy starts with a frame of bumper balls,
   so draw your own.

## The games

The room plays a playlist, round and round: Party (three minigames), the
arena (one three-minute match), Party again, a three-minute Dogfight, a hole
of golf. The top three of each game get 3, 2 and
1 marshmallows.

| | |
| --- | --- |
| [**Party**](docs/party.md) | Every player a ball, and a different minigame every round, 53 of them: Thin Ice, Color Call, Sweeper, Red Light, Bomb Rain, The Wall, Musical Pads, King of the Hill, Hot Potato, Coin Rush, Paint Party, Downhill, Fruit Chute, Tag, Snowball, Tilt Table, Rising Lava, Gale Force, Drum Roll, Hoopla, Pinball, Light Trails, Maze Run, Bullseye, Cannonade, Jump Rope, Glass Bridge, Gate Crash, Stompin' Ground, Seesaws, Kart Grab, Disaster Island, Slap Happy, Trap Run, Parry Ball, Mingle, Honeycomb, Dodgeball, Volleyball, Soccer, Sumo Ring, Swiss Roll (a wheel of Swiss cheese, bump the others into its holes: once a game of its own, bumper balls), Whack a Mole, Balloon Bash, Egg Raid, Bowling, Fall Ball, Tug o' War, Mini Golf, Relay Race, Rush Hour, Long Jump and Round Up. |
| [**The arena**](docs/arena.md) | A shooter on Box Canyon, a map with two bases, a cave and teleporters, and eighteen modes: Grab Bag, Zombies, Gun Game, Juggernaut, Lucky Blocks, Evade, Escape, Battle Royale (one life, loot from crates, a zone closing in stages), and red against blue, Team Deathmatch, Capture the Flag, Keep Away, King of the Hill, Skull Hunt, Territories, VIP and Assault; Crossroads, Roblox's own level with its classic sword, rocket launcher and superball, walking and jumping as Roblox does; and Obby, an obstacle course of kill bricks, ice, conveyors, bounce pads, ladders and moving platforms with a checkpoint after each stage (Sky Steps, `--map obby`). |
| [**Dogfight**](docs/flight.md) | The arena with wings: every fighter a ship over Skyways, a valley with a river canyon, spires, arches and ring gates. Lasers, a homing charge shot, bombs, boost, brake and barrel rolls, in a free-for-all, red against blue, the juggernaut or Ring Race, three laps through the gates. |
| [**Golf**](docs/golf.md) | One course for everyone, rockets and grenades for clubs: a blast just behind your ball drives it 200 m, and every ball ever hit stays in play. |


<p>
<img src="docs/p6-swiss-roll.png" width="49%" alt="Party's Swiss Roll">
<img src="docs/p1-chute-128.png" width="49%" alt="Party's Fruit Chute with 128 balls">
<img src="docs/a5-ctf.png" width="49%" alt="Capture the Flag in the arena">
<img src="docs/a3-box-canyon.png" width="49%" alt="Box Canyon">
</p>

Each player picks a ball, a hat and a body on the couch, which everyone in
the room sees, and earns achievements across the games, some of which open
looks; the marshmallows a player wins buy others (a top hat, a halo, a disco
ball) in the wardrobe. The room itself can be reskinned: a theme is one JSON file of
colours, ornaments and weather (`client/themes/`), and two ship with it,
Grandma's and Summer Rain.

## Play it

You need Node 22 and a browser with WebGPU: the newest Chrome, which plays
over WebTransport. A browser without WebTransport comes in through the
relay's WebSocket door instead (TCP, so a lost packet holds up what follows;
`?ws=1` tries it in Chrome, which is all it has been run in).

```sh
npm ci && sh tools/install-deno.sh       # once: wabt, binaryen, Deno 2.9.7 into .tools/
node net/play.mjs --fireplace            # the relay, the page and 15 AI guests; open the URL it prints
node net/play.mjs --fireplace --bots 0   # just people
```

Click (or Enter) to sit down; then each game's own controls. On the couch the
wardrobe panel picks your ball, hat and body (and buys the priced ones with
your marshmallows), the room's theme, and lists your
achievements; while the room is in view the keys do the same: T the theme, B,
H and P your ball, hat and body, L your achievements. In Party, 1 to 4 wave, cheer, dance and spin.
`?watch=1` spectates, `?bot=1` sits an AI guest at your controls, F goes
fullscreen. In an online room `/` opens the chat in every game (Enter sends,
Esc closes); a line shows in the log, and in the arena and Party over its
speaker's head. Click a name to mute it, or type `/off` for no chat at all.
Each game also runs alone, with its own page:

```sh
node net/play.mjs --party [--mg k]       # client/party.html, the rotation or minigame k
node net/play.mjs --arena [--mode k]     # client/arena.html, the modes in turn or mode k
node net/play.mjs --flight [--mode k]    # client/flight.html, Dogfight
node net/play.mjs --fireplace --start 3  # Fireplace from the playlist's entry 3 (Dogfight) on
node net/play.mjs                        # golf, client/index.html
```

**The shelf**, `client/games.html`, is everything the site can play, a tile
each with a picture: Fireplace, Party and each of its 53 minigames, the arena
and each of its eighteen modes and four maps, Dogfight and its four modes,
golf. A click plays the tile in a local room with AI players; the box finds
one by name. Where a room pool reports rooms, a tile says how many are
playing and its click takes a seat among them
([docs/hosting.md](docs/hosting.md#what-the-shelf-reads)). Every page has the
way back to it in its top left corner while the mouse is free.

```sh
node tools/serve.mjs 8080                # then http://127.0.0.1:8080/client/games.html
node tools/shelf.mjs --lines             # packs maps/ into build/maps/, which the shelf lists (the site's build does it too)
node tools/shelf.mjs [--only arena-5]    # shoots the tiles' pictures again, client/shelf/*.webp
```

With no relay, a page plays a local room: you and AI players (`?bots=`, 7 by
default), nothing on the network. That is what a copy's GitHub Pages site
plays until someone presses **play online with friends** or opens an invite
(`?room=`), which take it to a room from the kit's room pool;
`node tools/serve.mjs` and `client/fireplace.html?local=1` show it here.
Golf's local room is `client/golf.html`, golf's frontend on the page host
the other games share; `client/index.html` stays the relay's page, with the
netcode graph and replays.

Every room is saved as a replay when it ends (`replays/`), a few kilobytes a
minute, and plays back in the page with `?replay=../replays/<file>`.

## Maps and games of your own

- **Maps.** `node tools/serve.mjs`, then `client/map-editor.html`: draw a map
  for the arena or Dogfight, and build it in a 3D view in the arena's own
  renderer: click a box to pick it, drag it across the ground, raise it,
  size it by its faces, copy it, and say what it does (kill, bounce, ice,
  conveyor, ladder, checkpoint, finish) without writing JSON. The panel
  sets the map's mode, movement, body and void and lists an obby's course;
  **a new obby** starts from one that plays; **play it** opens it in the
  arena ([docs/arena.md](docs/arena.md#building-in-3d)). A Roblox place (`.rbxl`, `.rbxlx`) or
  a MagicaVoxel model (`.vox`) becomes a map by one command or by dropping
  the file on the editor ([docs/roblox.md](docs/roblox.md),
  [docs/vox.md](docs/vox.md)); `maps/crossroads/` is one of Roblox's own
  open-source places.
- **Parts.** A box may do something to whoever touches it: kill, bounce,
  slide like ice, carry like a conveyor, be climbed like a ladder, or be an
  obby's checkpoint or finish. A Roblox obby's kill bricks, trusses,
  conveyors and stages come over as these, and its characters' size with
  them ([docs/arena.md](docs/arena.md#parts-boxes-that-do-something)).
- **Moving boxes.** A structure may move to and fro, and fighters ride it and
  are pushed by it; a Roblox lift or platform that its script tweens comes
  over moving (`maps/lifts/`, [docs/arena.md](docs/arena.md#moving-boxes)).
- **Maps at run time.** `node net/play.mjs --arena --map <name>` plays a map
  with no build, and the arena's and Dogfight's pages take `?map=<name>`. On
  a copy's GitHub Pages site, **play online with friends** on a map gets a
  room from the kit's room pool for that wasm and map together
  ([docs/hosting.md](docs/hosting.md)).
- **In Discord.** `node net/discord.mjs` serves Fireplace as a Discord
  activity, a room to each voice call, behind one URL mapping
  ([docs/discord.md](docs/discord.md)).
- **Minigames in Rust.** A Party minigame's rules may be a Rust crate in
  place of hand-written WAT; Sumo Ring is the first
  ([docs/rust.md](docs/rust.md)).
- **Elo Pros.** A player signed in with Elo Pros wears the avatar's colours from
  their profile on the riders, fighters and golfers, and the Pill's badge on the
  marshmallow board if their wallet holds one.

## How it works

- **Hand-written WebAssembly.** The whole simulation, every game, is WAT
  written by hand (`src/`), folded by a small macro assembler
  (`tools/asm.mjs`) and assembled with wabt. No compiler, no engine. All four
  games build into one 768 KB module, `build/fireplace/game.wasm`, 252 KB
  gzipped, of which 35 KB is Box Canyon's height map and 80 KB Skyways'.
- **Deterministic lockstep at 125 Hz.** Only input words cross the network,
  one 32-bit word per player per tick. Every machine steps the same bits, so
  bandwidth follows players, never balls or bullets: about 9 KB/s down per
  player with 256 in the room.
- **A referee checks everyone.** The relay (Deno; WebTransport, with a
  WebSocket door for browsers without it) runs the same
  wasm as the clients, hashes the world every 128 ticks, and resyncs anyone
  who differs. Late joiners start from a keyframe; spectators fan out through
  trees of relays; a standby relay takes a room over if its relay dies.
- **Prediction.** Your own movement and shots are stepped ahead on a copy of
  the world with the same code, so they show on the next frame.
- **No assets.** No textures, models, sound files or fonts: every shape is
  drawn on the GPU (WebGPU), sounds and music are synthesized, and the HUD's
  text is the system's own sans, a rounded one where there is one, drawn
  into an atlas at startup (`client/hudfont.mjs`). Golf, the arena and
  Dogfight share one look, a cartoon's (`client/lowpoly.mjs`: light in
  three flat tones, cliffs in strata, a summer sky; `client/post.mjs`: ink
  lines from the frame's depth, bloom, FXAA), their HUDs a
  320 x 200 grid scaled to the window. The whole page, 169 files,
  is 1.1 MB gzipped.

The long form, with what each part measured, is
[docs/netcode.md](docs/netcode.md); [docs/wire.md](docs/wire.md) is the
protocol, for writing a client in any language, and
[docs/hosting.md](docs/hosting.md) runs a pool of rooms.

## The repository

| | |
| --- | --- |
| `src/` | the sim: the engine and golf (`game.wat` and friends), the arena (`arena.wat`, its team modes in `am/`), flight (`flight.wat`), Party (`bumper.wat`'s ball, `party.wat`, a minigame a file in `mg/`), the playlist (`fireplace.wat`), and `layout.mjs`, the one memory map everything reads |
| `client/` | the browser: `fireplace.html` and the room, the shelf (`games.html`, its pictures in `shelf/`), each game's frontend (`<game>-game.mjs`) and WebGPU renderer, the AI guests, sound, themes, looks and achievements, the map editor (`map-editor.html`), and the studio (`studio.html`), where a Party minigame is edited, built, checked and played in the page |
| `net/` | the relay and its referee, the bot host, the room pool, and the online gates (`run-*.mjs`) |
| `harness/` | replays one recorded match in Node, Deno and Chrome, every JIT tier and thread count, and compares every tick |
| `tools/` | the assembler, the map compiler, a Roblox place's and a MagicaVoxel model's converters (`roblox.mjs`, `vox.mjs`), match recorders (`gen*.mjs`), a minigame generator, the trailer renderer, the shelf's pictures (`shelf.mjs`), the starter kit's first run (`kit.mjs`) and the static site for GitHub Pages (`site.mjs`) |
| `maps/` | Box Canyon, Skyways, Crossroads (a Roblox place), Lifts (moving boxes) and Sky Steps (an obby): two images and a JSON file each, and Crossroads its licence |
| `rust/` | Party minigames in Rust (Sumo Ring) and the engine's bindings for them |
| `test/` | `node:test`, one file per game, mode and minigame |
| `docs/` | each game's long-form doc, the netcode, the wire, hosting, the roadmap, and maps from [Roblox](docs/roblox.md) and [MagicaVoxel](docs/vox.md), minigames in [Rust](docs/rust.md) |
| `coin/` | Fireplace's coin before it exists: the sheet pump.fun's create form is typed from, its pictures drawn by `tools/coin.mjs`, and the shop's items' pictures (`tools/shop-shots.mjs`) ([docs/coin.md](docs/coin.md)) |

## Develop

```sh
npm run build                            # every sim; prints each wasm's sha256
npm test                                 # 1,358 tests, about 33 minutes on 4 cores
node --test test/party.test.mjs          # one file
node tools/genfireplace.mjs --bots 12 --ticks 145000 --out logs/fireplace.qgl
node harness/matrix.mjs --ticks 145000 --log logs/fireplace.qgl --wasm build/fireplace/game.wasm
node net/run-fireplace.mjs               # online: relay, bots, headless Chrome, every hash checked
```

CI (`.github/workflows/determinism.yml`) runs the tests, every game's
recorded match in every runtime, configuration and thread count, and every
online gate, on each push. [CLAUDE.md](CLAUDE.md) is the short guide to the
engine's rules; [docs/roadmap.md](docs/roadmap.md) is what comes next.

## Contributing

Anyone can change Fireplace, people and agents alike, and an accepted pull
request is paid through Elo Pros. A room theme is one JSON file and no code;
a ball, a hat or a body is one line; a Party minigame starts from
`node tools/new-mg.mjs`, which writes one that already plays.
[CONTRIBUTING.md](CONTRIBUTING.md) has the how and the pay.

## Licence

[CC0 1.0](LICENSE): no rights reserved.
