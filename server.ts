import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { GameStore, hashPassword, verifyPassword } from './src/server/store';
import {
  applyXpProgress,
  canDeposit,
  canPurchaseProperty,
  canTransfer,
  canWithdraw,
  computeJobPayout,
  computeRefuelCost,
} from './src/game/core/economy';
import { VEHICLE_CATALOG } from './src/game/core/physics';
import type { CharacterProfile, ChatChannel, ChatMessage, OwnedVehicle, RemotePlayerState } from './src/shared/types';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

const store = new GameStore();

// Simple in-memory rate limiter per IP+route bucket
const rateMap = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const rec = rateMap.get(key);
    if (!rec || now > rec.resetAt) {
      rateMap.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (rec.count >= maxPerMinute) {
      return res.status(429).json({ error: 'Muitas requisições. Aguarde alguns segundos.' });
    }
    rec.count += 1;
    next();
  };
}

function getAuthToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return typeof req.query.token === 'string' ? req.query.token : undefined;
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const found = store.getSession(getAuthToken(req));
  if (!found) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
  if (found.character.bannedUntil && found.character.bannedUntil > Date.now()) {
    return res.status(403).json({ error: 'Personagem suspenso pela moderação.' });
  }
  (req as express.Request & { auth: { userId: string; character: CharacterProfile; token: string } }).auth = {
    userId: found.session.userId,
    character: found.character,
    token: found.session.token,
  };
  next();
}

function getAuth(req: express.Request) {
  return (req as express.Request & { auth: { userId: string; character: CharacterProfile; token: string } }).auth;
}

// --- AUTH ROUTES ---
app.post('/api/auth/guest', (_req, res) => {
  const demoChar = store.db.characters[0];
  const session = store.createSession(demoChar.userId, demoChar.id);
  res.json({ token: session.token, character: demoChar });
});

