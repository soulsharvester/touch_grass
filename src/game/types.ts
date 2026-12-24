export type ToolId = "gloves" | "shears" | "car" | "blaster" | "rocket" | "gunner" | "tank" | "bus" | "food" | "sandals" | "farm" | "floats" | "mower" | "plower" | "factory" | "harvester" | "shuriken" | "bow" | "saw" | "torch" | "astronaut" | "medkit";
export type WeaponKind = "bullet" | "rocket" | "shuriken" | "arrow" | "roller";
export type VehicleId = "car" | "gunner" | "tank" | "bus" | "mower" | "plower" | "harvester";
export type FieldBiome = "open" | "savannah" | "pond" | "forest" | "ice" | "volcanic";
export type GameMode = "solo" | "multiplayer" | "bot" | "cheater";
export type BotIntelligence = "basic" | "smart" | "expert";
export interface BotRoomSettings {
  count: number;
  behaviour: "friendly" | "hostile";
  hostility: "easy" | "medium" | "hard";
  intelligence: BotIntelligence;
  loseItemsOnDeath: boolean;
}
export type CheaterOptions = {
  prices: "cheap" | "normal" | "high";
  terrain: "flat" | "normal" | "amplified";
  grass: "low" | "normal" | "high";
  dayCycle: "normal" | "long" | "off";
};

export interface FieldCollision {
  position: import("three").Vector3;
  pond: boolean;
  hazard?: "pond" | "snow" | "lava";
}

export type UpgradeLevel = {
  multiplier: number;
  speed: number;
  radius: number;
  shots: number;
  velocity: number;
  length: number;
  width: number;
  rollers: number;
  torch: number;
};

export function createUpgradeLevel(): UpgradeLevel {
  return { multiplier: 1, speed: 1, radius: 1, shots: 1, velocity: 1, length: 1, width: 1, rollers: 1, torch: 1 };
}

export interface ShopItem {
  id: ToolId;
  name: string;
  price: number;
  description: string;
  owned: boolean;
  pending: boolean;
  selected: boolean;
}

export interface GameCallbacks {
  start: (mode?: GameMode, cheats?: CheaterOptions) => void;
  startBots: (count: number, behaviour: "friendly" | "hostile", hostility: "easy" | "medium" | "hard", intelligence: BotIntelligence, sharedGrass: boolean, options: CheaterOptions, loseItemsOnDeath: boolean) => void;
  createRoom: (name: string, sharedGrass: boolean, options: CheaterOptions, botSettings: BotRoomSettings) => Promise<string>;
  joinRoom: (name: string, roomCode: string) => Promise<void>;
  pause: () => void;
  resume: () => void;
  quit: () => void;
  shopAction: (id: ToolId) => void;
  inventoryAction: (id: ToolId) => void;
  upgradeAction: (id: ToolId, upgrade: keyof UpgradeLevel) => void;
  fire: () => void;
  fireDown: () => void;
  fireUp: () => void;
  togglePerspective: () => void;
  cutsceneComplete: () => void;
  keyDown: (code: string) => void;
  keyUp: (code: string) => void;
}
