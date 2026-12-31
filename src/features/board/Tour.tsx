import { useEffect, useState } from "react";

export const TOUR_KEY = "somewhere.tour.v3";

const STEPS = [
  {
    target: "layers",
    title: "Everything on the board",
    body: "Layers lists what you placed. Double-click a name to rename the board label.",
  },
  {
    target: "add",
    title: "Add a file",
    body: "It lands as a thumbnail. Somewhere keeps a shortcut, not a copy.",
  },
  {
    target: "canvas",
    title: "The board starts flat",
    body: "Double-click a thumbnail to open the real file. Drag a corner to resize it without stretching. Remove from board leaves the original in Finder.",
  },
  {
    target: "rulers",
    title: "Rulers mark the place",
    body: "The rulers show where things sit. Drag from a ruler to leave a guide. A section moves with the files inside it.",
  },
] as const;

function placeTip(box: { top: number; left: number; width: number; height: number }) {
  const tipW = 260;
  const tipH = 160;
  if (box.top > window.innerHeight * 0.55) {
    return { top: Math.max(16, box.top - tipH - 12), left: Math.min(Math.max(16, box.left), window.innerWidth - tipW - 16) };
  }
  const besidePanel = box.left < 280;
  const left = besidePanel ? 268 : Math.max(16, window.innerWidth - tipW - 24);
  const top = besidePanel ? Math.min(Math.max(16, box.top), window.innerHeight - tipH - 16) : 24;
  return { top, left };
}

export function Tour({ step, onNext, onBack, onSkip }: { step: number; onNext: () => void; onBack: () => void; onSkip: () => void }) {
  const current = STEPS[step] ?? STEPS[0];
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  useEffect(() => {
    const measure = () => {
      const node = document.querySelector(`[data-tour="${current.target}"]`);
      if (!(node instanceof HTMLElement)) {
        setBox(null);
        return;
      }
      const rect = node.getBoundingClientRect();
      setBox({ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 });
    };
    measure();
    const timer = window.setInterval(measure, 400);
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [current.target]);

  const tipStyle = box ? placeTip(box) : { top: 24, left: 280 };

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {box ? (
        <div
          className="absolute rounded-xl"
          style={{
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            boxShadow: "0 0 0 9999px rgba(18, 18, 18, 0.55)",
          }}
        />
      ) : null}
      <div className="pointer-events-auto absolute w-[260px] rounded-lg border border-[#e6e6e6] bg-white p-3 shadow-sm" style={tipStyle}>
        <p className="text-[13px] font-medium">{current.title}</p>
        <p className="mt-1 text-[12px] leading-5 text-[#4a4a4a]">{current.body}</p>
        <div className="mt-3 flex items-center justify-between">
          <button type="button" className="text-[12px] text-[#6b6b6b]" onClick={onSkip}>
            Skip
          </button>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8a8a8a]">{step + 1} / {STEPS.length}</span>
            {step > 0 ? (
              <button type="button" className="h-8 rounded-md px-2 text-[12px] text-[#1e1e1e]" onClick={onBack}>
                Back
              </button>
            ) : null}
            <button type="button" className="h-8 rounded-md bg-[#0d99ff] px-3 text-[12px] font-medium text-white" onClick={onNext}>
              {step === STEPS.length - 1 ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const TOUR_STEPS = STEPS.length;