app.post('/api/auth/register', rateLimit(20), (req, res) => {
  const { username, email, password, characterName } = req.body ?? {};
  if (!username || !email || !password || !characterName) {
    return res.status(400).json({ error: 'Preencha usuário, e-mail, senha e nome do personagem.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'A senha precisa ter pelo menos 6 caracteres.' });
  }
  const exists = store.db.users.find(
    (u) => u.username.toLowerCase() === String(username).trim().toLowerCase(),
  );
  if (exists) {
    return res.status(409).json({ error: 'Este nome de usuário já existe.' });
  }
  const userId = `user_${crypto.randomUUID().slice(0, 8)}`;
  const charId = `char_${crypto.randomUUID().slice(0, 8)}`;
  const recoveryCode = `LS-${Math.floor(1000 + Math.random() * 9000)}`;

  store.db.users.push({
    id: userId,
    username: String(username).trim(),
    email: String(email).trim(),
    passwordHash: hashPassword(String(password)),
    role: 'player',
    recoveryCode,
    createdAt: new Date().toISOString(),
  });

  const newChar: CharacterProfile = {
    id: charId,
    userId,
    name: String(characterName).trim().slice(0, 24),
    role: 'player',
    level: 1,
    xp: 0,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    hunger: 100,
    thirst: 100,
    cash: 1000,
    bankBalance: 2500,
    jobId: 'entregador',
    jobLevel: 1,
    appearance: {
      modelId: 'man_casual_02',
      skinColor: '#8d5524',
      shirtColor: '#16a34a',
      pantsColor: '#1e293b',
      shoesColor: '#f8fafc',
      hatStyle: 'cap',
      hatColor: '#15803d',
      glasses: false,
    },
    spouseName: null,
    friends: [],
    warnings: 0,
    bannedUntil: null,
  };
  store.db.characters.push(newChar);
  store.db.inventories[charId] = [
    {
      id: `item_${crypto.randomUUID().slice(0, 6)}`,
      name: 'Camiseta Inicial LS',
      category: 'clothing',
      quantity: 1,
      equipped: true,
      stored: false,
      effectLabel: 'Roupa padrão',
    },
    {
      id: `item_${crypto.randomUUID().slice(0, 6)}`,
      name: 'Lata Sprunk Gelada',
      category: 'consumable',
      quantity: 2,
      equipped: false,
      stored: false,
      effectLabel: '+25 HP ao usar',
    },
  ];
  store.db.transactions[charId] = [
    {
      id: `tx_${crypto.randomUUID().slice(0, 6)}`,
      type: 'salary',
      amount: 2500,
      description: 'Crédito inicial de abertura de conta',
      createdAt: new Date().toISOString(),
    },
  ];
  const session = store.createSession(userId, charId);
  res.json({ token: session.token, character: newChar, recoveryCode });
});

app.post('/api/auth/login', rateLimit(30), (req, res) => {
  const { username, password } = req.body ?? {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Informe usuário e senha.' });
  }
  const user = store.db.users.find(
    (u) => u.username.toLowerCase() === String(username).trim().toLowerCase(),
  );
  if (!user || !verifyPassword(String(password), user.passwordHash)) {
    return res.status(401).json({ error: 'Credenciais inválidas.' });
  }
  const character = store.db.characters.find((c) => c.userId === user.id);
  if (!character) {
    return res.status(404).json({ error: 'Personagem não encontrado.' });
  }
  if (character.bannedUntil && character.bannedUntil > Date.now()) {
    return res.status(403).json({ error: 'Conta banida pela administração.' });
  }
  const session = store.createSession(user.id, character.id);
  res.json({ token: session.token, character });
});

app.post('/api/auth/recover', rateLimit(15), (req, res) => {
  const { username, recoveryCode, newPassword } = req.body ?? {};
  if (!username || !recoveryCode || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Dados inválidos para recuperação.' });
  }
  const user = store.db.users.find(
    (u) => u.username.toLowerCase() === String(username).trim().toLowerCase(),
  );
  if (!user || user.recoveryCode !== String(recoveryCode).trim()) {
    return res.status(400).json({ error: 'Código de recuperação incorreto.' });
  }
  user.passwordHash = hashPassword(String(newPassword));
  store.save();
  res.json({ ok: true, message: 'Senha redefinida com sucesso.' });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ character: getAuth(req).character });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  const token = getAuth(req).token;
  store.db.sessions = store.db.sessions.filter((s) => s.token !== token);
  store.save();
  res.json({ ok: true });
});

// --- PLAYER SYNC (HTTP POLLING MULTIPLAYER) ---
app.post('/api/player/sync', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const { x, y, z, rotY, anim, animClipId, animSpeed, inVehicleId, hp, hunger, thirst } = req.body ?? {};
  const now = Date.now();

  const safeAnim = typeof anim === 'string' && /^[a-z_]{1,24}$/.test(anim) ? anim : 'idle';
  const safeClipId =
    typeof animClipId === 'string' && /^[a-z0-9_:-]{1,64}$/i.test(animClipId) ? animClipId : undefined;
  const safeSpeed =
    typeof animSpeed === 'number' && Number.isFinite(animSpeed)
      ? Math.max(0.2, Math.min(3.0, Number(animSpeed.toFixed(2))))
      : 1.0;

  if (typeof x === 'number' && typeof z === 'number') {
    store.db.positions[character.id] = {
      id: character.id,
      name: character.name,
      x: Math.max(-90, Math.min(90, x)),
      y: Math.max(0, Math.min(30, Number(y) || 0)),
      z: Math.max(-90, Math.min(90, z)),
      rotY: Number(rotY) || 0,
      anim: safeAnim as RemotePlayerState['anim'],
      animClipId: safeClipId,
      animSpeed: safeSpeed,
      inVehicleId: inVehicleId || null,
      appearance: character.appearance,
      lastSeen: now,
    };
  }
  if (typeof hp === 'number' && Number.isFinite(hp)) {
    character.hp = Math.max(0, Math.min(character.maxHp, Math.round(hp)));
  }
  if (typeof hunger === 'number' && Number.isFinite(hunger)) {
    character.hunger = Math.max(0, Math.min(100, Math.round(hunger)));
  }
  if (typeof thirst === 'number' && Number.isFinite(thirst)) {
    character.thirst = Math.max(0, Math.min(100, Math.round(thirst)));
  }

  // Prune stale human players older than 45s while keeping simulated citizens alive
  store.tickSimulatedCitizens();
  const activePlayers: RemotePlayerState[] = [];
  for (const [id, p] of Object.entries(store.db.positions)) {
    if (!p.isNpcCitizen && now - p.lastSeen > 45_000) {
      delete store.db.positions[id];
      continue;
    }
    if (id !== character.id) {
      activePlayers.push(p);
    }
  }

  res.json({
    players: activePlayers,
    serverSettings: store.db.serverSettings,
    character,
    serverTime: now,
  });
});

