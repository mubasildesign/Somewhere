# Limitations

- macOS is the only platform this build has been run on.
- There is no continuous file watcher. On launch, window focus, and before opening, Somewhere checks each reference. A rename in the same folder is followed only when size and modification time match exactly one file. If two files could match, the old reference stays and you choose with **Locate file…**.
- Checking a reference calls `stat` on the stored path. A dead network volume can stall that check.
- Search is `LIKE` over titles, paths, and note text. It is not FTS5.
- Undo covers moves, resizes, new items, removals, item renames, section renames, rotation, relink, and moving a section with its contents.
- Removing a shortcut never deletes the file on disk.
- Thumbnails on macOS use Quick Look (`qlmanage`) and are cached beside the database. Other platforms do not generate them yet.
- The browser preview at the Vite URL cannot read the disk. It keeps a separate `localStorage` copy.
- Dev content security policy is unset so the Vite client can connect.
- No telemetry, no account, no cloud copy.
- The included DMG is unsigned. macOS asks for confirmation on the first open. Control-click the app and choose Open, or allow it from Privacy & Security. Building from source avoids that prompt.
- File thumbnails keep their aspect ratio when resized. The board is a flat top-down canvas.
