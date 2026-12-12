import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "../components/icons";
import { pushToast } from "../components/toast";
import { Badge, Button, ConfirmDialog, Kbd } from "../components/ui";
import {
  captureLink,
  captureNote,
  createZone,
  deleteZone,
  duplicatePlacement,
  exportWorld,
  getWorld,
  importReferences,
  isDesktop,
  launch,
  movePlacements,
  openPlan,
  pickFiles,
  redo,
  removePlacements,
  renameWorld,
  revealPath,
  saveCamera,
  searchObjects,
  setLocked,
  StoreError,
  undo,
  updateObject,
  updateZone,
} from "../domain/api";
import { clamp, fitCamera, intersects, unionBounds, worldFromScreen, zoneAt, type Rect } from "../domain/geometry";
import type { Camera, DeskObject, OpenPlan, Placement, PlacementMove, SearchHit, WorldGraph, Zone, ZoneColor } from "../domain/types";

const ZONE_BG: Record<string, string> = {
  bone: "var(--zone-bone)",
  blue: "var(--pale-blue)",
  green: "var(--pale-green)",
  yellow: "var(--pale-yellow)",
  red: "var(--pale-red)",
};
const COLORS: ZoneColor[] = ["bone", "blue", "green", "yellow", "red"];
const COLOR_LABEL: Record<ZoneColor, string> = { bone: "Bone", blue: "Blue", green: "Green", yellow: "Yellow", red: "Red" };
const ICONS = ["desk", "book", "shield", "bag", "seminar", "pencil", "image", "stack", "ticket", "bed", "notebook", "note", "square"];

function messageOf(error: unknown) {
  return error instanceof StoreError ? error.message : error instanceof Error ? error.message : "That action did not finish.";
}

function kindLabel(kind: string) {
  if (kind === "application") return "App";
  return kind.slice(0, 1).toUpperCase() + kind.slice(1);
}

function toneFor(object: DeskObject): "red" | "blue" | "green" | "yellow" {
  if (object.status === "missing") return "red";
  if (object.kind === "note") return "green";
  if (object.kind === "link") return "blue";
  return "yellow";
}

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function typingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

type Draft = { x: number; y: number; width: number; height: number };
type Drag =
  | { kind: "pan"; sx: number; sy: number; camera: Camera; moved: boolean }
  | { kind: "move"; sx: number; sy: number; origins: Placement[]; alt: boolean; moved: boolean }
  | { kind: "resize"; sx: number; sy: number; origin: Placement; handle: string; moved: boolean }
  | { kind: "marquee"; x: number; y: number; x2: number; y2: number; base: string[]; moved: boolean };

