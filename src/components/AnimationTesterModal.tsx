import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Play, Pause, RotateCcw, Upload, Bone, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { AnimationState } from '../shared/types';
import type { IfpManifest, ParsedIfpPackage } from '../game/animations/ifpParser';
import { sharedIfpLibrary, type ActiveClipDiagnostics } from '../game/animations/AnimationManager';
import { listCharacterModels } from '../game/player/characterRegistry';

interface AnimationTesterModalProps {
  currentModelId: string;
  onSelectModel: (modelId: string) => void;
  onPlayIfpClip: (
    packId: string,
    clipName: string,
    options: { speed: number; loop: boolean; preserveRootMotion: boolean },
  ) => Promise<ActiveClipDiagnostics | null>;
  onPlayMappedAction: (action: AnimationState) => void;
  onSetPaused: (paused: boolean) => void;
  onRestart: () => void;
  onSetSpeed: (speed: number) => void;
  onToggleSkeleton: (visible: boolean) => void;
  onResetToGameplay: () => void;
  onClose: () => void;
}

const ACTION_BUTTONS: Array<{ state: AnimationState; label: string; group: string }> = [
  { state: 'idle', label: 'IDLE', group: 'Mov.' },
  { state: 'walk', label: 'WALK', group: 'Mov.' },
  { state: 'walk_backward', label: 'WALK_BACK', group: 'Mov.' },
  { state: 'run', label: 'RUN', group: 'Mov.' },
  { state: 'sprint', label: 'SPRINT', group: 'Mov.' },
  { state: 'jump', label: 'JUMP', group: 'Mov.' },
  { state: 'fall', label: 'FALL', group: 'Mov.' },
  { state: 'land', label: 'LAND', group: 'Mov.' },
  { state: 'punch', label: 'PUNCH', group: 'Comb.' },
  { state: 'kick', label: 'KICK', group: 'Comb.' },
  { state: 'block', label: 'BLOCK', group: 'Comb.' },
  { state: 'hit', label: 'HIT', group: 'Comb.' },
  { state: 'hurt', label: 'HURT', group: 'Comb.' },
  { state: 'death', label: 'DEATH', group: 'Comb.' },
  { state: 'talk', label: 'TALK', group: 'Int.' },
  { state: 'wave', label: 'WAVE', group: 'Int.' },
  { state: 'point', label: 'POINT', group: 'Int.' },
  { state: 'sit', label: 'SIT', group: 'Int.' },
  { state: 'crouch', label: 'CROUCH', group: 'Int.' },
  { state: 'stand_up', label: 'STAND_UP', group: 'Int.' },
  { state: 'enter_vehicle', label: 'ENTER_VEH', group: 'Veíc.' },
  { state: 'exit_vehicle', label: 'EXIT_VEH', group: 'Veíc.' },
  { state: 'drive', label: 'DRIVE', group: 'Veíc.' },
  { state: 'drive_idle', label: 'DRIVE_IDLE', group: 'Veíc.' },
];

