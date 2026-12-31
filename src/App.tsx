import { useEffect, useState } from "react";
import { ToastHost } from "./components/toast";
import { activeWorld, createWorld, listWorlds, setActiveWorld, StoreError } from "./domain/api";
import { Board } from "./features/board/Board";

const CANVAS_KEY = "somewhere.canvasId";

export default function App() {
  const [worldId, setWorldId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    void (async () => {
      try {
        const worlds = await listWorlds();
        const live = worlds.filter((world) => !world.archivedAt && world.name !== "Lisbon, March");
        const stored = await activeWorld();
        const remembered = localStorage.getItem(CANVAS_KEY);
        const saved =
          live.find((world) => world.id === stored) ??
          live.find((world) => world.id === remembered) ??
          (live.length === 1 ? live[0] : undefined) ??
          [...live].sort((a, b) => b.placementCount - a.placementCount).find((world) => world.placementCount > 0);
        const id =
          saved?.id ??
          (await createWorld({
            name: "Canvas",
            camera: { x: 0, y: 0, zoom: 1.15 },
            zones: [],
            objects: [],
            placements: [],
          }));
        await setActiveWorld(id);
        localStorage.setItem(CANVAS_KEY, id);
        if (!stop) setWorldId(id);
      } catch (reason) {
        if (!stop) setError(reason instanceof StoreError ? reason.message : "The canvas could not open.");
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  if (error) {
    return (
      <div className="fixed inset-0 grid place-items-center bg-white px-6 text-center text-sm text-[#9F2F2D]">
        <p role="alert">{error}</p>
      </div>
    );
  }

  if (!worldId) return <div className="fixed inset-0 bg-white" />;

  return (
    <>
      <Board worldId={worldId} />
      <ToastHost />
    </>
  );
}
