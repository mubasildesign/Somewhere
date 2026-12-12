# ADR 0001: Tauri, SQLite, and a DOM canvas

## Status

Accepted for the first local slice.

## Decision

Somewhere is a local desktop app. The shell is Tauri 2 (Rust) with a React 19 and TypeScript interface built by Vite. The database is SQLite through rusqlite with the bundled SQLite library. The first canvas is a DOM viewport with culling, not PixiJS.

## Why

- The product must run without an account, a network, or a subscription. A desktop webview plus a file database keeps the library on the machine.
- Tauri 2 is the recommended shell in the product plan. Electron is not a second runtime.
- SQLite gives transactional writes, foreign keys, and a single file that survives a restart. WAL is on for the on-disk database.
- The accessible list and the cards have to share one placement model. A DOM canvas makes keyboard placement, focus, and the list the same data. Pixi stays a later option if a measured 1,000-card world cannot hold a steady frame rate.
- A browser opened against the Vite server has no filesystem. That preview uses `localStorage` only when Tauri internals are absent. The desktop window never writes that store.

## Consequences

- File references store a path plus size and modification time. Import does not copy or move the source.
- Missing files stay visible and are never relinked automatically.
- Windows behavior is untested on this machine.