app.post('/api/player/character', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const { name, appearance } = req.body ?? {};
  if (typeof name === 'string' && name.trim().length >= 3) {
    character.name = name.trim().slice(0, 24);
  }
  if (appearance && typeof appearance === 'object') {
    character.appearance = {
      ...character.appearance,
      ...appearance,
    };
  }
  store.save();
  res.json({ character });
});

app.post('/api/player/respawn', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  character.hp = character.maxHp;
  character.stamina = 100;
  character.hunger = 100;
  character.thirst = 100;
  store.save();
  res.json({ character });
});

// --- CHAT ROUTES ---
app.get('/api/chat/messages', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const px = Number(req.query.x ?? 0);
  const pz = Number(req.query.z ?? 0);
  const visible = store.db.chatMessages
    .filter((m) => {
      if (m.channel === 'global') return true;
      if (m.channel === 'private') {
        return m.senderName === character.name || m.recipientName === character.name;
      }
      const dist = Math.hypot(m.x - px, m.z - pz);
      return dist <= 32;
    })
    .slice(-40);
  res.json({ messages: visible });
});

app.post('/api/chat/send', requireAuth, rateLimit(40), (req, res) => {
  const { character } = getAuth(req);
  const { channel, text, recipientName, x, z } = req.body ?? {};
  const cleanText = String(text ?? '').trim().slice(0, 200);
  if (!cleanText) {
    return res.status(400).json({ error: 'Mensagem vazia.' });
  }
  const ch: ChatChannel = channel === 'proximity' || channel === 'private' ? channel : 'global';
  const msg: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    senderId: character.id,
    senderName: character.name,
    channel: ch,
    recipientName: ch === 'private' ? String(recipientName ?? '').trim() : undefined,
    text: cleanText,
    x: Number(x) || 0,
    z: Number(z) || 0,
    createdAt: new Date().toISOString(),
  };
  store.db.chatMessages.push(msg);
  if (store.db.chatMessages.length > 200) {
    store.db.chatMessages = store.db.chatMessages.slice(-150);
  }
  store.save();
  res.json({ message: msg });
});

// --- ECONOMY / JOBS / PROPERTIES / VEHICLES ---
app.get('/api/economy/state', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  res.json({
    character,
    transactions: (store.db.transactions[character.id] ?? []).slice(-25).reverse(),
    jobs: store.db.jobs,
    properties: store.db.properties,
    vehicles: store.db.vehicles,
    catalog: Object.values(VEHICLE_CATALOG),
  });
});

app.post('/api/economy/deposit', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const amount = Number(req.body?.amount);
  const check = canDeposit(character.cash, amount);
  if (!check.ok) return res.status(400).json({ error: check.error });

  character.cash -= amount;
  character.bankBalance += amount;
  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'deposit',
    amount,
    description: 'Depósito em conta corrente',
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, transactions: store.db.transactions[character.id].slice(-25).reverse() });
});

app.post('/api/economy/withdraw', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const amount = Number(req.body?.amount);
  const check = canWithdraw(character.bankBalance, amount);
  if (!check.ok) return res.status(400).json({ error: check.error });

  character.bankBalance -= amount;
  character.cash += amount;
  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'withdraw',
    amount,
    description: 'Saque no caixa eletrônico',
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, transactions: store.db.transactions[character.id].slice(-25).reverse() });
});

