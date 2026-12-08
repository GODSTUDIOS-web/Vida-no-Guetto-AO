import type { CharacterProfile } from '../shared/types';
import { listCharacterModels } from '../game/player/characterRegistry';

interface TitleScreenProps {
  character: CharacterProfile | null;
  onStart: () => void;
  onOpenAuth: () => void;
  onSelectModel: (modelId: string) => void;
}

export function TitleScreen({ character, onStart, onOpenAuth, onSelectModel }: TitleScreenProps) {
  const models = listCharacterModels();
  const activeModelId = character?.appearance.modelId || 'man_casual_02';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Asymmetric Left-Third Negative-Space Scrim (no backdrop-filter over WebGL) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(10,13,12,0.88) 0%, rgba(10,13,12,0.58) 42%, rgba(10,13,12,0.08) 78%, transparent 100%)',
        }}
      />

      <div className="relative z-10 flex-1 flex items-center px-8 md:px-16">
        <div className="max-w-md pointer-events-auto">
          {/* Bespoke Inline SVG Title Lockup */}
          <svg
            viewBox="0 0 420 148"
            className="w-full max-w-[390px] mb-6 drop-shadow-[0_6px_20px_rgba(0,0,0,0.85)]"
            role="img"
            aria-label="Vida no Guetto"
          >
            <g>
              <path
                d="M12 18 L54 6 L96 18 L96 54 C96 76 54 92 54 92 C54 92 12 76 12 54 Z"
                fill="#14532d"
                stroke="#4ade80"
                strokeWidth="3"
              />
              <path d="M30 56 L30 34 L42 34 L42 56 M48 56 L48 24 L60 24 L60 56 M66 56 L66 38 L78 38 L78 56" fill="#dcfce7" />
              <circle cx="72" cy="24" r="6" fill="#f59e0b" />
            </g>
            <text
              x="116"
              y="56"
              fill="#f8fafc"
              fontFamily="Impact, Oswald, system-ui, sans-serif"
              fontSize="44"
              letterSpacing="2"
            >
              VIDA NO
            </text>
            <text
              x="116"
              y="108"
              fill="#4ade80"
              stroke="#052e16"
              strokeWidth="4"
              paintOrder="stroke fill"
              fontFamily="Impact, Oswald, system-ui, sans-serif"
              fontSize="56"
              letterSpacing="2"
            >
              GUETTO
            </text>
            <rect x="116" y="122" width="248" height="3" fill="#f59e0b" />
            <text
              x="116"
              y="142"
              fill="#cbd5e1"
              fontFamily="system-ui, sans-serif"
              fontSize="12"
              fontWeight="700"
              letterSpacing="3.5"
            >
              LOS SANTOS · ROLEPLAY 3D
            </text>
          </svg>

          {character && (
            <div className="mb-3 inline-flex items-center gap-3 rounded bg-[#141d17]/90 border border-emerald-700/50 px-3.5 py-2 text-sm text-emerald-100">
              <span className="font-semibold text-emerald-400">{character.name}</span>
              <span className="text-slate-400">·</span>
              <span className="tabular-nums font-semibold text-amber-300">${character.cash + character.bankBalance}</span>
            </div>
          )}

          {/* Initial Test Character Switcher (Teste 01 Female / Teste 02 Male) */}
          <div className="mb-5 flex flex-wrap gap-2">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectModel(m.id)}
                className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-bold transition-colors ${
                  activeModelId === m.id
                    ? 'bg-emerald-800/90 border-emerald-400 text-white'
                    : 'bg-[#141a1e]/85 border-slate-600/70 text-slate-300 hover:border-slate-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="cursor-pointer rounded bg-[#16a34a] hover:bg-[#15803d] active:scale-[0.98] px-7 py-3.5 text-base font-extrabold tracking-wide text-white uppercase shadow-[0_6px_22px_rgba(22,163,74,0.45)] transition-transform"
            >
              Entrar na Cidade
            </button>
            <button
              type="button"
              onClick={onOpenAuth}
              className="cursor-pointer rounded border border-slate-500/70 bg-[#141a1e]/90 hover:bg-[#1e272e] px-5 py-3.5 text-sm font-semibold text-slate-100 transition-colors"
            >
              Conta / Login
            </button>
          </div>
        </div>
      </div>

      {/* Single Flat Borderless Control-Hint Line */}
      <div className="relative z-10 px-8 pb-5 text-xs font-medium tracking-wider text-slate-300/85">
        WASD / Setas Mover · Arrastar Mouse Câmera · Espaço Pular · E Interagir / Veículo · Esc Pausar
      </div>
    </div>
  );
}
