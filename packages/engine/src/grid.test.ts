import { describe, expect, it } from 'vitest';
import {
  compareCoords,
  coordKey,
  createHexGrid,
  createSquareGrid,
  type GridTopology,
} from './grid.js';

function runTopologyContractTests(name: string, grid: GridTopology): void {
  describe(`${name} topology contract`, () => {
    it('enumerates exact cell count in canonical order', () => {
      const coords = grid.allCoords();
      expect(coords).toHaveLength(grid.width * grid.height);
      const sorted = [...coords].sort(compareCoords);
      expect(coords).toEqual(sorted);
    });

    it('satisfies neighbor symmetry and bounds', () => {
      for (const c of grid.allCoords()) {
        const nbrs = grid.neighbors(c);
        for (const n of nbrs) {
          expect(grid.inBounds(n)).toBe(true);
          expect(grid.distance(c, n)).toBe(1);
          const backKeys = grid.neighbors(n).map(coordKey);
          expect(backKeys).toContain(coordKey(c));
        }
      }
    });

    it('satisfies metric symmetry and triangle inequality', () => {
      const sample = grid.allCoords().slice(0, 12);
      for (const a of sample) {
        expect(grid.distance(a, a)).toBe(0);
        for (const b of sample) {
          expect(grid.distance(a, b)).toBe(grid.distance(b, a));
          for (const c of sample) {
            expect(grid.distance(a, c)).toBeLessThanOrEqual(
              grid.distance(a, b) + grid.distance(b, c),
            );
          }
        }
      }
    });

    it('round-trips toPixel -> fromPixel for every cell in bounds', () => {
      const cellSize = 64;
      for (const c of grid.allCoords()) {
        const center = grid.toPixel(c, cellSize);
        const hit = grid.fromPixel(center.x, center.y, cellSize);
        expect(hit).toEqual(c);
      }
    });
  });
}

runTopologyContractTests('SquareGrid', createSquareGrid(8, 6));
runTopologyContractTests('HexGrid', createHexGrid(8, 6));

describe('topology-specific geometry', () => {
  it('uses Chebyshev distance on SquareGrid and 4 vertices per cell', () => {
    const sq = createSquareGrid(6, 6);
    expect(sq.distance({ q: 0, r: 0 }, { q: 3, r: 2 })).toBe(3);
    expect(sq.cellVertices({ q: 1, r: 1 }, 40)).toHaveLength(4);
    expect(sq.neighbors({ q: 2, r: 2 })).toHaveLength(8);
  });

  it('uses cube distance on HexGrid and 6 vertices per cell', () => {
    const hex = createHexGrid(6, 6);
    expect(hex.distance({ q: 0, r: 0 }, { q: 2, r: -1 })).toBe(2);
    expect(hex.distance({ q: 0, r: 0 }, { q: 1, r: 1 })).toBe(2);
    expect(hex.cellVertices({ q: 1, r: 1 }, 40)).toHaveLength(6);
    expect(hex.neighbors({ q: 2, r: 2 })).toHaveLength(6);
  });
});
