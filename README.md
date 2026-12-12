# Somewhere

Put something somewhere once. Find it again the way you remember it.

Somewhere is a local canvas for files that already live on your Mac. You drop a file onto a white board, and the app keeps a shortcut in that spot. The original stays in Finder. Opening it from the canvas launches the real file. Taking it off the canvas never deletes it.

It is one board, not a library of desks. Sections group things the way a frame groups layers in Figma. Furniture and your own 3D files sit on the same floor as the shortcuts, so a passport PDF can live on a desk you will recognize later.

## What you can place

| Thing | What it is |
| --- | --- |
| File | A shortcut to a file, folder, or app on this Mac. Photos, documents, and videos show a thumbnail. |
| Sticker | A flat photo, laid on the board like a sticker. |
| Section | A named shape. Files and objects whose centers sit inside it are grouped under that name in Layers. |
| Desk, table, cupboard, shelf, chair, lamp, plant, monitor | Simple 3D pieces built in the app. |
| 3D file | A `.glb` or `.gltf` you already have. Somewhere stores the path, not a copy. |

Double-click a file on the canvas, or use the open icon on its layer, to open it. Double-click a layer name to rename it. Dragging a section moves the things inside it.

## The board

The window is the canvas.

- **Somewhere** sits at the top of the left panel, above **Layers**.
- **Move** drags things on the floor. **Hand** slides the board. **Look** tilts the view and stops before it flips under the floor.
- The icon bar along the bottom adds files, stickers, sections, furniture, and your own 3D files. Color dots change the canvas. Undo and redo sit at the end.
- Scroll to slide. Pinch or hold Command and scroll to zoom. Right-drag also tilts, within the same stop.
- A short guide appears the first time. **Got it** dismisses it.

Objects move on the floor only. Tilt is the camera, and it is clamped so the board cannot be spun edge-on or upside down.

## How it works

```
┌─────────────────────────────────────────────┐
│  React canvas (Three.js)                   │
│  layers, toolbar, drag, open, rename       │
└──────────────────┬──────────────────────────┘
                   │ Tauri commands
┌──────────────────▼──────────────────────────┐
│  Rust                                      │
│  validate, transactions, undo, thumbnails  │
└──────────────────┬──────────────────────────┘
                   │
┌──────────────────▼──────────────────────────┐
│  SQLite   somewhere.sqlite                 │
│  one file in Application Support           │
└─────────────────────────────────────────────┘
```

The desktop window is the app. SQLite is the only store there. A browser opened at the Vite URL is a preview: it uses `localStorage` and cannot read your disk.

A file on the canvas is a reference. The database stores the absolute path, the file size, and the modification time. Import does not copy or move the source. If the file is later renamed or deleted, the shortcut stays and is marked missing. Somewhere does not guess a new path.

On macOS, thumbnails for documents and videos come from Quick Look (`qlmanage`) and are cached next to the database. Images are shown directly. Folders, notes, and links are drawn as labeled cards.

Opening a file uses the system opener, scoped to your home folder, common library folders, `/Applications`, and mounted volumes. Apps ask before they launch.

## Architecture

| Layer | Where | Role |
| --- | --- | --- |
| Canvas | `src/features/board/` | Three.js scene, picking, camera, stickers, furniture, sections |
| Shell UI | `src/App.tsx`, `src/features/board/Board.tsx` | One canvas, layers, toolbar, guide |
| Domain | `src/domain/` | Types, command wrappers, the browser-only preview store |
| Commands | `src-tauri/src/lib.rs` | The IPC surface the canvas calls |
| Storage | `src-tauri/src/db.rs` | Schema, validation, undo, import, thumbnails |
| Window | `src-tauri/tauri.conf.json` | Identifier `app.somewhere.desktop`, asset protocol for local images |

Coordinates are stored in board pixels. One hundred pixels is one unit in the 3D scene. The camera target, zoom, and tilt are remembered. Tilt itself is kept in local preferences; the database camera stores the center and zoom.

Sections are zones: a rectangle with a name and a color. A placement belongs to the smallest section that contains its center. Furniture is a mesh built from boxes, not a downloaded model. A sticker is a flat plane. A `.glb` is loaded from the asset protocol and scaled to its footprint.

Undo covers moves, new items, removals, and renames of items. Renaming a section, rotating a piece, and relinking a missing file are not undo steps.

## Data

On macOS the database is:

```
~/Library/Application Support/app.somewhere.desktop/somewhere.sqlite
```

Thumbnails are cached in a `thumbs` folder beside that file. Deleting a placement removes the shortcut from the board. It does not delete the file on disk.

## Run it

You need Node, Rust, and the Tauri system dependencies for your OS.

```bash
npm install
npm run tauri dev
```

The Vite dev server is `http://localhost:1420`. `npm run check` typechecks the interface. `cargo test` in `src-tauri` runs the database tests.

A release build:

```bash
npm run tauri build
```

The app icon is generated from `src-tauri/icons/source-1024.png`:

```bash
npx tauri icon src-tauri/icons/source-1024.png --output src-tauri/icons
```

## What this build does not do

- It has been run on macOS. Windows is untested.
- It does not watch the filesystem. A moved file stays missing until you relink it.
- Search is SQL `LIKE`, not full-text search.
- There is no account, no cloud copy, and no telemetry.
- The browser preview is not the app. It cannot open files from disk.

More detail is in `docs/limitations.md`. The first architecture note is `docs/adr/0001-local-shell.md`. The world view has since moved from a DOM board to the Three.js canvas described above.
