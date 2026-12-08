import * as THREE from 'three';
import type { AnimationState } from '../../shared/types';
import {
  normalizeJsonIfpPackage,
  parseIfpBinary,
  type IfpActionMappingSpec,
  type IfpAnimationClipData,
  type IfpManifest,
  type ParsedIfpPackage,
} from './ifpParser';
import {
  buildThreeAnimationClip,
  type IfpCompatibilityReport,
} from './boneRetargeter';
import type { LoadedGltfRig } from '../loaders/gltfPipeline';

export interface ActiveClipDiagnostics {
  sourceLabel: string;
  clipName: string;
  actionState: AnimationState | 'custom';
  duration: number;
  speed: number;
  paused: boolean;
  loop: boolean;
  report: IfpCompatibilityReport | null;
}

const DEFAULT_FALLBACK_MAPPINGS: Record<AnimationState, IfpActionMappingSpec> = {
  idle: { pack: 'ped', clip: 'IDLE_stance', femaleClip: 'woman_idlestance', loop: true },
  walk: { pack: 'ped', clip: 'WALK_player', femaleClip: 'WOMAN_walknorm', loop: true },
  walk_backward: { pack: 'ped', clip: 'FightSh_BWD', loop: true },
  run: { pack: 'ped', clip: 'run_player', femaleClip: 'woman_run', loop: true },
  sprint: { pack: 'ped', clip: 'sprint_civi', loop: true },
  jump: { pack: 'ped', clip: 'JUMP_launch', loop: false },
  fall: { pack: 'ped', clip: 'FALL_fall', loop: true },
  land: { pack: 'ped', clip: 'FALL_land', loop: false },
  punch: { pack: 'ped', clip: 'FightA_1', loop: false },
  kick: { pack: 'ped', clip: 'FightA_M', loop: false },
  block: { pack: 'ped', clip: 'FightA_block', loop: true },
  hit: { pack: 'ped', clip: 'HitA_1', loop: false },
  hurt: { pack: 'ped', clip: 'DAM_stomach_frmFT', loop: false },
  death: { pack: 'ped', clip: 'KO_shot_front', loop: false },
  talk: { pack: 'ped', clip: 'IDLE_chat', loop: true },
  wave: { pack: 'on_lookers', clip: 'wave_loop', loop: true },
  point: { pack: 'on_lookers', clip: 'point_loop', loop: true },
  sit: { pack: 'ped', clip: 'SEAT_idle', loop: true },
  crouch: { pack: 'ped', clip: 'WEAPON_crouch', loop: true },
  stand_up: { pack: 'ped', clip: 'getup', loop: false },
  enter_vehicle: { pack: 'ped', clip: 'CAR_getin_LHS', loop: false },
  exit_vehicle: { pack: 'ped', clip: 'CAR_getout_LHS', loop: false },
  drive: { pack: 'ped', clip: 'Drive_L', loop: true },
  drive_idle: { pack: 'ped', clip: 'CAR_sit', loop: true },
  driving: { pack: 'ped', clip: 'Drive_L', loop: true },
};

const COMBAT_STATES = new Set<AnimationState>(['punch', 'kick', 'block', 'hit', 'hurt']);
const VEHICLE_STATES = new Set<AnimationState>(['drive', 'drive_idle', 'driving', 'enter_vehicle', 'exit_vehicle']);

/**
 * Pure animation transition guard: enforces priority & prevents incompatible animations
 * (e.g., no punching/kicking while inside a vehicle or dead; death locks until stand_up/respawn).
 */
export function canTransitionAnimation(
  currentState: AnimationState,
  nextState: AnimationState,
  options: { inVehicle?: boolean; isDead?: boolean } = {},
): boolean {
  if (options.isDead || currentState === 'death') {
    return nextState === 'death' || nextState === 'stand_up' || nextState === 'idle';
  }
  if (options.inVehicle) {
    if (COMBAT_STATES.has(nextState)) return false;
    return VEHICLE_STATES.has(nextState) || nextState === 'sit' || nextState === 'idle';
  }
  return true;
}

/**
 * Shared singleton IFP manifest, pack cache & parsed clip registry across local and remote players.
 */
class SharedIfpLibrary {
  private manifestPromise: Promise<IfpManifest | null> | null = null;
  private manifest: IfpManifest | null = null;
  private coreLoadPromise: Promise<void> | null = null;
  private packPromises = new Map<string, Promise<ParsedIfpPackage | null>>();
  private packages = new Map<string, ParsedIfpPackage>();
  private coreAnims = new Map<string, IfpAnimationClipData>(); // key = `${packId}:${clipName}`
  private customPackages = new Map<string, ParsedIfpPackage>();