export function Workspace({ worldId, focusId }: { worldId: string; focusId: string | null }) {
  const [graph, setGraph] = useState<WorldGraph | null>(null);
  const [camera, setCamera] = useState<Camera>({ x: 640, y: 420, zoom: 1 });
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [ghost, setGhost] = useState<Draft | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [view, setView] = useState({ w: 800, h: 600 });
  const [navOpen, setNavOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [hitIndex, setHitIndex] = useState(0);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pendingApp, setPendingApp] = useState<OpenPlan | null>(null);
  const [pendingZone, setPendingZone] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<Record<string, Draft>>({});
  const ghostRef = useRef<Draft | null>(null);
  const cameraRef = useRef(camera);
  const graphRef = useRef(graph);
  const selectionRef = useRef(selection);
  const dragRef = useRef<Drag | null>(null);
  const spaceRef = useRef(false);
  const rafRef = useRef(0);
  const hydrated = useRef(false);
  cameraRef.current = camera;
  graphRef.current = graph;
  selectionRef.current = selection;

  function showError(error: unknown) {
    setBanner(messageOf(error));
  }

  async function refresh() {
    const next = await getWorld(worldId);
    setGraph(next);
    return next;
  }

  useEffect(() => {
    let cancel = false;
    hydrated.current = false;
    setLoading(true);
    setBanner(null);
    setSelection([]);
    setZoneId(null);
    getWorld(worldId)
      .then((next) => {
        if (cancel) return;
        setGraph(next);
        setCamera(next.camera);
        hydrated.current = true;
        if (focusId) {
          const placement = next.placements.find((item) => item.id === focusId);
          if (placement) {
            setSelection([placement.id]);
            setCamera({
              x: placement.x + placement.width / 2,
              y: placement.y + placement.height / 2,
              zoom: Math.max(next.camera.zoom, 0.9),
            });
          }
          window.history.replaceState(null, "", `#/world/${worldId}`);
        }
      })
      .catch((error: unknown) => {
        if (!cancel) setBanner(messageOf(error));
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [worldId, focusId]);

  useEffect(() => {
    if (!hydrated.current) return;
    const handle = window.setTimeout(() => {
      void saveCamera(worldId, cameraRef.current).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(handle);
  }, [camera, worldId]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setView({ w: element.clientWidth, h: element.clientHeight }));
    observer.observe(element);
    setView({ w: element.clientWidth, h: element.clientHeight });
    return () => observer.disconnect();
  }, [loading]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (typingTarget(event.target)) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      if (event.ctrlKey || event.metaKey) {
        setCamera((current) => {
          const nextZoom = clamp(current.zoom * Math.exp(-event.deltaY * 0.0015), 0.15, 3);
          const world = worldFromScreen(current, rect.width, rect.height, sx, sy);
          return {
            zoom: nextZoom,
            x: world.x - (sx - rect.width / 2) / nextZoom,
            y: world.y - (sy - rect.height / 2) / nextZoom,
          };
        });
      } else {
        setCamera((current) => ({
          ...current,
          x: current.x + event.deltaX / current.zoom,
          y: current.y + event.deltaY / current.zoom,
        }));
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [loading]);

  useEffect(() => {
    if (!isDesktop()) return;
    let stop = () => {};
    let cancel = false;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "leave") {
          setDropActive(false);
          return;
        }
        if (payload.type === "enter" || payload.type === "over") {
          setDropActive(true);
          return;
        }
        setDropActive(false);
        const rect = viewportRef.current?.getBoundingClientRect();
        if (!rect) return;
        const sx = payload.position.x / window.devicePixelRatio - rect.left;
        const sy = payload.position.y / window.devicePixelRatio - rect.top;
        const world = worldFromScreen(cameraRef.current, rect.width, rect.height, sx, sy);
        void importReferences(worldId, payload.paths, world.x, world.y)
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
    const handle = window.setTimeout(() => {
      if (!query.trim()) {
        setHits([]);
        return;
      }
      void searchObjects(query, worldId)
        .then((results) => {
          setHits(results);
          setHitIndex(0);
        })
        .catch(showError);
    }, 160);
    return () => window.clearTimeout(handle);
  }, [query, worldId]);

  function animateTo(next: Camera) {
    cancelAnimationFrame(rafRef.current);
    const from = cameraRef.current;
    if (reducedMotion()) {
      setCamera(next);
      return;
    }
    const start = performance.now();
    const step = (time: number) => {
      const progress = Math.min(1, (time - start) / 220);
      const eased = 1 - (1 - progress) ** 3;
      setCamera({
        x: from.x + (next.x - from.x) * eased,
        y: from.y + (next.y - from.y) * eased,
        zoom: from.zoom + (next.zoom - from.zoom) * eased,
      });
      if (progress < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }

  function focusPlacement(placement: Placement, zoom = cameraRef.current.zoom) {
    setSelection([placement.id]);
    setZoneId(null);
    animateTo({
      x: placement.x + placement.width / 2,
      y: placement.y + placement.height / 2,
      zoom: Math.max(zoom, 0.85),
    });
  }

  function visiblePlacements(source = graph) {
    if (!source) return [];
    const bounds = {
      x: camera.x - view.w / 2 / camera.zoom - 240,
      y: camera.y - view.h / 2 / camera.zoom - 240,
      width: view.w / camera.zoom + 480,
      height: view.h / camera.zoom + 480,
    };
    return source.placements.filter((placement) => intersects(placed(placement), bounds) || selection.includes(placement.id));
  }

  function placed(placement: Placement): Placement {
    const draft = drafts[placement.id];
    return draft ? { ...placement, ...draft } : placement;
  }

  async function commit(moves: PlacementMove[], coalesce = false) {
    await movePlacements(worldId, moves, coalesce);
    draftRef.current = {};
    setDrafts({});
    ghostRef.current = null;
    setGhost(null);
    await refresh();
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const current = graphRef.current;
    if (!current) return;
    setMenu(null);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const target = event.target as HTMLElement;
    const handle = target.closest("[data-handle]")?.getAttribute("data-handle");
    const cardId = target.closest("[data-placement]")?.getAttribute("data-placement");
    if (spaceRef.current || event.button === 1) {
      dragRef.current = { kind: "pan", sx: event.clientX, sy: event.clientY, camera: cameraRef.current, moved: false };
      return;
    }
    if (handle && cardId) {
      const origin = current.placements.find((item) => item.id === cardId);
      if (!origin || origin.locked) return;
      dragRef.current = { kind: "resize", sx: event.clientX, sy: event.clientY, origin, handle, moved: false };
      setSelection([cardId]);
      return;
    }
    if (cardId) {
      const origin = current.placements.find((item) => item.id === cardId);
      if (!origin) return;
      let next = selectionRef.current;
      if (event.shiftKey) next = next.includes(cardId) ? next.filter((id) => id !== cardId) : [...next, cardId];
      else if (!next.includes(cardId)) next = [cardId];
      setSelection(next);
      setZoneId(null);
      const origins = current.placements.filter((item) => next.includes(item.id) && !item.locked);
      dragRef.current = { kind: "move", sx: event.clientX, sy: event.clientY, origins, alt: event.altKey, moved: false };
      return;
    }
    const world = clientToWorld(event.clientX, event.clientY);
    const zone = [...current.zones].reverse().find((item) => zoneAt([item], world.x, world.y));
    dragRef.current = {
      kind: "marquee",
      x: world.x,
      y: world.y,
      x2: world.x,
      y2: world.y,
      base: event.shiftKey ? selectionRef.current : [],
      moved: false,
    };
    if (zone) setZoneId(zone.id);
  }

  function clientToWorld(clientX: number, clientY: number) {
    const rect = viewportRef.current!.getBoundingClientRect();
    return worldFromScreen(cameraRef.current, rect.width, rect.height, clientX - rect.left, clientY - rect.top);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - ("sx" in drag ? drag.sx : 0);
    const dy = event.clientY - ("sy" in drag ? drag.sy : 0);
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (drag.kind === "pan") {
      setCamera({
        ...drag.camera,
        x: drag.camera.x - dx / drag.camera.zoom,
        y: drag.camera.y - dy / drag.camera.zoom,
      });
    } else if (drag.kind === "move") {
      const zoom = cameraRef.current.zoom;
      const next: Record<string, Draft> = {};
      for (const origin of drag.origins) {
        next[origin.id] = { x: origin.x + dx / zoom, y: origin.y + dy / zoom, width: origin.width, height: origin.height };
      }
      if (drag.alt && drag.origins[0]) {
        const origin = drag.origins[0];
        const nextGhost = { x: origin.x + dx / zoom, y: origin.y + dy / zoom, width: origin.width, height: origin.height };
        ghostRef.current = nextGhost;
        setGhost(nextGhost);
      } else {
        draftRef.current = next;
        setDrafts(next);
      }
    } else if (drag.kind === "resize") {
      const zoom = cameraRef.current.zoom;
      const resized = resizePlacement(drag.origin, drag.handle, dx / zoom, dy / zoom);
      const nextDraft = { [drag.origin.id]: { x: resized.x, y: resized.y, width: resized.width, height: resized.height } };
      draftRef.current = nextDraft;
      setDrafts(nextDraft);
    } else if (drag.kind === "marquee") {
      const world = clientToWorld(event.clientX, event.clientY);
      drag.x2 = world.x;
      drag.y2 = world.y;
      setMarquee(rectFrom(drag.x, drag.y, drag.x2, drag.y2));
    }
  }

  async function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    setMarquee(null);
    if (!drag || !drag.moved) {
      if (drag?.kind === "marquee") {
        setSelection(drag.base);
        if (drag.base.length === 0) setZoneId((current) => current);
      }
      setGhost(null);
      return;
    }
    const current = graphRef.current;
    if (!current) return;
    try {
      if (drag.kind === "move" && drag.alt && drag.origins[0] && ghostRef.current) {
        await duplicatePlacement(drag.origins[0].id, ghostRef.current.x, ghostRef.current.y);
        ghostRef.current = null;
        setGhost(null);
        await refresh();
      } else if (drag.kind === "move" || drag.kind === "resize") {
        const ids = drag.kind === "move" ? drag.origins.map((item) => item.id) : [drag.origin.id];
        const moves = ids.map((id) => {
          const placement = current.placements.find((item) => item.id === id)!;
          const draft = draftRef.current[id];
          const next = draft ? { ...placement, ...draft } : placement;
          return {
            id,
            x: next.x,
            y: next.y,
            width: next.width,
            height: next.height,
            z: next.z,
            zoneId: zoneAt(current.zones, next.x + next.width / 2, next.y + next.height / 2),
          };
        });
        await commit(moves);
      } else if (drag.kind === "marquee") {
        const box = rectFrom(drag.x, drag.y, drag.x2, drag.y2);
        const chosen = current.placements.filter((placement) => intersects(placement, box)).map((placement) => placement.id);
        setSelection(Array.from(new Set([...drag.base, ...chosen])));
        setZoneId(null);
      }
    } catch (error) {
      draftRef.current = {};
      ghostRef.current = null;
      setDrafts({});
      setGhost(null);
      showError(error);
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = true;
      if (typingTarget(event.target)) return;
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "f") {
        event.preventDefault();
        document.getElementById("desk-search")?.focus();
      } else if (meta && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setCaptureOpen(true);
      } else if (meta && event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void redo(worldId).then(() => refresh()).catch(showError);
      } else if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void undo(worldId).then(() => refresh()).catch(showError);
      } else if (event.key === "Escape") {
        setMenu(null);
        setHits([]);
        setQuery("");
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectionRef.current.length && !event.repeat) {
        event.preventDefault();
        const ids = selectionRef.current;
        void removePlacements(ids)
          .then(async () => {
            setSelection([]);
            await refresh();
            pushToast(ids.length === 1 ? "Placement removed." : `${ids.length} placements removed.`, {
              label: "Undo",
              run: () => void undo(worldId).then(() => refresh()),
            });
          })
          .catch(showError);
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key) && selectionRef.current.length) {
        event.preventDefault();
        const step = event.shiftKey ? 32 : 8;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        const current = graphRef.current;
        if (!current) return;
        const moves: PlacementMove[] = current.placements
          .filter((placement) => selectionRef.current.includes(placement.id) && !placement.locked)
          .map((placement) => ({
            id: placement.id,
            x: placement.x + dx,
            y: placement.y + dy,
            width: placement.width,
            height: placement.height,
            z: placement.z,
            zoneId: zoneAt(current.zones, placement.x + dx + placement.width / 2, placement.y + dy + placement.height / 2),
          }));
        void commit(moves, true).catch(showError);
      } else if (event.key === "0") {
        fitAll();
      } else if (event.key === "+" || event.key === "=") {
        setCamera((current) => ({ ...current, zoom: clamp(current.zoom * 1.1, 0.15, 3) }));
      } else if (event.key === "-" || event.key === "_") {
        setCamera((current) => ({ ...current, zoom: clamp(current.zoom / 1.1, 0.15, 3) }));
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [worldId]);

  function fitAll() {
    const current = graphRef.current;
    const element = viewportRef.current;
    if (!current || !element) return;
    const bounds = unionBounds([...current.zones, ...current.placements]);
    if (!bounds) return;
    animateTo(fitCamera(bounds, element.clientWidth, element.clientHeight));
  }

  const objects = useMemo(() => new Map(graph?.objects.map((object) => [object.id, object]) ?? []), [graph]);
  const selected = graph?.placements.filter((placement) => selection.includes(placement.id)) ?? [];
  const activeObject = selected.length === 1 ? objects.get(selected[0].objectId) ?? null : null;
  const activeZone = graph?.zones.find((zone) => zone.id === zoneId) ?? null;
  const cards = graph ? visiblePlacements(graph) : [];

  if (loading && !graph) {
    return (
      <div className="grid h-dvh place-items-center bg-[var(--canvas)]" aria-busy="true">
        <p>Opening the desk…</p>
      </div>
    );
  }
  if (!graph) {
    return (
      <div className="grid h-dvh place-items-center bg-[var(--canvas)] px-6 text-center">
        <div>
          <p role="alert">{banner ?? "That desk could not be opened."}</p>
          <Button className="mt-4" onClick={() => { window.location.hash = "#/worlds"; }}>Back to desks</Button>
        </div>
      </div>
    );
  }

  const gridSize = 32 * camera.zoom;
  const gridX = ((view.w / 2 - camera.x * camera.zoom) % gridSize + gridSize) % gridSize;
  const gridY = ((view.h / 2 - camera.y * camera.zoom) % gridSize + gridSize) % gridSize;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink)]">
      <a href="#placements" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-[var(--surface)] focus:px-3 focus:py-2">
        Skip to placement list
      </a>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--line)] bg-[var(--canvas)] px-3">
        <a href="#/worlds" className="inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="Back to desks">
          <Icon name="back" />
        </a>
        <p className="hidden font-serif text-xl tracking-[-0.03em] sm:block">{graph.world.name}</p>
        <div className="relative min-w-0 flex-1">
          <label htmlFor="desk-search" className="sr-only">Search this desk</label>
          <input
            id="desk-search"
            className="field"
            placeholder="Search titles, notes, rooms"
            value={query}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="search-results"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setHitIndex((index) => Math.min(hits.length - 1, index + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setHitIndex((index) => Math.max(0, index - 1));
              } else if (event.key === "Enter" && hits[hitIndex]) {
                event.preventDefault();
                const hit = hits[hitIndex];
                if (hit.placementId) {
                  const placement = graph.placements.find((item) => item.id === hit.placementId);
                  if (placement) focusPlacement(placement);
                }
              }
            }}
          />
          {hits.length > 0 ? (
            <ul id="search-results" role="listbox" className="absolute top-12 z-40 max-h-80 w-full overflow-auto rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
              {hits.map((hit, index) => (
                <li key={`${hit.objectId}-${hit.placementId ?? "loose"}`} role="option" aria-selected={index === hitIndex}>
                  <button
                    type="button"
                    className={`flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left ${index === hitIndex ? "bg-[var(--canvas)]" : ""}`}
                    onClick={() => {
                      if (!hit.placementId) return;
                      const placement = graph.placements.find((item) => item.id === hit.placementId);
                      if (placement) focusPlacement(placement);
                      setQuery("");
                      setHits([]);
                    }}
                  >
                    <span>{hit.title}</span>
                    <span className="text-sm text-[var(--muted)]">{[hit.zoneLabel, kindLabel(hit.kind)].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Button onClick={() => setCaptureOpen(true)}>Capture</Button>
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center disabled:opacity-40" aria-label="Undo" disabled={!graph.canUndo} onClick={() => void undo(worldId).then(() => refresh()).catch(showError)}>
          <Icon name="undo" />
        </button>
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center disabled:opacity-40" aria-label="Redo" disabled={!graph.canRedo} onClick={() => void redo(worldId).then(() => refresh()).catch(showError)}>
          <Icon name="redo" />
        </button>
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="Fit desk" onClick={fitAll}>
          <Icon name="fit" />
        </button>
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="Shortcuts" onClick={() => setShortcutsOpen(true)}>
          <Icon name="keyboard" />
        </button>
      </header>
      {banner ? (
        <p role="alert" className="border-b border-[var(--line)] bg-[var(--pale-red)] px-4 py-2 text-sm text-[var(--pale-red-ink)]">
          {banner}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {navOpen ? (
          <aside className="flex w-[280px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface)]">
            <label className="px-4 pt-4 text-sm" htmlFor="desk-name">Desk name</label>
            <input
              id="desk-name"
              className="field mx-4 mt-1"
              defaultValue={graph.world.name}
              key={graph.world.name}
              onBlur={(event) => {
                const name = event.target.value;
                if (name !== graph.world.name) void renameWorld(worldId, name).then(() => refresh()).catch(showError);
              }}
            />
            <div className="mt-4 flex items-center justify-between px-4">
              <h2 className="text-sm font-medium">Rooms</h2>
              <button
                type="button"
                className="inline-flex min-h-11 min-w-11 items-center justify-center"
                aria-label="Add room"
                onClick={() => {
                  const label = window.prompt("Room name");
                  if (label) void createZone(worldId, label).then(() => refresh()).catch(showError);
                }}
              >
                <Icon name="plus" />
              </button>
            </div>
            <ul className="px-2">
              {graph.zones.map((zone) => (
                <li key={zone.id}>
                  <button
                    type="button"
                    className={`flex min-h-11 w-full items-center gap-2 rounded-[6px] px-2 text-left ${zoneId === zone.id ? "bg-[var(--canvas)] font-medium" : ""}`}
                    onClick={() => {
                      setZoneId(zone.id);
                      setSelection([]);
                      const element = viewportRef.current;
                      if (!element) return;
                      animateTo(fitCamera(zone, element.clientWidth, element.clientHeight));
                    }}
                  >
                    <Icon name={zone.icon} size={18} />
                    {zone.label}
                  </button>
                </li>
              ))}
            </ul>
            <h2 id="placements" className="mt-4 px-4 text-sm font-medium">Placements</h2>
            <p className="px-4 text-sm text-[var(--muted)]">Arrow keys move the selected card.</p>
            <PlacementList
              placements={[...graph.placements].sort((a, b) => (objects.get(a.objectId)?.title ?? "").localeCompare(objects.get(b.objectId)?.title ?? ""))}
              objects={objects}
              selected={selection}
              onSelect={(placement) => focusPlacement(placement)}
            />
            <p className="border-t border-[var(--line)] px-4 py-3 text-sm text-[var(--muted)]">References only. Originals stay where they are.</p>
          </aside>
        ) : null}
        <div
          ref={viewportRef}
          tabIndex={0}
          role="application"
          aria-label="Desk canvas. Use the placement list to select items."
          className="relative min-w-0 flex-1 overflow-hidden outline-none"
          style={{
            backgroundColor: "var(--canvas)",
            backgroundImage: "linear-gradient(to right, var(--grid) 1px, transparent 1px), linear-gradient(to bottom, var(--grid) 1px, transparent 1px)",
            backgroundSize: `${gridSize}px ${gridSize}px`,
            backgroundPosition: `${gridX}px ${gridY}px`,
            cursor: spaceRef.current ? "grab" : "default",
            touchAction: "none",
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => void onPointerUp()}
          onContextMenu={(event) => {
            const card = (event.target as HTMLElement).closest("[data-placement]")?.getAttribute("data-placement");
            if (!card) return;
            event.preventDefault();
            setSelection([card]);
            setMenu({ x: event.clientX, y: event.clientY, id: card });
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (!isDesktop()) setBanner("Dropping files from Finder runs in the Somewhere window. Capture a note or link here.");
          }}
          onDoubleClick={(event) => {
            const card = (event.target as HTMLElement).closest("[data-zone]")?.getAttribute("data-zone");
            if (!card || (event.target as HTMLElement).closest("[data-placement]")) return;
            const zone = graph.zones.find((item) => item.id === card);
            const element = viewportRef.current;
            if (zone && element) animateTo(fitCamera(zone, element.clientWidth, element.clientHeight));
          }}
        >
          <div
            className="absolute left-0 top-0"
            style={{
              width: view.w,
              height: view.h,
              transformOrigin: "0 0",
              transform: `translate(${view.w / 2}px, ${view.h / 2}px) scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)`,
            }}
          >
            {graph.zones.filter((zone) => intersects(zone, viewWorld(camera, view))).map((zone) => (
              <div
                key={zone.id}
                data-zone={zone.id}
                className="absolute overflow-hidden rounded-[12px] border border-[var(--line)]"
                style={{ left: zone.x, top: zone.y, width: zone.width, height: zone.height, background: ZONE_BG[zone.color] ?? "var(--zone-bone)" }}
              >
                <div className="flex items-center gap-2 px-4 py-3">
                  <Icon name={zone.icon} />
                  <span className="font-serif text-2xl tracking-[-0.03em]">{zone.label}</span>
                </div>
              </div>
            ))}
            {cards.map((placement) => {
              const object = objects.get(placement.objectId);
              if (!object) return null;
              const visual = placed(placement);
              const selectedCard = selection.includes(placement.id);
              return (
                <article
                  key={placement.id}
                  data-placement={placement.id}
                  className={`absolute overflow-hidden rounded-[8px] border bg-[var(--surface)] ${object.status === "missing" ? "border-dashed" : "border-[var(--line)]"} ${selectedCard ? "outline outline-2 outline-offset-2 outline-[var(--strong)]" : ""}`}
                  style={{ left: visual.x, top: visual.y, width: visual.width, height: visual.height, zIndex: visual.z }}
                >
                  <div className="flex h-full flex-col justify-between p-3">
                    <div className="flex items-start justify-between gap-2">
                      <Badge tone={toneFor(object)}>{object.status === "missing" ? "Missing" : kindLabel(object.kind)}</Badge>
                      {placement.locked ? <span className="inline-flex items-center gap-1 text-xs"><Icon name="lock" size={14} />Locked</span> : null}
                    </div>
                    <h3 className="truncate text-[15px] font-medium leading-5">{object.title}</h3>
                  </div>
                  {selectedCard && !placement.locked ? (
                    <>
                      {(["nw", "ne", "sw", "se"] as const).map((handle) => (
                        <button
                          key={handle}
                          type="button"
                          data-handle={handle}
                          aria-label={`Resize ${handle}`}
                          className="absolute z-10 bg-[var(--strong)]"
                          style={{
                            width: 44 / camera.zoom,
                            height: 44 / camera.zoom,
                            left: handle.includes("w") ? -22 / camera.zoom : undefined,
                            right: handle.includes("e") ? -22 / camera.zoom : undefined,
                            top: handle.includes("n") ? -22 / camera.zoom : undefined,
                            bottom: handle.includes("s") ? -22 / camera.zoom : undefined,
                          }}
                        >
                          <span className="sr-only">Resize</span>
                        </button>
                      ))}
                    </>
                  ) : null}
                </article>
              );
            })}
            {ghost ? (
              <div className="pointer-events-none absolute rounded-[8px] border border-dashed border-[var(--ink)]" style={{ left: ghost.x, top: ghost.y, width: ghost.width, height: ghost.height }} />
            ) : null}
            {marquee ? (
              <div className="pointer-events-none absolute border border-[var(--ink)] bg-[rgba(47,52,55,0.06)]" style={{ left: marquee.x, top: marquee.y, width: marquee.width, height: marquee.height }} />
            ) : null}
          </div>
          {graph.placements.length === 0 ? (
            <div className="pointer-events-none absolute left-1/2 top-8 w-[min(420px,calc(100%-32px))] -translate-x-1/2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-6">
              <p className="font-medium">This desk is empty.</p>
              <p className="mt-2 text-[var(--muted)]">Capture a note or link. In the desktop window, you can also drop files. The original stays where it is.</p>
            </div>
          ) : null}
          {dropActive ? (
            <div className="pointer-events-none absolute inset-4 grid place-items-center rounded-[12px] border border-dashed border-[var(--ink)] bg-[var(--canvas)]/80">
              <p>Drop to place references. Files stay where they are.</p>
            </div>
          ) : null}
          <Minimap
            graph={graph}
            camera={camera}
            view={view}
            onJump={(next) => animateTo({ ...camera, x: next.x, y: next.y })}
          />
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2">
            <label className="sr-only" htmlFor="zoom">Zoom</label>
            <input
              id="zoom"
              type="range"
              min={0.15}
              max={3}
              step={0.01}
              value={camera.zoom}
              aria-valuetext={`${Math.round(camera.zoom * 100)} percent`}
              onChange={(event) => setCamera((current) => ({ ...current, zoom: Number(event.target.value) }))}
            />
            <span className="w-12 font-mono text-sm tabular-nums">{Math.round(camera.zoom * 100)}%</span>
          </div>
          <button type="button" className="absolute left-4 top-4 inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-[var(--line)] bg-[var(--surface)] px-3" onClick={() => setNavOpen((value) => !value)}>
            <Icon name="list" />
            {navOpen ? "Hide list" : "Show list"}
          </button>
        </div>
        <Inspector
          graph={graph}
          worldId={worldId}
          selected={selected}
          object={activeObject}
          zone={activeZone}
          onError={showError}
          onRefresh={() => void refresh()}
          onOpenObject={(objectId) => {
            void openPlan(objectId)
              .then(async (plan) => {
                if (plan.action === "confirm-app") setPendingApp(plan);
                else await launch(plan);
              })
              .catch(showError);
          }}
          onRemove={(ids) => {
            void removePlacements(ids)
              .then(async () => {
                setSelection([]);
                await refresh();
                pushToast("Placement removed.", { label: "Undo", run: () => void undo(worldId).then(() => refresh()) });
              })
              .catch(showError);
          }}
          onDeleteZone={(id) => setPendingZone(id)}
        />
      </div>
      {menu && graph.placements.some((item) => item.id === menu.id) ? (
        <div role="menu" className="fixed z-50 w-52 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] p-1" style={{ left: menu.x, top: menu.y }}>
          <MenuButton label="Open" onClick={() => {
            const placement = graph.placements.find((item) => item.id === menu.id);
            if (placement) void openPlan(placement.objectId).then(async (plan) => (plan.action === "confirm-app" ? setPendingApp(plan) : launch(plan))).catch(showError);
            setMenu(null);
          }} />
          <MenuButton label="Reveal" onClick={() => {
            const placement = graph.placements.find((item) => item.id === menu.id);
            const object = placement ? objects.get(placement.objectId) : undefined;
            if (object?.path) void revealPath(object.path).catch(showError);
            else setBanner("This item has no file to reveal.");
            setMenu(null);
          }} />
          <MenuButton label="Duplicate placement" onClick={() => {
            const placement = graph.placements.find((item) => item.id === menu.id);
            if (placement) void duplicatePlacement(placement.id, placement.x + 24, placement.y + 24).then(() => refresh()).catch(showError);
            setMenu(null);
          }} />
          <MenuButton label="Remove placement" onClick={() => {
            void removePlacements([menu.id]).then(() => refresh()).catch(showError);
            setMenu(null);
          }} />
        </div>
      ) : null}
      <CaptureDialog
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onSubmit={async (kind, title, body) => {
          const x = cameraRef.current.x - 100;
          const y = cameraRef.current.y - 66;
          if (kind === "note") await captureNote(worldId, title, body, x, y);
          else await captureLink(worldId, body, title, x, y);
          await refresh();
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <ConfirmDialog
        open={pendingApp !== null}
        title="Open this application?"
        body={pendingApp ? `${pendingApp.title} will launch outside Somewhere.` : ""}
        confirmLabel="Open"
        onClose={() => setPendingApp(null)}
        onConfirm={() => {
          if (pendingApp) void launch({ ...pendingApp, action: "path" }).catch(showError);
          setPendingApp(null);
        }}
      />
      <ConfirmDialog
        open={pendingZone !== null}
        title="Remove this room?"
        body="Cards in the room stay on the desk. Only the room boundary is removed."
        confirmLabel="Remove room"
        onClose={() => setPendingZone(null)}
        onConfirm={() => {
          if (pendingZone) void deleteZone(pendingZone).then(() => refresh()).catch(showError);
          setPendingZone(null);
          setZoneId(null);
        }}
      />
    </div>
  );
}

function viewWorld(camera: Camera, view: { w: number; h: number }): Rect {
  return {
    x: camera.x - view.w / 2 / camera.zoom - 200,
    y: camera.y - view.h / 2 / camera.zoom - 200,
    width: view.w / camera.zoom + 400,
    height: view.h / camera.zoom + 400,
  };
}

function rectFrom(x: number, y: number, x2: number, y2: number): Rect {
  return { x: Math.min(x, x2), y: Math.min(y, y2), width: Math.abs(x2 - x), height: Math.abs(y2 - y) };
}

function resizePlacement(origin: Placement, handle: string, dx: number, dy: number): Placement {
  let { x, y, width, height } = origin;
  if (handle.includes("e")) width = origin.width + dx;
  if (handle.includes("s")) height = origin.height + dy;
  if (handle.includes("w")) {
    width = origin.width - dx;
    x = origin.x + dx;
  }
  if (handle.includes("n")) {
    height = origin.height - dy;
    y = origin.y + dy;
  }
  if (width < 140) {
    if (handle.includes("w")) x -= 140 - width;
    width = 140;
  }
  if (height < 96) {
    if (handle.includes("n")) y -= 96 - height;
    height = 96;
  }
  return { ...origin, x, y, width, height };
}

function MenuButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className="flex min-h-11 w-full items-center rounded-[6px] px-3 text-left hover:bg-[var(--canvas)]" onClick={onClick}>
      {label}
    </button>
  );
}

function PlacementList({
  placements,
  objects,
  selected,
  onSelect,
}: {
  placements: Placement[];
  objects: Map<string, DeskObject>;
  selected: string[];
  onSelect: (placement: Placement) => void;
}) {
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(240);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const row = 56;
  const start = Math.max(0, Math.floor(scroll / row) - 4);
  const end = Math.min(placements.length, start + Math.ceil(height / row) + 8);
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-auto" onScroll={(event) => setScroll(event.currentTarget.scrollTop)}>
      <div style={{ height: placements.length * row, position: "relative" }}>
        {placements.slice(start, end).map((placement, index) => {
          const object = objects.get(placement.objectId);
          return (
            <button
              key={placement.id}
              type="button"
              className={`absolute flex w-full items-center justify-between gap-2 px-4 text-left ${selected.includes(placement.id) ? "bg-[var(--canvas)] font-medium" : ""}`}
              style={{ top: (start + index) * row, height: row }}
              aria-current={selected.includes(placement.id) ? "true" : undefined}
              onClick={() => onSelect(placement)}
            >
              <span className="truncate">{object?.title ?? "Untitled"}</span>
              {object?.status === "missing" ? <Badge tone="red">Missing</Badge> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Minimap({
  graph,
  camera,
  view,
  onJump,
}: {
  graph: WorldGraph;
  camera: Camera;
  view: { w: number; h: number };
  onJump: (point: { x: number; y: number }) => void;
}) {
  const bounds = unionBounds([...graph.zones, ...graph.placements]) ?? { x: camera.x - 400, y: camera.y - 300, width: 800, height: 600 };
  const width = 168;
  const height = 112;
  const scale = Math.min(width / bounds.width, height / bounds.height);
  const viewRect = {
    x: (camera.x - view.w / 2 / camera.zoom - bounds.x) * scale,
    y: (camera.y - view.h / 2 / camera.zoom - bounds.y) * scale,
    width: (view.w / camera.zoom) * scale,
    height: (view.h / camera.zoom) * scale,
  };
  return (
    <button
      type="button"
      aria-label="Minimap. Activate a point to move the camera."
      className="absolute bottom-4 left-4 overflow-hidden rounded-[8px] border border-[var(--line)] bg-[var(--surface)]"
      style={{ width, height }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = bounds.x + (event.clientX - rect.left) / scale;
        const y = bounds.y + (event.clientY - rect.top) / scale;
        onJump({ x, y });
      }}
    >
      {graph.zones.map((zone) => (
        <span
          key={zone.id}
          className="absolute border border-[var(--line)]"
          style={{
            left: (zone.x - bounds.x) * scale,
            top: (zone.y - bounds.y) * scale,
            width: zone.width * scale,
            height: zone.height * scale,
            background: ZONE_BG[zone.color],
          }}
        />
      ))}
      <span className="absolute border border-[var(--ink)]" style={viewRect} />
    </button>
  );
}

function Inspector({
  graph,
  worldId,
  selected,
  object,
  zone,
  onError,
  onRefresh,
  onOpenObject,
  onRemove,
  onDeleteZone,
}: {
  graph: WorldGraph;
  worldId: string;
  selected: Placement[];
  object: DeskObject | null;
  zone: Zone | null;
  onError: (error: unknown) => void;
  onRefresh: () => void;
  onOpenObject: (objectId: string) => void;
  onRemove: (ids: string[]) => void;
  onDeleteZone: (id: string) => void;
}) {
  return (
    <aside className="hidden w-[300px] shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface)] p-4 lg:flex">
      {object && selected[0] ? (
        <ObjectForm
          object={object}
          placement={selected[0]}
          onError={onError}
          onRefresh={onRefresh}
          onOpen={() => onOpenObject(object.id)}
          onRemove={() => onRemove(selected.map((item) => item.id))}
        />
      ) : selected.length > 1 ? (
        <div>
          <h2 className="font-serif text-3xl tracking-[-0.03em]">{selected.length} selected</h2>
          <Button className="mt-4" variant="danger" onClick={() => onRemove(selected.map((item) => item.id))}>Remove placements</Button>
        </div>
      ) : zone ? (
        <ZoneForm zone={zone} onError={onError} onRefresh={onRefresh} onDelete={() => onDeleteZone(zone.id)} />
      ) : (
        <div>
          <h2 className="font-serif text-3xl tracking-[-0.03em]">This desk</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">{graph.placements.length} placements · {graph.zones.length} rooms</p>
          <Button
            className="mt-4"
            variant="secondary"
            onClick={() => {
              void pickFiles()
                .then(async (paths) => {
                  if (!paths.length) return;
                  await importReferences(worldId, paths, graph.camera.x - 100, graph.camera.y - 66);
                  onRefresh();
                })
                .catch(onError);
            }}
          >
            Add file references
          </Button>
          <Button
            className="mt-2"
            variant="secondary"
            onClick={() => {
              void exportWorld(worldId)
                .then((manifest) => {
                  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `${graph.world.name}.somewhere.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                })
                .catch(onError);
            }}
          >
            Export desk
          </Button>
        </div>
      )}
    </aside>
  );
}

function ObjectForm({
  object,
  placement,
  onError,
  onRefresh,
  onOpen,
  onRemove,
}: {
  object: DeskObject;
  placement: Placement;
  onError: (error: unknown) => void;
  onRefresh: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const [title, setTitle] = useState(object.title);
  const [notes, setNotes] = useState(object.notes);
  const [url, setUrl] = useState(object.url ?? "");
  useEffect(() => {
    setTitle(object.title);
    setNotes(object.notes);
    setUrl(object.url ?? "");
  }, [object.id, object.title, object.notes, object.url]);
  async function save() {
    try {
      await updateObject(object.id, title, notes, object.kind === "link" ? url : null);
      onRefresh();
    } catch (error) {
      onError(error);
    }
  }
  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex gap-2">
        <Badge tone={toneFor(object)}>{object.status === "missing" ? "Missing" : kindLabel(object.kind)}</Badge>
        {placement.locked ? <Badge tone="yellow">Locked</Badge> : null}
      </div>
      <label htmlFor="object-title" className="text-sm">Title</label>
      <input id="object-title" className="field" value={title} onChange={(event) => setTitle(event.target.value)} onBlur={() => void save()} />
      {object.kind === "link" ? (
        <>
          <label htmlFor="object-url" className="text-sm">Address</label>
          <input id="object-url" className="field" type="url" value={url} onChange={(event) => setUrl(event.target.value)} onBlur={() => void save()} />
        </>
      ) : null}
      <label htmlFor="object-notes" className="text-sm">Notes</label>
      <textarea id="object-notes" className="field" value={notes} onChange={(event) => setNotes(event.target.value)} onBlur={() => void save()} />
      <p className="text-sm text-[var(--muted)]">Notes stay on this computer. 20,000 characters.</p>
      {object.path ? (
        <>
          <label htmlFor="object-path" className="text-sm">Last path</label>
          <input id="object-path" className="field" readOnly value={object.path} />
        </>
      ) : null}
      {object.status === "missing" ? <p className="text-sm text-[var(--pale-red-ink)]">The original was not found at the last path. Relink it from Missing files.</p> : null}
      <div className="mt-2 flex flex-col gap-2">
        {object.kind !== "note" ? <Button onClick={onOpen}>Open</Button> : null}
        {object.path ? <Button variant="secondary" onClick={() => void revealPath(object.path!).catch(onError)}>Reveal</Button> : null}
        <Button variant="secondary" onClick={() => void setLocked(placement.id, !placement.locked).then(onRefresh).catch(onError)}>
          {placement.locked ? "Unlock" : "Lock"}
        </Button>
        <Button variant="danger" onClick={onRemove}>Remove placement</Button>
      </div>
    </form>
  );
}

function ZoneForm({
  zone,
  onError,
  onRefresh,
  onDelete,
}: {
  zone: Zone;
  onError: (error: unknown) => void;
  onRefresh: () => void;
  onDelete: () => void;
}) {
  const [label, setLabel] = useState(zone.label);
  useEffect(() => setLabel(zone.label), [zone.id, zone.label]);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void updateZone(zone.id, label, zone.color, zone.icon).then(onRefresh).catch(onError);
      }}
    >
      <h2 className="font-serif text-3xl tracking-[-0.03em]">Room</h2>
      <label htmlFor="zone-label" className="text-sm">Name</label>
      <input id="zone-label" className="field" value={label} onChange={(event) => setLabel(event.target.value)} onBlur={() => void updateZone(zone.id, label, zone.color, zone.icon).then(onRefresh).catch(onError)} />
      <fieldset>
        <legend className="text-sm">Color</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {COLORS.map((color) => (
            <label key={color} className="flex min-h-11 items-center gap-2 rounded-[6px] border border-[var(--line)] px-2">
              <input
                type="radio"
                name="zone-color"
                checked={zone.color === color}
                onChange={() => void updateZone(zone.id, label, color, zone.icon).then(onRefresh).catch(onError)}
              />
              <span className="h-3 w-3 border border-[var(--line)]" style={{ background: ZONE_BG[color] }} />
              {COLOR_LABEL[color]}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="zone-icon" className="text-sm">Icon</label>
      <select
        id="zone-icon"
        className="field"
        value={zone.icon}
        onChange={(event) => void updateZone(zone.id, label, zone.color, event.target.value).then(onRefresh).catch(onError)}
      >
        {ICONS.map((icon) => (
          <option key={icon} value={icon}>{icon}</option>
        ))}
      </select>
      <Button variant="danger" onClick={onDelete}>Remove room</Button>
    </form>
  );
}

function CaptureDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (kind: "note" | "link", title: string, body: string) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<"note" | "link">("note");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="capture-title">
      <form
        className="grid gap-3 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          void onSubmit(kind, title, body)
            .then(() => {
              setTitle("");
              setBody("");
              onClose();
            })
            .catch((reason: unknown) => setError(messageOf(reason)))
            .finally(() => setBusy(false));
        }}
      >
        <h2 id="capture-title" className="font-serif text-3xl tracking-[-0.03em]">Capture</h2>
        <p className="text-sm text-[var(--muted)]">Saved at the center of the current view.</p>
        <fieldset className="flex gap-4">
          <legend className="sr-only">Type</legend>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="capture-kind" checked={kind === "note"} onChange={() => setKind("note")} />Note</label>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="capture-kind" checked={kind === "link"} onChange={() => setKind("link")} />Link</label>
        </fieldset>
        <label htmlFor="capture-title-field" className="text-sm">Title</label>
        <input id="capture-title-field" className="field" value={title} onChange={(event) => setTitle(event.target.value)} required />
        <label htmlFor="capture-body" className="text-sm">{kind === "note" ? "Note" : "Address"}</label>
        {kind === "note" ? (
          <textarea id="capture-body" className="field" value={body} onChange={(event) => setBody(event.target.value)} />
        ) : (
          <input id="capture-body" className="field" type="url" required value={body} onChange={(event) => setBody(event.target.value)} placeholder="https://" />
        )}
        {error ? <p role="alert" className="text-sm text-[var(--pale-red-ink)]">{error}</p> : null}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </dialog>
  );
}

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const rows: Array<[string, string]> = [
    ["Search", "⌘ F"],
    ["Capture", "⌘ N"],
    ["Undo", "⌘ Z"],
    ["Redo", "⇧ ⌘ Z"],
    ["Nudge", "Arrows"],
    ["Remove placement", "Delete"],
    ["Fit", "0"],
  ];
  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="shortcut-title">
      <div className="p-6">
        <h2 id="shortcut-title" className="font-serif text-3xl tracking-[-0.03em]">Shortcuts</h2>
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {rows.map(([action, keys]) => (
            <li key={action} className="flex items-center justify-between py-2">
              <span>{action}</span>
              <Kbd>{keys}</Kbd>
            </li>
          ))}
        </ul>
        <Button className="mt-4" variant="secondary" onClick={onClose}>Close</Button>
      </div>
    </dialog>
  );
}
