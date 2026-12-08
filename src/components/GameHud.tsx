import {
  Volume2,
  VolumeX,
  Pause,
  Sliders,
  Shield,
  MessageSquare,
  Briefcase,
  Landmark,
  Home,
  Car,
  Backpack,
  User,
  Mic,
  MicOff,
  Smartphone,
  Bone,
} from 'lucide-react';
import { Minimap } from './Minimap';
import type { ActiveJobMission, HudSnapshot, RemotePlayerState, WorldZone } from '../shared/types';
import type { RoadSegmentRect } from '../game/world/losSantosMap';

export type ActivePanelId =
  | null
  | 'character'
  | 'inventory'
  | 'jobs'
  | 'bank'
  | 'properties'
  | 'vehicles'
  | 'graphics'
  | 'admin';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  micActive: boolean;
  isMobileLayout: boolean;
  chatOpen: boolean;
  activePanel: ActivePanelId;
  isAdmin: boolean;
  roads: RoadSegmentRect[];
  buildings: Array<{ x: number; z: number; w: number; d: number; color: string }>;
  zones: WorldZone[];
  remotePlayers: RemotePlayerState[];
  activeMission: ActiveJobMission | null;
  onToggleMute: () => void;
  onToggleMic: () => void;
  onTogglePause: () => void;
  onToggleChat: () => void;
  onOpenSmartphone: () => void;
  onOpenAnimTester: () => void;
  onOpenPanel: (panel: ActivePanelId) => void;
  onTriggerInteract: () => void;
}

