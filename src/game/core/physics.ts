import type { AABBCollider, DistrictBounds, VehicleDefinition } from '../../shared/types';

export const WORLD_HALF_EXTENT = 86;

export const DISTRICTS: DistrictBounds[] = [
  { id: 'guetto', name: 'Guetto Sul (Grove)', minX: -90, maxX: -5, minZ: 5, maxZ: 90, accentColor: '#22c55e' },
  { id: 'downtown', name: 'Centro Financeiro', minX: -90, maxX: 90, minZ: -90, maxZ: 5, accentColor: '#f59e0b' },
  { id: 'orla', name: 'Orla Sul & Docas', minX: -5, maxX: 90, minZ: 5, maxZ: 90, accentColor: '#0ea5e9' },
];

export const VEHICLE_CATALOG: Record<VehicleDefinition['modelKey'], VehicleDefinition> = {
  lowrider: {
    id: 'cat_lowrider',
    modelKey: 'lowrider',
    name: 'Savanna Lowrider',
    price: 8500,
    maxSpeed: 24,
    acceleration: 15,
    handling: 2.6,
    color: '#16a34a',
    fuelCapacity: 100,
  },
  sedan: {
    id: 'cat_sedan',
    modelKey: 'sedan',
    name: 'Premier Urbano',
    price: 5200,
    maxSpeed: 22,
    acceleration: 13,
    handling: 2.8,
    color: '#3b82f6',
    fuelCapacity: 100,
  },
  sport: {
    id: 'cat_sport',
    modelKey: 'sport',
    name: 'Banshee GT',
    price: 18500,
    maxSpeed: 31,
    acceleration: 20,
    handling: 3.1,
    color: '#ef4444',
    fuelCapacity: 90,
  },
  moto: {
    id: 'cat_moto',
    modelKey: 'moto',
    name: 'Sanchez Guetto',
    price: 3400,
    maxSpeed: 25,
    acceleration: 18,
    handling: 3.5,
    color: '#f59e0b',
    fuelCapacity: 60,
  },
  van: {
    id: 'cat_van',
    modelKey: 'van',
    name: 'Boxville Entregas',
    price: 6800,
    maxSpeed: 19,
    acceleration: 10,
    handling: 2.2,
    color: '#e2e8f0',
    fuelCapacity: 120,
  },
};

export function clampDelta(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0.016;
  return Math.min(rawDt, 0.05);
}

export function getDistrictName(x: number, z: number): string {
  for (const d of DISTRICTS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d.name;
    }
  }
  return 'Los Santos';
}

export function formatInGameClock(hours24: number): string {
  const normalized = ((hours24 % 24) + 24) % 24;
  const hh = Math.floor(normalized);
  const mm = Math.floor((normalized - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export interface PlayerMoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  sprint: boolean;
  crouch: boolean;
  jumpBuffered: boolean;
  cameraYaw: number;
}

export interface PlayerKinematicState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  grounded: boolean;
  coyoteTimer: number;
  stamina: number;
}

export function resolveHorizontalCircleAABB(
  x: number,
  z: number,
  radius: number,
  colliders: AABBCollider[],
  actorY = 0,
  actorHeight = 1.8,
): { x: number; z: number; collided: boolean } {
  let nx = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, x));
  let nz = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, z));
  let collided = nx !== x || nz !== z;

  for (const c of colliders) {
    if (actorY >= c.maxY - 0.05 || actorY + actorHeight <= c.minY + 0.05) {
      continue;
    }
    const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      collided = true;
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside AABB center fallback: push out along nearest axis
        const penLeft = Math.abs(nx - c.minX);
        const penRight = Math.abs(c.maxX - nx);
        const penTop = Math.abs(nz - c.minZ);
        const penBottom = Math.abs(c.maxZ - nz);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) nx = c.minX - radius;
        else if (minPen === penRight) nx = c.maxX + radius;
        else if (minPen === penTop) nz = c.minZ - radius;
        else nz = c.maxZ + radius;
      }
    }
  }
  return { x: nx, z: nz, collided };
}

