import * as THREE from "three";
import type { FieldBiome } from "./types.js";

interface Farm {
  group: THREE.Group;
  rate: number;
}

const FARM_RATES: Record<FieldBiome, number> = {
  open: 500,
  savannah: 1000,
  pond: 2000,
  forest: 1500,
};

export class FarmSystem {
  private readonly farms: Farm[] = [];
  private fractionalIncome = 0;

  constructor(private readonly scene: THREE.Scene) {}

  get count(): number {
    return this.farms.length;
  }

  get productionPerMinute(): number {
    return this.farms.reduce((total, farm) => total + farm.rate, 0);
  }

  plantNear(position: THREE.Vector3, biome: FieldBiome): void {
    const index = this.farms.length;
    const angle = index * 2.399;
    const distance = 3 + Math.sqrt(index) * 2.2;
    const farm = new THREE.Group();
    farm.position.set(position.x + Math.cos(angle) * distance, 0, position.z + Math.sin(angle) * distance);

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

  update(delta: number): number {
    this.fractionalIncome += this.productionPerMinute * delta / 60;
    const earned = Math.floor(this.fractionalIncome);
    this.fractionalIncome -= earned;
    return earned;
  }

  clear(): void {
    for (const farm of this.farms) {
      this.scene.remove(farm.group);
      farm.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      });
    }
    this.farms.length = 0;
    this.fractionalIncome = 0;
  }
}
