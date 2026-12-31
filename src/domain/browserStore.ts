import { zoneAt } from "./geometry";
import { uid } from "./templates";
import type {
  Camera,
  DeskObject,
  Manifest,
  NewWorld,
  ObjectKind,
  Placement,
  PlacementMove,
  SearchHit,
  WorldGraph,
  WorldSummary,
  Zone,
  ZoneColor,
} from "./types";

const KEY = "somewhere.v1";
const COLORS = new Set(["bone", "blue", "green", "yellow", "red"]);
const ICONS = new Set([
  "desk", "book", "shield", "bag", "seminar", "pencil", "image", "stack", "ticket", "bed", "notebook", "note", "square",
]);

export class StoreError extends Error {
  code: string;
  retryable: boolean;
  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = "StoreError";
    this.code = code;
    this.retryable = retryable;
  }
}

interface HistMove {
  type: "move";
  before: Placement[];
  after: Placement[];
}
interface HistCreate {
  type: "create";
  objects: DeskObject[];
  placements: Placement[];
}
interface HistRemove {
  type: "remove";
  placements: Placement[];
}
interface HistEdit {
  type: "edit";
  objectId: string;
  before: { title: string; notes: string; url: string | null };
  after: { title: string; notes: string; url: string | null };
}
interface HistLock {
  type: "lock";
  id: string;
  before: boolean;
  after: boolean;
}
type Hist = HistMove | HistCreate | HistRemove | HistEdit | HistLock;

interface EventRow {
  id: number;
  worldId: string;
  undone: boolean;
  at: number;
  payload: Hist;
}

interface Doc {
  worlds: Array<{ id: string; name: string; createdAt: string; archivedAt: string | null }>;
  zones: Zone[];
  objects: DeskObject[];
  placements: Placement[];
  cameras: Record<string, Camera>;
  events: EventRow[];
  nextEvent: number;
  activeWorldId: string | null;
}

function emptyDoc(): Doc {
  return { worlds: [], zones: [], objects: [], placements: [], cameras: {}, events: [], nextEvent: 1, activeWorldId: null };
}

function load(): Doc {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyDoc();
    const parsed = JSON.parse(raw) as Doc;
    const doc = { ...emptyDoc(), ...parsed };
    doc.objects = doc.objects.map((object) => ({ ...object, prop: object.prop ?? null, rotation: object.rotation ?? 0 }));
    return doc;
  } catch {
    return emptyDoc();
  }
}

function save(doc: Doc) {
  try {
    localStorage.setItem(KEY, JSON.stringify(doc));
  } catch {
    throw new StoreError("sqlite", "This browser could not store the desk. Free some local storage and try again.", true);
  }
}

function now() {
  return new Date().toISOString();
}

