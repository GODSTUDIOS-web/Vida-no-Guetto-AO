import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canDeposit,
  canWithdraw,
  canTransfer,
  computeJobPayout,
  applyXpProgress,
  canPurchaseProperty,
  computeRefuelCost,
} from './economy';
import type { CharacterProfile, OwnedVehicle, PropertyItem } from '../../shared/types';

const mockChar: CharacterProfile = {
  id: 'c1',
  userId: 'u1',
  name: 'CJ_Guetto',
  role: 'player',
  level: 1,
  xp: 50,
  hp: 100,
  maxHp: 100,
  stamina: 100,
  cash: 1200,
  bankBalance: 5000,
  jobId: 'delivery',
  jobLevel: 2,
  appearance: {
    modelId: 'man_casual_02',
    skinColor: '#8d5524',
    shirtColor: '#16a34a',
    pantsColor: '#1e293b',
    shoesColor: '#f8fafc',
    hatStyle: 'cap',
    hatColor: '#16a34a',
    glasses: false,
  },
  spouseName: null,
  friends: [],
  warnings: 0,
  bannedUntil: null,
};

test('bank deposit and withdrawal enforce valid amounts and balances', () => {
  assert.equal(canDeposit(1200, 500).ok, true);
  assert.equal(canDeposit(1200, 1500).ok, false);
  assert.equal(canDeposit(1200, -10).ok, false);
  assert.equal(canWithdraw(5000, 2000).ok, true);
  assert.equal(canWithdraw(5000, 6000).ok, false);
});

test('bank transfer rejects self-transfer and insufficient funds', () => {
  assert.equal(canTransfer(mockChar, 'CJ_Guetto', 100).ok, false);
  assert.equal(canTransfer(mockChar, 'Sweet_LS', 1000).ok, true);
  assert.equal(canTransfer(mockChar, 'Sweet_LS', 9000).ok, false);
});

test('job payout and XP progression scale accurately', () => {
  assert.equal(computeJobPayout(500, 2, 1.0), 560);
  const prog = applyXpProgress(1, 50, 80);
  assert.equal(prog.level, 2);
  assert.equal(prog.xp, 30);
});

test('property purchase and refuel cost checks work', () => {
  const prop: PropertyItem = {
    id: 'p1',
    name: 'Casa Grove 12',
    district: 'Guetto Sul (Grove)',
    type: 'house',
    price: 6000,
    rentPerCycle: 250,
    hasGarage: true,
    x: -30,
    z: 30,
    ownerId: null,
    ownerName: null,
    rentedById: null,
    decorTheme: 'classic',
  };
  assert.equal(canPurchaseProperty(mockChar, prop).ok, true);

  const veh: OwnedVehicle = {
    id: 'v1',
    ownerId: 'c1',
    modelKey: 'lowrider',
    name: 'Savanna Lowrider',
    color: '#16a34a',
    fuel: 60,
    maxFuel: 100,
    x: 0,
    y: 0,
    z: 0,
    rotY: 0,
    inGarage: false,
  };
  assert.deepEqual(computeRefuelCost(veh, 5), { missing: 40, cost: 200 });
});
