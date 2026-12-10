import * as THREE from "three";

export class OpeningCutscene {
  private readonly set = new THREE.Group();
  private readonly mother = new THREE.Group();
  private readonly son = new THREE.Group();
  private readonly door = new THREE.Group();
  private elapsed = 0;
  private exitElapsed = 0;
  private exiting = false;
  private ending = false;
  private endingElapsed = 0;
  private motherWaveArm: THREE.Mesh | null = null;

  constructor(private readonly scene: THREE.Scene) {
    this.createSet();
    this.set.visible = false;
    this.scene.add(this.set);
  }

  get cameraTarget(): THREE.Vector3 {
    if (this.ending) return new THREE.Vector3(-0.2, 1.25, 2.4);
    return new THREE.Vector3(0, 1.25, this.exiting ? 2 : 0);
  }

  start(): void {
    this.elapsed = 0;
    this.exitElapsed = 0;
    this.exiting = false;
    this.ending = false;
    this.mother.rotation.set(0, 0, 0);
    this.mother.children[0].rotation.set(0, 0, 0);
    this.son.rotation.set(0, 0, 0);
    this.mother.position.set(-1.5, 0, 0);
    this.son.position.set(1.25, 0, 0);
    this.door.rotation.y = 0;
    this.set.visible = true;
  }

  startEnding(): void {
    this.elapsed = 0;
    this.exiting = false;
    this.ending = true;
    this.endingElapsed = 0;
    this.mother.rotation.set(0, 0, 0);
    this.mother.children[0].rotation.set(0, 0, 0);
    this.motherWaveArm?.rotation.set(0, 0, -0.15);
    this.son.rotation.set(0, 0, 0);
    this.mother.position.set(-1.5, 0, 0);
    this.son.position.set(-0.2, 0, 5.3);
    this.son.rotation.y = 0;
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

  updateEnding(delta: number): boolean {
    if (!this.ending) return false;
    this.endingElapsed += delta;

    const waveProgress = THREE.MathUtils.clamp(this.endingElapsed / 1.4, 0, 1);
    const wave = Math.sin(waveProgress * Math.PI) * Math.sin(this.endingElapsed * 9) * 0.8;
    if (this.motherWaveArm) this.motherWaveArm.rotation.x = -wave;
    this.door.rotation.y = -1.15 * Math.min(this.endingElapsed / 0.8, 1);

    const returnProgress = THREE.MathUtils.clamp((this.endingElapsed - 1.4) / 2.5, 0, 1);
    this.son.position.x = THREE.MathUtils.lerp(-0.2, -0.68, returnProgress);
    this.son.position.z = THREE.MathUtils.lerp(5.3, 1.25, returnProgress);

    if (this.endingElapsed >= 3.9) {
      const closeProgress = THREE.MathUtils.clamp((this.endingElapsed - 3.9) / 0.5, 0, 1);
      this.door.rotation.y = -1.15 * (1 - closeProgress);
    }
    return this.endingElapsed >= 4.4;
  }

  hide(): void {
    this.ending = false;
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
    if (group === this.mother) {
      const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.2 * scale, 0.52 * scale, 3, 7), hair);
      backHair.position.set(0, 1.67 * scale, -0.12 * scale);
      backHair.castShadow = true;
      group.add(backHair);
      for (const side of [-1, 1]) {
        const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * scale, 0.4 * scale, 2, 5), hair);
        strand.position.set(side * 0.23 * scale, 1.68 * scale, 0.03 * scale);
        strand.rotation.z = side * 0.1;
        strand.castShadow = true;
        group.add(strand);
      }
    }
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
      if (group === this.mother && side === 1) this.motherWaveArm = arm;
    }
  }
}
