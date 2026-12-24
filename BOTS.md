# Bots: How They Work

This guide describes the bot game mode and the bots that a multiplayer host can add to a room. Both use the same bot simulation; multiplayer guests receive the host's bot state and attack events rather than running a second copy of the AI.

## Code map

| File | Responsibility |
| --- | --- |
| [`src/game/Game.ts`](./src/game/Game.ts) | Owns bot records, spawns them, runs their AI and combat, handles purchases and deaths, and publishes the leaderboard. |
| [`src/game/Player.ts`](./src/game/Player.ts) | Supplies the rendered character and common movement, tool, vehicle, growth, health-display, and punch behavior used by each bot. |
| [`src/game/GrassField.ts`](./src/game/GrassField.ts) | Finds grass targets, resolves movement against terrain, and harvests grass along each bot's movement path or at a projectile impact. |
| [`src/game/types.ts`](./src/game/types.ts) | Defines `GameMode`, `BotIntelligence`, `BotRoomSettings`, tool and upgrade types, and the UI-to-game callback signatures. |
| [`src/game/UI.ts`](./src/game/UI.ts) | Reads bot mode and room bot settings from the setup form, and renders leaderboard entries. |
| [`src/game/botNames.ts`](./src/game/botNames.ts) | Provides the names assigned as bots are spawned. |
| [`index.html`](./index.html) and [`src/style.css`](./src/style.css) | Define the bot setup controls, in-game HUD, leaderboard layout, and responsive presentation. |

`BotPlayer` is an interface local to `Game.ts`, not a separate class. Each bot record contains a `Player` instance plus the bot's AI, economy, combat, and respawn state. The `Game` instance stores these records in its `bots: Map<string, BotPlayer>`.

## Starting bots

The setup screen offers a bot game and lets the player choose 0–4 bots, friendly or hostile behavior, a hostility setting, intelligence, shared or individual grass, and whether items and upgrades are lost on death.

1. `UI` reads those controls and calls the `startBots` callback from `GameCallbacks` in `types.ts`.
2. `Game.startBots()` sets `gameMode` to `"bot"`, stores `botSharedGrass`, `botLoseItemsOnDeath`, and `multiplayerBotSettings`, resets the session, and opens the game HUD.
3. `Game.spawnBots()` creates each `BotPlayer` record and a corresponding `Player` scene object. The record starts with 100 health, no items, no upgrades, zero grass and K/D, and initialized decision and cooldown timers.
4. The animation loop calls `updateBots(delta)` while a bot game is playing.

The same `spawnBots()` method is used by `createMultiplayerRoom()`. A room host creates the configured bots after opening the room; joining players do not spawn or simulate their own bots.

## The per-frame AI

`Game.animate()` caps the frame delta and, while the game is playing, calls `updateBots()` in bot mode or in multiplayer when this peer is the host and has bots. This makes the host the sole simulation owner for multiplayer bots.

`updateBots()` handles each living bot in broad steps:

1. **Timers and respawns:** updates thinking, attacks, grace periods, inventory cycling, contact cooldowns, income, and respawn timers. A defeated bot is hidden for three seconds, then restored at full health near the player.
2. **Target choice:** on a think interval, the bot looks for grass with `GrassField.findGrassTarget()` and otherwise uses a formation point near the group. Friendly bots forage and follow. Hostile bots look for a nearby player or another hostile bot within the fixed 28-unit acquisition range; they skip defeated bots and do not fight friendly bots.
3. **Movement and harvesting:** the bot selects a movement vector, updates its `Player`, resolves terrain collision through `GrassField.resolveMovement()`, and harvests along its previous-to-current position segment. Rewards are truncated to whole grass blades.
4. **Purchases and upgrades:** `botInvest()` periodically spends either the bot's own blades or the shared wallet. Friendly and hostile bots have different purchase priorities; hostile expert bots can prioritize equipment based on the player's current weapons or vehicle.
5. **Combat and presentation:** hostile bots attack only during an active engagement and inside the range for the selected hostility setting. `Player` supplies the common avatar, held tool, vehicle, health display, and punch animation.

If a bot gets stuck, `stuckElapsed` causes it to pick a short detour. `trickElapsed`, `trickKind`, and `trickRemaining` occasionally add an idle, circle, wander, or jump action. They do not replace the target or combat state.

