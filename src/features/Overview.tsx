import { useEffect, useState } from "react";
import { Icon } from "../components/icons";
import { Badge, Button, ConfirmDialog } from "../components/ui";
import { archiveWorld, deleteWorld, duplicateWorld, listWorlds, StoreError } from "../domain/api";
import type { WorldSummary } from "../domain/types";

export function Overview({ onOpen }: { onOpen: (id: string) => void }) {
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WorldSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);

  async function reload() {
    setWorlds(await listWorlds());
  }

  useEffect(() => {
    let cancel = false;
    listWorlds()
      .then((items) => {
        if (!cancel) setWorlds(items);
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof StoreError ? reason.message : "The desks could not be read.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  const active = worlds?.filter((world) => !world.archivedAt) ?? [];
  const archived = worlds?.filter((world) => world.archivedAt) ?? [];

  async function confirmDelete() {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteWorld(pendingDelete.id);
      setPendingDelete(null);
      await reload();
    } catch (reason) {
      setError(reason instanceof StoreError ? reason.message : "The desk could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-16 md:px-10 md:py-24">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="font-serif text-5xl leading-[1.05] tracking-[-0.03em] md:text-6xl">Desks</h1>
          <p className="mt-4 max-w-xl text-[var(--muted)]">Each desk keeps its own rooms, cards, and camera.</p>
        </div>
        <Button onClick={() => { window.location.hash = "#/welcome"; }}>New desk</Button>
      </div>
      {error ? <p role="alert" className="mt-6 text-[var(--pale-red-ink)]">{error}</p> : null}
      {worlds === null ? (
        <div aria-busy="true" className="mt-12 grid gap-4 md:grid-cols-2">
          <div className="h-48 rounded-[12px] border border-[var(--line)] bg-[var(--surface)]" />
          <div className="h-48 rounded-[12px] border border-[var(--line)] bg-[var(--surface)]" />
        </div>
      ) : active.length === 0 ? (
        <div className="mt-16 max-w-xl rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-8">
          <h2 className="font-serif text-3xl tracking-[-0.03em]">No desk yet</h2>
          <p className="mt-3 text-[var(--muted)]">Open a blank desk, or walk through the Lisbon sample and delete it later.</p>
          <Button className="mt-6" onClick={() => { window.location.hash = "#/welcome"; }}>Choose a desk</Button>
        </div>
      ) : (
        <div className="mt-12 grid grid-flow-dense grid-cols-1 gap-4 md:grid-cols-2">
          {active.map((world, index) => (
            <WorldCard
              key={world.id}
              world={world}
              wide={active.length % 2 === 1 && index === 0}
              onOpen={onOpen}
              onDuplicate={async () => {
                const id = await duplicateWorld(world.id);
                onOpen(id);
              }}
              onArchive={async () => {
                await archiveWorld(world.id, true);
                await reload();
              }}
              onDelete={() => setPendingDelete(world)}
            />
          ))}
        </div>
      )}
      {archived.length > 0 ? (
        <div className="mt-16 border-t border-[var(--line)]">
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3 py-4 text-left"
            aria-expanded={archivedOpen}
            onClick={() => setArchivedOpen((value) => !value)}
          >
            <Icon name={archivedOpen ? "minus" : "plus"} />
            Archived
          </button>
          {archivedOpen
            ? archived.map((world) => (
                <div key={world.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-4">
                  <div>
                    <p className="font-medium">{world.name}</p>
                    <p className="text-sm text-[var(--muted)]">{world.placementCount} placements</p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => onOpen(world.id)}>Open</Button>
                    <Button
                      variant="quiet"
                      onClick={() => {
                        void archiveWorld(world.id, false).then(reload);
                      }}
                    >
                      Restore
                    </Button>
                  </div>
                </div>
              ))
            : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this desk?"
        body="Placements on this desk are removed. Files on disk are not. This cannot be undone."
        confirmLabel="Delete desk"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}

function WorldCard({
  world,
  wide,
  onOpen,
  onDuplicate,
  onArchive,
  onDelete,
}: {
  world: WorldSummary;
  wide: boolean;
  onOpen: (id: string) => void;
  onDuplicate: () => Promise<void>;
  onArchive: () => Promise<void>;
  onDelete: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <article className={`flex flex-col justify-between rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-6 transition-shadow duration-200 hover:shadow-[var(--shadow)] md:p-8 ${wide ? "md:col-span-2" : ""}`}>
      <a href={`#/world/${world.id}`} className="block rounded-[6px]" onClick={(event) => { event.preventDefault(); onOpen(world.id); }}>
        <h2 className="font-serif text-4xl leading-[1.1] tracking-[-0.03em]">{world.name}</h2>
        <p className="mt-3 text-[var(--muted)]">
          {world.placementCount} placements · {world.zoneCount} rooms
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {world.zones.map((zone) => (
            <span key={zone.label} className="rounded-[8px] border border-[var(--line)] px-2 py-1 text-sm">{zone.label}</span>
          ))}
          {world.missingCount > 0 ? <Badge tone="red">{world.missingCount} missing</Badge> : null}
        </div>
      </a>
      <div className="mt-8 flex flex-wrap gap-2">
        <Button onClick={() => onOpen(world.id)}>Open</Button>
        <Button variant="secondary" onClick={() => void onDuplicate().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not duplicate."))}>Duplicate</Button>
        <Button variant="quiet" onClick={() => void onArchive().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not archive."))}>Archive</Button>
        <Button variant="danger" onClick={onDelete}>Delete</Button>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-[var(--pale-red-ink)]">{error}</p> : null}
    </article>
  );
}
