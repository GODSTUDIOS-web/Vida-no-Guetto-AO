import { useCallback, useEffect, useRef, useState } from 'react';
import { WorldEngine } from './game/core/WorldEngine';
import { HttpPollingTransport } from './game/multiplayer/transport';
import { soundSynth } from './game/audio/soundSynth';
import { getCharacterModel } from './game/player/characterRegistry';
import {
  DEFAULT_MOBILE_SETTINGS,
  isMobileViewport,
  loadMobileSettings,
  requestLandscapeAndFullscreen,
  saveMobileSettings,
  type MobileControlSettings,
} from './game/mobile/mobileConfig';
import { TitleScreen } from './components/TitleScreen';
import { GameHud, type ActivePanelId } from './components/GameHud';
import { ChatOverlay } from './components/ChatOverlay';
import { AuthModal } from './components/AuthModal';
import { RoleplayDrawer } from './components/RoleplayDrawer';
import { AdminPanel } from './components/AdminPanel';
import { OrientationGuard } from './components/OrientationGuard';
import { MobileControls } from './components/MobileControls';
import { SmartphoneModal } from './components/SmartphoneModal';
import { AnimationTesterModal } from './components/AnimationTesterModal';
import type {
  ActiveJobMission,
  AnimationState,
  BankTransaction,
  CharacterAppearance,
  CharacterProfile,
  ChatChannel,
  ChatMessage,
  GameScreenState,
  GraphicsSettings,
  HudSnapshot,
  InventoryItem,
  JobDefinition,
  OwnedVehicle,
  PropertyItem,
  RemotePlayerState,
  VehicleDefinition,
} from './shared/types';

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

