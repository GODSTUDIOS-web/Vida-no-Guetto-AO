import { useEffect, useRef } from 'react';
import type { ActiveJobMission, RemotePlayerState, WorldZone } from '../shared/types';
import type { RoadSegmentRect } from '../game/world/losSantosMap';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerRotY: number;
  roads: RoadSegmentRect[];
  buildings: Array<{ x: number; z: number; w: number; d: number; color: string }>;
  zones: WorldZone[];
  remotePlayers: RemotePlayerState[];
  activeMission: ActiveJobMission | null;
  shape?: 'rect' | 'circle';
  width?: number;
  height?: number;
}

export function Minimap({
  playerX,
  playerZ,
  playerRotY,
  roads,
  buildings,
  zones,
  remotePlayers,
  activeMission,
  shape = 'rect',
  width = 164,
  height = 120,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scale = shape === 'circle' ? 1.05 : 1.35; // pixels per meter
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = '#1b271c';
    ctx.fillRect(0, 0, w, h);

    // Ocean strip on right
    const oceanScreenX = cx + (84 - playerX) * scale;
    if (oceanScreenX < w) {
      ctx.fillStyle = '#0e526b';
      ctx.fillRect(Math.max(0, oceanScreenX), 0, w - Math.max(0, oceanScreenX), h);
    }

    // Roads
    ctx.fillStyle = '#333942';
    for (const r of roads) {
      const sx = cx + (r.x - r.w / 2 - playerX) * scale;
      const sy = cy + (r.z - r.d / 2 - playerZ) * scale;
      ctx.fillRect(sx, sy, r.w * scale, r.d * scale);
    }

    // Buildings
    for (const b of buildings) {
      const sx = cx + (b.x - b.w / 2 - playerX) * scale;
      const sy = cy + (b.z - b.d / 2 - playerZ) * scale;
      ctx.fillStyle = '#526071';
      ctx.fillRect(sx, sy, b.w * scale, b.d * scale);
    }

    // Zone markers
    for (const z of zones) {
      const sx = cx + (z.x - playerX) * scale;
      const sy = cy + (z.z - playerZ) * scale;
      ctx.fillStyle =
        z.kind === 'bank'
          ? '#f59e0b'
          : z.kind === 'hospital'
            ? '#ef4444'
            : z.kind === 'job_hub'
              ? '#22c55e'
              : '#38bdf8';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active job waypoint
    if (activeMission) {
      const mx = cx + (activeMission.targetX - playerX) * scale;
      const my = cy + (activeMission.targetZ - playerZ) * scale;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Remote players
    ctx.fillStyle = '#e2e8f0';
    for (const rp of remotePlayers) {
      const rx = cx + (rp.x - playerX) * scale;
      const ry = cy + (rp.z - playerZ) * scale;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Local Player Arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-playerRotY + Math.PI);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, playerRotY, roads, buildings, zones, remotePlayers, activeMission, shape]);

  return (
    <div
      data-testid={shape === 'circle' ? 'circular-minimap' : 'rect-minimap'}
      className={`relative overflow-hidden bg-[#111713] shadow-[0_6px_18px_rgba(0,0,0,0.65)] ${
        shape === 'circle'
          ? 'rounded-full border-2 border-red-600/80'
          : 'rounded border-2 border-[#2a332d]'
      }`}
    >
      <canvas ref={canvasRef} width={width} height={height} className="block" />
      {shape !== 'circle' && (
        <div className="pointer-events-none absolute bottom-1 right-1.5 text-[9px] font-bold tracking-widest text-emerald-300/90 uppercase">
          LS GPS
        </div>
      )}
    </div>
  );
}