app.post('/api/economy/transfer', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const amount = Number(req.body?.amount);
  const recipientName = String(req.body?.recipientName ?? '').trim();
  const check = canTransfer(character, recipientName, amount);
  if (!check.ok) return res.status(400).json({ error: check.error });

  const target = store.db.characters.find((c) => c.name.toLowerCase() === recipientName.toLowerCase());
  character.bankBalance -= amount;
  if (target) {
    target.bankBalance += amount;
    store.db.transactions[target.id] ??= [];
    store.db.transactions[target.id].push({
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      type: 'transfer_in',
      amount,
      description: `Transferência recebida de ${character.name}`,
      createdAt: new Date().toISOString(),
    });
  }
  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'transfer_out',
    amount,
    description: `Transferência para ${recipientName}`,
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, transactions: store.db.transactions[character.id].slice(-25).reverse() });
});

app.post('/api/economy/job/select', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const jobId = String(req.body?.jobId ?? '');
  const job = store.db.jobs.find((j) => j.id === jobId);
  if (!job) return res.status(404).json({ error: 'Emprego não encontrado.' });
  character.jobId = job.id;
  store.save();
  res.json({ character, job });
});

app.post('/api/economy/job/complete', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const jobId = String(req.body?.jobId ?? character.jobId ?? '');
  const job = store.db.jobs.find((j) => j.id === jobId);
  if (!job) return res.status(404).json({ error: 'Trabalho inválido.' });

  const payout = computeJobPayout(
    job.baseSalary,
    character.jobLevel,
    store.db.serverSettings.economyMultiplier,
  );
  character.cash += payout;
  const prog = applyXpProgress(character.level, character.xp, job.xpReward);
  character.level = prog.level;
  character.xp = prog.xp;
  character.jobLevel += 1;

  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'salary',
    amount: payout,
    description: `Pagamento: ${job.title}`,
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, payout, transactions: store.db.transactions[character.id].slice(-25).reverse() });
});

app.post('/api/economy/property/buy', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const prop = store.db.properties.find((p) => p.id === req.body?.propertyId);
  if (!prop) return res.status(404).json({ error: 'Propriedade não encontrada.' });
  const check = canPurchaseProperty(character, prop);
  if (!check.ok) return res.status(400).json({ error: check.error });

  let remaining = prop.price;
  const fromBank = Math.min(character.bankBalance, remaining);
  character.bankBalance -= fromBank;
  remaining -= fromBank;
  character.cash -= remaining;

  prop.ownerId = character.id;
  prop.ownerName = character.name;
  prop.rentedById = null;
  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'purchase',
    amount: prop.price,
    description: `Compra: ${prop.name}`,
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, properties: store.db.properties });
});

app.post('/api/economy/property/rent', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const prop = store.db.properties.find((p) => p.id === req.body?.propertyId);
  if (!prop) return res.status(404).json({ error: 'Propriedade não encontrada.' });
  if (character.cash + character.bankBalance < prop.rentPerCycle) {
    return res.status(400).json({ error: 'Saldo insuficiente para alugar.' });
  }
  if (character.cash >= prop.rentPerCycle) character.cash -= prop.rentPerCycle;
  else character.bankBalance -= prop.rentPerCycle;

  prop.rentedById = character.id;
  store.save();
  res.json({ character, properties: store.db.properties });
});

app.post('/api/economy/property/decorate', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const prop = store.db.properties.find((p) => p.id === req.body?.propertyId);
  if (!prop) return res.status(404).json({ error: 'Propriedade não encontrada.' });
  if (prop.ownerId !== character.id && prop.rentedById !== character.id) {
    return res.status(403).json({ error: 'Você precisa ser dono ou inquilino para decorar.' });
  }
  const theme = req.body?.decorTheme;
  if (theme === 'classic' || theme === 'modern' || theme === 'street') {
    prop.decorTheme = theme;
  }
  store.save();
  res.json({ properties: store.db.properties });
});

