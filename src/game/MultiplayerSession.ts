import { joinRoom, type MessageAction, type Room } from "trystero";
import type { BotRoomSettings, CheaterOptions, FieldBiome, ToolId, VehicleId, WeaponKind } from "./types.js";

export interface NetworkPlayer {
  name: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  blades: number;
  equipped: ToolId | null;
  growth: number;
  vehicle: VehicleId | null;
  driving: boolean;
  speed: number;
  kills: number;
  deaths: number;
}

export type MultiplayerEvent =
  | { type: "hello"; name: string; host: boolean; sharedGrass: boolean; settings: CheaterOptions }
  | { type: "player"; state: NetworkPlayer }
  | { type: "config"; sharedGrass: boolean; settings: CheaterOptions; botSettings: BotRoomSettings }
  | { type: "botState"; id: string; state: NetworkPlayer }
  | { type: "botAttack"; id: string; kind: WeaponKind; origin: [number, number, number]; target: [number, number, number] }
  | { type: "botHit"; target: string; botId: string; damage: number }
  | { type: "snapshot"; target: string; sharedGrass: boolean; settings: CheaterOptions; blades: number; elapsed: number; rank: number }
  | { type: "clock"; elapsed: number }
  | { type: "harvest"; x: number; z: number; endX?: number; endZ?: number; radius: number; force: number; amount: number }
  | { type: "currency"; amount: number }
  | { type: "melee"; kind: "fist" | "gloves" | "saw"; origin: [number, number, number]; target: [number, number, number] }
  | { type: "attack"; kind: WeaponKind; origin: [number, number, number]; target: [number, number, number] }
  | { type: "vehicleHit"; target: string; vehicle: VehicleId }
  | { type: "knockout"; victim: string; killer: string; victimName: string; stolenGrass: number }
  | { type: "milestone"; name: string; rank: number }
  | { type: "farm"; x: number; z: number; biome: FieldBiome }
  | { type: "factory"; x: number; z: number };

export interface MultiplayerCallbacks {
  onMessage: (event: MultiplayerEvent, userId: string) => void;
  onPeerJoin: (userId: string) => void;
  onPeerLeave: (userId: string) => void;
  onError: (message: string) => void;
}

export function sanitizePlayerName(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 18);
}

export function normalizeRoomCode(value: string): string | null {
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : null;
}

export function createRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = new Uint8Array(8);
  crypto.getRandomValues(random);
  return Array.from(random, (value) => alphabet[value % alphabet.length]).join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100_000;
}

function isCheaterOptions(value: unknown): value is CheaterOptions {
  if (!isRecord(value)) return false;
  return (value.prices === "cheap" || value.prices === "normal" || value.prices === "high")
    && (value.terrain === "flat" || value.terrain === "normal" || value.terrain === "amplified")
    && (value.grass === "low" || value.grass === "normal" || value.grass === "high")
    && (value.dayCycle === "normal" || value.dayCycle === "long" || value.dayCycle === "off");
}

function isNetworkPlayer(value: unknown): value is NetworkPlayer {
  if (!isRecord(value)) return false;
  const validTool = value.equipped === null || typeof value.equipped === "string" && [
    "gloves", "shears", "car", "blaster", "rocket", "gunner", "tank", "bus", "food", "sandals",
    "farm", "floats", "mower", "plower", "factory", "harvester", "shuriken", "bow", "saw", "torch", "astronaut", "medkit",
  ].includes(value.equipped);
  const validVehicle = value.vehicle === null || value.vehicle === "car" || value.vehicle === "gunner"
    || value.vehicle === "tank" || value.vehicle === "bus" || value.vehicle === "mower"
    || value.vehicle === "plower" || value.vehicle === "harvester";
  return typeof value.name === "string" && value.name.length <= 64
    && isCoordinate(value.x) && isCoordinate(value.z)
    && typeof value.yaw === "number" && Number.isFinite(value.yaw)
    && typeof value.hp === "number" && Number.isFinite(value.hp) && value.hp >= 0 && value.hp <= 100
    && typeof value.blades === "number" && Number.isInteger(value.blades) && value.blades >= 0 && value.blades <= 1_000_000_000_000
    && validTool && typeof value.growth === "number" && Number.isFinite(value.growth) && value.growth >= 0 && value.growth <= 10_000
    && validVehicle && typeof value.driving === "boolean"
    && typeof value.speed === "number" && Number.isFinite(value.speed) && value.speed >= 0 && value.speed <= 100
    && typeof value.kills === "number" && Number.isInteger(value.kills) && value.kills >= 0 && value.kills <= 1_000_000
    && typeof value.deaths === "number" && Number.isInteger(value.deaths) && value.deaths >= 0 && value.deaths <= 1_000_000
    && (!value.driving || value.vehicle !== null && value.equipped === value.vehicle);
}

