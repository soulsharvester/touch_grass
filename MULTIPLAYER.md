# Multiplayer: Architecture and Data Flow

## Overview

Multiplayer is a peer-to-peer mode built with [Trystero](https://github.com/dmotz/trystero) and browser WebRTC connections. Trystero provides room discovery and a room/action messaging API; peers exchange gameplay messages over direct connections when their networks allow it. The game does not configure a hosted game server, account system, API key, or TURN relay. Public discovery relays help peers find each other, but they are not a server that validates gameplay.

The room creator is the **host**. Each peer simulates its own human-controlled player. The host additionally simulates room bots and owns the shared room clock and room configuration. Other peers render the host's bot updates. This is a lightweight peer-hosted design, not an anti-cheat architecture: clients can modify their code or send false but structurally valid events.

## Files and responsibilities

| File | Role in multiplayer |
| --- | --- |
| [`src/game/MultiplayerSession.ts`](./src/game/MultiplayerSession.ts) | Wraps Trystero room creation/joining and messaging; declares `NetworkPlayer` and `MultiplayerEvent`; validates incoming event shapes. |
| [`src/game/Game.ts`](./src/game/Game.ts) | Owns the live `MultiplayerSession`, local and remote state, room handshake, event handling, host bot simulation, synchronization timers, damage, death, and leaderboards. |
| [`src/game/Player.ts`](./src/game/Player.ts) | Creates the Three.js player model used for the local player, remote human players, and remote bot representations. |
| [`src/game/types.ts`](./src/game/types.ts) | Defines shared game types such as `BotRoomSettings`, `CheaterOptions`, `ToolId`, `VehicleId`, and `GameCallbacks`. |
| [`src/game/UI.ts`](./src/game/UI.ts) | Reads room and bot settings from the forms and calls `GameCallbacks`; renders multiplayer health, player count, compass, and leaderboard. |
| [`index.html`](./index.html) and [`src/style.css`](./src/style.css) | Define the room setup controls and multiplayer HUD elements. |

`package.json` lists `trystero` as the networking dependency and `three` as the rendering dependency. `Game` does not use a game-server SDK: it creates a `MultiplayerSession` and delegates room transport to it.

## Connection lifecycle

1. **UI collects settings.** `UI.createRoom()` sanitizes the player's name and reads the shared-grass checkbox, `CheaterOptions`, and `BotRoomSettings`. `UI.joinRoom()` reads a room code and player name. Both report errors through the multiplayer status element.
2. **Game configures the session.** The `GameCallbacks` wired in the `Game` constructor connect the UI to `createMultiplayerRoom()` and `joinMultiplayerRoom()`. The host stores its room options and bot settings before opening its session.
3. **Trystero joins a room.** `MultiplayerSession.create()` generates an eight-character code using `crypto.getRandomValues()` and calls `connect()`. `join()` normalizes a typed code first. `connect()` calls Trystero's `joinRoom()` with the app ID, `maxUsers: 4`, and the room code, then creates the `"touch-grass-game"` action with `room.makeAction()`.
4. **Room readiness establishes the local peer ID.** Once `room.ready` resolves, `MultiplayerSession` calls `room.getSelf()` and stores `userId`. Peer join, peer leave, and transport error callbacks are forwarded to `Game`.
5. **Peers exchange profiles and configuration.** `Game.sendNetworkProfile()` sends a `hello` event and the first `player` profile. The host responds to a hello with `config` and a targeted `snapshot`; its peer-join callback also publishes the current room configuration. The snapshot initializes the new peer's shared wallet (zero for an individual-grass room), elapsed time, and milestone rank.
6. **Peers leave cleanly.** `MultiplayerSession.leave()` leaves the Trystero room and clears the local room/action/user ID. `Game.quit()` and starting a non-network game use this to stop multiplayer.

The configured four-user room limit is a client-side Trystero option; without a trusted authority it is not a globally enforced cap. Some firewalls or NAT configurations prevent direct connections. Public discovery relay availability is also outside the game's control.

## State and ownership

### A local human player

`Game.createNetworkPlayer()` builds the `NetworkPlayer` profile containing `name`, position (`x`, `z`), `yaw`, `hp`, integer `blades`, `equipped`, `growth`, `vehicle`, `driving`, `speed`, `kills`, and `deaths`. `Game.updateMultiplayer()` sends this profile about every 0.1 seconds.

### Remote players

`Game.remotePlayers` maps each peer ID to a `RemotePlayerView`, containing a `Player` object for rendering and the latest `NetworkPlayer` state. `ensureRemotePlayer()` creates the view when a `hello` or `player` event arrives; `updateRemotePlayers()` moves the visible model toward the received state. The peer that owns a human-controlled player sends that player's profile.

### Room host

`MultiplayerSession.isHost` identifies the room creator. The host's `Game` instance:

- stores and sends `multiplayerBotSettings` and room `CheaterOptions`;
- simulates configured bots and publishes their states;
- broadcasts the room clock about once per second;
- acts as the room's coordinator for milestone ranks and the targeted join snapshot.

Other room state is still generally peer-reported: there is no remote authoritative service that verifies a player's position, harvest, purchase, or attack.

## Event protocol

`MultiplayerEvent` is a TypeScript discriminated union in `MultiplayerSession.ts`. Every received event is passed through `isMultiplayerEvent()` before `Game.handleMultiplayerEvent()` sees it. The guards check allowed event kinds, finite/bounded coordinates, integer grass and K/D values, valid tools/vehicles/settings, and other shape constraints. These checks protect against malformed payloads; they do not prove that the sender is honest.

| Event | Producer and consumer behavior |
| --- | --- |
| `hello` | Announces a peer's name, host role, shared-grass mode, and room options. The host uses it to identify a joiner and return configuration plus a targeted snapshot. |
| `player` | Carries a human peer's latest `NetworkPlayer` profile. Other peers update or create its remote view. |
| `config` | Host broadcasts room `CheaterOptions` and `BotRoomSettings`; guests accept it only from the host peer they identified. |
| `snapshot` | Host sends an initial shared balance, clock, and milestone rank to one joining peer, identified by `target`. |
| `clock` | Host periodically publishes elapsed game time; guests copy it while following that host. |
| `harvest`, `currency` | Replicate field cuts and wallet changes. Harvest includes a position or segment, radius, force, and resulting integer amount. |
| `attack`, `melee`, `vehicleHit` | Carry projectile endpoints, melee origin/target, or a target-specific vehicle collision. Receiving peers display or resolve effects against their local game state. |
| `knockout` | Reports victim, killer, victim name, and individual grass transfer. Peers update the affected K/D/grass entries and the victim respawns. |
| `farm`, `factory` | Replicate new facility placements. In shared-grass mode, the game avoids duplicating passive income across peers. |
| `milestone` | Peers report reaching the goal; the host assigns and broadcasts the room rank. |
| `botState`, `botAttack`, `botHit` | Host sends bot profiles and projectile visuals; a targeted `botHit` tells a remote player's client to apply bot damage. |

The `"touch-grass-game"` Trystero action is the transport channel for these events. `Game` decides what each event means and whether it applies to the local player, the host's simulation, or a remote visual.

## Host bots

The host can choose 0–4 bots and their behavior, hostility, intelligence, and loss-on-death setting. `BotRoomSettings` in `types.ts` is sent in the host's `config` event. On the host, `Game.createMultiplayerRoom()` stores the settings and calls `spawnBots()`. The host's game loop alone calls `updateBots()`.

About every 0.1 seconds, `updateMultiplayer()` sends each bot's current profile as a `botState` event. A guest stores that bot as a remote player under a `bot:<id>` key, so its appearance and displayed state follow the host. `botAttack` events reproduce projectile visuals on guests. For a bot attack against a remote human, the host sends a targeted `botHit`; the target guest applies the hit and sends the resulting knockout through the usual event flow.

Bot target selection and attack rules—including bot-versus-bot combat—are documented in [`BOTS.md`](./BOTS.md).

## Grass, facilities, combat, and knockouts

- **Shared and individual grass:** `Game.multiplayerSharedGrass` selects the wallet model. In shared mode, replicated harvest rewards and currency changes affect every peer's wallet. In individual mode, each player's balance remains private; a knockout transfers the victim's individual grass to the killer.
- **Harvesting:** harvest events provide enough geometry for peers to clear the same local field area. They include the amount earned so shared wallets can be updated consistently.
- **Facilities:** new farms and factories are broadcast, but existing placements are not serialized into the join snapshot. Shared passive income is applied by the host rather than independently credited by every peer.
- **Combat:** each peer sends attack intent/effect data through `attack`, `melee`, or `vehicleHit`. The receiving game resolves attacks against its local player. Host bot attacks use the separate `botAttack`/`botHit` path. Multiplayer health is held in `Game.multiplayerHealth`.
- **K/D:** `kills` and `deaths` are included in human profiles and bot states. `Game.updateLeaderboard()` combines local, remote, and (on the host) bot records; `UI.updateLeaderboard()` displays grass, kills, and deaths.
- **Healing:** multiplayer med kits are inventory consumables that restore up to 50 HP.

## What joining does not restore

The targeted initial snapshot contains the shared wallet when applicable, elapsed time, and milestone rank. It does not replay old projectile effects, store a durable history of harvested tufts, or include existing farm/factory placements. The field is generated locally, so a joiner may see grass that was cut before joining. The entire inventory and individual upgrade levels are not replicated; the currently equipped tool, vehicle, driving state, and growth are.

Rooms and game state are not persisted after the host leaves. Solving these gaps would require bounded world snapshots or durable server-side state, neither of which exists in this peer-hosted design.

## Cost and security boundaries

The game has no recurring game-service charge: it uses public discovery relays and direct peer connections, with no paid TURN relay or hosted game backend. Direct connectivity and relay availability are not guaranteed.

Because there is no trusted server, event validation is not anti-cheat. A modified client can send false but well-formed profiles, scores, or attacks; `maxUsers: 4` also cannot enforce a global room limit against modified or simultaneous clients.

## Verification

The multiplayer event schema is covered by [`tests/MultiplayerSession.test.js`](./tests/MultiplayerSession.test.js). The production build and automated tests can be run with `npm run build` and `npm test`. The automated suite does not replace a live multi-peer test for connection quality, combat timing, or late-join behavior.
