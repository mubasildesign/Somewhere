import { invoke } from "@tauri-apps/api/core";
import { browserDispatch, StoreError } from "./browserStore";
import type {
  Camera,
  Manifest,
  NewWorld,
  OpenPlan,
  PlacementMove,
  SearchHit,
  StorageInfo,
  WorldGraph,
  WorldSummary,
} from "./types";

export { StoreError };

export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function normalize(error: unknown): StoreError {
  if (error instanceof StoreError) return error;
  if (typeof error === "string") {
    try {
      const parsed = JSON.parse(error) as { message?: string; code?: string; retryable?: boolean };
      if (parsed.message) return new StoreError(parsed.code ?? "error", parsed.message, Boolean(parsed.retryable));
    } catch {
      return new StoreError("error", error);
    }
  }
  if (error && typeof error === "object" && "message" in error) {
    const record = error as { message?: string; code?: string; retryable?: boolean };
    if (record.message) return new StoreError(record.code ?? "error", record.message, Boolean(record.retryable));
  }
  return new StoreError("error", "Something went wrong. Try again.", true);
}

async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    if (!isDesktop()) return await browserDispatch<T>(command, args);
    return await invoke<T>(command, args);
  } catch (error) {
    throw normalize(error);
  }
}

export const listWorlds = () => call<WorldSummary[]>("list_worlds");
export const activeWorld = () => call<string | null>("active_world");
export const setActiveWorld = (worldId: string) => call<void>("set_active_world", { worldId });
export const createWorld = (world: NewWorld) => call<string>("create_world", { world });
export const getWorld = (worldId: string) => call<WorldGraph>("get_world", { worldId });
export const saveCamera = (worldId: string, camera: Camera) => call<void>("save_camera", { worldId, camera });
export const movePlacements = (worldId: string, moves: PlacementMove[], coalesce: boolean) =>
  call<void>("move_placements", { worldId, moves, coalesce });
export const updateObject = (objectId: string, title: string, notes: string, url: string | null) =>
  call<void>("update_object", { objectId, title, notes, url });
export const removePlacements = (ids: string[]) => call<void>("remove_placements", { ids });
export const duplicatePlacement = (placementId: string, x: number, y: number) =>
  call<string>("duplicate_placement", { placementId, x, y });
export const setLocked = (placementId: string, locked: boolean) => call<void>("set_locked", { placementId, locked });
export const captureNote = (worldId: string, title: string, notes: string, x: number, y: number) =>
  call<string>("capture_note", { worldId, title, notes, x, y });
export const captureLink = (worldId: string, url: string, title: string, x: number, y: number) =>
  call<string>("capture_link", { worldId, url, title, x, y });
export const importReferences = (worldId: string, paths: string[], x: number, y: number) =>
  call<string[]>("import_references", { worldId, paths, x, y });
export const relinkReference = (objectId: string, path: string) => call<void>("relink_reference", { objectId, path });
export const placeObject = (objectId: string, worldId: string, x: number, y: number) =>
  call<string>("place_object", { objectId, worldId, x, y });
export const searchObjects = (query: string, worldId: string | null) =>
  call<SearchHit[]>("search_objects", { query, worldId });
export const listMissing = () => call<SearchHit[]>("list_missing");
export const refreshReferences = () => call<number>("refresh_references");
export const undo = (worldId: string) => call<boolean>("undo", { worldId });
export const redo = (worldId: string) => call<boolean>("redo", { worldId });
export const renameWorld = (worldId: string, name: string) => call<void>("rename_world", { worldId, name });
export const archiveWorld = (worldId: string, archived: boolean) => call<void>("archive_world", { worldId, archived });
export const deleteWorld = (worldId: string) => call<void>("delete_world", { worldId });
export const duplicateWorld = (worldId: string) => call<string>("duplicate_world", { worldId });
export const createZone = (worldId: string, label: string) => call<string>("create_zone", { worldId, label });
export const updateZone = (zoneId: string, label: string, color: string, icon: string) =>
  call<void>("update_zone", { zoneId, label, color, icon });
export const deleteZone = (zoneId: string) => call<void>("delete_zone", { zoneId });
export const placeShape = (worldId: string, label: string, x: number, y: number, width: number, height: number) =>
  call<string>("place_shape", { worldId, label, x, y, width, height });
export const moveZone = (zoneId: string, x: number, y: number) => call<void>("move_zone", { zoneId, x, y });
export const moveSection = (zoneId: string, x: number, y: number, moves: PlacementMove[]) =>
  call<void>("move_section", { zoneId, x, y, moves });
export const exportWorld = (worldId: string) => call<Manifest>("export_world", { worldId });
export const importWorld = (manifest: Manifest) => call<string>("import_world", { manifest });
export const storageInfo = () => call<StorageInfo>("storage_info");
export const openPlan = (objectId: string) => call<OpenPlan>("open_plan", { objectId });
export const placePiece = (
  worldId: string,
  kind: "furniture" | "surface" | "model",
  title: string,
  prop: string,
  path: string | null,
  x: number,
  y: number,
  width: number,
  height: number,
) => call<string>("place_piece", { worldId, kind, title, prop, path, x, y, width, height });
export const setRotation = (objectId: string, rotation: number) => call<void>("set_rotation", { objectId, rotation });
export const fileThumbnail = (path: string) => call<string>("file_thumbnail", { path });

export type PlaceName = "desktop" | "documents" | "downloads";

export interface PlaceEntry {
  name: string;
  path: string;
  kind: string;
}

export const listPlace = (place: PlaceName) => call<PlaceEntry[]>("list_place", { place });
export const peekThumbnail = (path: string) => call<string>("peek_thumbnail", { path });

export async function launch(plan: OpenPlan) {
  if (plan.action === "url") {
    if (!isDesktop()) {
      window.open(plan.target, "_blank", "noopener,noreferrer");
      return;
    }
    const opener = await import("@tauri-apps/plugin-opener");
    await opener.openUrl(plan.target);
    return;
  }
  if (!isDesktop()) throw new StoreError("desktop", "Opening a file runs in the Somewhere window.");
  const opener = await import("@tauri-apps/plugin-opener");
  try {
    await opener.openPath(plan.target);
  } catch (error) {
    const detail = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    throw new StoreError("desktop", detail ? `Could not open that file. ${detail}` : "Could not open that file.");
  }
}

export async function revealPath(path: string) {
  if (!isDesktop()) throw new StoreError("desktop", "Reveal in Finder runs in the Somewhere window.");
  const opener = await import("@tauri-apps/plugin-opener");
  await opener.revealItemInDir(path);
}

export async function pickFiles(): Promise<string[]> {
  return pickPaths("Add file references");
}

export async function pickPaths(title: string, extensions?: string[]): Promise<string[]> {
  if (!isDesktop()) {
    throw new StoreError("desktop", "Choose files from the Somewhere window. This preview can still place a desk, a table, or a cupboard.");
  }
  const dialog = await import("@tauri-apps/plugin-dialog");
  const picked = await dialog.open({
    multiple: true,
    title,
    filters: extensions ? [{ name: title, extensions }] : undefined,
  });
  if (!picked) return [];
  return Array.isArray(picked) ? picked : [picked];
}
