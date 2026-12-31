import type { ReactNode } from "react";

export function LayersPanel({
  children,
  search,
  onReplay,
}: {
  children: ReactNode;
  search?: ReactNode;
  onReplay: () => void;
}) {
  return (
    <aside data-tour="layers" className="absolute left-11 top-8 z-10 flex max-h-[calc(100%-48px)] w-[240px] flex-col overflow-hidden rounded-xl bg-[#1c1c1e] text-[#f2f2f2] shadow-[0_12px_40px_rgba(0,0,0,0.28)]">
      <div className="flex h-12 items-center gap-2 px-3">
        <SomewhereMark />
        <span className="font-serif text-[22px] leading-none tracking-[-0.03em] text-[#f6f1e8]">Somewhere</span>
      </div>
      <div className="px-3 pb-1 text-[11px] font-medium text-[#8e8e93]">Layers</div>
      {search}
      <div className="min-h-0 flex-1 overflow-auto pb-2">{children}</div>
      <button type="button" className="mx-2 mb-2 h-8 rounded-md px-2 text-left text-[12px] text-[#8e8e93] hover:bg-white/10 hover:text-[#f2f2f2]" onClick={onReplay}>
        Show tips
      </button>
    </aside>
  );
}

function SomewhereMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
      <rect width="22" height="22" rx="5" fill="#F6F1E8" />
      <rect x="4.6" y="6.2" width="7.2" height="8.2" rx="0.8" fill="#FFFFFF" />
      <rect x="5.4" y="7" width="5.6" height="3.4" rx="0.4" fill="#1F6C9F" />
      <rect x="5.4" y="11" width="4.4" height="0.7" rx="0.3" fill="#1C1B19" />
      <rect x="12.4" y="8.4" width="5.2" height="6.2" rx="0.8" fill="#E6EEF8" />
      <circle cx="15" cy="11.2" r="1.3" fill="#1F6C9F" />
    </svg>
  );
}
