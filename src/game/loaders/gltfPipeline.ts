import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AnimationState } from '../../shared/types';

export const SAN_ANDREAS_ANIM_CLIPS: AnimationState[] = [
  'idle',
  'walk',
  'run',
  'sprint',
  'jump',
  'fall',
  'land',
  'punch',
  'kick',
  'block',
  'hit',
  'talk',
  'wave',
  'point',
  'sit',
  'crouch',
  'death',
  'enter_vehicle',
  'exit_vehicle',
  'driving',
];

export interface RestBoneState {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  parentWorldRestQuat: THREE.Quaternion;
}

export interface LoadedGltfRig {
  root: THREE.Group;
  baseScale: number;
  armDropRad: number;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<AnimationState, THREE.AnimationAction>>;
  bones: Record<string, THREE.Bone>;
  restBones: Record<string, RestBoneState>;
  activeAction: THREE.AnimationAction | null;
  playClip: (anim: AnimationState, fadeSec?: number) => boolean;
  poseBoneInCharSpace: (
    boneKey: string,
    eulerX: number,
    eulerY: number,
    eulerZ: number,
    damping: number,
  ) => void;
}

const _charDeltaEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _qCharDelta = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qTargetLocal = new THREE.Quaternion();

/**
 * Pipeline loader for GLB/glTF characters converted from DFF/TXD/IFP.
 * Checks content-type first so missing optional assets never trigger Vite SPA-HTML parse errors.
 */
export async function loadConvertedGltfCharacter(
  url: string,
  targetHeightMeters = 1.76,
): Promise<LoadedGltfRig | null> {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    const ct = head.headers.get('content-type') || '';
    if (!head.ok || ct.includes('text/html')) {
      return null;
    }

    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    const bones: Record<string, THREE.Bone> = {};
    const restBones: Record<string, RestBoneState> = {};

    root.updateMatrixWorld(true);

    let baseScale = 1;
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.1) {
      baseScale = targetHeightMeters / size.y;
      root.scale.setScalar(baseScale);
      root.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(root);
      root.position.y -= scaledBox.min.y;
      root.updateMatrixWorld(true);
    }

    const rootWorldQuat = new THREE.Quaternion();
    root.getWorldQuaternion(rootWorldQuat);
    const tmpQuat = new THREE.Quaternion();

const normalizeBoneKey = (name: string): string =>
  name.trim().toLowerCase().replace(/[\s_]+/g, ' ');

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // SkinnedMesh bounds stay reliable across poses
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            (m as THREE.MeshStandardMaterial).envMapIntensity = 0.65;
          }
        }
      }
      if ((obj as THREE.Bone).isBone) {
        const bone = obj as THREE.Bone;
        const key = normalizeBoneKey(bone.name);
        bones[key] = bone;

        const parentWorldRestQuat = new THREE.Quaternion();
        if (bone.parent) {
          bone.parent.getWorldQuaternion(tmpQuat);
          parentWorldRestQuat.copy(rootWorldQuat).invert().multiply(tmpQuat);
        } else {
          parentWorldRestQuat.identity();
        }

        restBones[key] = {
          bone,
          restQuat: bone.quaternion.clone(),
          restPos: bone.position.clone(),
          parentWorldRestQuat,
        };
      }
    });

    // Measure rest arm angle relative to -Y so both T-pose (67deg) and A-pose (36deg) drop to ~12.5deg off hips
    let armDropRad = 0.95;
    const lUpper = bones['l upperarm'] || bones['bip01 l upperarm'];
    const lFore = bones['l forearm'] || bones['bip01 l forearm'];
    if (lUpper && lFore) {
      const pUpper = new THREE.Vector3();
      const pFore = new THREE.Vector3();
      lUpper.getWorldPosition(pUpper);
      lFore.getWorldPosition(pFore);
      const vArm = pFore.sub(pUpper);
      const angleFromDown = Math.atan2(Math.abs(vArm.x), Math.max(0.01, -vArm.y));
      armDropRad = Math.max(0.15, angleFromDown - 0.22);
    }

    const mixer = new THREE.AnimationMixer(root);
    const actions: Partial<Record<AnimationState, THREE.AnimationAction>> = {};
    for (const clip of gltf.animations) {
      const normalized = clip.name.toLowerCase().trim() as AnimationState;
      if (SAN_ANDREAS_ANIM_CLIPS.includes(normalized)) {
        actions[normalized] = mixer.clipAction(clip);
      }
    }

    const poseBoneInCharSpace = (
      boneKey: string,
      eulerX: number,
      eulerY: number,
      eulerZ: number,
      damping: number,
    ) => {
      const entry = restBones[normalizeBoneKey(boneKey)];
      if (!entry) return;
      _charDeltaEuler.set(eulerX, eulerY, eulerZ, 'XYZ');
      _qCharDelta.setFromEuler(_charDeltaEuler);

      _qParentInv.copy(entry.parentWorldRestQuat).invert();
      _qTargetLocal
        .copy(_qParentInv)
        .multiply(_qCharDelta)
        .multiply(entry.parentWorldRestQuat)
        .multiply(entry.restQuat);

      if (damping >= 0.999) {
        entry.bone.quaternion.copy(_qTargetLocal);
      } else {
        entry.bone.quaternion.slerp(_qTargetLocal, damping);
      }
    };

    const rig: LoadedGltfRig = {
      root,
      baseScale,
      armDropRad,
      mixer,
      actions,
      bones,
      restBones,
      activeAction: null,
      playClip: (anim, fadeSec = 0.16) => {
        const next = actions[anim] || actions.idle;
        if (!next) return false;
        if (rig.activeAction === next) return true;
        next.reset().play();
        if (rig.activeAction) {
          rig.activeAction.crossFadeTo(next, fadeSec, true);
        }
        rig.activeAction = next;
        return true;
      },
      poseBoneInCharSpace,
    };

    return rig;
  } catch {
    return null;
  }
}
