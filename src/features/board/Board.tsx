import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Archive,
  Armchair,
  ArrowCounterClockwise,
  ArrowClockwise,
  ArrowSquareOut,
  Books,
  CornersOut,
  Cube,
  Cursor,
  Desktop,
  File,
  FilePlus,
  Folder,
  Hand,
  Image as ImageIcon,
  Lamp,
  LinkSimple,
  MagnifyingGlass,
  Monitor,
  Note,
  Plant,
  Square,
  Sticker,
  Table,
  Trash,
} from "@phosphor-icons/react";
import { ConfirmDialog } from "../../components/ui";
import { pushToast } from "../../components/toast";
import {
  deleteZone,
  fileThumbnail,
  getWorld,
  importReferences,
  isDesktop,
  launch,
  movePlacements,
  moveSection,
  openPlan,
  pickPaths,
  placePiece,
  placeShape,
  redo,
  refreshReferences,
  relinkReference,
  removePlacements,
  revealPath,
  saveCamera,
  searchObjects,
  setRotation,
  undo,
  updateObject,
  updateZone,
  StoreError,
} from "../../domain/api";
import type { Camera, DeskObject, OpenPlan, Placement, SearchHit, WorldGraph, Zone } from "../../domain/types";
import { LayersPanel } from "./Sidebar";
import { BoardEngine, isBuilt, pieceOf } from "./scene";
import { Rulers, type Guides } from "./Rulers";
import { TOUR_KEY, TOUR_STEPS, Tour } from "./Tour";

const SWATCHES = ["#ffffff", "#f6f1e8", "#e7f2ea", "#e6eef8", "#f8e8e6", "#1c1b19"];
const COLOR_KEY = "somewhere.canvasColor";
const CARD_W = 200;
const CARD_H = 240;
const CARD_GAP = 24;

type Tool = "move" | "hand";
type Sel = { kind: "item"; id: string } | { kind: "shape"; id: string };

function labelFor(object: DeskObject): string {
  if (object.status === "missing") return "Missing";
  if (object.prop === "sticker") return "Sticker";
  if (object.kind === "folder") return "Folder";
  if (object.kind === "note") return "Note";
  if (object.kind === "link") return "Link";
  if (isBuilt(object.prop ?? "")) return object.prop === "cupboard" ? "Cupboard" : titleCase(object.prop ?? "Object");
  if (object.kind === "model") return "File";
  const name = object.fileName ?? object.path ?? "";
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toUpperCase() : object.kind;
}