## Behavior, hostility, and intelligence

These are separate settings in `BotPlayer`:

- **Behavior (`hostile`):** friendly bots prioritize gathering and do not acquire combat targets. Hostile bots can target the player or other hostile bots, and can attack remote human players when running on a multiplayer host.
- **Hostility (`easy`, `medium`, `hard`):** changes the hostile engagement distance (12, 20, or 28 world units) and attack cadence. Hard attacks use the full rate; medium and easy use lower rates.
- **Intelligence (`basic`, `smart`, `expert`):** changes forage radius, movement speed, aim accuracy and prediction, engagement duration, the number of attack attempts in an exchange, and the pause before re-engaging. Basic / smart / expert accuracy values are 0.45 / 0.72 / 0.92. Experts lead moving targets more accurately; non-expert aim may add a miss offset.

The implementation is in `updateBots()`: `foragingRadius`, `intelligenceScale`, `accuracy`, `predictionFactor`, `engagementElapsed`, `exchangeLimit`, and `graceElapsed` are the principal values. Exchange counts and several behavior timers use randomness, so the same settings do not make a bot's exact decisions deterministic.

## Tools and combat

`chooseBotTool()` selects one current tool from the bot's owned items. The bot may cycle to another owned item over time, but `updateBots()` equips one selected tool at a time; when that tool changes between a vehicle and a non-vehicle, the bot enters or exits driving mode accordingly.

Hostile combat uses the same target-selection and attack path against players and hostile bots:

- At close range, the bot punches; bare fists deal 10 damage and gloves deal 20.
- Ranged tools create projectiles and use the same impact callback for grass harvesting and target damage. A rocket is capped at 50 damage; other projectile values are lower.
- Driving contact and vehicle-to-vehicle contact are handled as separate collision attacks.
- `hitsInExchange`, `exchangeLimit`, `attackCooldown`, and `graceElapsed` constrain repeated attacks. Thus bots fighting bots use the configured difficulty/intelligence rules rather than a separate, unrestricted damage loop.

`damageBot()` applies damage, updates the bot's health display, and handles a knockout. A defeated bot increments its deaths, is hidden during the respawn delay, and drops its individual grass to the killer when grass is not shared. Bot killers receive a kill and the transferred grass; a player killer receives the corresponding kill and grass. The host also broadcasts bot knockouts to the room. When `botLoseItemsOnDeath` is enabled, the bot's items, upgrades, tier, passive income, and growth are cleared before it resumes.

When a bot knocks out the local player, `damageBotModePlayer()` increments the player's deaths and the bot's kills, transfers the player's individual grass to the bot, applies the optional player loadout loss, and respawns the player near that bot. Shared-grass mode does not transfer an individual balance.

## Multiplayer bot replication

In a multiplayer room, only the host calls `updateBots()`. The host's `updateMultiplayer()` sends a `botState` event about every 0.1 seconds with position, facing, health, grass, selected tool, vehicle, growth, and K/D. A guest converts each accepted bot state into a remote `Player` view held in `remotePlayers` under a `bot:<id>` key.

The host also sends `botAttack` events so guests can show bot projectiles. When an attack hits a remote human, the host sends a targeted `botHit`; the target client applies damage locally and reports a resulting knockout through the normal multiplayer knockout event. Details about message validation, event routing, and the limits of this peer-hosted authority are in [`MULTIPLAYER.md`](./MULTIPLAYER.md).

## Leaderboard

`Game.updateLeaderboard()` combines the local player's values, remote player profiles, and (in bot mode or on the multiplayer host) the host's bot records. It passes entries to `UI.updateLeaderboard()`, which sorts them by grass and kills and renders grass, kills, and deaths. In multiplayer, guests see bot K/D and grass through the replicated `botState` profiles.

## Related settings

The setup UI is wired in `UI.ts`; the shared data shape is `BotRoomSettings` in `types.ts`. In multiplayer, the host's `botSettings` travel in a `config` event. The values include `count`, `behaviour`, `hostility`, `intelligence`, and `loseItemsOnDeath`. `MultiplayerSession.isMultiplayerEvent()` validates the settings before `Game` applies them.
