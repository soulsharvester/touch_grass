import type { GameCallbacks, ShopItem, ToolId, UpgradeLevel, VehicleId } from "./types.js";

function isToolId(value: string): value is ToolId {
  return value === "gloves" || value === "shears" || value === "car" || value === "blaster"
    || value === "rocket" || value === "gunner" || value === "tank" || value === "bus"
    || value === "food" || value === "sandals" || value === "farm" || value === "floats"
    || value === "mower" || value === "plower";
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
  constructor(private readonly callbacks: GameCallbacks) {
    this.required<HTMLButtonElement>("#new-game").addEventListener("click", callbacks.start);
    this.required<HTMLButtonElement>("#pause-game").addEventListener("click", callbacks.pause);
    this.required<HTMLButtonElement>("#resume-game").addEventListener("click", callbacks.resume);
    this.required<HTMLButtonElement>("#quit-game").addEventListener("click", callbacks.quit);
    this.required<HTMLButtonElement>("#shop-open").addEventListener("click", () => this.setShopOpen(true));
    this.required<HTMLButtonElement>("#inventory-open").addEventListener("click", () => this.setInventoryOpen(true));
    this.required<HTMLButtonElement>("#fire-tool").addEventListener("click", callbacks.fire);
    this.required<HTMLButtonElement>("#mobile-fire").addEventListener("click", (event) => {
      if (event.detail === 0) callbacks.fire();
    });
    this.required<HTMLButtonElement>("#perspective-toggle").addEventListener("click", callbacks.togglePerspective);
    this.required<HTMLElement>("#cutscene-screen").addEventListener("pointerdown", () => this.nextDialogue());
    this.required<HTMLButtonElement>("#restart-game").addEventListener("click", callbacks.start);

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
      callbacks.fire();
      stopMobileFire();
      fireRepeat = window.setInterval(callbacks.fire, 200);
    });
    for (const eventName of ["pointerup", "pointerleave", "pointercancel"]) {
      mobileFire.addEventListener(eventName, (event) => {
        if (eventName === "pointerleave" && event instanceof PointerEvent && mobileFire.hasPointerCapture(event.pointerId)) return;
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

  updateHud(blades: number, elapsedSeconds: number, passiveRate = 0): void {
    this.required<HTMLElement>("#blade-count").innerHTML = `${blades.toLocaleString()} <span class="blade-icon">✳</span>`;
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
      action.textContent = item.selected ? "Equipped" : item.pending ? "On its way" : item.owned ? "Equip" : `${item.price} ✳`;
      action.disabled = item.selected || item.pending;
      action.addEventListener("click", () => this.callbacks.shopAction(item.id));

      row.append(icon, details, action);
      this.shopItems.append(row);
    }
  }

  updateInventory(ids: ToolId[], equipped: ToolId | null, upgrades: Map<ToolId, UpgradeLevel>): void {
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
      if (id === "food") continue;
      const level = upgrades.get(id) ?? { multiplier: 1, speed: 1, radius: 1, shots: 1, velocity: 1 };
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
      stats.textContent = this.upgradeSummary(id, level);
      details.append(title, stats);
      const equip = document.createElement("button");
      equip.className = "button item-action";
      equip.textContent = equipped === id ? "Unequip" : "Equip";
      equip.addEventListener("click", () => this.callbacks.inventoryAction(id));
      row.append(icon, details, equip);

      const upgradesList = this.upgradeButtons(id, level);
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
        mower: "LAWN MOWER", plower: "ROLLER PLOWER",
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

  setBiome(biome: "open" | "savannah" | "pond" | "forest"): void {
    const labels = { open: "THE OPEN FIELD", savannah: "THE SAVANNAH", pond: "POND", forest: "DEEP FOREST" };
    this.required<HTMLElement>("#biome-name").textContent = labels[biome];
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
      mower: "Lawnmower", plower: "Roller plower",
    };
    return names[id];
  }

  private upgradeSummary(id: ToolId, level: UpgradeLevel): string {
    if (id === "shears") return `Harvest x${level.multiplier}`;
    if (id === "gloves") return `Punch speed x${level.speed} · Shockwave ${level.radius}m`;
    if (id === "blaster" || id === "gunner") return `Speed x${level.speed} · Shots x${level.shots}`;
    if (id === "rocket" || id === "tank") return `Speed x${level.speed} · Radius x${level.radius} · Rockets x${level.shots}`;
    if (id === "car" || id === "bus") return `Vehicle speed x${level.velocity}`;
    if (id === "mower" || id === "plower") return `Vehicle speed x${level.velocity} · Clearing x${level.multiplier}`;
    if (id === "sandals") return `Walking speed x${level.speed}`;
    if (id === "floats") return "Walk over ponds while owned";
    return "Ready";
  }

  private upgradeButtons(id: ToolId, level: UpgradeLevel): HTMLElement | null {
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
    if (id === "car" || id === "bus") upgrades = [{ key: "velocity", label: "Top speed", value: level.velocity, max: 10 }];
    if (id === "mower" || id === "plower") upgrades = [
      { key: "velocity", label: "Top speed", value: level.velocity, max: 10 },
      { key: "multiplier", label: "Clearing", value: level.multiplier, max: 10 },
    ];
    if (id === "sandals") upgrades = [{ key: "speed", label: "Walk speed", value: level.speed, max: 8 }];
    if (upgrades.length === 0) return null;
    const panel = document.createElement("div");
    panel.className = "inventory-upgrades";
    for (const upgrade of upgrades) {
      const button = document.createElement("button");
      button.className = "upgrade-button";
      const cost = Math.round(100 * (upgrade.value ** 2) * 1.5);
      button.textContent = `${upgrade.label} x${upgrade.value}${upgrade.value >= upgrade.max ? " · MAX" : ` · ${cost} ✳`}`;
      button.disabled = upgrade.value >= upgrade.max;
      button.addEventListener("click", () => this.callbacks.upgradeAction(id, upgrade.key));
      panel.append(button);
    }
    return panel;
  }

  private iconFor(id: ToolId): string {
    const icons: Record<ToolId, string> = {
      gloves: "✳",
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
    };
    return icons[id];
  }

  private required<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Required game UI element "${selector}" is missing.`);
    return element;
  }
}