function titleCase(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function canOpen(object: DeskObject): boolean {
  if (object.kind === "note" || object.kind === "furniture") return false;
  return Boolean(object.path || object.url);
}

function missingCopy(object: DeskObject): string {
  const path = object.path ?? "";
  if (path.startsWith("/Volumes/")) {
    const volume = path.split("/")[2];
    return volume ? `${volume} is disconnected, or the file moved.` : "File moved or unavailable";
  }
  return "File moved or unavailable";
}

function directImage(path: string | null): boolean {
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(path ?? "");
}

function explain(reason: unknown): string {
  if (reason instanceof StoreError) return reason.message;
  if (reason instanceof Error && reason.message) return reason.message;
  if (typeof reason === "string" && reason.trim()) return reason;
  if (reason && typeof reason === "object" && "message" in reason && typeof reason.message === "string") return reason.message;
  return "That did not land on the canvas.";
}

function readColor(): string {
  const stored = localStorage.getItem(COLOR_KEY);
  return stored && /^#[0-9a-fA-F]{6}$/.test(stored) ? stored : "#ffffff";
}

function clampPlace(value: number) {
  return Math.min(8000, Math.max(-4000, value));
}

function resized(
  origin: { x: number; y: number; width: number; height: number; corner: "nw" | "ne" | "sw" | "se" },
  px: number,
  py: number,
) {
  const east = origin.corner === "ne" || origin.corner === "se";
  const south = origin.corner === "sw" || origin.corner === "se";
  const fixedX = east ? origin.x : origin.x + origin.width;
  const fixedY = south ? origin.y : origin.y + origin.height;
  const rawW = Math.max(1, Math.abs(px - fixedX));
  const rawH = Math.max(1, Math.abs(py - fixedY));
  const dragged = Math.hypot(rawW, rawH) / Math.max(1, Math.hypot(origin.width, origin.height));
  const minScale = Math.max(96 / origin.width, 112 / origin.height);
  const maxScale = Math.min(1600 / origin.width, 1200 / origin.height);
  const scale = Math.min(maxScale, Math.max(minScale, dragged));
  const width = origin.width * scale;
  const height = origin.height * scale;
  return {
    x: clampPlace(east ? fixedX : fixedX - width),
    y: clampPlace(south ? fixedY : fixedY - height),
    width,
    height,
  };
}

function inside(zone: Zone, x: number, y: number) {
  return x >= zone.x && y >= zone.y && x <= zone.x + zone.width && y <= zone.y + zone.height;
}

function sectionMembers(zone: Zone, placements: Placement[], zones: Zone[]) {
  return placements.filter((item) => item.zoneId === zone.id || ownerZone(item, zones) === zone.id);
}

function gridOrigin(cx: number, cy: number, count: number) {
  const cols = Math.max(1, Math.min(4, count));
  const rows = Math.max(1, Math.ceil(Math.max(count, 1) / 4));
  const width = cols * CARD_W + (cols - 1) * CARD_GAP;
  const height = rows * CARD_H + (rows - 1) * CARD_GAP;
  return { x: cx - width / 2, y: cy - height / 2 };
}

function readGuides(worldId: string): Guides {
  try {
    const raw = localStorage.getItem(`somewhere.guides.${worldId}`);
    const parsed = raw ? JSON.parse(raw) as Guides : null;
    if (!parsed || !Array.isArray(parsed.x) || !Array.isArray(parsed.y)) return { x: [], y: [] };
    return { x: parsed.x.filter((value) => Number.isFinite(value)), y: parsed.y.filter((value) => Number.isFinite(value)) };
  } catch {
    return { x: [], y: [] };
  }
}

function ownerZone(placement: Placement, zones: Zone[]): string | null {
  const cx = placement.x + placement.width / 2;
  const cy = placement.y + placement.height / 2;
  const hits = zones.filter((zone) => inside(zone, cx, cy));
  hits.sort((a, b) => a.width * a.height - b.width * b.height);
  return hits[0]?.id ?? null;
}

export function Board({ worldId }: { worldId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<BoardEngine | null>(null);
  const graphRef = useRef<WorldGraph | null>(null);
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 1.15 });
  const [graph, setGraph] = useState<WorldGraph | null>(null);
  const [engineReady, setEngineReady] = useState(0);
  const [selected, setSelected] = useState<Sel | null>(null);
  const [renaming, setRenaming] = useState<Sel | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<OpenPlan | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [canvasColor, setCanvasColor] = useState(readColor);
  const [guides, setGuides] = useState<Guides>(() => readGuides(worldId));
  const [tour, setTour] = useState(() => localStorage.getItem(TOUR_KEY) !== "1");
  const [tourStep, setTourStep] = useState(0);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const hydrated = useRef(false);
  const space = useRef(false);
  const saveTimer = useRef(0);
  const lastClick = useRef<{ id: string; at: number } | null>(null);
  const cancelGesture = useRef<(() => void) | null>(null);
  const selectedRef = useRef<Sel | null>(null);
  const toolRef = useRef<Tool>("move");
  toolRef.current = tool;
  selectedRef.current = selected;

  function showError(reason: unknown) {
    setError(explain(reason));
  }

  async function refresh() {
    const next = await getWorld(worldId);
    graphRef.current = next;
    setGraph(next);
    return next;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new BoardEngine(canvas);
    engine.setCanvasColor(readColor());
    engineRef.current = engine;
    setEngineReady((value) => value + 1);
    const observer = new ResizeObserver(() => engine.resize());
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    let stop = false;
    hydrated.current = false;
    setSelected(null);
    setGuides(readGuides(worldId));
    void refreshReferences()
      .catch(() => 0)
      .then(() => refresh())
      .then((next) => {
        if (stop) return;
        cameraRef.current = next.camera;
        engineRef.current?.setTarget(next.camera.x / 100, next.camera.y / 100);
        engineRef.current?.setZoom(next.camera.zoom);
        hydrated.current = true;
      })
      .catch((reason: unknown) => {
        if (!stop) showError(reason);
      });
    return () => {
      stop = true;
    };
  }, [worldId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !graph) return;
    engine.sync(graph);
    engine.syncZones(graph.zones);
    engine.select(selected?.kind === "item" ? selected.id : null);
    engine.selectZone(selected?.kind === "shape" ? selected.id : null);
    let stop = false;
    const jobs = graph.placements.flatMap((placement) => {
      const object = graph.objects.find((item) => item.id === placement.objectId);
      if (!object) return [];
      engine.setPreview(placement.id, object.title, labelFor(object), null, object.status === "missing");
      return [{ placement, object }];
    });
    let cursor = 0;
    const worker = async () => {
      while (!stop && cursor < jobs.length) {
        const job = jobs[cursor];
        cursor += 1;
        if (!job) return;
        const image = await preview(job.object);
        if (stop) return;
        engine.setPreview(job.placement.id, job.object.title, labelFor(job.object), image, job.object.status === "missing");
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => {
      stop = true;
    };
  }, [graph, engineReady]);

  useEffect(() => {
    if (!graph) return;
    if (localStorage.getItem("somewhere.finderSize.v1") === "1") return;
    const grow = graph.placements.filter((placement) => {
      const object = graph.objects.find((item) => item.id === placement.objectId);
      if (!object) return false;
      const piece = pieceOf(object);
      if (isBuilt(piece) || piece === "model") return false;
      const poster = Math.abs(placement.width - 560) < 1 && Math.abs(placement.height - 400) < 1;
      const tiny = placement.width <= 230 && placement.height <= 230;
      return poster || tiny;
    });
    if (grow.length === 0) {
      localStorage.setItem("somewhere.finderSize.v1", "1");
      return;
    }
    if (grow.length === 0) return;
    const moves = grow.map((placement) => {
      const cx = placement.x + placement.width / 2;
      const cy = placement.y + placement.height / 2;
      return { ...placement, x: cx - 100, y: cy - 120, width: 200, height: 240 };
    });
    let stop = false;
    void movePlacements(worldId, moves, true)
      .then(() => {
        localStorage.setItem("somewhere.finderSize.v1", "1");
        if (!stop) return refresh();
      })
      .catch(showError);
    return () => {
      stop = true;
    };
  }, [graph, worldId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !engineReady) return;
    engine.setTarget(cameraRef.current.x / 100, cameraRef.current.y / 100);
    engine.setZoom(cameraRef.current.zoom);
    engine.setCanvasColor(canvasColor);
  }, [engineReady, canvasColor]);

  useEffect(() => {
    engineRef.current?.select(selected?.kind === "item" ? selected.id : null);
    engineRef.current?.selectZone(selected?.kind === "shape" ? selected.id : null);
  }, [selected, engineReady]);

  function rememberCamera() {
    const engine = engineRef.current;
    if (!engine || !hydrated.current) return;
    cameraRef.current = { x: engine.target.x * 100, y: engine.target.z * 100, zoom: engine.zoom };
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveCamera(worldId, cameraRef.current).catch(showError);
    }, 400);
  }

  useEffect(() => {
    const onFocus = () => {
      void refreshReferences()
        .then(() => refresh())
        .catch(showError);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [worldId]);

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setHits([]);
      return;
    }
    let stop = false;
    const timer = window.setTimeout(() => {
      void searchObjects(text, worldId)
        .then((next) => {
          if (!stop) setHits(next.filter((hit) => hit.placementId));
        })
        .catch(showError);
    }, 120);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [query, worldId]);

  function paint(color: string) {
    setCanvasColor(color);
    localStorage.setItem(COLOR_KEY, color);
    engineRef.current?.setCanvasColor(color);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const engine = engineRef.current;
      if (!engine) return;
      if (event.ctrlKey || event.metaKey) {
        const before = engine.ground(event.clientX, event.clientY);
        engine.setZoom(engine.zoom * Math.exp(-event.deltaY * 0.0016));
        engine.select(selectedRef.current?.kind === "item" ? selectedRef.current.id : null);
        const after = engine.ground(event.clientX, event.clientY);
        if (before && after) engine.nudgeTarget((before.x - after.x) / 100, (before.y - after.y) / 100);
      } else {
        const rect = canvas.getBoundingClientRect();
        const from = engine.ground(rect.left, rect.top);
        const to = engine.ground(rect.left + 100, rect.top + 100);
        const scaleX = from && to ? (to.x - from.x) / 100 : 1;
        const scaleY = from && to ? (to.y - from.y) / 100 : 1;
        engine.nudgeTarget((event.deltaX * scaleX) / 100, (event.deltaY * scaleY) / 100);
      }
      rememberCamera();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [worldId]);

  useEffect(() => {
    if (!isDesktop()) return;
    let stop = () => {};
    let cancel = false;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        const engine = engineRef.current;
        const point = engine?.ground(event.payload.position.x / window.devicePixelRatio, event.payload.position.y / window.devicePixelRatio);
        const before = new Set(graphRef.current?.placements.map((item) => item.id) ?? []);
        const origin = gridOrigin(point?.x ?? 0, point?.y ?? 0, event.payload.paths.length);
        void importReferences(worldId, event.payload.paths, origin.x, origin.y)
          .then(() => refresh())
          .then((next) => {
            const added = next.placements.filter((item) => !before.has(item.id));
            const last = added[added.length - 1];
            if (last) setSelected({ kind: "item", id: last.id });
          })
          .catch(showError);
      });
      if (cancel) unlisten();
      else stop = unlisten;
    });
    return () => {
      cancel = true;
      stop();
    };
  }, [worldId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.code === "Space") space.current = event.type === "keydown";
      if (event.type !== "keydown" || typing) return;
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void (event.shiftKey ? redo(worldId) : undo(worldId)).then((changed) => {
          if (changed) return refresh();
        }).catch(showError);
      } else if (meta && event.key.toLowerCase() === "f") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }       else if (!meta && event.key.toLowerCase() === "v") setTool("move");
      else if (!meta && event.key.toLowerCase() === "h") setTool("hand");
      else if (event.key === "Escape") {
        if (cancelGesture.current) {
          cancelGesture.current();
          cancelGesture.current = null;
          return;
        }
        setSelected(null);
      } else if (event.key === "Enter" && selected?.kind === "item") {
        const placement = graphRef.current?.placements.find((item) => item.id === selected.id);
        const object = graphRef.current?.objects.find((item) => item.id === placement?.objectId);
        if (object) void openObject(object);
      } else if ((event.key === "Backspace" || event.key === "Delete") && selected) {
        event.preventDefault();
        void removeSelected(selected);
      } else if (event.key === "r" && selected?.kind === "item") {
        const placement = graphRef.current?.placements.find((item) => item.id === selected.id);
        const object = graphRef.current?.objects.find((item) => item.id === placement?.objectId);
        if (!object) return;
        void setRotation(object.id, (object.rotation || 0) + Math.PI / 4).then(() => refresh()).catch(showError);
      } else if (selected?.kind === "item" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        const placement = graphRef.current?.placements.find((item) => item.id === selected.id);
        if (!placement || placement.locked) return;
        const step = event.shiftKey ? 32 : 12;
        const next = {
          ...placement,
          x: placement.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
          y: placement.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0),
        };
        next.zoneId = ownerZone(next, graphRef.current?.zones ?? []);
        void movePlacements(worldId, [next], true).then(() => refresh()).catch(showError);
      } else if (selected?.kind === "item" && (event.key === "[" || event.key === "]")) {
        event.preventDefault();
        const placement = graphRef.current?.placements.find((item) => item.id === selected.id);
        if (!placement || placement.locked) return;
        const factor = event.key === "]" ? 1.08 : 1 / 1.08;
        const minScale = Math.max(96 / placement.width, 112 / placement.height);
        const maxScale = Math.min(1600 / placement.width, 1200 / placement.height);
        const scale = Math.min(maxScale, Math.max(minScale, factor));
        const width = placement.width * scale;
        const height = placement.height * scale;
        const next = {
          ...placement,
          x: placement.x + (placement.width - width) / 2,
          y: placement.y + (placement.height - height) / 2,
          width,
          height,
        };
        void movePlacements(worldId, [next], true).then(() => refresh()).catch(showError);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [selected, worldId]);

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const engine = engineRef.current;
    if (!engine || !graphRef.current) return;
    canvas.setPointerCapture(event.pointerId);
    if (event.button === 0 && toolRef.current === "move") {
      const corner = engine.pickCorner(event.clientX, event.clientY);
      const placement = corner ? graphRef.current.placements.find((item) => item.id === corner.id) : undefined;
      if (corner && placement && !placement.locked) {
        const origin = { x: placement.x, y: placement.y, width: placement.width, height: placement.height, corner: corner.corner };
        const move = (next: PointerEvent) => {
          const point = engine.ground(next.clientX, next.clientY);
          if (!point) return;
          const box = resized(origin, point.x, point.y);
          engine.resizePlacement(corner.id, box.x, box.y, box.width, box.height);
        };
        const up = (next: PointerEvent) => {
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", up);
          cancelGesture.current = null;
          const point = engine.ground(next.clientX, next.clientY);
          const box = resized(origin, point?.x ?? origin.x, point?.y ?? origin.y);
          const current = graphRef.current?.placements.find((item) => item.id === corner.id);
          if (!current) return;
          const moved = { ...current, ...box };
          moved.zoneId = ownerZone(moved, graphRef.current?.zones ?? []);
          setSelected({ kind: "item", id: corner.id });
          void movePlacements(worldId, [moved], true).then(() => refresh()).catch(showError);
        };
        cancelGesture.current = () => {
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", up);
          engine.resizePlacement(corner.id, origin.x, origin.y, origin.width, origin.height);
        };
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        return;
      }
    }
    const picked = event.button === 0 ? engine.pick(event.clientX, event.clientY) : null;
    const zoneId = !picked && event.button === 0 ? engine.pickZone(event.clientX, event.clientY) : null;
    const mode = toolRef.current;
    const pan = event.button === 1 || space.current || mode === "hand" || (!picked && !zoneId);
    const id = !pan ? picked : null;
    const shapeId = !pan && !id ? zoneId : null;
    const ground = engine.ground(event.clientX, event.clientY);
    const placement = id ? graphRef.current.placements.find((item) => item.id === id) : undefined;
    const zone = shapeId ? graphRef.current.zones.find((item) => item.id === shapeId) : undefined;
    const children = zone ? sectionMembers(zone, graphRef.current.placements, graphRef.current.zones) : [];
    const drag = {
      id,
      shapeId,
      pan,
      moved: false,
      x: event.clientX,
      y: event.clientY,
      targetX: engine.target.x,
      targetZ: engine.target.z,
      groundX: ground?.x ?? 0,
      groundY: ground?.y ?? 0,
      originX: placement?.x ?? zone?.x ?? 0,
      originY: placement?.y ?? zone?.y ?? 0,
      children: children.map((item) => ({ ...item })),
    };
    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - drag.x, next.clientY - drag.y) > 4) drag.moved = true;
      if (!drag.moved) return;
      if (drag.pan || (!drag.id && !drag.shapeId)) {
        engine.setTarget(drag.targetX, drag.targetZ);
        const now = engine.ground(next.clientX, next.clientY);
        if (!now) return;
        engine.setTarget(drag.targetX + (drag.groundX - now.x) / 100, drag.targetZ + (drag.groundY - now.y) / 100);
        return;
      }
      const point = engine.ground(next.clientX, next.clientY);
      if (!point) return;
      const dx = point.x - drag.groundX;
      const dy = point.y - drag.groundY;
      if (drag.shapeId) {
        engine.moveZone(drag.shapeId, clampPlace(drag.originX + dx), clampPlace(drag.originY + dy));
        for (const child of drag.children) {
          if (child.locked) continue;
          engine.move(child.id, clampPlace(child.x + dx), clampPlace(child.y + dy));
        }
        return;
      }
      const current = graphRef.current?.placements.find((item) => item.id === drag.id);
      if (!current || current.locked || !drag.id) return;
      engine.move(drag.id, clampPlace(drag.originX + dx), clampPlace(drag.originY + dy));
    };
    const up = (next: PointerEvent) => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      cancelGesture.current = null;
      if (drag.pan || (!drag.id && !drag.shapeId)) {
        if (!drag.moved && drag.pan && mode === "move") setSelected(null);
        rememberCamera();
        return;
      }
      const point = engine.ground(next.clientX, next.clientY);
      const dx = (point?.x ?? drag.groundX) - drag.groundX;
      const dy = (point?.y ?? drag.groundY) - drag.groundY;
      if (!drag.moved) {
        if (drag.shapeId) {
          setSelected({ kind: "shape", id: drag.shapeId });
          return;
        }
        if (!drag.id) return;
        const now = performance.now();
        const last = lastClick.current;
        setSelected({ kind: "item", id: drag.id });
        if (last && last.id === drag.id && now - last.at < 450) {
          lastClick.current = null;
          const current = graphRef.current?.placements.find((item) => item.id === drag.id);
          const object = graphRef.current?.objects.find((item) => item.id === current?.objectId);
          if (object) void openObject(object);
        } else {
          lastClick.current = { id: drag.id, at: now };
        }
        return;
      }
      if (drag.shapeId) {
        const x = clampPlace(drag.originX + dx);
        const y = clampPlace(drag.originY + dy);
        const shiftX = x - drag.originX;
        const shiftY = y - drag.originY;
        setSelected({ kind: "shape", id: drag.shapeId });
        const moves = drag.children.filter((item) => !item.locked).map((item) => ({
          id: item.id,
          x: clampPlace(item.x + shiftX),
          y: clampPlace(item.y + shiftY),
          width: item.width,
          height: item.height,
          z: item.z,
          zoneId: drag.shapeId,
        }));
        void moveSection(drag.shapeId, x, y, moves)
          .then(() => refresh())
          .catch(showError);
        return;
      }
      const current = graphRef.current?.placements.find((item) => item.id === drag.id);
      if (!current || current.locked || !drag.id) return;
      const x = clampPlace(drag.originX + dx);
      const y = clampPlace(drag.originY + dy);
      const moved = { id: current.id, x, y, width: current.width, height: current.height, z: current.z, zoneId: current.zoneId };
      moved.zoneId = ownerZone({ ...current, x, y }, graphRef.current?.zones ?? []);
      setSelected({ kind: "item", id: drag.id });
      void movePlacements(worldId, [moved], true).then(() => refresh()).catch(showError);
    };
    cancelGesture.current = () => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      if (drag.id) engine.move(drag.id, drag.originX, drag.originY);
      if (drag.shapeId) {
        engine.moveZone(drag.shapeId, drag.originX, drag.originY);
        for (const child of drag.children) engine.move(child.id, child.x, child.y);
      }
      engine.setTarget(drag.targetX, drag.targetZ);
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
  }

  async function openObject(object: DeskObject) {
    if (!canOpen(object)) return;
    setError(null);
    try {
      await refreshReferences();
      await refresh();
      const latest = graphRef.current?.objects.find((item) => item.id === object.id) ?? object;
      if (latest.status === "missing") {
        showError(new StoreError("missing", missingCopy(latest)));
        return;
      }
      const plan = await openPlan(latest.id);
      if (plan.action === "confirm-app") {
        setConfirm(plan);
        return;
      }
      await launch(plan);
    } catch (reason) {
      showError(reason);
    }
  }

  async function removeSelected(sel: Sel) {
    setSelected(null);
    try {
      if (sel.kind === "shape") await deleteZone(sel.id);
      else await removePlacements([sel.id]);
      await refresh();
      if (sel.kind === "item") {
        pushToast("Removed from board", {
          label: "Undo",
          run: () => {
            void undo(worldId).then(() => refresh()).catch(showError);
          },
        });
      }
    } catch (reason) {
      showError(reason);
    }
  }

  async function locateFile(object: DeskObject) {
    try {
      const paths = await pickPaths("Locate file");
      const path = paths[0];
      if (!path) return;
      const previous = object.path;
      await relinkReference(object.id, path);
      await refresh();
      pushToast(previous ? `Relinked from ${previous.split(/[/\\]/).pop()} to ${path.split(/[/\\]/).pop()}` : "File located", {
        label: "Undo",
        run: () => {
          void undo(worldId).then(() => refresh()).catch(showError);
        },
      });
    } catch (reason) {
      showError(reason);
    }
  }

  async function revealObject(object: DeskObject) {
    if (!object.path) return;
    try {
      await refreshReferences();
      const latest = (await refresh()).objects.find((item) => item.id === object.id) ?? object;
      if (!latest.path || latest.status === "missing") {
        showError(new StoreError("missing", missingCopy(latest)));
        return;
      }
      await revealPath(latest.path);
    } catch (reason) {
      showError(reason);
    }
  }

  function revealPlacement(id: string) {
    const engine = engineRef.current;
    if (!engine) return;
    if (!engine.inView(id)) {
      engine.focus(id);
      rememberCamera();
    }
  }

  function spot() {
    return engineRef.current?.viewCenter() ?? { x: 0, y: 0 };
  }

  function saveGuides(next: Guides) {
    setGuides(next);
    localStorage.setItem(`somewhere.guides.${worldId}`, JSON.stringify(next));
  }

  async function addFiles() {
    setBusy(true);
    setError(null);
    try {
      const paths = await pickPaths("Add file shortcuts");
      if (paths.length === 0) return;
      const { x, y } = spot();
      const origin = gridOrigin(x, y, paths.length);
      const before = new Set(graphRef.current?.placements.map((item) => item.id) ?? []);
      await importReferences(worldId, paths, origin.x, origin.y);
      const next = await refresh();
      const added = next.placements.filter((item) => !before.has(item.id));
      const last = added[added.length - 1];
      if (last) setSelected({ kind: "item", id: last.id });
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function addSticker() {
    setBusy(true);
    setError(null);
    try {
      const paths = await pickPaths("Choose a photo", ["png", "jpg", "jpeg", "webp", "gif", "heic", "tif", "tiff", "bmp"]);
      const path = paths[0];
      if (!path) return;
      const name = path.split(/[/\\]/).pop()?.replace(/\.[^.]+$/, "") || "Sticker";
      const { x, y } = spot();
      const id = await placePiece(worldId, "surface", name, "sticker", path, x - CARD_W / 2, y - CARD_H / 2, CARD_W, CARD_H);
      await refresh();
      setSelected({ kind: "item", id });
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function addShape() {
    const { x, y } = spot();
    const count = (graph?.zones.length ?? 0) + 1;
    setError(null);
    try {
      await placeShape(worldId, count === 1 ? "Section" : `Section ${count}`, x - 360, y - 240, 720, 480);
      await refresh();
    } catch (reason) {
      showError(reason);
    }
  }

  async function commitName(sel: Sel) {
    const name = draft.trim();
    setRenaming(null);
    if (!name || !graph) return;
    try {
      if (sel.kind === "shape") {
        const zone = graph.zones.find((item) => item.id === sel.id);
        if (!zone || zone.label === name) return;
        await updateZone(zone.id, name, zone.color, zone.icon);
      } else {
        const placement = graph.placements.find((item) => item.id === sel.id);
        const object = graph.objects.find((item) => item.id === placement?.objectId);
        if (!object || object.title === name) return;
        await updateObject(object.id, name, object.notes, object.kind === "link" ? object.url : null);
      }
      await refresh();
    } catch (reason) {
      showError(reason);
    }
  }

  const zones = graph?.zones ?? [];
  const loose = (graph?.placements ?? []).filter((placement) => !zones.some((zone) => sectionMembers(zone, graph?.placements ?? [], zones).some((item) => item.id === placement.id)));
  const cursor = tool === "hand" ? "cursor-grab" : "cursor-default";
  const selectedPlacement = selected?.kind === "item" ? graph?.placements.find((item) => item.id === selected.id) : undefined;
  const selectedObject = selectedPlacement ? graph?.objects.find((item) => item.id === selectedPlacement.objectId) : undefined;
  const empty = Boolean(graph && graph.placements.length === 0 && graph.zones.length === 0);

  function finishTour() {
    localStorage.setItem(TOUR_KEY, "1");
    setTour(false);
  }

  return (
    <div className="fixed inset-0 bg-[#f5f5f5] text-[#1e1e1e]">
      <div data-tour="canvas" className="absolute inset-0">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          className={`absolute inset-0 h-full w-full touch-none ${cursor}`}
          aria-label="Canvas. Click to select. Drag to move. Drag a white corner to resize. Double-click a file to open it."
          onPointerDown={onPointerDown}
          onContextMenu={(event) => event.preventDefault()}
        />
        <Rulers engineRef={engineRef} guides={guides} onGuides={saveGuides} />
        <LayersPanel
          onReplay={() => {
            setTourStep(0);
            setTour(true);
          }}
          search={
            <label className="mx-2 mb-2 flex h-8 items-center gap-2 rounded-md bg-white/10 px-2">
              <MagnifyingGlass size={13} weight="bold" className="shrink-0 text-[#8e8e93]" />
              <input
                ref={searchRef}
                value={query}
                placeholder="Find on board"
                aria-label="Find on board"
                className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-[#8e8e93]"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setQuery("");
                    setHits([]);
                    canvasRef.current?.focus();
                  } else if (event.key === "Enter") {
                    const hit = hits[0];
                    if (!hit?.placementId) return;
                    setSelected({ kind: "item", id: hit.placementId });
                    engineRef.current?.focus(hit.placementId);
                    rememberCamera();
                  }
                }}
              />
            </label>
          }
        >
        {query.trim() ? (
          <ul className="px-1.5 pb-1" aria-label="Search results">
            {hits.length === 0 ? (
              <li className="px-2 py-2 text-[12px] text-[#8e8e93]">No matches on this board.</li>
            ) : (
              hits.map((hit) => (
                <li key={`${hit.objectId}-${hit.placementId}`}>
                  <button
                    type="button"
                    className="flex w-full flex-col rounded-md px-2 py-1.5 text-left hover:bg-white/10"
                    onClick={() => {
                      if (!hit.placementId) return;
                      setSelected({ kind: "item", id: hit.placementId });
                      engineRef.current?.focus(hit.placementId);
                      rememberCamera();
                    }}
                  >
                    <span className="truncate text-[12px]">{hit.title}</span>
                    <span className="truncate text-[11px] text-[#8e8e93]">
                      {[hit.fileName, hit.zoneLabel, hit.path].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : (
        <ul className="px-1.5 pb-1">
          {zones.length === 0 && loose.length === 0 ? (
            <li className="px-2 py-2 text-[12px] leading-5 text-[#8e8e93]">Nothing on the canvas yet.</li>
          ) : (
            <>
              {zones.map((zone) => {
                const children = sectionMembers(zone, graph?.placements ?? [], zones);
                return (
                  <li key={zone.id}>
                    <LayerRow
                      selected={selected?.kind === "shape" && selected.id === zone.id}
                      icon={<Square size={14} weight="bold" />}
                      name={zone.label}
                      hint="Section"
                      renaming={renaming?.kind === "shape" && renaming.id === zone.id}
                      draft={draft}
                      onDraft={setDraft}
                      onSelect={() => {
                        setSelected({ kind: "shape", id: zone.id });
                        engineRef.current?.focusZone(zone);
                        rememberCamera();
                      }}
                      onRename={() => {
                        setSelected({ kind: "shape", id: zone.id });
                        setRenaming({ kind: "shape", id: zone.id });
                        setDraft(zone.label);
                      }}
                      onCommit={() => void commitName({ kind: "shape", id: zone.id })}
                      onCancel={() => setRenaming(null)}
                      onRemove={() => void removeSelected({ kind: "shape", id: zone.id })}
                    />
                    <ul>
                      {children.map((placement) => {
                        const object = graph?.objects.find((item) => item.id === placement.objectId);
                        if (!object) return null;
                        return (
                          <li key={placement.id}>
                            <LayerRow
                              nested
                              selected={selected?.kind === "item" && selected.id === placement.id}
                              icon={<ItemIcon object={object} />}
                              name={object.title}
                              hint={labelFor(object)}
                              renaming={renaming?.kind === "item" && renaming.id === placement.id}
                              draft={draft}
                              canOpen={canOpen(object)}
                              onDraft={setDraft}
                      onSelect={() => {
                        setSelected({ kind: "item", id: placement.id });
                        revealPlacement(placement.id);
                      }}
                      onRename={() => {
                        setSelected({ kind: "item", id: placement.id });
                        setRenaming({ kind: "item", id: placement.id });
                        setDraft(object.title);
                      }}
                      onCommit={() => void commitName({ kind: "item", id: placement.id })}
                      onCancel={() => setRenaming(null)}
                      onOpen={() => void openObject(object)}
                      onRemove={() => void removeSelected({ kind: "item", id: placement.id })}
                    />
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
              {loose.map((placement) => {
                const object = graph?.objects.find((item) => item.id === placement.objectId);
                if (!object) return null;
                return (
                  <li key={placement.id}>
                    <LayerRow
                      selected={selected?.kind === "item" && selected.id === placement.id}
                      icon={<ItemIcon object={object} />}
                      name={object.title}
                      hint={labelFor(object)}
                      renaming={renaming?.kind === "item" && renaming.id === placement.id}
                      draft={draft}
                      canOpen={canOpen(object)}
                      onDraft={setDraft}
                      onSelect={() => {
                        setSelected({ kind: "item", id: placement.id });
                        revealPlacement(placement.id);
                      }}
                      onRename={() => {
                        setSelected({ kind: "item", id: placement.id });
                        setRenaming({ kind: "item", id: placement.id });
                        setDraft(object.title);
                      }}
                      onCommit={() => void commitName({ kind: "item", id: placement.id })}
                      onCancel={() => setRenaming(null)}
                      onOpen={() => void openObject(object)}
                      onRemove={() => void removeSelected({ kind: "item", id: placement.id })}
                    />
                  </li>
                );
              })}
            </>
          )}
        </ul>
        )}
        </LayersPanel>
        {empty ? (
          <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center">
            <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-[#e6e6e6] bg-white/95 px-6 py-5 text-center shadow-sm">
              <button type="button" className="h-10 rounded-lg bg-[#1e1e1e] px-4 text-[14px] font-medium text-white" onClick={() => void addFiles()}>
                Add files…
              </button>
              <p className="text-[13px] leading-5 text-[#6b6b6b]">Or drag files here from Finder. Your originals stay in Finder.</p>
            </div>
          </div>
        ) : null}
        {selectedObject ? (
          <div className="absolute bottom-16 left-1/2 z-20 flex max-w-[min(520px,calc(100%-32px))] -translate-x-1/2 items-center gap-2 rounded-lg border border-[#e6e6e6] bg-white px-3 py-2 text-[12px] shadow-sm" aria-live="polite">
            <span className="min-w-0 truncate font-medium">{selectedObject.title}</span>
            <span className="text-[#6b6b6b]">{selectedObject.status === "missing" ? missingCopy(selectedObject) : labelFor(selectedObject)}</span>
            {selectedObject.status === "missing" ? (
              <button type="button" className="rounded-md bg-[#1e1e1e] px-2 py-1 text-white" onClick={() => void locateFile(selectedObject)}>
                Locate file…
              </button>
            ) : (
              <>
                {canOpen(selectedObject) ? (
                  <button type="button" className="rounded-md px-2 py-1 hover:bg-[#f2f2f2]" onClick={() => void openObject(selectedObject)}>Open</button>
                ) : null}
                {selectedObject.path ? (
                  <button type="button" className="rounded-md px-2 py-1 hover:bg-[#f2f2f2]" onClick={() => void revealObject(selectedObject)}>Reveal in Finder</button>
                ) : null}
              </>
            )}
            <button type="button" className="rounded-md px-2 py-1 hover:bg-[#f2f2f2]" onClick={() => selected && void removeSelected(selected)}>
              Remove from board
            </button>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="absolute left-[292px] top-8 z-20 flex max-w-sm items-start gap-3 rounded-lg border border-[#e6e6e6] bg-white px-3 py-2 text-[13px] text-[#9F2F2D] shadow-sm">
            <span>{error}</span>
            <button type="button" className="text-[#6b6b6b]" aria-label="Dismiss" onClick={() => setError(null)}>×</button>
          </p>
        ) : null}
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-[#e6e6e6] bg-white p-1 shadow-sm">
          <Tip label="Move (V)" active={tool === "move"} onClick={() => setTool("move")}><Cursor size={16} weight="bold" /></Tip>
          <Tip label="Hand (H)" active={tool === "hand"} onClick={() => setTool("hand")}><Hand size={16} weight="bold" /></Tip>
          <Tip label="Fit board" onClick={() => { engineRef.current?.fit(graphRef.current?.placements ?? []); rememberCamera(); }}><CornersOut size={16} weight="bold" /></Tip>
          <span className="mx-1 h-5 w-px bg-[#e6e6e6]" />
          <span data-tour="add" className="contents">
            <Tip label="Add a file shortcut" disabled={busy} onClick={() => void addFiles()}><FilePlus size={16} weight="bold" /></Tip>
          </span>
          <Tip label="Add a sticker" disabled={busy} onClick={() => void addSticker()}><Sticker size={16} weight="bold" /></Tip>
          <Tip label="Add a section" onClick={() => void addShape()}><Square size={16} weight="bold" /></Tip>
          <span className="mx-1 h-5 w-px bg-[#e6e6e6]" />
          <div className="flex items-center gap-1 px-1" role="group" aria-label="Canvas color">
            {SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                title={`Canvas ${color}`}
                aria-label={`Canvas ${color}`}
                aria-pressed={canvasColor.toLowerCase() === color}
                className="h-4 w-4 rounded-full border border-black/15"
                style={{ background: color, outline: canvasColor.toLowerCase() === color ? "2px solid #1e1e1e" : undefined, outlineOffset: 1 }}
                onClick={() => paint(color)}
              />
            ))}
            <input type="color" aria-label="Custom canvas color" value={canvasColor} className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0" onChange={(event) => paint(event.target.value)} />
          </div>
          <span className="mx-1 h-5 w-px bg-[#e6e6e6]" />
          <Tip label="Undo" disabled={!graph?.canUndo} onClick={() => void undo(worldId).then(() => refresh()).catch(showError)}><ArrowCounterClockwise size={16} weight="bold" /></Tip>
          <Tip label="Redo" disabled={!graph?.canRedo} onClick={() => void redo(worldId).then(() => refresh()).catch(showError)}><ArrowClockwise size={16} weight="bold" /></Tip>
        </div>
      </div>
      {tour ? (
        <Tour
          step={tourStep}
          onBack={() => setTourStep((current) => Math.max(0, current - 1))}
          onNext={() => {
            if (tourStep >= TOUR_STEPS - 1) finishTour();
            else setTourStep((current) => current + 1);
          }}
          onSkip={finishTour}
        />
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title="Open this application?"
        body={confirm ? `${confirm.title} will launch from ${confirm.target}. Cancel leaves it closed. The file stays where it is.` : ""}
        confirmLabel="Open"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const plan = confirm;
          setConfirm(null);
          if (plan) void launch(plan).catch(showError);
        }}
      />
    </div>
  );
}

function LayerRow({
  selected,
  nested,
  icon,
  name,
  hint,
  renaming,
  draft,
  canOpen: openable,
  onDraft,
  onSelect,
  onRename,
  onCommit,
  onCancel,
  onOpen,
  onRemove,
}: {
  selected: boolean;
  nested?: boolean;
  icon: ReactNode;
  name: string;
  hint: string;
  renaming: boolean;
  draft: string;
  canOpen?: boolean;
  onDraft: (value: string) => void;
  onSelect: () => void;
  onRename: () => void;
  onCommit: () => void;
  onCancel: () => void;
  onOpen?: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={`group flex h-7 items-center gap-1 rounded-md pr-1 ${nested ? "ml-4" : ""} ${selected ? "bg-white/20 text-white" : "text-[#f2f2f2] hover:bg-white/10"}`}>
      <span className="grid w-6 shrink-0 place-items-center">{icon}</span>
      {renaming ? (
        <input
          autoFocus
          value={draft}
          aria-label={`Rename board label ${name}`}
          className="h-5 min-w-0 flex-1 rounded-sm bg-white px-1 text-[12px] text-[#1e1e1e] outline outline-1 outline-[#0d99ff]"
          onChange={(event) => onDraft(event.target.value)}
          onBlur={onCommit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onCommit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            }
          }}
        />
      ) : (
        <button type="button" title={hint} className="min-w-0 flex-1 truncate text-left text-[12px]" onClick={onSelect} onDoubleClick={onRename}>
          {name}
        </button>
      )}
      {openable && !renaming ? (
        <button type="button" title="Open" aria-label={`Open ${name}`} className={`grid h-6 w-6 place-items-center ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`} onClick={onOpen}>
          <ArrowSquareOut size={13} weight="bold" />
        </button>
      ) : null}
      {selected && !renaming ? (
        <button type="button" title="Remove from board" aria-label={`Remove ${name} from board`} className="grid h-6 w-6 place-items-center" onClick={onRemove}>
          <Trash size={13} weight="bold" />
        </button>
      ) : null}
    </div>
  );
}

function Tip({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      className={`group relative grid h-8 w-8 place-items-center rounded-md disabled:opacity-30 ${active ? "bg-[#e8f4ff] text-[#0d99ff]" : "text-[#1e1e1e] hover:bg-[#f2f2f2]"}`}
      onClick={onClick}
    >
      {children}
      <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1e1e1e] px-2 py-1 text-[11px] font-normal text-white group-hover:block">{label}</span>
    </button>
  );
}

function ItemIcon({ object }: { object: DeskObject }) {
  const piece = pieceOf(object);
  const common = { size: 14, weight: "bold" as const };
  if (piece === "desk") return <Desktop {...common} />;
  if (piece === "table") return <Table {...common} />;
  if (piece === "cupboard") return <Archive {...common} />;
  if (piece === "shelf") return <Books {...common} />;
  if (piece === "chair") return <Armchair {...common} />;
  if (piece === "lamp") return <Lamp {...common} />;
  if (piece === "plant") return <Plant {...common} />;
  if (piece === "monitor") return <Monitor {...common} />;
  if (piece === "sticker") return <Sticker {...common} />;
  if (object.kind === "image") return <ImageIcon {...common} />;
  if (piece === "model") return <Cube {...common} />;
  if (object.kind === "folder") return <Folder {...common} />;
  if (object.kind === "note") return <Note {...common} />;
  if (object.kind === "link") return <LinkSimple {...common} />;
  return <File {...common} />;
}

async function preview(object: DeskObject): Promise<HTMLImageElement | null> {
  if (!object.path || object.status === "missing" || !isDesktop()) return null;
  try {
    const path = directImage(object.path) ? object.path : await fileThumbnail(object.path);
    if (!path) return null;
    const image = new Image();
    const remote = convertFileSrc(path);
    try {
      const response = await fetch(remote);
      if (!response.ok) throw new Error(String(response.status));
      image.src = URL.createObjectURL(await response.blob());
    } catch {
      image.src = remote;
    }
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
