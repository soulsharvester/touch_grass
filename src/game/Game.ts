import * as THREE from "three";
import { DroneDelivery } from "./DroneDelivery.js";
import { FarmSystem } from "./FarmSystem.js";
import { GrassField } from "./GrassField.js";
import { MultiplayerSession, sanitizePlayerName, type MultiplayerEvent, type NetworkPlayer } from "./MultiplayerSession.js";
import { OpeningCutscene } from "./OpeningCutscene.js";
import { Player } from "./Player.js";
import { ProjectileSystem } from "./ProjectileSystem.js";
import { ShopIconGallery } from "./ShopIconGallery.js";
import { UI } from "./UI.js";
import { createUpgradeLevel } from "./types.js";
import type { BotIntelligence, BotRoomSettings, CheaterOptions, FieldBiome, GameCallbacks, GameMode, ShopItem, ToolId, VehicleId, WeaponKind, UpgradeLevel } from "./types.js";
import { BOT_NAMES } from "./botNames.js";

const SHOP_CATALOG = ([
  { id: "saw", name: "Clearing saw", price: 300, description: "Harvest a wide circle of grass; upgrade its reach." },
  { id: "bow", name: "Bow and arrow", price: 500, description: "Charge a shot to send an arrow through distant grass." },
  { id: "torch", name: "Trail torch", price: 500, description: "A permanent light for the dark hours; upgrade its brightness." },
  { id: "astronaut", name: "Astronaut suit", price: 1000, description: "Walk safely over lava without equipping it." },
  { id: "gloves", name: "Garden gloves", price: 50, description: "Punch through a bigger patch with a little extra force." },
  { id: "mower", name: "Lawnmower", price: 300, description: "A slow ride that mows a wide strip. Upgrade its speed and clearing power." },
  { id: "floats", name: "Pond floats", price: 350, description: "Keep your feet dry around ponds while these are in your inventory." },
  { id: "sandals", name: "Trail sandals", price: 20, description: "Walk faster and cross powdered snow safely; upgrades reach eight times your normal speed." },
  { id: "medkit", name: "Med kit", price: 300, description: "A multiplayer consumable that restores up to 50 HP." },
  { id: "shuriken", name: "Shurikens", price: 2000, description: "Throw sharp stars through grass; upgrade speed and harvest power." },
  { id: "shears", name: "Big snippers", price: 500, description: "A wider reach and more blades for every sweep." },
  { id: "food", name: "Field food", price: 500, description: "Grow larger each time you collect a serving." },
  { id: "blaster", name: "Grass penetrator", price: 1000, description: "Fire a faster spread of grass-clearing shots." },
  { id: "rocket", name: "Rocket launcher", price: 1500, description: "A flying rocket clears a wide patch on impact." },
  { id: "car", name: "Little red car", price: 2500, description: "Hop in for a faster ride and a seriously wide mow." },
  { id: "harvester", name: "Combine harvester", price: 10000, description: "Clear grass, trees and rocks as you drive; upgrade speed and harvest power." },
  { id: "plower", name: "Plougher", price: 30000, description: "Send rolling cylinders through the field; upgrade speed, width and roller rate." },
  { id: "farm", name: "Field farm", price: 5000, description: "Plant a farm for passive grass income. Farms can be stacked." },
  { id: "factory", name: "Grass factory", price: 80000, description: "Build a factory that produces 10,000 grass each minute." },
  { id: "gunner", name: "Grass rover", price: 25000, description: "A quick car with a mounted grass blaster." },
  { id: "bus", name: "Double deca bus", price: 40000, description: "A huge bus that can topple and clear a wide strip." },
  { id: "tank", name: "Field tank", price: 50000, description: "A sturdy ride with a mounted rocket launcher." },
] satisfies Omit<ShopItem, "owned" | "pending" | "selected">[]).sort((a, b) => a.price - b.price);
const GRASS_GOAL = 1_000_000;
const SCENERY_BREAK_UPGRADES = 5;
const DEFAULT_CHEATS: CheaterOptions = { prices: "normal", terrain: "normal", grass: "normal", dayCycle: "normal" };
const DAY_SKY = new THREE.Color("#a8c8a9");
const EVENING_SKY = new THREE.Color("#e58b50");
const NIGHT_SKY = new THREE.Color("#11182d");
const DAY_SUN = new THREE.Color("#fff0cf");
const EVENING_SUN = new THREE.Color("#ffb269");
const NIGHT_SUN = new THREE.Color("#7186ca");
const CHUNK_LIMITS = {
  friendly: 48 * 2,
  hostile: 48 * 3,
  hostileRange: 28,
};

interface RemotePlayerView {
  player: Player;
  state: NetworkPlayer;
}

interface BotCombatTarget {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  local: boolean;
  bot?: BotPlayer;
  remote?: RemotePlayerView;
}

interface BotPlayer {
  id: string;
  name: string;
  player: Player;
  hostile: boolean;
  hostility: "easy" | "medium" | "hard";
  intelligence: BotIntelligence;
  blades: number;
  health: number;
  respawnElapsed: number;
  contactCooldown: number;
  investmentElapsed: number;
  passiveIncome: number;
  incomeElapsed: number;
  growth: number;
  ownedItems: Set<ToolId>;
  upgrades: Map<ToolId, UpgradeLevel>;
  thinkElapsed: number;
  stuckElapsed: number;
  detourSide: number;
  aimAngle: number;
  target: THREE.Vector3;
  tier: number;
  attackCooldown: number;
  color: string;
  sharedGrass: boolean;
  engagementElapsed: number;
  graceElapsed: number;
  hitsInExchange: number;
  engaged: boolean;
  trickElapsed: number;
  trickKind: "wander" | "circle" | "idle" | "jump" | "shoot" | null;
  trickRemaining: number;
  inventoryCycleElapsed: number;
  inventoryCycleIndex: number;
  cycledTool: ToolId | null;
  exchangeLimit: number;
  kills: number;
  deaths: number;
  combatTargetId: string | null;
}

export class Game {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  private readonly skyLight = new THREE.HemisphereLight("#e2f2dd", "#45644b", 2);
  private readonly sun = new THREE.DirectionalLight("#fff0cf", 3);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly player: Player;
  private readonly field: GrassField;
  private readonly drone: DroneDelivery;
  private readonly projectiles: ProjectileSystem;
  private readonly farms: FarmSystem;
  private readonly openingCutscene: OpeningCutscene;
  private readonly shopIcons: ShopIconGallery;
  private readonly ui: UI;
  private readonly keys = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly inventory = new Set<ToolId>();
  private medkitCount = 0;
  private readonly pendingPurchases = new Map<ToolId, number>();
  private readonly upgrades = new Map<ToolId, UpgradeLevel>();
  private readonly remotePlayers = new Map<string, RemotePlayerView>();
  private readonly vehicleDamageCooldowns = new Map<string, number>();
  private growthLevel = 0;
  private state: "menu" | "loading" | "cutscene" | "playing" | "paused" | "sinking" | "dead" | "ending" | "ending-fade" = "menu";
  private equipped: ToolId | null = null;
  private blades = 0;
  private elapsed = 0;
  private harvestCooldown = 0;
  private weaponCooldown = 0;
  private firstPerson = false;
  private animationFrame = 0;
  private previousHudUpdate = 0;
  private endingFadeElapsed = 0;
  private lastFrameTime = performance.now();
  private currentBiome: FieldBiome | null = null;
  private gameMode: GameMode = "solo";
  private cheats: CheaterOptions = DEFAULT_CHEATS;
  private multiplayer: MultiplayerSession | null = null;
  private multiplayerName = "";
  private multiplayerSharedGrass = false;
  private networkHostId = "";
  private pendingRoomSnapshot: Extract<MultiplayerEvent, { type: "snapshot" }> | null = null;
  private multiplayerHealth = 100;
  private networkUpdateElapsed = 0;
  private worldClockElapsed = 0;
  private bowChargeElapsed = -1;
  private rollerCooldown = 0;
  private milestoneSent = false;
  private milestoneRank = 0;
  private readonly milestonePlayers = new Set<string>();
  private readonly bots = new Map<string, BotPlayer>();
  private botSharedGrass = false;
  private botLoseItemsOnDeath = false;
  private multiplayerBotSettings: BotRoomSettings = {
    count: 0, behaviour: "friendly", hostility: "medium", intelligence: "smart", loseItemsOnDeath: false,
  };
  private kills = 0;
  private deaths = 0;
  private leaderboardElapsed = 0;
  private shurikenChargeElapsed = -1;
  private loadingJumpElapsed = 0;

  constructor(private readonly mount: HTMLElement) {
    this.scene.background = new THREE.Color("#a8c8a9");
    this.scene.fog = new THREE.Fog("#a8c8a9", 45, 115);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.mount.appendChild(this.renderer.domElement);

    this.scene.add(this.skyLight);
    this.sun.position.set(-18, 30, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -28;
    this.sun.shadow.camera.right = 28;
    this.sun.shadow.camera.top = 28;
    this.sun.shadow.camera.bottom = -28;
    this.scene.add(this.sun);

    this.player = new Player(this.scene);
    this.camera.add(this.player.firstPersonModel);
    this.scene.add(this.camera);
    this.field = new GrassField(this.scene);
    this.drone = new DroneDelivery(this.scene);
    this.projectiles = new ProjectileSystem(this.scene);
    this.farms = new FarmSystem(this.scene);
    this.openingCutscene = new OpeningCutscene(this.scene);
    const app = this.mount.closest<HTMLElement>("#app");
    if (!app) throw new Error("The game app container is missing.");
    const hasTouchInput = navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
    app.classList.toggle("has-touch-input", hasTouchInput);
    app.dataset.keyboardInput = "false";
    this.shopIcons = new ShopIconGallery(app);
    this.field.updateAround(this.player.position);
    this.camera.position.set(0, 8, 15);
    this.camera.lookAt(this.player.position);

    const callbacks: GameCallbacks = {
      start: (mode, cheats) => this.start(mode, cheats),
      startBots: (count, behaviour, hostility, intelligence, sharedGrass, options, loseItemsOnDeath) =>
        this.startBots(count, behaviour, hostility, intelligence, sharedGrass, options, loseItemsOnDeath),
      createRoom: (name, sharedGrass, options, botSettings) => this.createMultiplayerRoom(name, sharedGrass, options, botSettings),
      joinRoom: (name, code) => this.joinMultiplayerRoom(name, code),
      pause: () => this.pause(),
      resume: () => this.resume(),
      quit: () => this.quit(),
      shopAction: (id) => this.handleShopAction(id),
      inventoryAction: (id) => this.handleInventoryAction(id),
      upgradeAction: (id, upgrade) => this.handleUpgradeAction(id, upgrade),
      fire: () => this.useTool(),
      fireDown: () => this.beginToolUse(),
      fireUp: () => this.endToolUse(),
      togglePerspective: () => this.togglePerspective(),
      cutsceneComplete: () => this.finishCutscene(),
      keyDown: (code) => this.keyDown(code),
      keyUp: (code) => this.keyUp(code),
    };
    this.ui = new UI(callbacks);

    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.clearKeys);
    window.addEventListener("pointerup", this.handleToolPointerUp);
    app.addEventListener("pointerdown", this.handleCanvasPointerDown);
    this.resize();
    this.ui.showMenu();
    this.animate();
  }

