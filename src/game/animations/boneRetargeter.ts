import * as THREE from 'three';
import type { IfpAnimationClipData, IfpBoneTrack } from './ifpParser';
import type { LoadedGltfRig } from '../loaders/gltfPipeline';

/**
 * Canonical GTA San Andreas RenderWare Z-up -> glTF Y-up (+Z forward, +X left) root orientation.
 * Verified via forward kinematics on both girl_casual_01.glb and man_casual_02.glb.
 */
export const Q_SA_TO_GLTF = new THREE.Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0);

/**
 * Standard GTA San Andreas HAnim Bone ID -> normalized glTF skeleton bone key map.
 */
export const GTA_SA_BONE_ID_TO_KEY: Record<number, string[]> = {
  0: ['root', 'normal'],
  1: ['pelvis'],
  2: ['spine', 'spine 1'],
  3: ['spine1', 'spine 2'],
  4: ['neck'],
  5: ['head'],
  6: ['l brow'],
  7: ['r brow'],
  8: ['jaw'],
  21: ['bip01 r clavicle', 'r clavicle'],
  22: ['r upperarm'],
  23: ['r forearm'],
  24: ['r hand'],
  25: ['r finger'],
  26: ['r finger01'],
  31: ['bip01 l clavicle', 'l clavicle'],
  32: ['l upperarm'],
  33: ['l forearm'],
  34: ['l hand'],
  35: ['l finger'],
  36: ['l finger01'],
  41: ['l thigh'],
  42: ['l calf'],
  43: ['l foot'],
  44: ['l toe0'],
  51: ['r thigh'],
  52: ['r calf'],
  53: ['r foot'],
  54: ['r toe0'],
  201: ['belly'],
  301: ['r breast'],
  302: ['l breast'],
};

const ALIAS_NAME_MAP: Record<string, string> = {
  normal: 'root',
  'spine 1': 'spine',
  'spine 2': 'spine1',
  'bip01 l upperarm': 'l upperarm',
  'bip01 r upperarm': 'r upperarm',
  'bip01 l forearm': 'l forearm',
  'bip01 r forearm': 'r forearm',
  'bip01 l thigh': 'l thigh',
  'bip01 r thigh': 'r thigh',
  'bip01 l calf': 'l calf',
  'bip01 r calf': 'r calf',
  'bip01 l foot': 'l foot',
  'bip01 r foot': 'r foot',
  'normal l thigh': 'l thigh',
  'normal l calf': 'l calf',
  'normal l foot': 'l foot',
  'normal l toe0': 'l toe0',
  'normal r thigh': 'r thigh',
  'normal r calf': 'r calf',
  'normal r foot': 'r foot',
  'normal r toe0': 'r toe0',
};

export function normalizeBoneName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/^normal\s+/i, '')
    .replace(/[\s_]+/g, ' ');
  return ALIAS_NAME_MAP[cleaned] || cleaned;
}

export function resolveTargetBoneName(
  track: Pick<IfpBoneTrack, 'boneId' | 'name'>,
  availableBoneKeys: Record<string, THREE.Bone>,
): THREE.Bone | null {
  const candidatesById = GTA_SA_BONE_ID_TO_KEY[track.boneId];
  if (candidatesById) {
    for (const key of candidatesById) {
      if (availableBoneKeys[key]) return availableBoneKeys[key];
    }
  }
  const normalized = normalizeBoneName(track.name);
  if (availableBoneKeys[normalized]) {
    return availableBoneKeys[normalized];
  }
  return null;
}

export interface IfpCompatibilityReport {
  clipName: string;
  compatible: boolean;
  totalClipBones: number;
  matchedBones: string[];
  missingInRig: Array<{ boneId: number; name: string }>;
  untrackedRigBones: string[];
  hasRootTrack: boolean;
  isPartialUpperBody: boolean;
  duration: number;
  warnings: string[];
  errors: string[];
}

