import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { parseIfpBinary, type IfpManifest } from './ifpParser';
import {
  analyzeIfpRigCompatibility,
  buildThreeAnimationClip,
  Q_SA_TO_GLTF,
} from './boneRetargeter';
import { canTransitionAnimation } from './AnimationManager';
import type { LoadedGltfRig, RestBoneState } from '../loaders/gltfPipeline';

function loadGlbRigStub(glbRelativePath: string): LoadedGltfRig {
  const buf = fs.readFileSync(path.resolve(process.cwd(), glbRelativePath));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: Array<{ name: string; children?: number[]; rotation?: number[]; translation?: number[] }>;
  };

  const root = new THREE.Group();
  const boneObjects: THREE.Bone[] = gltf.nodes.map((n) => {
    const b = new THREE.Bone();
    b.name = n.name;
    if (n.rotation) b.quaternion.set(n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]);
    if (n.translation) b.position.set(n.translation[0], n.translation[1], n.translation[2]);
    return b;
  });

  const hasParent = new Set<number>();
  gltf.nodes.forEach((n, idx) => {
    for (const c of n.children ?? []) {
      hasParent.add(c);
      boneObjects[idx].add(boneObjects[c]);
    }
  });
  gltf.nodes.forEach((_, idx) => {
    if (!hasParent.has(idx)) root.add(boneObjects[idx]);
  });
  root.updateMatrixWorld(true);

  const bones: Record<string, THREE.Bone> = {};
  const restBones: Record<string, RestBoneState> = {};
  const rootWorldQuat = new THREE.Quaternion();
  root.getWorldQuaternion(rootWorldQuat);
  const tmpQuat = new THREE.Quaternion();

  for (const bone of boneObjects) {
    const key = bone.name.trim().toLowerCase().replace(/[\s_]+/g, ' ');
    bones[key] = bone;
    const parentWorldRestQuat = new THREE.Quaternion();
    if (bone.parent) {
      bone.parent.getWorldQuaternion(tmpQuat);
      parentWorldRestQuat.copy(rootWorldQuat).invert().multiply(tmpQuat);
    }
    restBones[key] = {
      bone,
      restQuat: bone.quaternion.clone(),
      restPos: bone.position.clone(),
      parentWorldRestQuat,
    };
  }

  return {
    root,
    baseScale: 1,
    armDropRad: 0.9,
    mixer: new THREE.AnimationMixer(root),
    actions: {},
    bones,
    restBones,
    activeAction: null,
    playClip: () => false,
    poseBoneInCharSpace: () => {},
  };
}

const IFP_BASE = path.resolve(
  process.cwd(),
  'public/assets/raw-anims/GTA V Online Original Animations to SA (Final Version)/CHOISE THE VERSION/GTA_O_ANIMS_SKINS',
);

test('parseIfpBinary parses real GTA SA ANP3 ped.ifp and playidles.ifp accurately', () => {
  const pedRaw = fs.readFileSync(path.join(IFP_BASE, 'anim/ped.ifp'));
  const pedAb = pedRaw.buffer.slice(pedRaw.byteOffset, pedRaw.byteOffset + pedRaw.byteLength);
  const pedPkg = parseIfpBinary(pedAb, 'ped.ifp');
  assert.equal(pedPkg.format, 'ANP3');
  assert.equal(pedPkg.animationCount, 300);

  const idle = pedPkg.animations.find((a) => a.name === 'IDLE_stance');
  assert.ok(idle, 'IDLE_stance must exist in ped.ifp');
  assert.ok(idle.duration > 1.0);
  assert.equal(idle.bones.length, 32);

  const playRaw = fs.readFileSync(path.join(IFP_BASE, 'gta3.img/playidles.ifp'));
  const playAb = playRaw.buffer.slice(playRaw.byteOffset, playRaw.byteOffset + playRaw.byteLength);
  const playPkg = parseIfpBinary(playAb, 'playidles.ifp');
  assert.equal(playPkg.animationCount, 5);
  assert.deepEqual(
    playPkg.animations.map((a) => a.name),
    ['shift', 'shldr', 'stretch', 'strleg', 'time'],
  );
});

