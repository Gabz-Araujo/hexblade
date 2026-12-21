import {
  coordKey,
  createTopology,
  getActiveUnitId,
  type Coord,
  type EncounterState,
  type GridTopology,
  type Point2D,
  type UnitState,
} from '@hexblade/engine';
import {
  computeBoardBounds,
  fitBoundsToViewport,
  screenToWorld,
  zoomAtScreenPoint,
  type CameraState,
} from './camera.js';

export interface TacticalViewportOptions {
  readonly cellSize?: number;
  readonly showCoords?: boolean;
  readonly onCellClick?: (coord: Coord) => void;
  readonly onCellHover?: (coord: Coord | null) => void;
}

export interface TacticalHighlights {
  readonly reachable?: readonly Coord[];
  readonly attackable?: readonly Coord[];
}

const COLORS = {
  bg: '#0b0f17',
  cellFill: '#121926',
  cellStroke: '#243044',
  blockedFill: '#1f2937',
  blockedHatch: '#334155',
  reachableFill: 'rgba(16, 185, 129, 0.16)',
  reachableStroke: 'rgba(52, 211, 153, 0.65)',
  attackableFill: 'rgba(244, 63, 94, 0.18)',
  attackableStroke: 'rgba(251, 113, 133, 0.85)',
  hoverStroke: '#93c5fd',
  activeRing: '#fbbf24',
  partyToken: '#0ea5e9',
  enemyToken: '#ef4444',
  neutralToken: '#a855f7',
  tokenBorder: '#f8fafc',
  hpBg: '#0f172a',
  hpHigh: '#22c55e',
  hpMid: '#f59e0b',
  hpLow: '#ef4444',
  coordText: 'rgba(148, 163, 184, 0.45)',
};

function tracePolygon(ctx: CanvasRenderingContext2D, vertices: readonly Point2D[]): void {
  const first = vertices[0];
  if (first === undefined) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < vertices.length; i += 1) {
    const v = vertices[i];
    if (v !== undefined) {
      ctx.lineTo(v.x, v.y);
    }
  }
  ctx.closePath();
}

function unitInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    const a = parts[0]?.[0] ?? '';
    const b = parts[1]?.[0] ?? '';
    return (a + b).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function factionColor(faction: string): string {
  if (faction === 'party') return COLORS.partyToken;
  if (faction === 'enemies') return COLORS.enemyToken;
  return COLORS.neutralToken;
}

export class TacticalViewport {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cellSize: number;
  private showCoords: boolean;
  private readonly onCellClick: ((coord: Coord) => void) | undefined;
  private readonly onCellHover: ((coord: Coord | null) => void) | undefined;

  private state: EncounterState | null = null;
  private topology: GridTopology | null = null;
  private highlights: TacticalHighlights = {};
  private camera: CameraState = { x: 0, y: 0, zoom: 1 };
  private hoveredCoord: Coord | null = null;

  private isPanning = false;
  private lastPointer: Point2D = { x: 0, y: 0 };
  private dragDistance = 0;

  private readonly resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, options: TacticalViewportOptions = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.cellSize = options.cellSize ?? 68;
    this.showCoords = options.showCoords ?? false;
    this.onCellClick = options.onCellClick;
    this.onCellHover = options.onCellHover;

    this.resizeCanvas();
    this.resizeObserver = new ResizeObserver(() => {
      this.resizeCanvas();
      this.render();
    });
    this.resizeObserver.observe(this.canvas);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public setState(state: EncounterState, highlights: TacticalHighlights = {}, refit = false): void {
    const prevTopo = this.topology;
    const topologyChanged =
      prevTopo === null ||
      prevTopo.kind !== state.topology.kind ||
      prevTopo.width !== state.topology.width ||
      prevTopo.height !== state.topology.height;

    this.state = state;
    this.highlights = highlights;
    if (topologyChanged) {
      this.topology = createTopology(state.topology);
    }
    if (topologyChanged || refit) {
      this.fitToViewport();
    }
    this.render();
  }

  public setShowCoords(show: boolean): void {
    this.showCoords = show;
    this.render();
  }

