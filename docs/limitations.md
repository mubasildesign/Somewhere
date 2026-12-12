# Limitations

- macOS is the only platform this build has been run on.
- There is no file watcher. A renamed or moved file stays missing until you relink it. The app does not guess a new path.
- Checking a reference calls `stat` on the stored path. A dead network volume can stall that check.
- Search is `LIKE` over titles, paths, and note text. It is not FTS5.
- Undo covers moves, new items, removals, and item renames. Section renames, rotation, and relink are not undo steps.
- Removing a shortcut never deletes the file on disk.
- Thumbnails on macOS use Quick Look (`qlmanage`) and are cached beside the database. Other platforms do not generate them yet.
- The browser preview at the Vite URL cannot read the disk. It keeps a separate `localStorage` copy.
- Dev content security policy is unset so the Vite client can connect.
- No telemetry, no account, no cloud copy.
