import test from 'node:test';
import assert from 'node:assert/strict';
import { getCharacterModel, listCharacterModels, registerCharacterModel } from './characterRegistry';

test('characterRegistry ships Teste 01 female and Teste 02 male models', () => {
  const models = listCharacterModels();
  assert.ok(models.length >= 2);
  const fem = getCharacterModel('girl_casual_01');
  const male = getCharacterModel('man_casual_02');
  assert.equal(fem.gender, 'female');
  assert.equal(male.gender, 'male');
  assert.ok(fem.glbUrl.endsWith('girl_casual_01.glb'));
  assert.ok(male.glbUrl.endsWith('man_casual_02.glb'));
  assert.ok(fem.proportions.shoulderWidth < male.proportions.shoulderWidth);
});

test('characterRegistry supports adding future models without core edits', () => {
  registerCharacterModel({
    id: 'custom_test_03',
    label: 'Custom 03',
    roleLabel: 'Future Skin',
    gender: 'male',
    sourceUrl: 'https://example.com',
    glbUrl: '/assets/models/custom_test_03.glb',
    dffName: 'custom.dff',
    txdName: 'custom.txd',
    proportions: {
      heightScale: 1.02,
      shoulderWidth: 0.5,
      hipWidth: 0.42,
      torsoDepth: 0.26,
      armThickness: 0.14,
      legThickness: 0.17,
      hairStyle: 'short',
    },
    defaultAppearance: {
      modelId: 'custom_test_03',
      skinColor: '#c68642',
      shirtColor: '#2563eb',
      pantsColor: '#0f172a',
      shoesColor: '#ffffff',
      hatStyle: 'none',
      hatColor: '#000000',
      glasses: false,
    },
  });
  assert.equal(getCharacterModel('custom_test_03').label, 'Custom 03');
});