  public fitToViewport(): void {
    if (this.topology === null) return;
    const rect = this.canvas.getBoundingClientRect();
    const bounds = computeBoardBounds(this.topology, this.cellSize);
    this.camera = fitBoundsToViewport(bounds, rect.width || 800, rect.height || 600);
  }

  public destroy(): void {
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public render(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    const dpr = window.devicePixelRatio || 1;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.fillStyle = COLORS.bg;
    this.ctx.fillRect(0, 0, width, height);

    if (this.state === null || this.topology === null) return;

    const topology = this.topology;
    const state = this.state;
    const blockedKeys = new Set(state.blocked.map(coordKey));
    const reachableKeys = new Set((this.highlights.reachable ?? []).map(coordKey));
    const attackableKeys = new Set((this.highlights.attackable ?? []).map(coordKey));
    const hoveredKey = this.hoveredCoord !== null ? coordKey(this.hoveredCoord) : null;

    this.ctx.save();
    this.ctx.translate(this.camera.x, this.camera.y);
    this.ctx.scale(this.camera.zoom, this.camera.zoom);

    // 1. Base grid cells + terrain + highlights
    for (const coord of topology.allCoords()) {
      const key = coordKey(coord);
      const vertices = topology.cellVertices(coord, this.cellSize);
      const isBlocked = blockedKeys.has(key);

      tracePolygon(this.ctx, vertices);
      this.ctx.fillStyle = isBlocked ? COLORS.blockedFill : COLORS.cellFill;
      this.ctx.fill();

      if (isBlocked) {
        this.drawBlockedHatch(vertices);
      }

      if (reachableKeys.has(key)) {
        tracePolygon(this.ctx, vertices);
        this.ctx.fillStyle = COLORS.reachableFill;
        this.ctx.fill();
      } else if (attackableKeys.has(key)) {
        tracePolygon(this.ctx, vertices);
        this.ctx.fillStyle = COLORS.attackableFill;
        this.ctx.fill();
      }

      tracePolygon(this.ctx, vertices);
      this.ctx.lineWidth = 1.25 / this.camera.zoom;
      if (attackableKeys.has(key)) {
        this.ctx.strokeStyle = COLORS.attackableStroke;
      } else if (reachableKeys.has(key)) {
        this.ctx.strokeStyle = COLORS.reachableStroke;
      } else {
        this.ctx.strokeStyle = COLORS.cellStroke;
      }
      this.ctx.stroke();

      if (this.showCoords) {
        const center = topology.toPixel(coord, this.cellSize);
        this.ctx.fillStyle = COLORS.coordText;
        this.ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(`${coord.q},${coord.r}`, center.x, center.y + this.cellSize * 0.28);
      }
    }

    // 2. Hovered cell outline
    if (this.hoveredCoord !== null && hoveredKey !== null && topology.inBounds(this.hoveredCoord)) {
      const vertices = topology.cellVertices(this.hoveredCoord, this.cellSize);
      tracePolygon(this.ctx, vertices);
      this.ctx.lineWidth = 2.2 / this.camera.zoom;
      this.ctx.strokeStyle = COLORS.hoverStroke;
      this.ctx.stroke();
    }

    // 3. Units (defeated first, then living so active tokens stay on top)
    const activeUnitId = state.winner === null ? getActiveUnitId(state) : null;
    const allUnits: UnitState[] = state.turn.order
      .map((id) => state.units[id])
      .filter((u): u is UnitState => u !== undefined);

    for (const unit of allUnits) {
      if (!unit.alive) {
        this.drawUnit(topology, unit, false);
      }
    }
    for (const unit of allUnits) {
      if (unit.alive) {
        this.drawUnit(topology, unit, unit.id === activeUnitId);
      }
    }

    this.ctx.restore();
  }

  private drawBlockedHatch(vertices: readonly Point2D[]): void {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const v of vertices) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
    }

