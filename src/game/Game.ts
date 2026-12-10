import * as THREE from "three";
import { DroneDelivery } from "./DroneDelivery.js";
import { FarmSystem } from "./FarmSystem.js";
import { GrassField } from "./GrassField.js";
import { OpeningCutscene } from "./OpeningCutscene.js";
import { Player } from "./Player.js";
import { ProjectileSystem } from "./ProjectileSystem.js";
import { ShopIconGallery } from "./ShopIconGallery.js";
import { UI } from "./UI.js";
import type { FieldBiome, GameCallbacks, ShopItem, ToolId, VehicleId, WeaponKind, UpgradeLevel } from "./types.js";

const SHOP_CATALOG = ([
  { id: "gloves", name: "Garden gloves", price: 50, description: "Punch through a bigger patch with a little extra force." },
  { id: "mower", name: "Lawnmower", price: 300, description: "A slow ride that mows a wide strip. Upgrade its speed and clearing power." },
  { id: "floats", name: "Pond floats", price: 350, description: "Keep your feet dry around ponds while these are in your inventory." },
  { id: "sandals", name: "Trail sandals", price: 250, description: "Walk faster, with upgrades up to eight times your normal speed." },
  { id: "shears", name: "Big snippers", price: 500, description: "A wider reach and more blades for every sweep." },
  { id: "food", name: "Field food", price: 500, description: "Grow larger each time you collect a serving." },
  { id: "blaster", name: "Grass penetrator", price: 1000, description: "Fire a faster spread of grass-clearing shots." },
  { id: "rocket", name: "Rocket launcher", price: 1500, description: "A flying rocket clears a wide patch on impact." },
  { id: "car", name: "Little red car", price: 2500, description: "Hop in for a faster ride and a seriously wide mow." },
  { id: "plower", name: "Roller plower", price: 3500, description: "A sturdy machine with a heavy front roller that clears grass as you drive." },
  { id: "farm", name: "Field farm", price: 5000, description: "Plant a farm for passive grass income. Farms can be stacked." },
  { id: "gunner", name: "Grass rover", price: 25000, description: "A quick car with a mounted grass blaster." },
  { id: "bus", name: "Double deca bus", price: 40000, description: "A huge bus that can topple and clear a wide strip." },
  { id: "tank", name: "Field tank", price: 50000, description: "A sturdy ride with a mounted rocket launcher." },
] satisfies Omit<ShopItem, "owned" | "pending" | "selected">[]).sort((a, b) => a.price - b.price);
const GRASS_GOAL = 1_000_000;
const SCENERY_BREAK_UPGRADES = 5;

export class Game {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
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
  private readonly pendingPurchases = new Map<ToolId, number>();
  private readonly upgrades = new Map<ToolId, UpgradeLevel>();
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

