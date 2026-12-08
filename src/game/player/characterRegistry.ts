import type { CharacterAppearance } from '../../shared/types';

export interface CharacterModelDefinition {
  id: string;
  label: string;
  roleLabel: string;
  gender: 'female' | 'male';
  sourceUrl: string;
  glbUrl: string;
  dffName: string;
  txdName: string;
  proportions: {
    heightScale: number;
    shoulderWidth: number;
    hipWidth: number;
    torsoDepth: number;
    armThickness: number;
    legThickness: number;
    hairStyle: 'long' | 'short';
  };
  defaultAppearance: CharacterAppearance;
}

const REGISTRY = new Map<string, CharacterModelDefinition>();

export function registerCharacterModel(def: CharacterModelDefinition): void {
  REGISTRY.set(def.id, def);
}

export function getCharacterModel(id: string | undefined): CharacterModelDefinition {
  if (id && REGISTRY.has(id)) {
    return REGISTRY.get(id)!;
  }
  return REGISTRY.get('man_casual_02')!;
}

export function listCharacterModels(): CharacterModelDefinition[] {
  return Array.from(REGISTRY.values());
}

// Teste 01 — Personagem Feminino
registerCharacterModel({
  id: 'girl_casual_01',
  label: 'Feminino — Teste 01',
  roleLabel: 'Girl in Casual Clothes',
  gender: 'female',
  sourceUrl: 'https://libertycity.net/files/gta-san-andreas/177553-girl-in-casual-clothes.html',
  glbUrl: '/assets/models/girl_casual_01.glb',
  dffName: 'feminino.dff',
  txdName: 'feminino.txd',
  proportions: {
    heightScale: 0.96,
    shoulderWidth: 0.39,
    hipWidth: 0.43,
    torsoDepth: 0.22,
    armThickness: 0.11,
    legThickness: 0.15,
    hairStyle: 'long',
  },
  defaultAppearance: {
    modelId: 'girl_casual_01',
    skinColor: '#d9a077',
    shirtColor: '#e11d48',
    pantsColor: '#1e3a5f',
    shoesColor: '#f8fafc',
    hatStyle: 'none',
    hatColor: '#be123c',
    glasses: false,
  },
});

// Teste 02 — Personagem Masculino
registerCharacterModel({
  id: 'man_casual_02',
  label: 'Masculino — Teste 02',
  roleLabel: 'Man in Casual Clothes v1',
  gender: 'male',
  sourceUrl: 'https://www.gtaall.com/gta-san-andreas/skins/184567-man-in-casual-clothes-v1.html',
  glbUrl: '/assets/models/man_casual_02.glb',
  dffName: 'masculino.dff',
  txdName: 'masculino.txd',
  proportions: {
    heightScale: 1.0,
    shoulderWidth: 0.48,
    hipWidth: 0.41,
    torsoDepth: 0.26,
    armThickness: 0.14,
    legThickness: 0.17,
    hairStyle: 'short',
  },
  defaultAppearance: {
    modelId: 'man_casual_02',
    skinColor: '#8d5524',
    shirtColor: '#16a34a',
    pantsColor: '#1e293b',
    shoesColor: '#f8fafc',
    hatStyle: 'cap',
    hatColor: '#15803d',
    glasses: false,
  },
});