export function stepPlayerKinematics(
  state: PlayerKinematicState,
  input: PlayerMoveInput,
  dt: number,
  colliders: AABBCollider[],
): { state: PlayerKinematicState; jumped: boolean; landed: boolean; speed: number } {
  const next = { ...state };
  let jumped = false;
  let landed = false;

  const moveLen = Math.hypot(input.forward, input.strafe);
  const canSprint = input.sprint && !input.crouch && next.stamina > 2 && moveLen > 0.1;

  if (canSprint) {
    next.stamina = Math.max(0, next.stamina - dt * 18);
  } else {
    next.stamina = Math.min(100, next.stamina + dt * 14);
  }

  const maxSpeed = input.crouch ? 2.6 : canSprint ? 9.2 : 5.4;

  // Camera-relative movement direction
  // cameraYaw = 0 means camera sits at +Z looking toward -Z
  const sinY = Math.sin(input.cameraYaw);
  const cosY = Math.cos(input.cameraYaw);
  const forwardX = -sinY;
  const forwardZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  let wishX = forwardX * input.forward + rightX * input.strafe;
  let wishZ = forwardZ * input.forward + rightZ * input.strafe;
  const wishMag = Math.hypot(wishX, wishZ);
  if (wishMag > 0.001) {
    wishX /= wishMag;
    wishZ /= wishMag;
    const targetRot = Math.atan2(wishX, wishZ);
    let diff = targetRot - next.rotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    next.rotY += diff * (1 - Math.exp(-14 * dt));
  }

  const targetVx = wishX * maxSpeed * Math.min(1, moveLen);
  const targetVz = wishZ * maxSpeed * Math.min(1, moveLen);
  const accelFactor = 1 - Math.exp(-(next.grounded ? 14 : 5) * dt);
  next.vx += (targetVx - next.vx) * accelFactor;
  next.vz += (targetVz - next.vz) * accelFactor;

  if (next.grounded) {
    next.coyoteTimer = 0.11;
  } else {
    next.coyoteTimer = Math.max(0, next.coyoteTimer - dt);
  }

  if (input.jumpBuffered && next.coyoteTimer > 0) {
    next.vy = 7.4;
    next.grounded = false;
    next.coyoteTimer = 0;
    jumped = true;
  }

  // Gravity
  next.vy -= 21 * dt;
  next.y += next.vy * dt;

  // Ground plane y = 0
  if (next.y <= 0) {
    if (!next.grounded && next.vy < -2.2) {
      landed = true;
    }
    next.y = 0;
    next.vy = 0;
    next.grounded = true;
  }

  const posResolved = resolveHorizontalCircleAABB(
    next.x + next.vx * dt,
    next.z + next.vz * dt,
    0.45,
    colliders,
    next.y,
    input.crouch ? 1.2 : 1.8,
  );
  next.x = posResolved.x;
  next.z = posResolved.z;

  const speed = Math.hypot(next.vx, next.vz);
  return { state: next, jumped, landed, speed };
}

export interface VehicleKinematicState {
  x: number;
  z: number;
  rotY: number;
  speed: number;
  fuel: number;
}

export function stepVehicleKinematics(
  state: VehicleKinematicState,
  def: VehicleDefinition,
  throttle: number, // -1..1
  steer: number, // -1..1
  handbrake: boolean,
  dt: number,
  colliders: AABBCollider[],
): { state: VehicleKinematicState; crashed: boolean } {
  const next = { ...state };

  const hasFuel = next.fuel > 0;
  const effectiveThrottle = hasFuel ? throttle : 0;

  if (handbrake) {
    next.speed *= Math.exp(-6.5 * dt);
  } else if (Math.abs(effectiveThrottle) > 0.05) {
    const accel = effectiveThrottle > 0 ? def.acceleration : def.acceleration * 0.75;
    next.speed += effectiveThrottle * accel * dt;
    next.fuel = Math.max(0, next.fuel - Math.abs(effectiveThrottle) * dt * 0.55);
  } else {
    next.speed *= Math.exp(-2.2 * dt);
  }

  next.speed = Math.max(-def.maxSpeed * 0.45, Math.min(def.maxSpeed, next.speed));

  const steerFactor = Math.min(1, Math.abs(next.speed) / 4.5);
  const reverseSign = next.speed >= -0.2 ? 1 : -1;
  next.rotY -= steer * def.handling * steerFactor * reverseSign * dt;

  const dirX = Math.sin(next.rotY);
  const dirZ = Math.cos(next.rotY);
  const nextX = next.x + dirX * next.speed * dt;
  const nextZ = next.z + dirZ * next.speed * dt;

  const resolved = resolveHorizontalCircleAABB(nextX, nextZ, 1.45, colliders, 0, 1.8);
  let crashed = false;
  if (resolved.collided && Math.abs(next.speed) > 6) {
    crashed = true;
    next.speed *= -0.25;
  } else if (resolved.collided) {
    next.speed *= 0.2;
  }

  next.x = resolved.x;
  next.z = resolved.z;

  return { state: next, crashed };
}