test('manifest.json resolves all 24 required game actions to real IFP clips', () => {
  const manifestRaw = fs.readFileSync(path.resolve(process.cwd(), 'public/assets/anims/manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as IfpManifest;

  const requiredActions = [
    'idle', 'walk', 'walk_backward', 'run', 'sprint', 'jump', 'fall', 'land',
    'punch', 'kick', 'block', 'hit', 'hurt', 'death',
    'talk', 'wave', 'point', 'sit', 'crouch', 'stand_up',
    'enter_vehicle', 'exit_vehicle', 'drive', 'drive_idle',
  ];

  for (const act of requiredActions) {
    const spec = manifest.actionMappings[act];
    assert.ok(spec, `Missing manifest action mapping for ${act}`);
    const packMeta = manifest.packs.find((p) => p.packId === spec.pack);
    assert.ok(packMeta, `Missing pack ${spec.pack}`);
    assert.ok(
      packMeta.animations.some((a) => a.name === spec.clip),
      `Missing clip ${spec.clip} in pack ${spec.pack}`,
    );
  }
});

test('buildThreeAnimationClip retargets IDLE_stance & WALK_player cleanly onto both girl and man GLB rigs', () => {
  const pedRaw = fs.readFileSync(path.join(IFP_BASE, 'anim/ped.ifp'));
  const pedAb = pedRaw.buffer.slice(pedRaw.byteOffset, pedRaw.byteOffset + pedRaw.byteLength);
  const pedPkg = parseIfpBinary(pedAb, 'ped.ifp');
  const idleAnim = pedPkg.animations.find((a) => a.name === 'IDLE_stance')!;
  const walkAnim = pedPkg.animations.find((a) => a.name === 'WALK_player')!;
  const chatAnim = pedPkg.animations.find((a) => a.name === 'IDLE_chat')!;

  const girlRig = loadGlbRigStub('public/assets/models/girl_casual_01.glb');
  const manRig = loadGlbRigStub('public/assets/models/man_casual_02.glb');

  for (const rig of [girlRig, manRig]) {
    const report = analyzeIfpRigCompatibility(idleAnim, rig);
    assert.equal(report.compatible, true);
    assert.equal(report.matchedBones.length, 32);

    const { clip } = buildThreeAnimationClip(idleAnim, rig);
    assert.ok(clip.tracks.length >= 32);
    assert.ok(clip.duration > 1.0);

    // Evaluate clip at t=0 via AnimationMixer and verify Head sits upright (~1.6m) & Pelvis stays ~0.95m
    const action = rig.mixer.clipAction(clip);
    action.play();
    rig.mixer.update(0.01);
    rig.root.updateMatrixWorld(true);

    const headPos = new THREE.Vector3();
    const lFootPos = new THREE.Vector3();
    rig.bones['head'].getWorldPosition(headPos);
    rig.bones['l foot'].getWorldPosition(lFootPos);
    assert.ok(headPos.y > 1.45, `Head Y expected > 1.45m, got ${headPos.y}`);
    assert.ok(lFootPos.y < 0.25 && lFootPos.y > -0.15, `L Foot Y expected near ground, got ${lFootPos.y}`);

    // Verify WALK_player strips horizontal drift when preserveHorizontalRootMotion is false
    const { clip: walkClip } = buildThreeAnimationClip(walkAnim, rig, { preserveHorizontalRootMotion: false });
    const rootPosTrack = walkClip.tracks.find((t) => t.name === 'Root.position');
    assert.ok(rootPosTrack, 'Root.position track expected');
    const lastZ = rootPosTrack.values[rootPosTrack.values.length - 1];
    assert.ok(Math.abs(lastZ) < 0.35, `Walk horizontal drift should be stripped, got Z=${lastZ}`);

    // Partial upper-body animation IDLE_chat should stabilize lower bones via neutralFallbackAnim
    const { clip: chatClip, report: chatReport } = buildThreeAnimationClip(chatAnim, rig, {
      neutralFallbackAnim: idleAnim,
    });
    assert.equal(chatReport.isPartialUpperBody, true);
    assert.ok(chatClip.tracks.some((t) => t.name === 'L_Thigh.quaternion' || t.name === 'L Thigh.quaternion'));
  }

  assert.ok(Math.abs(Q_SA_TO_GLTF.length() - 1) < 1e-4);
});

test('canTransitionAnimation blocks combat actions while in vehicle or dead', () => {
  assert.equal(canTransitionAnimation('drive', 'punch', { inVehicle: true }), false);
  assert.equal(canTransitionAnimation('drive_idle', 'kick', { inVehicle: true }), false);
  assert.equal(canTransitionAnimation('drive_idle', 'drive', { inVehicle: true }), true);
  assert.equal(canTransitionAnimation('death', 'walk', { isDead: true }), false);
  assert.equal(canTransitionAnimation('death', 'stand_up', { isDead: true }), true);
  assert.equal(canTransitionAnimation('idle', 'punch', { inVehicle: false }), true);
});
