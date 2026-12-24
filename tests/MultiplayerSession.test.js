import assert from "node:assert/strict";
import test from "node:test";
import { isMultiplayerEvent } from "../src/game/MultiplayerSession.ts";

test("room configuration accepts day-cycle options and rejects invalid settings", () => {
  const settings = { prices: "cheap", terrain: "amplified", grass: "high", dayCycle: "off" };
  const botSettings = { count: 2, behaviour: "friendly", hostility: "medium", intelligence: "smart", loseItemsOnDeath: false };
  assert.equal(isMultiplayerEvent({ type: "config", sharedGrass: true, settings, botSettings }), true);
  assert.equal(isMultiplayerEvent({
    type: "config",
    sharedGrass: true,
    settings,
    botSettings: { ...botSettings, count: 1.5 },
  }), false);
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
    kills: 0,
    deaths: 0,
  };
  assert.equal(isMultiplayerEvent({ type: "player", state }), true);
  assert.equal(isMultiplayerEvent({ type: "player", state: { ...state, speed: Number.NaN } }), false);
  assert.equal(isMultiplayerEvent({ type: "player", state: { ...state, blades: 0.5 } }), false);
  assert.equal(isMultiplayerEvent({ type: "player", state: { ...state, kills: 1.5 } }), false);
  assert.equal(isMultiplayerEvent({ type: "vehicleHit", target: "peer-2", vehicle: "car" }), true);
  assert.equal(isMultiplayerEvent({ type: "vehicleHit", target: "peer-2", vehicle: "helicopter" }), false);
});

test("grass and bot combat events require bounded integer values", () => {
  assert.equal(isMultiplayerEvent({ type: "currency", amount: 12 }), true);
  assert.equal(isMultiplayerEvent({ type: "currency", amount: 12.5 }), false);
  assert.equal(isMultiplayerEvent({
    type: "botHit",
    target: "peer-2",
    botId: "bot-0",
    damage: 50,
  }), true);
  assert.equal(isMultiplayerEvent({
    type: "botHit",
    target: "peer-2",
    botId: "bot-0",
    damage: 50.1,
  }), false);
});
