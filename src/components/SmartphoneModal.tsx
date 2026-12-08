import { X, Landmark, Briefcase, MapPin, Smile, Users, Sliders, Car } from 'lucide-react';
import type { ActiveJobMission, AnimationState, CharacterProfile } from '../shared/types';
import type { ActivePanelId } from './GameHud';

interface SmartphoneModalProps {
  character: CharacterProfile | null;
  playerId: string;
  district: string;
  cash: number;
  bankBalance: number;
  onlineCount: number;
  activeMission: ActiveJobMission | null;
  onOpenPanel: (panel: ActivePanelId) => void;
  onTriggerEmote: (anim: AnimationState) => void;
  onOpenAnimTester: () => void;
  onClose: () => void;
}

export function SmartphoneModal({
  character,
  playerId,
  district,
  cash,
  bankBalance,
  onlineCount,
  activeMission,
  onOpenPanel,
  onTriggerEmote,
  onOpenAnimTester,
  onClose,
}: SmartphoneModalProps) {
  const apps: Array<{
    id: ActivePanelId;
    label: string;
    icon: typeof Landmark;
    color: string;
  }> = [
    { id: 'bank', label: 'Banco LS', icon: Landmark, color: 'bg-red-600/20 text-red-400 border-red-600/40' },
    { id: 'jobs', label: 'Empregos', icon: Briefcase, color: 'bg-white/10 text-white border-white/20' },
    { id: 'vehicles', label: 'Garagem', icon: Car, color: 'bg-red-600/20 text-red-400 border-red-600/40' },
    { id: 'properties', label: 'Casas', icon: MapPin, color: 'bg-white/10 text-white border-white/20' },
    { id: 'character', label: 'Social/RP', icon: Users, color: 'bg-white/10 text-white border-white/20' },
    { id: 'graphics', label: 'Config', icon: Sliders, color: 'bg-red-600/20 text-red-400 border-red-600/40' },
  ];

  return (
    <div
      data-testid="smartphone-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3 pointer-events-auto"
    >
      <div className="w-[310px] max-w-[92vw] max-h-[90vh] flex flex-col rounded-3xl border-2 border-red-600/70 bg-neutral-950 text-white shadow-[0_20px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Top Phone Notch Bar */}
        <div className="flex items-center justify-between border-b border-white/10 bg-black px-4 py-2.5">
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-red-500">
              GuettoPhone OS
            </div>
            <div className="text-[10px] text-neutral-400">
              ID #{playerId} · {character?.name || 'Cidadão'} · {onlineCount} online
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar Smartphone"
            onClick={onClose}
            className="cursor-pointer rounded-full bg-white/10 p-1.5 text-neutral-300 hover:bg-red-600 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Card */}
        <div className="p-3.5 space-y-3 overflow-y-auto">
          <div className="rounded-xl border border-white/10 bg-neutral-900 p-3 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase text-neutral-400">Saldo Bancário</div>
              <div className="text-lg font-black text-white tabular-nums">
                ${bankBalance.toLocaleString('pt-BR')}
              </div>
              <div className="text-[10px] text-red-400 font-semibold">{district}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-neutral-400">Em Mãos</div>
              <div className="text-sm font-extrabold text-emerald-400 tabular-nums">
                ${cash.toLocaleString('pt-BR')}
              </div>
              {activeMission && (
                <div className="text-[9px] text-amber-300 font-bold mt-1">Missão Ativa</div>
              )}
            </div>
          </div>

          {/* App Grid */}
          <div className="grid grid-cols-3 gap-2">
            {apps.map((app) => {
              const Icon = app.icon;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPanel(app.id);
                  }}
                  className={`cursor-pointer rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1.5 transition-transform active:scale-95 ${app.color}`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-bold">{app.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick Emotes & IFP Tester */}
          <div className="rounded-xl border border-white/10 bg-neutral-900 p-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase text-neutral-400 flex items-center gap-1">
                <Smile className="w-3.5 h-3.5 text-red-500" />
                Ações & Emotes Rápidos
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAnimTester();
                }}
                className="cursor-pointer rounded bg-red-600/80 hover:bg-red-500 px-2 py-0.5 text-[9px] font-extrabold uppercase text-white"
              >
                Testador IFP
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['wave', 'Acenar'],
                  ['point', 'Apontar'],
                  ['talk', 'Falar'],
                  ['sit', 'Sentar'],
                  ['block', 'Defender'],
                  ['kick', 'Chute'],
                ] as Array<[AnimationState, string]>
              ).map(([anim, label]) => (
                <button
                  key={anim}
                  type="button"
                  onClick={() => {
                    onTriggerEmote(anim);
                    onClose();
                  }}
                  className="cursor-pointer rounded-lg border border-white/15 bg-black px-2.5 py-1 text-[10px] font-bold text-neutral-200 hover:border-red-500"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
