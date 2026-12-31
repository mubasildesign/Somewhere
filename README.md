# Somewhere

Put something somewhere once. Find it again the way you remember it.

Somewhere is a local board for files that already live on your Mac. Drop a file onto the board and it stays there as a thumbnail. The original stays in Finder. Opening the thumbnail opens the real file. Removing it from the board never deletes it.

There is no account, no cloud copy, and no telemetry.

This repository is the release. The Mac app is inside it:

```
releases/Somewhere_0.1.0_aarch64.dmg
```

The rest of the folder is the source. The app is for Apple Silicon Macs. It is unsigned, so macOS asks before the first open.

## Open the app from this repository

1. Download this repository, or clone it.
2. Open `releases/Somewhere_0.1.0_aarch64.dmg`.
3. Drag **Somewhere** into **Applications**.
4. The first launch shows “Somewhere” is from an unidentified developer.
   - Control-click the app and choose **Open**, then **Open** again.
   - Or open **System Settings → Privacy & Security**, find the Somewhere message, and choose **Open Anyway**.

If macOS still blocks the DMG, run the app from source with the steps below. That path uses your own machine to build it, so Gatekeeper does not treat it as a downloaded app.

## Run it from source

You need a Mac, Node.js, Rust, and the Xcode Command Line Tools.

```bash
git clone <this-repository-url>
cd somewhere
npm install
npm run tauri dev
```

The Somewhere window is the app. `http://localhost:1420` is only the dev server. A normal browser tab at that address cannot read your files.

To typecheck and test:

```bash
npm run check
cargo test --manifest-path src-tauri/Cargo.toml
```

To build another unsigned DMG:

```bash
npm run tauri build
```

The new DMG is written to `src-tauri/target/release/bundle/dmg/`.

## Use it

- An empty board shows **Add files…**. You can also drag files from Finder.
- Files appear as Finder-style thumbnails, with the name underneath. New files land in the center of the view.
- Click to select. Drag to move. Drag a corner to make a file larger or smaller. The picture keeps its shape.
- Double-click a thumbnail to open the original. **Reveal in Finder** shows where it lives.
- **Remove from board** takes the thumbnail off. The file stays on disk. Undo puts the thumbnail back.
- Layers lists what is on the board. **Find on board** (`⌘F`) searches this board.
- The board stays flat. Rulers show the position. Drag from a ruler to leave a guide. Double-click a guide to remove it.
- **Fit board** frames everything.
- A section is a group. Once a file is inside it, dragging the section moves those files with it.

## What stays on your Mac

On macOS the board is stored at:

```
~/Library/Application Support/app.somewhere.desktop/somewhere.sqlite
```

Somewhere stores the path of each file, not a copy. If a file is renamed in the same folder and exactly one file still matches, the thumbnail follows it. Otherwise the thumbnail stays and you can use **Locate file…**.

## What this build does not do

- It has been run on macOS. Other systems are untested.
- There is no signed, notarized download yet. macOS will block an unsigned DMG.
- Search is a simple name and path match, not a full-text index.
- The browser preview is not the app.

More detail is in `docs/limitations.md`.