    const skyLight = new THREE.HemisphereLight("#e2f2dd", "#45644b", 2);
    this.scene.add(skyLight);
    const sun = new THREE.DirectionalLight("#fff0cf", 3);
    sun.position.set(-18, 30, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    this.scene.add(sun);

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
      start: () => this.start(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      quit: () => this.quit(),
      shopAction: (id) => this.handleShopAction(id),
      inventoryAction: (id) => this.handleInventoryAction(id),
      upgradeAction: (id, upgrade) => this.handleUpgradeAction(id, upgrade),
      fire: () => this.useTool(),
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
  };

  private readonly clearKeys = (): void => {
    this.keys.clear();
    this.pressed.clear();
  };

  private readonly handleCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.state !== "playing") return;
    if (event.target instanceof Element && event.target.closest("button, a, [role='dialog'], .topbar, .world-label, .game-bottom, .mobile-controls")) return;
    this.useTool();
  };

  private keyDown(code: string): void {
    if (!this.keys.has(code)) this.pressed.add(code);
    this.keys.add(code);
  }

  private keyUp(code: string): void {
    this.keys.delete(code);
  }

  private start(): void {
    if (this.state !== "menu" && this.state !== "dead") return;
    this.clearKeys();
    this.resetSession();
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
    this.drone.clear();
    this.farms.clear();
    this.inventory.clear();
    this.pendingPurchases.clear();
    this.upgrades.clear();
    this.growthLevel = 0;
    this.player.setGrowth(0);
    this.equipped = null;
    this.currentBiome = null;
    this.firstPerson = false;
    this.blades = 0;
    this.elapsed = 0;
    this.harvestCooldown = 0;
    this.weaponCooldown = 0;
    this.player.setFirstPerson(false);
    this.projectiles.clear();
    this.ui.setVehicleMode(null);
    this.ui.setToolAvailable(null);
    this.ui.setPerspective(false);
    this.updateShop();
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.camera.position.set(0, 8, 15);
    this.camera.lookAt(this.player.position);
    this.camera.fov = 42;
    this.camera.updateProjectionMatrix();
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

  private addGrass(amount: number): void {
    if (amount <= 0 || this.state !== "playing") return;
    this.blades += amount;
    if (this.blades >= GRASS_GOAL) {
      this.beginEnding();
      return;
    }
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
  }

  private quit(): void {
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
    if (this.inventory.has(id)) {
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

    const repeatable = id === "food" || id === "farm";
    if (!repeatable && (this.pendingPurchases.get(id) ?? 0) > 0) {
      this.ui.announce(`${this.itemName(id)} is already on its way.`);
      return;
    }

    const item = SHOP_CATALOG.find((entry) => entry.id === id);
    if (!item || this.blades < item.price) {
      this.ui.announce("Not quite enough blades yet. Keep wandering!");
      return;
    }

    this.blades -= item.price;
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
        this.farms.plantNear(this.player.position, this.field.biomeAt(this.player.position));
        this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
        this.updateShop();
        this.ui.announce(`Farm planted. Your farms make ${this.farms.productionPerMinute.toLocaleString()} grass per minute.`);
        return;
      }
      this.inventory.add(id);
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
    if (!this.inventory.has(id)) return;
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
    const level = this.upgrades.get(id) ?? { multiplier: 1, speed: 1, radius: 1, shots: 1, velocity: 1 };
    const limits: Partial<Record<keyof UpgradeLevel, number>> = {
      multiplier: id === "shears" ? 50 : 10,
      speed: id === "gloves" ? 5 : id === "sandals" ? 8 : 10,
      radius: 10,
      shots: 8,
      velocity: 10,
    };
    const max = limits[upgrade] ?? 10;
    if (level[upgrade] >= max) {
      this.ui.announce("This upgrade is already at its maximum.");
      return;
    }
    const cost = Math.round(100 * (level[upgrade] ** 2) * 1.5);
    if (this.blades < cost) {
      this.ui.announce(`Upgrade needs ${cost.toLocaleString()} blades.`);
      return;
    }
    this.blades -= cost;
    level[upgrade] = level[upgrade] + 1;
    this.upgrades.set(id, level);
    this.syncItemUpgrade(id);
    this.ui.updateHud(this.blades, this.elapsed, this.farms.productionPerMinute);
    this.ui.updateInventory(Array.from(this.inventory), this.equipped, this.upgrades);
    this.ui.announce(previousUpgradeCount < SCENERY_BREAK_UPGRADES && this.totalUpgradeLevels() >= SCENERY_BREAK_UPGRADES
      ? "Your upgrades can now break trees and rocks."
      : `${this.itemName(id)} upgrade improved.`);
  }

  private updateShop(): void {
    const items = SHOP_CATALOG.map((item) => ({
      ...item,
      owned: this.inventory.has(item.id),
      pending: item.id !== "food" && item.id !== "farm" && (this.pendingPurchases.get(item.id) ?? 0) > 0,
      selected: this.equipped === item.id,
    }));
    this.ui.updateShop(items);
    this.ui.updateInventory(Array.from(this.inventory), this.equipped, this.upgrades);
  }

  private itemName(id: ToolId): string {
    return SHOP_CATALOG.find((item) => item.id === id)?.name ?? "Tool";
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
      this.rewardForHarvest(this.field.harvestNear(impact, radius, 2.4, this.player.forward));
    } else if (this.equipped === "blaster") {
      this.launchWeapon("bullet");
    } else if (this.equipped === "rocket") {
      this.launchWeapon("rocket");
    }
  }

  private launchWeapon(kind: WeaponKind): void {
    if (this.weaponCooldown > 0) return;
    const source = kind === "rocket" ? (this.equipped === "tank" || this.player.vehicleKind === "tank" ? "tank" : "rocket") : (this.equipped === "gunner" || this.player.vehicleKind === "gunner" ? "gunner" : "blaster");
    const upgrade = this.upgrades.get(source as ToolId);
    const speedLevel = upgrade?.speed ?? 1;
    const shotCount = Math.min(8, upgrade?.shots ?? 1);
    this.weaponCooldown = (kind === "rocket" ? 0.9 : 0.2) / speedLevel;

    const origin = this.player.aimPosition;
    const direction = this.player.forward.clone();
    const maxDistance = kind === "rocket" ? 30 : 24;
    const grassTarget = this.field.findShotTarget(origin, direction, maxDistance);
    const target = grassTarget ?? origin.clone().addScaledVector(direction, maxDistance);
    if (!grassTarget) target.y = 0.45;

    for (let shot = 0; shot < shotCount; shot += 1) {
      const spreadRadius = shotCount > 1 ? 0.45 + shotCount * 0.16 : 0;
      const angle = shotCount > 1 ? (Math.PI * 2 * shot) / shotCount : 0;
      const shotTarget = target.clone().add(new THREE.Vector3(Math.cos(angle) * spreadRadius, 0, Math.sin(angle) * spreadRadius));
      const shotDirection = shotTarget.clone().sub(origin).normalize();
      this.projectiles.fire(origin, shotTarget, kind, (impact) => {
        const result = kind === "rocket"
          ? this.field.harvestNear(impact, 7.5 + ((upgrade?.radius ?? 1) - 1) * 0.65, 3.8)
          : this.field.harvestNear(impact, 1.2, 2.5, shotDirection);
        this.rewardForHarvest(result);
        if (result.count === 0) this.ui.announce(kind === "rocket" ? "Rocket impact!" : "Shot missed the grass.");
      });
    }
    this.ui.announce(kind === "rocket" ? "Rocket away!" : "Blaster shot!");
  }

  private rewardForHarvest(result: { count: number; blades: number }): void {
    if (result.count === 0) return;
    this.addGrass(result.blades);
    if (this.state === "playing") this.ui.announce(`+${result.blades} blades · ${result.count} tufts cleared`);
  }

  private toolActionLabel(): string | null {
    if (this.player.isDriving) {
      if (this.player.vehicleKind === "tank") return "Fire rockets";
      if (this.player.vehicleKind === "gunner") return "Fire blaster";
      return null;
    }
    if (this.equipped === "gloves") return "Punch";
    if (this.equipped === "blaster") return "Fire grass penetrator";
    if (this.equipped === "rocket") return "Fire rocket";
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
    if (!this.isVehicle(id)) return;
    const level = this.upgrades.get(id);
    this.player.setVehicleSpeedMultiplier(level?.velocity ?? 1);
  }

  private isVehicle(id: ToolId): id is VehicleId {
    return id === "car" || id === "gunner" || id === "tank" || id === "bus"
      || id === "mower" || id === "plower";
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
      const moveX = Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) - Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft"));
      const moveZ = Number(this.keys.has("KeyS") || this.keys.has("ArrowDown")) - Number(this.keys.has("KeyW") || this.keys.has("ArrowUp"));
      const jump = this.pressed.has("Space") || this.pressed.has("ArrowUp");
      const fire = this.pressed.has("KeyF");
      const enterCar = this.pressed.has("KeyE");
      const previousPosition = this.player.position.clone();
      this.player.update(delta, moveX, moveZ, jump);
      const canWalkOverPonds = this.player.isDriving || this.growthLevel >= 6 || this.inventory.has("floats");
      const collision = this.field.resolveMovement(
        previousPosition,
        this.player.position,
        this.player.collisionRadius,
        canWalkOverPonds,
        this.totalUpgradeLevels() >= SCENERY_BREAK_UPGRADES,
      );
      this.player.constrainPosition(collision.position);
      this.pressed.clear();

      if (collision.pond) {
        this.state = "sinking";
        this.clearKeys();
        this.player.beginSinking();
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
        this.field.updateAround(this.player.position);
        const biome = this.field.biomeAt(this.player.position);
        if (biome !== this.currentBiome) {
          this.currentBiome = biome;
          this.ui.setBiome(biome);
        }
        this.field.updateRegrowth(now, delta);
        this.drone.update(delta, this.player.position);
        this.projectiles.update(delta);
        this.addGrass(this.farms.update(delta));
      }

      if (this.state === "playing" && this.harvestCooldown <= 0) {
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
          this.addGrass(result.blades);
          if (this.state === "playing") this.ui.announce(`+${result.blades} blades · ${result.count} tufts cleared`);
          this.harvestCooldown = this.player.isDriving ? 0.34 : 0.42;
        } else {
          this.harvestCooldown = 0.12;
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

  private updateCamera(delta: number): void {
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
