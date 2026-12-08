import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUp, Zap, Hand, Swords, ArrowDownToLine } from 'lucide-react';
import type { MobileControlSettings } from '../game/mobile/mobileConfig';
import { triggerHaptic } from '../game/mobile/mobileConfig';

export interface MobileAnalogInput {
  moveX: number; // -1..1 (right positive)
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  crouch: boolean;
}

interface MobileControlsProps {
  settings: MobileControlSettings;
  inVehicle: boolean;
  canInteract: boolean;
  crouching: boolean;
  onAnalogChange: (next: MobileAnalogInput) => void;
  onJump: () => void;
  onAttack: () => void;
  onInteract: () => void;
  onToggleCrouch: () => void;
  onCameraDelta: (dx: number, dy: number) => void;
  onCameraPinch: (prevSpanPx: number, nextSpanPx: number) => void;
}

/**
 * True multitouch Landscape overlay (Black / Red / White, translucent rounded cards).
 * Uses explicit PointerEvent pointerId tracking so joystick + camera swipe + action buttons
 * operate simultaneously without interfering with each other or scrolling the viewport.
 */
export function MobileControls({
  settings,
  inVehicle,
  canInteract,
  crouching,
  onAnalogChange,
  onJump,
  onAttack,
  onInteract,
  onToggleCrouch,
  onCameraDelta,
  onCameraPinch,
}: MobileControlsProps) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [runHeld, setRunHeld] = useState(false);
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const camPointers = useRef(new Map<number, { x: number; y: number }>());
  const analogRef = useRef({ moveX: 0, moveY: 0, sprint: false, crouch: crouching });

  const scale = settings.buttonScale;
  const opacity = settings.opacity;
  const swapped = settings.layout === 'left_handed';
  const compact = settings.layout === 'compact';

  const joyRadius = Math.round((compact ? 42 : 48) * scale);
  const joyDiameter = joyRadius * 2 + 24;

  const emitAnalog = (moveX: number, moveY: number, sprintVal = runHeld, crouchVal = crouching) => {
    analogRef.current = { moveX, moveY, sprint: sprintVal, crouch: crouchVal };
    onAnalogChange(analogRef.current);
  };

  // --- Virtual Joystick Pointer Handlers ---
  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (joyPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    joyOrigin.current = { x: cx, y: cy };
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const updateJoystickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - joyOrigin.current.x;
    const dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(joyRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnobOffset({ x: kx, y: ky });

    const normX = clamped < 5 ? 0 : kx / joyRadius;
    const normForward = clamped < 5 ? 0 : -ky / joyRadius;
    emitAnalog(Number(normX.toFixed(3)), Number(normForward.toFixed(3)));
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    emitAnalog(0, 0);
  };

  // --- Camera Touch Zone (1-finger orbit + 2-finger pinch zoom) ---
  const handleCamDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests may omit pointer capture
    }
    camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const handleCamMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const prev = camPointers.current.get(e.pointerId);
    if (!prev) return;
    if (camPointers.current.size === 1) {
      const dx = (e.clientX - prev.x) * settings.cameraSensitivity;
      const dy = (e.clientY - prev.y) * settings.cameraSensitivity;
      camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      onCameraDelta(dx, dy);
    } else if (camPointers.current.size === 2) {
      const entries = Array.from(camPointers.current.entries());
      const other = entries[0][0] === e.pointerId ? entries[1][1] : entries[0][1];
      const prevSpan = Math.hypot(prev.x - other.x, prev.y - other.y);
      const nextSpan = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      onCameraPinch(prevSpan, nextSpan);
    } else {
      camPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  };

  const handleCamUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    camPointers.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors
    }
  };

  const btnSize = Math.round((compact ? 48 : 54) * scale);
  const bigBtnSize = Math.round((compact ? 56 : 62) * scale);

  const actionButtonStyle = (active: boolean, disabled = false, sizePx = btnSize) => ({
    width: `${sizePx}px`,
    height: `${sizePx}px`,
    opacity: disabled ? opacity * 0.42 : opacity,
    borderColor: active ? '#ef4444' : 'rgba(255,255,255,0.22)',
    backgroundColor: active ? 'rgba(185, 28, 28, 0.92)' : 'rgba(10, 10, 12, 0.88)',
  });

  const joystickCluster = (
    <div
      data-testid="mobile-joystick"
      onPointerDown={handleJoyDown}
      onPointerMove={handleJoyMove}
      onPointerUp={handleJoyUp}
      onPointerCancel={handleJoyUp}
      style={{
        width: `${joyDiameter}px`,
        height: `${joyDiameter}px`,
        opacity,
        backgroundColor: 'rgba(10, 10, 12, 0.72)',
      }}
      className="pointer-events-auto relative flex items-center justify-center rounded-full border-2 border-red-600/80 shadow-[0_8px_24px_rgba(0,0,0,0.65)] touch-none select-none"
    >
      <div className="pointer-events-none absolute inset-3 rounded-full border border-white/15" />
      <div
        style={{
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          width: `${Math.round(44 * scale)}px`,
          height: `${Math.round(44 * scale)}px`,
        }}
        className="pointer-events-none rounded-full border-2 border-white bg-red-600/90 shadow-lg"
      />
    </div>
  );

  const buttonsCluster = (
    <div
      data-testid="mobile-action-buttons"
      className="pointer-events-auto grid grid-cols-3 gap-2 items-end touch-none select-none"
    >
      {/* Top row: CROUCH, RUN (hold) */}
      <button
        type="button"
        aria-label="Agachar"
        disabled={inVehicle}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (inVehicle) return;
          triggerHaptic(settings.vibration);
          setPressedBtn('crouch');
          onToggleCrouch();
        }}
        onPointerUp={() => setPressedBtn(null)}
        onPointerCancel={() => setPressedBtn(null)}
        style={actionButtonStyle(crouching || pressedBtn === 'crouch', inVehicle)}
        className="rounded-xl border-2 text-white flex flex-col items-center justify-center shadow-lg transition-transform active:scale-95"
      >
        <ArrowDownToLine className="w-5 h-5" />
        <span className="text-[9px] font-black uppercase mt-0.5">AGACHAR</span>
      </button>

      <button
        type="button"
        aria-label="Correr"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          triggerHaptic(settings.vibration);
          setRunHeld(true);
          emitAnalog(analogRef.current.moveX, analogRef.current.moveY, true, crouching);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setRunHeld(false);
          emitAnalog(analogRef.current.moveX, analogRef.current.moveY, false, crouching);
        }}
        onPointerCancel={() => {
          setRunHeld(false);
          emitAnalog(analogRef.current.moveX, analogRef.current.moveY, false, crouching);
        }}
        style={actionButtonStyle(runHeld)}
        className="rounded-xl border-2 text-white flex flex-col items-center justify-center shadow-lg transition-transform active:scale-95"
      >
        <Zap className="w-5 h-5" />
        <span className="text-[9px] font-black uppercase mt-0.5">CORRER</span>
      </button>

      <button
        type="button"
        aria-label="Interagir"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          triggerHaptic(settings.vibration);
          setPressedBtn('interact');
          onInteract();
        }}
        onPointerUp={() => setPressedBtn(null)}
        onPointerCancel={() => setPressedBtn(null)}
        style={actionButtonStyle(canInteract || pressedBtn === 'interact')}
        className="rounded-xl border-2 text-white flex flex-col items-center justify-center shadow-lg transition-transform active:scale-95"
      >
        <Hand className="w-5 h-5" />
        <span className="text-[9px] font-black uppercase mt-0.5">AGIR</span>
      </button>

      {/* Bottom row: empty spacer, ATTACK, JUMP */}
      <div />

      <button
        type="button"
        aria-label="Atacar"
        disabled={inVehicle}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (inVehicle) return;
          triggerHaptic(settings.vibration, 20);
          setPressedBtn('attack');
          onAttack();
        }}
        onPointerUp={() => setPressedBtn(null)}
        onPointerCancel={() => setPressedBtn(null)}
        style={actionButtonStyle(pressedBtn === 'attack', inVehicle, bigBtnSize)}
        className="rounded-2xl border-2 text-white flex flex-col items-center justify-center shadow-xl transition-transform active:scale-95"
      >
        <Swords className="w-6 h-6 text-red-400" />
        <span className="text-[9px] font-black uppercase mt-0.5">ATACAR</span>
      </button>

      <button
        type="button"
        aria-label="Pular"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          triggerHaptic(settings.vibration);
          setPressedBtn('jump');
          onJump();
        }}
        onPointerUp={() => setPressedBtn(null)}
        onPointerCancel={() => setPressedBtn(null)}
        style={actionButtonStyle(pressedBtn === 'jump', false, bigBtnSize)}
        className="rounded-2xl border-2 text-white flex flex-col items-center justify-center shadow-xl transition-transform active:scale-95"
      >
        <ArrowUp className="w-6 h-6" />
        <span className="text-[9px] font-black uppercase mt-0.5">PULAR</span>
      </button>
    </div>
  );

  return (
    <div
      data-testid="mobile-controls-overlay"
      className="fixed inset-0 z-20 pointer-events-none select-none touch-none"
    >
      {/* Dedicated Camera Touch Pad behind controls (supports 1-finger orbit & 2-finger pinch zoom anywhere) */}
      <div
        data-testid="mobile-camera-pad"
        onPointerDown={handleCamDown}
        onPointerMove={handleCamMove}
        onPointerUp={handleCamUp}
        onPointerCancel={handleCamUp}
        onTouchMove={(e) => {
          if (e.touches.length >= 2) e.preventDefault();
        }}
        className="pointer-events-auto fixed inset-0 touch-none"
      />

      {/* Bottom control anchors positioned away from circular minimap & top HUD */}
      <div
        className={`fixed bottom-4 left-4 right-4 flex items-end justify-between pointer-events-none ${
          swapped ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {joystickCluster}
        {buttonsCluster}
      </div>
    </div>
  );
}