export function analyzeIfpRigCompatibility(
  anim: IfpAnimationClipData,
  rig: Pick<LoadedGltfRig, 'bones'>,
): IfpCompatibilityReport {
  const matchedBones: string[] = [];
  const missingInRig: Array<{ boneId: number; name: string }> = [];
  const coveredBoneKeys = new Set<string>();
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!anim || anim.bones.length === 0) {
    errors.push('A animação não possui blocos de ossos (bones) válidos.');
  }

  let hasRootTrack = false;
  let hasLegTrack = false;

  for (const track of anim.bones) {
    const resolved = resolveTargetBoneName(track, rig.bones);
    if (resolved) {
      matchedBones.push(resolved.name);
      const normKey = normalizeBoneName(resolved.name);
      coveredBoneKeys.add(normKey);
      if (track.boneId === 0 || normKey === 'root') hasRootTrack = true;
      if (track.boneId === 41 || track.boneId === 51 || normKey.includes('thigh')) hasLegTrack = true;
      if (track.times.length === 0) {
        warnings.push(`Osso "${track.name}" (ID ${track.boneId}) não possui keyframes.`);
      }
    } else {
      missingInRig.push({ boneId: track.boneId, name: track.name });
      // Nub bones (303..307) are optional end tips in GTA SA and not required in rigged GLBs
      if (track.boneId < 303 || track.boneId > 307) {
        warnings.push(`Osso "${track.name}" (ID ${track.boneId}) ausente no esqueleto do modelo.`);
      }
    }
  }

  const untrackedRigBones: string[] = [];
  for (const [k, bone] of Object.entries(rig.bones)) {
    if (!coveredBoneKeys.has(k)) {
      untrackedRigBones.push(bone.name);
    }
  }

  if (matchedBones.length === 0) {
    errors.push('Nenhum osso da animação IFP é compatível com o esqueleto deste personagem.');
  }

  const isPartialUpperBody = !hasLegTrack && matchedBones.length > 0 && matchedBones.length < 22;
  if (isPartialUpperBody) {
    warnings.push('Animação parcial de tronco/braços: pernas estabilizadas pela postura base.');
  }

  return {
    clipName: anim.name,
    compatible: errors.length === 0 && matchedBones.length > 0,
    totalClipBones: anim.bones.length,
    matchedBones,
    missingInRig,
    untrackedRigBones,
    hasRootTrack,
    isPartialUpperBody,
    duration: anim.duration,
    warnings,
    errors,
  };
}

export interface BuildClipOptions {
  /**
   * When false (default during gameplay), strips horizontal (X/Z) forward locomotion drift
   * on the Root bone so the player stays anchored inside the collision capsule, while
   * keeping vertical bounce/crouch height (IFP Z -> glTF Y) and stationary seat offsets.
   */
  preserveHorizontalRootMotion?: boolean;
  /**
   * Neutral standing pose clip (e.g. IDLE_stance) used to stabilize untracked lower-body
   * bones when playing partial upper-body animations like Hi_JYC or IDLE_chat.
   */
  neutralFallbackAnim?: IfpAnimationClipData | null;
}

const _qParentWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qIfp = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();
const _vPos = new THREE.Vector3();

/**
 * Retarget a parsed GTA SA IFP animation onto a rigged glTF/GLB skeleton,
 * converting coordinates from RenderWare Z-up into glTF Y-up while preserving
 * each model's bone proportions (`girl_casual_01.glb` & `man_casual_02.glb`).
 */
