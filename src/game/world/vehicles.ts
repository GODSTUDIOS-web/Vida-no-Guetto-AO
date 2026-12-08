import * as THREE from 'three';
import type { VehicleDefinition } from '../../shared/types';

export interface DriverSeatConfig {
  x: number;
  y: number;
  z: number;
  isBike: boolean;
}

export interface VehicleRigHandles {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  driverSeat: DriverSeatConfig;
  headlightsMat: THREE.MeshStandardMaterial;
  taillightsMat: THREE.MeshStandardMaterial;
  updateDriveVisuals: (speed: number, steer: number, dt: number, headlightsOn: boolean) => void;
}

export function getDefaultDriverSeat(modelKey: VehicleDefinition['modelKey']): DriverSeatConfig {
  switch (modelKey) {
    case 'moto':
      return { x: 0, y: 0.1, z: -0.14, isBike: true };
    case 'sport':
      return { x: 0.36, y: -0.24, z: 0.04, isBike: false };
    case 'van':
      return { x: 0.38, y: 0.18, z: 0.72, isBike: false };
    case 'lowrider':
    case 'sedan':
    default:
      return { x: 0.36, y: -0.14, z: 0.08, isBike: false };
  }
}

export function createVehicleMesh(
  modelKey: VehicleDefinition['modelKey'],
  color: string,
  contactShadowTex: THREE.Texture,
): VehicleRigHandles {
  const root = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const driverSeat = getDefaultDriverSeat(modelKey);

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.24,
    metalness: 0.68,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.1,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.92,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.88,
    metalness: 0.05,
  });
  const headlightsMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const taillightsMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(modelKey === 'moto' ? 1.3 : 2.6, modelKey === 'moto' ? 2.6 : 4.9),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  const addWheel = (x: number, y: number, z: number, radius = 0.36, width = 0.24) => {
    const wGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
    wGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(wGeo, tireMat);
    wheel.position.set(x, y, z);
    wheel.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.02, 10), chromeMat);
    rim.rotation.z = Math.PI / 2;
    wheel.add(rim);
    root.add(wheel);
    wheels.push(wheel);
  };

  let steeringWheel: THREE.Mesh | null = null;

  if (modelKey === 'moto') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 1.5), bodyMat);
    frame.position.set(0, 0.58, 0);
    frame.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.72), tireMat);
    seat.position.set(0, 0.82, -0.18);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.18), chromeMat);
    fork.position.set(0, 0.68, 0.68);
    fork.rotation.x = -0.3;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.06), chromeMat);
    bar.position.set(0, 1.0, 0.56);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.1), headlightsMat);
    hl.position.set(0, 0.86, 0.76);
    root.add(frame, seat, fork, bar, hl);
    addWheel(0, 0.34, 0.82, 0.34, 0.16);
    addWheel(0, 0.34, -0.78, 0.34, 0.18);
  } else {
    const isVan = modelKey === 'van';
    const isSport = modelKey === 'sport';
    const length = isVan ? 4.4 : 4.25;
    const width = isSport ? 1.94 : 1.84;
    const chassisHeight = isVan ? 0.78 : isSport ? 0.48 : 0.54;
    const chassisTop = 0.36 + chassisHeight;

    // 1. Primary Lower Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, chassisHeight, length), bodyMat);
    chassis.position.set(0, 0.36 + chassisHeight / 2, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    root.add(chassis);

    // 2. Cabin / Greenhouse (transparent tinted glass rendered after interior & driver)
    const cabinW = width - 0.18;
    const cabinH = isVan ? 0.92 : isSport ? 0.64 : 0.74;
    const cabinL = isVan ? 3.5 : 2.15;
    const cabinZ = isVan ? -0.35 : -0.12;

    if (isVan) {
      const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, 2.25), bodyMat);
      cargoBox.position.set(0, chassisTop + cabinH / 2 - 0.04, -0.975);
      cargoBox.castShadow = true;
      root.add(cargoBox);

      const frontCabGlass = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, 1.25), glassMat);
      frontCabGlass.position.set(0, chassisTop + cabinH / 2 - 0.04, 0.775);
      frontCabGlass.renderOrder = 4;
      root.add(frontCabGlass);
    } else {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), glassMat);
      cabin.position.set(0, chassisTop + cabinH / 2 - 0.04, cabinZ);
      cabin.renderOrder = 4;
      root.add(cabin);
    }

    // 2b. Interior seat backrest & steering wheel cockpit silhouette
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.1), interiorMat);
    seatBack.position.set(driverSeat.x, chassisTop + 0.18, driverSeat.z - 0.24);
    const steerGeo = new THREE.TorusGeometry(0.14, 0.025, 8, 16);
    steeringWheel = new THREE.Mesh(steerGeo, interiorMat);
    steeringWheel.position.set(driverSeat.x, chassisTop + 0.22, driverSeat.z + 0.36);
    steeringWheel.rotation.x = 0.55;
    root.add(seatBack, steeringWheel);

    // 3. Roof Cap (slightly inset on cars so windows open wide to third-person camera)
    const roofW = isVan ? cabinW - 0.06 : cabinW - 0.24;
    const roofL = isVan ? cabinL - 0.12 : cabinL - 0.38;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.055, roofL), bodyMat);
    roof.position.set(0, chassisTop + cabinH - 0.02, isVan ? cabinZ : cabinZ - 0.06);
    roof.castShadow = true;
    root.add(roof);

    // 4. Chrome Bumpers & Grille
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.16, 0.18), chromeMat);
    frontBumper.position.set(0, 0.38, length / 2 + 0.04);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.16, 0.18), chromeMat);
    rearBumper.position.set(0, 0.38, -length / 2 - 0.04);
    root.add(frontBumper, rearBumper);

    // 5. Headlights & Taillights
    [-0.64, 0.64].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headlightsMat);
      hl.position.set(lx, 0.62, length / 2 + 0.02);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), taillightsMat);
      tl.position.set(lx, 0.64, -length / 2 - 0.02);
      root.add(hl, tl);
    });

    // 6. Sport Spoiler or Van Roof Rack
    if (isSport) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.07, 0.28), bodyMat);
      wing.position.set(0, 1.02, -length / 2 + 0.25);
      root.add(wing);
    }

    // 7. Four Wheels
    const wheelZ = length * 0.33;
    const wheelX = width * 0.5;
    addWheel(-wheelX, 0.36, wheelZ);
    addWheel(wheelX, 0.36, wheelZ);
    addWheel(-wheelX, 0.36, -wheelZ);
    addWheel(wheelX, 0.36, -wheelZ);
  }

  const updateDriveVisuals = (speed: number, steer: number, dt: number, headlightsOn: boolean) => {
    const spin = speed * dt * 2.5;
    wheels.forEach((w, idx) => {
      w.rotation.x += spin;
      if (idx < 2 && wheels.length === 4) {
        w.rotation.y = -steer * 0.38;
      }
    });
    if (steeringWheel) {
      steeringWheel.rotation.z = -steer * 0.65;
    }
    headlightsMat.emissiveIntensity = headlightsOn ? 2.0 : 0.35;
  };

  return { root, wheels, driverSeat, headlightsMat, taillightsMat, updateDriveVisuals };
}
