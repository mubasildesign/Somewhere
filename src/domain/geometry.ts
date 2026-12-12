import type { Camera } from "./types";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function containsPoint(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

export function zoneAt<T extends Rect & { id: string }>(zones: T[], x: number, y: number): string | null {
  let best: T | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const zone of zones) {
    if (!containsPoint(zone, x, y)) continue;
    const area = zone.width * zone.height;
    if (area < bestArea) {
      best = zone;
      bestArea = area;
    }
  }
  return best?.id ?? null;
}

export function unionBounds(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function fitCamera(bounds: Rect, viewWidth: number, viewHeight: number, padding = 72): Camera {
  const availableWidth = Math.max(120, viewWidth - padding * 2);
  const availableHeight = Math.max(120, viewHeight - padding * 2);
  const zoom = clamp(
    Math.min(availableWidth / Math.max(bounds.width, 1), availableHeight / Math.max(bounds.height, 1)),
    0.15,
    2.4,
  );
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
    zoom,
  };
}

export function worldFromScreen(
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
  screenX: number,
  screenY: number,
): { x: number; y: number } {
  return {
    x: (screenX - viewWidth / 2) / camera.zoom + camera.x,
    y: (screenY - viewHeight / 2) / camera.zoom + camera.y,
  };
}

export function screenFromWorld(
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
  worldX: number,
  worldY: number,
): { x: number; y: number } {
  return {
    x: (worldX - camera.x) * camera.zoom + viewWidth / 2,
    y: (worldY - camera.y) * camera.zoom + viewHeight / 2,
  };
}