app.post('/api/economy/vehicle/buy', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const modelKey = req.body?.modelKey as keyof typeof VEHICLE_CATALOG;
  const def = VEHICLE_CATALOG[modelKey];
  if (!def) return res.status(404).json({ error: 'Modelo inválido.' });
  if (character.bankBalance + character.cash < def.price) {
    return res.status(400).json({ error: 'Fundos insuficientes para comprar veículo.' });
  }

  let rem = def.price;
  const fromBank = Math.min(character.bankBalance, rem);
  character.bankBalance -= fromBank;
  rem -= fromBank;
  character.cash -= rem;

  const newVeh: OwnedVehicle = {
    id: `veh_${crypto.randomUUID().slice(0, 8)}`,
    ownerId: character.id,
    modelKey: def.modelKey,
    name: def.name,
    color: String(req.body?.color || def.color),
    fuel: def.fuelCapacity,
    maxFuel: def.fuelCapacity,
    x: -10,
    y: 0,
    z: 24,
    rotY: 0,
    inGarage: false,
  };
  store.db.vehicles.push(newVeh);
  store.db.transactions[character.id] ??= [];
  store.db.transactions[character.id].push({
    id: `tx_${crypto.randomUUID().slice(0, 8)}`,
    type: 'purchase',
    amount: def.price,
    description: `Veículo: ${def.name}`,
    createdAt: new Date().toISOString(),
  });
  store.save();
  res.json({ character, vehicle: newVeh, vehicles: store.db.vehicles });
});

app.post('/api/economy/vehicle/spawn', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const veh = store.db.vehicles.find((v) => v.id === req.body?.vehicleId && v.ownerId === character.id);
  if (!veh) return res.status(404).json({ error: 'Veículo não encontrado na sua garagem.' });
  veh.inGarage = false;
  veh.x = Number(req.body?.x ?? -10);
  veh.z = Number(req.body?.z ?? 24);
  veh.rotY = 0;
  store.save();
  res.json({ vehicle: veh, vehicles: store.db.vehicles });
});

app.post('/api/economy/vehicle/refuel', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const veh = store.db.vehicles.find((v) => v.id === req.body?.vehicleId);
  if (!veh) return res.status(404).json({ error: 'Veículo não encontrado.' });
  const { missing, cost } = computeRefuelCost(veh, 5);
  if (missing <= 0) return res.json({ character, vehicle: veh, cost: 0 });
  if (character.cash + character.bankBalance < cost) {
    return res.status(400).json({ error: 'Saldo insuficiente para abastecer.' });
  }
  if (character.cash >= cost) character.cash -= cost;
  else character.bankBalance -= cost;
  veh.fuel = veh.maxFuel;
  store.save();
  res.json({ character, vehicle: veh, cost, vehicles: store.db.vehicles });
});

// --- INVENTORY ---
app.get('/api/inventory/list', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  res.json({ items: store.db.inventories[character.id] ?? [] });
});

app.post('/api/inventory/action', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const items = store.db.inventories[character.id] ?? [];
  const item = items.find((i) => i.id === req.body?.itemId);
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });

  const action = req.body?.action;
  if (action === 'equip') {
    item.equipped = !item.equipped;
    item.stored = false;
  } else if (action === 'store') {
    item.stored = !item.stored;
    if (item.stored) item.equipped = false;
  } else if (action === 'use' && item.category === 'consumable') {
    if (item.quantity <= 0) return res.status(400).json({ error: 'Sem unidades.' });
    item.quantity -= 1;
    character.hp = Math.min(character.maxHp, character.hp + 25);
    character.thirst = Math.min(100, (character.thirst ?? 85) + 30);
    character.hunger = Math.min(100, (character.hunger ?? 85) + 15);
  }
  store.db.inventories[character.id] = items.filter((i) => i.quantity > 0);
  store.save();
  res.json({ items: store.db.inventories[character.id], character });
});