    this.ctx.save();
    tracePolygon(this.ctx, vertices);
    this.ctx.clip();
    this.ctx.strokeStyle = COLORS.blockedHatch;
    this.ctx.lineWidth = 1.5;
    const step = 10;
    const span = maxX - minX + (maxY - minY);
    for (let d = -span; d <= span; d += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(minX + d, minY);
      this.ctx.lineTo(minX + d + (maxY - minY), maxY);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  private drawUnit(topology: GridTopology, unit: UnitState, isActive: boolean): void {
    const center = topology.toPixel(unit.pos, this.cellSize);
    const radius = this.cellSize * 0.31;

    if (!unit.alive) {
      this.ctx.save();
      this.ctx.globalAlpha = 0.35;
      this.ctx.strokeStyle = '#94a3b8';
      this.ctx.lineWidth = 2.5;
      const r = radius * 0.65;
      this.ctx.beginPath();
      this.ctx.moveTo(center.x - r, center.y - r);
      this.ctx.lineTo(center.x + r, center.y + r);
      this.ctx.moveTo(center.x + r, center.y - r);
      this.ctx.lineTo(center.x - r, center.y + r);
      this.ctx.stroke();
      this.ctx.restore();
      return;
    }

    if (isActive) {
      this.ctx.beginPath();
      this.ctx.arc(center.x, center.y, radius + 5, 0, Math.PI * 2);
      this.ctx.strokeStyle = COLORS.activeRing;
      this.ctx.lineWidth = 3;
      this.ctx.stroke();
    }

    // Token disc
    this.ctx.beginPath();
    this.ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    this.ctx.fillStyle = factionColor(unit.faction);
    this.ctx.fill();
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = COLORS.tokenBorder;
    this.ctx.stroke();

    // Initials
    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = `700 ${Math.round(radius * 0.85)}px system-ui, -apple-system, sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(unitInitials(unit.name), center.x, center.y + 0.5);

    // HP Bar
    const barW = radius * 2.1;
    const barH = 5;
    const barX = center.x - barW / 2;
    const barY = center.y + radius + 5;
    const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));

    this.ctx.fillStyle = COLORS.hpBg;
    this.ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    this.ctx.fillStyle =
      ratio > 0.5 ? COLORS.hpHigh : ratio > 0.25 ? COLORS.hpMid : COLORS.hpLow;
    this.ctx.fillRect(barX, barY, barW * ratio, barH);
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  private pointerToScreen(e: PointerEvent | WheelEvent): Point2D {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private hitTest(screen: Point2D): Coord | null {
    if (this.topology === null) return null;
    const world = screenToWorld(this.camera, screen);
    const coord = this.topology.fromPixel(world.x, world.y, this.cellSize);
    return this.topology.inBounds(coord) ? coord : null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    const p = this.pointerToScreen(e);
    this.lastPointer = p;
    this.dragDistance = 0;
    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      this.isPanning = true;
      this.canvas.setPointerCapture(e.pointerId);
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const p = this.pointerToScreen(e);
    if (this.isPanning) {
      const dx = p.x - this.lastPointer.x;
      const dy = p.y - this.lastPointer.y;
      this.dragDistance += Math.hypot(dx, dy);
      this.camera = {
        ...this.camera,
        x: this.camera.x + dx,
        y: this.camera.y + dy,
      };
      this.lastPointer = p;
      this.render();
      return;
    }

    const hit = this.hitTest(p);
    const prevKey = this.hoveredCoord !== null ? coordKey(this.hoveredCoord) : null;
    const nextKey = hit !== null ? coordKey(hit) : null;
    if (prevKey !== nextKey) {
      this.hoveredCoord = hit;
      this.onCellHover?.(hit);
      this.render();
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.isPanning) {
      this.isPanning = false;
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (e.button === 0 && this.dragDistance < 5) {
      const hit = this.hitTest(this.pointerToScreen(e));
      if (hit !== null) {
        this.onCellClick?.(hit);
      }
    }
  };

  private readonly handlePointerLeave = (): void => {
    if (this.hoveredCoord !== null) {
      this.hoveredCoord = null;
      this.onCellHover?.(null);
      this.render();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const screen = this.pointerToScreen(e);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    this.camera = zoomAtScreenPoint(this.camera, screen, this.camera.zoom * factor);
    this.render();
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}
