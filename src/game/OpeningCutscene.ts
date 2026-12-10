import * as THREE from "three";

export class OpeningCutscene {
  private readonly set = new THREE.Group();
  private readonly mother = new THREE.Group();
  private readonly son = new THREE.Group();
  private readonly door = new THREE.Group();
  private elapsed = 0;
  private exitElapsed = 0;
  private exiting = false;

  constructor(private readonly scene: THREE.Scene) {
    this.createSet();
    this.set.visible = false;
    this.scene.add(this.set);
  }

  get cameraTarget(): THREE.Vector3 {
    return new THREE.Vector3(0, 1.25, this.exiting ? 2 : 0);
  }

  start(): void {
    this.elapsed = 0;
    this.exitElapsed = 0;
    this.exiting = false;
    this.mother.position.set(-1.5, 0, 0);
    this.son.position.set(1.25, 0, 0);
    this.door.rotation.y = 0;
    this.set.visible = true;
  }

  beginExit(): void {
    this.exiting = true;
    this.exitElapsed = 0;
  }

  update(delta: number): boolean {
    this.elapsed += delta;
    this.mother.rotation.y = Math.sin(this.elapsed * 1.7) * 0.08;
    this.mother.children[0].rotation.x = Math.sin(this.elapsed * 4.2) * 0.28;
    this.son.position.y = Math.sin(this.elapsed * 3) * 0.025;
    if (!this.exiting) return false;

    this.exitElapsed += delta;
    const progress = Math.min(this.exitElapsed / 2.1, 1);
    this.son.position.z = 5.2 * progress;
    this.son.rotation.y = Math.PI * progress;
    this.door.rotation.y = -1.15 * Math.min(progress * 2.5, 1);
    return progress >= 1;
  }

  hide(): void {
    this.set.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.set);
    this.set.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.dispose();
    });
  }

  private createSet(): void {
    const wall = new THREE.MeshStandardMaterial({ color: "#b28a5a", roughness: 1 });
    const roofMaterial = new THREE.MeshStandardMaterial({ color: "#6b4836", roughness: 1 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 10), new THREE.MeshStandardMaterial({ color: "#876649", roughness: 1 }));
    floor.position.set(0, -0.12, 0);
    this.set.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 0.35), wall);
    backWall.position.set(0, 2.4, -3.4);
    this.set.add(backWall);
    for (const x of [-5.8, 5.8]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5, 6.8), wall);
      side.position.set(x, 2.4, 0);
      this.set.add(side);
    }

    const roof = new THREE.Mesh(new THREE.ConeGeometry(8, 2.5, 4), roofMaterial);
    roof.position.set(0, 6.1, -0.4);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.82);
    this.set.add(roof);

    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.8, 0.18), new THREE.MeshStandardMaterial({ color: "#5b3929", roughness: 0.9 }));
    doorMesh.position.set(0, 1.3, 3.25);
    doorMesh.castShadow = true;
    this.door.add(doorMesh);
    this.door.position.set(-0.68, 0, 3.25);
    this.set.add(this.door);

    this.createPerson(this.mother, "#718551", "#5a3829", 1.16);
    this.createPerson(this.son, "#d8894d", "#332922", 0.86);
    this.set.add(this.mother, this.son);
  }

  private createPerson(group: THREE.Group, clothesColor: string, hairColor: string, scale: number): void {
    const skin = new THREE.MeshStandardMaterial({ color: "#d99b70", roughness: 0.9 });
    const clothes = new THREE.MeshStandardMaterial({ color: clothesColor, roughness: 0.95 });
    const hair = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 1 });
    const pants = new THREE.MeshStandardMaterial({ color: "#39444a", roughness: 1 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.72, 3, 7), clothes);
    torso.position.y = 1.12 * scale;
    torso.scale.setScalar(scale);
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27 * scale, 10, 8), skin);
    head.position.set(0, 1.92 * scale, 0.02);
    head.castShadow = true;
    group.add(head);
    const hairCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 * scale, 0), hair);
    hairCap.position.set(0, 2.12 * scale, -0.04);
    hairCap.scale.set(1.15, 0.72, 1.1);
    hairCap.castShadow = true;
    group.add(hairCap);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13 * scale, 0.48 * scale, 2, 5), pants);
      leg.position.set(side * 0.16 * scale, 0.39 * scale, 0);
      leg.castShadow = true;
      group.add(leg);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09 * scale, 0.47 * scale, 2, 5), skin);
      arm.position.set(side * 0.42 * scale, 1.16 * scale, 0.03);
      arm.rotation.z = side * -0.15;
      arm.castShadow = true;
      group.add(arm);
    }
  }
}
