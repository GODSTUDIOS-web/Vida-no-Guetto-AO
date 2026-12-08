export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'walk_backward'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land'
  | 'punch'
  | 'kick'
  | 'block'
  | 'hit'
  | 'hurt'
  | 'death'
  | 'talk'
  | 'wave'
  | 'point'
  | 'sit'
  | 'crouch'
  | 'stand_up'
  | 'enter_vehicle'
  | 'exit_vehicle'
  | 'drive'
  | 'drive_idle'
  | 'driving';

export type WeatherType = 'clear' | 'sunset_haze' | 'rain';
export type GraphicsPreset = 'low' | 'medium' | 'enb_high';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  shadows: boolean;
  bloom: boolean;
  ambientOcclusion: boolean;
  colorGrading: boolean;
  weather: WeatherType;
  timeOfDay: number; // 0..24 hours, -1 = auto cycle
  drawDistance: number; // 100..260
}

export interface CharacterAppearance {
  modelId: string;
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  shoesColor: string;
  hatStyle: 'none' | 'cap' | 'bandana' | 'beanie';
  hatColor: string;
  glasses: boolean;
}

export interface CharacterProfile {
  id: string;
  userId: string;
  name: string;
  role: 'player' | 'moderator' | 'admin';
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  stamina: number;
  hunger?: number;
  thirst?: number;
  cash: number;
  bankBalance: number;
  jobId: string | null;
  jobLevel: number;
  appearance: CharacterAppearance;
  spouseName: string | null;
  friends: string[];
  warnings: number;
  bannedUntil: number | null;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  anim: AnimationState;
  animClipId?: string;
  animSpeed?: number;
  inVehicleId: string | null;
  appearance: CharacterAppearance;
  isNpcCitizen?: boolean;
  lastSeen: number;
}

export interface JobDefinition {
  id: string;
  title: string;
  category: string;
  description: string;
  baseSalary: number;
  xpReward: number;
  district: string;
  targetX: number;
  targetZ: number;
  pickupX: number;
  pickupZ: number;
}

export interface ActiveJobMission {
  jobId: string;
  stage: 'pickup' | 'deliver';
  targetX: number;
  targetZ: number;
  rewardCash: number;
  rewardXp: number;
}

export interface PropertyItem {
  id: string;
  name: string;
  district: string;
  type: 'house' | 'apartment' | 'commercial';
  price: number;
  rentPerCycle: number;
  hasGarage: boolean;
  x: number;
  z: number;
  ownerId: string | null;
  ownerName: string | null;
  rentedById: string | null;
  decorTheme: 'classic' | 'modern' | 'street';
}

export interface VehicleDefinition {
  id: string;
  modelKey: 'lowrider' | 'sedan' | 'sport' | 'moto' | 'van';
  name: string;
  price: number;
  maxSpeed: number;
  acceleration: number;
  handling: number;
  color: string;
  fuelCapacity: number;
}

export interface OwnedVehicle {
  id: string;
  ownerId: string;
  modelKey: VehicleDefinition['modelKey'];
  name: string;
  color: string;
  fuel: number;
  maxFuel: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  inGarage: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'clothing' | 'accessory' | 'consumable' | 'equipment';
  quantity: number;
  equipped: boolean;
  stored: boolean;
  effectLabel: string;
}

export interface BankTransaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'transfer_in' | 'transfer_out' | 'salary' | 'purchase';
  amount: number;
  description: string;
  createdAt: string;
}

export type ChatChannel = 'global' | 'proximity' | 'private';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: ChatChannel;
  recipientName?: string;
  text: string;
  x: number;
  z: number;
  createdAt: string;
}

export interface ServerSettings {
  serverName: string;
  motd: string;
  maxPlayers: number;
  economyMultiplier: number;
  dayCycleSpeed: number;
  defaultWeather: WeatherType;
}

export interface AdminLog {
  id: string;
  actorName: string;
  action: string;
  target: string;
  createdAt: string;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksCamera?: boolean;
}

export interface WorldZone {
  id: string;
  kind: 'bank' | 'job_hub' | 'dealership' | 'garage' | 'property' | 'hospital' | 'police' | 'fuel' | 'shop';
  label: string;
  x: number;
  z: number;
  radius: number;
  refId?: string;
}

export interface DistrictBounds {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  accentColor: string;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  stamina: number;
  hunger: number;
  thirst: number;
  playerId: string;
  cash: number;
  bankBalance: number;
  district: string;
  timeString: string;
  dateTimeString: string;
  speedKmh: number;
  inVehicleName: string | null;
  vehicleFuel: number;
  vehicleMaxFuel: number;
  interactPrompt: string | null;
  interactActionType: WorldZone['kind'] | 'vehicle' | 'job_point' | null;
  interactRefId: string | null;
  onlineCount: number;
  playerX: number;
  playerZ: number;
  playerRotY: number;
  activeMission: ActiveJobMission | null;
}