function fileName(path: string | null): string | null {
  if (!path) return null;
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

function cleanLine(value: string, max: number, label: string) {
  const trimmed = value.trim();
  if (!trimmed) throw new StoreError("bad_input", `${label} needs text.`);
  if ([...trimmed].some((char) => char.charCodeAt(0) < 32)) {
    throw new StoreError("bad_input", `${label} cannot include line breaks.`);
  }
  if ([...trimmed].length > max) throw new StoreError("bad_input", `${label} is too long.`);
  return trimmed;
}

function validateUrl(url: string) {
  const trimmed = url.trim();
  if (/\s/.test(trimmed)) throw new StoreError("bad_url", "The link has a space or a line break. Paste the address only.");
  if (!/^https?:\/\//i.test(trimmed)) throw new StoreError("bad_url", "Use an http or https link.");
  const rest = trimmed.replace(/^https?:\/\//i, "");
  if (!rest || rest.startsWith("/") || rest.startsWith(".")) {
    throw new StoreError("bad_url", "That link is missing a site name.");
  }
}

function requireWorld(doc: Doc, worldId: string) {
  const world = doc.worlds.find((item) => item.id === worldId);
  if (!world) throw new StoreError("not_found", "That desk is not on this computer anymore.");
  return world;
}

function placementOf(doc: Doc, id: string) {
  const placement = doc.placements.find((item) => item.id === id);
  if (!placement) throw new StoreError("not_found", "That placement is no longer on the desk.");
  return placement;
}

function pushEvent(doc: Doc, worldId: string, payload: Hist, coalesce: boolean) {
  const latest = [...doc.events].reverse().find((event) => event.worldId === worldId);
  if (latest && !latest.undone && coalesce && latest.payload.type === "move" && payload.type === "move") {
    const beforeIds = latest.payload.before.map((item) => item.id).sort().join();
    const afterIds = payload.after.map((item) => item.id).sort().join();
    if (beforeIds === afterIds && Date.now() - latest.at < 800) {
      latest.payload = { type: "move", before: latest.payload.before, after: payload.after };
      latest.at = Date.now();
      return;
    }
  }
  doc.events = doc.events.filter((event) => event.worldId !== worldId || !event.undone);
  doc.events.push({ id: doc.nextEvent, worldId, undone: false, at: Date.now(), payload });
  doc.nextEvent += 1;
}

function apply(doc: Doc, payload: Hist, forward: boolean) {
  if (payload.type === "move") {
    const rows = forward ? payload.after : payload.before;
    for (const row of rows) {
      const placement = doc.placements.find((item) => item.id === row.id);
      if (!placement) continue;
      placement.x = row.x;
      placement.y = row.y;
      placement.width = row.width;
      placement.height = row.height;
      placement.z = row.z;
      placement.zoneId = doc.zones.some((zone) => zone.id === row.zoneId) ? row.zoneId : null;
    }
  } else if (payload.type === "create") {
    if (forward) {
      for (const object of payload.objects) {
        if (!doc.objects.some((item) => item.id === object.id)) doc.objects.push(structuredClone(object));
      }
      for (const placement of payload.placements) {
        if (!doc.placements.some((item) => item.id === placement.id)) doc.placements.push(structuredClone(placement));
      }
    } else {
      const placementIds = new Set(payload.placements.map((item) => item.id));
      const objectIds = new Set(payload.objects.map((item) => item.id));
      doc.placements = doc.placements.filter((item) => !placementIds.has(item.id));
      doc.objects = doc.objects.filter((item) => !objectIds.has(item.id));
    }
  } else if (payload.type === "remove") {
    if (forward) {
      const ids = new Set(payload.placements.map((item) => item.id));
      doc.placements = doc.placements.filter((item) => !ids.has(item.id));
    } else {
      for (const placement of payload.placements) {
        if (!doc.placements.some((item) => item.id === placement.id)) doc.placements.push(structuredClone(placement));
      }
    }
  } else if (payload.type === "edit") {
    const object = doc.objects.find((item) => item.id === payload.objectId);
    if (!object) return;
    const text = forward ? payload.after : payload.before;
    object.title = text.title;
    object.notes = text.notes;
    object.url = text.url;
    object.updatedAt = now();
  } else if (payload.type === "lock") {
    const placement = doc.placements.find((item) => item.id === payload.id);
    if (placement) placement.locked = forward ? payload.after : payload.before;
  }
}

function summary(doc: Doc, worldId: string): WorldSummary {
  const world = requireWorld(doc, worldId);
  const zones = doc.zones.filter((zone) => zone.worldId === worldId);
  const placements = doc.placements.filter((placement) => placement.worldId === worldId);
  const missing = new Set(
    placements
      .map((placement) => doc.objects.find((object) => object.id === placement.objectId))
      .filter((object) => object?.status === "missing")
      .map((object) => object!.id),
  );
  return {
    id: world.id,
    name: world.name,
    createdAt: world.createdAt,
    archivedAt: world.archivedAt,
    placementCount: placements.length,
    zoneCount: zones.length,
    missingCount: missing.size,
    zones: zones.slice(0, 4).map((zone) => ({ label: zone.label, color: zone.color })),
  };
}

function graph(doc: Doc, worldId: string): WorldGraph {
  const world = requireWorld(doc, worldId);
  const objectIds = new Set(doc.placements.filter((item) => item.worldId === worldId).map((item) => item.objectId));
  return {
    world: { id: world.id, name: world.name, createdAt: world.createdAt, archivedAt: world.archivedAt },
    zones: doc.zones.filter((zone) => zone.worldId === worldId),
    objects: doc.objects.filter((object) => objectIds.has(object.id)),
    placements: doc.placements.filter((placement) => placement.worldId === worldId),
    camera: doc.cameras[worldId] ?? { x: 640, y: 420, zoom: 1 },
    canUndo: doc.events.some((event) => event.worldId === worldId && !event.undone),
    canRedo: doc.events.some((event) => event.worldId === worldId && event.undone),
  };
}

function hit(doc: Doc, object: DeskObject, placement?: Placement): SearchHit {
  const zone = placement ? doc.zones.find((item) => item.id === placement.zoneId) : undefined;
  const world = placement ? doc.worlds.find((item) => item.id === placement.worldId) : undefined;
  return {
    objectId: object.id,
    placementId: placement?.id ?? null,
    worldId: placement?.worldId ?? null,
    worldName: world?.name ?? null,
    zoneLabel: zone?.label ?? null,
    title: object.title,
    kind: object.kind,
    status: object.status,
    fileName: object.fileName,
    path: object.path,
    snippet: object.notes.replace(/\s+/g, " ").slice(0, 90),
  };
}

function createWorld(doc: Doc, world: NewWorld) {
  const name = cleanLine(world.name, 120, "The desk name");
  if (world.zones.length > 200 || world.objects.length > 5000 || world.placements.length > 5000) {
    throw new StoreError("bad_input", "That desk is larger than Somewhere can import in one pass.");
  }
  const zoneIds = new Set<string>();
  for (const zone of world.zones) {
    if (zoneIds.has(zone.id)) throw new StoreError("bad_input", "Two rooms in this desk share an id.");
    zoneIds.add(zone.id);
    cleanLine(zone.label, 80, "A room name");
    if (!COLORS.has(zone.color)) throw new StoreError("bad_input", "Choose one of the desk colors.");
    if (!ICONS.has(zone.icon)) throw new StoreError("bad_input", "Choose one of the desk icons.");
  }
  const objectIds = new Set<string>();
  for (const object of world.objects) {
    if (objectIds.has(object.id)) throw new StoreError("bad_input", "Two items in this desk share an id.");
    objectIds.add(object.id);
    cleanLine(object.title, 160, "An item title");
    if (object.kind === "link") {
      if (!object.url) throw new StoreError("bad_url", "A link needs an http or https address.");
      validateUrl(object.url);
    }
    if (object.kind === "note" && (object.url || object.path)) {
      throw new StoreError("bad_input", "A note cannot also be a file or a link.");
    }
  }
  for (const placement of world.placements) {
    if (!objectIds.has(placement.objectId)) {
      throw new StoreError("bad_input", "A placement points at an item that is not in the desk.");
    }
    if (placement.zoneId && !zoneIds.has(placement.zoneId)) {
      throw new StoreError("bad_input", "A placement points at a room that is not in the desk.");
    }
  }
  const id = uid();
  const createdAt = now();
  const ids = new Map<string, string>();
  const mapId = (value: string) => {
    const existing = ids.get(value);
    if (existing) return existing;
    const next = uid();
    ids.set(value, next);
    return next;
  };
  doc.worlds.unshift({ id, name, createdAt, archivedAt: null });
  for (const zone of world.zones) mapId(zone.id);
  for (const object of world.objects) mapId(object.id);
  for (const zone of world.zones) {
    doc.zones.push({
      ...zone,
      id: mapId(zone.id),
      parentId: zone.parentId ? mapId(zone.parentId) : null,
      worldId: id,
      color: zone.color as ZoneColor,
    });
  }
  for (const object of world.objects) {
    const kind = object.kind as ObjectKind;
    doc.objects.push({
      id: mapId(object.id),
      kind,
      title: object.title.trim(),
      notes: object.notes,
      url: kind === "link" ? object.url : null,
      path: object.path,
      fileName: fileName(object.path),
      status: object.path ? "missing" : "ready",
      createdAt,
      updatedAt: createdAt,
      prop: object.prop ?? null,
      rotation: object.rotation ?? 0,
    });
  }
  for (const placement of world.placements) {
    doc.placements.push({
      ...placement,
      id: mapId(placement.id),
      objectId: mapId(placement.objectId),
      zoneId: placement.zoneId ? mapId(placement.zoneId) : null,
      worldId: id,
    });
  }
  doc.cameras[id] = world.camera;
  return id;
}

function nextZ(doc: Doc, worldId: string) {
  return doc.placements.filter((item) => item.worldId === worldId).reduce((max, item) => Math.max(max, item.z), 0) + 1;
}

function capture(doc: Doc, worldId: string, kind: "note" | "link", title: string, notes: string, url: string | null, x: number, y: number) {
  requireWorld(doc, worldId);
  const resolved = title.trim() || (kind === "link" && url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : "Untitled");
  const cleanTitle = cleanLine(resolved, 160, "The title");
  if (kind === "link") {
    if (!url) throw new StoreError("bad_url", "A link needs an http or https address.");
    validateUrl(url);
  }
  const createdAt = now();
  const objectId = uid();
  const placementId = uid();
  const zones = doc.zones.filter((zone) => zone.worldId === worldId);
  const object: DeskObject = {
    id: objectId,
    kind,
    title: cleanTitle,
    notes,
    url: kind === "link" ? url : null,
    path: null,
    fileName: null,
    status: "ready",
    createdAt,
    updatedAt: createdAt,
    prop: null,
    rotation: 0,
  };
  const placement: Placement = {
    id: placementId,
    objectId,
    worldId,
    zoneId: zoneAt(zones, x + 100, y + 66),
    x,
    y,
    width: 200,
    height: 132,
    z: nextZ(doc, worldId),
    locked: false,
  };
  doc.objects.push(object);
  doc.placements.push(placement);
  pushEvent(doc, worldId, { type: "create", objects: [object], placements: [placement] }, false);
  return placementId;
}

export async function browserDispatch<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const doc = load();
  const result = dispatch(doc, command, args);
  save(doc);
  return result as T;
}

function dispatch(doc: Doc, command: string, args: Record<string, unknown>): unknown {
  switch (command) {
    case "storage_info":
      return { engine: "browser", path: null };
    case "list_worlds":
      return doc.worlds.map((world) => summary(doc, world.id));
    case "active_world":
      return doc.activeWorldId;
    case "set_active_world": {
      requireWorld(doc, String(args.worldId));
      doc.activeWorldId = String(args.worldId);
      return null;
    }
    case "create_world":
      return createWorld(doc, args.world as NewWorld);
    case "get_world":
      return graph(doc, String(args.worldId));
    case "save_camera": {
      requireWorld(doc, String(args.worldId));
      doc.cameras[String(args.worldId)] = args.camera as Camera;
      return null;
    }
    case "move_placements": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const moves = args.moves as PlacementMove[];
      const before: Placement[] = [];
      const after: Placement[] = [];
      for (const move of moves) {
        const current = placementOf(doc, move.id);
        if (current.worldId !== worldId) throw new StoreError("bad_input", "That placement belongs to another desk.");
        const changed = current.x !== move.x || current.y !== move.y || current.width !== move.width || current.height !== move.height || current.z !== move.z || current.zoneId !== move.zoneId;
        if (current.locked && changed) throw new StoreError("conflict", "Unlock a placement before moving or resizing it.");
        if (!changed) continue;
        before.push(structuredClone(current));
        current.x = move.x;
        current.y = move.y;
        current.width = move.width;
        current.height = move.height;
        current.z = move.z;
        current.zoneId = move.zoneId;
        after.push(structuredClone(current));
      }
      if (after.length) pushEvent(doc, worldId, { type: "move", before, after }, Boolean(args.coalesce));
      return null;
    }
    case "update_object": {
      const object = doc.objects.find((item) => item.id === args.objectId);
      if (!object) throw new StoreError("not_found", "That item is no longer stored.");
      const title = cleanLine(String(args.title ?? ""), 160, "The title");
      const notes = String(args.notes ?? "");
      const before = { title: object.title, notes: object.notes, url: object.url };
      let url = object.url;
      if (object.kind === "link") {
        url = String(args.url ?? object.url ?? "");
        validateUrl(url);
      }
      if (before.title === title && before.notes === notes && before.url === url) return null;
      object.title = title;
      object.notes = notes;
      object.url = object.kind === "link" ? url : null;
      object.updatedAt = now();
      const placement = doc.placements.find((item) => item.objectId === object.id);
      if (placement) {
        pushEvent(doc, placement.worldId, { type: "edit", objectId: object.id, before, after: { title, notes, url: object.url } }, false);
      }
      return null;
    }
    case "remove_placements": {
      const ids = args.ids as string[];
      const placements = ids.map((id) => placementOf(doc, id));
      const worldId = placements[0]?.worldId;
      if (!worldId) return null;
      if (placements.some((item) => item.worldId !== worldId)) {
        throw new StoreError("bad_input", "Remove placements from one desk at a time.");
      }
      const idSet = new Set(ids);
      doc.placements = doc.placements.filter((item) => !idSet.has(item.id));
      pushEvent(doc, worldId, { type: "remove", placements }, false);
      return null;
    }
    case "duplicate_placement": {
      const source = placementOf(doc, String(args.placementId));
      const placement: Placement = {
        ...structuredClone(source),
        id: uid(),
        x: Number(args.x),
        y: Number(args.y),
        z: nextZ(doc, source.worldId),
        locked: false,
        zoneId: zoneAt(doc.zones.filter((zone) => zone.worldId === source.worldId), Number(args.x) + source.width / 2, Number(args.y) + source.height / 2),
      };
      doc.placements.push(placement);
      pushEvent(doc, source.worldId, { type: "create", objects: [], placements: [placement] }, false);
      return placement.id;
    }
    case "set_locked": {
      const placement = placementOf(doc, String(args.placementId));
      const locked = Boolean(args.locked);
      if (placement.locked === locked) return null;
      const before = placement.locked;
      placement.locked = locked;
      pushEvent(doc, placement.worldId, { type: "lock", id: placement.id, before, after: locked }, false);
      return null;
    }
    case "capture_note":
      return capture(doc, String(args.worldId), "note", String(args.title ?? ""), String(args.notes ?? ""), null, Number(args.x), Number(args.y));
    case "capture_link":
      return capture(doc, String(args.worldId), "link", String(args.title ?? ""), "", String(args.url ?? ""), Number(args.x), Number(args.y));
    case "place_piece": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const kind = String(args.kind);
      const prop = String(args.prop ?? "");
      const title = cleanLine(String(args.title ?? "Piece"), 160, "The title");
      const path = args.path ? String(args.path) : null;
      const x = Number(args.x);
      const y = Number(args.y);
      const width = Number(args.width);
      const height = Number(args.height);
      if (kind === "furniture" && !["desk", "table", "cupboard", "shelf", "chair", "lamp", "plant", "monitor"].includes(prop)) {
        throw new StoreError("bad_input", "Choose a desk, a table, a cupboard, a shelf, a chair, a lamp, a plant, or a monitor.");
      }
      if (kind === "surface" && !["photo", "sticker"].includes(prop)) {
        throw new StoreError("bad_input", "Choose a photo to put on the canvas.");
      }
      if ((kind === "surface" || kind === "model") && !path) {
        throw new StoreError("desktop", "Choosing a photo or a 3D file runs in the Somewhere window.");
      }
      const createdAt = now();
      const object: DeskObject = {
        id: uid(),
        kind: kind as ObjectKind,
        title,
        notes: "",
        url: null,
        path,
        fileName: fileName(path),
        status: path ? "missing" : "ready",
        createdAt,
        updatedAt: createdAt,
        prop,
        rotation: 0,
      };
      const placement: Placement = {
        id: uid(),
        objectId: object.id,
        worldId,
        zoneId: zoneAt(doc.zones.filter((zone) => zone.worldId === worldId), x + width / 2, y + height / 2),
        x,
        y,
        width,
        height,
        z: nextZ(doc, worldId),
        locked: false,
      };
      doc.objects.push(object);
      doc.placements.push(placement);
      pushEvent(doc, worldId, { type: "create", objects: [object], placements: [placement] }, false);
      return placement.id;
    }
    case "set_rotation": {
      const object = doc.objects.find((item) => item.id === args.objectId);
      if (!object) throw new StoreError("not_found", "That item is no longer stored.");
      object.rotation = Number(args.rotation);
      object.updatedAt = now();
      return null;
    }
    case "file_thumbnail":
    case "peek_thumbnail":
      return "";
    case "list_place":
      return [];
    case "import_references":
      throw new StoreError("desktop", "Dropping files from Finder runs in the Somewhere window. This preview can capture notes and links.");
    case "relink_reference":
      throw new StoreError("desktop", "Relinking a file runs in the Somewhere window.");
    case "place_object": {
      const object = doc.objects.find((item) => item.id === args.objectId);
      if (!object) throw new StoreError("not_found", "That item is no longer stored.");
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const x = Number(args.x);
      const y = Number(args.y);
      const placement: Placement = {
        id: uid(),
        objectId: object.id,
        worldId,
        zoneId: zoneAt(doc.zones.filter((zone) => zone.worldId === worldId), x + 100, y + 66),
        x,
        y,
        width: 200,
        height: 132,
        z: nextZ(doc, worldId),
        locked: false,
      };
      doc.placements.push(placement);
      pushEvent(doc, worldId, { type: "create", objects: [], placements: [placement] }, false);
      return placement.id;
    }
    case "search_objects": {
      const query = String(args.query ?? "").trim().toLowerCase();
      if (!query) return [];
      const worldId = args.worldId ? String(args.worldId) : null;
      const hits: SearchHit[] = [];
      for (const object of doc.objects) {
        const placements = doc.placements.filter((item) => item.objectId === object.id);
        const zoneLabels = placements.map((item) => doc.zones.find((zone) => zone.id === item.zoneId)?.label ?? "");
        const haystack = [object.title, object.notes, object.fileName ?? "", ...zoneLabels].join(" ").toLowerCase();
        if (!haystack.includes(query)) continue;
        const visible = worldId ? placements.filter((item) => item.worldId === worldId) : placements;
        if (worldId && visible.length === 0) continue;
        if (visible.length === 0) hits.push(hit(doc, object));
        for (const placement of visible) hits.push(hit(doc, object, placement));
      }
      hits.sort((a, b) => {
        const rank = (title: string) => (title.toLowerCase() === query ? 0 : title.toLowerCase().startsWith(query) ? 1 : 2);
        return rank(a.title) - rank(b.title) || a.title.localeCompare(b.title);
      });
      return hits.slice(0, 40);
    }
    case "list_missing":
      return doc.objects.filter((object) => object.status === "missing").flatMap((object) => {
        const placements = doc.placements.filter((item) => item.objectId === object.id);
        return placements.length ? placements.map((placement) => hit(doc, object, placement)) : [hit(doc, object)];
      });
    case "refresh_references":
      return 0;
    case "undo":
    case "redo": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const pool = doc.events.filter((event) => event.worldId === worldId && (command === "undo" ? !event.undone : event.undone));
      const event = command === "undo" ? pool[pool.length - 1] : pool[0];
      if (!event) return false;
      apply(doc, event.payload, command === "redo");
      event.undone = command === "undo";
      return true;
    }
    case "rename_world": {
      const world = requireWorld(doc, String(args.worldId));
      world.name = cleanLine(String(args.name ?? ""), 120, "The desk name");
      return null;
    }
    case "archive_world": {
      const world = requireWorld(doc, String(args.worldId));
      world.archivedAt = args.archived ? now() : null;
      return null;
    }
    case "delete_world": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const objectIds = doc.placements.filter((item) => item.worldId === worldId).map((item) => item.objectId);
      doc.worlds = doc.worlds.filter((item) => item.id !== worldId);
      doc.zones = doc.zones.filter((item) => item.worldId !== worldId);
      doc.placements = doc.placements.filter((item) => item.worldId !== worldId);
      doc.events = doc.events.filter((item) => item.worldId !== worldId);
      delete doc.cameras[worldId];
      for (const objectId of objectIds) {
        if (!doc.placements.some((item) => item.objectId === objectId)) {
          doc.objects = doc.objects.filter((item) => item.id !== objectId);
        }
      }
      return null;
    }
    case "duplicate_world": {
      const worldId = String(args.worldId);
      const source = graph(doc, worldId);
      const zoneMap = new Map(source.zones.map((zone) => [zone.id, uid()]));
      const id = uid();
      const name = `${source.world.name} copy`.slice(0, 120);
      doc.worlds.unshift({ id, name, createdAt: now(), archivedAt: null });
      for (const zone of source.zones) {
        doc.zones.push({ ...zone, id: zoneMap.get(zone.id)!, worldId: id, parentId: zone.parentId ? zoneMap.get(zone.parentId) ?? null : null });
      }
      for (const placement of source.placements) {
        doc.placements.push({
          ...placement,
          id: uid(),
          worldId: id,
          zoneId: placement.zoneId ? zoneMap.get(placement.zoneId) ?? null : null,
        });
      }
      doc.cameras[id] = source.camera;
      return id;
    }
    case "create_zone": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const label = cleanLine(String(args.label ?? ""), 80, "The room name");
      const zones = doc.zones.filter((zone) => zone.worldId === worldId);
      const edge = zones.reduce((max, zone) => Math.max(max, zone.x + zone.width), 80);
      const palette: ZoneColor[] = ["bone", "blue", "green", "yellow", "red"];
      const id = uid();
      doc.zones.push({
        id,
        worldId,
        parentId: null,
        label,
        x: edge + 80,
        y: 140,
        width: 520,
        height: 360,
        color: palette[zones.length % palette.length],
        icon: "square",
      });
      return id;
    }
    case "update_zone": {
      const zone = doc.zones.find((item) => item.id === args.zoneId);
      if (!zone) throw new StoreError("not_found", "That room is no longer on the desk.");
      zone.label = cleanLine(String(args.label ?? ""), 80, "The room name");
      if (!COLORS.has(String(args.color))) throw new StoreError("bad_input", "Choose one of the desk colors.");
      if (!ICONS.has(String(args.icon))) throw new StoreError("bad_input", "Choose one of the desk icons.");
      zone.color = args.color as ZoneColor;
      zone.icon = String(args.icon);
      return null;
    }
    case "place_shape": {
      const worldId = String(args.worldId);
      requireWorld(doc, worldId);
      const zones = doc.zones.filter((zone) => zone.worldId === worldId);
      if (zones.length >= 200) throw new StoreError("range", "This canvas already has 200 sections.");
      const palette: ZoneColor[] = ["bone", "blue", "green", "yellow", "red"];
      const id = uid();
      doc.zones.push({
        id,
        worldId,
        parentId: null,
        label: cleanLine(String(args.label ?? "Section"), 80, "The section name"),
        x: Number(args.x),
        y: Number(args.y),
        width: Number(args.width),
        height: Number(args.height),
        color: palette[zones.length % palette.length],
        icon: "square",
      });
      return id;
    }
    case "move_zone":
    case "move_section": {
      const zone = doc.zones.find((item) => item.id === args.zoneId);
      if (!zone) throw new StoreError("not_found", "That section is no longer on the canvas.");
      zone.x = Number(args.x);
      zone.y = Number(args.y);
      const moves = (args.moves as PlacementMove[] | undefined) ?? [];
      for (const movement of moves) {
        const placement = doc.placements.find((item) => item.id === movement.id);
        if (!placement) continue;
        placement.x = movement.x;
        placement.y = movement.y;
        placement.width = movement.width;
        placement.height = movement.height;
        placement.z = movement.z;
        placement.zoneId = movement.zoneId;
      }
      return null;
    }
    case "delete_zone": {
      const zone = doc.zones.find((item) => item.id === args.zoneId);
      if (!zone) throw new StoreError("not_found", "That room is no longer on the desk.");
      doc.zones = doc.zones.filter((item) => item.id !== zone.id);
      for (const placement of doc.placements) {
        if (placement.zoneId === zone.id) placement.zoneId = null;
      }
      return null;
    }
    case "export_world": {
      const data = graph(doc, String(args.worldId));
      const manifest: Manifest = {
        format: "somewhere-world",
        version: 1,
        exportedAt: now(),
        name: data.world.name,
        camera: data.camera,
        zones: data.zones.map((zone) => ({
          id: zone.id,
          parentId: zone.parentId,
          label: zone.label,
          x: zone.x,
          y: zone.y,
          width: zone.width,
          height: zone.height,
          color: zone.color,
          icon: zone.icon,
        })),
        objects: data.objects.map((object) => ({
          id: object.id,
          kind: object.kind,
          title: object.title,
          notes: object.notes,
          url: object.url,
          path: object.path,
        })),
        placements: data.placements.map((placement) => ({
          id: placement.id,
          objectId: placement.objectId,
          zoneId: placement.zoneId,
          x: placement.x,
          y: placement.y,
          width: placement.width,
          height: placement.height,
          z: placement.z,
          locked: placement.locked,
        })),
      };
      return manifest;
    }
    case "import_world": {
      const manifest = args.manifest as Manifest;
      if (manifest.format !== "somewhere-world") throw new StoreError("bad_input", "That file is not a Somewhere desk export.");
      if (manifest.version !== 1) throw new StoreError("bad_input", "This file was made by a different Somewhere format. It was not imported.");
      return createWorld(doc, {
        name: manifest.name,
        camera: manifest.camera,
        zones: manifest.zones,
        objects: manifest.objects,
        placements: manifest.placements,
      });
    }
    case "open_plan": {
      const object = doc.objects.find((item) => item.id === args.objectId);
      if (!object) throw new StoreError("not_found", "That item is no longer stored.");
      if (object.kind === "note") throw new StoreError("bad_input", "Notes stay in Somewhere. Edit them in the side panel.");
      if (object.kind === "link") {
        if (!object.url) throw new StoreError("bad_url", "This link has no address.");
        validateUrl(object.url);
        return { action: "url", target: object.url, title: object.title };
      }
      if (!object.path || object.status === "missing") {
        throw new StoreError("missing", "The original was not found at the last path. Relink it, then open it.");
      }
      return { action: object.kind === "application" ? "confirm-app" : "path", target: object.path, title: object.title };
    }
    default:
      throw new StoreError("bad_input", "That action is not available.");
  }
}
