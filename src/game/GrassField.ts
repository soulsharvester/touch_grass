import * as THREE from "three";
import type { FieldBiome, FieldCollision } from "./types.js";

interface Collider {
  position: THREE.Vector3;
  radius: number;
  value: number;
  object: THREE.Object3D;
}

interface WorldHazard {
  position: THREE.Vector3;
  radius: number;
  type: "pond" | "snow" | "lava";
}

interface GrassBlade {
  x: number;
  z: number;
  height: number;
  width: number;
  value: number;
  regrowAt: number;
  knockedAt: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  spinX: number;
  spinZ: number;
  active: boolean;
}

interface GrassChunk {
  ground: THREE.Mesh;
  grass: THREE.InstancedMesh;
  blades: GrassBlade[];
  scenery: THREE.Group;
  pond: THREE.Vector3 | null;
  pondRadius: number;
  hazards: WorldHazard[];
  colliders: Collider[];
}

export interface HarvestResult {
  count: number;
  blades: number;
}

const CHUNK_SIZE = 48;
const CHUNK_RADIUS = 1;
const REGROW_DELAY = 10_000;

export class GrassField {
  private readonly chunks = new Map<string, GrassChunk>();
  private readonly boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly groundGeometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
  private readonly dummy = new THREE.Object3D();
  private bladesPerChunk = 300;
  private terrain: "flat" | "normal" | "amplified" = "normal";
  private sceneryReward = 0;

  constructor(private readonly scene: THREE.Scene) {}

  configure(terrain: "flat" | "normal" | "amplified", grass: "low" | "normal" | "high"): void {
    this.clear();
    this.terrain = terrain;
    this.bladesPerChunk = grass === "low" ? 120 : grass === "high" ? 600 : 300;
  }

