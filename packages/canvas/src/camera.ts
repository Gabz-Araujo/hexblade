import type { GridTopology, Point2D } from '@hexblade/engine';

export interface CameraState {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface WorldBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export function clampZoom(zoom: number, min = 0.4, max = 3.0): number {
  return Math.min(max, Math.max(min, zoom));
}

export function worldToScreen(camera: CameraState, world: Point2D): Point2D {
  return {
    x: world.x * camera.zoom + camera.x,
    y: world.y * camera.zoom + camera.y,
  };
}

export function screenToWorld(camera: CameraState, screen: Point2D): Point2D {
  return {
    x: (screen.x - camera.x) / camera.zoom,
    y: (screen.y - camera.y) / camera.zoom,
  };
}

export function zoomAtScreenPoint(
  camera: CameraState,
  screenPoint: Point2D,
  nextZoomRaw: number,
  minZoom = 0.4,
  maxZoom = 3.0,
): CameraState {
  const nextZoom = clampZoom(nextZoomRaw, minZoom, maxZoom);
  const worldBefore = screenToWorld(camera, screenPoint);
  return {
    x: screenPoint.x - worldBefore.x * nextZoom,
    y: screenPoint.y - worldBefore.y * nextZoom,
    zoom: nextZoom,
  };
}

export function computeBoardBounds(topology: GridTopology, cellSize: number): WorldBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const coord of topology.allCoords()) {
    for (const v of topology.cellVertices(coord, cellSize)) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
    }
  }

  return { minX, minY, maxX, maxY };
}

export function fitBoundsToViewport(
  bounds: WorldBounds,
  viewportWidth: number,
  viewportHeight: number,
  padding = 36,
): CameraState {
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const availW = Math.max(1, viewportWidth - padding * 2);
  const availH = Math.max(1, viewportHeight - padding * 2);
  const zoom = clampZoom(Math.min(availW / bw, availH / bh), 0.4, 2.2);

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    x: viewportWidth / 2 - centerX * zoom,
    y: viewportHeight / 2 - centerY * zoom,
    zoom,
  };
}
