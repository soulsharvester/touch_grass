import assert from "node:assert/strict";
import test from "node:test";
import { isMultiplayerEvent } from "../src/game/MultiplayerSession.ts";

test("room configuration accepts day-cycle options and rejects invalid settings", () => {
  const settings = { prices: "cheap", terrain: "amplified", grass: "high", dayCycle: "off" };
  assert.equal(isMultiplayerEvent({ type: "config", sharedGrass: true, settings }), true);
  assert.equal(isMultiplayerEvent({
    type: "snapshot",
    target: "peer-1",
    sharedGrass: false,
    settings: { ...settings, dayCycle: "endless" },
    blades: 0,
    elapsed: 0,
    rank: 0,
  }), false);
});

test("multiplayer profiles require speed and vehicle collision events identify their target", () => {
  const state = {
    name: "Player",
    x: 0,
    z: 0,
    yaw: 0,
    hp: 100,
    blades: 0,
    equipped: "car",
    growth: 0,
    vehicle: "car",
    driving: true,
    speed: 8,
  };
  assert.equal(isMultiplayerEvent({ type: "player", state }), true);
  assert.equal(isMultiplayerEvent({ type: "player", state: { ...state, speed: Number.NaN } }), false);
  assert.equal(isMultiplayerEvent({ type: "vehicleHit", target: "peer-2", vehicle: "car" }), true);
  assert.equal(isMultiplayerEvent({ type: "vehicleHit", target: "peer-2", vehicle: "helicopter" }), false);
});
