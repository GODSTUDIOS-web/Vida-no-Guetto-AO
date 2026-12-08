import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AdminLog,
  BankTransaction,
  CharacterAppearance,
  CharacterProfile,
  ChatMessage,
  InventoryItem,
  JobDefinition,
  OwnedVehicle,
  PropertyItem,
  RemotePlayerState,
  ServerSettings,
} from '../shared/types';

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: 'player' | 'moderator' | 'admin';
  recoveryCode: string;
  createdAt: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  characterId: string;
  expiresAt: number;
}

export interface DatabaseSchema {
  users: UserRecord[];
  sessions: SessionRecord[];
  characters: CharacterProfile[];
  positions: Record<string, RemotePlayerState>;
  jobs: JobDefinition[];
  properties: PropertyItem[];
  vehicles: OwnedVehicle[];
  inventories: Record<string, InventoryItem[]>;
  transactions: Record<string, BankTransaction[]>;
  chatMessages: ChatMessage[];
  bans: Array<{ id: string; characterName: string; reason: string; actor: string; createdAt: string }>;
  serverSettings: ServerSettings;
  adminLogs: AdminLog[];
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (hash.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(hash, keyBuf);
}

const DEFAULT_APPEARANCE: CharacterAppearance = {
  modelId: 'man_casual_02',
  skinColor: '#8d5524',
  shirtColor: '#16a34a',
  pantsColor: '#1e293b',
  shoesColor: '#f8fafc',
  hatStyle: 'cap',
  hatColor: '#15803d',
  glasses: false,
};

function createSeedDatabase(): DatabaseSchema {
  const demoUserId = 'user_demo_1';
  const adminUserId = 'user_admin_1';
  const demoCharId = 'char_demo_1';
  const adminCharId = 'char_admin_1';

  const jobs: JobDefinition[] = [
    {
      id: 'entregador',
      title: 'Entregador Express',
      category: 'Logística',
      description: 'Retire encomendas nas Docas Sul e entregue nos bairros de Los Santos.',
      baseSalary: 450,
      xpReward: 40,
      district: 'Orla Sul & Docas',
      pickupX: 46,
      pickupZ: 46,
      targetX: -36,
      targetZ: 34,
    },
    {
      id: 'motorista',
      title: 'Motorista Urbano',
      category: 'Transporte',
      description: 'Faça rotas entre o Guetto Sul e o Centro Financeiro transportando passageiros.',
      baseSalary: 580,
      xpReward: 55,
      district: 'Centro Financeiro',
      pickupX: -20,
      pickupZ: 18,
      targetX: 12,
      targetZ: -44,
    },
    {
      id: 'mecanico',
      title: 'Mecânico de Bairro',
      category: 'Serviços',
      description: 'Atenda chamados de reparo e revisão mecânica pela cidade.',
      baseSalary: 640,
      xpReward: 65,
      district: 'Guetto Sul (Grove)',
      pickupX: -48,
      pickupZ: 16,
      targetX: 34,
      targetZ: 18,
    },
    {
      id: 'paramedico',
      title: 'Paramédico All Saints',
      category: 'Saúde',
      description: 'Preste socorro rápido entre os distritos e o Hospital All Saints.',
      baseSalary: 750,
      xpReward: 80,
      district: 'Centro Financeiro',
      pickupX: -38,
      pickupZ: -26,
      targetX: 28,
      targetZ: 40,
    },
  ];

  const properties: PropertyItem[] = [
    {
      id: 'prop_grove_12',
      name: 'Casa Grove Cul-de-Sac #12',
      district: 'Guetto Sul (Grove)',
      type: 'house',
      price: 4500,
      rentPerCycle: 180,
      hasGarage: true,
      x: -52,
      z: 46,
      ownerId: null,
      ownerName: null,
      rentedById: null,
      decorTheme: 'classic',
    },
    {
      id: 'prop_grove_18',
      name: 'Sobrado da Esquina #18',
      district: 'Guetto Sul (Grove)',
      type: 'house',
      price: 6200,
      rentPerCycle: 240,
      hasGarage: true,
      x: -24,
      z: 52,
      ownerId: null,
      ownerName: null,
      rentedById: null,
      decorTheme: 'street',
    },
    {
      id: 'prop_centro_apt',
      name: 'Loft Torre Central #402',
      district: 'Centro Financeiro',
      type: 'apartment',
      price: 12500,
      rentPerCycle: 480,
      hasGarage: true,
      x: 24,
      z: -32,
      ownerId: null,
      ownerName: null,
      rentedById: null,
      decorTheme: 'modern',
    },
    {
      id: 'prop_orla_villa',
      name: 'Cobertura Orla Sul',
      district: 'Orla Sul & Docas',
      type: 'apartment',
      price: 16800,
      rentPerCycle: 620,
      hasGarage: true,
      x: 52,
      z: 24,
      ownerId: null,
      ownerName: null,
      rentedById: null,
      decorTheme: 'modern',
    },
  ];

  const characters: CharacterProfile[] = [
    {
      id: demoCharId,
      userId: demoUserId,
      name: 'CJ_Guetto',
      role: 'admin',
      level: 2,
      xp: 40,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      hunger: 92,
      thirst: 90,
      cash: 1850,
      bankBalance: 6500,
      jobId: 'entregador',
      jobLevel: 1,
      appearance: DEFAULT_APPEARANCE,
      spouseName: null,
      friends: ['Sweet_LS', 'Kendl_Orla'],
      warnings: 0,
      bannedUntil: null,
    },
    {
      id: adminCharId,
      userId: adminUserId,
      name: 'Admin_LosSantos',
      role: 'admin',
      level: 10,
      xp: 0,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      hunger: 100,
      thirst: 100,
      cash: 5000,
      bankBalance: 50000,
      jobId: null,
      jobLevel: 5,
      appearance: {
        ...DEFAULT_APPEARANCE,
        shirtColor: '#f59e0b',
        hatStyle: 'none',
        glasses: true,
      },
      spouseName: null,
      friends: [],
      warnings: 0,
      bannedUntil: null,
    },
  ];

  const vehicles: OwnedVehicle[] = [
    {
      id: 'veh_seed_lowrider',
      ownerId: demoCharId,
      modelKey: 'lowrider',
      name: 'Savanna Lowrider',
      color: '#16a34a',
      fuel: 88,
      maxFuel: 100,
      x: -29,
      y: 0,
      z: 34,
      rotY: 0.6,
      inGarage: false,
    },
    {
      id: 'veh_seed_moto',
      ownerId: demoCharId,
      modelKey: 'moto',
      name: 'Sanchez Guetto',
      color: '#f59e0b',
      fuel: 54,
      maxFuel: 60,
      x: -16,
      y: 0,
      z: 22,
      rotY: -1.1,
      inGarage: false,
    },
  ];

  const inventories: Record<string, InventoryItem[]> = {
    [demoCharId]: [
      { id: 'item_shirt_grove', name: 'Camiseta Grove Verde', category: 'clothing', quantity: 1, equipped: true, stored: false, effectLabel: 'Visual Guetto Clássico' },
      { id: 'item_bandana', name: 'Bandana Verde Sul', category: 'accessory', quantity: 1, equipped: false, stored: false, effectLabel: 'Acessório de Rua' },
      { id: 'item_sprunk', name: 'Lata Sprunk Gelada', category: 'consumable', quantity: 3, equipped: false, stored: false, effectLabel: '+25 HP ao usar' },
      { id: 'item_repair', name: 'Kit Reparo Rápido', category: 'equipment', quantity: 1, equipped: false, stored: true, effectLabel: 'Manutenção veicular' },
    ],
  };

  const transactions: Record<string, BankTransaction[]> = {
    [demoCharId]: [
      { id: 'tx_1', type: 'salary', amount: 1500, description: 'Bônus inicial de cidadão em Los Santos', createdAt: new Date(Date.now() - 3600_000).toISOString() },
      { id: 'tx_2', type: 'deposit', amount: 5000, description: 'Depósito no Banco Central', createdAt: new Date(Date.now() - 1800_000).toISOString() },
    ],
  };

  const positions: Record<string, RemotePlayerState> = {
    npc_sweet: {
      id: 'npc_sweet',
      name: 'Sweet_LS',
      x: -36,
      y: 0,
      z: 36,
      rotY: 1.2,
      anim: 'wave',
      inVehicleId: null,
      appearance: {
        modelId: 'man_casual_02',
        skinColor: '#784421',
        shirtColor: '#15803d',
        pantsColor: '#1f2937',
        shoesColor: '#e5e7eb',
        hatStyle: 'cap',
        hatColor: '#14532d',
        glasses: false,
      },
      isNpcCitizen: true,
      lastSeen: Date.now(),
    },
    npc_kendl: {
      id: 'npc_kendl',
      name: 'Kendl_Orla',
      x: 16,
      y: 0,
      z: -12,
      rotY: -0.5,
      anim: 'walk',
      inVehicleId: null,
      appearance: {
        modelId: 'girl_casual_01',
        skinColor: '#a1663c',
        shirtColor: '#f59e0b',
        pantsColor: '#334155',
        shoesColor: '#f8fafc',
        hatStyle: 'none',
        hatColor: '#000000',
        glasses: true,
      },
      isNpcCitizen: true,
      lastSeen: Date.now(),
    },
    npc_cesar: {
      id: 'npc_cesar',
      name: 'Cesar_Vialpando',
      x: 34,
      y: 0,
      z: 26,
      rotY: 2.3,
      anim: 'idle',
      inVehicleId: null,
      appearance: {
        modelId: 'man_casual_02',
        skinColor: '#c68642',
        shirtColor: '#e2e8f0',
        pantsColor: '#1e293b',
        shoesColor: '#111827',
        hatStyle: 'bandana',
        hatColor: '#0ea5e9',
        glasses: true,
      },
      isNpcCitizen: true,
      lastSeen: Date.now(),
    },
  };

  const chatMessages: ChatMessage[] = [
    {
      id: 'msg_welcome_1',
      senderId: 'npc_sweet',
      senderName: 'Sweet_LS',
      channel: 'global',
      text: 'Bem-vindo ao Vida no Guetto! Passe na praça ou pegue um corre nas Docas.',
      x: -36,
      z: 36,
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: 'msg_welcome_2',
      senderId: 'npc_cesar',
      senderName: 'Cesar_Vialpando',
      channel: 'proximity',
      text: 'Lowrider pronto perto da rotatória do Guetto Sul!',
      x: 34,
      z: 26,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
    },
  ];

  return {
    users: [
      {
        id: demoUserId,
        username: 'cidadao_ls',
        email: 'cidadao@vidanoguetto.local',
        passwordHash: hashPassword('guetto123'),
        role: 'admin',
        recoveryCode: 'LS-2026',
        createdAt: new Date().toISOString(),
      },
      {
        id: adminUserId,
        username: 'admin',
        email: 'admin@vidanoguetto.local',
        passwordHash: hashPassword('admin123'),
        role: 'admin',
        recoveryCode: 'ADMIN-LS',
        createdAt: new Date().toISOString(),
      },
    ],
    sessions: [],
    characters,
    positions,
    jobs,
    properties,
    vehicles,
    inventories,
    transactions,
    chatMessages,
    bans: [],
    serverSettings: {
      serverName: 'Vida no Guetto — Brasil RP #1',
      motd: 'Roleplay clássico de Los Santos. Respeite as regras da cidade.',
      maxPlayers: 100,
      economyMultiplier: 1.0,
      dayCycleSpeed: 1.0,
      defaultWeather: 'clear',
    },
    adminLogs: [
      {
        id: 'log_init',
        actorName: 'Sistema',
        action: 'SERVER_BOOT',
        target: 'Los Santos Core',
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

export class GameStore {
  private filePath: string;
  public db: DatabaseSchema;

  constructor(dataDir = path.resolve(process.cwd(), '.data')) {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.filePath = path.join(dataDir, 'db.json');
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        this.db = JSON.parse(raw) as DatabaseSchema;
        for (const c of this.db.characters) {
          c.hunger ??= 92;
          c.thirst ??= 90;
        }
      } catch {
        this.db = createSeedDatabase();
        this.save();
      }
    } else {
      this.db = createSeedDatabase();
      this.save();
    }
  }

  public save(): void {
    fs.writeFileSync(this.filePath, JSON.stringify(this.db, null, 2), 'utf-8');
  }

  public createSession(userId: string, characterId: string): SessionRecord {
    const token = crypto.randomBytes(24).toString('hex');
    const session: SessionRecord = {
      token,
      userId,
      characterId,
      expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7,
    };
    this.db.sessions.push(session);
    if (this.db.sessions.length > 200) {
      this.db.sessions = this.db.sessions.slice(-100);
    }
    this.save();
    return session;
  }

  public getSession(token: string | undefined): { session: SessionRecord; character: CharacterProfile } | null {
    if (!token) return null;
    const session = this.db.sessions.find((s) => s.token === token && s.expiresAt > Date.now());
    if (!session) return null;
    const character = this.db.characters.find((c) => c.id === session.characterId);
    if (!character) return null;
    return { session, character };
  }

  public tickSimulatedCitizens(): void {
    const t = Date.now() * 0.001;
    const sweet = this.db.positions['npc_sweet'];
    if (sweet) {
      sweet.x = -36 + Math.cos(t * 0.35) * 4.5;
      sweet.z = 36 + Math.sin(t * 0.35) * 4.5;
      sweet.rotY = Math.atan2(-Math.sin(t * 0.35), Math.cos(t * 0.35));
      sweet.anim = 'walk';
      sweet.lastSeen = Date.now();
    }
    const kendl = this.db.positions['npc_kendl'];
    if (kendl) {
      kendl.x = 16 + Math.sin(t * 0.25) * 8;
      kendl.z = -12;
      kendl.rotY = Math.cos(t * 0.25) >= 0 ? Math.PI / 2 : -Math.PI / 2;
      kendl.anim = 'walk';
      kendl.lastSeen = Date.now();
    }
    const cesar = this.db.positions['npc_cesar'];
    if (cesar) {
      cesar.anim = Math.sin(t * 0.8) > 0.7 ? 'wave' : 'idle';
      cesar.lastSeen = Date.now();
    }
  }
}