export function AnimationTesterModal({
  currentModelId,
  onSelectModel,
  onPlayIfpClip,
  onPlayMappedAction,
  onSetPaused,
  onRestart,
  onSetSpeed,
  onToggleSkeleton,
  onResetToGameplay,
  onClose,
}: AnimationTesterModalProps) {
  const [manifest, setManifest] = useState<IfpManifest | null>(null);
  const [customPacks, setCustomPacks] = useState<ParsedIfpPackage[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string>('ped');
  const [activePackData, setActivePackData] = useState<ParsedIfpPackage | null>(null);
  const [selectedClipName, setSelectedClipName] = useState<string>('IDLE_stance');
  const [search, setSearch] = useState('');
  const [speed, setSpeed] = useState(1.0);
  const [loop, setLoop] = useState(true);
  const [preserveRootMotion, setPreserveRootMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [diagnostics, setDiagnostics] = useState<ActiveClipDiagnostics | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingPack, setLoadingPack] = useState(false);

  useEffect(() => {
    onToggleSkeleton(true);
    void sharedIfpLibrary.ensureManifest().then((m) => {
      if (m) setManifest(m);
    });
    return () => {
      onToggleSkeleton(false);
      onResetToGameplay();
    };
  }, [onResetToGameplay, onToggleSkeleton]);

  useEffect(() => {
    let active = true;
    const loadSelected = async () => {
      setLoadingPack(true);
      setErrorMsg(null);
      const custom = customPacks.find((c) => c.packId === selectedPackId);
      if (custom) {
        if (active) {
          setActivePackData(custom);
          setLoadingPack(false);
          if (custom.animations.length > 0) {
            setSelectedClipName(custom.animations[0].name);
          }
        }
        return;
      }
      const pkg = await sharedIfpLibrary.loadPack(selectedPackId);
      if (!active) return;
      setLoadingPack(false);
      if (!pkg) {
        setErrorMsg(`Não foi possível carregar o pacote IFP "${selectedPackId}".`);
        return;
      }
      setActivePackData(pkg);
      if (pkg.animations.length > 0 && !pkg.animations.some((a) => a.name === selectedClipName)) {
        setSelectedClipName(pkg.animations[0].name);
      }
    };
    void loadSelected();
    return () => {
      active = false;
    };
  }, [selectedPackId, customPacks]);

  const filteredAnims = useMemo(() => {
    const list = activePackData?.animations ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => a.name.toLowerCase().includes(q));
  }, [activePackData, search]);

  const triggerPlay = async (packId = selectedPackId, clipName = selectedClipName) => {
    setErrorMsg(null);
    setPaused(false);
    const diag = await onPlayIfpClip(packId, clipName, {
      speed,
      loop,
      preserveRootMotion,
    });
    if (!diag) {
      setErrorMsg(`Clipe "${clipName}" não encontrado no pacote "${packId}".`);
      return;
    }
    setDiagnostics(diag);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = sharedIfpLibrary.registerBinaryIfp(buf, file.name);
      setCustomPacks((prev) => [...prev.filter((p) => p.packId !== parsed.packId), parsed]);
      setSelectedPackId(parsed.packId);
      setActivePackData(parsed);
      if (parsed.animations.length > 0) {
        const first = parsed.animations[0].name;
        setSelectedClipName(first);
        await triggerPlay(parsed.packId, first);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao interpretar arquivo .IFP.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      data-testid="animation-tester-panel"
      className="fixed top-3 right-3 bottom-3 sm:bottom-16 z-40 w-[345px] max-w-[92vw] flex flex-col rounded-lg border border-red-600/50 bg-neutral-950/95 text-white shadow-2xl pointer-events-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
        <div>
          <h2 className="text-xs font-black uppercase tracking-wider text-red-500">
            Testador de Animações IFP
          </h2>
          <p className="text-[10px] text-neutral-400">
            Pipeline ANP3/ANPK → Retargeting 3D (glTF Skeleton)
          </p>
        </div>
        <button
          type="button"
          aria-label="Fechar testador IFP"
          onClick={() => {
            onResetToGameplay();
            onClose();
          }}
          className="cursor-pointer rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
        {/* Character selector */}
        <div>
          <div className="text-[10px] font-bold uppercase text-neutral-400 mb-1.5">
            1. Personagem de Teste
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {listCharacterModels().map((m) => {
              const active = currentModelId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectModel(m.id)}
                  className={`cursor-pointer rounded border px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'bg-red-600/25 border-red-500 text-white'
                      : 'bg-neutral-900 border-white/10 text-neutral-300 hover:border-white/30'
                  }`}
                >
                  <div className="font-bold text-[11px] truncate">{m.label}</div>
                  <div className="text-[9px] text-neutral-400 truncate">{m.dffName}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* IFP Pack & Upload */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="ifp-pack-select" className="text-[10px] font-bold uppercase text-neutral-400">
              2. Arquivo IFP ({manifest?.packs.length ?? 19} pacotes)
            </label>
            <label className="cursor-pointer inline-flex items-center gap-1 rounded bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
              <Upload className="w-3 h-3 text-red-400" />
              Importar .IFP
              <input
                type="file"
                accept=".ifp,.IFP"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <select
            id="ifp-pack-select"
            value={selectedPackId}
            onChange={(e) => setSelectedPackId(e.target.value)}
            className="w-full rounded border border-white/15 bg-neutral-900 px-2.5 py-1.5 text-xs text-white"
          >
            {customPacks.map((cp) => (
              <option key={cp.packId} value={cp.packId}>
                [Upload] {cp.sourceFile} ({cp.animationCount} anims)
              </option>
            ))}
            {(manifest?.packs ?? [{ packId: 'ped', sourceFile: 'ped.ifp', animationCount: 300 }]).map((p) => (
              <option key={p.packId} value={p.packId}>
                {p.sourceFile} ({p.animationCount} animações)
              </option>
            ))}
          </select>
        </div>

        {/* Playback Controls */}
        <div className="rounded border border-white/10 bg-neutral-900/90 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void triggerPlay()}
              className="cursor-pointer flex-1 inline-flex items-center justify-center gap-1 rounded bg-red-600 hover:bg-red-500 py-1.5 text-[11px] font-extrabold uppercase text-white"
            >
              <Play className="w-3.5 h-3.5" />
              Reproduzir
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !paused;
                setPaused(next);
                onSetPaused(next);
              }}
              className="cursor-pointer inline-flex items-center justify-center gap-1 rounded border border-white/15 bg-neutral-800 hover:bg-neutral-700 px-2.5 py-1.5 text-[11px] font-bold"
            >
              <Pause className="w-3.5 h-3.5" />
              {paused ? 'Continuar' : 'Pausar'}
            </button>
            <button
              type="button"
              aria-label="Reiniciar animação"
              onClick={onRestart}
              className="cursor-pointer rounded border border-white/15 bg-neutral-800 hover:bg-neutral-700 p-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-neutral-300 mb-0.5">
              <span>Velocidade</span>
              <span className="font-bold tabular-nums">{speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={speed}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSpeed(v);
                onSetSpeed(v);
              }}
              className="w-full accent-red-500"
            />
          </div>

          <div className="flex flex-wrap gap-2 text-[10px]">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showSkeleton}
                onChange={(e) => {
                  setShowSkeleton(e.target.checked);
                  onToggleSkeleton(e.target.checked);
                }}
              />
              <Bone className="w-3 h-3 text-red-400" />
              Visualizar Bones
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
              Loop
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveRootMotion}
                onChange={(e) => setPreserveRootMotion(e.target.checked)}
              />
              Root Motion
            </label>
          </div>
        </div>

        {/* Auto-detected Animation List */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase text-neutral-400">
              3. Blocos Detectados ({filteredAnims.length})
            </span>
            {loadingPack && <span className="text-[10px] text-amber-300">Carregando...</span>}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar animação (ex: Fight, CAR, wave, walk)..."
            className="w-full rounded border border-white/15 bg-neutral-900 px-2.5 py-1 text-xs text-white mb-1.5"
          />
          <div className="max-h-36 overflow-y-auto rounded border border-white/10 bg-neutral-900 divide-y divide-white/5">
            {filteredAnims.map((anim) => {
              const active = selectedClipName === anim.name;
              return (
                <button
                  key={anim.name}
                  type="button"
                  onClick={() => {
                    setSelectedClipName(anim.name);
                    void triggerPlay(selectedPackId, anim.name);
                  }}
                  className={`cursor-pointer w-full flex items-center justify-between px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                    active ? 'bg-red-600/30 text-white font-bold' : 'text-neutral-300 hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{anim.name}</span>
                  <span className="text-[9px] text-neutral-400 tabular-nums shrink-0 ml-2">
                    {anim.boneCount}b · {anim.duration.toFixed(2)}s
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mapped 24 Roleplay States Quick Triggers */}
        <div>
          <div className="text-[10px] font-bold uppercase text-neutral-400 mb-1">
            4. Biblioteca de Ações (24 Estados)
          </div>
          <div className="flex flex-wrap gap-1">
            {ACTION_BUTTONS.map((btn) => (
              <button
                key={btn.state}
                type="button"
                onClick={() => {
                  onResetToGameplay();
                  onPlayMappedAction(btn.state);
                }}
                className="cursor-pointer rounded border border-white/10 bg-neutral-900 hover:border-red-500 hover:bg-red-950/40 px-1.5 py-0.5 text-[9px] font-bold text-neutral-200"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compatibility Diagnostics */}
        {errorMsg && (
          <div className="rounded border border-red-600 bg-red-950/70 p-2 text-[11px] text-red-200 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {diagnostics && (
          <div className="rounded border border-white/10 bg-neutral-900 p-2.5 space-y-1 text-[10px]">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {diagnostics.clipName}
              </span>
              <span className="text-neutral-400 tabular-nums">{diagnostics.duration.toFixed(2)}s</span>
            </div>
            {diagnostics.report && (
              <>
                <div className="text-neutral-300">
                  Bones compatíveis: <strong>{diagnostics.report.matchedBones.length}</strong> /{' '}
                  {diagnostics.report.totalClipBones} · Root Track:{' '}
                  {diagnostics.report.hasRootTrack ? 'Sim' : 'Não'}
                </div>
                {diagnostics.report.warnings.map((w, idx) => (
                  <div key={idx} className="text-amber-300/90">
                    • {w}
                  </div>
                ))}
                {diagnostics.report.errors.map((er, idx) => (
                  <div key={idx} className="text-red-400 font-bold">
                    • {er}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
