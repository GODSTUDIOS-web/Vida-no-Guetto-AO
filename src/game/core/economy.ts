import type { CharacterProfile, OwnedVehicle, PropertyItem } from '../../shared/types';

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

export function validatePositiveAmount(amount: number): ValidationResult {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Informe um valor válido maior que zero.' };
  }
  if (Math.floor(amount) !== amount && Math.round(amount * 100) !== amount * 100) {
    return { ok: false, error: 'Valor inválido.' };
  }
  return { ok: true };
}

export function canDeposit(cash: number, amount: number): ValidationResult {
  const check = validatePositiveAmount(amount);
  if (!check.ok) return check;
  if (cash < amount) {
    return { ok: false, error: 'Dinheiro insuficiente na carteira.' };
  }
  return { ok: true };
}

export function canWithdraw(bankBalance: number, amount: number): ValidationResult {
  const check = validatePositiveAmount(amount);
  if (!check.ok) return check;
  if (bankBalance < amount) {
    return { ok: false, error: 'Saldo bancário insuficiente.' };
  }
  return { ok: true };
}

export function canTransfer(sender: CharacterProfile, recipientName: string, amount: number): ValidationResult {
  const check = validatePositiveAmount(amount);
  if (!check.ok) return check;
  const trimmed = recipientName.trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe o nome do destinatário.' };
  }
  if (trimmed.toLowerCase() === sender.name.toLowerCase()) {
    return { ok: false, error: 'Não é possível transferir para você mesmo.' };
  }
  if (sender.bankBalance < amount) {
    return { ok: false, error: 'Saldo bancário insuficiente para transferência.' };
  }
  return { ok: true };
}

export function computeJobPayout(baseSalary: number, jobLevel: number, multiplier: number): number {
  const levelBonus = 1 + Math.max(0, jobLevel - 1) * 0.12;
  return Math.round(baseSalary * levelBonus * Math.max(0.5, multiplier));
}

export function applyXpProgress(level: number, xp: number, gainedXp: number): { level: number; xp: number } {
  let nextLevel = level;
  let nextXp = xp + gainedXp;
  while (nextXp >= nextLevel * 100) {
    nextXp -= nextLevel * 100;
    nextLevel += 1;
  }
  return { level: nextLevel, xp: nextXp };
}

export function canPurchaseProperty(char: CharacterProfile, prop: PropertyItem): ValidationResult {
  if (prop.ownerId) {
    return { ok: false, error: 'Esta propriedade já possui proprietário.' };
  }
  if (char.bankBalance + char.cash < prop.price) {
    return { ok: false, error: 'Fundos insuficientes (carteira + banco).' };
  }
  return { ok: true };
}

export function computeRefuelCost(vehicle: OwnedVehicle, pricePerLiter = 5): { missing: number; cost: number } {
  const missing = Math.max(0, Math.round(vehicle.maxFuel - vehicle.fuel));
  return { missing, cost: missing * pricePerLiter };
}
