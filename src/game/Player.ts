import * as THREE from "three";
import type { ToolId, VehicleId } from "./types.js";

export class Player {
  readonly root = new THREE.Group();
  private readonly avatar = new THREE.Group();
  readonly firstPersonModel = new THREE.Group();
  private readonly car = new THREE.Group();
  private readonly gunner = new THREE.Group();
  private readonly tank = new THREE.Group();
  private readonly bus = new THREE.Group();
  private readonly mower = new THREE.Group();
  private readonly plower = new THREE.Group();
  private readonly harvester = new THREE.Group();
  private plowerRoller: THREE.Mesh | null = null;
  private plowerHeader: THREE.Mesh | null = null;
  private readonly vehicles: Record<VehicleId, THREE.Group> = {
    car: this.car,
    gunner: this.gunner,
    tank: this.tank,
    bus: this.bus,
    mower: this.mower,
    plower: this.plower,
    harvester: this.harvester,
  };
  private readonly direction = new THREE.Vector3(0, 0, -1);
  private readonly velocity = new THREE.Vector3();
  private readonly gloves: THREE.Group;
  private readonly shears: THREE.Group;
  private readonly blaster: THREE.Group;
  private readonly rocketLauncher: THREE.Group;
  private punchArm: THREE.Mesh | null = null;
  private punchGlove: THREE.Mesh | null = null;
  private viewPunchGlove: THREE.Mesh | null = null;
  private readonly viewTools = new Map<ToolId, THREE.Group>();
  private readonly specialTools = new Map<ToolId, THREE.Group>();
  private readonly torchLight = new THREE.PointLight("#ffe3a1", 0, 25, 2);
  private readonly torchHeadlamp = new THREE.SpotLight("#fff1b5", 0, 18, Math.PI / 7, 0.55, 1.5);
  private verticalSpeed = 0;
  private grounded = true;
  private driving = false;
  private firstPerson = false;
  private equipped: ToolId | null = null;
  private walkTime = 0;
  private punchElapsed = -1;
  private growthLevel = 0;
  private busElapsed = 0;
  private vehicleSpeedMultiplier = 1;
  private punchSpeedMultiplier = 1;
  private walkSpeedMultiplier = 1;
  private sinkingElapsed = -1;
  private nameplate: THREE.Sprite | null = null;
  private healthplate: THREE.Sprite | null = null;
  private healthFill: THREE.Sprite | null = null;