  public async ensureManifest(): Promise<IfpManifest | null> {
    if (this.manifest) return this.manifest;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch('/assets/anims/manifest.json')
        .then(async (res) => {
          if (!res.ok) return null;
          const m = (await res.json()) as IfpManifest;
          this.manifest = m;
          return m;
        })
        .catch(() => null);
    }
    return this.manifestPromise;
  }

  public async ensureCoreBundle(): Promise<void> {
    if (this.coreAnims.size > 0) return;
    if (!this.coreLoadPromise) {
      this.coreLoadPromise = (async () => {
        const m = await this.ensureManifest();
        const url = m?.coreBundleUrl || '/assets/anims/core_gameplay.json';
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const pkg = normalizeJsonIfpPackage(await res.json());
          for (const anim of pkg.animations) {
            const packKey = anim.sourcePack || 'ped';
            this.coreAnims.set(`${packKey}:${anim.name}`, anim);
          }
        } catch {
          // Graceful fallback if core bundle unavailable
        }
      })();
    }
    return this.coreLoadPromise;
  }

  public async loadPack(packId: string): Promise<ParsedIfpPackage | null> {
    const cleanId = packId.toLowerCase();
    if (this.customPackages.has(cleanId)) {
      return this.customPackages.get(cleanId)!;
    }
    if (this.packages.has(cleanId)) {
      return this.packages.get(cleanId)!;
    }
    if (!this.packPromises.has(cleanId)) {
      const promise = (async () => {
        try {
          const res = await fetch(`/assets/anims/${cleanId}.json`);
          if (!res.ok) return null;
          const pkg = normalizeJsonIfpPackage(await res.json());
          this.packages.set(cleanId, pkg);
          return pkg;
        } catch {
          return null;
        }
      })();
      this.packPromises.set(cleanId, promise);
    }
    return this.packPromises.get(cleanId)!;
  }

  public registerBinaryIfp(buffer: ArrayBuffer, fileName: string): ParsedIfpPackage {
    const pkg = parseIfpBinary(buffer, fileName);
    const id = `custom:${pkg.packId}`;
    pkg.packId = id;
    this.customPackages.set(id, pkg);
    return pkg;
  }

  public getActionSpec(state: AnimationState): IfpActionMappingSpec {
    const fromManifest = this.manifest?.actionMappings?.[state];
    return fromManifest || DEFAULT_FALLBACK_MAPPINGS[state] || DEFAULT_FALLBACK_MAPPINGS.idle;
  }

  public findAnimation(packId: string, clipName: string): IfpAnimationClipData | null {
    const custom = this.customPackages.get(packId) || this.packages.get(packId);
    if (custom) {
      const exact = custom.animations.find((a) => a.name === clipName);
      if (exact) return exact;
      const ci = custom.animations.find((a) => a.name.toLowerCase() === clipName.toLowerCase());
      if (ci) return ci;
    }
    const coreKey = `${packId}:${clipName}`;
    if (this.coreAnims.has(coreKey)) {
      return this.coreAnims.get(coreKey)!;
    }
    return null;
  }

  public getNeutralIdleAnim(): IfpAnimationClipData | null {
    return this.findAnimation('ped', 'IDLE_stance');
  }
}

export const sharedIfpLibrary = new SharedIfpLibrary();

export interface BuiltActionEntry {
  clip: THREE.AnimationClip;
  action: THREE.AnimationAction;
  report: IfpCompatibilityReport;
  sourceLabel: string;
}

/**
 * Per-character AnimationManager built atop Three.js AnimationMixer.
 * Caches retargeted AnimationClips on the rig, manages smooth crossFade transitions,
 * speed multipliers, and Dev Animation Tester override controls.
 */
export class CharacterAnimationManager {
  private rig: LoadedGltfRig;
  private modelId: string;
  private gender: 'female' | 'male';
  private clipCache = new Map<string, BuiltActionEntry>(); // cacheKey = `${packId}:${clipName}:${rootMotion?1:0}`
  private currentState: AnimationState = 'idle';
  private activeEntry: BuiltActionEntry | null = null;
  private activeSpeed = 1.0;
  private paused = false;
  private ready = false;
  private devOverride: {
    packId: string;
    clipName: string;
    speed: number;
    loop: boolean;
    preserveRootMotion: boolean;
  } | null = null;
  private skeletonHelper: THREE.SkeletonHelper | null = null;

