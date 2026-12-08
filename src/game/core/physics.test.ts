import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDelta,
  computeVehicleSeatWorldPos,
  getDistrictName,
  formatInGameClock,
  resolveHorizontalCircleAABB,
  stepPlayerKinematics,
  stepVehicleKinematics,
  raycastCameraDistance,
  clampCameraDistance,
  applyWheelZoom,
  applyPinchZoom,
  VEHICLE_CATALOG,
} from './physics';

test('clampDelta caps frame steps at 0.05s', () => {
  assert.equal(clampDelta(0.25), 0.05);
  assert.equal(clampDelta(0.016), 0.016);
  assert.equal(clampDelta(-1), 0.016);
});

test('getDistrictName resolves Los Santos districts cleanly', () => {
  assert.equal(getDistrictName(-35, 35), 'Guetto Sul (Grove)');
  assert.equal(getDistrictName(0, -35), 'Centro Financeiro');
  assert.equal(getDistrictName(35, 35), 'Orla Sul & Docas');
});

test('formatInGameClock formats 24h clock properly', () => {
  assert.equal(formatInGameClock(14.5), '14:30');
  assert.equal(formatInGameClock(25.25), '01:15');
});

test('resolveHorizontalCircleAABB pushes actor outside building wall', () => {
  const wall = [{ id: 'w1', minX: -2, maxX: 2, minY: 0, maxY: 6, minZ: -2, maxZ: 2 }];
  const res = resolveHorizontalCircleAABB(1.8, 0, 0.5, wall);
  assert.equal(res.collided, true);
  assert.ok(res.x >= 2.49);
});

test('stepPlayerKinematics handles walk, sprint stamina drain, and jump', () => {
  const initial = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rotY: 0,
    grounded: true,
    coyoteTimer: 0.1,
    stamina: 100,
  };
  const step1 = stepPlayerKinematics(
    initial,
    { forward: 1, strafe: 0, sprint: true, crouch: false, jumpBuffered: true, cameraYaw: 0 },
    0.05,
    [],
  );
  assert.equal(step1.jumped, true);
  assert.ok(step1.state.vy > 0);
  assert.ok(step1.state.stamina < 100);
  assert.ok(step1.state.z < 0);
});

test('stepVehicleKinematics accelerates and consumes fuel', () => {
  const def = VEHICLE_CATALOG.lowrider;
  const v0 = { x: 0, z: 0, rotY: 0, speed: 0, fuel: 50 };
  const res = stepVehicleKinematics(v0, def, 1, 0, false, 0.05, []);
  assert.ok(res.state.speed > 0);
  assert.ok(res.state.fuel < 50);
  assert.ok(res.state.z > 0);
});

test('computeVehicleSeatWorldPos rotates local LHS driver seat accurately with vehicle yaw', () => {
  const seat0 = computeVehicleSeatWorldPos(10, 20, 0, { x: 0.36, y: -0.24, z: -0.1 });
  assert.ok(Math.abs(seat0.x - 10.36) < 1e-6);
  assert.equal(seat0.y, -0.24);
  assert.ok(Math.abs(seat0.z - 19.9) < 1e-6);

  const seat90 = computeVehicleSeatWorldPos(10, 20, Math.PI / 2, { x: 0.36, y: -0.24, z: -0.1 });
  assert.ok(Math.abs(seat90.x - 9.9) < 1e-6);
  assert.ok(Math.abs(seat90.z - (20 - 0.36)) < 1e-6);

  const moto180 = computeVehicleSeatWorldPos(-16, 22, Math.PI, { x: 0, y: -0.06, z: -0.2 });
  assert.ok(Math.abs(moto180.x - -16) < 1e-6);
  assert.equal(moto180.y, -0.06);
  assert.ok(Math.abs(moto180.z - 22.2) < 1e-6);
});

test('raycastCameraDistance pulls camera in before wall', () => {
  const wall = [{ id: 'b1', minX: -5, maxX: 5, minY: 0, maxY: 8, minZ: 3, maxZ: 7, blocksCamera: true }];
  const dist = raycastCameraDistance(0, 1.5, 0, 0, 0, 1, 7, wall);
  assert.ok(dist < 7);
  assert.ok(dist >= 1.2);
});

test('applyWheelZoom zooms in on scroll up and out on scroll down within bounds', () => {
  const closer = applyWheelZoom(6.8, -120, 0, false);
  const farther = applyWheelZoom(6.8, 120, 0, false);
  assert.ok(closer < 6.8);
  assert.ok(farther > 6.8);
  assert.equal(applyWheelZoom(2.2, -500, 0, false), 2.2);
  assert.equal(applyWheelZoom(18.0, 500, 0, false), 18.0);
  assert.equal(applyWheelZoom(5.0, -500, 0, true), 3.6);
  assert.equal(clampCameraDistance(25, true), 22.0);
});

test('applyPinchZoom zooms in when fingers spread and out when fingers pinch', () => {
  const zoomedIn = applyPinchZoom(8.0, 100, 160, false);
  assert.ok(zoomedIn < 8.0);
  assert.ok(Math.abs(zoomedIn - 5.0) < 1e-6);

  const zoomedOut = applyPinchZoom(5.0, 160, 100, false);
  assert.ok(zoomedOut > 5.0);
  assert.ok(Math.abs(zoomedOut - 8.0) < 1e-6);

  // Ignores degenerate zero-span noise
  assert.equal(applyPinchZoom(6.8, 2, 50, false), 6.8);
});