  updateAround(position: THREE.Vector3 | THREE.Vector3[]): void {
    // Keep only nearby chunks loaded so exploration grows the field without growing memory use.
    const needed = new Set<string>();

    for (const location of Array.isArray(position) ? position : [position]) {
      const centerX = Math.floor(location.x / CHUNK_SIZE);
      const centerZ = Math.floor(location.z / CHUNK_SIZE);
      for (let x = centerX - CHUNK_RADIUS; x <= centerX + CHUNK_RADIUS; x += 1) {
        for (let z = centerZ - CHUNK_RADIUS; z <= centerZ + CHUNK_RADIUS; z += 1) {
          const key = `${x},${z}`;
          needed.add(key);
          if (!this.chunks.has(key)) this.createChunk(x, z, key);
        }
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (!needed.has(key)) {
        this.removeChunk(chunk);
        this.chunks.delete(key);
      }
    }
  }

  updateRegrowth(now: number, delta: number): void {
    for (const chunk of this.chunks.values()) {
      let changed = false;
      for (let index = 0; index < chunk.blades.length; index += 1) {
        const blade = chunk.blades[index];
        if (blade.active) continue;

        if (now >= blade.regrowAt) {
          blade.active = true;
          blade.knockedAt = 0;
          blade.position.set(blade.x, blade.height / 2, blade.z);
          blade.velocity.set(0, 0, 0);
          blade.rotationX = 0;
          blade.rotationZ = 0;
          this.setBladeMatrix(chunk.grass, index, blade);
          changed = true;
          continue;
        }

        if (blade.knockedAt === 0) continue;
        blade.position.addScaledVector(blade.velocity, delta);
        blade.velocity.y -= 9.8 * delta;
        const floor = blade.height / 2;
        if (blade.position.y < floor) {
          blade.position.y = floor;
          blade.velocity.y = Math.abs(blade.velocity.y) * 0.22;
          blade.velocity.x *= 0.72;
          blade.velocity.z *= 0.72;
          if (blade.velocity.y < 0.55) blade.velocity.y = 0;
        }
        blade.velocity.x *= Math.exp(-0.4 * delta);
        blade.velocity.z *= Math.exp(-0.4 * delta);
        blade.rotationX += blade.spinX * delta;
        blade.rotationZ += blade.spinZ * delta;
        const age = now - blade.knockedAt;
        const fade = Math.max(0, 1 - Math.max(0, age - 3_800) / 1_500);
        this.setBladeMatrix(chunk.grass, index, blade, fade);
        changed = true;
      }
      if (changed) chunk.grass.instanceMatrix.needsUpdate = true;
    }
  }

  harvestNear(
    position: THREE.Vector3,
    radius: number,
    force: number,
    pushDirection?: THREE.Vector3,
  ): HarvestResult {
    const radiusSquared = radius * radius;
    let count = 0;
    let blades = 0;

    for (const chunk of this.chunks.values()) {
      let chunkHarvested = false;
      for (let index = 0; index < chunk.blades.length; index += 1) {
        const blade = chunk.blades[index];
        if (!blade.active) continue;

        const dx = blade.position.x - position.x;
        const dz = blade.position.z - position.z;
        if (dx * dx + dz * dz > radiusSquared) continue;

        blade.active = false;
        blade.regrowAt = performance.now() + REGROW_DELAY;
        this.kickBlade(blade, position, force, pushDirection);
        this.setBladeMatrix(chunk.grass, index, blade);
        chunkHarvested = true;
        count += 1;
        blades += Math.max(1, Math.round(blade.value * force));
      }
      if (chunkHarvested) chunk.grass.instanceMatrix.needsUpdate = true;
    }

    return { count, blades };
  }

  harvestAlongSegment(start: THREE.Vector3, end: THREE.Vector3, radius: number, force: number): HarvestResult {
    const distance = start.distanceTo(end);
    const steps = Math.max(1, Math.ceil(distance / Math.max(radius * 0.65, 0.5)));
    let count = 0;
    let blades = 0;
    for (let step = 0; step <= steps; step += 1) {
      const position = start.clone().lerp(end, step / steps);
      const result = this.harvestNear(position, radius, force);
      count += result.count;
      blades += result.blades;
    }
    return { count, blades };
  }

  findShotTarget(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 24): THREE.Vector3 | null {
    let nearest: { chunk: GrassChunk; index: number; distance: number } | undefined;
    const maxSpread = 1.15;

    for (const chunk of this.chunks.values()) {
      for (let index = 0; index < chunk.blades.length; index += 1) {
        const blade = chunk.blades[index];
        if (!blade.active) continue;

        const dx = blade.position.x - origin.x;
        const dz = blade.position.z - origin.z;
        const along = dx * direction.x + dz * direction.z;
        if (along < 0 || along > maxDistance) continue;

        const across = Math.abs(dx * direction.z - dz * direction.x);
        if (across > maxSpread) continue;

        if (!nearest || along < nearest.distance) {
          nearest = { chunk, index, distance: along };
        }
      }
    }

    if (!nearest) return null;
    return nearest.chunk.blades[nearest.index].position.clone();
  }

  findGrassTarget(position: THREE.Vector3, radius: number): THREE.Vector3 | null {
    let nearest: THREE.Vector3 | null = null;
    let nearestDistance = radius * radius;
    for (const chunk of this.chunks.values()) {
      for (const blade of chunk.blades) {
        if (!blade.active) continue;
        const distance = blade.position.distanceToSquared(position);
        if (distance >= nearestDistance) continue;
        nearest = blade.position.clone();
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  findPondNear(position: THREE.Vector3, radius = 2.2): boolean {
    for (const chunk of this.chunks.values()) {
      if (!chunk.pond) continue;
      const dx = chunk.pond.x - position.x;
      const dz = chunk.pond.z - position.z;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  harvestSceneryNear(position: THREE.Vector3, radius: number): number {
    const radiusSquared = radius * radius;
    for (const chunk of this.chunks.values()) {
      for (let index = 0; index < chunk.colliders.length;) {
        const collider = chunk.colliders[index];
        if (collider.position.distanceToSquared(position) > radiusSquared) {
          index += 1;
          continue;
        }
        this.removeCollider(chunk, index);
      }
    }
    const reward = this.sceneryReward;
    this.sceneryReward = 0;
    return reward;
  }

  takeSceneryReward(): number {
    const reward = this.sceneryReward;
    this.sceneryReward = 0;
    return reward;
  }

  resolveMovement(
    from: THREE.Vector3,
    to: THREE.Vector3,
    playerRadius = 0.42,
    canWalkOverPonds = false,
    canBreakScenery = false,
    canWalkOverSnow = false,
    canWalkOverLava = false,
  ): FieldCollision {
    const movement = new THREE.Vector2(to.x - from.x, to.z - from.z);
    for (const chunk of this.chunks.values()) {
      for (const hazard of chunk.hazards) {
        const protectedHazard = hazard.type === "pond" ? canWalkOverPonds
          : hazard.type === "snow" ? canWalkOverSnow : canWalkOverLava;
        if (protectedHazard) continue;
        const pondCenter = new THREE.Vector2(hazard.position.x, hazard.position.z);
        const start = new THREE.Vector2(from.x, from.z);
        const segmentLengthSquared = movement.lengthSq();
        const t = segmentLengthSquared === 0
          ? 0
          : THREE.MathUtils.clamp(pondCenter.clone().sub(start).dot(movement) / segmentLengthSquared, 0, 1);
        const nearest = start.addScaledVector(movement, t);
        const safeRadius = hazard.radius + playerRadius;
        if (nearest.distanceToSquared(pondCenter) <= safeRadius * safeRadius) {
          return {
            position: from.clone(),
            pond: hazard.type === "pond",
            hazard: hazard.type,
          };
        }
      }
    }

    const isBlocked = (position: THREE.Vector3): boolean => {
      for (const chunk of this.chunks.values()) {
        for (let index = 0; index < chunk.colliders.length;) {
          const collider = chunk.colliders[index];
          const safeRadius = collider.radius + playerRadius;
          const dx = position.x - collider.position.x;
          const dz = position.z - collider.position.z;
          if (dx * dx + dz * dz >= safeRadius * safeRadius) {
            index += 1;
            continue;
          }
          if (!canBreakScenery) return true;
          this.removeCollider(chunk, index);
        }
      }
      return false;
    };

    if (!isBlocked(to)) return { position: to.clone(), pond: false };
    const xOnly = new THREE.Vector3(to.x, to.y, from.z);
    const zOnly = new THREE.Vector3(from.x, to.y, to.z);
    const canMoveX = !isBlocked(xOnly);
    const canMoveZ = !isBlocked(zOnly);
    if (canMoveX && canMoveZ) {
      return {
        position: xOnly.distanceToSquared(to) < zOnly.distanceToSquared(to) ? xOnly : zOnly,
        pond: false,
      };
    }
    if (canMoveX) return { position: xOnly, pond: false };
    if (canMoveZ) return { position: zOnly, pond: false };
    return { position: from.clone(), pond: false };
  }

  biomeAt(position: THREE.Vector3): FieldBiome {
    const chunkX = Math.floor(position.x / CHUNK_SIZE);
    const chunkZ = Math.floor(position.z / CHUNK_SIZE);
    const seed = this.hashCoordinates(chunkX, chunkZ);
    if (seed % 29 === 0) return "volcanic";
    if (seed % 23 === 0) return "ice";
    if (seed % 17 === 0) return "pond";
    if (seed % 13 === 0) return "forest";
    return seed % 9 === 0 ? "savannah" : "open";
  }

  clear(): void {
    for (const chunk of this.chunks.values()) {
      this.removeChunk(chunk);
    }
    this.chunks.clear();
    this.sceneryReward = 0;
  }

  dispose(): void {
    this.clear();
    this.boxGeometry.dispose();
    this.groundGeometry.dispose();
  }

  private createChunk(chunkX: number, chunkZ: number, key: string): void {
    // Coordinate-based seeds make a visited patch look the same if the player returns.
    const seed = this.hashCoordinates(chunkX, chunkZ);
    const random = this.seededRandom(seed);
    const baseX = chunkX * CHUNK_SIZE;
    const baseZ = chunkZ * CHUNK_SIZE;
    const volcanic = seed % 29 === 0;
    const ice = !volcanic && seed % 23 === 0;
    const pondBiome = !volcanic && !ice && seed % 17 === 0;
    const forest = !volcanic && !ice && !pondBiome && seed % 13 === 0;
    const savannah = !volcanic && !ice && !pondBiome && !forest && seed % 9 === 0;
    const groundMaterial = new THREE.MeshStandardMaterial({
      color: volcanic ? "#633b35" : ice ? "#91b5bd" : forest ? "#31563b" : random() > 0.5 ? "#416c48" : "#3e6845",
      roughness: 1,
    });
    const ground = new THREE.Mesh(this.groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(baseX + CHUNK_SIZE / 2, -0.07, baseZ + CHUNK_SIZE / 2);
    ground.receiveShadow = true;

    const grassMaterial = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.95,
    });
    const grass = new THREE.InstancedMesh(this.boxGeometry, grassMaterial, this.bladesPerChunk);
    grass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    grass.castShadow = true;
    grass.receiveShadow = true;
    const blades: GrassBlade[] = [];

    for (let index = 0; index < this.bladesPerChunk; index += 1) {
      const x = baseX + (random() - 0.5) * CHUNK_SIZE;
      const z = baseZ + (random() - 0.5) * CHUNK_SIZE;
      const height = 0.22 + random() * 0.8;
      const width = 0.12 + random() * 0.14;
      const blade: GrassBlade = {
        x,
        z,
        height,
        width,
        value: height * 2 + random(),
        regrowAt: 0,
        knockedAt: 0,
        position: new THREE.Vector3(x, height / 2, z),
        velocity: new THREE.Vector3(),
        rotationX: 0,
        rotationY: (x * 17 + z * 13) % Math.PI,
        rotationZ: 0,
        spinX: 0,
        spinZ: 0,
        active: true,
      };

      blades.push(blade);
      this.setBladeMatrix(grass, index, blade);
      const hue = volcanic ? 0.015 + random() * 0.025
        : ice ? 0.52 + random() * 0.04
          : savannah ? 0.17 + random() * 0.035 : 0.28 + random() * 0.06;
      grass.setColorAt(index, new THREE.Color().setHSL(hue, ice ? 0.48 : 0.62, 0.44 + random() * 0.18));
    }

    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    const scenery = new THREE.Group();
    let pond: THREE.Vector3 | null = null;
    const colliders: Collider[] = [];
    const randomGroundPosition = (): THREE.Vector3 => {
      let candidate = new THREE.Vector3();
      for (let attempt = 0; attempt < 12; attempt += 1) {
        candidate.set(baseX + random() * CHUNK_SIZE, 0, baseZ + random() * CHUNK_SIZE);
        if (chunkX !== 0 || chunkZ !== 0 || candidate.x * candidate.x + candidate.z * candidate.z >= 36) break;
      }
      return candidate;
    };
    if (savannah) {
      groundMaterial.color.set("#b09a62");
      grass.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    }

    for (let i = 0; i < 8 + (seed % 5); i += 1) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.28 + random() * 0.55, 0),
        new THREE.MeshStandardMaterial({ color: volcanic ? "#74463f" : ice ? "#8ba6ae" : savannah ? "#7c7462" : "#748078", roughness: 0.95 }),
      );
      const rockRadius = 0.28 + random() * 0.55;
      rock.position.copy(randomGroundPosition()).setY(rockRadius / 2);
      rock.rotation.set(random(), random(), random());
      rock.castShadow = true;
      scenery.add(rock);
      colliders.push({ position: rock.position.clone(), radius: rockRadius, value: Math.round(rockRadius * 14), object: rock });
    }
    const treeCount = forest ? 28 + (seed % 12) : 2 + (seed % 3);
    for (let i = 0; i < treeCount; i += 1) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: volcanic ? "#5c332d" : ice ? "#62747c" : savannah ? "#76543a" : "#69543c", roughness: 1 }),
      );
      trunk.position.copy(randomGroundPosition()).setY(1.1);
      trunk.castShadow = true;
      tree.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(forest ? 1.25 + random() * 0.5 : 1.1 + random() * 0.45, 2.2, 7),
        new THREE.MeshStandardMaterial({ color: volcanic ? "#963a32" : ice ? "#a9d8e8" : forest ? "#426b46" : savannah ? "#7d7b3e" : "#66814e", roughness: 1 }),
      );
      crown.position.set(trunk.position.x, 2.8, trunk.position.z);
      crown.castShadow = true;
      tree.add(crown);
      scenery.add(tree);
      colliders.push({ position: trunk.position.clone(), radius: 0.52, value: 30, object: tree });
    }
    const pondRadius = 5;
    const hazards: WorldHazard[] = [];
    if (pondBiome) {
      pond = new THREE.Vector3(baseX + 24 + (random() - 0.5) * 14, 0.03, baseZ + 24 + (random() - 0.5) * 14);
      const water = new THREE.Mesh(
        new THREE.CircleGeometry(pondRadius, 24),
        new THREE.MeshStandardMaterial({ color: "#58a3a8", roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.9 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.position.copy(pond);
      scenery.add(water);
      hazards.push({ position: pond.clone(), radius: pondRadius, type: "pond" });
    }
    if (ice) {
      const position = new THREE.Vector3(baseX + 24 + (random() - 0.5) * 17, 0.025, baseZ + 24 + (random() - 0.5) * 17);
      this.addPuddle(scenery, position, "#e1f4f4", 3.2);
      hazards.push({ position, radius: 3.2, type: "snow" });
    }
    if (volcanic) {
      const position = new THREE.Vector3(baseX + 24 + (random() - 0.5) * 17, 0.025, baseZ + 24 + (random() - 0.5) * 17);
      this.addPuddle(scenery, position, "#f05b32", 4.2);
      hazards.push({ position, radius: 4.2, type: "lava" });
    }
    if (this.terrain === "flat") {
      scenery.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      });
      scenery.clear();
      colliders.length = 0;
      hazards.length = 0;
      pond = null;
    } else if (this.terrain === "amplified") {
      scenery.scale.y = 1.8;
      for (const collider of colliders) collider.radius *= 1.35;
    }
    this.scene.add(ground, grass, scenery);
    this.chunks.set(key, { ground, grass, blades, scenery, pond, pondRadius, hazards, colliders });
  }

  private addPuddle(scenery: THREE.Group, position: THREE.Vector3, color: string, radius: number): void {
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 24),
      new THREE.MeshStandardMaterial({ color, roughness: 0.25, emissive: color, emissiveIntensity: color === "#f05b32" ? 0.4 : 0.04 }),
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.copy(position);
    scenery.add(puddle);
  }

  private removeChunk(chunk: GrassChunk): void {
    this.scene.remove(chunk.ground, chunk.grass, chunk.scenery);
    chunk.scenery.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      }
    });
    chunk.grass.dispose();
    for (const material of Array.isArray(chunk.ground.material) ? chunk.ground.material : [chunk.ground.material]) {
      material.dispose();
    }
    for (const material of Array.isArray(chunk.grass.material) ? chunk.grass.material : [chunk.grass.material]) {
      material.dispose();
    }
  }

  private removeCollider(chunk: GrassChunk, index: number): void {
    const [collider] = chunk.colliders.splice(index, 1);
    if (!collider) return;
    this.sceneryReward += collider.value;
    chunk.scenery.remove(collider.object);
    collider.object.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.dispose();
    });
  }

  private kickBlade(blade: GrassBlade, impact: THREE.Vector3, force: number, direction?: THREE.Vector3): void {
    const push = direction?.clone() ?? new THREE.Vector3(
      blade.position.x - impact.x,
      0,
      blade.position.z - impact.z,
    );
    push.y = 0;
    if (push.lengthSq() < 0.001) push.set(1, 0, 0);
    push.normalize();

    const speed = 4 + Math.min(force, 4) * 2.2;
    blade.velocity.set(push.x * speed, 1.8 + Math.min(force, 4) * 0.55, push.z * speed);
    blade.rotationX = 0;
    blade.rotationZ = 0;
    blade.spinX = push.z * 8;
    blade.spinZ = -push.x * 8;
    blade.knockedAt = performance.now();
  }

  private setBladeMatrix(mesh: THREE.InstancedMesh, index: number, blade: GrassBlade, visibility = 1): void {
    this.dummy.position.copy(blade.position);
    this.dummy.scale.set(blade.width * visibility, blade.height * visibility, blade.width * visibility);
    this.dummy.rotation.set(blade.rotationX, blade.rotationY, blade.rotationZ);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private hashCoordinates(x: number, z: number): number {
    let hash = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(z ^ 0xc2b2ae35, 0x27d4eb2f);
    hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
    return (hash ^ (hash >>> 15)) >>> 0;
  }

  private seededRandom(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
    };
  }
}