export function GameHud({
  hud,
  muted,
  micActive,
  isMobileLayout,
  chatOpen,
  activePanel,
  isAdmin,
  roads,
  buildings,
  zones,
  remotePlayers,
  activeMission,
  onToggleMute,
  onToggleMic,
  onTogglePause,
  onToggleChat,
  onOpenSmartphone,
  onOpenAnimTester,
  onOpenPanel,
  onTriggerInteract,
}: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, hud.stamina));
  const hungerPct = Math.max(0, Math.min(100, hud.hunger));
  const thirstPct = Math.max(0, Math.min(100, hud.thirst));

  const menuTabs: Array<{ id: ActivePanelId; label: string; keyHint: string; icon: typeof User }> = [
    { id: 'character', label: 'Personagem', keyHint: 'K', icon: User },
    { id: 'inventory', label: 'Mochila', keyHint: 'I', icon: Backpack },
    { id: 'jobs', label: 'Empregos', keyHint: 'J', icon: Briefcase },
    { id: 'bank', label: 'Banco', keyHint: 'B', icon: Landmark },
    { id: 'properties', label: 'Casas', keyHint: 'P', icon: Home },
    { id: 'vehicles', label: 'Garagem', keyHint: 'V', icon: Car },
  ];

  if (isMobileLayout) {
    return (
      <div
        data-testid="mobile-landscape-hud"
        className="fixed inset-x-0 top-0 z-30 pointer-events-none flex flex-col justify-between p-2.5 select-none"
      >
        <div className="flex items-start justify-between gap-2">
          {/* TOP-LEFT MOBILE: Circular Minimap + Vida / Fome / Sede + ID */}
          <div className="pointer-events-auto flex items-center gap-2">
            <Minimap
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerRotY={hud.playerRotY}
              roads={roads}
              buildings={buildings}
              zones={zones}
              remotePlayers={remotePlayers}
              activeMission={activeMission}
              shape="circle"
              width={86}
              height={86}
            />
            <div className="rounded-xl border border-white/15 bg-black/80 px-2.5 py-1.5 shadow-lg min-w-[142px] space-y-1">
              <div className="flex items-center justify-between text-[10px] font-black tracking-wide">
                <span className="text-red-500">ID #{hud.playerId}</span>
                <span className="text-neutral-300 tabular-nums">{hud.onlineCount} ON</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold text-red-400 w-7">VIDA</span>
                <div className="flex-1 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div className="h-full bg-red-500" style={{ width: `${hpPct}%` }} />
                </div>
                <span className="text-[9px] font-bold text-white tabular-nums w-5 text-right">{Math.round(hud.hp)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold text-amber-400 w-7">FOME</span>
                <div className="flex-1 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${hungerPct}%` }} />
                </div>
                <span className="text-[9px] font-bold text-white tabular-nums w-5 text-right">{Math.round(hud.hunger)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold text-sky-400 w-7">SEDE</span>
                <div className="flex-1 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${thirstPct}%` }} />
                </div>
                <span className="text-[9px] font-bold text-white tabular-nums w-5 text-right">{Math.round(hud.thirst)}</span>
              </div>
            </div>
          </div>

          {/* TOP-RIGHT MOBILE: Dinheiro em Mãos + Banco + Hora/Data + Botões Dedicados */}
          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            <div className="rounded-xl border border-white/15 bg-black/80 px-2.5 py-1.5 shadow-lg flex items-center gap-3">
              <div className="text-right">
                <div className="text-[11px] font-black text-emerald-400 tabular-nums leading-tight">
                  ${hud.cash.toLocaleString('pt-BR')}
                </div>
                <div className="text-[9px] font-bold text-neutral-300 tabular-nums">
                  BANCO ${hud.bankBalance.toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="h-6 w-px bg-white/15" />
              <div className="text-right">
                <div className="text-[10px] font-extrabold text-red-400 uppercase leading-tight max-w-[115px] truncate">
                  {hud.district}
                </div>
                <div className="text-[9px] font-semibold text-neutral-300 tabular-nums">
                  {hud.dateTimeString}
                </div>
              </div>
            </div>

            {/* Action Icon Strip: Mic, Chat, Smartphone, Inventário, Config, Pause */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={micActive ? 'Desligar Microfone' : 'Ligar Microfone'}
                data-testid="mobile-mic-btn"
                onClick={onToggleMic}
                className={`cursor-pointer h-8 px-2 rounded-lg border flex items-center gap-1 text-[10px] font-bold ${
                  micActive
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-black/85 border-white/20 text-neutral-200'
                }`}
              >
                {micActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5 text-red-400" />}
                <span>MIC</span>
              </button>

              <button
                type="button"
                aria-label="Abrir Chat"
                data-testid="mobile-chat-btn"
                onClick={onToggleChat}
                className={`cursor-pointer h-8 w-8 rounded-lg border flex items-center justify-center ${
                  chatOpen
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-black/85 border-white/20 text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Abrir Smartphone"
                data-testid="mobile-smartphone-btn"
                onClick={onOpenSmartphone}
                className="cursor-pointer h-8 w-8 rounded-lg border border-white/20 bg-black/85 flex items-center justify-center text-white"
              >
                <Smartphone className="w-3.5 h-3.5 text-red-400" />
              </button>

              <button
                type="button"
                aria-label="Abrir Inventário"
                data-testid="mobile-inventory-btn"
                onClick={() => onOpenPanel(activePanel === 'inventory' ? null : 'inventory')}
                className={`cursor-pointer h-8 w-8 rounded-lg border flex items-center justify-center ${
                  activePanel === 'inventory'
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-black/85 border-white/20 text-white'
                }`}
              >
                <Backpack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Configurações"
                data-testid="mobile-settings-btn"
                onClick={() => onOpenPanel(activePanel === 'graphics' ? null : 'graphics')}
                className="cursor-pointer h-8 w-8 rounded-lg border border-white/20 bg-black/85 flex items-center justify-center text-white"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Pausar jogo"
                onClick={onTogglePause}
                className="cursor-pointer h-8 w-8 rounded-lg border border-white/20 bg-black/85 flex items-center justify-center text-white"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Center-Top Contextual Prompt */}
        {(hud.interactPrompt || hud.inVehicleName) && (
          <div className="mt-1.5 flex items-center justify-center gap-2 pointer-events-none">
            {hud.inVehicleName && (
              <div className="rounded-lg border border-white/15 bg-black/80 px-2.5 py-1 text-[10px] font-black text-white tabular-nums">
                {hud.inVehicleName} · {hud.speedKmh} KM/H · {hud.vehicleFuel}L
              </div>
            )}
            {hud.interactPrompt && (
              <button
                type="button"
                onClick={onTriggerInteract}
                className="pointer-events-auto cursor-pointer rounded-lg border border-red-400 bg-red-600/95 px-3 py-1 text-[10px] font-black uppercase text-white shadow"
              >
                {hud.interactPrompt}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 select-none">
      {/* TOP ROW: Compact Corner Clusters */}
      <div className="flex items-start justify-between gap-4">
        {/* TOP-LEFT: Vitality (HP, Stamina, Fome, Sede), ID, Cash & Bank */}
        <div className="pointer-events-auto rounded bg-[#0f1511]/90 border border-[#2c3b30] px-3.5 py-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.6)] min-w-[250px]">
          <div className="flex items-baseline justify-between gap-4 mb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-emerald-950/90 border border-emerald-600/40 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                ID #{hud.playerId}
              </span>
              <span
                className="text-xl font-black tracking-tight text-emerald-400 tabular-nums"
                style={{ textShadow: '0 2px 4px rgba(0,0,0,0.9)' }}
              >
                ${hud.cash.toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">BANCO</span>
              <span className="text-sm font-bold text-amber-300 tabular-nums">${hud.bankBalance.toLocaleString('pt-BR')}</span>
            </div>
          </div>

          {/* HP Bar */}
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-rose-400 w-7">HP</span>
            <div className="flex-1 h-2 bg-slate-900 rounded-sm overflow-hidden border border-slate-700">
              <div className="h-full bg-rose-500 transition-all duration-150" style={{ width: `${hpPct}%` }} />
            </div>
            <span className="text-[11px] font-bold text-slate-200 tabular-nums w-7 text-right">{Math.round(hud.hp)}</span>
          </div>

          {/* Stamina Bar */}
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-sky-400 w-7">STA</span>
            <div className="flex-1 h-1.5 bg-slate-900 rounded-sm overflow-hidden border border-slate-700">
              <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${stamPct}%` }} />
            </div>
            <span className="text-[11px] font-bold text-slate-300 tabular-nums w-7 text-right">{Math.round(hud.stamina)}</span>
          </div>

          {/* Hunger & Thirst Dual Compact Bars */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] font-bold text-amber-400">FOME</span>
              <div className="flex-1 h-1 bg-slate-900 rounded-sm overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${hungerPct}%` }} />
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] font-bold text-cyan-400">SEDE</span>
              <div className="flex-1 h-1 bg-slate-900 rounded-sm overflow-hidden">
                <div className="h-full bg-cyan-400" style={{ width: `${thirstPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* TOP-RIGHT: District, Clock & Utility Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="rounded bg-[#0f1511]/90 border border-[#2c3b30] px-3.5 py-2 text-right shadow-[0_6px_18px_rgba(0,0,0,0.6)]">
            <div className="text-xs font-extrabold tracking-wide text-amber-300 uppercase">{hud.district}</div>
            <div className="text-[11px] font-semibold text-slate-300 tabular-nums">
              {hud.dateTimeString} · {hud.onlineCount} online
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            aria-label={micActive ? 'Desligar Microfone' : 'Ligar Microfone'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMic();
            }}
            className={`cursor-pointer w-10 h-10 rounded border flex items-center justify-center shadow ${
              micActive
                ? 'bg-red-700 border-red-400 text-white'
                : 'bg-[#141d17]/95 hover:bg-[#1e2c22] border-[#3e5444] text-slate-300'
            }`}
          >
            {micActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-rose-400" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-[#3e5444] flex items-center justify-center text-white shadow"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Testador de Animações IFP"
            data-testid="open-ifp-tester-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenAnimTester();
            }}
            className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-[#3e5444] flex items-center justify-center text-amber-300 shadow"
          >
            <Bone className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Abrir Smartphone"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSmartphone();
            }}
            className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-[#3e5444] flex items-center justify-center text-white shadow"
          >
            <Smartphone className="w-4 h-4 text-emerald-300" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Configurações Gráficas e Mobile"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenPanel(activePanel === 'graphics' ? null : 'graphics');
            }}
            className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-[#3e5444] flex items-center justify-center text-white shadow"
          >
            <Sliders className="w-4 h-4 text-sky-300" />
          </button>

          {isAdmin && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Painel Administrativo"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenPanel(activePanel === 'admin' ? null : 'admin');
              }}
              className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-amber-500/70 flex items-center justify-center text-amber-300 shadow"
            >
              <Shield className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pausar jogo"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="cursor-pointer w-10 h-10 rounded bg-[#141d17]/95 hover:bg-[#1e2c22] border border-[#3e5444] flex items-center justify-center text-white shadow"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* CONTEXTUAL INTERACTION PROMPT */}
      <div className="flex flex-col items-center justify-end gap-2">
        {hud.activeMission && (
          <div className="rounded bg-[#0f1511]/90 border border-emerald-600/60 px-3.5 py-1 text-xs font-bold text-emerald-300 shadow">
            {hud.activeMission.stage === 'pickup'
              ? 'Rota ativa: vá até o ponto de coleta verde no GPS'
              : 'Entrega ativa: vá até o marcador verde no GPS'}
          </div>
        )}
        {hud.interactPrompt && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerInteract();
            }}
            className="pointer-events-auto cursor-pointer rounded bg-[#16a34a] hover:bg-[#15803d] px-4 py-2 text-xs font-extrabold tracking-wide text-white shadow-[0_4px_14px_rgba(0,0,0,0.65)]"
          >
            {hud.interactPrompt}
          </button>
        )}
      </div>

      {/* BOTTOM ROW: Minimap (left) + Roleplay Action Strip & Speedometer (right) */}
      <div className="flex items-end justify-between gap-4">
        <div className="pointer-events-auto flex items-end gap-2.5">
          <Minimap
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            playerRotY={hud.playerRotY}
            roads={roads}
            buildings={buildings}
            zones={zones}
            remotePlayers={remotePlayers}
            activeMission={activeMission}
          />
          <button
            type="button"
            tabIndex={-1}
            aria-label="Abrir Chat"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleChat();
            }}
            className={`cursor-pointer rounded border px-3 py-2 text-xs font-bold flex items-center gap-1.5 shadow ${
              chatOpen
                ? 'bg-emerald-700 border-emerald-400 text-white'
                : 'bg-[#0f1511]/90 hover:bg-[#1a241d] border-[#2c3b30] text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Chat [T]
          </button>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {hud.inVehicleName && (
            <div className="rounded bg-[#0f1511]/90 border border-[#2c3b30] px-3.5 py-2 flex items-center gap-4 shadow-[0_6px_18px_rgba(0,0,0,0.6)]">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">{hud.inVehicleName}</div>
                <div className="text-2xl font-black text-white tabular-nums leading-none">
                  {hud.speedKmh} <span className="text-xs font-bold text-slate-400">KM/H</span>
                </div>
              </div>
              <div className="w-24">
                <div className="flex justify-between text-[10px] font-bold text-amber-300 mb-1">
                  <span>COMB.</span>
                  <span className="tabular-nums">{hud.vehicleFuel}L</span>
                </div>
                <div className="h-2 bg-slate-900 rounded-sm overflow-hidden border border-slate-700">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.min(100, (hud.vehicleFuel / Math.max(1, hud.vehicleMaxFuel)) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Compact RP Menu Strip */}
          <div className="flex flex-wrap justify-end gap-1.5">
            {menuTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activePanel === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenPanel(active ? null : tab.id);
                  }}
                  className={`cursor-pointer rounded border px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-emerald-700 border-emerald-400 text-white'
                      : 'bg-[#0f1511]/90 hover:bg-[#1a241d] border-[#2c3b30] text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tab.label}</span>
                  <span className="text-[10px] text-slate-400">[{tab.keyHint}]</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
