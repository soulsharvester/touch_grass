import { normalizeRoomCode, sanitizePlayerName } from "./MultiplayerSession.js";
import { createUpgradeLevel } from "./types.js";
import type { BotIntelligence, BotRoomSettings, CheaterOptions, GameCallbacks, ShopItem, ToolId, UpgradeLevel, VehicleId } from "./types.js";

function isToolId(value: string): value is ToolId {
  return value === "gloves" || value === "shears" || value === "car" || value === "blaster"
    || value === "rocket" || value === "gunner" || value === "tank" || value === "bus"
    || value === "food" || value === "sandals" || value === "farm" || value === "floats"
    || value === "mower" || value === "plower" || value === "factory" || value === "harvester"
    || value === "shuriken" || value === "bow" || value === "saw" || value === "torch" || value === "astronaut"
    || value === "medkit";
}

export class UI {
  private readonly menu = this.required<HTMLElement>("#menu-screen");
  private readonly loading = this.required<HTMLElement>("#loading-screen");
  private readonly ending = this.required<HTMLElement>("#ending-screen");
  private readonly game = this.required<HTMLElement>("#game-ui");
  private readonly shop = this.required<HTMLElement>("#shop-panel");
  private readonly inventoryPanel = this.required<HTMLElement>("#inventory-panel");
  private readonly shopRate = this.required<HTMLElement>("#farm-rate");
  private dialogueIndex = 0;
  private readonly pause = this.required<HTMLElement>("#pause-screen");
  private readonly shopItems = this.required<HTMLElement>("#shop-items");
  private readonly toast = this.required<HTMLElement>("#toast");
  private roomCode = "";
  constructor(private readonly callbacks: GameCallbacks) {
    this.required<HTMLButtonElement>("#new-game").addEventListener("click", () => callbacks.start("solo"));
    this.required<HTMLButtonElement>("#cheater-mode").addEventListener("click", () => this.showCheaterOptions());
    this.required<HTMLButtonElement>("#multiplayer-mode").addEventListener("click", () => this.showMultiplayerOptions());
    this.required<HTMLButtonElement>("#true-multiplayer-tab").addEventListener("click", () => this.showMultiplayerTab("true"));
    this.required<HTMLButtonElement>("#bot-multiplayer-tab").addEventListener("click", () => this.showMultiplayerTab("bot"));
    this.required<HTMLButtonElement>("#start-bot-mode").addEventListener("click", () => {
      const count = Number(this.required<HTMLSelectElement>("#bot-count").value);
      const behaviour = this.required<HTMLSelectElement>("#bot-behaviour").value as "friendly" | "hostile";
      const hostility = this.required<HTMLSelectElement>("#bot-hostility").value as "easy" | "medium" | "hard";
      const intelligence = this.required<HTMLSelectElement>("#bot-intelligence").value as BotIntelligence;
      const sharedGrass = this.required<HTMLSelectElement>("#bot-share-grass").value === "shared";
      const options: CheaterOptions = {
        prices: this.required<HTMLSelectElement>("#bot-prices").value as CheaterOptions["prices"],
        terrain: this.required<HTMLSelectElement>("#bot-terrain").value as CheaterOptions["terrain"],
        grass: "normal",
        dayCycle: "normal",
      };
      callbacks.startBots(count, behaviour, hostility, intelligence, sharedGrass, options,
        this.required<HTMLInputElement>("#bot-drop-items").checked);
    });
    const botBehaviour = this.required<HTMLSelectElement>("#bot-behaviour");
    const botHostility = this.required<HTMLSelectElement>("#bot-hostility");
    const updateBotHostilityControl = (): void => {
      const friendly = botBehaviour.value === "friendly";
      botHostility.disabled = friendly;
      this.required<HTMLElement>("#bot-hostility-label").classList.toggle("is-disabled", friendly);
    };
    botBehaviour.addEventListener("change", updateBotHostilityControl);
    updateBotHostilityControl();
    this.required<HTMLButtonElement>("#start-cheater").addEventListener("click", () => {
      const cheats: CheaterOptions = {
        prices: this.required<HTMLSelectElement>("#cheat-prices").value as CheaterOptions["prices"],
        terrain: this.required<HTMLSelectElement>("#cheat-terrain").value as CheaterOptions["terrain"],
        grass: this.required<HTMLSelectElement>("#cheat-grass").value as CheaterOptions["grass"],
        dayCycle: this.required<HTMLSelectElement>("#cheat-day-cycle").value as CheaterOptions["dayCycle"],
      };
      callbacks.start("cheater", cheats);
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>(".back-to-modes")) {
      button.addEventListener("click", () => this.showModeOptions());
    }
    this.required<HTMLButtonElement>("#create-room").addEventListener("click", () => {
      void this.createRoom(callbacks);
    });
    this.required<HTMLButtonElement>("#multiplayer-room").addEventListener("click", () => {
      void this.copyRoomCode();
    });
    this.required<HTMLButtonElement>("#join-room").addEventListener("click", () => {
      void this.joinRoom(callbacks);
    });
    this.required<HTMLButtonElement>("#pause-game").addEventListener("click", callbacks.pause);
    this.required<HTMLButtonElement>("#resume-game").addEventListener("click", callbacks.resume);
    this.required<HTMLButtonElement>("#quit-game").addEventListener("click", callbacks.quit);
    this.required<HTMLButtonElement>("#shop-open").addEventListener("click", () => this.setShopOpen(true));
    this.required<HTMLButtonElement>("#inventory-open").addEventListener("click", () => this.setInventoryOpen(true));
    const fireTool = this.required<HTMLButtonElement>("#fire-tool");
    fireTool.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      callbacks.fireDown();
    });
    window.addEventListener("pointerup", callbacks.fireUp);
    fireTool.addEventListener("click", (event) => {
      if (event.detail === 0) callbacks.fire();
    });
    this.required<HTMLButtonElement>("#mobile-fire").addEventListener("click", (event) => {
      if (event.detail === 0) callbacks.fire();
    });
    this.required<HTMLButtonElement>("#perspective-toggle").addEventListener("click", callbacks.togglePerspective);
    this.required<HTMLElement>("#cutscene-screen").addEventListener("pointerdown", () => this.nextDialogue());
    this.required<HTMLButtonElement>("#restart-game").addEventListener("click", () => callbacks.start("solo"));

