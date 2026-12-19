import * as THREE from "three";
import type { ToolId } from "./types.js";

export interface ShopIconTarget {
  element: HTMLElement;
  id: ToolId;
}

export class ShopIconGallery {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
  private readonly models = new Map<ToolId, THREE.Group>();
  private lastWidth = 0;
  private lastHeight = 0;
  private painted = false;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.domElement.className = "shop-icon-renderer";
    host.append(this.renderer.domElement);
    this.scene.add(new THREE.AmbientLight("#ffffff", 2.2));
    const keyLight = new THREE.DirectionalLight("#fff1cc", 3);
    keyLight.position.set(-3, 5, 6);
    this.scene.add(keyLight);

    this.camera.position.set(0, 0, 5);
    this.camera.lookAt(0, 0, 0);
  }

  render(targets: ShopIconTarget[], delta: number): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.renderer.setSize(width, height, false);
      this.renderer.domElement.style.width = `${width}px`;
      this.renderer.domElement.style.height = `${height}px`;
      this.lastWidth = width;
      this.lastHeight = height;
    }
    if (targets.length === 0 && !this.painted) return;
    this.renderer.setScissorTest(false);
    this.renderer.clear(true, true, true);
    this.painted = false;
    if (targets.length === 0) return;
    this.renderer.setScissorTest(true);

    for (const target of targets) {
      const bounds = target.element.getBoundingClientRect();
      if (bounds.width < 1 || bounds.height < 1 || bounds.bottom < 0 || bounds.top > height) continue;
      const model = this.getModel(target.id);
      model.rotation.y += delta * 0.55;
      model.visible = true;
      this.renderer.setViewport(bounds.left, height - bounds.bottom, bounds.width, bounds.height);
      this.renderer.setScissor(bounds.left, height - bounds.bottom, bounds.width, bounds.height);
      this.renderer.clear(true, true, true);
      this.camera.aspect = bounds.width / bounds.height;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
      model.visible = false;
      this.painted = true;
    }

    this.renderer.setScissorTest(false);
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.domElement.remove();
    for (const group of this.models.values()) {
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      });
    }
    this.models.clear();
  }

  private getModel(id: ToolId): THREE.Group {
    const existing = this.models.get(id);
    if (existing) return existing;
    const group = this.createModel(id);
    group.visible = false;
    this.scene.add(group);
    this.models.set(id, group);
    return group;
  }

  private createModel(id: ToolId): THREE.Group {
    const group = new THREE.Group();
    const material = (color: string, metalness = 0): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness });
    const add = (geometry: THREE.BufferGeometry, color: string, position: THREE.Vector3, rotation?: THREE.Euler): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material(color, color === "#c9ced0" ? 0.35 : 0));
      mesh.position.copy(position);
      if (rotation) mesh.rotation.copy(rotation);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };

    if (id === "gloves") {
      for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.43, 12, 9), "#e56d56", new THREE.Vector3(side * 0.33, 0, 0));
    } else if (id === "shears") {
      add(new THREE.TorusGeometry(0.2, 0.055, 7, 12), "#d8874b", new THREE.Vector3(-0.2, -0.25, 0));
      add(new THREE.TorusGeometry(0.2, 0.055, 7, 12), "#d8874b", new THREE.Vector3(0.2, -0.25, 0));
      add(new THREE.BoxGeometry(0.12, 1.2, 0.08), "#c9ced0", new THREE.Vector3(-0.09, 0.28, 0), new THREE.Euler(0, 0, -0.35));
      add(new THREE.BoxGeometry(0.12, 1.2, 0.08), "#c9ced0", new THREE.Vector3(0.09, 0.28, 0), new THREE.Euler(0, 0, 0.35));
    } else if (id === "blaster" || id === "gunner") {
      add(new THREE.BoxGeometry(0.55, 0.48, 1.25), "#647f6a", new THREE.Vector3(0, 0, 0));
      add(new THREE.CylinderGeometry(0.13, 0.15, 0.5, 10), "#c5e17c", new THREE.Vector3(0, 0, 0.78), new THREE.Euler(Math.PI / 2, 0, 0));
      if (id === "gunner") this.addCarParts(group, material, "#708d66", true);
    } else if (id === "rocket" || id === "tank") {
      add(new THREE.CylinderGeometry(0.2, 0.2, 1.55, 10), "#66745a", new THREE.Vector3(0, 0, 0), new THREE.Euler(Math.PI / 2, 0, 0));
      add(new THREE.ConeGeometry(0.2, 0.42, 8), "#efcf8b", new THREE.Vector3(0, 0, 0.92), new THREE.Euler(Math.PI / 2, 0, 0));
      if (id === "tank") this.addCarParts(group, material, "#667c48", false);
    } else if (id === "car") {
      this.addCarParts(group, material, "#d97958", true);
    } else if (id === "bus") {
      add(new THREE.BoxGeometry(1.45, 1.3, 1.4), "#d5a64a", new THREE.Vector3(0, 0, 0));
      add(new THREE.BoxGeometry(1.25, 0.48, 1.25), "#b9d1c5", new THREE.Vector3(0, 0.3, 0));
      this.addWheels(group, material, 1.55, 1.6);
    } else if (id === "food") {
      add(new THREE.SphereGeometry(0.53, 12, 10), "#df7850", new THREE.Vector3(0, 0, 0));
      add(new THREE.ConeGeometry(0.19, 0.34, 5), "#79a258", new THREE.Vector3(0, 0.55, 0));
    } else if (id === "sandals") {
      for (const side of [-1, 1]) {
        add(new THREE.BoxGeometry(0.42, 0.2, 1.1), "#c88b55", new THREE.Vector3(side * 0.3, -0.1, 0));
        add(new THREE.BoxGeometry(0.08, 0.12, 0.56), "#e3d19c", new THREE.Vector3(side * 0.3, 0.04, 0));
      }
    } else if (id === "floats") {
      for (const side of [-1, 1]) {
        add(new THREE.TorusGeometry(0.4, 0.14, 8, 16), "#77c8d0", new THREE.Vector3(side * 0.42, 0, 0));
      }
    } else if (id === "mower") {
      add(new THREE.BoxGeometry(1.35, 0.45, 1.25), "#73964c", new THREE.Vector3(0, -0.05, 0.2));
      add(new THREE.BoxGeometry(0.08, 0.9, 0.08), "#59645b", new THREE.Vector3(0, 0.5, -0.72), new THREE.Euler(-0.4, 0, 0));
      this.addWheels(group, material, 1.05, 1.35);
    } else if (id === "plower") {
      add(new THREE.BoxGeometry(1.45, 0.7, 1.5), "#c78042", new THREE.Vector3(0, 0, -0.1));
      add(new THREE.CylinderGeometry(0.38, 0.38, 1.45, 14), "#59645b", new THREE.Vector3(0, -0.28, 0.9), new THREE.Euler(Math.PI / 2, 0, Math.PI / 2));
      this.addWheels(group, material, 1.65, 1.3);
    } else if (id === "harvester") {
      add(new THREE.BoxGeometry(1.2, 1.05, 1.5), "#c7a746", new THREE.Vector3(0, 0.05, -0.25));
      add(new THREE.BoxGeometry(0.78, 0.5, 0.7), "#b9d1c5", new THREE.Vector3(0, 0.54, -0.2));
      add(new THREE.BoxGeometry(1.8, 0.18, 0.55), "#59645b", new THREE.Vector3(0, -0.35, 0.9));
      this.addWheels(group, material, 1.65, 1.45);
    } else if (id === "factory") {
      add(new THREE.BoxGeometry(1.4, 1.15, 1.25), "#67716a", new THREE.Vector3(0, -0.05, 0));
      add(new THREE.ConeGeometry(1.05, 0.58, 4), "#d98a54", new THREE.Vector3(0, 0.82, 0), new THREE.Euler(0, Math.PI / 4, 0));
      add(new THREE.CylinderGeometry(0.13, 0.18, 0.7, 8), "#46534d", new THREE.Vector3(0.42, 0.91, -0.3));
    } else if (id === "shuriken") {
      add(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8), "#c9ced0", new THREE.Vector3(0, 0, 0), new THREE.Euler(Math.PI / 2, 0, 0));
      for (let index = 0; index < 4; index += 1) {
        add(new THREE.ConeGeometry(0.12, 0.52, 4), "#c9ced0",
          new THREE.Vector3(Math.cos(index * Math.PI / 2) * 0.27, Math.sin(index * Math.PI / 2) * 0.27, 0),
          new THREE.Euler(0, 0, -index * Math.PI / 2));
      }
    } else if (id === "bow") {
      add(new THREE.TorusGeometry(0.62, 0.065, 8, 24, Math.PI), "#8f603c", new THREE.Vector3(0, 0, 0), new THREE.Euler(0, 0, -Math.PI / 2));
      add(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 6), "#d9d4bd", new THREE.Vector3(0.02, 0, 0), new THREE.Euler(0, 0, Math.PI / 2));
      add(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 6), "#a77a4f", new THREE.Vector3(0, 0, 0.14), new THREE.Euler(Math.PI / 2, 0, 0));
      add(new THREE.ConeGeometry(0.09, 0.2, 6), "#c9ced0", new THREE.Vector3(0, 0, 0.82), new THREE.Euler(Math.PI / 2, 0, 0));
    } else if (id === "saw") {
      add(new THREE.CylinderGeometry(0.52, 0.52, 0.14, 12), "#c9ced0", new THREE.Vector3(0, 0, 0), new THREE.Euler(Math.PI / 2, 0, 0));
      add(new THREE.TorusGeometry(0.34, 0.09, 8, 16), "#d8874b", new THREE.Vector3(0, -0.48, 0));
      add(new THREE.TorusGeometry(0.34, 0.09, 8, 16), "#d8874b", new THREE.Vector3(0.48, 0, 0));
    } else if (id === "torch") {
      add(new THREE.CylinderGeometry(0.1, 0.14, 0.9, 8), "#76553a", new THREE.Vector3(0, -0.18, 0));
      add(new THREE.ConeGeometry(0.2, 0.42, 8), "#ffad4e", new THREE.Vector3(0, 0.48, 0));
      add(new THREE.ConeGeometry(0.11, 0.28, 8), "#fff0a3", new THREE.Vector3(0, 0.57, 0));
    } else if (id === "astronaut") {
      add(new THREE.CapsuleGeometry(0.35, 0.72, 4, 8), "#e8e9df", new THREE.Vector3(0, -0.08, 0));
      add(new THREE.SphereGeometry(0.3, 12, 10), "#d7e8e7", new THREE.Vector3(0, 0.66, 0));
      add(new THREE.BoxGeometry(0.4, 0.18, 0.12), "#6f9ca0", new THREE.Vector3(0, 0.67, 0.25));
      add(new THREE.BoxGeometry(0.48, 0.2, 0.2), "#df9a55", new THREE.Vector3(0, -0.15, 0.35));
    } else if (id === "medkit") {
      add(new THREE.BoxGeometry(1.05, 0.78, 0.68), "#df6655", new THREE.Vector3(0, 0, 0));
      add(new THREE.BoxGeometry(0.58, 0.18, 0.08), "#fff4df", new THREE.Vector3(0, 0.08, 0.37));
      add(new THREE.BoxGeometry(0.18, 0.54, 0.08), "#fff4df", new THREE.Vector3(0, 0.08, 0.37));
    } else {
      add(new THREE.BoxGeometry(1.3, 0.12, 1.3), "#604c36", new THREE.Vector3(0, -0.25, 0));
      for (let index = 0; index < 5; index += 1) {
        add(new THREE.BoxGeometry(0.12, 0.75 + index % 2 * 0.2, 0.12), "#7ba751", new THREE.Vector3((index - 2) * 0.2, 0.25, 0));
      }
      add(new THREE.BoxGeometry(0.48, 0.58, 0.5), "#b86f4a", new THREE.Vector3(0.48, 0.12, -0.4));
    }
    group.scale.setScalar(id === "bus" || id === "tank" ? 0.65 : 0.75);
    return group;
  }

  private addCarParts(
    group: THREE.Group,
    material: (color: string) => THREE.MeshStandardMaterial,
    color: string,
    withCabin: boolean,
  ): void {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.55, 1.65), material(color));
    body.position.y = -0.12;
    group.add(body);
    if (withCabin) {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.78), material("#b9d1c5"));
      cabin.position.set(0, 0.32, -0.08);
      group.add(cabin);
    } else {
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.3, 8), material("#8a9b5b"));
      turret.position.y = 0.32;
      group.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.9, 8), material("#303a33"));
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.36, 0.52);
      group.add(barrel);
    }
    this.addWheels(group, material, 0.94, 1.2);
  }

  private addWheels(
    group: THREE.Group,
    material: (color: string) => THREE.MeshStandardMaterial,
    width: number,
    length: number,
  ): void {
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 10), material("#293234"));
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * width / 2, -0.44, end * length / 2);
        group.add(wheel);
      }
    }
  }
}