  constructor(rig: LoadedGltfRig, modelId: string, gender: 'female' | 'male') {
    this.rig = rig;
    this.modelId = modelId;
    this.gender = gender;
    void this.warmupCore();
  }

  private async warmupCore(): Promise<void> {
    await sharedIfpLibrary.ensureCoreBundle();
    this.ready = true;
    // Immediately queue current animation cleanly
    this.update(0, this.currentState, 0);
  }

  public isReady(): boolean {
    return this.ready;
  }

  public setSkeletonVisualizer(visible: boolean, sceneParent?: THREE.Object3D): void {
    if (visible) {
      if (!this.skeletonHelper) {
        this.rig.root.updateMatrixWorld(true);
        this.skeletonHelper = new THREE.SkeletonHelper(this.rig.root);
        const mat = this.skeletonHelper.material as THREE.LineBasicMaterial;
        mat.depthTest = false;
        mat.transparent = true;
        mat.opacity = 0.95;
        this.skeletonHelper.renderOrder = 999;
        let sceneRoot: THREE.Object3D = sceneParent || this.rig.root.parent || this.rig.root;
        while (sceneRoot.parent) {
          sceneRoot = sceneRoot.parent;
        }
        sceneRoot.add(this.skeletonHelper);
      }
      this.skeletonHelper.visible = true;
    } else if (this.skeletonHelper) {
      this.skeletonHelper.visible = false;
    }
  }

  public getDiagnostics(): ActiveClipDiagnostics | null {
    if (!this.activeEntry) return null;
    return {
      sourceLabel: this.activeEntry.sourceLabel,
      clipName: this.activeEntry.clip.name,
      actionState: this.devOverride ? 'custom' : this.currentState,
      duration: this.activeEntry.clip.duration,
      speed: this.activeSpeed,
      paused: this.paused,
      loop: this.activeEntry.action.loop === THREE.LoopRepeat,
      report: this.activeEntry.report,
    };
  }

  public getCurrentClipDescriptor(): { animClipId: string; animSpeed: number } {
    const clipId = this.devOverride
      ? `${this.devOverride.packId}:${this.devOverride.clipName}`
      : this.activeEntry?.sourceLabel || '';
    return {
      animClipId: clipId,
      animSpeed: Number(this.activeSpeed.toFixed(2)),
    };
  }

  public async playCustomClip(
    packId: string,
    clipName: string,
    options: { speed?: number; loop?: boolean; preserveRootMotion?: boolean } = {},
  ): Promise<IfpCompatibilityReport | null> {
    await sharedIfpLibrary.ensureCoreBundle();
    await sharedIfpLibrary.loadPack(packId);
    const speed = options.speed ?? 1.0;
    const loop = options.loop ?? true;
    const preserveRootMotion = options.preserveRootMotion ?? false;
    this.devOverride = { packId, clipName, speed, loop, preserveRootMotion };
    this.paused = false;

    const entry = this.getOrBuildEntry(packId, clipName, preserveRootMotion);
    if (!entry) return null;
    this.activateEntry(entry, { speed, loop, fadeSec: 0.14, forceRestart: true });
    return entry.report;
  }

