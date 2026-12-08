import * as THREE from 'three';
import type { AABBCollider, PropertyItem, WorldZone } from '../../shared/types';
import type { ProceduralTextureSet } from '../core/textures';

export interface RoadSegmentRect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface BuiltLosSantosWorld {
  group: THREE.Group;
  colliders: AABBCollider[];
  zones: WorldZone[];
  roadRects: RoadSegmentRect[];
  buildingsForMinimap: Array<{ x: number; z: number; w: number; d: number; color: string }>;
  streetLampMat: THREE.MeshStandardMaterial;
  missionBeacon: THREE.Group;
  updateDynamicProps: (time: number) => void;
}

export function buildLosSantosWorld(
  textures: ProceduralTextureSet,
  properties: PropertyItem[],
): BuiltLosSantosWorld {
  const group = new THREE.Group();
  const colliders: AABBCollider[] = [];
  const zones: WorldZone[] = [];
  const roadRects: RoadSegmentRect[] = [];
  const buildingsForMinimap: Array<{ x: number; z: number; w: number; d: number; color: string }> = [];

  // 1. Extended Terrain & Ocean Coast (no floating void edges)
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Orla Ocean Plane on the East/South-East Horizon
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    roughness: 0.16,
    metalness: 0.35,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(240, 420), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(195, 0.015, 0);
  group.add(ocean);

  // Distant Vinewood / Los Santos Hills around North & West perimeter
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x455a37, roughness: 0.95 });
  const hillConfigs = [
    [-125, -110, 46, 22],
    [-40, -135, 58, 28],
    [55, -130, 50, 24],
    [-135, 10, 44, 19],
    [-125, 110, 48, 21],
  ];
  for (const [hx, hz, hr, hh] of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 9), hillMat);
    hill.position.set(hx, hh * 0.45, hz);
    group.add(hill);
  }

  // 2. Paved Road Network & Sidewalks (Y >= 0.03 to prevent Z-fighting)
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.05,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    color: 0xffffff,
    roughness: 0.9,
  });
  const laneStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7 });

  const addRoad = (x: number, z: number, w: number, d: number, verticalStripe = false) => {
    roadRects.push({ x, z, w, d });
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w + 3.2, 0.05, d + 3.2), sidewalkMat);
    sw.position.set(x, 0.025, z);
    sw.receiveShadow = true;
    group.add(sw);

    const rd = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), roadMat);
    rd.position.set(x, 0.04, z);
    rd.receiveShadow = true;
    group.add(rd);

    const stripeCount = Math.floor((verticalStripe ? d : w) / 8);
    for (let i = 0; i < stripeCount; i++) {
      const offset = -((verticalStripe ? d : w) / 2) + 4 + i * 8;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(verticalStripe ? 0.22 : 3.2, 0.02, verticalStripe ? 3.2 : 0.22),
        laneStripeMat,
      );
      stripe.position.set(verticalStripe ? x : x + offset, 0.072, verticalStripe ? z + offset : z);
      group.add(stripe);
    }
  };

  // Main Avenues + Guetto Cul-de-Sac
  addRoad(0, -18, 150, 11, false); // Downtown East-West Avenue
  addRoad(0, 22, 150, 10, false); // Guetto - Orla Boulevard
  addRoad(0, 0, 11, 150, true); // Central Spine North-South
  addRoad(-42, 12, 10, 110, true); // Grove West Street
  addRoad(42, 12, 10, 110, true); // Orla East Avenue
  addRoad(-36, 36, 22, 22, false); // Guetto Cul-de-Sac Plaza

  // Roundabout Center Island in Guetto Sul
  const island = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, 0.35, 18), sidewalkMat);
  island.position.set(-36, 0.175, 36);
  island.receiveShadow = true;
  group.add(island);

  // Helper to build multi-part grounded buildings + collider + minimap entry
  const stuccoMat = new THREE.MeshStandardMaterial({ map: textures.stucco, color: 0xffffff, roughness: 0.85 });
  const facadeMat = new THREE.MeshStandardMaterial({ map: textures.facade, color: 0xffffff, roughness: 0.32, metalness: 0.45 });
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
  const glassAccentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.85 });

  const registerBuilding = (
    id: string,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colorHex: string,
    useFacade = false,
  ) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);

    // 1. Base Plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6), roofDarkMat);
    plinth.position.y = 0.225;
    plinth.receiveShadow = true;
    bGroup.add(plinth);

    // 2. Main Body
    const wallMat = useFacade
      ? facadeMat
      : new THREE.MeshStandardMaterial({ map: textures.stucco, color: colorHex, roughness: 0.82 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h / 2 + 0.4;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    // 3. Roof Trim / Parapet
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.45, d + 0.4), roofDarkMat);
    cap.position.y = h + 0.55;
    cap.castShadow = true;
    bGroup.add(cap);

    // 4. Entrance Frame & Door
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 0.35), roofDarkMat);
    doorFrame.position.set(0, 1.6, d / 2 + 0.15);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.3, 0.12), glassAccentMat);
    doorGlass.position.set(0, 1.45, d / 2 + 0.28);
    bGroup.add(doorFrame, doorGlass);

    group.add(bGroup);

    colliders.push({
      id,
      minX: x - w / 2 - 0.3,
      maxX: x + w / 2 + 0.3,
      minY: 0,
      maxY: h + 1,
      minZ: z - d / 2 - 0.3,
      maxZ: z + d / 2 + 0.3,
      blocksCamera: true,
    });
    buildingsForMinimap.push({ x, z, w, d, color: colorHex });
    return bGroup;
  };

  // --- ICONIC LOS SANTOS LANDMARKS ---
  // 1. Banco Central & Torre Downtown (Tall skyline landmark visible from spawn!)
  const bankTower = registerBuilding('banco_central', 14, -42, 16, 34, 14, '#1e293b', true);
  const bankSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.6, 8, 8), glassAccentMat);
  bankSpire.position.y = 38.5;
  const bankSign = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 1.4, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.7 }),
  );
  bankSign.position.set(0, 5.2, 7.2);
  bankTower.add(bankSpire, bankSign);
  zones.push({ id: 'zone_bank', kind: 'bank', label: 'Banco Central (Depósitos / Saques)', x: 14, z: -32, radius: 4.5 });

  // Secondary Downtown Tower
  registerBuilding('torre_oeste', -12, -56, 14, 26, 14, '#334155', true);
  registerBuilding('torre_leste', 36, -54, 13, 22, 13, '#475569', true);

  // 2. Hospital All Saints
  const hosp = registerBuilding('hospital_as', -58, -36, 16, 11, 12, '#f8fafc', false);
  const crossMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.65 });
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.8, 0.3), crossMat);
  crossV.position.set(0, 8.4, 6.2);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.8, 0.3), crossMat);
  crossH.position.set(0, 8.4, 6.2);
  const hospWin = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.5, 12.2), glassAccentMat);
  hospWin.position.y = 5.4;
  hosp.add(crossV, crossH, hospWin);
  zones.push({ id: 'zone_hospital', kind: 'hospital', label: 'Hospital All Saints (Curar HP)', x: -58, z: -27, radius: 4.5 });

  // 3. Delegacia Central (LSPD)
  const pd = registerBuilding('delegacia_ls', -24, -38, 15, 9, 12, '#cbd5e1', false);
  const pdBadge = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 1.0, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.7 }),
  );
  pdBadge.position.set(0, 6.8, 6.2);
  const pdWin = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.4, 12.2), glassAccentMat);
  pdWin.position.y = 4.5;
  pd.add(pdBadge, pdWin);
  zones.push({ id: 'zone_police', kind: 'police', label: 'Delegacia Central LSPD', x: -24, z: -29, radius: 4.2 });

  // 4. Concessionária & Posto de Combustível
  const dealer = registerBuilding('concessionaria', 36, -34, 14, 7, 12, '#1e40af', true);
  const dealerCanopy = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
  dealerCanopy.position.set(0, 4.2, 8.5);
  dealer.add(dealerCanopy);
  zones.push({ id: 'zone_dealer', kind: 'dealership', label: 'Concessionária & Garagem LS', x: 36, z: -24, radius: 5 });

  // Posto de Combustível
  const fuelCanopy = new THREE.Group();
  fuelCanopy.position.set(24, 0, 8);
  const fRoof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.45, 7), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 }));
  fRoof.position.y = 4.2;
  fRoof.castShadow = true;
  const fCol1 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4.2, 8), roofDarkMat);
  fCol1.position.set(-4, 2.1, 0);
  const fCol2 = fCol1.clone();
  fCol2.position.set(4, 2.1, 0);
  const pump1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.7), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
  pump1.position.set(-1.5, 0.85, 0);
  const pump2 = pump1.clone();
  pump2.position.set(1.5, 0.85, 0);
  fuelCanopy.add(fRoof, fCol1, fCol2, pump1, pump2);
  group.add(fuelCanopy);
  zones.push({ id: 'zone_fuel', kind: 'fuel', label: 'Posto de Combustível', x: 24, z: 8, radius: 5.5 });

  // 5. Docas & Agência de Empregos
  registerBuilding('docas_armazem', 58, 52, 16, 8, 12, '#9a3412', false);
  zones.push({ id: 'zone_jobs', kind: 'job_hub', label: 'Agência de Empregos & Docas', x: 48, z: 44, radius: 5 });

  // 6. Loja 24/7 & Praça Central
  registerBuilding('loja_247', -14, 8, 10, 5.5, 8, '#15803d', false);
  zones.push({ id: 'zone_shop', kind: 'shop', label: 'Loja 24/7 & Inventário', x: -14, z: 14, radius: 4 });

  // 7. Casas / Propriedades de Los Santos (vinculadas ao banco!)
  for (const prop of properties) {
    const color = prop.type === 'apartment' ? '#64748b' : '#d6c7ae';
    const h = prop.type === 'apartment' ? 14 : 5.6;
    const w = prop.type === 'apartment' ? 11 : 9.5;
    const d = prop.type === 'apartment' ? 10 : 8.5;
    const b = registerBuilding(prop.id, prop.x, prop.z, w, h, d, color, prop.type === 'apartment');
    if (prop.type === 'house') {
      const porch = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.25, 2.4), stuccoMat);
      porch.position.set(0, 3.1, d / 2 + 1.1);
      b.add(porch);
    }
    zones.push({
      id: `zone_${prop.id}`,
      kind: 'property',
      label: prop.name,
      x: prop.x,
      z: prop.z + d / 2 + 2.5,
      radius: 4.2,
      refId: prop.id,
    });
  }

  // Basketball Court in Guetto Sul (social meeting point)
  const court = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.06, 8),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 }),
  );
  court.position.set(-54, 0.04, 16);
  court.receiveShadow = true;
  group.add(court);
  const hoopPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 8), roofDarkMat);
  hoopPole.position.set(-59.5, 1.8, 16);
  const backboard = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 1.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
  backboard.position.set(-59.1, 3.3, 16);
  group.add(hoopPole, backboard);

  // 3. Instanced Palm Trees & Streetlamps across Los Santos
  const palmPositions: Array<[number, number]> = [
    [-25, 28], [-48, 28], [-25, 48], [-48, 48],
    [-10, -8], [10, -8], [28, -8], [48, -8],
    [10, 30], [28, 30], [48, 30], [64, 10],
    [64, -10], [64, 30], [-62, 0], [-62, -14],
    [0, -48], [26, -48], [-34, -10], [34, 12],
    [68, -28], [68, 44], [-66, 36], [-66, 56],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 6.6, 7);
  trunkGeo.translate(0, 3.3, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5836, roughness: 0.92 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
  trunkInst.castShadow = true;

  // Multi-frond palm crown using 6 radial drooping blades
  const frondGeo = new THREE.BoxGeometry(0.7, 0.12, 2.7);
  frondGeo.translate(0, 6.6, 1.2);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82 });
  const frondsPerPalm = 6;
  const crownInst = new THREE.InstancedMesh(frondGeo, crownMat, palmPositions.length * frondsPerPalm);
  crownInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  palmPositions.forEach(([px, pz], i) => {
    const scale = 0.88 + (i % 5) * 0.08;
    const lean = (i % 2 === 0 ? 1 : -1) * 0.04;
    dummy.position.set(px, 0, pz);
    dummy.rotation.set(0, i * 1.1, lean);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    for (let f = 0; f < frondsPerPalm; f++) {
      dummy.rotation.set(0.22, i * 1.1 + (f * Math.PI * 2) / frondsPerPalm, lean);
      dummy.updateMatrix();
      const idx = i * frondsPerPalm + f;
      crownInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.32 + (i % 4) * 0.02, 0.58, 0.36 + (f % 2) * 0.06);
      crownInst.setColorAt(idx, tint);
    }
  });
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // Streetlamps
  const lampPositions: Array<[number, number]> = [
    [-20, 15], [0, 15], [20, 15], [-20, -11],
    [0, -11], [20, -11], [-36, 26], [36, 26],
  ];
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 5.2, 6);
  poleGeo.translate(0, 2.6, 0);
  const poleInst = new THREE.InstancedMesh(poleGeo, roofDarkMat, lampPositions.length);

  const bulbGeo = new THREE.SphereGeometry(0.28, 8, 8);
  bulbGeo.translate(0, 5.3, 0);
  const streetLampMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const bulbInst = new THREE.InstancedMesh(bulbGeo, streetLampMat, lampPositions.length);

  lampPositions.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, bulbInst);

  // 4. Zone Ring Markers on ground (clickable/walkable indicators)
  const ringGeo = new THREE.RingGeometry(1.15, 1.45, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const zoneMeshes: THREE.Mesh[] = [];
  for (const z of zones) {
    const color =
      z.kind === 'bank'
        ? 0xf59e0b
        : z.kind === 'hospital'
          ? 0xef4444
          : z.kind === 'job_hub'
            ? 0x22c55e
            : z.kind === 'dealership'
              ? 0x3b82f6
              : 0x38bdf8;
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.78 });
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.position.set(z.x, 0.09, z.z);
    group.add(ring);
    zoneMeshes.push(ring);
  }

  // Dynamic Mission Waypoint Beacon (for active jobs)
  const missionBeacon = new THREE.Group();
  missionBeacon.visible = false;
  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 1.3, 18, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  );
  beaconBeam.position.y = 9;
  const beaconRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide }),
  );
  beaconRing.position.y = 0.1;
  beaconRing.scale.setScalar(1.4);
  missionBeacon.add(beaconBeam, beaconRing);
  group.add(missionBeacon);

  const updateDynamicProps = (time: number) => {
    const pulseScale = 1 + Math.sin(time * 3.2) * 0.08;
    zoneMeshes.forEach((r) => r.scale.setScalar(pulseScale));
    if (missionBeacon.visible) {
      missionBeacon.rotation.y = time * 1.4;
      beaconRing.scale.setScalar(1.35 + Math.sin(time * 4) * 0.18);
    }
  };

  return {
    group,
    colliders,
    zones,
    roadRects,
    buildingsForMinimap,
    streetLampMat,
    missionBeacon,
    updateDynamicProps,
  };
}