function isPosition(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every(isCoordinate);
}

function isBotRoomSettings(value: unknown): value is BotRoomSettings {
  if (!isRecord(value)) return false;
  return typeof value.count === "number" && Number.isInteger(value.count) && value.count >= 0 && value.count <= 4
    && (value.behaviour === "friendly" || value.behaviour === "hostile")
    && (value.hostility === "easy" || value.hostility === "medium" || value.hostility === "hard")
    && (value.intelligence === "basic" || value.intelligence === "smart" || value.intelligence === "expert")
    && typeof value.loseItemsOnDeath === "boolean";
}

export function isMultiplayerEvent(value: unknown): value is MultiplayerEvent {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "hello":
      return typeof value.name === "string" && value.name.length <= 64
        && typeof value.host === "boolean" && typeof value.sharedGrass === "boolean" && isCheaterOptions(value.settings);
    case "player":
      return isNetworkPlayer(value.state);
    case "config":
      return typeof value.sharedGrass === "boolean" && isCheaterOptions(value.settings)
        && isBotRoomSettings(value.botSettings);
    case "botState":
      return typeof value.id === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(value.id)
        && isNetworkPlayer(value.state);
    case "botAttack":
      return typeof value.id === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(value.id)
        && (value.kind === "bullet" || value.kind === "rocket" || value.kind === "shuriken"
          || value.kind === "arrow" || value.kind === "roller")
        && isPosition(value.origin) && isPosition(value.target);
    case "botHit":
      return typeof value.target === "string" && value.target.length <= 128
        && typeof value.botId === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(value.botId)
        && typeof value.damage === "number" && Number.isFinite(value.damage) && value.damage > 0 && value.damage <= 50;
    case "snapshot":
      return typeof value.target === "string" && value.target.length <= 128
        && typeof value.sharedGrass === "boolean"
        && isCheaterOptions(value.settings)
        && typeof value.blades === "number" && Number.isInteger(value.blades) && value.blades >= 0 && value.blades <= 1_000_000_000_000
        && typeof value.elapsed === "number" && Number.isFinite(value.elapsed) && value.elapsed >= 0 && value.elapsed <= 1_000_000_000
        && typeof value.rank === "number" && Number.isInteger(value.rank) && value.rank >= 0 && value.rank <= 4;
    case "clock":
      return typeof value.elapsed === "number" && Number.isFinite(value.elapsed) && value.elapsed >= 0 && value.elapsed <= 1_000_000_000;
    case "harvest": {
      const hasEnd = value.endX !== undefined || value.endZ !== undefined;
      return isCoordinate(value.x) && isCoordinate(value.z)
        && typeof value.radius === "number" && Number.isFinite(value.radius) && value.radius > 0 && value.radius <= 30
        && typeof value.force === "number" && Number.isFinite(value.force) && value.force > 0 && value.force <= 100
        && typeof value.amount === "number" && Number.isInteger(value.amount) && value.amount > 0 && value.amount <= 100_000
        && (!hasEnd || (isCoordinate(value.endX) && isCoordinate(value.endZ)));
    }
    case "currency":
      return typeof value.amount === "number" && Number.isInteger(value.amount)
        && value.amount !== 0 && Math.abs(value.amount) <= 100_000;
    case "melee":
      return (value.kind === "fist" || value.kind === "gloves" || value.kind === "saw")
        && isPosition(value.origin) && isPosition(value.target)
        && (value.origin[0] - value.target[0]) ** 2
          + (value.origin[1] - value.target[1]) ** 2
          + (value.origin[2] - value.target[2]) ** 2 <= 16;
    case "vehicleHit":
      return typeof value.target === "string" && value.target.length <= 128
        && (value.vehicle === "car" || value.vehicle === "gunner" || value.vehicle === "tank"
          || value.vehicle === "bus" || value.vehicle === "mower" || value.vehicle === "plower"
          || value.vehicle === "harvester");
    case "attack":
      return (value.kind === "bullet" || value.kind === "rocket" || value.kind === "shuriken"
        || value.kind === "arrow" || value.kind === "roller")
        && isPosition(value.origin) && isPosition(value.target);
    case "knockout":
      return typeof value.victim === "string" && value.victim.length <= 128
        && typeof value.killer === "string" && value.killer.length <= 128
        && typeof value.victimName === "string" && value.victimName.length <= 64
        && typeof value.stolenGrass === "number" && Number.isInteger(value.stolenGrass)
        && value.stolenGrass >= 0 && value.stolenGrass <= 1_000_000_000_000;
    case "milestone":
      return typeof value.name === "string" && value.name.length <= 64
        && typeof value.rank === "number" && Number.isInteger(value.rank) && value.rank >= 0 && value.rank <= 4;
    case "farm":
      return isCoordinate(value.x) && isCoordinate(value.z)
        && (value.biome === "open" || value.biome === "savannah" || value.biome === "pond"
          || value.biome === "forest" || value.biome === "ice" || value.biome === "volcanic");
    case "factory":
      return isCoordinate(value.x) && isCoordinate(value.z);
    default:
      return false;
  }
}

