import * as THREE from 'three';
import type { AnimationState, CharacterAppearance } from '../../shared/types';
import { getCharacterModel } from './characterRegistry';
import { loadConvertedGltfCharacter, type LoadedGltfRig } from '../loaders/gltfPipeline';
import { CharacterAnimationManager } from '../animations/AnimationManager';

export interface CharacterRigHandles {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  hatMesh: THREE.Group;
  glassesMesh: THREE.Group;
  materials: {
    skin: THREE.MeshStandardMaterial;
    shirt: THREE.MeshStandardMaterial;
    pants: THREE.MeshStandardMaterial;
    shoes: THREE.MeshStandardMaterial;
    hat: THREE.MeshStandardMaterial;
  };
  getModelId: () => string;
  getAnimationManager: () => CharacterAnimationManager | null;
  setSkeletonVisualizer: (visible: boolean) => void;
  applyAppearance: (app: CharacterAppearance) => void;
  updatePose: (
    anim: AnimationState,
    time: number,
    speed: number,
    squashX: number,
    squashY: number,
    dt: number,
    options?: {
      inVehicle?: boolean;
      isDead?: boolean;
      overrideClipId?: string;
      overrideSpeed?: number;
    },
  ) => void;
}

export function createCharacterRig(
  appearance: CharacterAppearance,
  contactShadowTex: THREE.Texture,
): CharacterRigHandles {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  let loadedGltf: LoadedGltfRig | null = null;
  let currentModelId = appearance.modelId || 'man_casual_02';

  const skinMat = new THREE.MeshStandardMaterial({ color: appearance.skinColor, roughness: 0.72, metalness: 0.04 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: appearance.shirtColor, roughness: 0.85, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: appearance.pantsColor, roughness: 0.88, metalness: 0.02 });
  const shoesMat = new THREE.MeshStandardMaterial({ color: appearance.shoesColor, roughness: 0.55, metalness: 0.08 });
  const hatMat = new THREE.MeshStandardMaterial({ color: appearance.hatColor, roughness: 0.78, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.3 });

  // Ground contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Pelvis / Hips
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), pantsMat);
  pelvis.position.y = 0.88;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.26), shirtMat);
  torso.position.y = 1.24;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 10), skinMat);
  neck.position.y = 1.54;
  bodyPivot.add(neck);

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.69, 0);
  bodyPivot.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Short hair crown
  const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.09, 0.27), darkMat);
  hairMesh.position.y = 0.12;
  headGroup.add(hairMesh);

  // Long hair silhouette for female test model
  const longHairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), darkMat);
  longHairMesh.position.set(0, -0.02, -0.11);
  headGroup.add(longHairMesh);

  // Hat / Bandana / Beanie group
  const hatMesh = new THREE.Group();
  const capCrown = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.1, 0.285), hatMat);
  capCrown.position.y = 0.13;
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.16), hatMat);
  capVisor.position.set(0, 0.09, 0.18);
  hatMesh.add(capCrown, capVisor);
  headGroup.add(hatMesh);

  // Sunglasses
  const glassesMesh = new THREE.Group();
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.04), darkMat);
  lens.position.set(0, 0.02, 0.135);
  glassesMesh.add(lens);
  headGroup.add(glassesMesh);

  // Arms
  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 1.46, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.16), shirtMat);
    sleeve.position.y = -0.1;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), skinMat);
    forearm.position.y = -0.37;
    forearm.castShadow = true;
    pivot.add(sleeve, forearm);
    bodyPivot.add(pivot);
    return pivot;
  };
  const leftArmPivot = makeArm(-1);
  const rightArmPivot = makeArm(1);

  // Legs
  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.12, 0.82, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.66, 0.19), pantsMat);
    legMesh.position.y = -0.33;
    legMesh.castShadow = true;
    const shoeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.28), shoesMat);
    shoeMesh.position.set(0, -0.72, 0.04);
    shoeMesh.castShadow = true;
    pivot.add(legMesh, shoeMesh);
    bodyPivot.add(pivot);
    return pivot;
  };
  const leftLegPivot = makeLeg(-1);
  const rightLegPivot = makeLeg(1);

  let loadedGltfBaseY = 0;
  let needsInitialSnap = false;
  let animManager: CharacterAnimationManager | null = null;
  let showSkeleton = false;

  const tryLoadModelGlb = async (modelId: string) => {
    const modelDef = getCharacterModel(modelId);
    const gltfRig = await loadConvertedGltfCharacter(
      modelDef.glbUrl,
      1.78 * modelDef.proportions.heightScale,
    );
    if (modelId !== currentModelId) return; // Stale request guard
    if (animManager) {
      animManager.dispose();
      animManager = null;
    }
    if (loadedGltf) {
      root.remove(loadedGltf.root);
      loadedGltf = null;
    }
    if (gltfRig) {
      loadedGltf = gltfRig;
      loadedGltfBaseY = gltfRig.root.position.y;
      needsInitialSnap = true;
      animManager = new CharacterAnimationManager(gltfRig, modelDef.id, modelDef.gender);
      bodyPivot.visible = false;
      root.scale.setScalar(1);
      root.add(gltfRig.root);
      animManager.setSkeletonVisualizer(showSkeleton, root);
    } else {
      bodyPivot.visible = true;
    }
  };

  const applyProportions = (modelId: string) => {
    const def = getCharacterModel(modelId);
    const p = def.proportions;
    root.scale.setScalar(loadedGltf ? 1 : p.heightScale);
    torso.scale.set(p.shoulderWidth / 0.48, 1, p.torsoDepth / 0.26);
    pelvis.scale.set(p.hipWidth / 0.42, 1, p.torsoDepth / 0.26);
    leftArmPivot.position.x = -(p.shoulderWidth / 2 + p.armThickness * 0.6);
    rightArmPivot.position.x = p.shoulderWidth / 2 + p.armThickness * 0.6;
    leftArmPivot.scale.set(p.armThickness / 0.14, 1, p.armThickness / 0.14);
    rightArmPivot.scale.set(p.armThickness / 0.14, 1, p.armThickness / 0.14);
    leftLegPivot.scale.set(p.legThickness / 0.17, 1, p.legThickness / 0.17);
    rightLegPivot.scale.set(p.legThickness / 0.17, 1, p.legThickness / 0.17);
    longHairMesh.visible = p.hairStyle === 'long';
  };

  const applyAppearance = (app: CharacterAppearance) => {
    const nextModelId = app.modelId || 'man_casual_02';
    const modelChanged = nextModelId !== currentModelId;
    currentModelId = nextModelId;

    skinMat.color.set(app.skinColor);
    shirtMat.color.set(app.shirtColor);
    pantsMat.color.set(app.pantsColor);
    shoesMat.color.set(app.shoesColor);
    hatMat.color.set(app.hatColor);
    hatMesh.visible = app.hatStyle !== 'none';
    capVisor.visible = app.hatStyle === 'cap';
    glassesMesh.visible = app.glasses;

    applyProportions(nextModelId);
    if (modelChanged) {
      tryLoadModelGlb(nextModelId);
    }
  };

  applyAppearance(appearance);
  tryLoadModelGlb(currentModelId);

  let gaitPhase = 0;
  const updatePose = (
    anim: AnimationState,
    time: number,
    speed: number,
    squashX: number,
    squashY: number,
    dt: number,
    options?: {
      inVehicle?: boolean;
      isDead?: boolean;
      overrideClipId?: string;
      overrideSpeed?: number;
    },
  ) => {
    shadowDisc.visible = !options?.inVehicle;

    if (loadedGltf) {
      if (animManager && animManager.update(dt, anim, speed, options)) {
        const s = loadedGltf.baseScale;
        loadedGltf.root.scale.set(s * squashX, s * squashY, s * squashX);
        loadedGltf.root.position.y = loadedGltfBaseY;
        return;
      }

      loadedGltf.mixer.update(dt);
      const played = loadedGltf.playClip(anim);
      if (played) {
        const s = loadedGltf.baseScale;
        loadedGltf.root.scale.set(s * squashX, s * squashY, s * squashX);
        return;
      }

      // Character-space skeleton animation solver for DFF/TXD GLB rigs
      gaitPhase += speed * dt * 2.15;
      const damp = needsInitialSnap ? 1.0 : Math.min(1, 1 - Math.exp(-15 * dt));
      needsInitialSnap = false;

      const drop = loadedGltf.armDropRad;
      let rootY = 0;
      let spineX = 0;
      let spineY = 0;
      let headX = 0;
      let lArmX = 0;
      let rArmX = 0;
      let lArmZ = -drop;
      let rArmZ = drop;
      let lForeX = -0.18;
      let rForeX = -0.18;
      let lThighX = 0;
      let rThighX = 0;
      let lCalfX = 0.04;
      let rCalfX = 0.04;

      switch (anim) {
        case 'walk':
        case 'run':
        case 'sprint': {
          const amp = anim === 'sprint' ? 0.85 : anim === 'run' ? 0.65 : 0.44;
          const swing = Math.sin(gaitPhase) * amp;
          lThighX = swing;
          rThighX = -swing;
          lCalfX = Math.max(0.05, -swing * 0.7 + 0.25);
          rCalfX = Math.max(0.05, swing * 0.7 + 0.25);
          lArmX = -swing * 0.8;
          rArmX = swing * 0.8;
          lForeX = anim === 'sprint' ? -0.95 : -0.45;
          rForeX = anim === 'sprint' ? -0.95 : -0.45;
          spineX = anim === 'sprint' ? 0.16 : 0.06;
          rootY = Math.abs(Math.cos(gaitPhase)) * (anim === 'sprint' ? 0.06 : 0.03);
          break;
        }
        case 'jump':
        case 'fall': {
          lThighX = -0.45;
          rThighX = 0.3;
          lCalfX = 0.65;
          rCalfX = 0.25;
          lArmX = -0.75;
          rArmX = -0.55;
          lArmZ = -drop * 0.7;
          rArmZ = drop * 0.7;
          break;
        }
        case 'land':
        case 'crouch': {
          rootY = -0.36;
          spineX = 0.22;
          lThighX = -0.75;
          rThighX = -0.75;
          lCalfX = 1.2;
          rCalfX = 1.2;
          lArmX = 0.25;
          rArmX = 0.25;
          break;
        }
        case 'punch': {
          const strike = Math.sin(time * 18);
          rArmX = -1.45 - strike * 0.25;
          rForeX = -0.2;
          lArmX = -0.75;
          lForeX = -0.9;
          spineY = -0.35;
          break;
        }
        case 'kick': {
          rThighX = -1.25;
          rCalfX = 0.15;
          spineX = -0.15;
          lArmX = -0.45;
          rArmX = 0.35;
          break;
        }
        case 'block': {
          lArmX = -1.05;
          rArmX = -1.05;
          lForeX = -1.1;
          rForeX = -1.1;
          lArmZ = -drop * 0.85;
          rArmZ = drop * 0.85;
          break;
        }
        case 'hit': {
          spineX = -0.25;
          headX = -0.28;
          break;
        }
        case 'wave': {
          rArmZ = drop - 0.85 + Math.sin(time * 10) * 0.28;
          rArmX = -1.2;
          rForeX = -0.5;
          break;
        }
        case 'point': {
          rArmX = -1.5;
          rArmZ = drop;
          rForeX = -0.05;
          break;
        }
        case 'talk': {
          lArmX = -0.45 + Math.sin(time * 7) * 0.22;
          rArmX = -0.48 + Math.cos(time * 6) * 0.22;
          lForeX = -0.7;
          rForeX = -0.7;
          headX = Math.sin(time * 5) * 0.08;
          break;
        }
        case 'sit':
        case 'drive':
        case 'drive_idle':
        case 'driving': {
          rootY = -0.44;
          lThighX = -1.42;
          rThighX = -1.42;
          lCalfX = 1.38;
          rCalfX = 1.38;
          if (anim !== 'sit') {
            lArmX = -1.05;
            rArmX = -1.05;
            lForeX = -0.55;
            rForeX = -0.55;
          }
          break;
        }
        case 'death': {
          rootY = -0.72;
          spineX = -1.35;
          break;
        }
        case 'enter_vehicle':
        case 'exit_vehicle': {
          rootY = -0.14;
          lThighX = -0.5;
          lCalfX = 0.6;
          rArmX = -0.8;
          break;
        }
        case 'idle':
        default: {
          const breath = Math.sin(time * 2.2) * 0.025;
          lArmX = breath;
          rArmX = -breath;
          rootY = Math.sin(time * 2.2) * 0.01;
          break;
        }
      }

      const bs = loadedGltf.baseScale;
      loadedGltf.root.scale.set(bs * squashX, bs * squashY, bs * squashX);
      loadedGltf.root.position.y += (loadedGltfBaseY + rootY - loadedGltf.root.position.y) * damp;

      loadedGltf.poseBoneInCharSpace('spine', spineX * 0.5, spineY * 0.5, 0, damp);
      loadedGltf.poseBoneInCharSpace('spine1', spineX * 0.5, spineY * 0.5, 0, damp);
      loadedGltf.poseBoneInCharSpace('head', headX, 0, 0, damp);
      loadedGltf.poseBoneInCharSpace('l upperarm', lArmX, 0, lArmZ, damp);
      loadedGltf.poseBoneInCharSpace('r upperarm', rArmX, 0, rArmZ, damp);
      // Forearms start along +-X at rest; bending elbow forward is -Y on left and +Y on right
      loadedGltf.poseBoneInCharSpace('l forearm', 0, lForeX, 0, damp);
      loadedGltf.poseBoneInCharSpace('r forearm', 0, -rForeX, 0, damp);
      loadedGltf.poseBoneInCharSpace('l thigh', lThighX, 0, 0, damp);
      loadedGltf.poseBoneInCharSpace('r thigh', rThighX, 0, 0, damp);
      // Calves bend backward around +X relative to thighs
      loadedGltf.poseBoneInCharSpace('l calf', lCalfX, 0, 0, damp);
      loadedGltf.poseBoneInCharSpace('r calf', rCalfX, 0, 0, damp);
      return;
    }

    gaitPhase += speed * dt * 2.1;

    let bodyY = 0;
    let bodyRotX = 0;
    let bodyRotZ = 0;
    let lArmX = 0;
    let rArmX = 0;
    let lArmZ = 0.08;
    let rArmZ = -0.08;
    let lLegX = 0;
    let rLegX = 0;
    let headX = 0;

    switch (anim) {
      case 'walk':
      case 'run':
      case 'sprint': {
        const amp = anim === 'sprint' ? 0.95 : anim === 'run' ? 0.75 : 0.48;
        const swing = Math.sin(gaitPhase) * amp;
        lLegX = swing;
        rLegX = -swing;
        lArmX = -swing * 0.85;
        rArmX = swing * 0.85;
        bodyY = Math.abs(Math.cos(gaitPhase)) * (anim === 'sprint' ? 0.08 : 0.04);
        bodyRotX = anim === 'sprint' ? 0.18 : 0.06;
        break;
      }
      case 'jump':
      case 'fall': {
        lLegX = -0.45;
        rLegX = 0.35;
        lArmX = -0.9;
        rArmX = -0.7;
        lArmZ = 0.4;
        rArmZ = -0.4;
        break;
      }
      case 'land':
      case 'crouch': {
        bodyY = -0.34;
        bodyRotX = 0.22;
        lLegX = -0.65;
        rLegX = -0.65;
        lArmX = 0.35;
        rArmX = 0.35;
        break;
      }
      case 'punch': {
        const strike = Math.sin(time * 18);
        rArmX = -1.45 - strike * 0.3;
        lArmX = -0.7;
        torso.rotation.y = -0.35;
        break;
      }
      case 'kick': {
        rLegX = -1.35;
        bodyRotX = -0.15;
        lArmX = -0.5;
        rArmX = 0.4;
        break;
      }
      case 'block': {
        lArmX = -1.25;
        rArmX = -1.25;
        lArmZ = -0.35;
        rArmZ = 0.35;
        break;
      }
      case 'hit': {
        bodyRotX = -0.25;
        headX = -0.3;
        break;
      }
      case 'wave': {
        rArmX = -2.4;
        rArmZ = -0.4 + Math.sin(time * 10) * 0.35;
        break;
      }
      case 'point': {
        rArmX = -1.55;
        break;
      }
      case 'talk': {
        lArmX = -0.4 + Math.sin(time * 7) * 0.25;
        rArmX = -0.45 + Math.cos(time * 6) * 0.25;
        headX = Math.sin(time * 5) * 0.08;
        break;
      }
      case 'sit':
      case 'drive':
      case 'drive_idle':
      case 'driving': {
        bodyY = -0.42;
        lLegX = -1.4;
        rLegX = -1.4;
        if (anim !== 'sit') {
          lArmX = -1.05;
          rArmX = -1.05;
        }
        break;
      }
      case 'death': {
        bodyRotX = -Math.PI / 2;
        bodyY = 0.22;
        break;
      }
      case 'enter_vehicle':
      case 'exit_vehicle': {
        bodyY = -0.15;
        lLegX = -0.5;
        rArmX = -0.8;
        break;
      }
      case 'idle':
      default: {
        const breath = Math.sin(time * 2.2) * 0.03;
        lArmX = breath;
        rArmX = -breath;
        bodyY = Math.sin(time * 2.2) * 0.012;
        torso.rotation.y = 0;
        break;
      }
    }

    if (anim !== 'punch') torso.rotation.y *= Math.exp(-12 * dt);

    const k = 1 - Math.exp(-16 * dt);
    bodyPivot.position.y += (bodyY - bodyPivot.position.y) * k;
    bodyPivot.rotation.x += (bodyRotX - bodyPivot.rotation.x) * k;
    bodyPivot.rotation.z += (bodyRotZ - bodyPivot.rotation.z) * k;
    bodyPivot.scale.set(squashX, squashY, squashX);

    leftArmPivot.rotation.x += (lArmX - leftArmPivot.rotation.x) * k;
    rightArmPivot.rotation.x += (rArmX - rightArmPivot.rotation.x) * k;
    leftArmPivot.rotation.z += (lArmZ - leftArmPivot.rotation.z) * k;
    rightArmPivot.rotation.z += (rArmZ - rightArmPivot.rotation.z) * k;
    leftLegPivot.rotation.x += (lLegX - leftLegPivot.rotation.x) * k;
    rightLegPivot.rotation.x += (rLegX - rightLegPivot.rotation.x) * k;
    headGroup.rotation.x += (headX - headGroup.rotation.x) * k;
  };

  return {
    root,
    bodyPivot,
    torso,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    hatMesh,
    glassesMesh,
    materials: { skin: skinMat, shirt: shirtMat, pants: pantsMat, shoes: shoesMat, hat: hatMat },
    getModelId: () => currentModelId,
    getAnimationManager: () => animManager,
    setSkeletonVisualizer: (visible: boolean) => {
      showSkeleton = visible;
      animManager?.setSkeletonVisualizer(visible, root);
    },
    applyAppearance,
    updatePose,
  };
}