export function buildThreeAnimationClip(
  anim: IfpAnimationClipData,
  rig: LoadedGltfRig,
  options: BuildClipOptions = {},
): { clip: THREE.AnimationClip; report: IfpCompatibilityReport } {
  const report = analyzeIfpRigCompatibility(anim, rig);
  const tracks: THREE.KeyframeTrack[] = [];
  const usedBoneNames = new Set<string>();

  // Parent world quaternion of the Root bone's parent (e.g. ClumpRoot) inside the character rig
  const rootBone = rig.bones['root'];
  const rootParentRestWorld = new THREE.Quaternion();
  if (rootBone && rootBone.parent) {
    const rootRestState = rig.restBones['root'];
    if (rootRestState) {
      rootParentRestWorld.copy(rootRestState.parentWorldRestQuat);
    } else {
      rootBone.parent.getWorldQuaternion(_qParentWorld);
      rootParentRestWorld.copy(_qParentWorld);
    }
  } else {
    rootParentRestWorld.identity();
  }
  _qParentInv.copy(rootParentRestWorld).invert();

  const effectiveDuration = Math.max(0.05, anim.duration);

  const pushBoneTracks = (boneTrack: IfpBoneTrack, isFallbackFrame = false) => {
    const targetBone = resolveTargetBoneName(boneTrack, rig.bones);
    if (!targetBone || boneTrack.times.length === 0) return;
    if (usedBoneNames.has(targetBone.name)) return;
    usedBoneNames.add(targetBone.name);

    const normKey = normalizeBoneName(targetBone.name);
    const isRoot = boneTrack.boneId === 0 || normKey === 'root';

    const times = [...boneTrack.times];
    const quats: number[] = [];

    for (let i = 0; i < boneTrack.times.length; i++) {
      const qi = i * 4;
      _qIfp.set(
        boneTrack.quats[qi],
        boneTrack.quats[qi + 1],
        boneTrack.quats[qi + 2],
        boneTrack.quats[qi + 3],
      );
      if (_qIfp.lengthSq() > 1e-8) {
        _qIfp.normalize();
      } else {
        _qIfp.identity();
      }

      if (isRoot) {
        // q_root_target = inv(q_clumpRoot) * Q_SA_TO_GLTF * q_ifp_root
        _qOut.copy(_qParentInv).multiply(Q_SA_TO_GLTF).multiply(_qIfp).normalize();
      } else {
        _qOut.copy(_qIfp);
      }

      // Enforce shortest-path quaternion continuity across consecutive keyframes
      if (i > 0) {
        const prevOffset = (i - 1) * 4;
        const dot =
          quats[prevOffset] * _qOut.x +
          quats[prevOffset + 1] * _qOut.y +
          quats[prevOffset + 2] * _qOut.z +
          quats[prevOffset + 3] * _qOut.w;
        if (dot < 0) {
          _qOut.set(-_qOut.x, -_qOut.y, -_qOut.z, -_qOut.w);
        }
      }

      quats.push(_qOut.x, _qOut.y, _qOut.z, _qOut.w);
    }

    // Ensure non-zero duration clip when an IFP block has 1 frame (or single pose fallback)
    if (times.length === 1 || isFallbackFrame) {
      const tEnd = isFallbackFrame ? effectiveDuration : Math.max(0.05, times[0] + 0.05);
      times.splice(1);
      quats.splice(4);
      times.push(tEnd);
      quats.push(quats[0], quats[1], quats[2], quats[3]);
    }

    tracks.push(new THREE.QuaternionKeyframeTrack(`${targetBone.name}.quaternion`, times, quats));

    // Only apply translations on Root bone so child bone lengths keep the target model proportions!
    if (isRoot && boneTrack.trans && boneTrack.trans.length >= 3) {
      const restState = rig.restBones[normKey];
      const basePos = restState ? restState.restPos : targetBone.position;
      const tCount = isFallbackFrame ? 2 : boneTrack.times.length;
      const firstTx = boneTrack.trans[0];
      const firstTy = boneTrack.trans[1];
      const lastTy = boneTrack.trans[(boneTrack.times.length - 1) * 3 + 1] ?? firstTy;
      const hasWalkDrift = Math.abs(lastTy - firstTy) > 0.25;

      const positions: number[] = [];
      for (let i = 0; i < (isFallbackFrame ? 1 : boneTrack.times.length); i++) {
        const ti = i * 3;
        let ax = boneTrack.trans[ti];
        let ay = boneTrack.trans[ti + 1];
        const az = boneTrack.trans[ti + 2];

        if (!options.preserveHorizontalRootMotion) {
          // Strip horizontal running/walking displacement while keeping crouch/sit Z and stationary seat offset
          if (hasWalkDrift) {
            ax = 0;
            ay = 0;
          } else {
            ax = Math.abs(firstTx) < 0.08 ? 0 : ax;
          }
        }

        _vPos.set(ax, ay, az).applyQuaternion(Q_SA_TO_GLTF).applyQuaternion(_qParentInv);
        positions.push(basePos.x + _vPos.x, basePos.y + _vPos.y, basePos.z + _vPos.z);
      }
      if (times.length === 2 && positions.length === 3) {
        positions.push(positions[0], positions[1], positions[2]);
      } else if (times.length === 2 && tCount === 2 && positions.length === 6) {
        // already 2 entries
      }
      if (positions.length === times.length * 3) {
        tracks.push(new THREE.VectorKeyframeTrack(`${targetBone.name}.position`, times, positions));
      }
    }
  };

  for (const track of anim.bones) {
    pushBoneTracks(track, false);
  }

  // If animation is partial (e.g., upper-body chat/wave/kick) and we have neutral IDLE_stance,
  // fill missing skeleton bones from frame 0 of neutral pose so legs/arms never snap to T-pose!
  if (options.neutralFallbackAnim && report.untrackedRigBones.length > 0) {
    for (const fallbackTrack of options.neutralFallbackAnim.bones) {
      const targetBone = resolveTargetBoneName(fallbackTrack, rig.bones);
      if (!targetBone || usedBoneNames.has(targetBone.name)) continue;
      if (fallbackTrack.times.length === 0) continue;
      const singleFrame: IfpBoneTrack = {
        ...fallbackTrack,
        times: [0],
        quats: fallbackTrack.quats.slice(0, 4),
        trans: fallbackTrack.trans ? fallbackTrack.trans.slice(0, 3) : undefined,
      };
      pushBoneTracks(singleFrame, true);
    }
  }

  const clip = new THREE.AnimationClip(anim.name, effectiveDuration, tracks);
  return { clip, report };
}