const INITIAL_GRAPHICS: GraphicsSettings = {
  preset: 'enb_high',
  shadows: true,
  bloom: true,
  ambientOcclusion: true,
  colorGrading: true,
  weather: 'clear',
  timeOfDay: 16.5,
  drawDistance: 180,
};

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  stamina: 100,
  hunger: 92,
  thirst: 90,
  playerId: 'DEMO_1',
  cash: 1850,
  bankBalance: 6500,
  district: 'Guetto Sul (Grove)',
  timeString: '16:30',
  dateTimeString: '07/12 · 16:30',
  speedKmh: 0,
  inVehicleName: null,
  vehicleFuel: 0,
  vehicleMaxFuel: 100,
  interactPrompt: null,
  interactActionType: null,
  interactRefId: null,
  onlineCount: 1,
  playerX: -32,
  playerZ: 30,
  playerRotY: Math.PI,
  activeMission: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const transportRef = useRef(new HttpPollingTransport('/api'));

  const [screenState, setScreenState] = useState<GameScreenState>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'playing' : 'title';
  });
  const [token, setToken] = useState<string>(() => localStorage.getItem('vng_token') || '');
  const [character, setCharacter] = useState<CharacterProfile | null>(null);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [jobs, setJobs] = useState<JobDefinition[]>([]);
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [vehicles, setVehicles] = useState<OwnedVehicle[]>([]);
  const [catalog, setCatalog] = useState<VehicleDefinition[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [activeMission, setActiveMission] = useState<ActiveJobMission | null>(null);
  const [graphics, setGraphics] = useState<GraphicsSettings>(INITIAL_GRAPHICS);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [smartphoneOpen, setSmartphoneOpen] = useState(false);
  const [animTesterOpen, setAnimTesterOpen] = useState(false);
  const [crouchingMobile, setCrouchingMobile] = useState(false);
  const [mobileSettings, setMobileSettings] = useState<MobileControlSettings>(() => loadMobileSettings());
  const [viewportMobile, setViewportMobile] = useState<boolean>(() => isMobileViewport());
  const [activePanel, setActivePanel] = useState<ActivePanelId>(null);
  const [toast, setToast] = useState<string | null>(null);

  const tokenRef = useRef(token);
  const activeMissionRef = useRef(activeMission);
  const jobsRef = useRef(jobs);
  const screenStateRef = useRef(screenState);
  tokenRef.current = token;
  activeMissionRef.current = activeMission;
  jobsRef.current = jobs;
  screenStateRef.current = screenState;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshEconomyAndInventory = useCallback(async (authToken: string) => {
    if (!authToken) return;
    const [ecoRes, invRes] = await Promise.all([
      fetch('/api/economy/state', { headers: { Authorization: `Bearer ${authToken}` } }),
      fetch('/api/inventory/list', { headers: { Authorization: `Bearer ${authToken}` } }),
    ]);
    if (ecoRes.ok) {
      const data = await ecoRes.json();
      setCharacter(data.character);
      setTransactions(data.transactions ?? []);
      setJobs(data.jobs ?? []);
      setProperties(data.properties ?? []);
      setVehicles(data.vehicles ?? []);
      setCatalog(data.catalog ?? []);
      engineRef.current?.setAuthContext(
        authToken,
        data.character.appearance,
        data.character.cash,
        data.character.bankBalance,
        data.character.hp,
        data.character.id,
        data.character.hunger,
        data.character.thirst,
      );
      engineRef.current?.syncVehicles(data.vehicles ?? []);
    }
    if (invRes.ok) {
      const invData = await invRes.json();
      setInventory(invData.items ?? []);
    }
  }, []);

  // Bootstrap authentication (existing token or instant guest citizen)
  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      let currentToken = localStorage.getItem('vng_token') || '';
      if (currentToken) {
        const meRes = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${currentToken}` } });
        if (!meRes.ok) {
          currentToken = '';
          localStorage.removeItem('vng_token');
        }
      }
      if (!currentToken) {
        const guestRes = await fetch('/api/auth/guest', { method: 'POST' });
        if (guestRes.ok) {
          const gData = await guestRes.json();
          currentToken = gData.token;
          localStorage.setItem('vng_token', currentToken);
        }
      }
      if (!active || !currentToken) return;
      setToken(currentToken);
      await refreshEconomyAndInventory(currentToken);
    };
    initAuth();
    return () => {
      active = false;
    };
  }, [refreshEconomyAndInventory]);

  // Mirror screenState to document.body.dataset.state & engine
  useEffect(() => {
    document.body.dataset.state = screenState;
    engineRef.current?.setScreenState(screenState);
  }, [screenState]);

  // Track responsive touch/mobile viewport changes for Landscape controls & HUD
  useEffect(() => {
    const syncViewport = () => setViewportMobile(isMobileViewport());
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  const isMobileLayout =
    mobileSettings.enabledMode === 'always' ||
    (mobileSettings.enabledMode === 'auto' && viewportMobile);

  const handleZoneInteract = useCallback((kind: HudSnapshot['interactActionType'], refId: string | null) => {
    if (kind === 'bank') setActivePanel('bank');
    else if (kind === 'job_hub') setActivePanel('jobs');
    else if (kind === 'dealership' || kind === 'garage') setActivePanel('vehicles');
    else if (kind === 'property') setActivePanel('properties');
    else if (kind === 'shop') setActivePanel('inventory');
    else if (kind === 'hospital') {
      fetch('/api/player/respawn', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.character) {
            setCharacter(d.character);
            engineRef.current?.syncCharacterEconomy(
              d.character.cash,
              d.character.bankBalance,
              d.character.hp,
              d.character.appearance,
            );
            showToast('Saúde restaurada no Hospital All Saints!');
          }
        })
        .catch(() => {});
    } else if (kind === 'fuel' && refId) {
      setActivePanel('vehicles');
    }
  }, [showToast]);

  const handleMissionComplete = useCallback(async () => {
    const mission = activeMissionRef.current;
    if (!mission) return;
    if (mission.stage === 'pickup') {
      const job = jobsRef.current.find((j) => j.id === mission.jobId);
      if (!job) return;
      const nextStage: ActiveJobMission = {
        ...mission,
        stage: 'deliver',
        targetX: job.targetX,
        targetZ: job.targetZ,
      };
      setActiveMission(nextStage);
      engineRef.current?.setActiveMission(nextStage);
      showToast('Carga coletada! Siga até o destino final no GPS.');
      return;
    }

    const res = await fetch('/api/economy/job/complete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenRef.current}`,
      },
      body: JSON.stringify({ jobId: mission.jobId }),
    });
    const data = await res.json();
    if (res.ok && data.character) {
      setCharacter(data.character);
      setTransactions(data.transactions ?? []);
      setActiveMission(null);
      engineRef.current?.setActiveMission(null);
      engineRef.current?.syncCharacterEconomy(
        data.character.cash,
        data.character.bankBalance,
        data.character.hp,
        data.character.appearance,
      );
      showToast(`Serviço concluído! +$${data.payout} na carteira.`);
    }
  }, [showToast]);

  // Mount Three.js WorldEngine ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialPropsSeed: PropertyItem[] = [
      { id: 'prop_grove_12', name: 'Casa Grove Cul-de-Sac #12', district: 'Guetto Sul (Grove)', type: 'house', price: 4500, rentPerCycle: 180, hasGarage: true, x: -52, z: 46, ownerId: null, ownerName: null, rentedById: null, decorTheme: 'classic' },
      { id: 'prop_grove_18', name: 'Sobrado da Esquina #18', district: 'Guetto Sul (Grove)', type: 'house', price: 6200, rentPerCycle: 240, hasGarage: true, x: -24, z: 52, ownerId: null, ownerName: null, rentedById: null, decorTheme: 'street' },
      { id: 'prop_centro_apt', name: 'Loft Torre Central #402', district: 'Centro Financeiro', type: 'apartment', price: 12500, rentPerCycle: 480, hasGarage: true, x: 24, z: -32, ownerId: null, ownerName: null, rentedById: null, decorTheme: 'modern' },
      { id: 'prop_orla_villa', name: 'Cobertura Orla Sul', district: 'Orla Sul & Docas', type: 'apartment', price: 16800, rentPerCycle: 620, hasGarage: true, x: 52, z: 24, ownerId: null, ownerName: null, rentedById: null, decorTheme: 'modern' },
    ];
    const initialVehSeed: OwnedVehicle[] = [
      { id: 'veh_seed_lowrider', ownerId: 'char_demo_1', modelKey: 'lowrider', name: 'Savanna Lowrider', color: '#16a34a', fuel: 88, maxFuel: 100, x: -29, y: 0, z: 34, rotY: 0.6, inGarage: false },
      { id: 'veh_seed_moto', ownerId: 'char_demo_1', modelKey: 'moto', name: 'Sanchez Guetto', color: '#f59e0b', fuel: 54, maxFuel: 60, x: -16, y: 0, z: 22, rotY: -1.1, inGarage: false },
    ];

    const engine = new WorldEngine(
      container,
      DEFAULT_APPEARANCE,
      initialPropsSeed,
      initialVehSeed,
      INITIAL_GRAPHICS,
      transportRef.current,
      {
        onHudUpdate: (snap) => setHud(snap),
        onZoneInteract: (kind, refId) => handleZoneInteract(kind, refId),
        onMissionComplete: () => handleMissionComplete(),
        onRemotePlayersUpdate: (players) => setRemotePlayers(players),
        onPlayerDied: () => setScreenState('gameover'),
      },
    );
    engine.setScreenState(screenStateRef.current);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleMissionComplete, handleZoneInteract]);

  // Chat HTTP Polling while playing
  useEffect(() => {
    if (screenState !== 'playing' || !token) return;
    let active = true;
    const pollChat = async () => {
      const msgs = await transportRef.current.fetchMessages(token, hud.playerX, hud.playerZ);
      if (active) setChatMessages(msgs);
    };
    pollChat();
    const timer = window.setInterval(pollChat, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [screenState, token]);

  const startGame = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    if (screenState === 'gameover') {
      engineRef.current?.respawnAtHospital();
    }
    if (isMobileViewport() && mobileSettings.autoLandscapeFullscreen) {
      void requestLandscapeAndFullscreen();
    }
    setScreenState('playing');
  }, [screenState, mobileSettings.autoLandscapeFullscreen]);

  // Global keyboard shortcuts for Title -> Playing, Pause, Mute & RP panels
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (screenState === 'title' && !authOpen && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startGame();
        return;
      }

      if (e.code === 'Escape') {
        if (authOpen) {
          setAuthOpen(false);
          return;
        }
        if (animTesterOpen) {
          setAnimTesterOpen(false);
          return;
        }
        if (smartphoneOpen) {
          setSmartphoneOpen(false);
          return;
        }
        if (activePanel) {
          setActivePanel(null);
          return;
        }
        if (chatOpen) {
          setChatOpen(false);
          return;
        }
        if (screenState === 'playing') {
          setScreenState('paused');
          return;
        }
        if (screenState === 'paused') {
          setScreenState('playing');
          return;
        }
      }

      if (screenState !== 'playing' || authOpen) return;

      if (e.code === 'F8') {
        e.preventDefault();
        setAnimTesterOpen((o) => !o);
      } else if (e.code === 'KeyM') {
        setMuted((m) => {
          soundSynth.setMuted(!m);
          return !m;
        });
      } else if (e.code === 'KeyT') {
        e.preventDefault();
        setChatOpen((o) => !o);
      } else if (e.code === 'KeyB') {
        setActivePanel((p) => (p === 'bank' ? null : 'bank'));
      } else if (e.code === 'KeyJ') {
        setActivePanel((p) => (p === 'jobs' ? null : 'jobs'));
      } else if (e.code === 'KeyI') {
        setActivePanel((p) => (p === 'inventory' ? null : 'inventory'));
      } else if (e.code === 'KeyV') {
        setActivePanel((p) => (p === 'vehicles' ? null : 'vehicles'));
      } else if (e.code === 'KeyP') {
        setActivePanel((p) => (p === 'properties' ? null : 'properties'));
      } else if (e.code === 'KeyK') {
        setActivePanel((p) => (p === 'character' ? null : 'character'));
      } else if (e.code === 'KeyG') {
        setActivePanel((p) => (p === 'graphics' ? null : 'graphics'));
      } else if (e.code === 'F10' && (character?.role === 'admin' || character?.role === 'moderator')) {
        e.preventDefault();
        setActivePanel((p) => (p === 'admin' ? null : 'admin'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screenState, authOpen, activePanel, chatOpen, smartphoneOpen, animTesterOpen, startGame, character?.role]);

  const mapData = engineRef.current?.getWorldMapData() ?? { roads: [], buildings: [], zones: [] };

  const postJson = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro no servidor.');
    return data;
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090d0b]">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="fixed inset-0" data-testid="world-canvas-mount" />

      {screenState === 'title' && (
        <TitleScreen
          character={character}
          onStart={startGame}
          onOpenAuth={() => setAuthOpen(true)}
          onSelectModel={async (modelId) => {
            const def = getCharacterModel(modelId);
            const nextApp = { ...def.defaultAppearance, modelId: def.id };
            if (token) {
              const data = await postJson('/api/player/character', {
                name: character?.name,
                appearance: nextApp,
              }).catch(() => null);
              if (data?.character) {
                setCharacter(data.character);
                engineRef.current?.syncCharacterEconomy(
                  data.character.cash,
                  data.character.bankBalance,
                  data.character.hp,
                  data.character.appearance,
                );
                return;
              }
            }
            engineRef.current?.syncCharacterEconomy(hud.cash, hud.bankBalance, hud.hp, nextApp);
          }}
        />
      )}

      {screenState === 'playing' && (
        <GameHud
          hud={hud}
          muted={muted}
          micActive={micActive}
          isMobileLayout={isMobileLayout}
          chatOpen={chatOpen}
          activePanel={activePanel}
          isAdmin={character?.role === 'admin' || character?.role === 'moderator'}
          roads={mapData.roads}
          buildings={mapData.buildings}
          zones={mapData.zones}
          remotePlayers={remotePlayers}
          activeMission={activeMission}
          onToggleMute={() =>
            setMuted((m) => {
              soundSynth.setMuted(!m);
              return !m;
            })
          }
          onToggleMic={() => {
            setMicActive((prev) => {
              const next = !prev;
              showToast(next ? 'Microfone de proximidade ativado.' : 'Microfone mutado.');
              return next;
            });
          }}
          onTogglePause={() => setScreenState('paused')}
          onToggleChat={() => setChatOpen((o) => !o)}
          onOpenSmartphone={() => setSmartphoneOpen((o) => !o)}
          onOpenAnimTester={() => setAnimTesterOpen((o) => !o)}
          onOpenPanel={(p) => setActivePanel(p)}
          onTriggerInteract={() => engineRef.current?.triggerInteractAction()}
        />
      )}

      {screenState === 'playing' && isMobileLayout && !activePanel && !smartphoneOpen && !animTesterOpen && (
        <MobileControls
          settings={mobileSettings}
          inVehicle={Boolean(hud.inVehicleName)}
          canInteract={Boolean(hud.interactPrompt)}
          crouching={crouchingMobile}
          onAnalogChange={(analog) => engineRef.current?.setMobileInput(analog)}
          onJump={() => engineRef.current?.triggerMobileJump()}
          onAttack={() => engineRef.current?.triggerMobileAttack()}
          onInteract={() => engineRef.current?.triggerInteractAction()}
          onToggleCrouch={() => {
            const next = engineRef.current?.toggleMobileCrouch() ?? !crouchingMobile;
            setCrouchingMobile(next);
          }}
          onCameraDelta={(dx, dy) => engineRef.current?.applyCameraDelta(dx, dy)}
          onCameraPinch={(prevSpan, nextSpan) => engineRef.current?.applyCameraPinchZoom(prevSpan, nextSpan)}
        />
      )}

      <OrientationGuard enforceLandscape={screenState === 'playing'} />

      {screenState === 'playing' && smartphoneOpen && (
        <SmartphoneModal
          character={character}
          playerId={hud.playerId}
          district={hud.district}
          cash={hud.cash}
          bankBalance={hud.bankBalance}
          onlineCount={hud.onlineCount}
          activeMission={activeMission}
          onOpenPanel={(p) => {
            setSmartphoneOpen(false);
            setActivePanel(p);
          }}
          onTriggerEmote={(anim) => engineRef.current?.triggerEmote(anim)}
          onOpenAnimTester={() => {
            setSmartphoneOpen(false);
            setAnimTesterOpen(true);
          }}
          onClose={() => setSmartphoneOpen(false)}
        />
      )}

      {screenState === 'playing' && animTesterOpen && (
        <AnimationTesterModal
          currentModelId={character?.appearance.modelId || engineRef.current?.getCurrentModelId() || 'man_casual_02'}
          onSelectModel={async (modelId) => {
            const def = getCharacterModel(modelId);
            const nextApp = { ...def.defaultAppearance, modelId: def.id };
            if (token) {
              const data = await postJson('/api/player/character', {
                name: character?.name,
                appearance: nextApp,
              }).catch(() => null);
              if (data?.character) {
                setCharacter(data.character);
                engineRef.current?.syncCharacterEconomy(
                  data.character.cash,
                  data.character.bankBalance,
                  data.character.hp,
                  data.character.appearance,
                );
                return;
              }
            }
            engineRef.current?.syncCharacterEconomy(hud.cash, hud.bankBalance, hud.hp, nextApp);
          }}
          onPlayIfpClip={async (packId, clipName, opts) =>
            (await engineRef.current?.playIfpClipForTester(packId, clipName, opts)) ?? null
          }
          onPlayMappedAction={(action) => engineRef.current?.triggerEmote(action)}
          onSetPaused={(paused) => engineRef.current?.setAnimTesterPaused(paused)}
          onRestart={() => engineRef.current?.restartAnimTester()}
          onSetSpeed={(spd) => engineRef.current?.setAnimTesterSpeed(spd)}
          onToggleSkeleton={(vis) => engineRef.current?.setSkeletonVisualizer(vis)}
          onResetToGameplay={() => engineRef.current?.clearAnimTesterOverride()}
          onClose={() => setAnimTesterOpen(false)}
        />
      )}

      {screenState === 'playing' && chatOpen && (
        <ChatOverlay
          messages={chatMessages}
          onClose={() => setChatOpen(false)}
          onSend={async (ch: ChatChannel, text: string, recipient?: string) => {
            const sent = await transportRef.current.sendMessage(token, {
              channel: ch,
              text,
              recipientName: recipient,
              x: hud.playerX,
              z: hud.playerZ,
            });
            setChatMessages((prev) => [...prev, sent]);
          }}
        />
      )}

      {screenState === 'playing' && activePanel && activePanel !== 'admin' && character && (
        <RoleplayDrawer
          panel={activePanel}
          character={character}
          transactions={transactions}
          jobs={jobs}
          properties={properties}
          vehicles={vehicles}
          catalog={catalog}
          inventory={inventory}
          graphics={graphics}
          mobileSettings={mobileSettings}
          activeMission={activeMission}
          onClose={() => setActivePanel(null)}
          onUpdateCharacter={async (name, appearance) => {
            const data = await postJson('/api/player/character', { name, appearance });
            setCharacter(data.character);
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
          }}
          onTriggerEmote={(anim: AnimationState) => engineRef.current?.triggerEmote(anim)}
          onOpenAnimTester={() => setAnimTesterOpen(true)}
          onAddFriend={async (targetName) => {
            const data = await postJson('/api/social/friend', { targetName });
            setCharacter(data.character);
          }}
          onMarry={async (partnerName) => {
            const data = await postJson('/api/social/marry', { partnerName });
            setCharacter(data.character);
          }}
          onBankAction={async (kind, amount, recipientName) => {
            const endpoint =
              kind === 'deposit'
                ? '/api/economy/deposit'
                : kind === 'withdraw'
                  ? '/api/economy/withdraw'
                  : '/api/economy/transfer';
            const data = await postJson(endpoint, { amount, recipientName });
            setCharacter(data.character);
            setTransactions(data.transactions ?? []);
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
            soundSynth.playCashChime();
          }}
          onStartJob={async (job) => {
            await postJson('/api/economy/job/select', { jobId: job.id });
            const mission: ActiveJobMission = {
              jobId: job.id,
              stage: 'pickup',
              targetX: job.pickupX,
              targetZ: job.pickupZ,
              rewardCash: job.baseSalary,
              rewardXp: job.xpReward,
            };
            setActiveMission(mission);
            engineRef.current?.setActiveMission(mission);
            showToast(`Trabalho iniciado: ${job.title}. Vá ao marcador verde no GPS!`);
          }}
          onBuyProperty={async (propertyId) => {
            const data = await postJson('/api/economy/property/buy', { propertyId });
            setCharacter(data.character);
            setProperties(data.properties);
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
            soundSynth.playCashChime();
          }}
          onRentProperty={async (propertyId) => {
            const data = await postJson('/api/economy/property/rent', { propertyId });
            setCharacter(data.character);
            setProperties(data.properties);
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
          }}
          onDecorateProperty={async (propertyId, decorTheme) => {
            const data = await postJson('/api/economy/property/decorate', { propertyId, decorTheme });
            setProperties(data.properties);
          }}
          onBuyVehicle={async (modelKey, color) => {
            const data = await postJson('/api/economy/vehicle/buy', { modelKey, color });
            setCharacter(data.character);
            setVehicles(data.vehicles);
            engineRef.current?.syncVehicles(data.vehicles);
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
            soundSynth.playCashChime();
          }}
          onSpawnVehicle={async (vehicleId) => {
            const data = await postJson('/api/economy/vehicle/spawn', {
              vehicleId,
              x: hud.playerX + 3.5,
              z: hud.playerZ + 3.5,
            });
            setVehicles(data.vehicles);
            engineRef.current?.syncVehicles(data.vehicles);
            showToast(`${data.vehicle.name} entregue próximo a você!`);
          }}
          onRefuelVehicle={async (vehicleId) => {
            const data = await postJson('/api/economy/vehicle/refuel', { vehicleId });
            setCharacter(data.character);
            if (data.vehicles) {
              setVehicles(data.vehicles);
              engineRef.current?.syncVehicles(data.vehicles);
            }
            engineRef.current?.syncCharacterEconomy(
              data.character.cash,
              data.character.bankBalance,
              data.character.hp,
              data.character.appearance,
            );
          }}
          onInventoryAction={async (itemId, action) => {
            const data = await postJson('/api/inventory/action', { itemId, action });
            setInventory(data.items);
            if (data.character) {
              setCharacter(data.character);
              engineRef.current?.syncCharacterEconomy(
                data.character.cash,
                data.character.bankBalance,
                data.character.hp,
                data.character.appearance,
                data.character.hunger,
                data.character.thirst,
              );
            }
          }}
          onUpdateGraphics={(next) => {
            setGraphics(next);
            engineRef.current?.applyGraphicsSettings(next);
          }}
          onUpdateMobileSettings={(next) => {
            setMobileSettings(next);
            saveMobileSettings(next);
          }}
          onResetMobileSettings={() => {
            setMobileSettings(DEFAULT_MOBILE_SETTINGS);
            saveMobileSettings(DEFAULT_MOBILE_SETTINGS);
            showToast('Controles mobile restaurados para o padrão.');
          }}
          onTeleport={(x, z) => engineRef.current?.teleportTo(x, z)}
        />
      )}

      {screenState === 'playing' && activePanel === 'admin' && (
        <AdminPanel
          token={token}
          onClose={() => setActivePanel(null)}
          onRefreshEconomy={() => refreshEconomyAndInventory(token)}
        />
      )}

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onAuthenticated={async (newToken, char) => {
            localStorage.setItem('vng_token', newToken);
            setToken(newToken);
            setCharacter(char);
            setAuthOpen(false);
            await refreshEconomyAndInventory(newToken);
            showToast(`Bem-vindo, ${char.name}!`);
          }}
        />
      )}

      {screenState === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
          <div className="w-full max-w-sm rounded border border-[#2c3b30] bg-[#0f1511] p-6 text-center text-slate-100 shadow-2xl">
            <h2 className="text-xl font-black uppercase tracking-wider text-emerald-400 mb-1">Jogo Pausado</h2>
            <p className="text-xs text-slate-400 mb-5">{character?.name} · {hud.district}</p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setScreenState('playing')}
                className="cursor-pointer w-full rounded bg-emerald-600 hover:bg-emerald-500 py-2.5 text-sm font-extrabold uppercase text-white"
              >
                Retomar
              </button>
              <button
                type="button"
                onClick={() => {
                  setScreenState('playing');
                  setActivePanel('graphics');
                }}
                className="cursor-pointer w-full rounded border border-slate-700 bg-[#17211a] hover:bg-[#202d24] py-2.5 text-sm font-bold text-slate-200"
              >
                Configurações Gráficas
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setScreenState('title');
                }}
                className="cursor-pointer w-full rounded border border-slate-700 bg-[#17211a] hover:bg-rose-950/60 py-2.5 text-sm font-bold text-slate-300"
              >
                Voltar ao Título
              </button>
            </div>
          </div>
        </div>
      )}

      {screenState === 'gameover' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 pointer-events-auto">
          <div className="w-full max-w-sm rounded border border-rose-700/60 bg-[#120e0f] p-6 text-center text-slate-100 shadow-2xl">
            <h2 className="text-2xl font-black uppercase tracking-wider text-rose-500 mb-1">Hospitalizado</h2>
            <p className="text-xs text-slate-400 mb-5">Você desmaiou em Los Santos e foi levado ao All Saints.</p>
            <div className="grid grid-cols-2 gap-2.5 mb-5">
              <div className="rounded bg-[#1b1416] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Carteira</div>
                <div className="text-base font-bold text-emerald-400 tabular-nums">${hud.cash}</div>
              </div>
              <div className="rounded bg-[#1b1416] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Banco</div>
                <div className="text-base font-bold text-amber-300 tabular-nums">${hud.bankBalance}</div>
              </div>
            </div>
            <button
              type="button"
              data-start="true"
              onClick={startGame}
              className="cursor-pointer w-full rounded bg-emerald-600 hover:bg-emerald-500 py-3 text-sm font-extrabold uppercase text-white"
            >
              Renovar no Hospital
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded border border-emerald-500/60 bg-[#0f1712] px-4 py-2 text-xs font-bold text-emerald-200 shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
