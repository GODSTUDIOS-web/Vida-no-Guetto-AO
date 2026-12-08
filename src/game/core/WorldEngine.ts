import * as THREE from 'three';
import { EnbGraphicsRig } from './graphics';
import { createProceduralTextures } from './textures';
import {
  applyPinchZoom,
  applyWheelZoom,
  clampCameraDistance,
  clampDelta,
  computeVehicleSeatWorldPos,
  formatInGameClock,
  getDistrictName,
  raycastCameraDistance,
  resolveHorizontalCircleAABB,
  stepPlayerKinematics,
  stepVehicleKinematics,
  VEHICLE_CATALOG,
} from './physics';
import { createCharacterRig, type CharacterRigHandles } from '../player/characterRig';
import { buildLosSantosWorld, type BuiltLosSantosWorld } from '../world/losSantosMap';
import { createVehicleMesh, type VehicleRigHandles } from '../world/vehicles';
import { soundSynth } from '../audio/soundSynth';
import type { ActiveClipDiagnostics } from '../animations/AnimationManager';
import type { MobileAnalogInput } from '../../components/MobileControls';
import type { MultiplayerTransport } from '../multiplayer/transport';
import type {
  ActiveJobMission,
  AnimationState,
  CharacterAppearance,
  GameScreenState,
  GraphicsSettings,
  HudSnapshot,
  OwnedVehicle,
  PropertyItem,
  RemotePlayerState,
} from '../../shared/types';

export interface WorldEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onZoneInteract: (kind: HudSnapshot['interactActionType'], refId: string | null) => void;
  onMissionComplete: () => void;
  onRemotePlayersUpdate: (players: RemotePlayerState[]) => void;
  onPlayerDied: () => void;
}