  private readonly resize = (): void => {
    const width = this.mount.clientWidth;
    const height = this.mount.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.isTrusted) this.ui.setKeyboardInputDetected(true);
    const code = event.code;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) event.preventDefault();
    if (code === "Escape") {
      if (this.state === "playing") this.pause();
      else if (this.state === "paused") this.resume();
      return;
    }
    if (code === "KeyP") {
      this.togglePerspective();
      return;
    }
    if (!this.keys.has(code)) this.pressed.add(code);
    this.keys.add(code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keyUp(event.code);
    if (event.code === "KeyF") this.endToolUse();
  };

  private readonly clearKeys = (): void => {
    this.keys.clear();
    this.pressed.clear();
  };

  private readonly handleCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.state !== "playing") return;
    if (event.target instanceof Element && event.target.closest("button, a, [role='dialog'], .topbar, .world-label, .game-bottom, .mobile-controls")) return;
    this.beginToolUse();
  };

  private readonly handleToolPointerUp = (): void => {
    this.endToolUse();
  };

  private keyDown(code: string): void {
    if (!this.keys.has(code)) this.pressed.add(code);
    this.keys.add(code);
  }

  private keyUp(code: string): void {
    this.keys.delete(code);
  }

  private start(mode: GameMode = "solo", cheats?: CheaterOptions): void {
    if (this.state !== "menu" && this.state !== "dead") return;
    if (mode !== "multiplayer" && mode !== "bot" && this.multiplayer) {
      void this.multiplayer.leave();
      this.multiplayer = null;
    }
    this.gameMode = mode;
    this.cheats = mode === "cheater" ? cheats ?? DEFAULT_CHEATS : mode === "solo" ? DEFAULT_CHEATS : this.cheats;
    this.field.configure(this.cheats.terrain, this.cheats.grass);
    this.clearKeys();
    this.resetSession();
    if (mode === "multiplayer" || mode === "bot") {
      this.state = "playing";
      this.ui.showGame();
      this.ui.setMultiplayerHud(true);
      this.ui.setToolAvailable(this.toolActionLabel());
      this.ui.setRoomCode(this.multiplayer?.roomCode ?? "");
      this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
      this.applyPendingRoomSnapshot();
      if (mode === "multiplayer") this.sendNetworkProfile();
      return;
    }
    this.state = "loading";
    this.ui.showLoading();
    window.setTimeout(() => {
      if (this.state !== "loading") return;
      this.openingCutscene.start();
      this.player.setVisible(false);
      this.state = "cutscene";
      this.ui.showCutscene();
    }, 750);
  }

  private resetSession(): void {
    this.player.reset();
    this.player.setVisible(true);
    this.openingCutscene.hide();
    this.field.clear();
    this.field.updateAround(this.player.position);
    this.currentBiome = this.field.biomeAt(this.player.position);
    this.ui.setBiome(this.currentBiome);
    this.drone.clear();
    this.farms.clear();
    this.inventory.clear();
    this.medkitCount = 0;
    this.pendingPurchases.clear();
    this.upgrades.clear();
    this.growthLevel = 0;
    this.player.setGrowth(0);
    this.equipped = null;
    this.firstPerson = false;
    this.blades = 0;
    this.elapsed = 0;
    this.harvestCooldown = 0;
    this.weaponCooldown = 0;
    this.bowChargeElapsed = -1;
    this.shurikenChargeElapsed = -1;
    this.rollerCooldown = 0;
    this.multiplayerHealth = 100;
    this.kills = 0;
    this.deaths = 0;
    this.networkUpdateElapsed = 0;
    this.worldClockElapsed = 0;
    this.milestoneSent = false;
    this.milestoneRank = 0;
    for (const userId of this.remotePlayers.keys()) this.removeRemotePlayer(userId);
    for (const bot of this.bots.values()) {
      this.scene.remove(bot.player.root);
      bot.player.dispose();
    }
    this.bots.clear();
    this.milestonePlayers.clear();
    this.player.setTorchEnabled(false);
    this.player.setFirstPerson(false);
    this.projectiles.clear();
    this.ui.setVehicleMode(null);
    this.ui.setToolAvailable(null);
    this.ui.setPerspective(false);
    this.ui.setMultiplayerHud(this.gameMode === "multiplayer");
    this.updateShop();
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.camera.position.set(0, 8, 15);
    this.camera.lookAt(this.player.position);
    this.camera.fov = 42;
    this.camera.updateProjectionMatrix();
  }

  private startBots(
    count: number,
    behaviour: "friendly" | "hostile",
    hostility: "easy" | "medium" | "hard",
    intelligence: BotIntelligence,
    sharedGrass: boolean,
    options: CheaterOptions,
    loseItemsOnDeath: boolean,
  ): void {
    this.multiplayerName = sanitizePlayerName(document.querySelector<HTMLInputElement>("#bot-player-name")?.value ?? "") || "Grass Player";
    this.gameMode = "bot";
    this.botSharedGrass = sharedGrass;
    this.botLoseItemsOnDeath = loseItemsOnDeath;
    this.multiplayerBotSettings = { count, behaviour, hostility, intelligence, loseItemsOnDeath };
    this.cheats = options;
    this.field.configure(options.terrain, "normal");
    this.resetSession();
    this.updateShop();
    this.ui.setToolAvailable(this.toolActionLabel());
    this.state = "playing";
    this.ui.showGame();
    this.ui.setMultiplayerHud(true);
    this.ui.updateMultiplayerHud(this.multiplayerHealth, count + 1);
    this.player.setNameplate(this.multiplayerName, "#c7ed8a");

    this.spawnBots(count, behaviour, hostility, intelligence, sharedGrass);
  }

  private spawnBots(
    count: number,
    behaviour: "friendly" | "hostile",
    hostility: "easy" | "medium" | "hard",
    intelligence: BotIntelligence,
    sharedGrass: boolean,
  ): void {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / Math.max(1, count)) * Math.PI * 2;
      const distance = 8 + index * 3;
      const botPlayer = new Player(this.scene);
      botPlayer.position.set(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
      botPlayer.setFacing(angle + Math.PI);
      const name = BOT_NAMES[(index + count) % BOT_NAMES.length];
      const colors = ["#ff7e73", "#72c7ff", "#d8e16c", "#c08cff"];
      botPlayer.setNameplate(name, colors[index % colors.length]);
      const bot: BotPlayer = {
        id: `bot-${index}`,
        name,
        player: botPlayer,
        hostile: behaviour === "hostile",
        hostility,
        intelligence,
        blades: 0,
        health: 100,
        respawnElapsed: 0,
        contactCooldown: 0,
        investmentElapsed: 0,
        passiveIncome: 0,
        incomeElapsed: 0,
        growth: 0,
        ownedItems: new Set<ToolId>(),
        upgrades: new Map<ToolId, UpgradeLevel>(),
        thinkElapsed: Math.random(),
        stuckElapsed: 0,
        detourSide: index % 2 === 0 ? 1 : -1,
        aimAngle: angle,
        target: new THREE.Vector3(Math.cos(angle) * 10, 0, Math.sin(angle) * 10),
        tier: 0,
        attackCooldown: 1 + Math.random() * 2,
        color: colors[index % colors.length],
        sharedGrass,
        engagementElapsed: 0,
        graceElapsed: 0,
        hitsInExchange: 0,
        engaged: false,
        trickElapsed: 10 + Math.random() * 5,
        trickKind: null,
        trickRemaining: 0,
        inventoryCycleElapsed: 30 + Math.random() * 30,
        inventoryCycleIndex: 0,
        cycledTool: null,
        exchangeLimit: 1,
        kills: 0,
        deaths: 0,
        combatTargetId: null,
      };
      bot.player.setTool(null);
      bot.player.setHealthDisplay(bot.health);
      this.bots.set(bot.id, bot);
    }
  }

  private async createMultiplayerRoom(
    name: string,
    sharedGrass: boolean,
    options: CheaterOptions,
    botSettings: BotRoomSettings,
  ): Promise<string> {
    this.multiplayerName = sanitizePlayerName(name);
    if (!this.multiplayerName) throw new Error("Choose a player name first.");
    this.pendingRoomSnapshot = null;
    this.multiplayerSharedGrass = sharedGrass;
    this.multiplayerBotSettings = { ...botSettings };
    this.botSharedGrass = sharedGrass;
    this.botLoseItemsOnDeath = botSettings.loseItemsOnDeath;
    this.cheats = options;
    this.field.configure(options.terrain, options.grass);
    const session = this.createMultiplayerSession();
    this.multiplayer = session;
    try {
      const code = await session.create(sharedGrass);
      this.start("multiplayer");
      this.spawnBots(botSettings.count, botSettings.behaviour, botSettings.hostility, botSettings.intelligence, sharedGrass);
      this.ui.setRoomCode(code);
      this.ui.announce(`Room ${code} is ready. Share the code with your friends.`);
      return code;
    } catch (error) {
      this.multiplayer = null;
      throw error;
    }
  }

  private async joinMultiplayerRoom(name: string, code: string): Promise<void> {
    this.multiplayerName = sanitizePlayerName(name);
    if (!this.multiplayerName) throw new Error("Choose a player name first.");
    this.pendingRoomSnapshot = null;
    this.cheats = DEFAULT_CHEATS;
    this.field.configure(DEFAULT_CHEATS.terrain, DEFAULT_CHEATS.grass);
    const session = this.createMultiplayerSession();
    this.multiplayer = session;
    try {
      await session.join(code);
      this.start("multiplayer");
      this.ui.setRoomCode(session.roomCode);
      this.ui.announce(`Joined room ${session.roomCode}.`);
    } catch (error) {
      this.multiplayer = null;
      throw error;
    }
  }

  private createMultiplayerSession(): MultiplayerSession {
    return new MultiplayerSession({
      onMessage: (event, userId) => this.handleMultiplayerEvent(event, userId),
      onPeerJoin: (userId) => {
        this.sendNetworkProfile();
        if (this.multiplayer?.isHost) {
          this.multiplayer.send({
            type: "config",
            sharedGrass: this.multiplayerSharedGrass,
            settings: this.cheats,
            botSettings: this.multiplayerBotSettings,
          });
        }
        this.ui.announce("A player joined your room.");
        void userId;
      },
      onPeerLeave: (userId) => {
        this.removeRemotePlayer(userId);
        this.ui.announce("A player left your room.");
      },
      onError: (message) => this.ui.announce(message),
    });
  }

  private sendNetworkProfile(): void {
    const session = this.multiplayer;
    if (!session?.userId) return;
    this.player.setNameplate(this.multiplayerName, "#c7ed8a");
    session.send({
      type: "hello",
      name: this.multiplayerName,
      host: session.isHost,
      sharedGrass: this.multiplayerSharedGrass,
      settings: this.cheats,
    });
    session.send({ type: "player", state: this.createNetworkPlayer() });
  }

  private createNetworkPlayer(): NetworkPlayer {
    return {
      name: this.multiplayerName,
      x: this.player.position.x,
      z: this.player.position.z,
      yaw: this.player.root.rotation.y,
      hp: this.multiplayerHealth,
      blades: this.blades,
      equipped: this.equipped,
      growth: this.growthLevel,
      vehicle: this.player.vehicleKind,
      driving: this.player.isDriving,
      speed: this.player.speed,
      kills: this.kills,
      deaths: this.deaths,
    };
  }

  private handleMultiplayerEvent(event: MultiplayerEvent, userId: string): void {
    if (userId === this.multiplayer?.userId) return;
    if (event.type === "hello") {
      const name = sanitizePlayerName(event.name);
      if (!name) return;
      if (event.host) {
        this.networkHostId = userId;
        this.multiplayerSharedGrass = event.sharedGrass;
        this.applyRoomOptions(event.settings);
      }
      const remote = this.remotePlayers.get(userId);
      if (remote) remote.state.name = name;
      this.ensureRemotePlayer(userId, {
        name, x: remote?.state.x ?? 0, z: remote?.state.z ?? 0, yaw: remote?.state.yaw ?? 0,
        hp: remote?.state.hp ?? 100, blades: remote?.state.blades ?? 0,
        equipped: remote?.state.equipped ?? null, growth: remote?.state.growth ?? 0,
        vehicle: remote?.state.vehicle ?? null, driving: remote?.state.driving ?? false,
        speed: remote?.state.speed ?? 0, kills: remote?.state.kills ?? 0, deaths: remote?.state.deaths ?? 0,
      });
      if (this.multiplayer?.isHost) {
        this.multiplayer.send({
          type: "config",
          sharedGrass: this.multiplayerSharedGrass,
          settings: this.cheats,
          botSettings: this.multiplayerBotSettings,
        });
        this.multiplayer.send({
          type: "snapshot",
          target: userId,
          sharedGrass: this.multiplayerSharedGrass,
          settings: this.cheats,
          blades: this.multiplayerSharedGrass ? this.blades : 0,
          elapsed: this.elapsed,
          rank: this.milestoneRank,
        });
      }
      return;
    }
    if (event.type === "config") {
      if (this.multiplayer && !this.multiplayer.isHost && userId === this.networkHostId) {
        this.multiplayerSharedGrass = event.sharedGrass;
        this.multiplayerBotSettings = { ...event.botSettings };
        this.botSharedGrass = event.sharedGrass;
        this.botLoseItemsOnDeath = event.botSettings.loseItemsOnDeath;
        this.applyRoomOptions(event.settings);
      }
      return;
    }
    if (event.type === "snapshot") {
      if (!this.multiplayer?.isHost && event.target === this.multiplayer?.userId && userId === this.networkHostId) {
        if (this.state !== "playing") {
          this.pendingRoomSnapshot = event;
        } else {
          this.applyRoomSnapshot(event);
        }
      }
      return;
    }
    if (event.type === "clock") {
      if (!this.multiplayer?.isHost && userId === this.networkHostId) this.elapsed = event.elapsed;
      return;
    }
    if (event.type === "player") {
      if (!this.isValidNetworkPlayer(event.state)) return;
      this.ensureRemotePlayer(userId, event.state);
      return;
    }
    if (event.type === "botState") {
      if (!this.multiplayer?.isHost && userId === this.networkHostId && this.isValidNetworkPlayer(event.state)) {
        this.ensureRemotePlayer(`bot:${event.id}`, event.state);
        this.remotePlayers.get(`bot:${event.id}`)?.player.setVisible(event.state.hp > 0);
      }
      return;
    }
    if (event.type === "botAttack") {
      if (!this.multiplayer?.isHost && userId === this.networkHostId) {
        this.projectiles.fire(
          new THREE.Vector3(...event.origin),
          new THREE.Vector3(...event.target),
          event.kind,
          () => undefined,
        );
      }
      return;
    }
    if (event.type === "botHit") {
      if (event.target === this.multiplayer?.userId && !this.multiplayer?.isHost) {
        this.damageMultiplayerPlayer(`bot:${event.botId}`, event.damage);
      }
      return;
    }
    if (event.type === "harvest") {
      if (![event.x, event.z, event.radius, event.force, event.amount].every(Number.isFinite)
        || event.radius <= 0 || event.radius > 30 || event.amount <= 0 || event.amount > 100_000) return;
      if (event.endX !== undefined && event.endZ !== undefined
        && Number.isFinite(event.endX) && Number.isFinite(event.endZ)) {
        this.field.harvestAlongSegment(
          new THREE.Vector3(event.x, 0, event.z),
          new THREE.Vector3(event.endX, 0, event.endZ),
          event.radius,
          event.force,
        );
      } else {
        this.field.harvestNear(new THREE.Vector3(event.x, 0, event.z), event.radius, event.force);
      }
      if (this.multiplayerSharedGrass) this.addGrass(event.amount, false);
      return;
    }
    if (event.type === "currency") {
      if (this.multiplayerSharedGrass && Number.isFinite(event.amount) && event.amount !== 0 && Math.abs(event.amount) <= 100_000) {
        this.addGrass(event.amount, false);
      }
      return;
    }
    if (event.type === "farm") {
      if (this.multiplayerSharedGrass && Number.isFinite(event.x) && Number.isFinite(event.z)
        && Math.abs(event.x) <= 100_000 && Math.abs(event.z) <= 100_000
        && ["open", "savannah", "pond", "forest", "ice", "volcanic"].includes(event.biome)) {
        this.farms.plantAt(new THREE.Vector3(event.x, 0, event.z), event.biome);
      }
      return;
    }
    if (event.type === "factory") {
      if (this.multiplayerSharedGrass && Number.isFinite(event.x) && Number.isFinite(event.z)
        && Math.abs(event.x) <= 100_000 && Math.abs(event.z) <= 100_000) {
        this.farms.plantFactoryAt(new THREE.Vector3(event.x, 0, event.z));
      }
      return;
    }
    if (event.type === "attack") {
      this.receiveNetworkAttack(event, userId);
      return;
    }
    if (event.type === "melee") {
      const attacker = this.remotePlayers.get(userId);
      if (!attacker) return;
      if (event.kind === "fist" ? attacker.state.equipped !== null : attacker.state.equipped !== event.kind) return;
      if (event.kind === "gloves") attacker.player.punch();
      const hitPosition = new THREE.Vector2(event.target[0], event.target[2]);
      const localPosition = new THREE.Vector2(this.player.position.x, this.player.position.z);
      const reach = event.kind === "saw" ? 2 : 1.4;
      if (this.state === "playing" && localPosition.distanceTo(hitPosition) <= reach) {
        this.damageMultiplayerPlayer(userId, event.kind === "fist" ? 10 : event.kind === "gloves" ? 20 : 12);
      }
      if (this.multiplayer?.isHost) {
        const hit = new THREE.Vector3(event.target[0], 0, event.target[2]);
        const damage = event.kind === "fist" ? 10 : event.kind === "gloves" ? 20 : 12;
        if (event.kind === "saw") this.damageBotsAlongSegment(
          new THREE.Vector3(event.origin[0], 0, event.origin[2]), hit, 0.85, damage, userId,
        );
        else this.damageBotsNear(hit, 1, damage, userId);
      }
      return;
    }
    if (event.type === "vehicleHit") {
      if (this.multiplayer?.isHost && event.target.startsWith("bot:")) {
        const bot = this.bots.get(event.target.slice(4));
        const attacker = this.remotePlayers.get(userId);
        if (!bot || bot.respawnElapsed > 0 || !attacker || !attacker.state.driving
          || attacker.state.vehicle !== event.vehicle || attacker.state.speed < 1.5) return;
        if (new THREE.Vector3(attacker.state.x, 0, attacker.state.z).distanceTo(bot.player.position) <= 5) {
          this.damageBot(bot, this.vehicleImpactDamage(event.vehicle), userId);
        }
        return;
      }
      if (event.target !== this.multiplayer?.userId) return;
      const attacker = this.remotePlayers.get(userId);
      if (!attacker || !attacker.state.driving || attacker.state.vehicle !== event.vehicle || attacker.state.speed < 1.5) return;
      const distance = this.player.position.distanceTo(new THREE.Vector3(attacker.state.x, 0, attacker.state.z));
      if (this.state === "playing" && distance <= 5) {
        this.damageMultiplayerPlayer(userId, this.vehicleImpactDamage(event.vehicle));
      }
      return;
    }
    if (event.type === "knockout") {
      if (event.killer === this.multiplayer?.userId) {
        this.kills += 1;
        if (!this.multiplayerSharedGrass) this.addGrass(event.stolenGrass, false);
      }
      const killer = this.remotePlayers.get(event.killer);
      if (killer) killer.state.kills += 1;
      const victim = this.remotePlayers.get(event.victim);
      if (victim) victim.state.deaths += 1;
      const botKiller = this.bots.get(event.killer.replace(/^bot:/, ""));
      if (botKiller && event.killer.startsWith("bot:")) {
        botKiller.kills += 1;
        if (!this.botSharedGrass) botKiller.blades = Math.floor(botKiller.blades + event.stolenGrass);
      }
      if (event.victim === this.multiplayer?.userId) {
        this.deaths += 1;
        if (this.botLoseItemsOnDeath) this.clearPlayerLoadout();
        this.respawnMultiplayer(event.killer);
      }
      return;
    }
    if (event.type === "milestone") {
      if (event.rank === 0 && this.multiplayer?.isHost && !this.milestonePlayers.has(userId)) {
        this.milestonePlayers.add(userId);
        this.milestoneRank += 1;
        const name = sanitizePlayerName(event.name);
        this.multiplayer.send({ type: "milestone", name, rank: this.milestoneRank });
        this.ui.announce(`${name} reached one million grass — #${this.milestoneRank}!`);
      } else if (event.rank > 0 && Number.isFinite(event.rank)) {
        this.ui.announce(`${event.name} reached one million grass — #${event.rank}!`);
      }
    }
  }

  private applyPendingRoomSnapshot(): void {
    if (!this.pendingRoomSnapshot) return;
    this.applyRoomSnapshot(this.pendingRoomSnapshot);
    this.pendingRoomSnapshot = null;
  }

  private applyRoomOptions(options: CheaterOptions): void {
    const changed = this.cheats.prices !== options.prices || this.cheats.terrain !== options.terrain
      || this.cheats.grass !== options.grass || this.cheats.dayCycle !== options.dayCycle;
    this.cheats = { ...options };
    if (!changed) return;
    this.field.configure(options.terrain, options.grass);
    const positions = [this.player.position, ...Array.from(this.remotePlayers.values(), (remote) =>
      new THREE.Vector3(remote.state.x, 0, remote.state.z))];
    this.field.updateAround(positions);
    this.currentBiome = this.field.biomeAt(this.player.position);
    this.ui.setBiome(this.currentBiome);
    this.updateShop();
  }

  private applyRoomSnapshot(snapshot: Extract<MultiplayerEvent, { type: "snapshot" }>): void {
    this.multiplayerSharedGrass = snapshot.sharedGrass;
    this.applyRoomOptions(snapshot.settings);
    if (snapshot.sharedGrass) this.blades = snapshot.blades;
    this.elapsed = snapshot.elapsed;
    this.milestoneRank = snapshot.rank;
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
  }

  private isValidNetworkPlayer(state: NetworkPlayer): boolean {
    return typeof state.name === "string" && Number.isFinite(state.x) && Number.isFinite(state.z)
      && Number.isFinite(state.yaw) && Number.isFinite(state.hp) && Number.isFinite(state.blades)
      && Math.abs(state.x) <= 100_000 && Math.abs(state.z) <= 100_000
      && state.hp >= 0 && state.hp <= 100 && Number.isInteger(state.blades) && state.blades >= 0 && state.blades <= 1_000_000_000_000
      && Number.isInteger(state.kills) && state.kills >= 0
      && Number.isInteger(state.deaths) && state.deaths >= 0
      && Number.isFinite(state.speed) && state.speed >= 0 && state.speed <= 100
      && state.growth >= 0 && state.growth <= 10_000
      && (state.equipped === null || [
        "gloves", "shears", "car", "blaster", "rocket", "gunner", "tank", "bus", "food", "sandals",
        "farm", "floats", "mower", "plower", "factory", "harvester", "shuriken", "bow", "saw", "torch", "astronaut", "medkit",
      ].includes(state.equipped))
      && typeof state.driving === "boolean"
      && (state.vehicle === null || state.vehicle === "car" || state.vehicle === "gunner"
        || state.vehicle === "tank" || state.vehicle === "bus" || state.vehicle === "mower"
        || state.vehicle === "plower" || state.vehicle === "harvester");
  }

  private ensureRemotePlayer(userId: string, state: NetworkPlayer): void {
    let remote = this.remotePlayers.get(userId);
    if (!remote) {
      remote = {
        player: new Player(this.scene),
        state: { ...state, equipped: null, growth: -1, driving: false },
      };
      remote.player.position.set(state.x, 0, state.z);
      const remoteIndex = this.remotePlayers.size;
      const remoteColors = ["#ff7e73", "#72c7ff", "#d8e16c", "#c08cff"];
      remote.player.setNameplate(sanitizePlayerName(state.name), remoteColors[remoteIndex % remoteColors.length]);
      this.remotePlayers.set(userId, remote);
      this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
    }
    if (remote.state.equipped !== state.equipped) remote.player.setTool(state.equipped);
    if (remote.state.growth !== state.growth) remote.player.setGrowth(state.growth);
    if (remote.state.driving !== state.driving && remote.player.vehicleKind) remote.player.toggleDriving();
    remote.player.setHealthDisplay(state.hp);
    remote.state = { ...state, name: sanitizePlayerName(state.name) };
  }

  private removeRemotePlayer(userId: string): void {
    const remote = this.remotePlayers.get(userId);
    if (!remote) return;
    this.scene.remove(remote.player.root, remote.player.firstPersonModel);
    remote.player.dispose();
    this.remotePlayers.delete(userId);
    this.vehicleDamageCooldowns.delete(userId);
    this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
  }

  private receiveNetworkAttack(event: Extract<MultiplayerEvent, { type: "attack" }>, attackerId: string): void {
    if (event.kind !== "bullet" && event.kind !== "rocket" && event.kind !== "shuriken" && event.kind !== "arrow" && event.kind !== "roller") return;
    const attacker = this.remotePlayers.get(attackerId);
    const validWeapons: Record<WeaponKind, ToolId[]> = {
      bullet: ["blaster", "gunner"],
      rocket: ["rocket", "tank"],
      shuriken: ["shuriken"],
      arrow: ["bow"],
      roller: ["plower"],
    };
    if (!attacker || !validWeapons[event.kind].includes(attacker.state.equipped ?? "medkit")) return;
    if (!event.origin.every(Number.isFinite) || !event.target.every(Number.isFinite)) return;
    const origin = new THREE.Vector3(...event.origin);
    const target = new THREE.Vector3(...event.target);
    this.projectiles.fire(origin, target, event.kind, (impact) => {
      const radius = event.kind === "rocket" ? 7.5 : event.kind === "shuriken" ? 1.7 : event.kind === "roller" ? 1.8 : 1.2;
      if (event.kind === "roller") this.field.harvestAlongSegment(origin, impact, radius, 2.8);
      else this.field.harvestNear(impact, radius, 2.5);
      if (this.multiplayer?.isHost) {
        const damage = event.kind === "rocket" ? 50 : event.kind === "arrow" ? 16
          : event.kind === "shuriken" ? 13 : event.kind === "roller" ? 12 : 12;
        if (event.kind === "rocket") this.damageBotsNear(impact, radius, damage, attackerId);
        else this.damageBotsAlongSegment(origin, impact, event.kind === "shuriken" ? 1.15 : 0.72, damage, attackerId);
      }
    });
    const segment = target.clone().sub(origin);
    const lengthSq = segment.lengthSq();
    const playerPosition = this.player.position.clone().add(new THREE.Vector3(0, 1, 0));
    const progress = lengthSq === 0 ? 0 : THREE.MathUtils.clamp(playerPosition.clone().sub(origin).dot(segment) / lengthSq, 0, 1);
    const distance = origin.clone().addScaledVector(segment, progress).distanceTo(playerPosition);
    const damage = event.kind === "rocket" ? 50 : event.kind === "arrow" ? 16
      : event.kind === "shuriken" ? 13 : event.kind === "roller" ? 12 : 12;
    if (event.kind === "rocket") {
      const impactDistance = target.distanceTo(playerPosition);
      if (impactDistance < 5.5) this.damageMultiplayerPlayer(attackerId, impactDistance < 1.6 ? damage : 22);
    } else {
      const hitRadius = event.kind === "roller" ? 2 : 1.4;
      if (distance < hitRadius) this.damageMultiplayerPlayer(attackerId, damage);
    }
  }

  private vehicleImpactDamage(vehicle: VehicleId): number {
    const damage: Record<VehicleId, number> = {
      car: 12, gunner: 16, tank: 25, bus: 20, mower: 12, plower: 16, harvester: 18,
    };
    return damage[vehicle];
  }

  private damageMultiplayerPlayer(killerId: string, damage: number): void {
    if (this.gameMode !== "multiplayer" || this.multiplayerHealth <= 0) return;
    this.multiplayerHealth = Math.max(0, this.multiplayerHealth - Math.min(50, Math.max(0, damage)));
    this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
    if (this.multiplayerHealth > 0) return;
    const stolenGrass = this.multiplayerSharedGrass ? 0 : Math.floor(this.blades);
    if (!this.multiplayerSharedGrass) this.blades = 0;
    this.deaths += 1;
    const killerBot = killerId.startsWith("bot:") ? this.bots.get(killerId.slice(4)) : undefined;
    if (killerBot) killerBot.kills += 1;
    if (killerBot && !this.multiplayerSharedGrass) {
      killerBot.blades = Math.floor(killerBot.blades + stolenGrass);
    }
    else if (killerId === this.multiplayer?.userId) this.kills += 1;
    else {
      const remoteKiller = this.remotePlayers.get(killerId);
      if (remoteKiller) remoteKiller.state.kills += 1;
    }
    this.multiplayer?.send({
      type: "knockout",
      victim: this.multiplayer.userId,
      killer: killerId,
      victimName: this.multiplayerName,
      stolenGrass,
    });
    if (this.botLoseItemsOnDeath) this.clearPlayerLoadout();
    this.respawnMultiplayer(killerId);
  }

  private respawnMultiplayer(nearUserId: string): void {
    const target = this.remotePlayers.get(nearUserId) ?? this.remotePlayers.values().next().value as RemotePlayerView | undefined;
    const position = target
      ? new THREE.Vector3(target.state.x + 2.5, 0, target.state.z + 2.5)
      : new THREE.Vector3();
    const equipped = this.equipped;
    this.player.reset();
    this.player.setTool(this.inventory.has(equipped ?? "medkit") ? equipped : null);
    this.player.position.copy(position);
    this.multiplayerHealth = 100;
    this.state = "playing";
    this.field.updateAround(this.player.position);
    this.ui.showGame();
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
    this.ui.announce("You were knocked out. Back in the field!");
    this.sendNetworkProfile();
  }

  private clearPlayerLoadout(): void {
    this.inventory.clear();
    this.pendingPurchases.clear();
    this.upgrades.clear();
    this.medkitCount = 0;
    this.equipped = null;
    this.player.setTool(null);
    this.player.setTorchEnabled(false);
    this.ui.setVehicleMode(null);
    this.ui.setToolAvailable(this.toolActionLabel());
    this.updateShop();
  }

  private checkMultiplayerMilestone(): void {
    if (this.milestoneSent || this.blades < GRASS_GOAL || !this.multiplayer) return;
    this.milestoneSent = true;
    if (this.multiplayerSharedGrass && !this.multiplayer.isHost) return;
    if (this.multiplayer.isHost) {
      this.milestonePlayers.add(this.multiplayer.userId);
      this.milestoneRank += 1;
      const name = this.multiplayerSharedGrass ? "The room" : this.multiplayerName;
      this.multiplayer.send({ type: "milestone", name, rank: this.milestoneRank });
      this.ui.announce(`${name} reached one million grass${this.multiplayerSharedGrass ? "" : ` — #${this.milestoneRank}`}!`);
    } else {
      this.multiplayer.send({ type: "milestone", name: this.multiplayerName, rank: 0 });
    }
  }

  private launchPloughRoller(): void {
    const level = this.upgrades.get("plower") ?? createUpgradeLevel();
    const origin = this.player.position.clone()
      .addScaledVector(this.player.forward, 2.2)
      .add(new THREE.Vector3(0, 0.55, 0));
    const target = origin.clone().addScaledVector(this.player.forward, 28);
    const radius = 1.4 + (level.width - 1) * 0.5;
    const force = 2.8 * level.multiplier;
    this.multiplayer?.send({
      type: "attack",
      kind: "roller",
      origin: [origin.x, origin.y, origin.z],
      target: [target.x, target.y, target.z],
    });
    this.projectiles.fire(origin, target, "roller", (impact) => {
      const result = this.field.harvestAlongSegment(origin, impact, radius, force);
      this.rewardForHarvest(result, origin, radius, force, impact);
    });
  }

  private updateMultiplayer(delta: number): void {
    if (this.gameMode !== "multiplayer" || !this.multiplayer) return;
    this.networkUpdateElapsed += delta;
    this.leaderboardElapsed += delta;
    for (const [userId, remote] of this.remotePlayers) {
      const cooldown = Math.max(0, (this.vehicleDamageCooldowns.get(userId) ?? 0) - delta);
      const distance = this.player.position.distanceToSquared(new THREE.Vector3(remote.state.x, 0, remote.state.z));
      if (cooldown === 0 && this.player.isDriving && this.player.speed > 1.5
        && this.player.vehicleKind && distance < 16) {
        this.multiplayer.send({ type: "vehicleHit", target: userId, vehicle: this.player.vehicleKind });
        this.vehicleDamageCooldowns.set(userId, 0.85);
      } else {
        this.vehicleDamageCooldowns.set(userId, cooldown);
      }
    }
    if (this.networkUpdateElapsed >= 0.1) {
      this.networkUpdateElapsed = 0;
      this.multiplayer.send({ type: "player", state: this.createNetworkPlayer() });
      if (this.multiplayer.isHost) {
        for (const bot of this.bots.values()) {
          this.multiplayer.send({
            type: "botState",
            id: bot.id,
            state: {
              name: bot.name,
              x: bot.player.position.x,
              z: bot.player.position.z,
              yaw: bot.player.root.rotation.y,
              hp: bot.respawnElapsed > 0 ? 0 : bot.health,
              blades: Math.floor(bot.blades),
              equipped: bot.player.selectedTool,
              growth: bot.growth,
              vehicle: bot.player.vehicleKind,
              driving: bot.player.isDriving,
              speed: bot.player.speed,
              kills: bot.kills,
              deaths: bot.deaths,
            },
          });
        }
      }
      if (this.leaderboardElapsed >= 0.25) {
        this.leaderboardElapsed = 0;
        this.updateLeaderboard();
      }
    }
    if (this.multiplayer.isHost) {
      this.worldClockElapsed += delta;
      if (this.worldClockElapsed >= 1) {
        this.worldClockElapsed = 0;
        this.multiplayer.send({ type: "clock", elapsed: this.elapsed });
      }
    }
  }

  private handleFieldHazard(hazard: "snow" | "lava"): void {
    const message = hazard === "lava"
      ? "The lava burned you. An astronaut suit would protect you."
      : "The powdered snow swallowed you. Trail sandals would protect you.";
    this.ui.announce(message);
    if (this.gameMode === "multiplayer") {
      this.damageMultiplayerPlayer("environment", 100);
    } else {
      this.state = "sinking";
      this.clearKeys();
      this.player.beginSinking();
    }
  }

  private updateRemotePlayers(delta: number): void {
    const blend = 1 - Math.exp(-delta * 9);
    for (const remote of this.remotePlayers.values()) {
      remote.player.position.lerp(new THREE.Vector3(remote.state.x, 0, remote.state.z), blend);
      remote.player.setFacing(remote.state.yaw);
      remote.player.update(delta, 0, 0, false);
    }
  }

  private updateDayCycle(): void {
    if (this.cheats.dayCycle === "off") {
      this.scene.background = DAY_SKY;
      if (this.scene.fog) this.scene.fog.color.copy(DAY_SKY);
      this.sun.color.copy(DAY_SUN);
      this.sun.intensity = 3;
      this.skyLight.intensity = 2;
      this.ui.setDayPhase("CYCLE OFF");
      return;
    }
    const cycleLength = this.cheats.dayCycle === "long" ? 600 : 300;
    const time = (this.elapsed % cycleLength) * (300 / cycleLength);
    let sky: THREE.Color;
    let sun: THREE.Color;
    let sunIntensity: number;
    let skyIntensity: number;
    if (time < 170) {
      sky = DAY_SKY;
      sun = DAY_SUN;
      sunIntensity = 3;
      skyIntensity = 2;
    } else if (time < 180) {
      const blend = this.smoothStep((time - 170) / 10);
      sky = DAY_SKY.clone().lerp(EVENING_SKY, blend);
      sun = DAY_SUN.clone().lerp(EVENING_SUN, blend);
      sunIntensity = THREE.MathUtils.lerp(3, 1.5, blend);
      skyIntensity = THREE.MathUtils.lerp(2, 1.1, blend);
    } else if (time < 230) {
      sky = EVENING_SKY;
      sun = EVENING_SUN;
      sunIntensity = 1.5;
      skyIntensity = 1.1;
    } else if (time < 240) {
      const blend = this.smoothStep((time - 230) / 10);
      sky = EVENING_SKY.clone().lerp(NIGHT_SKY, blend);
      sun = EVENING_SUN.clone().lerp(NIGHT_SUN, blend);
      sunIntensity = THREE.MathUtils.lerp(1.5, 0.35, blend);
      skyIntensity = THREE.MathUtils.lerp(1.1, 0.25, blend);
    } else if (time < 290) {
      sky = NIGHT_SKY;
      sun = NIGHT_SUN;
      sunIntensity = 0.35;
      skyIntensity = 0.25;
    } else {
      const blend = this.smoothStep((time - 290) / 10);
      sky = NIGHT_SKY.clone().lerp(DAY_SKY, blend);
      sun = NIGHT_SUN.clone().lerp(DAY_SUN, blend);
      sunIntensity = THREE.MathUtils.lerp(0.35, 3, blend);
      skyIntensity = THREE.MathUtils.lerp(0.25, 2, blend);
    }
    this.scene.background = sky;
    if (this.scene.fog) this.scene.fog.color.copy(sky);
    this.sun.color.copy(sun);
    this.sun.intensity = sunIntensity;
    this.skyLight.intensity = skyIntensity;
    this.ui.setDayPhase(time < 180 ? "DAY" : time < 240 ? "EVENING" : "NIGHT");
  }

  private smoothStep(value: number): number {
    const clamped = THREE.MathUtils.clamp(value, 0, 1);
    return clamped * clamped * (3 - 2 * clamped);
  }

  private pause(): void {
    if (this.state !== "playing") return;
    this.state = "paused";
    this.ui.setPaused(true);
    this.clearKeys();
  }

  private resume(): void {
    if (this.state !== "paused") return;
    this.state = "playing";
    this.ui.setPaused(false);
    this.lastFrameTime = performance.now();
  }

  private finishCutscene(): void {
    if (this.state !== "cutscene") return;
    this.openingCutscene.beginExit();
  }

  private beginEnding(): void {
    if (this.state !== "playing") return;
    this.state = "ending";
    this.endingFadeElapsed = 0;
    this.clearKeys();
    this.field.clear();
    this.drone.clear();
    this.farms.clear();
    this.projectiles.clear();
    this.firstPerson = false;
    this.player.setFirstPerson(false);
    this.player.setVisible(false);
    this.openingCutscene.startEnding();
    this.ui.showEnding();
  }

  private addGrass(amount: number, broadcast = true): void {
    amount = Math.trunc(amount);
    if (amount === 0 || this.state !== "playing") return;
    this.blades = Math.max(0, Math.floor(this.blades + amount));
    if (this.gameMode === "multiplayer" && broadcast && this.multiplayerSharedGrass) {
      this.multiplayer?.send({ type: "currency", amount });
    }
    if (this.gameMode !== "multiplayer" && amount > 0 && this.blades >= GRASS_GOAL) {
      this.beginEnding();
      return;
    }
    if (amount > 0 && this.gameMode === "multiplayer") this.checkMultiplayerMilestone();
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
  }

  private quit(): void {
    if (this.multiplayer) {
      void this.multiplayer.leave().catch((error: unknown) => {
        this.ui.announce(error instanceof Error ? error.message : "Could not leave multiplayer room.");
      });
      this.multiplayer = null;
    }
    this.gameMode = "solo";
    this.ui.setMultiplayerHud(false);
    this.state = "menu";
    this.clearKeys();
    this.player.reset();
    this.field.clear();
    this.drone.clear();
    this.farms.clear();
    this.openingCutscene.hide();
    this.projectiles.clear();
    this.ui.showMenu();
  }

  private handleShopAction(id: ToolId): void {
    if (this.inventory.has(id) && id !== "medkit") {
      if (id === "astronaut" || id === "torch") return;
      if (this.player.isDriving && !this.isVehicle(id)) {
        this.player.toggleDriving();
        this.ui.setVehicleMode(null);
      }
      this.equipped = id;
      this.player.setTool(id);
      this.syncItemUpgrade(id);
      this.ui.setVehicleMode(this.player.isDriving ? this.player.vehicleKind : null);
      this.ui.setToolAvailable(this.toolActionLabel());
      this.ui.announce(`${this.itemName(id)} ready. Let's clear a little more.`);
      this.updateShop();
      return;
    }

    if (id === "medkit" && this.gameMode !== "multiplayer") return;
    const repeatable = id === "food" || id === "farm" || id === "factory" || id === "medkit";
    if (!repeatable && (this.pendingPurchases.get(id) ?? 0) > 0) {
      this.ui.announce(`${this.itemName(id)} is already on its way.`);
      return;
    }

    const item = SHOP_CATALOG.find((entry) => entry.id === id);
    const price = item ? this.priceFor(item.price) : 0;
    if (!item || this.blades < price) {
      this.ui.announce("Not quite enough blades yet. Keep wandering!");
      return;
    }

    this.addGrass(-price);
    this.pendingPurchases.set(id, (this.pendingPurchases.get(id) ?? 0) + 1);
    this.drone.dropAt(this.player.position, () => {
      const pendingCount = this.pendingPurchases.get(id) ?? 0;
      if (pendingCount <= 1) this.pendingPurchases.delete(id);
      else this.pendingPurchases.set(id, pendingCount - 1);
      if (id === "food") {
        this.growthLevel += 1;
        this.player.setGrowth(this.growthLevel);
        this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
        this.updateShop();
        this.ui.announce("You feel bigger. The field looks a little smaller.");
        return;
      }
      if (id === "farm") {
        const biome = this.field.biomeAt(this.player.position);
        const farmPosition = this.farms.plantNear(this.player.position, biome);
        if (this.gameMode === "multiplayer" && this.multiplayerSharedGrass) {
          this.multiplayer?.send({ type: "farm", x: farmPosition.x, z: farmPosition.z, biome });
        }
        this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
        this.updateShop();
        this.ui.announce(`Farm planted. Your farms make ${this.farms.productionPerMinute.toLocaleString()} grass per minute.`);
        return;
      }
      if (id === "factory") {
        const factoryPosition = this.farms.plantFactoryNear(this.player.position);
        if (this.gameMode === "multiplayer" && this.multiplayerSharedGrass) {
          this.multiplayer?.send({ type: "factory", x: factoryPosition.x, z: factoryPosition.z });
        }
        this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
        this.updateShop();
        this.ui.announce(`Factory built. Your facilities make ${this.farms.productionPerMinute.toLocaleString()} grass per minute.`);
        return;
      }
      this.inventory.add(id);
      if (id === "medkit") {
        this.medkitCount += 1;
        this.updateShop();
        this.ui.announce("Med kit collected. Use it from your inventory to restore up to 50 HP.");
        return;
      }
      if (id === "astronaut" || id === "torch") {
        if (id === "torch") this.player.setTorchEnabled(true, this.upgrades.get("torch")?.torch ?? 1);
        this.updateShop();
        this.ui.announce(`${item.name} collected. It works automatically.`);
        return;
      }
      if (this.player.isDriving && !this.isVehicle(id)) {
        this.player.toggleDriving();
        this.ui.setVehicleMode(null);
      }
      this.equipped = id;
      this.player.setTool(id);
      this.syncItemUpgrade(id);
      this.ui.setVehicleMode(this.player.isDriving ? this.player.vehicleKind : null);
      this.ui.setToolAvailable(this.toolActionLabel());
      this.updateShop();
      this.ui.announce(`${item.name} picked up! It's yours.`);
    });
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.updateShop();
    this.ui.announce(`${item.name} ordered. Pick up the package when it lands.`);
  }

  private handleInventoryAction(id: ToolId): void {
    if (!this.inventory.has(id) || id === "astronaut" || id === "torch") return;
    if (id === "medkit") {
      if (this.gameMode !== "multiplayer" || this.medkitCount <= 0) return;
      if (this.multiplayerHealth >= 100) {
        this.ui.announce("Your HP is already full.");
        return;
      }
      this.medkitCount -= 1;
      this.multiplayerHealth = Math.min(100, this.multiplayerHealth + 50);
      if (this.medkitCount === 0) this.inventory.delete("medkit");
      this.ui.updateMultiplayerHud(this.multiplayerHealth, this.remotePlayers.size + 1);
      this.updateShop();
      this.ui.announce("Med kit used. Restored 50 HP.");
      return;
    }
    if (this.equipped === id) {
      this.equipped = null;
      this.player.setTool(null);
      this.syncItemUpgrade(id);
      if (this.player.isDriving) this.player.toggleDriving();
      this.ui.setVehicleMode(null);
      this.ui.setToolAvailable(null);
      this.updateShop();
      this.ui.announce(`${this.itemName(id)} unequipped.`);
      return;
    }
    this.equipped = id;
    this.player.setTool(id);
    this.syncItemUpgrade(id);
    this.ui.setVehicleMode(this.player.isDriving ? this.player.vehicleKind : null);
    this.ui.setToolAvailable(this.toolActionLabel());
    this.updateShop();
    this.ui.announce(`${this.itemName(id)} equipped.`);
  }

  private handleUpgradeAction(id: ToolId, upgrade: keyof UpgradeLevel): void {
    if (!this.inventory.has(id) || id === "food") return;
    const previousUpgradeCount = this.totalUpgradeLevels();
    const level = this.upgrades.get(id) ?? createUpgradeLevel();
    const limits: Partial<Record<keyof UpgradeLevel, number>> = {
      multiplier: id === "shears" ? 50 : 8,
      speed: id === "gloves" ? 5 : 8,
      radius: 8,
      shots: 8,
      velocity: 8,
      length: 8,
      width: 8,
      rollers: 4,
      torch: 8,
    };
    if ((id === "shuriken" || id === "bow") && (upgrade === "speed" || upgrade === "multiplier")) limits[upgrade] = 8;
    if (id === "harvester" && upgrade === "multiplier") limits.multiplier = 8;
    const max = limits[upgrade] ?? 10;
    if (level[upgrade] >= max) {
      this.ui.announce("This upgrade is already at its maximum.");
      return;
    }
    const cost = this.priceFor(100 * (level[upgrade] ** 2) * 1.5);
    if (this.blades < cost) {
      this.ui.announce(`Upgrade needs ${cost.toLocaleString()} blades.`);
      return;
    }
    this.addGrass(-cost);
    level[upgrade] = level[upgrade] + 1;
    this.upgrades.set(id, level);
    this.syncItemUpgrade(id);
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.ui.updateInventory(Array.from(this.inventory), this.equipped, this.upgrades, this.priceMultiplier(), this.medkitCount);
    this.ui.announce(previousUpgradeCount < SCENERY_BREAK_UPGRADES && this.totalUpgradeLevels() >= SCENERY_BREAK_UPGRADES
      ? "Your upgrades can now break trees and rocks."
      : `${this.itemName(id)} upgrade improved.`);
  }

  private updateShop(): void {
    const items = SHOP_CATALOG.filter((item) => item.id !== "medkit" || this.gameMode === "multiplayer").map((item) => ({
      ...item,
      price: this.priceFor(item.price),
      owned: this.inventory.has(item.id),
      pending: item.id !== "food" && item.id !== "farm" && item.id !== "factory" && item.id !== "medkit"
        && (this.pendingPurchases.get(item.id) ?? 0) > 0,
      selected: this.equipped === item.id,
    }));
    this.ui.updateShop(items);
    this.ui.updateInventory(Array.from(this.inventory), this.equipped, this.upgrades, this.priceMultiplier(), this.medkitCount);
  }

  private itemName(id: ToolId): string {
    return SHOP_CATALOG.find((item) => item.id === id)?.name ?? "Tool";
  }

  private priceFor(basePrice: number): number {
    return Math.max(1, Math.round(basePrice * this.priceMultiplier()));
  }

  private priceMultiplier(): number {
    return this.cheats.prices === "cheap" ? 0.2 : this.cheats.prices === "high" ? 5 : 1;
  }

  private togglePerspective(): void {
    if (this.state !== "playing") return;
    this.firstPerson = !this.firstPerson;
    this.player.setFirstPerson(this.firstPerson);
    this.camera.fov = this.firstPerson ? 72 : 42;
    this.camera.updateProjectionMatrix();
    this.ui.setPerspective(this.firstPerson);
  }

  private useTool(): void {
    if (this.state !== "playing") return;

    if (this.equipped === "bow" && !this.player.isDriving) {
      if (this.bowChargeElapsed < 0) this.beginBowCharge();
      return;
    }

    if (this.player.isDriving) {
      if (this.player.vehicleKind === "tank") this.launchWeapon("rocket");
      else if (this.player.vehicleKind === "gunner") this.launchWeapon("bullet");
      return;
    }

    if (this.equipped === "gloves") {
      this.player.punch();
      const impact = this.player.position.clone().addScaledVector(this.player.forward, 1.15);
      const upgrade = this.upgrades.get("gloves");
      const radius = 1.45 + (upgrade?.radius ?? 1) * 0.12;
      this.multiplayer?.send({
        type: "melee",
        kind: "gloves",
        origin: [this.player.position.x, this.player.position.y + 1, this.player.position.z],
        target: [impact.x, impact.y + 1, impact.z],
      });
      this.harvestAt(impact, radius, 2.4, this.player.forward);
      this.damageBotsNear(impact, radius, 20);
    } else if (this.equipped === "blaster") {
      this.launchWeapon("bullet");
    } else if (this.equipped === "rocket") {
      this.launchWeapon("rocket");
    } else if (this.equipped === "shuriken") {
      this.launchWeapon("shuriken");
    } else if (this.equipped === "saw") {
      const upgrade = this.upgrades.get("saw");
      const center = this.player.position.clone().addScaledVector(this.player.forward, 1.5);
      const radius = 1.2 + ((upgrade?.length ?? 1) - 1) * 0.55;
      this.multiplayer?.send({
        type: "melee",
        kind: "saw",
        origin: [this.player.position.x, this.player.position.y + 1, this.player.position.z],
        target: [center.x, center.y + 1, center.z],
      });
      const right = new THREE.Vector3(-this.player.forward.z, 0, this.player.forward.x);
      const left = center.clone().addScaledVector(right, -radius);
      const rightEnd = center.clone().addScaledVector(right, radius);
      const result = this.field.harvestAlongSegment(left, rightEnd, 0.85, 2.5);
      this.rewardForHarvest(result, center, radius * 2, 2.5);
      this.damageBotsAlongSegment(left, rightEnd, 0.85, 12);
      if (this.totalUpgradeLevels() >= SCENERY_BREAK_UPGRADES) {
        this.addGrass(this.field.harvestSceneryNear(center, radius));
      }
    } else if (!this.equipped) {
      this.player.punchBare();
      const impact = this.player.position.clone().addScaledVector(this.player.forward, 1);
      this.multiplayer?.send({
        type: "melee",
        kind: "fist",
        origin: [this.player.position.x, this.player.position.y + 1, this.player.position.z],
        target: [impact.x, impact.y + 1, impact.z],
      });
      this.harvestAt(impact, 0.9, 1.25, this.player.forward);
      this.damageBotsNear(impact, 0.9, 10);
    }
  }

  private beginToolUse(): void {
    if (this.state !== "playing") return;
    if (this.equipped === "bow" && !this.player.isDriving) {
      this.beginBowCharge();
      return;
    }
    if (this.equipped === "shuriken" && !this.player.isDriving) {
      if (this.shurikenChargeElapsed < 0) this.shurikenChargeElapsed = 0;
      return;
    }
    this.useTool();
  }

  private beginBowCharge(): void {
    if (this.bowChargeElapsed >= 0) return;
    this.bowChargeElapsed = 0;
    this.player.setBowCharge(0);
    this.ui.announce("Hold to charge your arrow.");
  }

  private endToolUse(): void {
    if (this.equipped === "shuriken" && this.shurikenChargeElapsed >= 0) {
      this.shurikenChargeElapsed = -1;
      if (this.state === "playing") this.launchWeapon("shuriken");
      return;
    }
    if (this.bowChargeElapsed < 0) return;
    const level = this.upgrades.get("bow");
    const chargeTime = 1.2 / (level?.speed ?? 1);
    const charge = THREE.MathUtils.clamp(this.bowChargeElapsed / chargeTime, 0.25, 1);
    this.bowChargeElapsed = -1;
    this.player.setBowCharge(0);
    if (this.state === "playing") this.launchWeapon("arrow", charge);
  }

  private launchWeapon(kind: WeaponKind, charge = 1): void {
    if (this.weaponCooldown > 0) return;
    const source: ToolId = this.player.vehicleKind === "tank" ? "tank"
      : this.player.vehicleKind === "gunner" ? "gunner"
        : this.equipped ?? "blaster";
    const upgrade = this.upgrades.get(source);
    const speedLevel = upgrade?.speed ?? 1;
    const shotCount = kind === "arrow" ? 1 : Math.min(8, upgrade?.shots ?? 1);
    this.weaponCooldown = (kind === "rocket" ? 0.9 : kind === "arrow" ? 0.75 : kind === "shuriken" ? 0.65 : 0.2) / speedLevel;

    const origin = this.player.aimPosition;
    const direction = this.player.forward.clone();
    const maxDistance = kind === "rocket" || kind === "arrow" || kind === "shuriken" ? 36 : 24;
    const botTarget = this.gameMode === "bot" || this.gameMode === "multiplayer" && this.multiplayer?.isHost
      ? this.findBotShotTarget(origin, direction, maxDistance)
      : null;
    const grassTarget = this.field.findShotTarget(origin, direction, maxDistance);
    const target = botTarget?.position ?? grassTarget ?? origin.clone().addScaledVector(direction, maxDistance);
    if (!grassTarget) target.y = 0.45;

    for (let shot = 0; shot < shotCount; shot += 1) {
      const spreadRadius = shotCount > 1 ? 0.45 + shotCount * 0.16 : 0;
      const angle = shotCount > 1 ? (Math.PI * 2 * shot) / shotCount : 0;
      const shotTarget = target.clone().add(new THREE.Vector3(Math.cos(angle) * spreadRadius, 0, Math.sin(angle) * spreadRadius));
      const shotDirection = shotTarget.clone().sub(origin).normalize();
      this.multiplayer?.send({
        type: "attack",
        kind,
        origin: [origin.x, origin.y, origin.z],
        target: [shotTarget.x, shotTarget.y, shotTarget.z],
      });
      this.projectiles.fire(origin, shotTarget, kind, (impact) => {
        const harvestMultiplier = kind === "shuriken" || kind === "arrow" ? upgrade?.multiplier ?? 1 : 1;
        const force = (kind === "arrow" ? 2.5 * charge : 2.5) * harvestMultiplier;
        const result = kind === "rocket"
          ? this.field.harvestNear(impact, 7.5 + ((upgrade?.radius ?? 1) - 1) * 0.65, 3.8)
          : this.field.harvestNear(impact, kind === "shuriken" ? 1.7 : 1.2, force, shotDirection);
        const radius = kind === "rocket" ? 7.5 + ((upgrade?.radius ?? 1) - 1) * 0.65 : kind === "shuriken" ? 1.7 : 1.2;
        this.rewardForHarvest(result, impact, radius, kind === "rocket" ? 3.8 : force);
        const damage = kind === "rocket" ? 50 : kind === "arrow" ? 16 : kind === "shuriken" ? 13 : 12;
        if (kind === "rocket") this.damageBotsNear(impact, radius, damage);
        else this.damageBotsAlongSegment(origin, impact, kind === "shuriken" ? 1.15 : 0.72, damage);
        if (result.count === 0) this.ui.announce(kind === "rocket" ? "Rocket impact!" : "Shot missed the grass.");
      });
    }
    const message = kind === "rocket" ? "Rocket away!" : kind === "arrow" ? "Arrow away!" : kind === "shuriken" ? "Shuriken thrown!" : "Blaster shot!";
    this.ui.announce(message);
  }

  private harvestAt(position: THREE.Vector3, radius: number, force: number, direction?: THREE.Vector3): void {
    const result = this.field.harvestNear(position, radius, force, direction);
    this.rewardForHarvest(result, position, radius, force);
  }

  private rewardForHarvest(
    result: { count: number; blades: number },
    center?: THREE.Vector3,
    radius = 1.2,
    force = 1,
    end?: THREE.Vector3,
  ): void {
    if (result.count === 0) return;
    if (center && this.gameMode === "multiplayer") {
      this.multiplayer?.send({
        type: "harvest",
        x: center.x,
        z: center.z,
        ...(end ? { endX: end.x, endZ: end.z } : {}),
        radius,
        force,
        amount: result.blades,
      });
    }
    this.addGrass(result.blades, this.gameMode !== "multiplayer");
    if (this.state === "playing") this.ui.announce(`+${result.blades} blades · ${result.count} tufts cleared`);
  }

  private toolActionLabel(): string | null {
    if (!this.equipped && (this.gameMode === "multiplayer" || this.gameMode === "bot")) return "Punch";
    if (this.player.isDriving) {
      if (this.player.vehicleKind === "tank") return "Fire rockets";
      if (this.player.vehicleKind === "gunner") return "Fire blaster";
      return null;
    }
    if (this.equipped === "gloves") return "Punch";
    if (this.equipped === "blaster") return "Fire grass penetrator";
    if (this.equipped === "rocket") return "Fire rocket";
    if (this.equipped === "shuriken") return "Throw shuriken";
    if (this.equipped === "bow") return "Charge arrow";
    return null;
  }

  private syncItemUpgrade(id: ToolId): void {
    if (id === "gloves") {
      this.player.setPunchSpeedMultiplier(this.upgrades.get("gloves")?.speed ?? 1);
      return;
    }
    if (id === "sandals") {
      const speed = this.upgrades.get("sandals")?.speed ?? 1;
      this.player.setWalkSpeedMultiplier(speed);
      return;
    }
    if (id === "torch") {
      this.player.setTorchEnabled(this.inventory.has("torch"), this.upgrades.get("torch")?.torch ?? 1);
      return;
    }
    if (id === "saw") {
      this.player.setSawLengthMultiplier(this.upgrades.get("saw")?.length ?? 1);
      return;
    }
    if (this.isVehicle(id)) {
      const level = this.upgrades.get(id);
      this.player.setVehicleSpeedMultiplier(level?.velocity ?? 1);
      this.player.setPlowerWidthMultiplier(level?.width ?? 1);
      this.player.setTorchEnabled(this.inventory.has("torch") || (level?.torch ?? 1) > 1, level?.torch ?? 1);
      return;
    }
    this.player.setTorchEnabled(this.inventory.has("torch"));
  }

  private isVehicle(id: ToolId): id is VehicleId {
    return id === "car" || id === "gunner" || id === "tank" || id === "bus"
      || id === "mower" || id === "plower" || id === "harvester";
  }

  private animate = (): void => {
    this.animationFrame = window.requestAnimationFrame(this.animate);
    const now = performance.now();
    const delta = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    if (this.state === "loading") {
      this.player.update(delta, 0, 0, true);
    }

    if (this.state === "cutscene" && this.openingCutscene.update(delta)) {
      this.openingCutscene.hide();
      this.player.setVisible(true);
      this.clearKeys();
      this.state = "playing";
      this.lastFrameTime = now;
      this.ui.showGame();
    }

    if (this.state === "ending" && this.openingCutscene.updateEnding(delta)) {
      this.state = "ending-fade";
      this.endingFadeElapsed = 0;
      this.ui.fadeEndingToMenu();
    }

    if (this.state === "ending-fade") {
      this.endingFadeElapsed += delta;
      if (this.endingFadeElapsed >= 0.9) {
        this.openingCutscene.hide();
        this.state = "menu";
        this.lastFrameTime = now;
        this.ui.showMenu(true);
      }
    }

    if (this.state === "sinking" && this.player.updateSinking(delta)) {
      this.state = "dead";
      this.ui.showDeath();
    }

    if (this.state === "playing") {
      this.elapsed += delta;
      this.harvestCooldown -= delta;
      this.weaponCooldown = Math.max(0, this.weaponCooldown - delta);
      this.rollerCooldown = Math.max(0, this.rollerCooldown - delta);
      const overlayOpen = this.ui.isOverlayOpen();
      const moveX = overlayOpen ? 0
        : Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) - Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft"));
      const moveZ = overlayOpen ? 0
        : Number(this.keys.has("KeyS") || this.keys.has("ArrowDown")) - Number(this.keys.has("KeyW") || this.keys.has("ArrowUp"));
      const jump = !overlayOpen && (this.pressed.has("Space") || this.pressed.has("ArrowUp"));
      const fire = !overlayOpen && this.pressed.has("KeyF");
      const enterCar = !overlayOpen && this.pressed.has("KeyE");
      const previousPosition = this.player.position.clone();
      this.player.update(delta, moveX, moveZ, jump);
      const canWalkOverPonds = this.player.isDriving || this.growthLevel >= 6 || this.inventory.has("floats");
      const collision = this.field.resolveMovement(
        previousPosition,
        this.player.position,
        this.player.collisionRadius,
        canWalkOverPonds,
        this.totalUpgradeLevels() >= SCENERY_BREAK_UPGRADES || this.player.vehicleKind === "harvester",
        this.inventory.has("sandals"),
        this.inventory.has("astronaut"),
      );
      this.player.constrainPosition(collision.position);
      const collisionRadius = this.player.isDriving
        ? (this.player.vehicleKind === "plower" ? 3.2 : this.player.vehicleKind === "harvester" ? 4.1 : this.player.collisionRadius)
        : 1.2 * (1 + this.growthLevel * 0.12);
      const sweep = this.field.harvestAlongSegment(previousPosition, this.player.position, collisionRadius, 2.2);
      if (sweep.count > 0) this.rewardForHarvest(sweep, this.player.position, collisionRadius, 2.2);
      this.pressed.clear();

      if (collision.pond) {
        this.state = "sinking";
        this.clearKeys();
        this.player.beginSinking();
      } else if (collision.hazard === "lava" || collision.hazard === "snow") {
        this.handleFieldHazard(collision.hazard);
      }

      const selectedVehicle = this.player.selectedVehicle;
      if (this.state === "playing" && enterCar && selectedVehicle && this.inventory.has(selectedVehicle)) {
        const driving = this.player.toggleDriving();
        this.ui.setVehicleMode(driving ? selectedVehicle : null);
        this.ui.setToolAvailable(this.toolActionLabel());
        this.ui.announce(driving ? `${this.itemName(selectedVehicle)} ready. Hold W to drive.` : "Back on your own two feet.");
      }

      if (this.state === "playing" && fire) this.useTool();

      if (this.state === "playing") {
        const fieldLocations = this.gameMode === "multiplayer"
          ? [
            this.player.position,
            ...Array.from(this.remotePlayers.values(), (remote) => new THREE.Vector3(remote.state.x, 0, remote.state.z)),
            ...(this.multiplayer?.isHost ? Array.from(this.bots.values(), (bot) => bot.player.position) : []),
          ]
          : this.gameMode === "bot"
            ? [this.player.position, ...Array.from(this.bots.values(), (bot) => bot.player.position)]
            : this.player.position;
        this.field.updateAround(fieldLocations);
        this.updateDayCycle();
        this.updateRemotePlayers(delta);
        if (this.gameMode === "multiplayer") {
          const remoteDots = Array.from(this.remotePlayers.values(), (remote, index) => ({
            x: remote.state.x,
            z: remote.state.z,
            color: ["#ff7e73", "#72c7ff", "#d8e16c", "#c08cff"][index % 4],
          }));
          this.ui.updateCompass(
            Math.atan2(this.player.forward.x, -this.player.forward.z),
            remoteDots,
            this.player.position,
          );
        }
        this.updateMultiplayer(delta);
        if (this.gameMode === "bot" || this.gameMode === "multiplayer" && this.multiplayer?.isHost && this.bots.size > 0) {
          this.updateBots(delta);
        }
        if (this.bowChargeElapsed >= 0) {
          this.bowChargeElapsed += delta;
          const chargeTime = 1.2 / (this.upgrades.get("bow")?.speed ?? 1);
          this.player.setBowCharge(this.bowChargeElapsed / chargeTime);
        }
        if (this.shurikenChargeElapsed >= 0) this.shurikenChargeElapsed += delta;
        const biome = this.field.biomeAt(this.player.position);
        if (biome !== this.currentBiome) {
          this.currentBiome = biome;
          this.ui.setBiome(biome);
        }
        this.field.updateRegrowth(now, delta);
        this.drone.update(delta, this.player.position);
        this.projectiles.update(delta);
        if (this.gameMode !== "multiplayer" || !this.multiplayerSharedGrass || this.multiplayer?.isHost) {
          this.addGrass(this.farms.update(delta));
        }
        if (this.player.isDriving && this.player.vehicleKind === "plower" && this.player.speed > 0.5
          && this.rollerCooldown <= 0) {
          const level = this.upgrades.get("plower") ?? createUpgradeLevel();
          this.launchPloughRoller();
          this.rollerCooldown = 2.4 / level.rollers;
        }
      }

      if (this.state === "playing" && !overlayOpen && this.harvestCooldown <= 0) {
        const vehicleRadius = this.player.vehicleKind === "tank" ? 4.5
          : this.player.vehicleKind === "gunner" ? 4
            : this.player.vehicleKind === "mower" ? 2.5
              : this.player.vehicleKind === "plower" ? 3.2 : 3.5;
        const baseRadius = this.player.isDriving ? vehicleRadius : 1.2 * (1 + this.growthLevel * 0.12);
        const radius = !this.player.isDriving && this.equipped === "shears"
          ? 3.4
          : !this.player.isDriving && this.equipped === "gloves" ? 2 : baseRadius;
        // Moving faster, jumping, and using a tool all make each grass impact more rewarding.
        const impactForce = this.player.isDriving
          ? this.player.vehicleKind === "tank" ? 2.8 : this.player.vehicleKind === "gunner" ? 2.4 : 2.2
          : 0.65 + Math.min(this.player.speed / 12, 1);
        const vehicleUpgrade = this.player.vehicleKind ? this.upgrades.get(this.player.vehicleKind) : undefined;
        const vehicleMultiplier = this.player.isDriving && (this.player.vehicleKind === "mower" || this.player.vehicleKind === "plower")
          ? vehicleUpgrade?.multiplier ?? 1
          : 1;
        const force = impactForce * (this.equipped === "shears" ? 1.7 : this.equipped === "gloves" ? 1.35 : 1) * vehicleMultiplier;
        const heightBoost = 1 + this.player.position.y * 0.22;
        const shearsUpgrade = this.upgrades.get("shears");
        const harvestMultiplier = this.equipped === "shears" ? (shearsUpgrade?.multiplier ?? 1) : 1;
        const result = this.field.harvestNear(this.player.position, radius, force * heightBoost);
        if (result.count > 0 && harvestMultiplier > 1) {
          result.blades = Math.round(result.blades * harvestMultiplier);
        }
        if (result.count > 0) {
          this.rewardForHarvest(result, this.player.position, radius, force * heightBoost);
          this.harvestCooldown = this.player.isDriving ? 0.34 : 0.42;
        } else {
          this.harvestCooldown = 0.12;
        }
        if (this.player.isDriving && this.player.vehicleKind === "harvester") {
          const sceneryPosition = this.player.position.clone().addScaledVector(this.player.forward, 1.5);
          const sceneryReward = this.field.harvestSceneryNear(sceneryPosition, radius + 1.5);
          if (sceneryReward > 0) this.addGrass(sceneryReward);
        }
      }

      if (now - this.previousHudUpdate > 250) {
        this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
        this.previousHudUpdate = now;
      }
    }

    this.updateCamera(delta);
    this.renderer.render(this.scene, this.camera);
    this.shopIcons.render(this.ui.getVisibleIconTargets(), delta);
  };

  private updateBots(delta: number): void {
    const compassPlayers: Array<{ x: number; z: number; color: string }> = [];
    const formationCenter = this.player.position.clone();
    for (const bot of this.bots.values()) formationCenter.add(bot.player.position);
    formationCenter.divideScalar(this.bots.size + 1);
    formationCenter.lerp(this.player.position, 0.65);
    const weapons: Array<{ tool: ToolId; vehicle: boolean }> = [
      { tool: "gloves", vehicle: false },
      { tool: "blaster", vehicle: false },
      { tool: "rocket", vehicle: false },
      { tool: "gunner", vehicle: true },
      { tool: "tank", vehicle: true },
    ];

    for (const bot of this.bots.values()) {
      bot.contactCooldown = Math.max(0, bot.contactCooldown - delta);
      bot.graceElapsed = Math.max(0, bot.graceElapsed - delta);
      bot.engagementElapsed = Math.max(0, bot.engagementElapsed - delta);
      if (bot.engaged && bot.engagementElapsed <= 0) {
        bot.engaged = false;
        bot.hitsInExchange = 0;
        bot.graceElapsed = bot.intelligence === "expert"
          ? 10
          : bot.intelligence === "smart" ? 20 : 30;
      }
      bot.trickRemaining = Math.max(0, bot.trickRemaining - delta);
      bot.inventoryCycleElapsed -= delta;
      if (bot.inventoryCycleElapsed <= 0) {
        bot.inventoryCycleElapsed = 30 + Math.random() * 30;
        const inventory = Array.from(bot.ownedItems);
        if (inventory.length > 0) {
          bot.inventoryCycleIndex = (bot.inventoryCycleIndex + 1) % inventory.length;
          bot.cycledTool = inventory[bot.inventoryCycleIndex];
        }
      }
      if (bot.respawnElapsed > 0) {
        bot.respawnElapsed -= delta;
        if (bot.respawnElapsed <= 0) {
          const angle = Math.random() * Math.PI * 2;
          const distance = 6 + Math.random() * 8;
          bot.player.position.set(
            this.player.position.x + Math.cos(angle) * distance,
            0,
            this.player.position.z + Math.sin(angle) * distance,
          );
          bot.health = 100;
          bot.player.setHealthDisplay(bot.health);
          bot.player.setVisible(true);
          bot.target.copy(bot.player.position);
          bot.thinkElapsed = 0;
        }
        continue;
      }
      bot.thinkElapsed -= delta;
      bot.investmentElapsed -= delta;
      bot.incomeElapsed += delta;
      if (bot.passiveIncome > 0 && bot.incomeElapsed >= 1) {
        const income = Math.floor(bot.passiveIncome * bot.incomeElapsed / 60);
        bot.incomeElapsed -= income * 60 / bot.passiveIncome;
        bot.blades = Math.floor(bot.blades + income);
        if (bot.sharedGrass) this.addGrass(income, this.gameMode === "multiplayer");
      }
      bot.attackCooldown = Math.max(0, bot.attackCooldown - delta);
      compassPlayers.push({ x: bot.player.position.x, z: bot.player.position.z, color: bot.color });
      bot.trickElapsed -= delta;
      if (bot.trickElapsed <= 0) {
        const interval = bot.intelligence === "expert" ? 60
          : bot.intelligence === "smart" ? 30 : 10;
        bot.trickElapsed = interval * (0.85 + Math.random() * 0.3);
        bot.trickRemaining = 2 + Math.random() * (bot.intelligence === "expert" ? 4 : bot.intelligence === "smart" ? 3 : 2);
        const tricks: Array<"wander" | "circle" | "idle" | "jump" | "shoot"> =
          ["wander", "circle", "idle", "jump", "shoot"];
        bot.trickKind = tricks[Math.floor(Math.random() * tricks.length)];
        bot.detourSide *= -1;
      }
      if (bot.thinkElapsed <= 0) {
        bot.thinkElapsed = 1.2 + Math.random() * 1.1;
        const offsetAngle = (Number(bot.id.slice(4)) / Math.max(1, this.bots.size)) * Math.PI * 2;
        const offsetRadius = 5 + (Number(bot.id.slice(4)) % 2) * 2;
        const formationTarget = formationCenter.clone().add(new THREE.Vector3(
          Math.cos(offsetAngle + this.elapsed * 0.08) * offsetRadius,
          0,
          Math.sin(offsetAngle + this.elapsed * 0.08) * offsetRadius,
        ));
        const playerDistance = bot.player.position.distanceTo(this.player.position);
        const foragingRadius = bot.intelligence === "expert" ? 22 : bot.intelligence === "smart" ? 16 : 10;
        const availableGrass = this.field.findGrassTarget(bot.player.position, foragingRadius);
        bot.target.copy(availableGrass ?? formationTarget);
        const followRadius = bot.hostile ? CHUNK_LIMITS.hostile : CHUNK_LIMITS.friendly;
        if (playerDistance > followRadius) bot.target.copy(formationTarget);
        const previousCombatTargetId = bot.combatTargetId;
        bot.combatTargetId = null;
        if (!bot.hostile && playerDistance < 12) bot.target.copy(availableGrass ?? bot.player.position);
        if (bot.hostile && bot.graceElapsed <= 0) {
          let closest = playerDistance <= CHUNK_LIMITS.hostileRange
            ? { id: "player", position: this.player.position, distance: playerDistance }
            : null as { id: string; position: THREE.Vector3; distance: number } | null;
          if (this.gameMode === "multiplayer") {
            for (const [userId, remote] of this.remotePlayers) {
              if (userId.startsWith("bot:") || remote.state.hp <= 0) continue;
              const position = new THREE.Vector3(remote.state.x, 0, remote.state.z);
              const distance = bot.player.position.distanceTo(position);
              if (distance <= CHUNK_LIMITS.hostileRange && (!closest || distance < closest.distance)) {
                closest = { id: userId, position, distance };
              }
            }
          }
          for (const other of this.bots.values()) {
            if (other === bot || other.respawnElapsed > 0 || !other.hostile) continue;
            const distance = bot.player.position.distanceTo(other.player.position);
            if (distance <= CHUNK_LIMITS.hostileRange && (!closest || distance < closest.distance)) {
              closest = { id: other.id, position: other.player.position, distance };
            }
          }
          if (closest) {
            bot.combatTargetId = closest.id;
            bot.target.copy(closest.position);
            const melee = !bot.ownedItems.has("blaster") && !bot.ownedItems.has("rocket")
              && !bot.ownedItems.has("shuriken") && !bot.ownedItems.has("bow")
              && !bot.ownedItems.has("gunner") && !bot.ownedItems.has("tank");
            const approachDistance = melee ? 1.25 : 7;
            const toward = bot.player.position.clone().sub(closest.position).setY(0);
            if (toward.lengthSq() === 0) toward.set(1, 0, 0);
            bot.target.copy(closest.position).addScaledVector(toward.normalize(), approachDistance);
            if (!bot.engaged || previousCombatTargetId !== closest.id) {
              bot.engaged = true;
              bot.engagementElapsed = bot.intelligence === "expert"
                ? 5 + Math.random() * 4
                : bot.intelligence === "smart" ? 3 + Math.random() * 3 : 4;
              bot.hitsInExchange = 0;
              bot.exchangeLimit = bot.intelligence === "expert"
                ? 2 + Math.floor(Math.random() * 4)
                : bot.intelligence === "smart" ? 1 + Math.floor(Math.random() * 4) : 1 + Math.floor(Math.random() * 2);
            }
          } else {
            bot.engaged = false;
          }
        }
      }
      const currentWeapon = weapons[bot.tier];
      const sandalLevel = bot.upgrades.get("sandals")?.speed ?? 1;
      const intelligenceScale = bot.intelligence === "expert" ? 1.1
        : bot.intelligence === "basic" ? 0.75 : 1;
      const speedLevel = intelligenceScale * Math.pow(1.08, sandalLevel - 1);
      const selectedTool = bot.cycledTool && bot.ownedItems.has(bot.cycledTool)
        ? bot.cycledTool
        : this.chooseBotTool(bot, bot.ownedItems.has(currentWeapon.tool) ? currentWeapon.tool : null);
      bot.player.setWalkSpeedMultiplier(speedLevel);
      const vehicleUpgrade = selectedTool ? bot.upgrades.get(selectedTool)?.velocity ?? 1 : 1;
      const vehicleBaseSpeed: Partial<Record<ToolId, number>> = {
        car: 15, gunner: 13, tank: 9, bus: 11, mower: 4, plower: 5, harvester: 7,
      };
      const baseSpeed = selectedTool ? vehicleBaseSpeed[selectedTool] ?? 15 : 15;
      const vehicleSpeed = 0.3 + speedLevel * 0.35 + (vehicleUpgrade - 1) * 0.025;
      bot.player.setVehicleSpeedMultiplier(Math.min(6.5 / baseSpeed, vehicleSpeed));
      bot.player.setTorchEnabled(bot.ownedItems.has("torch"), bot.upgrades.get("torch")?.torch ?? 1);
      bot.player.setTool(selectedTool);
      const selectedVehicle = selectedTool === "car" || selectedTool === "gunner" || selectedTool === "tank"
        || selectedTool === "bus" || selectedTool === "mower" || selectedTool === "plower" || selectedTool === "harvester";
      if (selectedVehicle && !bot.player.isDriving) bot.player.toggleDriving();
      else if (!selectedVehicle && bot.player.isDriving) bot.player.toggleDriving();
      const toTarget = bot.target.clone().sub(bot.player.position);
      const targetDistance = toTarget.length();
      const combatTarget = this.getBotCombatTarget(bot);
      const combatDistance = combatTarget ? bot.player.position.distanceTo(combatTarget.position) : Infinity;
      let moveX = targetDistance > 1.8 ? toTarget.x / targetDistance : 0;
      let moveZ = targetDistance > 1.8 ? toTarget.z / targetDistance : 0;
      let trickJump = false;
      if (bot.trickRemaining > 0) {
        if (bot.trickKind === "idle") {
          moveX = 0;
          moveZ = 0;
        } else if (bot.trickKind === "jump") {
          trickJump = true;
        } else if (bot.trickKind === "circle") {
          moveX = -toTarget.z / Math.max(1, targetDistance);
          moveZ = toTarget.x / Math.max(1, targetDistance);
          bot.aimAngle = Math.atan2(moveX, moveZ);
        } else if (bot.trickKind === "wander") {
          bot.aimAngle += Math.sin(this.elapsed * 1.7 + bot.tier) * delta * 0.8;
          moveX = Math.sin(bot.aimAngle);
          moveZ = Math.cos(bot.aimAngle);
        }
      }
      const signedAngle = Math.atan2(moveX, moveZ);
      bot.aimAngle = bot.hostile && combatTarget
        ? Math.atan2(combatTarget.position.x - bot.player.position.x, combatTarget.position.z - bot.player.position.z)
        : signedAngle;
      bot.player.setWalkSpeedMultiplier(speedLevel);
      const previousBotPosition = bot.player.position.clone();
      bot.player.update(delta, moveX, moveZ, trickJump);
      const collision = this.field.resolveMovement(
        previousBotPosition,
        bot.player.position,
        bot.player.collisionRadius,
        false,
        bot.tier >= 3,
      );
      bot.player.constrainPosition(collision.position);
      if (bot.player.isDriving) bot.player.setFacing(bot.aimAngle);
      const harvestRadius = bot.player.isDriving ? bot.tier >= 4 ? 4 : 3 : 1.8;
      const shearMultiplier = bot.upgrades.get("shears")?.multiplier ?? 1;
      const result = this.field.harvestAlongSegment(
        previousBotPosition,
        bot.player.position,
        harvestRadius,
        (2 + bot.tier * 0.35) * shearMultiplier,
      );
      if (result.count > 0) {
        const reward = Math.floor(result.blades * (1 + Math.max(0, bot.tier - 1) * 0.35));
        bot.blades = Math.floor(bot.blades + reward);
        if (bot.sharedGrass) this.addGrass(reward, false);
        if (this.gameMode === "multiplayer") {
          this.multiplayer?.send({
            type: "harvest",
            x: previousBotPosition.x,
            z: previousBotPosition.z,
            endX: bot.player.position.x,
            endZ: bot.player.position.z,
            radius: harvestRadius,
            force: 2 + bot.tier * 0.35,
            amount: reward,
          });
        }
      }
      const distanceTravelled = bot.player.position.distanceTo(previousBotPosition);
      if (targetDistance > harvestRadius && distanceTravelled < delta * 0.5) bot.stuckElapsed += delta;
      else bot.stuckElapsed = 0;
      if (bot.stuckElapsed >= 0.65) {
        const towardTarget = bot.target.clone().sub(bot.player.position).setY(0).normalize();
        if (towardTarget.lengthSq() === 0) towardTarget.set(1, 0, 0);
        const detour = new THREE.Vector3(-towardTarget.z, 0, towardTarget.x)
          .multiplyScalar(bot.detourSide * 7);
        bot.target.copy(bot.player.position).add(detour);
        bot.detourSide *= -1;
        bot.stuckElapsed = 0;
        bot.thinkElapsed = Math.max(bot.thinkElapsed, 0.7);
      }

      if (bot.investmentElapsed <= 0) this.botInvest(bot);

      const maxFollowDistance = bot.hostile ? CHUNK_LIMITS.hostile : CHUNK_LIMITS.friendly;
      const distanceFromPlayer = bot.player.position.distanceTo(this.player.position);
      if (distanceFromPlayer > maxFollowDistance) {
        const returnVector = this.player.position.clone().sub(bot.player.position).setY(0).normalize();
        bot.player.position.addScaledVector(returnVector, distanceFromPlayer - maxFollowDistance + 1);
        bot.target.copy(bot.player.position);
      }

      const engagementRange = bot.hostility === "hard" ? 28 : bot.hostility === "medium" ? 20 : 12;
      if (bot.hostile && bot.graceElapsed <= 0 && bot.engaged
        && combatTarget && combatDistance < engagementRange && bot.hitsInExchange < bot.exchangeLimit
        && bot.attackCooldown <= 0) {
        const difficultyRate = bot.hostility === "hard" ? 1 : bot.hostility === "medium" ? 0.78 : 0.56;
        const intelligenceRate = bot.intelligence === "expert" ? 0.55 : bot.intelligence === "smart" ? 0.78 : 1;
        const weaponUpgrade = selectedTool ? bot.upgrades.get(selectedTool) : undefined;
        const shotInterval = (bot.tier >= 4 ? 1.05 : bot.tier >= 2 ? 1.25 : 1.35)
          * intelligenceRate / (difficultyRate * (weaponUpgrade?.speed ?? 1));
        bot.attackCooldown = shotInterval;
        bot.player.setFacing(bot.aimAngle);
        bot.hitsInExchange += 1;
        const accuracy = bot.intelligence === "expert" ? 0.92
          : bot.intelligence === "smart" ? 0.72 : 0.45;
        const isRangedTool = selectedTool === "blaster" || selectedTool === "rocket"
          || selectedTool === "shuriken" || selectedTool === "bow"
          || selectedTool === "gunner" || selectedTool === "tank";
        if (!isRangedTool) {
          bot.player.punchBare();
          if (combatDistance < 1.8 && Math.random() < accuracy) {
            const damage = selectedTool === "gloves" ? 20 : 10;
            if (combatTarget.bot) this.damageBot(combatTarget.bot, damage, bot.id);
            else if (combatTarget.local) this.damageBotModePlayer(bot, damage);
            else if (combatTarget.remote) {
              this.multiplayer?.send({ type: "botHit", target: combatTarget.id, botId: bot.id, damage });
            }
          }
        } else {
          const kind: WeaponKind = selectedTool === "bow" ? "arrow"
            : selectedTool === "shuriken" ? "shuriken"
              : selectedTool === "rocket" || selectedTool === "tank" ? "rocket" : "bullet";
          const origin = bot.player.aimPosition;
          const projectileSpeed = kind === "rocket" ? 13 : 42;
          const predictionFactor = bot.intelligence === "expert" ? 1 : bot.intelligence === "smart" ? 0.65 : 0.25;
          const leadTime = Math.min(kind === "rocket" ? 1.8 : 0.8, combatDistance / projectileSpeed) * predictionFactor;
          const target = combatTarget.position.clone().addScaledVector(combatTarget.velocity, leadTime);
          const miss = bot.intelligence === "expert" ? 1.2 : bot.intelligence === "smart" ? 2.4 : 4.2;
          if (Math.random() > accuracy) {
            target.x += (Math.random() - 0.5) * miss;
            target.z += (Math.random() - 0.5) * miss;
          }
          const damage = kind === "rocket" ? 50 : kind === "arrow" ? 16 : kind === "shuriken" ? 13 : 12;
          const shotCount = kind === "arrow" ? 1 : Math.min(8, weaponUpgrade?.shots ?? 1);
          for (let shot = 0; shot < shotCount; shot += 1) {
            const spread = shotCount > 1 ? 0.4 + shotCount * 0.12 : 0;
            const angle = shotCount > 1 ? shot / shotCount * Math.PI * 2 : 0;
            const shotTarget = target.clone().add(new THREE.Vector3(Math.cos(angle) * spread, 0, Math.sin(angle) * spread));
            this.multiplayer?.send({
              type: "botAttack",
              id: bot.id,
              kind,
              origin: [origin.x, origin.y, origin.z],
              target: [shotTarget.x, shotTarget.y, shotTarget.z],
            });
            this.projectiles.fire(origin, shotTarget, kind, (impact) => {
              const radius = kind === "rocket" ? 3.5 : kind === "shuriken" ? 1.15 : 0.85;
              const blast = this.field.harvestNear(impact, radius, 2.8);
              const reward = Math.floor(blast.blades * (1 + Math.max(0, bot.tier - 1) * 0.35));
              bot.blades = Math.floor(bot.blades + reward);
              if (bot.sharedGrass && reward > 0) this.addGrass(reward, false);
              if (combatTarget.bot && combatTarget.bot.player.position.distanceTo(impact)
                <= radius + combatTarget.bot.player.collisionRadius) {
                this.damageBot(combatTarget.bot, damage, bot.id);
              } else if (combatTarget.local && this.player.position.distanceTo(impact)
                <= radius + this.player.collisionRadius) {
                this.damageBotModePlayer(bot, damage);
              } else if (combatTarget.remote && combatTarget.remote.player.position.distanceTo(impact)
                <= radius + combatTarget.remote.player.collisionRadius) {
                this.multiplayer?.send({ type: "botHit", target: combatTarget.id, botId: bot.id, damage });
              }
              if (this.gameMode === "multiplayer" && blast.count > 0) {
                this.multiplayer?.send({
                  type: "harvest",
                  x: impact.x, z: impact.z, radius, force: 2.8, amount: reward,
                });
              }
            });
          }
        }
      }
      const localDistance = bot.player.position.distanceTo(this.player.position);
      if (this.player.isDriving && bot.contactCooldown <= 0
        && localDistance < this.player.collisionRadius + 1.1) {
        this.damageBot(bot, this.player.vehicleKind === "tank" ? 25 : 15, this.multiplayer?.userId ?? "player");
        bot.contactCooldown = 0.8;
      }
      if (bot.hostile && bot.player.isDriving && combatTarget && bot.graceElapsed <= 0
        && combatTarget.bot && bot.player.position.distanceTo(combatTarget.bot.player.position)
          < bot.player.collisionRadius + combatTarget.bot.player.collisionRadius
        && bot.hitsInExchange < bot.exchangeLimit && bot.attackCooldown <= 0) {
        bot.attackCooldown = 1.2;
        bot.hitsInExchange += 1;
        const hit = bot.intelligence === "expert" ? 0.92 : bot.intelligence === "smart" ? 0.72 : 0.45;
        if (Math.random() < hit) this.damageBot(combatTarget.bot, 20, bot.id);
      } else if (bot.hostile && bot.player.isDriving && combatTarget?.remote && bot.graceElapsed <= 0
        && bot.player.position.distanceTo(combatTarget.remote.player.position)
          < bot.player.collisionRadius + combatTarget.remote.player.collisionRadius
        && bot.hitsInExchange < bot.exchangeLimit && bot.attackCooldown <= 0) {
        bot.attackCooldown = 1.2;
        bot.hitsInExchange += 1;
        this.multiplayer?.send({ type: "botHit", target: combatTarget.id, botId: bot.id, damage: 20 });
      } else if (bot.hostile && bot.player.isDriving && combatTarget?.local && bot.graceElapsed <= 0
        && bot.player.position.distanceTo(this.player.position)
          < bot.player.collisionRadius + this.player.collisionRadius
        && bot.hitsInExchange < bot.exchangeLimit && bot.attackCooldown <= 0) {
        bot.attackCooldown = 1.2;
        bot.hitsInExchange += 1;
        this.damageBotModePlayer(bot, 20);
      }
    }
    if (this.gameMode === "bot") {
      this.leaderboardElapsed += delta;
      if (this.leaderboardElapsed >= 0.25) {
        this.leaderboardElapsed = 0;
        this.updateLeaderboard();
      }
    }
    for (const [userId, remote] of this.remotePlayers) {
      if (userId.startsWith("bot:")) continue;
      compassPlayers.push({ x: remote.state.x, z: remote.state.z, color: "#72c7ff" });
    }
    this.ui.updateCompass(
      Math.atan2(this.player.forward.x, -this.player.forward.z),
      compassPlayers,
      this.player.position,
    );
  }

  private updateLeaderboard(): void {
    const shared = this.gameMode === "multiplayer" ? this.multiplayerSharedGrass : this.botSharedGrass;
    const entries = [{
      name: this.multiplayerName || "You",
      blades: this.blades,
      kills: this.kills,
      deaths: this.deaths,
      color: "#c7ed8a",
    }];
    for (const [userId, remote] of this.remotePlayers) {
      entries.push({
        name: remote.state.name,
        blades: shared ? this.blades : remote.state.blades,
        kills: remote.state.kills,
        deaths: remote.state.deaths,
        color: userId.startsWith("bot:") ? "#d8e16c" : "#72c7ff",
      });
    }
    if (this.gameMode === "bot" || this.multiplayer?.isHost) {
      for (const bot of this.bots.values()) {
        entries.push({
          name: bot.name,
          blades: shared ? this.blades : bot.blades,
          kills: bot.kills,
          deaths: bot.deaths,
          color: bot.color,
        });
      }
    }
    this.ui.updateLeaderboard(entries, true);
    if (this.gameMode === "multiplayer" || this.gameMode === "bot") {
      this.ui.updateMultiplayerHud(
        this.multiplayerHealth,
        1 + this.remotePlayers.size + (this.gameMode === "bot" || this.multiplayer?.isHost ? this.bots.size : 0),
      );
    }
  }

  private getBotCombatTarget(bot: BotPlayer): BotCombatTarget | null {
    const id = bot.combatTargetId;
    if (!id) return null;
    if (id === "player") {
      if (this.gameMode === "multiplayer" && !this.multiplayer?.isHost) return null;
      return {
        id,
        position: this.player.position.clone().add(new THREE.Vector3(0, 0.9, 0)),
        velocity: this.player.movementVelocity,
        local: true,
      };
    }
    const targetBot = this.bots.get(id);
    if (targetBot) {
      if (targetBot.respawnElapsed > 0) return null;
      return {
        id,
        position: targetBot.player.position.clone().add(new THREE.Vector3(0, 0.9, 0)),
        velocity: targetBot.player.movementVelocity,
        local: false,
        bot: targetBot,
      };
    }
    const remote = this.remotePlayers.get(id);
    if (!remote || remote.state.hp <= 0) return null;
    return {
      id,
      position: new THREE.Vector3(remote.state.x, 0.9, remote.state.z),
      velocity: new THREE.Vector3(),
      local: false,
      remote,
    };
  }

  private damageBotModePlayer(bot: BotPlayer, damage: number, accidental = false): void {
    if (this.gameMode === "multiplayer" && this.multiplayer?.isHost) {
      this.damageMultiplayerPlayer(`bot:${bot.id}`, damage);
      return;
    }
    if (this.gameMode !== "bot" || this.multiplayerHealth <= 0) return;
    this.multiplayerHealth = Math.max(0, this.multiplayerHealth - Math.min(50, Math.max(0, damage)));
    this.ui.updateMultiplayerHud(this.multiplayerHealth, this.bots.size + 1);
    if (accidental) this.ui.announce(`${bot.name} bumped into you.`);
    if (this.multiplayerHealth > 0) return;
    if (!this.botSharedGrass) {
      bot.blades = Math.floor(bot.blades + this.blades);
      this.blades = 0;
    }
    this.deaths += 1;
    bot.kills += 1;
    if (this.botLoseItemsOnDeath) this.clearPlayerLoadout();
    this.multiplayerHealth = 100;
    this.player.position.set(bot.player.position.x + 2.5, 0, bot.player.position.z + 2.5);
    this.field.updateAround(this.player.position);
    this.ui.updateMultiplayerHud(this.multiplayerHealth, this.bots.size + 1);
    this.ui.announce(`${bot.name} knocked you out. Back in the field!`);
    this.updateLeaderboard();
  }

  private chooseBotTool(bot: BotPlayer, fallback: ToolId | null): ToolId | null {
    if (bot.hostile) {
      if (bot.ownedItems.has("tank")) return "tank";
      if (bot.ownedItems.has("gunner")) return "gunner";
      if (bot.ownedItems.has("rocket")) return "rocket";
      if (bot.ownedItems.has("shuriken")) return "shuriken";
      if (bot.ownedItems.has("bow")) return "bow";
      return bot.ownedItems.has("blaster") ? "blaster" : fallback;
    }
    if (bot.ownedItems.has("harvester")) return "harvester";
    if (bot.ownedItems.has("plower")) return "plower";
    if (bot.ownedItems.has("mower")) return "mower";
    if (bot.ownedItems.has("shears")) return "shears";
    if (bot.ownedItems.has("sandals")) return "sandals";
    return "gloves";
  }

  private botInvest(bot: BotPlayer): void {
    bot.investmentElapsed = bot.intelligence === "expert" ? 0.65 : bot.intelligence === "smart" ? 1.2 : 2;
    let hostileOrder: ToolId[] = [
      "shears", "rocket", "shuriken", "bow", "gunner", "tank", "blaster", "harvester", "plower",
      "sandals", "saw", "car", "bus", "mower", "farm", "factory", "food",
      "torch", "astronaut", "floats",
    ];
    if (bot.intelligence === "expert") {
      const userVehicle = this.player.vehicleKind;
      if (userVehicle === "tank" || userVehicle === "gunner") {
        hostileOrder = ["tank", "rocket", "gunner", ...hostileOrder];
      } else if (this.equipped === "rocket" || this.equipped === "blaster") {
        hostileOrder = ["gunner", "tank", "rocket", ...hostileOrder];
      }
    }
    const friendlyOrder: ToolId[] = [
      "shears", "sandals", "farm", "mower", "factory", "harvester", "plower", "food",
      "car", "bus", "gloves", "saw", "bow", "shuriken", "blaster", "rocket", "gunner",
      "tank", "torch", "astronaut", "floats",
    ];
    const order = bot.hostile ? hostileOrder : friendlyOrder;
    const priceScale = this.priceMultiplier();
    const availableBlades = bot.sharedGrass ? this.blades : bot.blades;
    const nextItem = order
      .filter((id) => !bot.ownedItems.has(id))
      .map((id) => SHOP_CATALOG.find((item) => item.id === id))
      .find((item) => item !== undefined && availableBlades >= Math.ceil(item.price * priceScale));

    if (nextItem) {
      const cost = Math.ceil(nextItem.price * priceScale);
      if (bot.sharedGrass) {
        this.addGrass(-cost, this.gameMode === "multiplayer");
      } else {
        bot.blades = Math.max(0, bot.blades - cost);
      }
      bot.ownedItems.add(nextItem.id);
      bot.upgrades.set(nextItem.id, createUpgradeLevel());
      if (nextItem.id === "blaster") bot.tier = Math.max(bot.tier, 1);
      if (nextItem.id === "rocket") bot.tier = Math.max(bot.tier, 2);
      if (nextItem.id === "gunner") bot.tier = Math.max(bot.tier, 3);
      if (nextItem.id === "tank") bot.tier = Math.max(bot.tier, 4);
      if (nextItem.id === "farm") {
        const biome = this.field.biomeAt(bot.player.position);
        bot.passiveIncome += biome === "savannah" ? 1_000 : biome === "pond" ? 2_000 : 500;
      }
      if (nextItem.id === "factory") bot.passiveIncome += 10_000;
      if (nextItem.id === "food") {
        bot.growth = Math.min(8, bot.growth + 1);
        bot.player.setGrowth(bot.growth);
      }
      return;
    }

    const upgradeTargets = bot.hostile
      ? ["tank", "gunner", "rocket", "shuriken", "bow", "blaster", "car", "bus", "shears", "sandals", "saw"]
      : ["shears", "sandals", "harvester", "plower", "mower", "gloves", "saw", "car", "bus", "bow", "shuriken"];
    for (const id of upgradeTargets as ToolId[]) {
      if (!bot.ownedItems.has(id)) continue;
      const level = bot.upgrades.get(id) ?? createUpgradeLevel();
      for (const { key, maximum } of this.botUpgradeChoices(id)) {
        if (level[key] >= maximum) continue;
        const cost = Math.ceil(150 * level[key] ** 2 * priceScale);
        if ((bot.sharedGrass ? this.blades : bot.blades) < cost) continue;
        if (bot.sharedGrass) {
          this.addGrass(-cost, this.gameMode === "multiplayer");
        } else {
          bot.blades = Math.max(0, bot.blades - cost);
        }
        level[key] += 1;
        bot.upgrades.set(id, level);
        return;
      }
    }
  }

  private botUpgradeChoices(id: ToolId): Array<{ key: keyof UpgradeLevel; maximum: number }> {
    if (id === "shears") return [{ key: "multiplier", maximum: 50 }];
    if (id === "gloves") return [{ key: "speed", maximum: 5 }, { key: "radius", maximum: 10 }];
    if (id === "blaster" || id === "gunner") return [{ key: "speed", maximum: 10 }, { key: "shots", maximum: 8 }];
    if (id === "rocket" || id === "tank") return [
      { key: "speed", maximum: 10 }, { key: "radius", maximum: 10 }, { key: "shots", maximum: 8 },
    ];
    if (id === "shuriken" || id === "bow") return [
      { key: "speed", maximum: 8 }, { key: "multiplier", maximum: 8 },
    ];
    if (id === "saw") return [{ key: "length", maximum: 8 }];
    if (id === "sandals") return [{ key: "speed", maximum: 8 }];
    if (id === "plower") return [
      { key: "velocity", maximum: 8 }, { key: "width", maximum: 8 }, { key: "rollers", maximum: 4 },
    ];
    if (id === "harvester" || id === "mower") return [
      { key: "velocity", maximum: 8 }, { key: "multiplier", maximum: 8 },
    ];
    if (id === "car" || id === "bus") return [{ key: "velocity", maximum: 10 }];
    return [];
  }

  private findBotShotTarget(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): { bot?: BotPlayer; position: THREE.Vector3 } | null {
    let nearest: { bot?: BotPlayer; position: THREE.Vector3; distance: number } | null = null;
    for (const bot of this.bots.values()) {
      if (bot.respawnElapsed > 0) continue;
      const target = bot.player.position.clone().add(new THREE.Vector3(0, 1, 0));
      const offset = target.clone().sub(origin);
      const along = offset.dot(direction);
      if (along <= 0 || along > maxDistance) continue;
      const across = offset.addScaledVector(direction, -along).length();
      if (across > 1.15 || nearest && along >= nearest.distance) continue;
      nearest = { bot, position: target, distance: along };
    }
    for (const [id, remote] of this.remotePlayers) {
      if (!id.startsWith("bot:") || remote.state.hp <= 0) continue;
      const target = new THREE.Vector3(remote.state.x, 1, remote.state.z);
      const offset = target.clone().sub(origin);
      const along = offset.dot(direction);
      if (along <= 0 || along > maxDistance) continue;
      const across = offset.addScaledVector(direction, -along).length();
      if (across > 1.15 || nearest && along >= nearest.distance) continue;
      nearest = { position: target, distance: along };
    }
    return nearest;
  }

  private damageBotsNear(
    position: THREE.Vector3,
    radius: number,
    damage: number,
    killerId = this.multiplayer?.userId ?? "player",
  ): void {
    for (const bot of this.bots.values()) {
      if (bot.respawnElapsed > 0) continue;
      if (bot.player.position.distanceTo(position) <= radius + bot.player.collisionRadius) {
        this.damageBot(bot, damage, killerId);
      }
    }
  }

  private damageBotsAlongSegment(
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    damage: number,
    killerId = this.multiplayer?.userId ?? "player",
  ): void {
    const segment = end.clone().sub(start);
    const lengthSquared = segment.lengthSq();
    for (const bot of this.bots.values()) {
      if (bot.respawnElapsed > 0) continue;
      const offset = bot.player.position.clone().add(new THREE.Vector3(0, 1, 0)).sub(start);
      const progress = lengthSquared === 0 ? 0 : THREE.MathUtils.clamp(offset.dot(segment) / lengthSquared, 0, 1);
      const nearest = start.clone().addScaledVector(segment, progress);
      if (nearest.distanceTo(bot.player.position.clone().add(new THREE.Vector3(0, 1, 0))) <= radius + 0.45) {
        this.damageBot(bot, damage, killerId);
      }
    }
  }

  private damageBot(bot: BotPlayer, damage: number, killerId = "player"): void {
    if (this.gameMode !== "bot" && !(this.gameMode === "multiplayer" && this.multiplayer?.isHost)) return;
    if (bot.respawnElapsed > 0) return;
    bot.health = Math.max(0, bot.health - Math.min(50, Math.max(0, damage)));
    bot.player.setHealthDisplay(bot.health);
    if (bot.health > 0) return;
    bot.deaths += 1;
    bot.respawnElapsed = 3;
    bot.player.setVisible(false);
    const stolenGrass = this.botSharedGrass ? 0 : Math.floor(bot.blades);
    if (!this.botSharedGrass) bot.blades = 0;
    const killerBot = this.bots.get(killerId);
    if (killerBot && killerBot !== bot) {
      killerBot.kills += 1;
      if (!this.botSharedGrass) killerBot.blades = Math.floor(killerBot.blades + stolenGrass);
    } else if (killerId === "player" || killerId === this.multiplayer?.userId) {
      this.kills += 1;
      if (!this.botSharedGrass && stolenGrass > 0) this.addGrass(stolenGrass, false);
    } else if (this.gameMode === "multiplayer" && this.multiplayer?.isHost) {
      const remoteKiller = this.remotePlayers.get(killerId);
      if (remoteKiller) remoteKiller.state.kills += 1;
      this.multiplayer.send({
        type: "knockout",
        victim: `bot:${bot.id}`,
        killer: killerId,
        victimName: bot.name,
        stolenGrass,
      });
    }
    if (this.botLoseItemsOnDeath) {
      bot.ownedItems.clear();
      bot.upgrades.clear();
      bot.tier = 0;
      bot.passiveIncome = 0;
      bot.incomeElapsed = 0;
      bot.growth = 0;
      bot.player.setGrowth(0);
      bot.player.setTool(null);
    }
    this.ui.announce(`${bot.name} was knocked out.`);
    this.updateLeaderboard();
  }

  private updateCamera(delta: number): void {
    const isAiming = this.bowChargeElapsed >= 0 || this.shurikenChargeElapsed >= 0;
    if (!this.firstPerson && isAiming) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 36, 1 - Math.exp(-delta * 7));
      this.camera.updateProjectionMatrix();
    } else if (!this.firstPerson && this.state === "playing") {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 42, 1 - Math.exp(-delta * 7));
      this.camera.updateProjectionMatrix();
    }
    if (this.state === "cutscene" || this.state === "ending" || this.state === "ending-fade") {
      this.camera.position.lerp(new THREE.Vector3(5.5, 4.2, 8.5), 1 - Math.exp(-delta * 2.4));
      this.camera.lookAt(this.openingCutscene.cameraTarget);
      return;
    }
    if (this.state === "loading") {
      this.camera.position.lerp(new THREE.Vector3(0, 3.6, 8), 1 - Math.exp(-delta * 3));
      this.camera.lookAt(0, 1, 0);
      return;
    }
    if (this.firstPerson) {
      const viewPosition = this.player.viewPosition;
      const isAiming = this.bowChargeElapsed >= 0 || this.shurikenChargeElapsed >= 0;
      if (isAiming) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 58, 1 - Math.exp(-delta * 7));
        viewPosition.add(new THREE.Vector3(
          Math.sin(performance.now() * 0.011) * 0.012,
          Math.cos(performance.now() * 0.009) * 0.012,
          0,
        ));
      } else {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 72, 1 - Math.exp(-delta * 7));
      }
      this.camera.updateProjectionMatrix();
      this.camera.position.lerp(viewPosition, 1 - Math.exp(-delta * 12));
      this.camera.lookAt(viewPosition.clone().addScaledVector(this.player.forward, 30));
      return;
    }

    const growthDistance = this.growthLevel * 1.8;
    const desiredPosition = new THREE.Vector3(
      this.player.position.x + this.player.forward.x * 4,
      this.player.position.y + 7.5 + growthDistance,
      this.player.position.z + 12 + growthDistance + this.player.forward.z * 3,
    );
    this.camera.position.lerp(desiredPosition, 1 - Math.exp(-delta * 3));
    this.camera.lookAt(this.player.position.x, this.player.position.y + 0.75, this.player.position.z);
  }

  private totalUpgradeLevels(): number {
    let total = 0;
    for (const level of this.upgrades.values()) {
      total += level.multiplier - 1 + level.speed - 1 + level.radius - 1 + level.shots - 1 + level.velocity - 1;
    }
    return total;
  }
}