    for (const closeButton of document.querySelectorAll<HTMLButtonElement>("[data-close='shop']")) {
      closeButton.addEventListener("click", () => this.setShopOpen(false));
    }
    for (const closeButton of document.querySelectorAll<HTMLButtonElement>("[data-close='inventory']")) {
      closeButton.addEventListener("click", () => this.setInventoryOpen(false));
    }
    this.shop.addEventListener("pointerdown", (event) => {
      if (event.target === this.shop) this.setShopOpen(false);
    });
    this.inventoryPanel.addEventListener("pointerdown", (event) => {
      if (event.target === this.inventoryPanel) this.setInventoryOpen(false);
    });
    window.addEventListener("keydown", (event) => {
      if (event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
      const shopOpen = !this.shop.classList.contains("is-hidden");
      const inventoryOpen = !this.inventoryPanel.classList.contains("is-hidden");
      if (!shopOpen && !inventoryOpen) return;
      event.preventDefault();
      event.stopPropagation();
      const scrollTarget = shopOpen ? this.shop.querySelector<HTMLElement>(".shop-card")
        : this.inventoryPanel.querySelector<HTMLElement>(".inventory-card");
      scrollTarget?.scrollBy({ top: event.code === "ArrowDown" ? 90 : -90, behavior: "smooth" });
    }, true);

    for (const element of document.querySelectorAll<HTMLElement>("[data-key]")) {
      const code = element.dataset.key;
      if (!code) continue;
      element.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (event instanceof PointerEvent && element instanceof HTMLButtonElement) {
          element.setPointerCapture(event.pointerId);
        }
        callbacks.keyDown(code);
      });
      for (const eventName of ["pointerup", "pointerleave", "pointercancel"]) {
        element.addEventListener(eventName, (event) => {
          if (eventName === "pointerleave" && event instanceof PointerEvent && element instanceof HTMLButtonElement
            && element.hasPointerCapture(event.pointerId)) return;
          callbacks.keyUp(code);
        });
      }
    }

    const mobileFire = this.required<HTMLButtonElement>("#mobile-fire");
    let fireRepeat = 0;
    const stopMobileFire = (): void => {
      window.clearInterval(fireRepeat);
      fireRepeat = 0;
    };
    mobileFire.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      mobileFire.setPointerCapture(event.pointerId);
      callbacks.fireDown();
      stopMobileFire();
      fireRepeat = window.setInterval(callbacks.fire, 200);
    });
    for (const eventName of ["pointerup", "pointerleave", "pointercancel"]) {
      mobileFire.addEventListener(eventName, (event) => {
        if (eventName === "pointerleave" && event instanceof PointerEvent && mobileFire.hasPointerCapture(event.pointerId)) return;
        if (eventName === "pointerup" || eventName === "pointercancel") callbacks.fireUp();
        stopMobileFire();
      });
    }
  }

  showMenu(fadeIn = false): void {
    this.menu.classList.remove("is-hidden");
    this.menu.classList.remove("is-menu-fading-in");
    if (fadeIn) {
      void this.menu.offsetWidth;
      this.menu.classList.add("is-menu-fading-in");
      window.setTimeout(() => this.menu.classList.remove("is-menu-fading-in"), 900);
    }
    this.loading.classList.add("is-hidden");
    this.game.classList.add("is-hidden");
    this.shop.classList.add("is-hidden");
    this.inventoryPanel.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#cutscene-screen").classList.add("is-hidden");
    this.required<HTMLElement>("#death-screen").classList.add("is-hidden");
    this.ending.classList.add("is-hidden");
    this.ending.classList.remove("is-revealed", "is-fading-out");
    this.showModeOptions();
    this.roomCode = "";
    this.required<HTMLElement>("#multiplayer-room").classList.add("is-hidden");
    this.setMultiplayerHud(false);
  }

  showLoading(): void {
    this.menu.classList.add("is-hidden");
    this.loading.classList.remove("is-hidden");
    this.game.classList.add("is-hidden");
    this.shop.classList.add("is-hidden");
    this.inventoryPanel.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#death-screen").classList.add("is-hidden");
    this.required<HTMLElement>("#cutscene-screen").classList.add("is-hidden");
    this.ending.classList.add("is-hidden");
  }

  showGame(): void {
    this.loading.classList.add("is-hidden");
    this.menu.classList.add("is-hidden");
    this.game.classList.remove("is-hidden");
    this.game.classList.remove("is-fading-in");
    void this.game.offsetWidth;
    this.game.classList.add("is-fading-in");
    window.setTimeout(() => this.game.classList.remove("is-fading-in"), 1_000);
    this.shop.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#cutscene-screen").classList.add("is-hidden");
    this.required<HTMLElement>("#death-screen").classList.add("is-hidden");
  }

  showCutscene(): void {
    this.menu.classList.add("is-hidden");
    this.loading.classList.add("is-hidden");
    this.game.classList.add("is-hidden");
    this.shop.classList.add("is-hidden");
    this.inventoryPanel.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#dialogue-name").textContent = "Mum";
    this.required<HTMLElement>("#dialogue-text").textContent = "You've spent enough time inside. Go outside and touch some grass!";
    this.dialogueIndex = 0;
    this.required<HTMLElement>("#cutscene-screen").classList.remove("is-hidden");
  }

  showDeath(): void {
    this.game.classList.add("is-hidden");
    this.loading.classList.add("is-hidden");
    this.shop.classList.add("is-hidden");
    this.inventoryPanel.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#death-screen").classList.remove("is-hidden");
  }

  showEnding(): void {
    this.menu.classList.add("is-hidden");
    this.loading.classList.add("is-hidden");
    this.game.classList.add("is-hidden");
    this.shop.classList.add("is-hidden");
    this.inventoryPanel.classList.add("is-hidden");
    this.pause.classList.add("is-hidden");
    this.required<HTMLElement>("#cutscene-screen").classList.add("is-hidden");
    this.required<HTMLElement>("#death-screen").classList.add("is-hidden");
    this.required<HTMLElement>("#ending-dialogue-text").textContent =
      "You’ve finally touched enough grass to play on your PlayStation 4!";
    this.ending.classList.remove("is-hidden", "is-fading-out", "is-revealed");
    window.requestAnimationFrame(() => this.ending.classList.add("is-revealed"));
  }

  fadeEndingToMenu(): void {
    this.ending.classList.add("is-fading-out");
  }

  nextDialogue(): void {
    const lines = [
      "You have spent enough time inside!",
      "The world outside is waiting, and you need to touch some grass.",
      "No excuses. Take a deep breath and get out there!",
    ];
    this.dialogueIndex = Math.min(this.dialogueIndex + 1, lines.length);
    if (this.dialogueIndex >= lines.length) {
      this.required<HTMLElement>("#cutscene-screen").classList.add("is-hidden");
      this.dialogueIndex = 0;
      this.callbacks.cutsceneComplete();
      return;
    }
    this.required<HTMLElement>("#dialogue-name").textContent = "Mum";
    this.required<HTMLElement>("#dialogue-text").textContent = lines[this.dialogueIndex];
  }

  setPaused(paused: boolean): void {
    this.pause.classList.toggle("is-hidden", !paused);
    this.shop.classList.add("is-hidden");
  }

  setShopOpen(open: boolean): void {
    this.shop.classList.toggle("is-hidden", !open);
  }

  setInventoryOpen(open: boolean): void {
    this.inventoryPanel.classList.toggle("is-hidden", !open);
  }

  isOverlayOpen(): boolean {
    return !this.shop.classList.contains("is-hidden")
      || !this.inventoryPanel.classList.contains("is-hidden")
      || !this.pause.classList.contains("is-hidden");
  }

  updateHud(blades: number, elapsedSeconds: number, passiveRate = 0): void {
    this.setGrassAmount(this.required<HTMLElement>("#blade-count"), blades.toLocaleString(), "blade-icon");
    const minutes = Math.floor(elapsedSeconds / 60).toString().padStart(2, "0");
    const seconds = Math.floor(elapsedSeconds % 60).toString().padStart(2, "0");
    this.required<HTMLElement>("#time-played").textContent = `${minutes}:${seconds}`;
    this.shopRate.textContent = passiveRate > 0 ? `FARMS +${Math.floor(passiveRate).toLocaleString()} / MIN` : "";
    this.shopRate.classList.toggle("is-hidden", passiveRate <= 0);
  }

  getVisibleIconTargets(): Array<{ element: HTMLElement; id: ToolId }> {
    const targets: Array<{ element: HTMLElement; id: ToolId }> = [];
    for (const selector of ["#shop-panel", "#inventory-panel"]) {
      const panel = this.required<HTMLElement>(selector);
      if (panel.classList.contains("is-hidden")) continue;
      for (const element of panel.querySelectorAll<HTMLElement>(".item-icon[data-model-id]")) {
        const id = element.dataset.modelId;
        if (id && isToolId(id)) targets.push({ element, id });
      }
    }
    return targets;
  }

  updateShop(items: ShopItem[]): void {
    this.shopItems.replaceChildren();

    for (const item of items) {
      const row = document.createElement("article");
      row.className = `shop-item${item.selected ? " is-selected" : ""}`;

      const icon = document.createElement("div");
      icon.className = `item-icon item-icon-${item.id}`;
      icon.dataset.modelId = item.id;
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = this.iconFor(item.id);

      const details = document.createElement("div");
      details.className = "item-details";
      const title = document.createElement("h3");
      title.textContent = item.name;
      const description = document.createElement("p");
      description.textContent = item.description;
      details.append(title, description);

      const action = document.createElement("button");
      action.className = `button item-action${item.selected ? " button-equipped" : ""}`;
      const passive = item.id === "torch" || item.id === "astronaut";
      if (item.id === "medkit") this.setGrassAmount(action, item.price.toLocaleString(), "blade-icon");
      else action.textContent = item.selected ? "Equipped" : item.pending ? "On its way" : item.owned ? passive ? "Owned" : "Equip" : `${item.price.toLocaleString()}`;
      action.disabled = item.selected || item.pending || item.owned && passive;
      action.addEventListener("click", () => this.callbacks.shopAction(item.id));

      row.append(icon, details, action);
      this.shopItems.append(row);
    }
  }

  updateInventory(ids: ToolId[], equipped: ToolId | null, upgrades: Map<ToolId, UpgradeLevel>, priceMultiplier = 1, medkitCount = 0): void {
    const items = this.required<HTMLElement>("#inventory-items");
    items.replaceChildren();
    if (ids.length === 0) {
      const empty = document.createElement("p");
      empty.className = "inventory-empty";
      empty.textContent = "No items collected.";
      items.append(empty);
      return;
    }
    for (const id of ids) {
      if (id === "food" || id === "farm" || id === "factory") continue;
      const level = upgrades.get(id) ?? createUpgradeLevel();
      const row = document.createElement("article");
      row.className = "inventory-item";
      const icon = document.createElement("div");
      icon.className = `item-icon item-icon-${id}`;
      icon.dataset.modelId = id;
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = this.iconFor(id);
      const details = document.createElement("div");
      details.className = "item-details";
      const title = document.createElement("h3");
      title.textContent = this.itemName(id);
      const stats = document.createElement("p");
      stats.textContent = id === "medkit" ? `${medkitCount} available · restores up to 50 HP` : this.upgradeSummary(id, level);
      details.append(title, stats);
      const equip = document.createElement("button");
      equip.className = "button item-action";
      const passive = id === "astronaut" || id === "torch";
      equip.textContent = id === "medkit" ? "Use (+50 HP)" : passive ? "Always on" : equipped === id ? "Unequip" : "Equip";
      equip.disabled = passive;
      if (!passive) equip.addEventListener("click", () => this.callbacks.inventoryAction(id));
      row.append(icon, details, equip);

      const upgradesList = this.upgradeButtons(id, level, priceMultiplier);
      if (upgradesList) row.append(upgradesList);
      items.append(row);
    }
  }

  setVehicleMode(vehicle: VehicleId | null): void {
    const badge = this.required<HTMLElement>("#vehicle-badge");
    badge.classList.toggle("is-hidden", !vehicle);
    if (vehicle) {
      const labels: Record<VehicleId, string> = {
        car: "ROAD TRIP", gunner: "GRASS ROVER", tank: "FIELD TANK", bus: "DOUBLE DECA BUS",
        mower: "LAWN MOWER", plower: "PLOUGHER", harvester: "COMBINE HARVESTER",
      };
      badge.textContent = labels[vehicle];
    }
  }

  setToolAvailable(label: string | null): void {
    const desktop = this.required<HTMLButtonElement>("#fire-tool");
    const mobile = this.required<HTMLButtonElement>("#mobile-fire");
    desktop.classList.toggle("is-hidden", !label);
    mobile.classList.toggle("is-hidden", !label);
    if (label) {
      desktop.innerHTML = `${label} <kbd>LMB</kbd><kbd>F</kbd>`;
      mobile.textContent = "FIRE";
      mobile.setAttribute("aria-label", label);
    }
  }

  setBiome(biome: "open" | "savannah" | "pond" | "forest" | "ice" | "volcanic"): void {
    const labels = { open: "THE OPEN FIELD", savannah: "THE SAVANNAH", pond: "POND", forest: "DEEP FOREST", ice: "ICE FIELDS", volcanic: "VOLCANIC FIELDS" };
    this.required<HTMLElement>("#biome-name").textContent = labels[biome];
  }

  setRoomCode(code: string): void {
    const room = this.required<HTMLButtonElement>("#multiplayer-room");
    this.roomCode = code;
    room.textContent = `ROOM ${code}`;
    room.setAttribute("aria-label", `Copy room code ${code}`);
    room.classList.remove("is-hidden");
  }

  setMultiplayerHud(enabled: boolean): void {
    this.required<HTMLElement>("#multiplayer-hud").classList.toggle("is-hidden", !enabled);
    this.required<HTMLElement>("#player-compass").classList.toggle("is-hidden", !enabled);
    if (!enabled) this.updateLeaderboard([], false);
  }

  updateCompass(yaw: number, players: Array<{ x: number; z: number; color: string }>, origin: { x: number; z: number }): void {
    const dots = this.required<HTMLElement>("#compass-dots");
    dots.replaceChildren();
    const circumference = 360;
    for (const tick of this.required<HTMLElement>("#player-compass").querySelectorAll<HTMLElement>(".compass-tick")) {
      const bearing = Number(tick.dataset.bearing);
      let relative = bearing - yaw * 180 / Math.PI;
      relative = ((relative + 180) % circumference + circumference) % circumference - 180;
      tick.style.left = `${50 + relative / 360 * 100}%`;
      tick.style.opacity = Math.abs(relative) <= 135 ? "1" : "0";
    }
    for (const player of players) {
      const dx = player.x - origin.x;
      const dz = player.z - origin.z;
      const angleToPlayer = Math.atan2(dx, -dz);
      let relative = angleToPlayer - yaw;
      while (relative > Math.PI) relative -= Math.PI * 2;
      while (relative < -Math.PI) relative += Math.PI * 2;
      if (Math.abs(relative) > Math.PI * 0.75) continue;
      const dot = document.createElement("span");
      dot.className = "compass-dot";
      dot.style.left = `${50 + (relative / (Math.PI * 0.75)) * 50}%`;
      dot.style.background = player.color;
      dots.append(dot);
    }
  }

  updateMultiplayerHud(health: number, players: number): void {
    const normalizedHealth = Math.max(0, Math.min(100, health));
    const roundedHealth = Math.round(normalizedHealth);
    this.required<HTMLElement>("#player-health").textContent = roundedHealth.toString();
    const healthBar = this.required<HTMLElement>(".health-bar");
    healthBar.setAttribute("aria-valuenow", roundedHealth.toString());
    const fill = this.required<HTMLElement>("#health-bar-fill");
    fill.style.width = `${normalizedHealth}%`;
    fill.classList.toggle("is-warning", normalizedHealth <= 60 && normalizedHealth > 30);
    fill.classList.toggle("is-danger", normalizedHealth <= 30);
    this.required<HTMLElement>("#player-count").textContent = players.toString();
  }

  updateLeaderboard(entries: Array<{ name: string; blades: number; kills: number; deaths: number; color?: string }>, enabled = true): void {
    const leaderboard = this.required<HTMLElement>("#leaderboard");
    leaderboard.classList.toggle("is-hidden", !enabled);
    if (!enabled) {
      leaderboard.replaceChildren();
      return;
    }
    entries.sort((a, b) => b.blades - a.blades || b.kills - a.kills);
    leaderboard.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "leaderboard-heading";
    heading.innerHTML = "<span>#</span><span>PLAYER</span><span>GRASS</span><span>K</span><span>D</span>";
    leaderboard.append(heading);
    entries.forEach((entry, index) => {
      const row = document.createElement("div");
      row.className = "leaderboard-row";
      const rank = document.createElement("span");
      rank.textContent = `${index + 1}`;
      const name = document.createElement("strong");
      name.textContent = entry.name;
      if (entry.color) name.style.color = entry.color;
      const blades = document.createElement("span");
      blades.textContent = Math.floor(entry.blades).toLocaleString();
      const kills = document.createElement("span");
      kills.textContent = Math.floor(entry.kills).toLocaleString();
      const deaths = document.createElement("span");
      deaths.textContent = Math.floor(entry.deaths).toLocaleString();
      row.append(rank, name, blades, kills, deaths);
      leaderboard.append(row);
    });
  }

  setDayPhase(phase: "DAY" | "EVENING" | "NIGHT" | "CYCLE OFF"): void {
    this.required<HTMLElement>("#day-phase").textContent = phase;
  }

  setMultiplayerStatus(message: string): void {
    this.required<HTMLElement>("#multiplayer-status").textContent = message;
  }

  setKeyboardInputDetected(detected: boolean): void {
    const app = this.required<HTMLElement>("#app");
    app.dataset.keyboardInput = String(detected);
  }

  setPerspective(firstPerson: boolean): void {
    const button = this.required<HTMLButtonElement>("#perspective-toggle");
    button.innerHTML = `${firstPerson ? "3RD" : "1ST"} <kbd>P</kbd>`;
    button.setAttribute("aria-label", `Switch to ${firstPerson ? "third" : "first"}-person view`);
    this.required<HTMLElement>("#first-person-hud").classList.toggle("is-hidden", !firstPerson);
  }

  announce(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add("is-visible");
    window.setTimeout(() => this.toast.classList.remove("is-visible"), 2_500);
  }

  private itemName(id: ToolId): string {
    const names: Record<ToolId, string> = {
      gloves: "Garden gloves", shears: "Big snippers", car: "Little red car",
      blaster: "Grass penetrator", rocket: "Rocket launcher", gunner: "Grass rover",
      tank: "Field tank", bus: "Double deca bus", food: "Field food",
      sandals: "Trail sandals", farm: "Field farm", floats: "Pond floats",
      mower: "Lawnmower", plower: "Plougher", factory: "Grass factory", harvester: "Combine harvester",
      shuriken: "Shurikens", bow: "Bow and arrow", saw: "Clearing saw", torch: "Trail torch", astronaut: "Astronaut suit",
      medkit: "Med kit",
    };
    return names[id];
  }

  private upgradeSummary(id: ToolId, level: UpgradeLevel): string {
    if (id === "shears") return `Harvest x${level.multiplier}`;
    if (id === "gloves") return `Punch speed x${level.speed} · Shockwave ${level.radius}m`;
    if (id === "blaster") return `Speed x${level.speed} · Shots x${level.shots}`;
    if (id === "rocket") return `Speed x${level.speed} · Radius x${level.radius} · Rockets x${level.shots}`;
    if (id === "gunner") return `Vehicle x${level.velocity} · Fire x${level.speed} · Shots x${level.shots} · Torch x${level.torch}`;
    if (id === "tank") return `Vehicle x${level.velocity} · Fire x${level.speed} · Blast x${level.radius} · Rockets x${level.shots} · Torch x${level.torch}`;
    if (id === "car" || id === "bus") return `Vehicle speed x${level.velocity} · Torch x${level.torch}`;
    if (id === "mower" || id === "harvester") return `Vehicle speed x${level.velocity} · Clearing x${level.multiplier} · Torch x${level.torch}`;
    if (id === "plower") return `Speed x${level.velocity} · Width x${level.width} · Rollers x${level.rollers} · Torch x${level.torch}`;
    if (id === "shuriken") return `Throw speed x${level.speed} · Harvest x${level.multiplier}`;
    if (id === "bow") return `Draw speed x${level.speed} · Harvest x${level.multiplier}`;
    if (id === "saw") return `Reach x${level.length}`;
    if (id === "torch") return `Brightness x${level.torch}`;
    if (id === "sandals") return `Walking speed x${level.speed}`;
    if (id === "floats") return "Walk over ponds while owned";
    return "Ready";
  }

  private upgradeButtons(id: ToolId, level: UpgradeLevel, priceMultiplier: number): HTMLElement | null {
    let upgrades: Array<{ key: keyof UpgradeLevel; label: string; value: number; max: number }> = [];
    if (id === "shears") upgrades = [{ key: "multiplier", label: "Harvest", value: level.multiplier, max: 50 }];
    if (id === "gloves") upgrades = [
      { key: "speed", label: "Punch speed", value: level.speed, max: 5 },
      { key: "radius", label: "Shockwave", value: level.radius, max: 10 },
    ];
    if (id === "blaster" || id === "gunner") upgrades = [
      { key: "speed", label: "Fire speed", value: level.speed, max: 10 },
      { key: "shots", label: "Shots", value: level.shots, max: 8 },
    ];
    if (id === "rocket" || id === "tank") upgrades = [
      { key: "speed", label: "Fire speed", value: level.speed, max: 10 },
      { key: "radius", label: "Blast radius", value: level.radius, max: 10 },
      { key: "shots", label: "Rockets", value: level.shots, max: 8 },
    ];
    if (id === "car" || id === "bus") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 10 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    ];
    if (id === "mower") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 10 },
      { key: "multiplier", label: "Clearing", value: level.multiplier, max: 10 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    ];
    if (id === "sandals") upgrades = [{ key: "speed", label: "Walk speed", value: level.speed, max: 8 }];
    if (id === "plower") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "width", label: "Plough width", value: level.width, max: 8 },
      { key: "rollers", label: "Rollers/min", value: level.rollers, max: 4 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    ];
    if (id === "harvester") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "multiplier", label: "Harvest", value: level.multiplier, max: 8 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    ];
    if (id === "shuriken") upgrades = [
      { key: "speed", label: "Throw speed", value: level.speed, max: 8 },
      { key: "multiplier", label: "Harvest", value: level.multiplier, max: 8 },
    ];
    if (id === "bow") upgrades = [
      { key: "speed", label: "Draw speed", value: level.speed, max: 8 },
      { key: "multiplier", label: "Harvest", value: level.multiplier, max: 8 },
    ];
    if (id === "saw") upgrades = [{ key: "length", label: "Reach", value: level.length, max: 8 }];
    if (id === "torch") upgrades = [{ key: "torch", label: "Brightness", value: level.torch, max: 8 }];
    if (id === "plower") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "width", label: "Plough width", value: level.width, max: 8 },
      { key: "rollers", label: "Rollers/min", value: level.rollers, max: 4 },
    ];
    if (id === "harvester") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "multiplier", label: "Harvest", value: level.multiplier, max: 8 },
    ];
    if (id === "gunner") upgrades.push(
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    );
    if (id === "tank") upgrades.push(
      { key: "velocity", label: "Top speed", value: level.velocity, max: 8 },
      { key: "torch", label: "Torch", value: level.torch, max: 8 },
    );
    if (upgrades.length === 0) return null;
    const panel = document.createElement("div");
    panel.className = "inventory-upgrades";
    for (const upgrade of upgrades) {
      const button = document.createElement("button");
      button.className = "upgrade-button";
      const cost = Math.max(1, Math.round(100 * (upgrade.value ** 2) * 1.5 * priceMultiplier));
      button.textContent = `${upgrade.label} x${upgrade.value}${upgrade.value >= upgrade.max ? " · MAX" : ` · ${cost}`}`;
      button.disabled = upgrade.value >= upgrade.max;
      button.addEventListener("click", () => this.callbacks.upgradeAction(id, upgrade.key));
      panel.append(button);
    }
    return panel;
  }

  private iconFor(id: ToolId): string {
    const icons: Record<ToolId, string> = {
      gloves: "●",
      shears: "✂",
      car: "↗",
      blaster: "◎",
      rocket: "➤",
      gunner: "◎",
      tank: "▦",
      bus: "▰",
      food: "●",
      sandals: "⌁",
      farm: "⌂",
      floats: "◉",
      mower: "▰",
      plower: "▱",
      factory: "▥",
      harvester: "▰",
      shuriken: "✣",
      bow: "➶",
      saw: "◉",
      torch: "♨",
      astronaut: "◌",
      medkit: "+",
    };
    return icons[id];
  }

  private showModeOptions(): void {
    this.required<HTMLElement>("#mode-menu").classList.remove("is-hidden");
    this.required<HTMLElement>("#cheater-panel").classList.add("is-hidden");
    this.required<HTMLElement>("#multiplayer-panel").classList.add("is-hidden");
  }

  private setGrassAmount(element: HTMLElement, amount: string, iconClass: string): void {
    const icon = document.createElement("img");
    icon.className = iconClass;
    icon.src = "./grass.svg";
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    element.replaceChildren(document.createTextNode(`${amount} `), icon);
  }

  private async copyRoomCode(): Promise<void> {
    if (!this.roomCode) return;
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(this.roomCode);
        } catch {
          if (!this.copyRoomCodeFallback()) throw new Error("Clipboard access was denied by the browser.");
        }
      } else if (!this.copyRoomCodeFallback()) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      this.announce("Room code copied.");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Clipboard access was denied.";
      this.announce(`Could not copy the room code. ${reason} Code: ${this.roomCode}`);
    }
  }

  private copyRoomCodeFallback(): boolean {
    const input = document.createElement("textarea");
    input.value = this.roomCode;
    input.readOnly = true;
    input.setAttribute("aria-hidden", "true");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.append(input);
    input.select();
    try {
      return document.execCommand("copy");
    } finally {
      input.remove();
    }
  }

  private showCheaterOptions(): void {
    this.required<HTMLElement>("#mode-menu").classList.add("is-hidden");
    this.required<HTMLElement>("#multiplayer-panel").classList.add("is-hidden");
    this.required<HTMLElement>("#cheater-panel").classList.remove("is-hidden");
    this.resetMenuScroll("#cheater-panel");
  }

  private showMultiplayerOptions(): void {
    this.required<HTMLElement>("#mode-menu").classList.add("is-hidden");
    this.required<HTMLElement>("#cheater-panel").classList.add("is-hidden");
    this.required<HTMLElement>("#multiplayer-panel").classList.remove("is-hidden");
    this.showMultiplayerTab("true");
    this.setMultiplayerStatus("");
    this.resetMenuScroll("#multiplayer-panel");
  }

  private resetMenuScroll(panelSelector: string): void {
    window.requestAnimationFrame(() => {
      this.menu.scrollTop = 0;
      this.menu.querySelector<HTMLElement>(".menu-card")?.scrollTo({ top: 0 });
      this.required<HTMLElement>(panelSelector).scrollTop = 0;
    });
  }

  private showMultiplayerTab(tab: "true" | "bot"): void {
    const trueTab = this.required<HTMLButtonElement>("#true-multiplayer-tab");
    const botTab = this.required<HTMLButtonElement>("#bot-multiplayer-tab");
    trueTab.classList.toggle("is-active", tab === "true");
    botTab.classList.toggle("is-active", tab === "bot");
    trueTab.setAttribute("aria-selected", String(tab === "true"));
    botTab.setAttribute("aria-selected", String(tab === "bot"));
    this.required<HTMLElement>("#true-multiplayer-options").classList.toggle("is-hidden", tab !== "true");
    this.required<HTMLElement>("#bot-multiplayer-options").classList.toggle("is-hidden", tab !== "bot");
  }

  private async createRoom(callbacks: GameCallbacks): Promise<void> {
    const nameInput = this.required<HTMLInputElement>("#multiplayer-name");
    const name = sanitizePlayerName(nameInput.value);
    if (!name) {
      this.setMultiplayerStatus("Choose a name first.");
      return;
    }
    nameInput.value = name;
    const button = this.required<HTMLButtonElement>("#create-room");
    button.disabled = true;
    this.setMultiplayerStatus("Opening a free peer-to-peer room…");
    try {
      const options: CheaterOptions = {
        prices: this.required<HTMLSelectElement>("#room-prices").value as CheaterOptions["prices"],
        terrain: this.required<HTMLSelectElement>("#room-terrain").value as CheaterOptions["terrain"],
        grass: this.required<HTMLSelectElement>("#room-grass").value as CheaterOptions["grass"],
        dayCycle: this.required<HTMLSelectElement>("#room-day-cycle").value as CheaterOptions["dayCycle"],
      };
      const botSettings: BotRoomSettings = {
        count: Number(this.required<HTMLSelectElement>("#room-bot-count").value),
        behaviour: this.required<HTMLSelectElement>("#room-bot-behaviour").value as BotRoomSettings["behaviour"],
        hostility: this.required<HTMLSelectElement>("#room-bot-hostility").value as BotRoomSettings["hostility"],
        intelligence: this.required<HTMLSelectElement>("#room-bot-intelligence").value as BotIntelligence,
        loseItemsOnDeath: this.required<HTMLInputElement>("#room-drop-items").checked,
      };
      const code = await callbacks.createRoom(name, this.required<HTMLInputElement>("#shared-grass").checked, options, botSettings);
      this.setRoomCode(code);
      this.setMultiplayerStatus(`Share this code: ${code}`);
    } catch (error) {
      this.setMultiplayerStatus(error instanceof Error ? error.message : "Could not create the room.");
    } finally {
      button.disabled = false;
    }
  }

  private async joinRoom(callbacks: GameCallbacks): Promise<void> {
    const nameInput = this.required<HTMLInputElement>("#multiplayer-name");
    const name = sanitizePlayerName(nameInput.value);
    if (!name) {
      this.setMultiplayerStatus("Choose a name first.");
      return;
    }
    const code = normalizeRoomCode(this.required<HTMLInputElement>("#room-code-input").value);
    if (!code) {
      this.setMultiplayerStatus("Enter the 8-character host code.");
      return;
    }
    nameInput.value = name;
    const button = this.required<HTMLButtonElement>("#join-room");
    button.disabled = true;
    this.setMultiplayerStatus("Connecting directly to the room…");
    try {
      await callbacks.joinRoom(name, code);
      this.setRoomCode(code);
    } catch (error) {
      this.setMultiplayerStatus(error instanceof Error ? error.message : "Could not join the room.");
    } finally {
      button.disabled = false;
    }
  }

  private required<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Required game UI element "${selector}" is missing.`);
    return element;
  }
}
