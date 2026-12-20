import * as THREE from "three";
import type { FieldBiome } from "./types.js";

interface Farm {
  group: THREE.Group;
  rate: number;
}

interface Factory {
  group: THREE.Group;
  rate: number;
}

const FARM_RATES: Record<FieldBiome, number> = {
  open: 500,
  savannah: 1000,
  pond: 2000,
  forest: 1500,
  ice: 1800,
  volcanic: 2500,
};

export class FarmSystem {
  private readonly farms: Farm[] = [];
  private readonly factories: Factory[] = [];
  private fractionalIncome = 0;

  constructor(private readonly scene: THREE.Scene) {}

  get count(): number {
    return this.farms.length;
  }

  get productionPerMinute(): number {
    return this.farms.reduce((total, farm) => total + farm.rate, 0)
      + this.factories.reduce((total, factory) => total + factory.rate, 0);
  }

  get factoryCount(): number {
    return this.factories.length;
  }

  plantNear(position: THREE.Vector3, biome: FieldBiome): THREE.Vector3 {
    const index = this.farms.length;
    const angle = index * 2.399;
    const distance = 3 + Math.sqrt(index) * 2.2;
    const farmPosition = new THREE.Vector3(
      position.x + Math.cos(angle) * distance,
      0,
      position.z + Math.sin(angle) * distance,
    );
    this.plantAt(farmPosition, biome);
    return farmPosition;
  }

  plantAt(position: THREE.Vector3, biome: FieldBiome): void {
    const farm = new THREE.Group();
    farm.position.copy(position);

    const soil = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.1, 2.4),
      new THREE.MeshStandardMaterial({ color: biome === "savannah" ? "#8f7547" : "#604c36", roughness: 1 }),
    );
    soil.position.y = 0.03;
    farm.add(soil);

    const grassMaterial = new THREE.MeshStandardMaterial({ color: biome === "savannah" ? "#afad57" : "#7ba751", roughness: 1 });
    for (let blade = 0; blade < 12; blade += 1) {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.35 + (blade % 3) * 0.08, 0.09), grassMaterial);
      tuft.position.set(((blade % 4) - 1.5) * 0.42, 0.25, (Math.floor(blade / 4) - 1) * 0.55);
      tuft.rotation.y = blade * 0.7;
      farm.add(tuft);
    }

    const barn = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.72, 0.62),
      new THREE.MeshStandardMaterial({ color: "#b86f4a", roughness: 0.9 }),
    );
    barn.position.set(0.72, 0.42, -0.75);
    farm.add(barn);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 0.48, 4),
      new THREE.MeshStandardMaterial({ color: "#554438", roughness: 1 }),
    );
    roof.position.set(0.72, 1, -0.75);
    roof.rotation.y = Math.PI / 4;
    farm.add(roof);

    farm.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = true;
    });
    this.scene.add(farm);
    this.farms.push({ group: farm, rate: FARM_RATES[biome] });
  }

  plantFactoryNear(position: THREE.Vector3): THREE.Vector3 {
    const index = this.factories.length;
    const angle = index * 2.399 + Math.PI / 4;
    const distance = 4 + Math.sqrt(index) * 2.4;
    const factoryPosition = new THREE.Vector3(
      position.x + Math.cos(angle) * distance,
      0,
      position.z + Math.sin(angle) * distance,
    );
    this.plantFactoryAt(factoryPosition);
    return factoryPosition;
  }

  plantFactoryAt(position: THREE.Vector3): void {
    const factory = new THREE.Group();
    factory.position.copy(position);

    const shell = new THREE.MeshStandardMaterial({ color: "#67716a", metalness: 0.35, roughness: 0.62 });
    const trim = new THREE.MeshStandardMaterial({ color: "#d98a54", roughness: 0.75 });
    const building = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2), shell);
    building.position.y = 0.9;
    building.castShadow = true;
    factory.add(building);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.8, 4), trim);
    roof.position.y = 2.2;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    factory.add(roof);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.9, 8), shell);
    chimney.position.set(0.65, 2.25, -0.5);
    factory.add(chimney);
    this.scene.add(factory);
    this.factories.push({ group: factory, rate: 10_000 });
  }

  update(delta: number): number {
    this.fractionalIncome += this.productionPerMinute * delta / 60;
    const earned = Math.floor(this.fractionalIncome);
    this.fractionalIncome -= earned;
    return earned;
  }

  clear(): void {
    for (const producer of [...this.farms, ...this.factories]) this.removeProducer(producer.group);
    this.farms.length = 0;
    this.factories.length = 0;
    this.fractionalIncome = 0;
  }

  private removeProducer(group: THREE.Group): void {
    this.scene.remove(group);
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.dispose();
    });
  }
}
