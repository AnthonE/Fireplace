# Fireplace in Discord

Fireplace runs as a Discord activity: someone in a voice channel opens it
from the App Launcher, everyone who joins sits down in the same living room,
and the room plays through the games. Each activity instance (one call's
session) is a room of its own, with 7 AI guests in it so two friends have a
roomful.

It has run against a stand-in for Discord (`net/run-discord.mjs`), never yet
inside Discord itself. What is left for the first real launch is
[below](#not-measured-yet).

## Try it, from your own machine

The server is one process, and Discord needs one address for it. A tunnel
gives it one:

```sh
npm run build                                         # once, and after each pull
node net/discord.mjs                                  # listens on 127.0.0.1:61270
cloudflared tunnel --url http://127.0.0.1:61270       # prints https://<words>.trycloudflare.com
```

Then, in the [developer portal](https://discord.com/developers/applications):

1. **New Application**, named Fireplace.
2. **Activities > Settings**: enable Activities. Leave iOS and Android
   unticked for now.
3. **Activities > URL Mappings**: prefix `/`, target
   `<words>.trycloudflare.com` (no `https://`). That one row is all; the page,
   the wasm and the room's socket all go through it. Leave the Application
   URL Override off.
4. In Discord, **User Settings > Advanced > Developer Mode** on, join a voice
   channel, and open Fireplace from the App Launcher (the rocket).

You, and anyone on the app's team, see it in the launcher from then on
([Discord's guide](https://docs.discord.com/developers/activities/development-guides/local-development.md)).
Take the mapping out when the tunnel closes: somebody else may be given that
address.

No bot, no OAuth, no secret: the page asks Discord for nothing that needs a
scope, so nobody sees a consent dialog.

## On the game box

```sh
node net/discord.mjs net/discord.example.json   # from the repo, beside rooms.mjs
```

```nginx
location /activity/ {
  proxy_pass http://127.0.0.1:61270/;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_read_timeout 1h;
}
```

The mapping's target is then `game.elopros.com/activity`. Nothing else needs
opening: the relays listen on loopback only (61320-61335, and their bots'
door 20 above).

| Setting | Default | |
| --- | --- | --- |
| `listen` | `127.0.0.1:61270` | |
| `home` | the request's own Host | this server's address outside Discord, for the way out below; set it behind a path |
| `max_rooms` | 8 | instances at once; past it a page plays its local room and says so |
| `max_players` | 32 | a room, its guests included |
| `bots` | 7 | AI guests a room |
| `idle_s` | 60 | a room nobody is in stops after this |

A room is a relay (about 115 MB, 16% of a core with four in it,
[hosting.md](hosting.md)) and a bot host. An instance's name is taken as it
comes: anyone who finds the address can open rooms with made-up ones, up to
`max_rooms`. Discord's
[instance API](https://docs.discord.com/developers/activities/development-guides/multiplayer-experience.md)
would tell a real one from another, with a bot's token; nothing asks it yet.

## What Discord's frame changes

Read off four live activities' own hosts (`<app>.discordsays.com`) on
2026-12-28, and Discord's docs the same day:

- **Everything goes through Discord's proxy**, by https and WebSocket.
  WebTransport is not carried. So the page uses the relay's WebSocket door
  ([wire.md](wire.md#transports)) at `/ws/<instance>`, though Discord's
  Chromium has WebTransport. On TCP a lost packet holds up what follows it,
  so a bad connection shows sooner here than on the web page.
- **The proxy writes the page's Content Security Policy.** `connect-src` is the
  app's own host and Discord's, so the Elo Pros sign-in, which loads from
  elopros.com, is not offered, and neither is the kit's room pool. Wasm,
  workers from the page's own files and inline scripts (it adds its nonce to
  them) are let through. Other headers come through as sent.
- **The frame is not cross-origin isolated**, since Discord's own page isn't,
  and COOP, COEP and `coi.js` can't change that from inside. Shared memory
  between the page and its workers needs it. There are two ways, and the page
  takes the first that works:
  1. `Document-Isolation-Policy: isolate-and-require-corp`, which the server
     sends on everything, isolates a frame by itself. Chromium knows it from
     137 on the desktop; measured on Chrome 141, 148 and 159, and it did
     nothing in a build that gives sites no process of their own. The page is
     then what it is on the web.
  2. Otherwise the net and sim workers' scripts run in the page itself, on a
     plain memory (`client/inpage.mjs`): the same code, the same bits, one
     thread. This now goes for every page on `client/host.mjs` that can't be
     isolated, in Discord or not; `?inpage=1` forces it.
- **No WebGPU, no picture.** The renderers have no WebGL path. Such a page asks
  Discord for its hardware-acceleration dialog and offers **play in your
  browser**, which opens the same room in a tab, so that friend is still in
  the game.

`client/discord.mjs` is the page's side of Discord's `postMessage` protocol,
the handshake and three commands of the Embedded App SDK 2.5.0, by hand (this
repo takes no new dependencies).

## The gate

`node net/run-discord.mjs` (about 75 s) stands in for Discord: a page on
another site frames the activity, answers its handshake, and proxies it with
the policy above. Last run: a friend with workers, a friend on one thread and
a third in a browser tab met in one room, and every interval hash they shared
was equal; the tab was opened by the page of someone with no WebGPU; a second
instance got its own room, a third past `max_rooms` its local one; a room
everyone left stopped, and the instance got another when somebody came back;
the policy refused nothing. The one-thread page had 9 late words in all, none
of them in its last 10 s of play (420 before the pipelines were compiled off
the page's thread, `client/pipelines.mjs`).

## Not measured yet

- Discord itself: whether its desktop app hands `Document-Isolation-Policy`
  and WebGPU to the frame as Chrome does, and what its proxy adds to the
  round trip. The page works out the first by itself; `__qa.state()` in the
  frame's console says which way it went (`shared`).
- Phones. The controls are there ([fireplace.md](fireplace.md)), and the page
  asks for landscape, but no phone's Discord has opened it.

## Not done

- **Names.** A friend is P1, P2, as any guest is. Discord names a player only
  to an app they have let in (OAuth, a client secret on the server), and the
  relay then needs a way to take that name from the server.
- Fireplace's coin, items and ratings: they need a wallet's sign-in.