export class WorldEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private graphics: EnbGraphicsRig;
  private textures: ReturnType<typeof createProceduralTextures>;
  private world: BuiltLosSantosWorld;
  private localRig: CharacterRigHandles;
  private transport: MultiplayerTransport;

  private remoteRigs = new Map<string, { rig: CharacterRigHandles; state: RemotePlayerState; targetX: number; targetZ: number; targetRot: number }>();
  private vehicleRigs = new Map<string, { rig: VehicleRigHandles; data: OwnedVehicle; speed: number }>();

  // Pooled particle burst ring buffer (zero GC)
  private particleMesh: THREE.InstancedMesh;
  private readonly maxParticles = 64;
  private pPos = new Float32Array(64 * 3);
  private pVel = new Float32Array(64 * 3);
  private pLife = new Float32Array(64);
  private pCursor = 0;

  private screenState: GameScreenState = 'title';
  private token = '';
  private callbacks: WorldEngineCallbacks;
  private graphicsSettings: GraphicsSettings;

  // Player kinematic & gameplay state
  private player = {
    x: -32,
    y: 0,
    z: 30,
    vx: 0,
    vy: 0,
    vz: 0,
    rotY: Math.PI, // Facing north toward Downtown skyline!
    grounded: true,
    coyoteTimer: 0.1,
    stamina: 100,
  };
  private hp = 100;
  private maxHp = 100;
  private hunger = 92;
  private thirst = 90;
  private playerId = '01';
  private cash = 1850;
  private bankBalance = 6500;
  private inVehicleId: string | null = null;
  private activeMission: ActiveJobMission | null = null;
  private currentAnim: AnimationState = 'idle';
  private emoteAnim: AnimationState | null = null;
  private emoteTimer = 0;
  private landTimer = 0;
  private standUpTimer = 0;
  private wasCrouching = false;
  private squashX = 1;
  private squashY = 1;
  private footstepTimer = 0;
  private cameraShakeTrauma = 0;

  // Third-person camera orbit & zoom
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.8;
  private camSmoothX = -32;
  private camSmoothY = 2.6;
  private camSmoothZ = 37;
  private canvasPointers = new Map<number, { x: number; y: number }>();

  // Unified Input State (Keyboard + Mobile Landscape Multitouch)
  private keys = new Set<string>();
  private mobileInput: MobileAnalogInput = { moveX: 0, moveY: 0, sprint: false, crouch: false };
  private mobileCrouch = false;
  private jumpBuffer = 0;
  private lastSyncAt = 0;
  private lastHudAt = 0;
  private clockHours = 16.5; // Golden hour ENB vibe on boot!
  private elapsed = 0;
  private lastTickMs = performance.now();
  private frameId = 0;
  private disposed = false;

  // Scratch math objects (zero allocations in frame loop)
  private readonly _dummy = new THREE.Object3D();
  private readonly _camTarget = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialAppearance: CharacterAppearance,
    initialProperties: PropertyItem[],
    initialVehicles: OwnedVehicle[],
    initialGraphics: GraphicsSettings,
    transport: MultiplayerTransport,
    callbacks: WorldEngineCallbacks,
  ) {
    this.container = container;
    this.graphicsSettings = initialGraphics;
    this.transport = transport;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      60,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      360,
    );

    this.graphics = new EnbGraphicsRig(container, this.scene, this.camera, initialGraphics);
    const maxAniso = this.graphics.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.world = buildLosSantosWorld(this.textures, initialProperties);
    this.scene.add(this.world.group);

    this.localRig = createCharacterRig(initialAppearance, this.textures.contactShadow);
    this.localRig.root.position.set(this.player.x, 0, this.player.z);
    this.localRig.root.rotation.y = this.player.rotY;
    this.scene.add(this.localRig.root);

    // Pooled particle instanced mesh
    const pGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.85 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.maxParticles);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    this.syncVehicles(initialVehicles);

    if (!this.graphics.isSoftwareGl) {
      this.graphics.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  public getWorldMapData() {
    return {
      roads: this.world.roadRects,
      buildings: this.world.buildingsForMinimap,
      zones: this.world.zones,
    };
  }

  public setScreenState(state: GameScreenState): void {
    this.screenState = state;
    if (state !== 'playing') {
      this.keys.clear();
      this.mobileInput = { moveX: 0, moveY: 0, sprint: false, crouch: false };
      this.canvasPointers.clear();
    }
  }

  public setAuthContext(
    token: string,
    appearance: CharacterAppearance,
    cash: number,
    bank: number,
    hp: number,
    playerId?: string,
    hunger?: number,
    thirst?: number,
  ): void {
    this.token = token;
    this.cash = cash;
    this.bankBalance = bank;
    this.hp = hp;
    if (playerId) this.playerId = playerId.replace(/^char_/, '').slice(0, 6).toUpperCase();
    if (typeof hunger === 'number') this.hunger = hunger;
    if (typeof thirst === 'number') this.thirst = thirst;
    this.localRig.applyAppearance(appearance);
  }

  public syncCharacterEconomy(
    cash: number,
    bank: number,
    hp: number,
    appearance: CharacterAppearance,
    hunger?: number,
    thirst?: number,
  ): void {
    this.cash = cash;
    this.bankBalance = bank;
    this.hp = hp;
    if (typeof hunger === 'number') this.hunger = hunger;
    if (typeof thirst === 'number') this.thirst = thirst;
    this.localRig.applyAppearance(appearance);
  }

  // --- Mobile Multitouch Controls API ---
  public setMobileInput(input: MobileAnalogInput): void {
    this.mobileInput = input;
  }

  public toggleMobileCrouch(): boolean {
    if (this.inVehicleId) return this.mobileCrouch;
    this.mobileCrouch = !this.mobileCrouch;
    return this.mobileCrouch;
  }

  public isCrouching(): boolean {
    return this.mobileCrouch || this.keys.has('KeyC');
  }

  public triggerMobileJump(): void {
    if (this.screenState !== 'playing') return;
    this.jumpBuffer = 0.14;
  }

  public triggerMobileAttack(): void {
    if (this.screenState !== 'playing' || this.inVehicleId || this.hp <= 0) return;
    this.triggerEmote('punch');
  }

  public applyCameraDelta(dx: number, dy: number): void {
    if (this.screenState !== 'playing') return;
    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, 0.05, 1.05);
  }

  public applyCameraWheelZoom(deltaY: number, deltaMode = 0, ctrlKey = false): void {
    if (this.screenState !== 'playing') return;
    this.camDist = applyWheelZoom(this.camDist, deltaY, deltaMode, Boolean(this.inVehicleId), ctrlKey);
  }

  public applyCameraPinchZoom(prevSpanPx: number, nextSpanPx: number): void {
    if (this.screenState !== 'playing') return;
    this.camDist = applyPinchZoom(this.camDist, prevSpanPx, nextSpanPx, Boolean(this.inVehicleId));
  }

  public getCameraDistance(): number {
    return this.camDist;
  }

  // --- IFP Developer Animation Tester API ---
  public getCurrentModelId(): string {
    return this.localRig.getModelId();
  }

  public async playIfpClipForTester(
    packId: string,
    clipName: string,
    options: { speed: number; loop: boolean; preserveRootMotion: boolean },
  ): Promise<ActiveClipDiagnostics | null> {
    const mgr = this.localRig.getAnimationManager();
    if (!mgr) return null;
    await mgr.playCustomClip(packId, clipName, options);
    return mgr.getDiagnostics();
  }

  public setAnimTesterPaused(paused: boolean): void {
    this.localRig.getAnimationManager()?.setPaused(paused);
  }

  public restartAnimTester(): void {
    this.localRig.getAnimationManager()?.restartActiveClip();
  }

  public setAnimTesterSpeed(speed: number): void {
    this.localRig.getAnimationManager()?.setSpeed(speed);
  }

  public setSkeletonVisualizer(visible: boolean): void {
    this.localRig.setSkeletonVisualizer(visible);
  }

  public clearAnimTesterOverride(): void {
    this.localRig.getAnimationManager()?.clearCustomClip();
  }

  public syncVehicles(vehicles: OwnedVehicle[]): void {
    const incomingIds = new Set(vehicles.map((v) => v.id));
    for (const [id, entry] of this.vehicleRigs.entries()) {
      if (!incomingIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.vehicleRigs.delete(id);
      }
    }
    for (const v of vehicles) {
      if (v.inGarage) continue;
      const existing = this.vehicleRigs.get(v.id);
      if (existing) {
        existing.data = { ...existing.data, fuel: v.fuel, color: v.color };
      } else {
        const rig = createVehicleMesh(v.modelKey, v.color, this.textures.contactShadow);
        rig.root.position.set(v.x, 0, v.z);
        rig.root.rotation.y = v.rotY;
        this.scene.add(rig.root);
        this.vehicleRigs.set(v.id, { rig, data: { ...v }, speed: 0 });
      }
    }
  }

  public setActiveMission(mission: ActiveJobMission | null): void {
    this.activeMission = mission;
    if (mission) {
      this.world.missionBeacon.position.set(mission.targetX, 0, mission.targetZ);
      this.world.missionBeacon.visible = true;
    } else {
      this.world.missionBeacon.visible = false;
    }
  }

  public applyGraphicsSettings(settings: GraphicsSettings): void {
    this.graphicsSettings = settings;
    this.graphics.applySettings(settings, this.camera);
  }

  public triggerEmote(anim: AnimationState): void {
    if (this.inVehicleId || this.hp <= 0) return;
    this.emoteAnim = anim;
    this.emoteTimer = anim === 'punch' || anim === 'kick' ? 0.65 : 1.35;
    if (anim === 'punch' || anim === 'kick') {
      soundSynth.playPunch();
      this.spawnParticles(this.player.x, this.player.y + 1.2, this.player.z, 6);
    }
  }

  public respawnAtHospital(): void {
    this.inVehicleId = null;
    this.mobileCrouch = false;
    this.localRig.root.visible = true;
    this.player.x = -58;
    this.player.y = 0;
    this.player.z = -24;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.hp = this.maxHp;
    this.hunger = 100;
    this.thirst = 100;
    this.emoteAnim = null;
  }

  public teleportTo(x: number, z: number): void {
    if (this.inVehicleId) this.exitVehicle();
    this.player.x = x;
    this.player.z = z;
    this.player.y = 0;
  }

  private spawnParticles(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.pCursor;
      this.pCursor = (this.pCursor + 1) % this.maxParticles;
      this.pPos[idx * 3] = x + (Math.random() - 0.5) * 0.4;
      this.pPos[idx * 3 + 1] = y;
      this.pPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      this.pVel[idx * 3] = (Math.random() - 0.5) * 3.5;
      this.pVel[idx * 3 + 1] = 1.5 + Math.random() * 2.5;
      this.pVel[idx * 3 + 2] = (Math.random() - 0.5) * 3.5;
      this.pLife[idx] = 0.45;
    }
  }

  private enterNearestVehicle(): boolean {
    let bestId: string | null = null;
    let bestDist = 4.2;
    for (const [id, entry] of this.vehicleRigs.entries()) {
      const d = Math.hypot(entry.data.x - this.player.x, entry.data.z - this.player.z);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    if (!bestId) return false;
    this.inVehicleId = bestId;
    this.mobileCrouch = false;
    this.emoteAnim = null;
    this.emoteTimer = 0;
    this.jumpBuffer = 0;
    this.standUpTimer = 0;
    this.localRig.root.visible = true;

    const entry = this.vehicleRigs.get(bestId);
    if (entry) {
      const seatPos = computeVehicleSeatWorldPos(entry.data.x, entry.data.z, entry.data.rotY, entry.rig.driverSeat);
      this.localRig.root.position.set(seatPos.x, seatPos.y, seatPos.z);
      this.localRig.root.rotation.y = entry.data.rotY;
      this.player.x = entry.data.x;
      this.player.z = entry.data.z;
      this.player.y = 0;
      this.player.rotY = entry.data.rotY;
      this.currentAnim = 'drive_idle';
      this.localRig.updatePose('drive_idle', this.elapsed, 0, 1, 1, 0, {
        inVehicle: true,
        isDead: this.hp <= 0,
      });
    }
    this.camDist = clampCameraDistance(Math.max(this.camDist, 7.6), true);
    soundSynth.playCarDoor();
    return true;
  }

  private exitVehicle(): void {
    if (!this.inVehicleId) return;
    const entry = this.vehicleRigs.get(this.inVehicleId);
    if (entry) {
      const rawExitX = entry.data.x + Math.cos(entry.data.rotY) * 2.1;
      const rawExitZ = entry.data.z - Math.sin(entry.data.rotY) * 2.1;
      const safeExit = resolveHorizontalCircleAABB(rawExitX, rawExitZ, 0.45, this.world.colliders, 0, 1.8);
      this.player.x = safeExit.x;
      this.player.z = safeExit.z;
      this.player.y = 0;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.grounded = true;
      entry.speed = 0;
      this.localRig.root.position.set(this.player.x, 0, this.player.z);
      this.localRig.root.rotation.y = this.player.rotY;
    }
    this.inVehicleId = null;
    this.camDist = clampCameraDistance(this.camDist, false);
    this.currentAnim = 'idle';
    this.localRig.root.visible = true;
    this.localRig.updatePose('idle', this.elapsed, 0, 1, 1, 0, {
      inVehicle: false,
      isDead: this.hp <= 0,
    });
    soundSynth.playCarDoor();
  }

  public triggerInteractAction(): void {
    if (this.screenState !== 'playing') return;

    if (this.inVehicleId) {
      this.exitVehicle();
      return;
    }

    // 1. Check active mission checkpoint
    if (this.activeMission) {
      const distM = Math.hypot(this.activeMission.targetX - this.player.x, this.activeMission.targetZ - this.player.z);
      if (distM < 5.5) {
        soundSynth.playCashChime();
        this.spawnParticles(this.player.x, 1.2, this.player.z, 14);
        this.callbacks.onMissionComplete();
        return;
      }
    }

    // 2. Check nearby vehicle
    if (this.enterNearestVehicle()) {
      return;
    }

    // 3. Check nearby world zone
    const nearZone = this.findNearestZone();
    if (nearZone) {
      this.callbacks.onZoneInteract(nearZone.kind, nearZone.refId ?? nearZone.id);
    }
  }

  private findNearestZone() {
    for (const z of this.world.zones) {
      if (Math.hypot(z.x - this.player.x, z.z - this.player.z) <= z.radius) {
        return z;
      }
    }
    return null;
  }

  private bindEvents(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const code = e.code;
      if (this.screenState === 'playing') {
        if (code === 'Space' && !this.keys.has(code)) {
          this.jumpBuffer = 0.12;
        }
        if (code === 'KeyE' && !e.repeat) {
          this.triggerInteractAction();
        }
        if (code === 'KeyF' && !e.repeat && !this.inVehicleId) {
          this.triggerEmote('punch');
        }
        if (code === 'KeyK' && !e.repeat && !this.inVehicleId) {
          this.triggerEmote('kick');
        }
        if (code === 'Digit1' && !e.repeat && !this.inVehicleId) {
          this.triggerEmote('wave');
        }
        if (code === 'Digit2' && !e.repeat && !this.inVehicleId) {
          this.triggerEmote('point');
        }
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.canvasPointers.clear();
    };

    const canvas = this.graphics.renderer.domElement;
    canvas.style.touchAction = 'none';

    const onPointerDown = (e: PointerEvent) => {
      if (this.screenState !== 'playing') return;
      this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic test pointers may not support capture
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (this.screenState !== 'playing') return;
      const prev = this.canvasPointers.get(e.pointerId);
      if (!prev) return;
      if (this.canvasPointers.size === 1) {
        this.applyCameraDelta(e.clientX - prev.x, e.clientY - prev.y);
        this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      } else if (this.canvasPointers.size === 2) {
        const entries = Array.from(this.canvasPointers.entries());
        const other = entries[0][0] === e.pointerId ? entries[1][1] : entries[0][1];
        const prevSpan = Math.hypot(prev.x - other.x, prev.y - other.y);
        const nextSpan = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.applyCameraPinchZoom(prevSpan, nextSpan);
      } else {
        this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      this.canvasPointers.delete(e.pointerId);
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Safe cleanup
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (this.screenState === 'playing' && e.touches.length >= 2) {
        e.preventDefault();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (this.screenState !== 'playing') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          '.overflow-y-auto, .overflow-auto, [role="dialog"], .z-30.pointer-events-auto, .z-40.pointer-events-auto, input, textarea, select',
        )
      ) {
        return;
      }
      e.preventDefault();
      this.applyCameraWheelZoom(e.deltaY, e.deltaMode, e.ctrlKey);
    };
    const onResize = () => {
      this.graphics.resize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
        this.camera,
      );
      this.graphics.render(this.scene, this.camera);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('wheel', onWheel, { passive: false });

    this.cleanupEvents = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('wheel', onWheel);
    };
  }
  private cleanupEvents: () => void = () => {};

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.graphics.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTickMs) / 1000;
      this.lastTickMs = now;
      const dt = clampDelta(rawDt);

      this.stepSimulation(dt, now);
      this.graphics.render(this.scene, this.camera);

      if (this.graphics.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  private stepSimulation(dt: number, nowMs: number): void {
    this.elapsed += dt;

    // Day/Night clock
    if (this.graphicsSettings.timeOfDay >= 0) {
      this.clockHours = this.graphicsSettings.timeOfDay;
    } else {
      this.clockHours = (this.clockHours + dt * 0.08) % 24;
    }

    this.world.updateDynamicProps(this.elapsed);

    // Squash-and-stretch recovery
    const rec = 1 - Math.exp(-14 * dt);
    this.squashX += (1 - this.squashX) * rec;
    this.squashY += (1 - this.squashY) * rec;
    this.cameraShakeTrauma = Math.max(0, this.cameraShakeTrauma - dt * 1.8);

    // Update particles
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pLife[i] > 0) {
        this.pLife[i] -= dt;
        this.pVel[i * 3 + 1] -= 9.8 * dt;
        this.pPos[i * 3] += this.pVel[i * 3] * dt;
        this.pPos[i * 3 + 1] = Math.max(0.05, this.pPos[i * 3 + 1] + this.pVel[i * 3 + 1] * dt);
        this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
        this._dummy.position.set(this.pPos[i * 3], this.pPos[i * 3 + 1], this.pPos[i * 3 + 2]);
        const s = Math.max(0.001, this.pLife[i] * 2.2);
        this._dummy.scale.set(s, s, s);
      } else {
        this._dummy.scale.set(0, 0, 0);
      }
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    if (this.screenState === 'title') {
      // Live world flyover orbit around Guetto Sul & Downtown Skyline
      const angle = this.elapsed * 0.12;
      const focusX = -24;
      const focusZ = 14;
      this.camera.position.set(
        focusX + Math.cos(angle) * 34,
        14 + Math.sin(this.elapsed * 0.25) * 2.5,
        focusZ + Math.sin(angle) * 34,
      );
      this.camera.lookAt(2, 5, -18);
      this.localRig.updatePose('idle', this.elapsed, 0, 1, 1, dt);
      this.graphics.updateEnvironment(this.clockHours, focusX, focusZ, dt, this.world.streetLampMat);
      return;
    }

    if (this.screenState === 'playing') {
      const kbForward =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const kbStrafe =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

      const forward = Math.max(-1, Math.min(1, kbForward + this.mobileInput.moveY));
      const strafe = Math.max(-1, Math.min(1, kbStrafe + this.mobileInput.moveX));

      if (this.inVehicleId) {
        const vehEntry = this.vehicleRigs.get(this.inVehicleId);
        if (vehEntry) {
          const def = VEHICLE_CATALOG[vehEntry.data.modelKey];
          const res = stepVehicleKinematics(
            {
              x: vehEntry.data.x,
              z: vehEntry.data.z,
              rotY: vehEntry.data.rotY,
              speed: vehEntry.speed,
              fuel: vehEntry.data.fuel,
            },
            def,
            forward,
            strafe,
            this.keys.has('Space'),
            dt,
            this.world.colliders,
          );
          vehEntry.data.x = res.state.x;
          vehEntry.data.z = res.state.z;
          vehEntry.data.rotY = res.state.rotY;
          vehEntry.data.fuel = res.state.fuel;
          vehEntry.speed = res.state.speed;
          vehEntry.rig.root.position.set(res.state.x, 0, res.state.z);
          vehEntry.rig.root.rotation.y = res.state.rotY;
          vehEntry.rig.updateDriveVisuals(res.state.speed, strafe, dt, this.clockHours < 6 || this.clockHours > 18);

          if (res.crashed) {
            this.cameraShakeTrauma = 0.65;
            soundSynth.playLand();
            this.spawnParticles(res.state.x, 0.7, res.state.z, 10);
          }

          this.player.x = res.state.x;
          this.player.y = 0;
          this.player.z = res.state.z;
          this.player.rotY = res.state.rotY;
          this.currentAnim = Math.abs(res.state.speed) > 0.6 ? 'drive' : 'drive_idle';

          const seatPos = computeVehicleSeatWorldPos(
            res.state.x,
            res.state.z,
            res.state.rotY,
            vehEntry.rig.driverSeat,
          );
          this.localRig.root.visible = true;
          this.localRig.root.position.set(seatPos.x, seatPos.y, seatPos.z);
          this.localRig.root.rotation.y = res.state.rotY;
          this.localRig.updatePose(this.currentAnim, this.elapsed, Math.abs(res.state.speed), 1, 1, dt, {
            inVehicle: true,
            isDead: this.hp <= 0,
          });
        }
      } else {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
        this.landTimer = Math.max(0, this.landTimer - dt);
        this.standUpTimer = Math.max(0, this.standUpTimer - dt);
        const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobileInput.sprint;
        const crouch = this.keys.has('KeyC') || this.mobileCrouch || this.mobileInput.crouch;

        // Roleplay Hunger & Thirst slow drain
        this.hunger = Math.max(0, this.hunger - dt * (sprint ? 0.075 : 0.018));
        this.thirst = Math.max(0, this.thirst - dt * (sprint ? 0.11 : 0.025));

        const step = stepPlayerKinematics(
          this.player,
          {
            forward,
            strafe,
            sprint,
            crouch,
            jumpBuffered: this.jumpBuffer > 0,
            cameraYaw: this.camYaw,
          },
          dt,
          this.world.colliders,
        );
        this.player = step.state;
        if (step.jumped) {
          this.jumpBuffer = 0;
          this.squashX = 0.86;
          this.squashY = 1.18;
          soundSynth.playJump();
          this.spawnParticles(this.player.x, 0.1, this.player.z, 5);
        }
        if (step.landed) {
          this.landTimer = 0.24;
          this.squashX = 1.2;
          this.squashY = 0.8;
          soundSynth.playLand();
          this.spawnParticles(this.player.x, 0.1, this.player.z, 6);
        }
        if (this.wasCrouching && !crouch) {
          this.standUpTimer = 0.28;
        }
        this.wasCrouching = crouch;

        if (this.hp <= 0) {
          this.currentAnim = 'death';
        } else if (this.emoteTimer > 0) {
          this.emoteTimer -= dt;
          this.currentAnim = this.emoteAnim || 'idle';
          if (this.emoteTimer <= 0) this.emoteAnim = null;
        } else if (!this.player.grounded) {
          this.currentAnim = this.player.vy >= 0 ? 'jump' : 'fall';
        } else if (this.landTimer > 0 && step.speed < 2.2) {
          this.currentAnim = 'land';
        } else if (crouch) {
          this.currentAnim = 'crouch';
        } else if (this.standUpTimer > 0 && step.speed < 1.2) {
          this.currentAnim = 'stand_up';
        } else if (step.speed > 7.0) {
          this.currentAnim = 'sprint';
        } else if (step.speed > 4.2) {
          this.currentAnim = 'run';
        } else if (step.speed > 0.4) {
          this.currentAnim = 'walk';
        } else {
          this.currentAnim = 'idle';
        }

        if (this.player.grounded && step.speed > 0.8) {
          this.footstepTimer -= dt * (sprint ? 1.6 : 1.0);
          if (this.footstepTimer <= 0) {
            this.footstepTimer = 0.36;
            soundSynth.playFootstep(sprint);
          }
        }

        this.localRig.root.position.set(this.player.x, this.player.y, this.player.z);
        this.localRig.root.rotation.y = this.player.rotY;
        this.localRig.updatePose(this.currentAnim, this.elapsed, step.speed, this.squashX, this.squashY, dt, {
          inVehicle: Boolean(this.inVehicleId),
          isDead: this.hp <= 0,
        });
      }

      // Third-person camera with collision pull-in & exponential damping
      const targetDist = clampCameraDistance(this.camDist, Boolean(this.inVehicleId));
      const targetHeight = this.inVehicleId ? 1.9 : 1.65;
      const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
      const dirY = Math.sin(this.camPitch);
      const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

      const clippedDist = raycastCameraDistance(
        this.player.x,
        this.player.y + targetHeight,
        this.player.z,
        dirX,
        dirY,
        dirZ,
        targetDist,
        this.world.colliders,
      );

      const desiredCamX = this.player.x + dirX * clippedDist;
      const desiredCamY = this.player.y + targetHeight + dirY * clippedDist;
      const desiredCamZ = this.player.z + dirZ * clippedDist;

      const camK = 1 - Math.exp(-12 * dt);
      this.camSmoothX += (desiredCamX - this.camSmoothX) * camK;
      this.camSmoothY += (desiredCamY - this.camSmoothY) * camK;
      this.camSmoothZ += (desiredCamZ - this.camSmoothZ) * camK;

      const shake = this.cameraShakeTrauma * this.cameraShakeTrauma * 0.25;
      this.camera.position.set(
        this.camSmoothX + (Math.random() - 0.5) * shake,
        Math.max(0.8, this.camSmoothY + (Math.random() - 0.5) * shake),
        this.camSmoothZ,
      );
      this._camTarget.set(this.player.x, this.player.y + targetHeight * 0.85, this.player.z);
      this.camera.lookAt(this._camTarget);
    }

    // Interpolate remote players
    for (const entry of this.remoteRigs.values()) {
      const k = 1 - Math.exp(-8 * dt);
      const prevX = entry.rig.root.position.x;
      const prevZ = entry.rig.root.position.z;
      const remoteVeh = entry.state.inVehicleId ? this.vehicleRigs.get(entry.state.inVehicleId) : null;
      if (remoteVeh) {
        const seatPos = computeVehicleSeatWorldPos(
          entry.targetX,
          entry.targetZ,
          entry.targetRot,
          remoteVeh.rig.driverSeat,
        );
        entry.rig.root.position.x += (seatPos.x - entry.rig.root.position.x) * k;
        entry.rig.root.position.y = seatPos.y;
        entry.rig.root.position.z += (seatPos.z - entry.rig.root.position.z) * k;
      } else {
        entry.rig.root.position.x += (entry.targetX - entry.rig.root.position.x) * k;
        entry.rig.root.position.y = entry.state.y ?? 0;
        entry.rig.root.position.z += (entry.targetZ - entry.rig.root.position.z) * k;
      }
      entry.rig.root.rotation.y += (entry.targetRot - entry.rig.root.rotation.y) * k;
      const moveSpeed = Math.hypot(entry.rig.root.position.x - prevX, entry.rig.root.position.z - prevZ) / Math.max(0.001, dt);
      entry.rig.updatePose(entry.state.anim, this.elapsed, moveSpeed, 1, 1, dt, {
        inVehicle: Boolean(entry.state.inVehicleId),
        overrideClipId: entry.state.animClipId,
        overrideSpeed: entry.state.animSpeed,
      });
    }

    this.graphics.updateEnvironment(this.clockHours, this.player.x, this.player.z, dt, this.world.streetLampMat);

    // HTTP Polling Multiplayer Sync (~2Hz)
    if (this.token && nowMs - this.lastSyncAt > 550) {
      this.lastSyncAt = nowMs;
      this.pollServerSync();
    }

    // Throttled HUD snapshot emission (~10Hz)
    if (nowMs - this.lastHudAt > 100) {
      this.lastHudAt = nowMs;
      this.emitHudSnapshot();
    }
  }

  private async pollServerSync(): Promise<void> {
    try {
      const clipDesc = this.localRig.getAnimationManager()?.getCurrentClipDescriptor();
      const resp = await this.transport.syncPlayer(this.token, {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        rotY: this.player.rotY,
        anim: this.currentAnim,
        animClipId: clipDesc?.animClipId,
        animSpeed: clipDesc?.animSpeed,
        inVehicleId: this.inVehicleId,
        hp: this.hp,
        hunger: Math.round(this.hunger),
        thirst: Math.round(this.thirst),
      });

      const activeIds = new Set(resp.players.map((p) => p.id));
      for (const [id, entry] of this.remoteRigs.entries()) {
        if (!activeIds.has(id)) {
          this.scene.remove(entry.rig.root);
          this.remoteRigs.delete(id);
        }
      }

      for (const p of resp.players) {
        const existing = this.remoteRigs.get(p.id);
        if (existing) {
          existing.targetX = p.x;
          existing.targetZ = p.z;
          existing.targetRot = p.rotY;
          existing.state = p;
        } else {
          const rig = createCharacterRig(p.appearance, this.textures.contactShadow);
          rig.root.position.set(p.x, p.y, p.z);
          rig.root.rotation.y = p.rotY;
          this.scene.add(rig.root);
          this.remoteRigs.set(p.id, { rig, state: p, targetX: p.x, targetZ: p.z, targetRot: p.rotY });
        }
      }
      this.callbacks.onRemotePlayersUpdate(resp.players);
    } catch {
      // Transient polling errors are ignored safely
    }
  }

  private emitHudSnapshot(): void {
    const activeVeh = this.inVehicleId ? this.vehicleRigs.get(this.inVehicleId) : null;
    const speedKmh = activeVeh
      ? Math.round(Math.abs(activeVeh.speed) * 3.6)
      : Math.round(Math.hypot(this.player.vx, this.player.vz) * 3.6);

    let interactPrompt: string | null = null;
    let interactActionType: HudSnapshot['interactActionType'] = null;
    let interactRefId: string | null = null;

    if (this.inVehicleId) {
      interactPrompt = '[E] Sair do veículo';
      interactActionType = 'vehicle';
      interactRefId = this.inVehicleId;
    } else if (
      this.activeMission &&
      Math.hypot(this.activeMission.targetX - this.player.x, this.activeMission.targetZ - this.player.z) < 5.5
    ) {
      interactPrompt =
        this.activeMission.stage === 'pickup'
          ? '[E] Coletar carga do trabalho'
          : `[E] Concluir serviço (+$${this.activeMission.rewardCash})`;
      interactActionType = 'job_point';
      interactRefId = this.activeMission.jobId;
    } else {
      // Nearest vehicle check
      for (const [id, entry] of this.vehicleRigs.entries()) {
        if (Math.hypot(entry.data.x - this.player.x, entry.data.z - this.player.z) < 4.2) {
          interactPrompt = `[E] Entrar em ${entry.data.name}`;
          interactActionType = 'vehicle';
          interactRefId = id;
          break;
        }
      }
      if (!interactPrompt) {
        const nz = this.findNearestZone();
        if (nz) {
          interactPrompt = `[E] ${nz.label}`;
          interactActionType = nz.kind;
          interactRefId = nz.refId ?? nz.id;
        }
      }
    }

    const timeString = formatInGameClock(this.clockHours);
    const nowDate = new Date();
    const dd = String(nowDate.getDate()).padStart(2, '0');
    const mm = String(nowDate.getMonth() + 1).padStart(2, '0');

    this.callbacks.onHudUpdate({
      hp: this.hp,
      maxHp: this.maxHp,
      stamina: Math.round(this.player.stamina),
      hunger: Math.round(this.hunger),
      thirst: Math.round(this.thirst),
      playerId: this.playerId,
      cash: Math.round(this.cash),
      bankBalance: Math.round(this.bankBalance),
      district: getDistrictName(this.player.x, this.player.z),
      timeString,
      dateTimeString: `${dd}/${mm} · ${timeString}`,
      speedKmh,
      inVehicleName: activeVeh ? activeVeh.data.name : null,
      vehicleFuel: activeVeh ? Math.round(activeVeh.data.fuel) : 0,
      vehicleMaxFuel: activeVeh ? activeVeh.data.maxFuel : 100,
      interactPrompt,
      interactActionType,
      interactRefId,
      onlineCount: this.remoteRigs.size + 1,
      playerX: this.player.x,
      playerZ: this.player.z,
      playerRotY: this.player.rotY,
      activeMission: this.activeMission,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupEvents();
    this.textures.dispose();
    this.graphics.dispose();
    if (this.graphics.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.graphics.renderer.domElement);
    }
  }
}
