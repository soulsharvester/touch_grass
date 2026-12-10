export type ToolId = "gloves" | "shears" | "car" | "blaster" | "rocket" | "gunner" | "tank" | "bus" | "food" | "sandals" | "farm" | "floats" | "mower" | "plower";
export type WeaponKind = "bullet" | "rocket";
export type VehicleId = "car" | "gunner" | "tank" | "bus" | "mower" | "plower";
export type FieldBiome = "open" | "savannah" | "pond" | "forest";

export interface FieldCollision {
  position: import("three").Vector3;
  pond: boolean;
}

export type UpgradeLevel = {
  multiplier: number;
  speed: number;
  radius: number;
  shots: number;
  velocity: number;
};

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
  start: () => void;
  pause: () => void;
  resume: () => void;
  quit: () => void;
  shopAction: (id: ToolId) => void;
  inventoryAction: (id: ToolId) => void;
  upgradeAction: (id: ToolId, upgrade: keyof UpgradeLevel) => void;
  fire: () => void;
  togglePerspective: () => void;
  cutsceneComplete: () => void;
  keyDown: (code: string) => void;
  keyUp: (code: string) => void;
}
