# First slice

Done in this build:

- Tauri, React, TypeScript, and Rust scaffold
- SQLite schema for worlds, zones, objects, file references, placements, cameras, and undo events
- Rollback, undo, lock, search, and missing-file tests
- Welcome, desk list, canvas, inspector, search, capture, recovery, settings
- References only: drop or pick a file, open it, reveal it, remove the card without deleting the file
- Export and import of a world JSON manifest
- Keyboard list, arrow nudge, undo, and fit

Not in this slice:

- Packaged installers and code signing
- Windows verification
- File watching, bookmarks, thumbnails, tags, reminders, portals
- Full-text search beyond SQL `LIKE`
- The 60 fps measurement on the 1,000-card world (the world can be created from Settings)
