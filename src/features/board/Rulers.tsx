import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { BoardEngine } from "./scene";

export type Guides = { x: number[]; y: number[] };

const RULER = 20;
const RULER_LEFT = 36;

function niceStep(span: number, pixels: number) {
  const raw = span / Math.max(pixels / 72, 1);
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const scaled = raw / power;
  const nice = scaled < 1.5 ? 1 : scaled < 3.5 ? 2 : scaled < 7.5 ? 5 : 10;
  return nice * power;
}

function unique(values: number[]) {
  return [...new Set(values.map((value) => Math.round(value)))].sort((a, b) => a - b);
}

export function Rulers({
  engineRef,
  guides,
  onGuides,
}: {
  engineRef: RefObject<BoardEngine | null>;
  guides: Guides;
  onGuides: (next: Guides) => void;
}) {
  const [, setFrame] = useState(0);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<{ axis: "x" | "y"; value: number; index: number | null } | null>(null);
  const guidesRef = useRef(guides);
  const draftRef = useRef(draft);
  const onGuidesRef = useRef(onGuides);
  guidesRef.current = guides;
  draftRef.current = draft;
  onGuidesRef.current = onGuides;

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      setFrame((value) => value + 1);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const move = (event: PointerEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const point = engine.ground(event.clientX, event.clientY);
      setPointer(point);
      const current = draftRef.current;
      if (!current || !point) return;
      const next = { ...current, value: current.axis === "x" ? point.x : point.y };
      draftRef.current = next;
      setDraft(next);
    };
    const up = (event: PointerEvent) => {
      const current = draftRef.current;
      if (!current) return;
      const engine = engineRef.current;
      const canvas = engine?.canvas.getBoundingClientRect();
      const overRuler = canvas
        ? current.axis === "x"
          ? event.clientX <= canvas.left + RULER_LEFT
          : event.clientY <= canvas.top + RULER
        : false;
      const next = { x: [...guidesRef.current.x], y: [...guidesRef.current.y] };
      if (current.index !== null) next[current.axis].splice(current.index, 1);
      if (!overRuler) next[current.axis].push(current.value);
      onGuidesRef.current({ x: unique(next.x), y: unique(next.y) });
      setDraft(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [engineRef]);

  const engine = engineRef.current;
  const rect = engine?.canvas.getBoundingClientRect();
  if (!engine || !rect) {
    return <div data-tour="rulers" className="pointer-events-none absolute inset-0 z-[15]" />;
  }

  const left = engine.ground(rect.left + RULER_LEFT, rect.top + rect.height / 2);
  const right = engine.ground(rect.right - 1, rect.top + rect.height / 2);
  const top = engine.ground(rect.left + rect.width / 2, rect.top + RULER);
  const bottom = engine.ground(rect.left + rect.width / 2, rect.bottom - 1);
  const minX = Math.min(left?.x ?? 0, right?.x ?? 0);
  const maxX = Math.max(left?.x ?? 0, right?.x ?? 0);
  const minY = Math.min(top?.y ?? 0, bottom?.y ?? 0);
  const maxY = Math.max(top?.y ?? 0, bottom?.y ?? 0);
  const stepX = niceStep(maxX - minX, rect.width);
  const stepY = niceStep(maxY - minY, rect.height);
  const ticksX: number[] = [];
  const ticksY: number[] = [];
  for (let value = Math.ceil(minX / stepX) * stepX; value <= maxX; value += stepX) ticksX.push(value);
  for (let value = Math.ceil(minY / stepY) * stepY; value <= maxY; value += stepY) ticksY.push(value);

  const shownX = draft?.axis === "x" ? [...guides.x.filter((_, index) => index !== draft.index), draft.value] : guides.x;
  const shownY = draft?.axis === "y" ? [...guides.y.filter((_, index) => index !== draft.index), draft.value] : guides.y;

  function startGuide(axis: "x" | "y", event: ReactPointerEvent<HTMLDivElement>, index: number | null, value: number) {
    event.preventDefault();
    event.stopPropagation();
    const next = { axis, value, index };
    draftRef.current = next;
    setDraft(next);
  }

  return (
    <div data-tour="rulers" className="pointer-events-none absolute inset-0 z-[15]">
      <div className="absolute left-0 top-0 h-5 w-9 bg-[#f7f7f7]" />
      <div
        className="pointer-events-auto absolute left-9 right-0 top-0 h-5 cursor-row-resize bg-[#f7f7f7]"
        onPointerDown={(event) => {
          const point = engine.ground(event.clientX, event.clientY);
          if (point) startGuide("y", event, null, point.y);
        }}
      >
        {ticksX.map((value) => {
          const screen = engine.boardToScreen(value, 0);
          return (
            <span key={`x-${value}`} className={`absolute top-0 h-5 border-l pl-0.5 text-[9px] leading-5 ${value === 0 ? "border-[#1e1e1e] font-medium text-[#1e1e1e]" : "border-[#c8c8c8] text-[#6b6b6b]"}`} style={{ left: screen.x - RULER_LEFT }}>
              {Math.round(value)}
            </span>
          );
        })}
        {pointer ? (
          <span className="absolute top-0 h-5 w-px bg-[#0d99ff]" style={{ left: engine.boardToScreen(pointer.x, pointer.y).x - RULER_LEFT }} />
        ) : null}
      </div>
      <div
        className="pointer-events-auto absolute bottom-0 left-0 top-5 w-9 cursor-col-resize bg-[#f7f7f7]"
        onPointerDown={(event) => {
          const point = engine.ground(event.clientX, event.clientY);
          if (point) startGuide("x", event, null, point.x);
        }}
      >
        {ticksY.map((value) => {
          const screen = engine.boardToScreen(0, value);
          return (
            <span key={`y-${value}`} className={`absolute left-0 w-9 border-t pr-0.5 text-right text-[9px] leading-3 ${value === 0 ? "border-[#1e1e1e] font-medium text-[#1e1e1e]" : "border-[#c8c8c8] text-[#6b6b6b]"}`} style={{ top: screen.y - RULER }}>
              {Math.round(value)}
            </span>
          );
        })}
        {pointer ? (
          <span className="absolute left-0 h-px w-9 bg-[#0d99ff]" style={{ top: engine.boardToScreen(pointer.x, pointer.y).y - RULER }} />
        ) : null}
      </div>
      {shownX.map((value, index) => {
        const screen = engine.boardToScreen(value, 0);
        return (
          <div
            key={`guide-x-${value}-${index}`}
            className="pointer-events-auto absolute bottom-0 top-5 w-2 -translate-x-1/2 cursor-col-resize"
            style={{ left: screen.x }}
            onPointerDown={(event) => startGuide("x", event, guides.x.indexOf(value) >= 0 ? guides.x.indexOf(value) : null, value)}
            onDoubleClick={() => onGuides({ ...guides, x: guides.x.filter((item) => item !== value) })}
          >
            <span className="absolute inset-y-0 left-1/2 w-px bg-[#f24822]" />
          </div>
        );
      })}
      {shownY.map((value, index) => {
        const screen = engine.boardToScreen(0, value);
        return (
          <div
            key={`guide-y-${value}-${index}`}
            className="pointer-events-auto absolute left-9 right-0 h-2 -translate-y-1/2 cursor-row-resize"
            style={{ top: screen.y }}
            onPointerDown={(event) => startGuide("y", event, guides.y.indexOf(value) >= 0 ? guides.y.indexOf(value) : null, value)}
            onDoubleClick={() => onGuides({ ...guides, y: guides.y.filter((item) => item !== value) })}
          >
            <span className="absolute inset-x-0 top-1/2 h-px bg-[#f24822]" />
          </div>
        );
      })}
    </div>
  );
}
