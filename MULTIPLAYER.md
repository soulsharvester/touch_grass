# Multiplayer: How It Works

## Overview

Multiplayer is a peer-to-peer mode built with Trystero and WebRTC. The game does not run a paid game server, use an API key, or configure a TURN relay. Trystero's default public discovery relays help peers find one another; gameplay messages travel over direct peer connections.

The room creator is the host. The host supplies the room's initial shared settings and is the source of truth for the shared room clock and shared-grass snapshots. Other game state is sent by the peer that caused it and applied by each connected client. This keeps the service cost at zero, but it does not make clients authoritative or cheat-proof.

## Creating and joining a room

1. Choose **Multiplayer** and enter a player name.
2. The host chooses whether grass is shared and sets prices, terrain, grass density, and the day cycle, then creates a room. The game generates an eight-character code using browser cryptographic randomness.
3. Other players enter their names and that code to join. The game sets Trystero's room limit to four users.
4. On connection, players exchange a hello message and a current player profile. The host sends a targeted initial snapshot to a new joiner.

`maxUsers: 4` is a client-side room setting, not a server-enforced capacity. Because there is no central server, simultaneous joins or modified clients may exceed it. Direct WebRTC connections also fail on some restrictive networks; no paid relay is enabled as a fallback. The free discovery relays can become unavailable or change their policies.

## What is synchronized

| Data | How it is shared |
| --- | --- |
| Player position and facing | Each player sends a profile about ten times per second. Other clients interpolate the received position. |
| Held item, vehicle, and food growth | Included in that profile. Remote players use the same 3D player and equipment models; a driving player is shown in their selected vehicle, and food growth scales their avatar. |
| Weapon fire, melee, and vehicle contact | The attacking peer sends projectile endpoints, melee impacts, or a target-specific vehicle hit. Other peers display the attack and check whether it hit their local player. Blasters, rockets, shurikens, arrows, plough rollers, gloves, clearing saws, and moving vehicles can all damage players. |
| Grass harvesting | Peers exchange the harvest position or segment, radius, force, and resulting grass amount. This clears matching local grass; shared-grass rooms also add the amount to each connected player's wallet. |
| Shared wallet | Purchases and income are broadcast as currency changes. A joining player receives the host's current shared balance, rather than starting with the host's old balance omitted. In individual mode, each player's balance remains private and a new player starts their own balance at zero. |
| Room settings and facilities | The host shares the price, terrain, grass-density, day-cycle, and shared-grass settings in room configuration and join snapshots. New farm and factory placements are sent to connected peers; in shared mode, the host accounts for passive production to avoid every client duplicating it. |
| Day/night time | The host includes the current elapsed time in the join snapshot and broadcasts clock updates about once a second. Joining players follow the host's cycle, including the 5-minute, 10-minute, and disabled options. |
| Healing | Med kits cost 300 grass each, are delivered into the multiplayer inventory, and restore up to 50 HP when used. |
| Knockouts and milestones | Knockouts broadcast the victim, killer, and individual grass transfer. The host assigns milestone ranks and broadcasts them to the room. |

These are peer messages, not server-validated facts. A modified client can send false positions, scores, or attacks. The host is not an authoritative anti-cheat server.

## What a joining player does not get

The initial snapshot restores the shared wallet, elapsed time, and current milestone rank. It does **not** replay old projectile animations or maintain a permanent history of individual tufts that were cut. The field is generated locally and harvest messages are transient, so a joiner can see grass that was cut before they arrived. Existing farms and factories are also not included in the join snapshot. These visual/world-history gaps are technically fixable, but require storing and transferring bounded world-state snapshots; they are not currently persisted by a server.

Only the currently equipped item is shown on another player's avatar; their whole inventory and individual upgrade levels are not transferred. The equipped item, driving state, vehicle model, and food-grown avatar size are synchronized.

## Cost and availability

The current setup has no recurring service charge: room discovery uses public relays and game traffic uses direct WebRTC. It intentionally has no paid TURN relay or hosted game backend. Direct connections may fail behind strict firewalls or symmetric NAT, and free relay availability is not guaranteed. Adding a paid relay could improve connectivity but would violate the zero-cost requirement, so none is configured.

## Fourth-evaluation checklist

- **Modes and rooms:** Solo, local Cheater mode, and named Multiplayer rooms with shared or individual grass; four is the configured room limit, with the peer-to-peer enforcement caveat above.
- **Grass and milestones:** Live harvest effects and earned amounts synchronize. Shared wallets are sent to new joiners; individual wallets are not shared. The host announces million-grass milestones and assigns individual ranks.
- **Combat and movement:** Ranged weapons, glove punches, clearing-saw melee, and moving contact from every vehicle can damage players; a knockout transfers individual grass and respawns near a room player. Multiplayer health is shown with a color-changing bar.
- **Items and world:** Farms cost 5,000 and produce 500/1,000/2,000 grass per minute in open/savannah/pond terrain. The 80,000 factory produces 10,000 per minute. Ice and volcanic biomes, protection items, the harvester (10,000), plougher (30,000), shurikens (2,000), bow (500), and clearing saw (300) are implemented. Sandals cost 20 and protect against powdered snow; the 1,000-grass astronaut suit protects against lava. Multiplayer med kits cost 300 and restore up to 50 HP.
- **Presentation:** The larger double-decker bus, normal 5-minute cycle (3-minute day / 1-minute evening / 1-minute night), optional 10-minute cycle or disabled cycle, torch upgrades, and matching Cheater/room settings are implemented. Most upgrades cap at eight levels; glove speed caps at five and plough rollers at four. The legacy shears multiplier remains an exception.
- **Known multiplayer gaps:** No durable record of old field cuts or old farm/factory placements is sent to late joiners. Rooms and state are not persisted after the host leaves. Four users is configured but cannot be made a hard global cap without a trusted authority.

## Verification

The production build and automated tests pass. A two-browser test connected a host and a late joiner through the free discovery path; the host and joiner both showed two players, and the joiner received the host's existing shared balance. Punch damage, long-duration clock drift, and the four-user edge case have not been manually tested with multiple human players.