  constructor(scene: THREE.Scene) {
    this.createAvatar();
    this.gloves = this.createGloves();
    this.shears = this.createShears();
    this.blaster = this.createBlaster();
    this.rocketLauncher = this.createRocketLauncher();
    this.avatar.add(this.gloves, this.shears, this.blaster, this.rocketLauncher);
    this.createFirstPersonModel();
    this.createCar();
    this.createGunner();
    this.createTank();
    this.createBus();
    this.createMower();
    this.createPlower();
    this.createHarvester();
    this.createSpecialTools();
    this.torchLight.position.set(0, 1.65, 0.35);
    this.torchHeadlamp.position.set(0, 1.72, 0.15);
    this.torchHeadlamp.target.position.set(0, 0.8, 7);
    this.root.add(this.torchHeadlamp, this.torchHeadlamp.target);
    this.root.add(this.torchLight);
    this.root.add(this.avatar, ...Object.values(this.vehicles));
    scene.add(this.root);
    this.applyEquipment();
    this.updateVisibility();
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get forward(): THREE.Vector3 {
    return this.direction;
  }

  get isDriving(): boolean {
    return this.driving;
  }

  get vehicleKind(): VehicleId | null {
    return this.isVehicle(this.equipped) ? this.equipped : null;
  }

  get selectedVehicle(): VehicleId | null {
    return this.vehicleKind;
  }

  get selectedTool(): ToolId | null {
    return this.equipped;
  }

  get aimPosition(): THREE.Vector3 {
    const height = this.driving ? (this.vehicleKind === "tank" ? 1.55 : 1.25) : 1.48;
    const forwardOffset = this.driving ? 2 : 0.28;
    return this.root.position.clone()
      .add(new THREE.Vector3(0, height, 0))
      .addScaledVector(this.direction, forwardOffset);
  }

  get viewPosition(): THREE.Vector3 {
    const height = this.driving ? (this.vehicleKind === "tank" ? 1.55 : 1.25) : 1.48;
    return this.root.position.clone()
      .add(new THREE.Vector3(0, height, 0))
      .addScaledVector(this.direction, this.driving ? 2 : 0);
  }

  get speed(): number {
    return this.velocity.length();
  }

  get movementVelocity(): THREE.Vector3 {
    return this.velocity.clone();
  }

  get collisionRadius(): number {
    if (this.driving) return this.vehicleKind === "bus" || this.vehicleKind === "harvester" ? 1.55 : this.vehicleKind === "tank" ? 1.1 : 0.9;
    return 0.42 * this.avatar.scale.x;
  }

  setTool(tool: ToolId | null): void {
    this.equipped = tool;
    if (this.driving && !this.vehicleKind) this.driving = false;
    this.applyEquipment();
    this.updateVisibility();
  }

  setGrowth(level: number): void {
    this.growthLevel = Math.max(0, level);
    const scale = 1 + this.growthLevel * 0.14;
    this.avatar.scale.setScalar(scale);
  }

  setFacing(yaw: number): void {
    this.root.rotation.y = yaw;
    this.direction.set(Math.sin(yaw), 0, Math.cos(yaw));
  }

  setSawLengthMultiplier(multiplier: number): void {
    const scale = Math.max(1, multiplier);
    this.specialTools.get("saw")?.scale.set(1 + (scale - 1) * 0.45, 1 + (scale - 1) * 0.45, 1);
    this.viewTools.get("saw")?.scale.set(1 + (scale - 1) * 0.45, 1 + (scale - 1) * 0.45, 1);
  }

  setVehicleSpeedMultiplier(multiplier: number): void {
    this.vehicleSpeedMultiplier = Math.max(0.1, multiplier);
  }

  setPunchSpeedMultiplier(multiplier: number): void {
    this.punchSpeedMultiplier = Math.max(1, multiplier);
  }

  setWalkSpeedMultiplier(multiplier: number): void {
    this.walkSpeedMultiplier = Math.max(0.1, multiplier);
  }

  setTorchEnabled(enabled: boolean, multiplier = 1): void {
    this.torchLight.intensity = enabled ? 3 * Math.max(1, multiplier) : 0;
    this.torchHeadlamp.intensity = enabled ? 18 * Math.max(1, multiplier) : 0;
  }

  setBowCharge(charge: number): void {
    const bow = this.specialTools.get("bow");
    if (bow) bow.scale.setScalar(1 + Math.max(0, Math.min(1, charge)) * 0.18);
  }

  setPlowerWidthMultiplier(multiplier: number): void {
    if (this.plowerHeader) this.plowerHeader.scale.x = Math.max(1, multiplier);
  }

  constrainPosition(position: THREE.Vector3): void {
    const oldX = this.root.position.x;
    const oldZ = this.root.position.z;
    this.root.position.x = position.x;
    this.root.position.z = position.z;
    if (Math.abs(position.x - oldX) < 0.0001) this.velocity.x = 0;
    if (Math.abs(position.z - oldZ) < 0.0001) this.velocity.z = 0;
  }

  beginSinking(): void {
    this.sinkingElapsed = 0;
    this.verticalSpeed = 0;
    this.velocity.set(0, 0, 0);
  }

  updateSinking(delta: number): boolean {
    if (this.sinkingElapsed < 0) return false;
    this.sinkingElapsed += delta;
    this.root.position.y = -Math.min(this.sinkingElapsed * 1.45, 1.9);
    this.root.rotation.x = THREE.MathUtils.lerp(0, 0.16, Math.min(this.sinkingElapsed / 1.2, 1));
    return this.sinkingElapsed >= 1.4;
  }

  setFirstPerson(firstPerson: boolean): void {
    this.firstPerson = firstPerson;
    this.updateVisibility();
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  setNameplate(name: string, color = "#ffffff"): void {
    if (this.nameplate) {
      this.root.remove(this.nameplate);
      this.nameplate.material.dispose();
      this.nameplate.material.map?.dispose();
    }
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "rgba(17, 28, 20, 0.82)";
    context.roundRect(18, 18, 476, 92, 18);
    context.fill();
    context.font = "600 38px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(name, 256, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    this.nameplate = new THREE.Sprite(material);
    this.nameplate.position.set(0, 2.85 + this.avatar.scale.y * 0.15, 0);
    this.nameplate.scale.set(2.75, 0.68, 1);
    this.nameplate.renderOrder = 20;
    this.root.add(this.nameplate);
  }

  setHealthDisplay(health: number): void {
    if (!this.healthplate) {
      this.healthplate = new THREE.Sprite(new THREE.SpriteMaterial({ color: "#18241c", depthTest: false }));
      this.healthplate.position.set(0, 2.4 + this.avatar.scale.y * 0.15, 0);
      this.healthplate.scale.set(1.75, 0.28, 1);
      this.healthplate.renderOrder = 20;
      this.root.add(this.healthplate);
      this.healthFill = new THREE.Sprite(new THREE.SpriteMaterial({ color: "#79d36c", depthTest: false }));
      this.healthFill.position.set(0, this.healthplate.position.y, 0.01);
      this.healthFill.scale.set(1.55, 0.14, 1);
      this.healthFill.renderOrder = 21;
      this.root.add(this.healthFill);
    }
    const normalized = THREE.MathUtils.clamp(health / 100, 0, 1);
    if (!this.healthFill) return;
    this.healthFill.scale.x = 1.55 * normalized;
    this.healthFill.position.x = -(1 - normalized) * 0.775;
    (this.healthFill.material as THREE.SpriteMaterial).color.set(
      normalized > 0.55 ? "#79d36c" : normalized > 0.25 ? "#edbe58" : "#ed6a59",
    );
  }

  punch(): void {
    if (this.equipped === "gloves" && !this.driving) this.punchElapsed = 0;
  }

  punchBare(): void {
    if (!this.driving) this.punchElapsed = 0;
  }

  toggleDriving(): boolean {
    if (!this.driving && !this.vehicleKind) return false;
    this.driving = !this.driving;
    this.updateVisibility();
    return this.driving;
  }

  update(delta: number, moveX: number, moveZ: number, jump: boolean): void {
    const inputLength = Math.hypot(moveX, moveZ);
    if (inputLength > 0) {
      moveX /= inputLength;
      moveZ /= inputLength;
      this.direction.set(moveX, 0, moveZ);
      this.root.rotation.y = Math.atan2(moveX, moveZ);
    }

    const baseVehicleSpeed = (this.vehicleKind === "mower" ? 4 : this.vehicleKind === "plower" ? 5 : this.vehicleKind === "harvester" ? 7 : this.vehicleKind === "tank" ? 9 : this.vehicleKind === "gunner" ? 13 : this.vehicleKind === "bus" ? 11 : 15) * this.vehicleSpeedMultiplier;
    const speed = this.driving ? baseVehicleSpeed : 7 * (1 + this.growthLevel * 0.08) * this.walkSpeedMultiplier;
    this.velocity.set(moveX * speed, 0, moveZ * speed);
    this.root.position.x += this.velocity.x * delta;
    this.root.position.z += this.velocity.z * delta;

    if (jump && this.grounded && !this.driving) {
      this.verticalSpeed = 8.5;
      this.grounded = false;
    }

    if (!this.grounded) {
      this.verticalSpeed -= 22 * delta;
      this.root.position.y = Math.max(0, this.root.position.y + this.verticalSpeed * delta);
      if (this.root.position.y === 0) {
        this.grounded = true;
        this.verticalSpeed = 0;
      }
    }

    this.walkTime += delta * (this.driving ? 0 : this.speed);
    this.avatar.position.y = this.driving ? 0 : Math.abs(Math.sin(this.walkTime * 2.5)) * 0.045 * Math.min(this.speed, 1);

    if (this.driving && this.vehicleKind === "bus") {
      this.busElapsed += delta;
      const cycle = this.busElapsed % 12;
      if (cycle >= 6 && cycle < 8) this.bus.rotation.z = Math.min(1.35, (cycle - 6) * 0.68);
      else this.bus.rotation.z *= Math.max(0, 1 - delta * 5);
    } else {
      this.busElapsed = 0;
      this.bus.rotation.z *= Math.max(0, 1 - delta * 5);
    }
    if (this.driving && this.vehicleKind === "plower" && this.plowerRoller) {
      this.plowerRoller.rotation.x += this.speed * delta;
    }

    if (this.punchElapsed >= 0) {
      this.punchElapsed += delta;
      const progress = Math.min(this.punchElapsed / (0.32 / this.punchSpeedMultiplier), 1);
      const extension = Math.sin(progress * Math.PI) * 0.95;
      if (this.punchArm) {
        this.punchArm.position.z = 0.03 + extension;
        this.punchArm.rotation.x = -extension * 0.22;
      }
      if (this.punchGlove) this.punchGlove.position.z = 0.16 + extension;
      if (this.viewPunchGlove) this.viewPunchGlove.position.z = -0.78 - extension;
      if (progress === 1) {
        if (this.punchArm) {
          this.punchArm.position.z = 0.03;
          this.punchArm.rotation.x = 0;
        }
        if (this.punchGlove) this.punchGlove.position.z = 0.16;
        if (this.viewPunchGlove) this.viewPunchGlove.position.z = -0.78;
        this.punchElapsed = -1;
      }
    }
  }

  reset(): void {
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, Math.PI, 0);
    this.direction.set(0, 0, -1);
    this.velocity.set(0, 0, 0);
    this.verticalSpeed = 0;
    this.grounded = true;
    this.walkTime = 0;
    this.sinkingElapsed = -1;
    this.root.rotation.x = 0;
    this.punchElapsed = -1;
    this.growthLevel = 0;
    this.vehicleSpeedMultiplier = 1;
    this.punchSpeedMultiplier = 1;
    this.walkSpeedMultiplier = 1;
    this.busElapsed = 0;
    this.bus.rotation.z = 0;
    this.avatar.scale.setScalar(1);
    if (this.punchArm) {
      this.punchArm.position.z = 0.03;
      this.punchArm.rotation.x = 0;
    }
    if (this.punchGlove) this.punchGlove.position.z = 0.16;
    if (this.viewPunchGlove) this.viewPunchGlove.position.z = -0.78;
    this.driving = false;
    this.firstPerson = false;
    for (const vehicle of Object.values(this.vehicles)) vehicle.visible = false;
    this.avatar.visible = true;
    this.setTool(null);
  }

  dispose(): void {
    for (const group of [this.root, this.firstPersonModel]) {
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
    }
  }

  private createAvatar(): void {
    const skin = new THREE.MeshStandardMaterial({ color: "#e5aa79", roughness: 0.8 });
    const shirt = new THREE.MeshStandardMaterial({ color: "#e8a24a", roughness: 0.86 });
    const pants = new THREE.MeshStandardMaterial({ color: "#394b56", roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: "#222f34", roughness: 0.9 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.55, 4, 8), shirt);
    torso.position.y = 1.05;
    torso.castShadow = true;
    this.avatar.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), skin);
    head.position.set(0, 1.7, 0.04);
    head.castShadow = true;
    this.avatar.add(head);

    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.035), dark);
    eyes.position.set(0, 1.74, 0.29);
    this.avatar.add(eyes);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.44, 3, 6), skin);
      arm.position.set(side * 0.42, 1.02, 0.03);
      arm.rotation.z = side * -0.2;
      arm.castShadow = true;
      this.avatar.add(arm);
      if (side === -1) this.punchArm = arm;

      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.42, 3, 6), pants);
      leg.position.set(side * 0.16, 0.39, 0);
      leg.castShadow = true;
      this.avatar.add(leg);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.14, 0.37), dark);
      shoe.position.set(side * 0.16, 0.1, 0.07);
      shoe.castShadow = true;
      this.avatar.add(shoe);
    }
  }

  private createGloves(): THREE.Group {
    const gloves = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: "#e56d56", roughness: 0.65 });
    for (const side of [-1, 1]) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), material);
      glove.scale.set(1, 0.85, 1.1);
      glove.position.set(side * 0.53, 0.9, 0.16);
      glove.castShadow = true;
      gloves.add(glove);
      if (side === -1) this.punchGlove = glove;
    }
    return gloves;
  }

  private createShears(): THREE.Group {
    const shears = new THREE.Group();
    const handle = new THREE.MeshStandardMaterial({ color: "#d8874b", roughness: 0.7 });
    const blades = new THREE.MeshStandardMaterial({ color: "#d5d9c4", metalness: 0.45, roughness: 0.36 });

    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12), handle);
      ring.position.set(0.41 + side * 0.1, 0.83, 0.1);
      shears.add(ring);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.5, 0.035), blades);
      blade.position.set(0.5 + side * 0.075, 1.1, 0.1);
      blade.rotation.z = side * 0.18;
      shears.add(blade);
    }
    return shears;
  }

  private createBlaster(): THREE.Group {
    const blaster = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.48),
      new THREE.MeshStandardMaterial({ color: "#647f6a", metalness: 0.18, roughness: 0.55 }),
    );
    body.position.set(0.48, 0.98, 0.2);
    blaster.add(body);

    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.17, 10),
      new THREE.MeshStandardMaterial({ color: "#c5e17c", emissive: "#809348", emissiveIntensity: 0.3 }),
    );
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0.48, 0.99, 0.51);
    blaster.add(nozzle);
    return blaster;
  }

  private createRocketLauncher(): THREE.Group {
    const launcher = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.95, 10),
      new THREE.MeshStandardMaterial({ color: "#66745a", metalness: 0.22, roughness: 0.5 }),
    );
    body.rotation.x = Math.PI / 2;
    body.position.set(0.48, 1.12, 0.12);
    launcher.add(body);

    const sight = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.14),
      new THREE.MeshStandardMaterial({ color: "#d7c78e", roughness: 0.5 }),
    );
    sight.position.set(0.48, 1.27, 0.1);
    launcher.add(sight);
    return launcher;
  }

  private createFirstPersonModel(): void {
    const skin = new THREE.MeshStandardMaterial({ color: "#e5aa79", roughness: 0.82 });
    const sleeve = new THREE.MeshStandardMaterial({ color: "#e8a24a", roughness: 0.86 });
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.38, 3, 6), sleeve);
      arm.rotation.x = -Math.PI / 2;
      arm.position.set(side * 0.35, -0.55, -0.82);
      this.firstPersonModel.add(arm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skin);
      hand.position.set(side * 0.35, -0.47, -0.59);
      this.firstPersonModel.add(hand);
    }

    const gloves = new THREE.Group();
    const gloveMaterial = new THREE.MeshStandardMaterial({ color: "#e56d56", roughness: 0.65 });
    for (const side of [-1, 1]) {
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), gloveMaterial);
      fist.scale.set(1, 0.88, 1.15);
      fist.position.set(side * 0.37, -0.43, -0.78);
      gloves.add(fist);
      if (side === -1) this.viewPunchGlove = fist;
    }
    this.addViewTool("gloves", gloves);

    const shears = new THREE.Group();
    const bladeMaterial = new THREE.MeshStandardMaterial({ color: "#d5d9c4", metalness: 0.45, roughness: 0.36 });
    const handleMaterial = new THREE.MeshStandardMaterial({ color: "#d8874b", roughness: 0.7 });
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.52), bladeMaterial);
      blade.position.set(0.46 + side * 0.08, -0.42, -0.95);
      blade.rotation.y = side * 0.16;
      shears.add(blade);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12), handleMaterial);
      handle.position.set(0.46 + side * 0.14, -0.43, -0.62);
      shears.add(handle);
    }
    this.addViewTool("shears", shears);

    const blaster = new THREE.Group();
    const blasterBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.18, 0.55),
      new THREE.MeshStandardMaterial({ color: "#647f6a", metalness: 0.18, roughness: 0.55 }),
    );
    blasterBody.position.set(0.46, -0.39, -0.83);
    blaster.add(blasterBody);
    const blasterTip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: "#c5e17c", emissive: "#809348", emissiveIntensity: 0.3 }),
    );
    blasterTip.rotation.x = -Math.PI / 2;
    blasterTip.position.set(0.46, -0.39, -1.16);
    blaster.add(blasterTip);
    this.addViewTool("blaster", blaster);

    const rocket = new THREE.Group();
    const rocketTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.95, 10),
      new THREE.MeshStandardMaterial({ color: "#66745a", metalness: 0.22, roughness: 0.5 }),
    );
    rocketTube.rotation.x = -Math.PI / 2;
    rocketTube.position.set(0.46, -0.36, -0.88);
    rocket.add(rocketTube);
    this.addViewTool("rocket", rocket);
  }

  private addViewTool(id: ToolId, tool: THREE.Group): void {
    this.viewTools.set(id, tool);
    this.firstPersonModel.add(tool);
  }

  private createCar(): void {
    this.buildCar(this.car, "#d97958");
  }

  private createGunner(): void {
    this.buildCar(this.gunner, "#708d66");
    const mount = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.32, 0.25, 10),
      new THREE.MeshStandardMaterial({ color: "#4c5f49", roughness: 0.65 }),
    );
    mount.position.set(0, 1.48, -0.05);
    this.gunner.add(mount);

    const cannon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 1.25, 10),
      new THREE.MeshStandardMaterial({ color: "#394a3d", metalness: 0.28, roughness: 0.5 }),
    );
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, 1.53, 0.55);
    this.gunner.add(cannon);
  }

  private createBus(): void {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: "#d5a64a", roughness: 0.72 });
    const glassMaterial = new THREE.MeshStandardMaterial({ color: "#b9d1c5", metalness: 0.12, roughness: 0.28 });
    const tireMaterial = new THREE.MeshStandardMaterial({ color: "#293234", roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.15, 4.2), bodyMaterial);
    body.position.y = 1.05;
    body.castShadow = true;
    this.bus.add(body);
    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.48, 3.7), glassMaterial);
    windows.position.set(0, 1.45, 0);
    this.bus.add(windows);
    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.72, 4.05), bodyMaterial);
    upperDeck.position.y = 2.02;
    upperDeck.castShadow = true;
    this.bus.add(upperDeck);
    const upperWindows = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.42, 3.76), glassMaterial);
    upperWindows.position.y = 2.12;
    this.bus.add(upperWindows);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 4.2), bodyMaterial);
    roof.position.y = 2.48;
    this.bus.add(roof);
    for (const side of [-1, 1]) {
      for (const front of [-2, 0, 2]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 12), tireMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 1.08, 0.42, front);
        wheel.castShadow = true;
        this.bus.add(wheel);
      }
    }
  }

  private createTank(): void {
    const hullMaterial = new THREE.MeshStandardMaterial({ color: "#667c48", roughness: 0.82 });
    const trackMaterial = new THREE.MeshStandardMaterial({ color: "#303a33", roughness: 0.95 });
    const metalMaterial = new THREE.MeshStandardMaterial({ color: "#8a9b5b", roughness: 0.7 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.66, 2.7), hullMaterial);
    hull.position.y = 0.74;
    hull.castShadow = true;
    this.tank.add(hull);

    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 2.8), trackMaterial);
      track.position.set(side * 1.05, 0.48, 0);
      track.castShadow = true;
      this.tank.add(track);
    }

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.52, 10), metalMaterial);
    turret.position.set(0, 1.34, -0.12);
    turret.castShadow = true;
    this.tank.add(turret);

    const launcher = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.55, 10), trackMaterial);
    launcher.rotation.x = Math.PI / 2;
    launcher.position.set(0, 1.38, 0.9);
    this.tank.add(launcher);
  }

  private createMower(): void {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: "#73964c", roughness: 0.78 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: "#303a33", roughness: 0.95 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.35, 1.75), bodyMaterial);
    deck.position.set(0, 0.52, 0.25);
    deck.castShadow = true;
    this.mower.add(deck);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.08), darkMaterial);
    handle.position.set(0, 1.05, -0.85);
    handle.rotation.x = -0.38;
    this.mower.add(handle);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), darkMaterial);
    grip.position.set(0, 1.52, -0.65);
    this.mower.add(grip);
    this.addMachineWheels(this.mower, darkMaterial, 1.8);
  }

  private createPlower(): void {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: "#c78042", roughness: 0.78 });
    const metalMaterial = new THREE.MeshStandardMaterial({ color: "#59645b", metalness: 0.35, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 2.2), bodyMaterial);
    body.position.set(0, 0.76, -0.1);
    body.castShadow = true;
    this.plower.add(body);
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 1.65, 16), metalMaterial);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, 0.48, 1.35);
    roller.castShadow = true;
    this.plower.add(roller);
    this.plowerRoller = roller;
    const header = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.28), metalMaterial);
    header.position.set(0, 0.7, 1.52);
    this.plower.add(header);
    this.plowerHeader = header;
    this.addMachineWheels(this.plower, metalMaterial, 2.1);
  }

  private createHarvester(): void {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: "#d8a749", roughness: 0.72 });
    const glass = new THREE.MeshStandardMaterial({ color: "#b9d1c5", metalness: 0.12, roughness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: "#303a33", roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 2.8), bodyMaterial);
    body.position.set(0, 0.95, -0.15);
    body.castShadow = true;
    this.harvester.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.8, 1.05), glass);
    cab.position.set(0, 1.85, -0.58);
    this.harvester.add(cab);
    const header = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 0.55), dark);
    header.position.set(0, 0.75, 1.48);
    this.harvester.add(header);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.32, 12), dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 1.2, 0.42, 0);
      this.harvester.add(wheel);
    }
  }

  private createSpecialTools(): void {
    const metal = new THREE.MeshStandardMaterial({ color: "#cbd2c8", metalness: 0.72, roughness: 0.3 });
    const wood = new THREE.MeshStandardMaterial({ color: "#9b6841", roughness: 0.76 });

    const shuriken = new THREE.Group();
    for (let index = 0; index < 4; index += 1) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.58, 4), metal);
      blade.rotation.z = Math.PI;
      blade.rotation.y = index * Math.PI / 2;
      blade.position.set(Math.cos(index * Math.PI / 2) * 0.2, 0, Math.sin(index * Math.PI / 2) * 0.2);
      shuriken.add(blade);
    }
    shuriken.position.set(0.48, 1.02, 0.42);
    shuriken.rotation.z = Math.PI / 4;
    this.addSpecialTool("shuriken", shuriken);

    const bow = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 20, Math.PI), wood);
    arc.rotation.z = -Math.PI / 2;
    bow.add(arc);
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.82, 0.025), new THREE.MeshStandardMaterial({ color: "#eee6cb" }));
    string.position.x = -0.42;
    bow.add(string);
    bow.position.set(0.48, 1.02, 0.32);
    bow.rotation.z = -0.12;
    this.addSpecialTool("bow", bow);

    const saw = new THREE.Group();
    const sawBlade = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 12), metal);
    sawBlade.rotation.x = Math.PI / 2;
    saw.add(sawBlade);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.16), wood);
    handle.position.y = -0.45;
    saw.position.set(0.48, 0.95, 0.55);
    saw.rotation.y = Math.PI / 2;
    saw.add(handle);
    this.addSpecialTool("saw", saw);

    const torch = new THREE.Group();
    const torchBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: "#303a33", roughness: 0.95 }),
    );
    torchBody.rotation.x = Math.PI / 2;
    torch.add(torchBody);
    this.addSpecialTool("torch", torch);
  }

  private addSpecialTool(id: ToolId, tool: THREE.Group): void {
    this.specialTools.set(id, tool);
    this.avatar.add(tool);
    this.addViewTool(id, tool.clone());
  }

  private addMachineWheels(vehicle: THREE.Group, material: THREE.MeshStandardMaterial, length: number): void {
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 12), material);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 0.92, 0.34, end * length / 2);
        wheel.castShadow = true;
        vehicle.add(wheel);
      }
    }
  }

  private buildCar(vehicle: THREE.Group, color: string): void {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const glassMaterial = new THREE.MeshStandardMaterial({ color: "#b9d1c5", metalness: 0.12, roughness: 0.28 });
    const tireMaterial = new THREE.MeshStandardMaterial({ color: "#293234", roughness: 0.95 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 2.45), bodyMaterial);
    body.position.y = 0.65;
    body.castShadow = true;
    vehicle.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.55, 1.2), glassMaterial);
    cabin.position.set(0, 1.12, -0.12);
    cabin.castShadow = true;
    vehicle.add(cabin);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.15, 0.15), bodyMaterial);
    bumper.position.set(0, 0.47, 1.25);
    vehicle.add(bumper);

    for (const side of [-1, 1]) {
      for (const front of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.2, 12), tireMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 0.87, 0.42, front * 0.77);
        wheel.castShadow = true;
        vehicle.add(wheel);
      }
    }
  }

  private applyEquipment(): void {
    this.gloves.visible = this.equipped === "gloves";
    this.shears.visible = this.equipped === "shears" || this.equipped === "saw";
    this.blaster.visible = this.equipped === "blaster";
    this.rocketLauncher.visible = this.equipped === "rocket";
    for (const [id, tool] of this.specialTools) tool.visible = this.equipped === id;
    for (const [id, tool] of this.viewTools) tool.visible = this.equipped === id;
  }

  private updateVisibility(): void {
    this.avatar.visible = !this.driving && !this.firstPerson;
    this.firstPersonModel.visible = this.firstPerson && !this.driving;
    for (const [id, vehicle] of Object.entries(this.vehicles) as [VehicleId, THREE.Group][]) {
      vehicle.visible = this.driving && id === this.vehicleKind;
    }
  }

  private isVehicle(tool: ToolId | null): tool is VehicleId {
    return tool === "car" || tool === "gunner" || tool === "tank" || tool === "bus"
      || tool === "mower" || tool === "plower" || tool === "harvester";
  }
}
