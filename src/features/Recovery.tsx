import { useEffect, useState } from "react";
import { Button } from "../components/ui";
import { listMissing, pickFiles, refreshReferences, relinkReference, StoreError } from "../domain/api";
import type { SearchHit } from "../domain/types";

export function Recovery() {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function reload() {
    setHits(await listMissing());
  }

  useEffect(() => {
    void reload().catch((reason: unknown) => {
      setError(reason instanceof StoreError ? reason.message : "Missing files could not be listed.");
      setHits([]);
    });
  }, []);

  async function relink(hit: SearchHit) {
    setBusyId(hit.objectId);
    setError(null);
    try {
      const paths = await pickFiles();
      const path = paths[0];
      if (!path) return;
      await relinkReference(hit.objectId, path);
      await reload();
    } catch (reason) {
      setError(reason instanceof StoreError ? reason.message : "The file could not be relinked.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16 md:px-10 md:py-24">
      <h1 className="font-serif text-5xl leading-[1.05] tracking-[-0.03em]">Missing files</h1>
      <p className="mt-4 text-[var(--muted)]">
        A ghost keeps its place and its notes. Somewhere will not guess a new path. Choose the file yourself.
      </p>
      <Button
        className="mt-6"
        variant="secondary"
        disabled={checking}
        onClick={() => {
          setChecking(true);
          void refreshReferences()
            .then(() => reload())
            .catch((reason: unknown) => setError(reason instanceof StoreError ? reason.message : "The check did not finish."))
            .finally(() => setChecking(false));
        }}
      >
        {checking ? "Checking…" : "Check files again"}
      </Button>
      {error ? <p role="alert" className="mt-4 text-[var(--pale-red-ink)]">{error}</p> : null}
      {hits === null ? <p className="mt-8 text-[var(--muted)]">Looking up missing references…</p> : null}
      {hits && hits.length === 0 ? <p className="mt-8">No missing references.</p> : null}
      <ul className="mt-8 divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {hits?.map((hit) => (
          <li key={`${hit.objectId}-${hit.placementId ?? "none"}`} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium">{hit.title}</p>
              <p className="text-sm text-[var(--muted)]">
                {[hit.worldName, hit.zoneLabel, hit.fileName].filter(Boolean).join(" · ") || "Not placed"}
              </p>
            </div>
            <div className="flex gap-2">
              {hit.worldId && hit.placementId ? (
                <a className="inline-flex min-h-11 items-center px-3" href={`#/world/${hit.worldId}?focus=${hit.placementId}`}>
                  Show on desk
                </a>
              ) : null}
              <Button disabled={busyId === hit.objectId} onClick={() => void relink(hit)}>
                {busyId === hit.objectId ? "Relinking…" : "Relink"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
