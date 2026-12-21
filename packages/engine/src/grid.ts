export type TopologyKind = 'square' | 'hex';

export interface Coord {
  readonly q: number;
  readonly r: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface TopologyConfig {
  readonly kind: TopologyKind;
  readonly width: number;
  readonly height: number;
}

export interface GridTopology {
  readonly kind: TopologyKind;
  readonly width: number;
  readonly height: number;
  inBounds(coord: Coord): boolean;
  allCoords(): readonly Coord[];
  neighbors(coord: Coord): readonly Coord[];
  distance(a: Coord, b: Coord): number;
  toPixel(coord: Coord, cellSize: number): Point2D;
  fromPixel(x: number, y: number, cellSize: number): Coord;
  cellVertices(coord: Coord, cellSize: number): readonly Point2D[];
}

function normalizeZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

export function makeCoord(q: number, r: number): Coord {
  return { q: normalizeZero(q), r: normalizeZero(r) };
}

export function coordKey(coord: Coord): string {
  return `${normalizeZero(coord.q)},${normalizeZero(coord.r)}`;
}

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.q === b.q && a.r === b.r;
}

export function compareCoords(a: Coord, b: Coord): number {
  if (a.r !== b.r) return a.r - b.r;
  return a.q - b.q;
}

const SQRT3 = Math.sqrt(3);

const SQUARE_DIRS: readonly Coord[] = [
  { q: -1, r: -1 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: -1, r: 0 },
  { q: 1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
  { q: 1, r: 1 },
];

const HEX_DIRS: readonly Coord[] = [
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: -1, r: 0 },
  { q: 1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function createSquareGrid(width: number, height: number): GridTopology {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new RangeError('Grid dimensions must be positive integers');
  }

  const inBounds = (coord: Coord): boolean =>
    Number.isInteger(coord.q) &&
    Number.isInteger(coord.r) &&
    coord.q >= 0 &&
    coord.q < width &&
    coord.r >= 0 &&
    coord.r < height;

  const allCoords = (): readonly Coord[] => {
    const out: Coord[] = [];
    for (let r = 0; r < height; r += 1) {
      for (let q = 0; q < width; q += 1) {
        out.push({ q, r });
      }
    }
    return out;
  };

  const neighbors = (coord: Coord): readonly Coord[] => {
    const out: Coord[] = [];
    for (const d of SQUARE_DIRS) {
      const next = makeCoord(coord.q + d.q, coord.r + d.r);
      if (inBounds(next)) {
        out.push(next);
      }
    }
    return out;
  };

  const distance = (a: Coord, b: Coord): number =>
    Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r));

  const toPixel = (coord: Coord, cellSize: number): Point2D => ({
    x: (coord.q + 0.5) * cellSize,
    y: (coord.r + 0.5) * cellSize,
  });

  const fromPixel = (x: number, y: number, cellSize: number): Coord =>
    makeCoord(Math.floor(x / cellSize), Math.floor(y / cellSize));

  const cellVertices = (coord: Coord, cellSize: number): readonly Point2D[] => {
    const x0 = coord.q * cellSize;
    const y0 = coord.r * cellSize;
    return [
      { x: x0, y: y0 },
      { x: x0 + cellSize, y: y0 },
      { x: x0 + cellSize, y: y0 + cellSize },
      { x: x0, y: y0 + cellSize },
    ];
  };

  return {
    kind: 'square',
    width,
    height,
    inBounds,
    allCoords,
    neighbors,
    distance,
    toPixel,
    fromPixel,
    cellVertices,
  };
}

function cubeRound(fq: number, fr: number): Coord {
  const fs = -fq - fr;
  let rq = Math.round(fq);
  let rr = Math.round(fr);
  const rs = Math.round(fs);

  const qDiff = Math.abs(rq - fq);
  const rDiff = Math.abs(rr - fr);
  const sDiff = Math.abs(rs - fs);

  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }

  return makeCoord(rq, rr);
}

/**
 * Pointy-top axial HexGrid bounded as a clean odd-r rectangular arena of (width x height).
 * Offset (col, row) maps to axial (q = col - floor(row / 2), r = row).
 */
export function createHexGrid(width: number, height: number): GridTopology {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new RangeError('Grid dimensions must be positive integers');
  }

  const inBounds = (coord: Coord): boolean => {
    if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r)) {
      return false;
    }
    if (coord.r < 0 || coord.r >= height) {
      return false;
    }
    const col = coord.q + Math.floor(coord.r / 2);
    return col >= 0 && col < width;
  };

  const allCoords = (): readonly Coord[] => {
    const out: Coord[] = [];
    for (let r = 0; r < height; r += 1) {
      const qOffset = Math.floor(r / 2);
      for (let col = 0; col < width; col += 1) {
        out.push(makeCoord(col - qOffset, r));
      }
    }
    return out;
  };

  const neighbors = (coord: Coord): readonly Coord[] => {
    const out: Coord[] = [];
    for (const d of HEX_DIRS) {
      const next = makeCoord(coord.q + d.q, coord.r + d.r);
      if (inBounds(next)) {
        out.push(next);
      }
    }
    return out;
  };

  const distance = (a: Coord, b: Coord): number => {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  };

  const toPixel = (coord: Coord, cellSize: number): Point2D => {
    const radius = cellSize / SQRT3;
    const x = radius * (SQRT3 * coord.q + (SQRT3 / 2) * coord.r) + cellSize / 2;
    const y = radius * (1.5 * coord.r) + radius;
    return { x, y };
  };

  const fromPixel = (x: number, y: number, cellSize: number): Coord => {
    const radius = cellSize / SQRT3;
    const px = x - cellSize / 2;
    const py = y - radius;
    const fq = ((SQRT3 / 3) * px - (1 / 3) * py) / radius;
    const fr = ((2 / 3) * py) / radius;
    return cubeRound(fq, fr);
  };

  const cellVertices = (coord: Coord, cellSize: number): readonly Point2D[] => {
    const radius = cellSize / SQRT3;
    const center = toPixel(coord, cellSize);
    const vertices: Point2D[] = [];
    for (let i = 0; i < 6; i += 1) {
      const angleRad = (Math.PI / 180) * (60 * i - 30);
      vertices.push({
        x: center.x + radius * Math.cos(angleRad),
        y: center.y + radius * Math.sin(angleRad),
      });
    }
    return vertices;
  };

  return {
    kind: 'hex',
    width,
    height,
    inBounds,
    allCoords,
    neighbors,
    distance,
    toPixel,
    fromPixel,
    cellVertices,
  };
}

export function createTopology(config: TopologyConfig): GridTopology {
  return config.kind === 'hex'
    ? createHexGrid(config.width, config.height)
    : createSquareGrid(config.width, config.height);
}
