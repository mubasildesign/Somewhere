import { useEffect, useState } from "react";
import { Button, Kbd } from "../components/ui";
import { importWorld, listWorlds, storageInfo, StoreError } from "../domain/api";
import { buildStress } from "../domain/templates";
import { createWorld } from "../domain/api";
import type { Manifest, StorageInfo, WorldSummary } from "../domain/types";

type ThemeMode = "system" | "light" | "dark";

export function readTheme(): ThemeMode {
  const stored = localStorage.getItem("somewhere.theme");
  if (stored === "light" || stored === "dark" || stored === "system") return stored;
  return "system";
}

export function applyTheme(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

const SHORTCUTS: Array<[string, string]> = [
  ["Search", "⌘ F"],
  ["Capture", "⌘ N"],
  ["Undo", "⌘ Z"],
  ["Redo", "⇧ ⌘ Z"],
  ["Nudge selection", "Arrow keys"],
  ["Move faster", "Shift + arrows"],
  ["Remove placement", "Delete"],
  ["Pan", "Space + drag, or trackpad scroll"],
  ["Zoom", "Pinch, or ⌘ + scroll"],
  ["Fit the desk", "0"],
];

export function Settings({ onOpen }: { onOpen: (id: string) => void }) {
  const [mode, setMode] = useState<ThemeMode>(readTheme);
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    applyTheme(mode);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(readTheme());
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [mode]);

  useEffect(() => {
    void storageInfo().then(setInfo).catch(() => setInfo(null));
    void listWorlds().then(setWorlds).catch(() => setWorlds([]));
  }, []);

  function chooseTheme(next: ThemeMode) {
    localStorage.setItem("somewhere.theme", next);
    setMode(next);
    applyTheme(next);
  }

  async function stress() {
    setBusy(true);
    setError(null);
    try {
      const id = await createWorld(buildStress(1000));
      onOpen(id);
    } catch (reason) {
      setError(reason instanceof StoreError ? reason.message : "The benchmark desk could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function onImport(file: File) {
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const manifest = JSON.parse(text) as Manifest;
      const id = await importWorld(manifest);
      setMessage(`Imported ${manifest.name}.`);
      onOpen(id);
    } catch (reason) {
      setError(reason instanceof StoreError ? reason.message : "That file could not be imported. The current desks were left unchanged.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16 md:px-10 md:py-24">
      <h1 className="font-serif text-5xl leading-[1.05] tracking-[-0.03em]">Settings</h1>
      <p className="mt-4 text-[var(--muted)]">Somewhere stores desks on this computer. It does not send file paths or note text anywhere.</p>

      <fieldset className="mt-12">
        <legend className="text-sm font-medium">Appearance</legend>
        <div className="mt-3 grid gap-2">
          {[
            ["system", "System"],
            ["light", "Warm light"],
            ["dark", "Charcoal"],
          ].map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-3 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-3">
              <input
                type="radio"
                name="theme"
                value={value}
                checked={mode === value}
                onChange={() => chooseTheme(value as ThemeMode)}
              />
              {label}
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm text-[var(--muted)]">Motion follows the system setting for reduced motion.</p>
      </fieldset>

      <section className="mt-12 border-t border-[var(--line)] pt-8">
        <h2 className="font-serif text-3xl tracking-[-0.03em]">Storage</h2>
        <p className="mt-3 text-[var(--muted)]">
          {info?.engine === "sqlite"
            ? "SQLite, on this Mac or PC."
            : "Browser preview. The desktop window uses SQLite instead of this browser store."}
        </p>
        {info?.path ? <p className="mt-2 break-all font-mono text-sm">{info.path}</p> : null}
      </section>

      <section className="mt-12 border-t border-[var(--line)] pt-8">
        <h2 className="font-serif text-3xl tracking-[-0.03em]">Import a desk</h2>
        <p className="mt-3 text-sm text-[var(--muted)]">JSON exports are read locally. A bad file is rejected and does not change existing desks.</p>
        <label className="mt-4 flex min-h-11 w-fit cursor-pointer items-center rounded-[6px] border border-[var(--line)] bg-[var(--surface)] px-4">
          Choose export
          <input
            className="sr-only"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onImport(file);
              event.target.value = "";
            }}
          />
        </label>
        {worlds.length > 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">Export from inside a desk, using the download control in the side panel.</p>
        ) : null}
      </section>

      <section className="mt-12 border-t border-[var(--line)] pt-8">
        <h2 className="font-serif text-3xl tracking-[-0.03em]">Shortcuts</h2>
        <ul className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {SHORTCUTS.map(([action, keys]) => (
            <li key={action} className="flex items-center justify-between gap-4 py-3">
              <span>{action}</span>
              <Kbd>{keys}</Kbd>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12 border-t border-[var(--line)] pt-8">
        <h2 className="font-serif text-3xl tracking-[-0.03em]">Benchmark field</h2>
        <p className="mt-3 text-[var(--muted)]">Places 1,000 synthetic notes so you can pan and zoom a crowded desk. They are not your files.</p>
        <Button className="mt-4" disabled={busy} onClick={() => void stress()}>
          {busy ? "Creating…" : "Create 1,000 markers"}
        </Button>
      </section>
      {message ? <p className="mt-6" role="status">{message}</p> : null}
      {error ? <p className="mt-6 text-[var(--pale-red-ink)]" role="alert">{error}</p> : null}
    </div>
  );
}