  public clearCustomClip(): void {
    this.devOverride = null;
    this.paused = false;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setSpeed(speed: number): void {
    this.activeSpeed = Math.max(0.1, Math.min(3.0, speed));
    if (this.devOverride) this.devOverride.speed = this.activeSpeed;
    if (this.activeEntry) {
      this.activeEntry.action.setEffectiveTimeScale(this.activeSpeed);
    }
  }

  public restartActiveClip(): void {
    if (!this.activeEntry) return;
    this.activeEntry.action.reset().play();
    this.activeEntry.action.setEffectiveTimeScale(this.activeSpeed);
  }

  private getOrBuildEntry(
    packId: string,
    clipName: string,
    preserveRootMotion = false,
  ): BuiltActionEntry | null {
    const cacheKey = `${this.modelId}:${packId}:${clipName}:${preserveRootMotion ? 1 : 0}`;
    if (this.clipCache.has(cacheKey)) {
      return this.clipCache.get(cacheKey)!;
    }
    const animData = sharedIfpLibrary.findAnimation(packId, clipName);
    if (!animData) {
      // Trigger lazy background load if not custom
      if (!packId.startsWith('custom:')) {
        void sharedIfpLibrary.loadPack(packId);
      }
      return null;
    }

    const neutralIdle = animData.name !== 'IDLE_stance' ? sharedIfpLibrary.getNeutralIdleAnim() : null;
    const { clip, report } = buildThreeAnimationClip(animData, this.rig, {
      preserveHorizontalRootMotion: preserveRootMotion,
      neutralFallbackAnim: neutralIdle,
    });
    const action = this.rig.mixer.clipAction(clip);
    const entry: BuiltActionEntry = {
      clip,
      action,
      report,
      sourceLabel: `${packId}:${animData.name}`,
    };
    this.clipCache.set(cacheKey, entry);
    return entry;
  }

  private activateEntry(
    entry: BuiltActionEntry,
    opts: { speed: number; loop: boolean; fadeSec: number; forceRestart?: boolean },
  ): void {
    this.activeSpeed = opts.speed;
    entry.action.setLoop(opts.loop ? THREE.LoopRepeat : THREE.LoopOnce, opts.loop ? Infinity : 1);
    entry.action.clampWhenFinished = !opts.loop;
    entry.action.setEffectiveTimeScale(opts.speed);
    entry.action.setEffectiveWeight(1);

    if (this.activeEntry && this.activeEntry.action === entry.action) {
      if (opts.forceRestart) {
        entry.action.reset().play();
      }
      return;
    }

    entry.action.enabled = true;
    entry.action.reset().play();
    if (this.activeEntry && this.activeEntry.action !== entry.action) {
      if (opts.fadeSec <= 0) {
        this.activeEntry.action.stop();
        entry.action.setEffectiveWeight(1);
      } else {
        this.activeEntry.action.crossFadeTo(entry.action, opts.fadeSec, true);
      }
    }
    this.activeEntry = entry;
    if (opts.fadeSec <= 0) {
      this.rig.mixer.update(0);
    }
  }

  /**
   * Advances AnimationMixer and plays the mapped IFP animation for `state` (or remote `animClipId`).
   * Returns true if an IFP AnimationClip drove the rig, or false while still booting.
   */
  public update(
    dt: number,
    state: AnimationState,
    moveSpeed: number,
    options: {
      inVehicle?: boolean;
      isDead?: boolean;
      overrideClipId?: string;
      overrideSpeed?: number;
    } = {},
  ): boolean {
    if (!this.paused && dt > 0) {
      this.rig.mixer.update(dt);
    }
    if (!this.ready) return false;

    if (this.devOverride && this.activeEntry) {
      return true;
    }

    const prevState = this.currentState;
    let nextState = state;
    if (!canTransitionAnimation(this.currentState, nextState, options)) {
      nextState = this.currentState;
    }
    this.currentState = nextState;

    let packId: string;
    let clipName: string;
    let loop: boolean;
    let speedScale = options.overrideSpeed ?? 1.0;

    if (options.overrideClipId && options.overrideClipId.includes(':')) {
      const [p, c] = options.overrideClipId.split(':', 2);
      packId = p;
      clipName = c;
      const spec = sharedIfpLibrary.getActionSpec(nextState);
      loop = spec.loop;
    } else {
      const spec = sharedIfpLibrary.getActionSpec(nextState);
      packId = spec.pack;
      clipName = this.gender === 'female' && spec.femaleClip ? spec.femaleClip : spec.clip;
      loop = spec.loop;
    }

    // Dynamic playback speed adjustment synchronized with physical movement velocity
    if (!options.overrideSpeed) {
      if (nextState === 'walk' || nextState === 'walk_backward') {
        speedScale = Math.max(0.75, Math.min(1.45, moveSpeed / 4.2 || 1.0));
      } else if (nextState === 'run') {
        speedScale = Math.max(0.85, Math.min(1.4, moveSpeed / 5.4 || 1.0));
      } else if (nextState === 'sprint') {
        speedScale = Math.max(0.95, Math.min(1.45, moveSpeed / 8.2 || 1.08));
      }
    }

    const entry =
      this.getOrBuildEntry(packId, clipName, false) ||
      this.getOrBuildEntry('ped', 'IDLE_stance', false);

    if (!entry) return false;

    const vehicleSwitch = VEHICLE_STATES.has(prevState) !== VEHICLE_STATES.has(nextState);
    const fadeSec = vehicleSwitch
      ? 0
      : nextState === 'punch' || nextState === 'kick' || nextState === 'hit' || nextState === 'jump'
        ? 0.09
        : 0.16;

    this.activateEntry(entry, { speed: speedScale, loop, fadeSec });
    return true;
  }

  public dispose(): void {
    if (this.skeletonHelper && this.skeletonHelper.parent) {
      this.skeletonHelper.parent.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
    }
    this.rig.mixer.stopAllAction();
    this.clipCache.clear();
  }
}
