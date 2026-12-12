import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Archive,
  Armchair,
  ArrowCounterClockwise,
  ArrowClockwise,
  ArrowSquareOut,
  Books,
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
  Monitor,
  Note,
  Plant,
  Square,
  Sticker,
  Table,
  Trash,
} from "@phosphor-icons/react";
import { ConfirmDialog } from "../../components/ui";
import {
  deleteZone,
  fileThumbnail,
  getWorld,
  importReferences,
  isDesktop,
  launch,
  movePlacements,
  moveZone,
  openPlan,
  pickPaths,
  placePiece,
  placeShape,
  redo,
  removePlacements,
  saveCamera,
  setRotation,
  undo,
  updateObject,
  updateZone,
  StoreError,
} from "../../domain/api";
import type { Camera, DeskObject, OpenPlan, Placement, WorldGraph, Zone } from "../../domain/types";
import { BoardEngine, isBuilt, pieceOf } from "./scene";

const FURNITURE = [
  { prop: "desk", title: "Desk", width: 560, height: 300, icon: Desktop },
  { prop: "table", title: "Table", width: 460, height: 280, icon: Table },
  { prop: "cupboard", title: "Cupboard", width: 280, height: 200, icon: Archive },
  { prop: "shelf", title: "Shelf", width: 420, height: 180, icon: Books },
  { prop: "chair", title: "Chair", width: 220, height: 220, icon: Armchair },
  { prop: "lamp", title: "Lamp", width: 160, height: 160, icon: Lamp },
  { prop: "plant", title: "Plant", width: 180, height: 180, icon: Plant },
  { prop: "monitor", title: "Monitor", width: 320, height: 160, icon: Monitor },
] as const;

const SWATCHES = ["#ffffff", "#f6f1e8", "#e7f2ea", "#e6eef8", "#f8e8e6", "#1c1b19"];
const COLOR_KEY = "somewhere.canvasColor";
const VIEW_KEY = "somewhere.view";
const GUIDE_KEY = "somewhere.guide.v1";

type Tool = "move" | "hand" | "look";
type Sel = { kind: "item"; id: string } | { kind: "shape"; id: string };

