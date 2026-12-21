import { describe, expect, it } from 'vitest';
import { createHexGrid, createSquareGrid } from '@hexblade/engine';
import {
  computeBoardBounds,
  fitBoundsToViewport,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
  type CameraState,
} from './camera.js';

describe('camera transforms', () => {
  it('round-trips worldToScreen <-> screenToWorld', () => {
    const cam: CameraState = { x: 120, y: -45, zoom: 1.75 };
    const world = { x: 243.5, y: 118.25 };
    const screen = worldToScreen(cam, world);
    const back = screenToWorld(cam, screen);
    expect(back.x).toBeCloseTo(world.x, 8);
    expect(back.y).toBeCloseTo(world.y, 8);
  });

  it('keeps focal world point pinned during zoomAtScreenPoint', () => {
    const cam: CameraState = { x: 40, y: 60, zoom: 1.0 };
    const cursor = { x: 320, y: 210 };
    const worldBefore = screenToWorld(cam, cursor);
    const zoomed = zoomAtScreenPoint(cam, cursor, 1.8);
    const worldAfter = screenToWorld(zoomed, cursor);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 8);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 8);
  });

  it('fits both square and hex boards inside viewport bounds', () => {
    for (const grid of [createSquareGrid(10, 8), createHexGrid(10, 8)]) {
      const bounds = computeBoardBounds(grid, 64);
      const cam = fitBoundsToViewport(bounds, 1000, 700, 32);
      const tl = worldToScreen(cam, { x: bounds.minX, y: bounds.minY });
      const br = worldToScreen(cam, { x: bounds.maxX, y: bounds.maxY });
      expect(tl.x).toBeGreaterThanOrEqual(31.5);
      expect(tl.y).toBeGreaterThanOrEqual(31.5);
      expect(br.x).toBeLessThanOrEqual(1000 - 31.5);
      expect(br.y).toBeLessThanOrEqual(700 - 31.5);
    }
  });
});