export interface LocalSeatOffset {
  x: number;
  y: number;
  z: number;
}

/**
 * Projects a vehicle-local seat offset into world coordinates around vehicle yaw (rotY).
 * Matches Three.js right-handed +Y rotation where local +Z is forward (+sin(rotY), 0, +cos(rotY))
 * and local +X is driver-side LHS (+cos(rotY), 0, -sin(rotY)).
 */
export function computeVehicleSeatWorldPos(
  vehicleX: number,
  vehicleZ: number,
  vehicleRotY: number,
  seatOffset: LocalSeatOffset,
): { x: number; y: number; z: number } {
  const cos = Math.cos(vehicleRotY);
  const sin = Math.sin(vehicleRotY);
  return {
    x: vehicleX + seatOffset.x * cos + seatOffset.z * sin,
    y: seatOffset.y,
    z: vehicleZ - seatOffset.x * sin + seatOffset.z * cos,
  };
}

export function raycastCameraDistance(
  targetX: number,
  targetY: number,
  targetZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  desiredDist: number,
  colliders: AABBCollider[],
): number {
  let minHit = desiredDist;
  for (const c of colliders) {
    if (c.blocksCamera === false) continue;
    // Slab intersection test
    let tmin = 0;
    let tmax = desiredDist;

    const axes: Array<[number, number, number, number]> = [
      [targetX, dirX, c.minX, c.maxX],
      [targetY, dirY, c.minY, c.maxY],
      [targetZ, dirZ, c.minZ, c.maxZ],
    ];
    let hit = true;
    for (const [orig, dir, minB, maxB] of axes) {
      if (Math.abs(dir) < 1e-6) {
        if (orig < minB || orig > maxB) {
          hit = false;
          break;
        }
      } else {
        const ood = 1 / dir;
        let t1 = (minB - orig) * ood;
        let t2 = (maxB - orig) * ood;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          hit = false;
          break;
        }
      }
    }
    if (hit && tmin > 0.3 && tmin < minHit) {
      minHit = Math.max(1.2, tmin - 0.35);
    }
  }
  return minHit;
}

export const CAMERA_ZOOM_BOUNDS = {
  footMin: 2.2,
  footMax: 18.0,
  vehicleMin: 3.6,
  vehicleMax: 22.0,
} as const;

export function clampCameraDistance(dist: number, inVehicle: boolean): number {
  const min = inVehicle ? CAMERA_ZOOM_BOUNDS.vehicleMin : CAMERA_ZOOM_BOUNDS.footMin;
  const max = inVehicle ? CAMERA_ZOOM_BOUNDS.vehicleMax : CAMERA_ZOOM_BOUNDS.footMax;
  if (!Number.isFinite(dist)) return inVehicle ? 7.4 : 6.8;
  return Math.max(min, Math.min(max, dist));
}

export function applyWheelZoom(
  currentDist: number,
  deltaY: number,
  deltaMode = 0,
  inVehicle = false,
  ctrlKey = false,
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return clampCameraDistance(currentDist, inVehicle);
  }
  const normDelta = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 120 : deltaY;
  const factor = ctrlKey ? 0.024 : 0.0055;
  const step = Math.max(-2.5, Math.min(2.5, normDelta * factor));
  return clampCameraDistance(currentDist + step, inVehicle);
}

export function applyPinchZoom(
  currentDist: number,
  prevSpanPx: number,
  nextSpanPx: number,
  inVehicle = false,
): number {
  if (!Number.isFinite(prevSpanPx) || !Number.isFinite(nextSpanPx) || prevSpanPx <= 4 || nextSpanPx <= 4) {
    return clampCameraDistance(currentDist, inVehicle);
  }
  const rawRatio = prevSpanPx / nextSpanPx;
  const clampedRatio = Math.max(0.55, Math.min(1.85, rawRatio));
  return clampCameraDistance(currentDist * clampedRatio, inVehicle);
}