export class MultiplayerSession {
  private room: Room | null = null;
  private gameAction: MessageAction<MultiplayerEvent> | null = null;
  private readonly callbacks: MultiplayerCallbacks;
  userId = "";
  roomCode = "";
  isHost = false;
  sharedGrass = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  async create(sharedGrass: boolean): Promise<string> {
    const code = createRoomCode();
    await this.connect(code, true, sharedGrass);
    return code;
  }

  async join(value: string): Promise<void> {
    const code = normalizeRoomCode(value);
    if (!code) throw new Error("Enter the 8-character room code.");
    await this.connect(code, false, false);
  }

  send(event: MultiplayerEvent): void {
    if (!this.gameAction) return;
    void this.gameAction.send(event).catch((error: unknown) => {
      this.callbacks.onError(error instanceof Error ? error.message : "Could not send multiplayer update.");
    });
  }

  async leave(): Promise<void> {
    const room = this.room;
    this.room = null;
    this.gameAction = null;
    this.userId = "";
    if (room) await room.leave();
  }

  private async connect(code: string, host: boolean, sharedGrass: boolean): Promise<void> {
    if (this.room) await this.leave();
    this.roomCode = code;
    this.isHost = host;
    this.sharedGrass = sharedGrass;
    const room = joinRoom({
      appId: "soulsharvester/touch-grass",
      identity: "none",
      maxUsers: 4,
    }, code);
    this.room = room;
    const gameAction = room.makeAction<MultiplayerEvent>("touch-grass-game");
    this.gameAction = gameAction;

    gameAction.onMessage((event, context) => {
      if (isMultiplayerEvent(event)) this.callbacks.onMessage(event, context.userId);
    });
    room.onPeerJoin(({ userId }) => this.callbacks.onPeerJoin(userId), { replay: true });
    room.onPeerLeave(({ userId }) => this.callbacks.onPeerLeave(userId));
    room.onError((error) => {
      const message = error.code === "room-full"
        ? "That room already has four players."
        : error.code === "peer-connect-failed"
          ? "Your network could not make a direct peer connection. No paid relay is enabled."
          : error.code === "relay-failed"
            ? "Free room discovery relays are unavailable right now."
            : error.message;
      this.callbacks.onError(message);
    });

    try {
      await room.ready;
      const self = await room.getSelf();
      this.userId = self.userId;
    } catch (error) {
      await this.leave();
      throw error;
    }
  }
}