// --- SOCIAL ---
app.post('/api/social/friend', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const targetName = String(req.body?.targetName ?? '').trim();
  if (!targetName) return res.status(400).json({ error: 'Informe o nome do jogador.' });
  if (!character.friends.includes(targetName)) {
    character.friends.push(targetName);
  }
  store.save();
  res.json({ character });
});

app.post('/api/social/marry', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  const partnerName = String(req.body?.partnerName ?? '').trim();
  character.spouseName = partnerName || null;
  store.save();
  res.json({ character });
});

// --- ADMIN PANEL ---
app.get('/api/admin/overview', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  if (character.role !== 'admin' && character.role !== 'moderator') {
    return res.status(403).json({ error: 'Acesso restrito à administração.' });
  }
  res.json({
    characters: store.db.characters,
    jobs: store.db.jobs,
    properties: store.db.properties,
    vehicles: store.db.vehicles,
    bans: store.db.bans,
    serverSettings: store.db.serverSettings,
    logs: store.db.adminLogs.slice(-30).reverse(),
  });
});

app.post('/api/admin/action', requireAuth, (req, res) => {
  const { character } = getAuth(req);
  if (character.role !== 'admin' && character.role !== 'moderator') {
    return res.status(403).json({ error: 'Permissão administrativa necessária.' });
  }
  const { action, targetId, amount, reason, settings } = req.body ?? {};
  const targetChar = store.db.characters.find((c) => c.id === targetId);

  if (action === 'warn' && targetChar) {
    targetChar.warnings += 1;
    store.db.adminLogs.push({
      id: `log_${crypto.randomUUID().slice(0, 6)}`,
      actorName: character.name,
      action: 'WARN_PLAYER',
      target: `${targetChar.name} (${reason || 'Conduta'})`,
      createdAt: new Date().toISOString(),
    });
  } else if (action === 'ban' && targetChar) {
    targetChar.bannedUntil = Date.now() + 1000 * 60 * 60 * 24;
    store.db.bans.push({
      id: `ban_${crypto.randomUUID().slice(0, 6)}`,
      characterName: targetChar.name,
      reason: String(reason || 'Violação das regras'),
      actor: character.name,
      createdAt: new Date().toISOString(),
    });
    store.db.adminLogs.push({
      id: `log_${crypto.randomUUID().slice(0, 6)}`,
      actorName: character.name,
      action: 'BAN_PLAYER',
      target: targetChar.name,
      createdAt: new Date().toISOString(),
    });
  } else if (action === 'unban' && targetChar) {
    targetChar.bannedUntil = null;
    store.db.bans = store.db.bans.filter((b) => b.characterName !== targetChar.name);
    store.db.adminLogs.push({
      id: `log_${crypto.randomUUID().slice(0, 6)}`,
      actorName: character.name,
      action: 'UNBAN_PLAYER',
      target: targetChar.name,
      createdAt: new Date().toISOString(),
    });
  } else if (action === 'grant_money' && targetChar && Number(amount) !== 0) {
    targetChar.bankBalance = Math.max(0, targetChar.bankBalance + Number(amount));
    store.db.adminLogs.push({
      id: `log_${crypto.randomUUID().slice(0, 6)}`,
      actorName: character.name,
      action: 'ECONOMY_ADJUST',
      target: `${targetChar.name}: $${Number(amount)}`,
      createdAt: new Date().toISOString(),
    });
  } else if (action === 'update_settings' && settings) {
    store.db.serverSettings = { ...store.db.serverSettings, ...settings };
    store.db.adminLogs.push({
      id: `log_${crypto.randomUUID().slice(0, 6)}`,
      actorName: character.name,
      action: 'UPDATE_SERVER_SETTINGS',
      target: store.db.serverSettings.serverName,
      createdAt: new Date().toISOString(),
    });
  }

  store.save();
  res.json({
    ok: true,
    characters: store.db.characters,
    bans: store.db.bans,
    serverSettings: store.db.serverSettings,
    logs: store.db.adminLogs.slice(-30).reverse(),
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vida no Guetto server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
