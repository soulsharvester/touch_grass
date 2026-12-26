# Touch Grass

A small, browser-based Three.js game about walking through an endless field and collecting grass blades.

## Play locally

```sh
npm install
npm run dev
```

## Upload to itch.io

Build the browser game and create a ZIP with `index.html` and its assets at the archive root:

```sh
npm run build:itch
```

Upload `touch-grass-itch-compatible.zip` to a new itch.io project, set the project kind to **HTML**, and enable **This file will be played in the browser** for the uploaded ZIP.

## Build a Windows executable

On Windows, build a portable `.exe` with:

```powershell
npm install
npm run build:windows
```

The executable is created in `release`. It includes the game and does not require a separate installer.

## Controls

- **WASD / arrow keys**: Move
- **Space**: Jump; landing and movement both harvest grass
- **P**: Switch between first- and third-person views
- **E**: Enter or leave an owned vehicle
- **Left click / F**: Punch or fire an equipped weapon
- **Escape**: Pause or resume
- **Field shop**: Buy and equip tools with collected blades

The field streams in as you explore, and cleared grass tumbles away before growing back. Items arrive by drone; walk up to the dropped package to collect your purchase. The shop includes new weapons, vehicles, a harvester, a plougher, farms and factories, a torch, and an astronaut suit. Ice and volcanic regions add terrain hazards, while the day/evening/night cycle changes the lighting.

## Game modes and multiplayer

Choose **Solo**, **Cheater**, or **Multiplayer** from the start menu. Cheater mode offers local price, terrain, and grass-density options. Multiplayer supports up to four people in a room, with either shared grass or individual scores. Create a room and share its eight-character code, or enter a friend's code to join. Players can harvest together, see each other move, and use vehicles and weapons against one another.

Multiplayer uses Trystero's free public discovery relays to find peers and direct WebRTC connections for gameplay. It does not use a paid game server, account, API key, or TURN relay, so it has no service bill. Direct peer-to-peer connectivity is not possible on every network, and the free public discovery relays are not guaranteed to be available indefinitely.

Because there is no authoritative game server, multiplayer state is peer-hosted and is not cheat-proof.

See [BOTS.md](./BOTS.md) for bot setup, AI, combat, and multiplayer replication. See [MULTIPLAYER.md](./MULTIPLAYER.md) for the networking libraries, message flow, synchronized state, cost constraints, and limitations.

## Publish with GitHub Pages

The included GitHub Actions workflow builds and deploys the site whenever code is pushed to `main`. In the repository settings, open **Pages** and set the build source to **GitHub Actions**. The workflow publishes the generated `dist` folder; Vite uses relative asset URLs so the game works at the repository’s Pages URL.

If the first deployment ran before Pages was enabled, rerun **Deploy to GitHub Pages** from the repository’s **Actions** tab after selecting the GitHub Actions source.
