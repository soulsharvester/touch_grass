import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { FarmSystem } from "../src/game/FarmSystem.ts";
import { GrassField } from "../src/game/GrassField.ts";
import { OpeningCutscene } from "../src/game/OpeningCutscene.ts";

test("farms produce passive grass at their biome rate and clear cleanly", () => {
  const scene = new THREE.Scene();
  const farms = new FarmSystem(scene);
  farms.plantNear(new THREE.Vector3(), "open");
  farms.plantNear(new THREE.Vector3(5, 0, 0), "savannah");
  assert.equal(farms.count, 2);
  assert.equal(farms.productionPerMinute, 1500);
  assert.equal(farms.update(60), 1500);
  assert.equal(farms.update(0.5), 12);
  farms.clear();
  assert.equal(farms.count, 0);
  assert.equal(farms.productionPerMinute, 0);
  assert.equal(farms.update(60), 0);
});

test("ending cutscene completes the return-home animation", () => {
  const scene = new THREE.Scene();
  const cutscene = new OpeningCutscene(scene);
  cutscene.startEnding();
  assert.equal(scene.children.some((object) => object.visible && object instanceof THREE.Group), true);

  let completed = false;
  for (let frame = 0; frame < 25; frame += 1) {
    completed = cutscene.updateEnding(0.2);
    if (completed) break;
  }
  assert.equal(completed, true);
  cutscene.hide();
  cutscene.dispose();
});

test("field movement stops before rocks instead of passing through them", () => {
  const scene = new THREE.Scene();
  const field = new GrassField(scene);
  field.updateAround(new THREE.Vector3());
  let rockPosition;
  scene.traverse((object) => {
    if (!rockPosition && object instanceof THREE.Mesh && object.geometry instanceof THREE.DodecahedronGeometry) {
      rockPosition = object.position.clone();
    }
  });
  assert.ok(rockPosition, "the generated field should contain a rock");
  const from = rockPosition.clone().add(new THREE.Vector3(2, 0, 0));
  const collision = field.resolveMovement(from, rockPosition, 0.42);
  assert.equal(collision.pond, false);
  assert.ok(collision.position.distanceTo(rockPosition) > 1);
  field.dispose();
});

test("walking movement detects and blocks entry into ponds", () => {
  const scene = new THREE.Scene();
  const field = new GrassField(scene);
  let pondChunk;
  for (let x = -12; x <= 12 && !pondChunk; x += 1) {
    for (let z = -12; z <= 12 && !pondChunk; z += 1) {
      if (field.biomeAt(new THREE.Vector3(x * 48, 0, z * 48)) === "pond") pondChunk = { x, z };
    }
  }
  assert.ok(pondChunk, "a pond biome should exist in the explored area");
  field.updateAround(new THREE.Vector3(pondChunk.x * 48 + 24, 0, pondChunk.z * 48 + 24));
  let pondCenter;
  scene.traverse((object) => {
    if (!pondCenter && object instanceof THREE.Mesh && object.geometry instanceof THREE.CircleGeometry) {
      pondCenter = object.position.clone();
    }
  });
  assert.ok(pondCenter, "the pond water should be generated");
  const from = pondCenter.clone().add(new THREE.Vector3(8, 0, 0));
  const collision = field.resolveMovement(from, pondCenter, 0.42);
  assert.equal(collision.pond, true);
  assert.deepEqual(collision.position, from);
  field.dispose();
});