function labelFor(object: DeskObject): string {
  if (object.status === "missing") return "Missing";
  if (object.prop === "sticker") return "Sticker";
  if (object.kind === "folder") return "Folder";
  if (object.kind === "note") return "Note";
  if (object.kind === "link") return "Link";
  if (isBuilt(object.prop ?? "")) return object.prop === "cupboard" ? "Cupboard" : titleCase(object.prop ?? "Object");
  if (object.kind === "model") return "3D";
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

function readView(): { yaw: number; pitch: number } | null {
  const raw = localStorage.getItem(VIEW_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { yaw?: number; pitch?: number };
    if (typeof parsed.yaw !== "number" || typeof parsed.pitch !== "number") return null;
    return { yaw: parsed.yaw, pitch: parsed.pitch };
  } catch {
    return null;
  }
}

function clampPlace(value: number) {
  return Math.min(8000, Math.max(-4000, value));
}

function inside(zone: Zone, x: number, y: number) {
  return x >= zone.x && y >= zone.y && x <= zone.x + zone.width && y <= zone.y + zone.height;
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
  const [selected, setSelected] = useState<Sel | null>(null);
  const [renaming, setRenaming] = useState<Sel | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<OpenPlan | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [canvasColor, setCanvasColor] = useState(readColor);
  const [objectsOpen, setObjectsOpen] = useState(false);
  const [guide, setGuide] = useState(() => localStorage.getItem(GUIDE_KEY) !== "1");
  const hydrated = useRef(false);
  const space = useRef(false);
  const saveTimer = useRef(0);
  const lastClick = useRef<{ id: string; at: number } | null>(null);
  const toolRef = useRef<Tool>("move");
  toolRef.current = tool;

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
    const view = readView();
    if (view) engine.setView(view.yaw, view.pitch);
    engine.setCanvasColor(readColor());
    engineRef.current = engine;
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
    void refresh()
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
    for (const placement of graph.placements) {
      const object = graph.objects.find((item) => item.id === placement.objectId);
      if (!object) continue;
      const piece = pieceOf(object);
      if (piece === "model" && object.path && object.status !== "missing" && isDesktop()) {
        engine.loadModel(placement.id, convertFileSrc(object.path));
        continue;
      }
      if (isBuilt(piece)) continue;
      void preview(object).then((image) => {
        if (stop) return;
        const flat = piece === "photo" || piece === "sticker";
        engine.setPreview(placement.id, object.title, labelFor(object), image, object.status === "missing", flat && Boolean(image));
      });
    }
    return () => {
      stop = true;
    };
  }, [graph]);

  useEffect(() => {
    engineRef.current?.select(selected?.kind === "item" ? selected.id : null);
    engineRef.current?.selectZone(selected?.kind === "shape" ? selected.id : null);
  }, [selected]);

  function rememberCamera() {
    const engine = engineRef.current;
    if (!engine || !hydrated.current) return;
    cameraRef.current = { x: engine.target.x * 100, y: engine.target.z * 100, zoom: engine.zoom };
    localStorage.setItem(VIEW_KEY, JSON.stringify({ yaw: engine.yaw, pitch: engine.pitch }));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveCamera(worldId, cameraRef.current).catch(() => undefined);
    }, 400);
  }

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
        const after = engine.ground(event.clientX, event.clientY);
        if (before && after) engine.nudgeTarget((before.x - after.x) / 100, (before.y - after.y) / 100);
      } else {
        engine.nudgeTarget(event.deltaX / 100 / engine.zoom, event.deltaY / 100 / engine.zoom);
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
        void importReferences(worldId, event.payload.paths, (point?.x ?? 0) - 100, (point?.y ?? 0) - 66)
          .then(() => refresh())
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
      } else if (!meta && event.key.toLowerCase() === "v") setTool("move");
      else if (!meta && event.key.toLowerCase() === "h") setTool("hand");
      else if (!meta && event.key.toLowerCase() === "l") setTool("look");
      else if (event.key === "Escape") {
        setSelected(null);
        setObjectsOpen(false);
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
    const picked = event.button === 0 ? engine.pick(event.clientX, event.clientY) : null;
    const zoneId = !picked && event.button === 0 ? engine.pickZone(event.clientX, event.clientY) : null;
    const mode = toolRef.current;
    const orbit = event.button === 2 || (mode === "look" && event.button === 0 && !space.current);
    const pan = !orbit && (event.button === 1 || space.current || mode === "hand" || (!picked && !zoneId));
    const id = !orbit && !pan ? picked : null;
    const shapeId = !orbit && !pan && !id ? zoneId : null;
    const ground = engine.ground(event.clientX, event.clientY);
    const placement = id ? graphRef.current.placements.find((item) => item.id === id) : undefined;
    const zone = shapeId ? graphRef.current.zones.find((item) => item.id === shapeId) : undefined;
    const children = zone ? graphRef.current.placements.filter((item) => ownerZone(item, graphRef.current?.zones ?? []) === zone.id) : [];
    const drag = {
      id,
      shapeId,
      pan,
      orbit,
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
      if (drag.orbit) {
        engine.orbit(next.clientX - drag.x, next.clientY - drag.y);
        drag.x = next.clientX;
        drag.y = next.clientY;
        return;
      }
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
      if (drag.orbit || drag.pan || (!drag.id && !drag.shapeId)) {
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
        void moveZone(drag.shapeId, x, y)
          .then(() => (moves.length ? movePlacements(worldId, moves, true) : undefined))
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
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
  }

  async function openObject(object: DeskObject) {
    if (!canOpen(object)) return;
    setError(null);
    try {
      const plan = await openPlan(object.id);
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
    } catch (reason) {
      showError(reason);
    }
  }

  function spot() {
    const engine = engineRef.current;
    return { x: engine ? engine.target.x * 100 : 0, y: engine ? engine.target.z * 100 : 0 };
  }

  async function addFiles() {
    setBusy(true);
    setError(null);
    try {
      const paths = await pickPaths("Add file shortcuts");
      if (paths.length === 0) return;
      const { x, y } = spot();
      await importReferences(worldId, paths, x - 100, y - 66);
      await refresh();
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function addFurniture(prop: (typeof FURNITURE)[number]["prop"]) {
    const piece = FURNITURE.find((item) => item.prop === prop);
    if (!piece) return;
    const { x, y } = spot();
    setObjectsOpen(false);
    setError(null);
    try {
      await placePiece(worldId, "furniture", piece.title, prop, null, x - piece.width / 2, y - piece.height / 2, piece.width, piece.height);
      await refresh();
    } catch (reason) {
      showError(reason);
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
      await placePiece(worldId, "surface", name, "sticker", path, x - 110, y - 110, 220, 220);
      await refresh();
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function addModel() {
    setBusy(true);
    setError(null);
    try {
      const paths = await pickPaths("Choose a 3D object", ["glb", "gltf"]);
      const path = paths[0];
      if (!path) return;
      const name = path.split(/[/\\]/).pop()?.replace(/\.(glb|gltf)$/i, "") || "Object";
      const { x, y } = spot();
      await placePiece(worldId, "model", name, "model", path, x - 160, y - 160, 320, 320);
      await refresh();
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
  const loose = (graph?.placements ?? []).filter((placement) => !ownerZone(placement, zones));
  const cursor = tool === "hand" ? "cursor-grab" : tool === "look" ? "cursor-move" : "cursor-default";

  return (
    <div className="fixed inset-0 flex bg-[#f5f5f5] text-[#1e1e1e]">
      <aside className="flex w-[248px] shrink-0 flex-col border-r border-[#e6e6e6] bg-[#f5f5f5]">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#e6e6e6] px-3">
          <SomewhereMark />
          <span className="font-serif text-[26px] leading-none tracking-[-0.03em]">Somewhere</span>
        </div>
        <div className="flex h-9 items-center px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-[#6b6b6b]">Layers</div>
        <ul className="min-h-0 flex-1 overflow-auto px-1.5 pb-3">
          {zones.length === 0 && loose.length === 0 ? (
            <li className="px-2 py-2 text-[12px] leading-5 text-[#6b6b6b]">Nothing on the canvas yet.</li>
          ) : (
            <>
              {zones.map((zone) => {
                const children = (graph?.placements ?? []).filter((placement) => ownerZone(placement, zones) === zone.id);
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
                                engineRef.current?.focus(placement.id);
                                rememberCamera();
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
                        engineRef.current?.focus(placement.id);
                        rememberCamera();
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
      </aside>
      <div className="relative min-w-0 flex-1">
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 h-full w-full touch-none ${cursor}`}
          aria-label="Canvas. Drag to move things on the floor. Double-click a file to open it."
          onPointerDown={onPointerDown}
          onContextMenu={(event) => event.preventDefault()}
        />
        {error ? (
          <p role="alert" className="absolute left-4 top-4 flex max-w-sm items-start gap-3 rounded-lg border border-[#e6e6e6] bg-white px-3 py-2 text-[13px] text-[#9F2F2D] shadow-sm">
            <span>{error}</span>
            <button type="button" className="text-[#6b6b6b]" aria-label="Dismiss" onClick={() => setError(null)}>×</button>
          </p>
        ) : null}
        {guide ? (
          <div className="absolute left-4 top-4 w-[280px] rounded-lg border border-[#e6e6e6] bg-white p-3 shadow-sm">
            <p className="text-[13px] font-medium">A canvas for your files</p>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-[#4a4a4a]">
              <li>Double-click a file to open it. It stays on your Mac.</li>
              <li>Move drags on the floor. Hand slides the board. Look tilts it, then stops.</li>
              <li>A shape is a section. Name it, then drop files and objects inside.</li>
              <li>Double-click a layer name to rename it.</li>
            </ul>
            <button
              type="button"
              className="mt-3 h-8 rounded-md bg-[#0d99ff] px-3 text-[12px] font-medium text-white"
              onClick={() => {
                localStorage.setItem(GUIDE_KEY, "1");
                setGuide(false);
              }}
            >
              Got it
            </button>
          </div>
        ) : null}
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-[#e6e6e6] bg-white p-1 shadow-sm">
          <Tip label="Move (V)" active={tool === "move"} onClick={() => setTool("move")}><Cursor size={16} weight="bold" /></Tip>
          <Tip label="Hand (H)" active={tool === "hand"} onClick={() => setTool("hand")}><Hand size={16} weight="bold" /></Tip>
          <Tip label="Look (L). Tilt stops before it flips." active={tool === "look"} onClick={() => setTool("look")}><Cube size={16} weight="bold" /></Tip>
          <span className="mx-1 h-5 w-px bg-[#e6e6e6]" />
          <Tip label="Add a file shortcut" disabled={busy} onClick={() => void addFiles()}><FilePlus size={16} weight="bold" /></Tip>
          <Tip label="Add a sticker" disabled={busy} onClick={() => void addSticker()}><Sticker size={16} weight="bold" /></Tip>
          <Tip label="Add a section" onClick={() => void addShape()}><Square size={16} weight="bold" /></Tip>
          <Tip label="Desk, shelf, chair, and more" active={objectsOpen} onClick={() => setObjectsOpen((open) => !open)}><Archive size={16} weight="bold" /></Tip>
          <Tip label="Add your own 3D file" disabled={busy} onClick={() => void addModel()}><Cube size={16} weight="bold" /></Tip>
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
          {objectsOpen ? (
            <div className="absolute bottom-12 left-1/2 grid w-[280px] -translate-x-1/2 grid-cols-4 gap-1 rounded-lg border border-[#e6e6e6] bg-white p-2 shadow-sm">
              {FURNITURE.map((piece) => {
                const Icon = piece.icon;
                return (
                  <button key={piece.prop} type="button" className="flex h-14 flex-col items-center justify-center gap-1 rounded-md text-[11px] hover:bg-[#f2f2f2]" onClick={() => void addFurniture(piece.prop)}>
                    <Icon size={16} weight="bold" />
                    {piece.title}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title="Open this application?"
        body={confirm ? `${confirm.title} will launch outside the canvas. The file stays where it is.` : ""}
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
    <div className={`group flex h-7 items-center gap-1 rounded-md pr-1 ${nested ? "ml-4" : ""} ${selected ? "bg-[#0d99ff] text-white" : "text-[#1e1e1e] hover:bg-[#ebebeb]"}`}>
      <span className="grid w-6 shrink-0 place-items-center">{icon}</span>
      {renaming ? (
        <input
          autoFocus
          value={draft}
          aria-label={`Rename ${name}`}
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
        <button type="button" title="Take off canvas" aria-label={`Take ${name} off the canvas`} className="grid h-6 w-6 place-items-center" onClick={onRemove}>
          <Trash size={13} weight="bold" />
        </button>
      ) : null}
    </div>
  );
}

function SomewhereMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect width="22" height="22" rx="5" fill="#1C1B19" />
      <rect x="3.2" y="4" width="15.6" height="14" rx="1.6" fill="#F6F1E8" />
      <rect x="4.6" y="6.2" width="7.2" height="8.2" rx="0.8" fill="#FFFFFF" />
      <rect x="5.4" y="7" width="5.6" height="3.4" rx="0.4" fill="#1F6C9F" />
      <rect x="5.4" y="11" width="4.4" height="0.7" rx="0.3" fill="#1C1B19" />
      <rect x="5.4" y="12.2" width="3" height="0.7" rx="0.3" fill="#C6C0B8" />
      <rect x="12.4" y="8.4" width="5.2" height="6.2" rx="0.8" fill="#E6EEF8" />
      <circle cx="15" cy="11.2" r="1.3" fill="#1F6C9F" />
    </svg>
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
