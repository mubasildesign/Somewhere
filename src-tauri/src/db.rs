use crate::error::CommandError;
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;
use uuid::Uuid;

pub struct Db {
    pub conn: std::sync::Mutex<Connection>,
    pub path: String,
}

const CARD_W: f64 = 200.0;
const CARD_H: f64 = 240.0;
const COLORS: &[&str] = &["bone", "blue", "green", "yellow", "red"];
const ICONS: &[&str] = &[
    "desk", "book", "shield", "bag", "seminar", "pencil", "image", "stack", "ticket", "bed",
    "notebook", "note", "square",
];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub engine: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZonePreview {
    pub label: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldSummary {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub archived_at: Option<String>,
    pub placement_count: i64,
    pub zone_count: i64,
    pub missing_count: i64,
    pub zones: Vec<ZonePreview>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldHeader {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub archived_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoneDto {
    pub id: String,
    pub world_id: String,
    pub parent_id: Option<String>,
    pub label: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub color: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectDto {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub notes: String,
    pub url: Option<String>,
    pub path: Option<String>,
    pub file_name: Option<String>,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
    pub prop: Option<String>,
    pub rotation: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlacementDto {
    pub id: String,
    pub object_id: String,
    pub world_id: String,
    pub zone_id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z: i64,
    pub locked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraDto {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldGraph {
    pub world: WorldHeader,
    pub zones: Vec<ZoneDto>,
    pub objects: Vec<ObjectDto>,
    pub placements: Vec<PlacementDto>,
    pub camera: CameraDto,
    pub can_undo: bool,
    pub can_redo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewZone {
    pub id: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    pub label: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub color: String,
    pub icon: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewObject {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub notes: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub prop: Option<String>,
    #[serde(default)]
    pub rotation: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewPlacement {
    pub id: String,
    pub object_id: String,
    #[serde(default)]
    pub zone_id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z: i64,
    pub locked: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewWorld {
    pub name: String,
    pub camera: CameraDto,
    pub zones: Vec<NewZone>,
    pub objects: Vec<NewObject>,
    pub placements: Vec<NewPlacement>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub name: String,
    pub camera: CameraDto,
    pub zones: Vec<NewZone>,
    pub objects: Vec<NewObject>,
    pub placements: Vec<NewPlacement>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlacementMove {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z: i64,
    #[serde(default)]
    pub zone_id: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub object_id: String,
    pub placement_id: Option<String>,
    pub world_id: Option<String>,
    pub world_name: Option<String>,
    pub zone_label: Option<String>,
    pub title: String,
    pub kind: String,
    pub status: String,
    pub file_name: Option<String>,
    pub path: Option<String>,
    pub snippet: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPlan {
    pub action: String,
    pub target: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Geom {
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    z: i64,
    zone_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ObjectText {
    title: String,
    notes: String,
    url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredObject {
    id: String,
    kind: String,
    title: String,
    notes: String,
    url: Option<String>,
    created_at: String,
    updated_at: String,
    #[serde(default)]
    prop: Option<String>,
    #[serde(default)]
    rotation: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredRef {
    object_id: String,
    path: String,
    platform: String,
    identity_hint: Option<String>,
    status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Hist {
    #[serde(rename = "move")]
    Move { before: Vec<Geom>, after: Vec<Geom> },
    Create {
        objects: Vec<StoredObject>,
        refs: Vec<StoredRef>,
        placements: Vec<PlacementDto>,
    },
    Remove { placements: Vec<PlacementDto> },
    Edit {
        object_id: String,
        before: ObjectText,
        after: ObjectText,
    },
    Lock { id: String, before: bool, after: bool },
    Turn { object_id: String, before: f64, after: f64 },
    ZoneName { zone_id: String, before: String, after: String },
    Relink {
        object_id: String,
        before_path: String,
        after_path: String,
        before_kind: String,
        after_kind: String,
        before_hint: Option<String>,
        after_hint: Option<String>,
    },
    SectionMove {
        zone_id: String,
        before_x: f64,
        before_y: f64,
        after_x: f64,
        after_y: f64,
        before: Vec<Geom>,
        after: Vec<Geom>,
    },
}

fn app(code: &str, message: &str, retryable: bool) -> CommandError {
    CommandError::new(code, message, retryable)
}

fn sql_err(err: rusqlite::Error) -> CommandError {
    eprintln!("somewhere sqlite: {err}");
    app(
        "sqlite",
        "The local database hit a problem. Try the action again. If it keeps happening, restart Somewhere.",
        true,
    )
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn open(path: &Path) -> Result<Connection, CommandError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|err| {
            eprintln!("somewhere data dir: {err}");
            app(
                "sqlite",
                "Somewhere could not create its local data folder. Check that this user can write to Application Support.",
                true,
            )
        })?;
    }
    let conn = Connection::open(path).map_err(sql_err)?;
    conn.busy_timeout(std::time::Duration::from_millis(3000))
        .map_err(sql_err)?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(sql_err)?;
    backup_before_migrate(&conn, path)?;
    init(&conn, true)?;
    Ok(conn)
}

fn schema_version(conn: &Connection) -> i64 {
    conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )
    .unwrap_or(0)
}

fn backup_before_migrate(conn: &Connection, path: &Path) -> Result<(), CommandError> {
    let version = schema_version(conn);
    if version == 0 || version >= 3 {
        return Ok(());
    }
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
        .map_err(sql_err)?;
    let stamp = now().replace(':', "-");
    let dest = path.with_file_name(format!("somewhere-before-v{version}-{stamp}.sqlite"));
    std::fs::copy(path, &dest).map_err(|err| {
        eprintln!("somewhere backup: {err}");
        app(
            "sqlite",
            "Somewhere could not save a backup before updating the board. The board was left unchanged.",
            true,
        )
    })?;
    Ok(())
}

#[cfg(test)]
pub fn open_memory() -> Result<Connection, CommandError> {
    let conn = Connection::open_in_memory().map_err(sql_err)?;
    init(&conn, false)?;
    Ok(conn)
}

fn init(conn: &Connection, wal: bool) -> Result<(), CommandError> {
    conn.busy_timeout(std::time::Duration::from_millis(3000))
        .map_err(sql_err)?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(sql_err)?;
    if wal {
        conn.execute_batch("PRAGMA journal_mode = WAL;")
            .map_err(sql_err)?;
    }
    migrate(conn)
}

fn migrate(conn: &Connection) -> Result<(), CommandError> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );",
    )
    .map_err(sql_err)?;
    let version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    if version < 1 {
        let tx = conn.unchecked_transaction().map_err(sql_err)?;
        tx.execute_batch(SCHEMA_V1).map_err(sql_err)?;
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![now()],
        )
        .map_err(sql_err)?;
        tx.commit().map_err(sql_err)?;
    }
    let version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    if version < 2 {
        let tx = conn.unchecked_transaction().map_err(sql_err)?;
        tx.execute_batch(
            "ALTER TABLE objects ADD COLUMN prop TEXT;
             ALTER TABLE objects ADD COLUMN rotation REAL NOT NULL DEFAULT 0;",
        )
        .map_err(sql_err)?;
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
            params![now()],
        )
        .map_err(sql_err)?;
        tx.commit().map_err(sql_err)?;
    }
    let version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    if version < 3 {
        let tx = conn.unchecked_transaction().map_err(sql_err)?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS app_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );",
        )
        .map_err(sql_err)?;
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?1)",
            params![now()],
        )
        .map_err(sql_err)?;
        tx.commit().map_err(sql_err)?;
    }
    Ok(())
}

pub fn active_world(conn: &Connection) -> Result<Option<String>, CommandError> {
    conn.query_row(
        "SELECT value FROM app_state WHERE key = 'active_world'",
        [],
        |row| row.get(0),
    )
    .optional()
    .map_err(sql_err)
}

pub fn set_active_world(conn: &Connection, world_id: &str) -> Result<(), CommandError> {
    require_world(conn, world_id)?;
    conn.execute(
        "INSERT INTO app_state (key, value) VALUES ('active_world', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![world_id],
    )
    .map_err(sql_err)?;
    Ok(())
}

const SCHEMA_V1: &str = "
CREATE TABLE worlds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  theme_id TEXT,
  created_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE TABLE zones (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  parent_id TEXT,
  label TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  color TEXT NOT NULL,
  icon TEXT NOT NULL
);
CREATE TABLE objects (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE file_refs (
  object_id TEXT PRIMARY KEY REFERENCES objects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  platform TEXT NOT NULL,
  identity_hint TEXT,
  fingerprint TEXT,
  status TEXT NOT NULL
);
CREATE TABLE placements (
  id TEXT PRIMARY KEY,
  object_id TEXT NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  zone_id TEXT REFERENCES zones(id) ON DELETE SET NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  z INTEGER NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE cameras (
  world_id TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  zoom REAL NOT NULL
);
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  world_id TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_zones_world ON zones(world_id);
CREATE INDEX idx_placements_world ON placements(world_id);
CREATE INDEX idx_placements_object ON placements(object_id);
CREATE INDEX idx_events_world ON events(world_id, id);
CREATE INDEX idx_objects_title ON objects(title);
";

fn with_tx<T>(
    conn: &Connection,
    f: impl FnOnce(&Connection) -> Result<T, CommandError>,
) -> Result<T, CommandError> {
    let tx = conn.unchecked_transaction().map_err(sql_err)?;
    let value = f(&tx)?;
    tx.commit().map_err(sql_err)?;
    Ok(value)
}

fn clean_line(value: &str, max: usize, label: &str) -> Result<String, CommandError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(app("bad_input", &format!("{label} needs text."), false));
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(app(
            "bad_input",
            &format!("{label} cannot include line breaks."),
            false,
        ));
    }
    if trimmed.chars().count() > max {
        return Err(app("bad_input", &format!("{label} is too long."), false));
    }
    Ok(trimmed.to_string())
}

fn clean_notes(value: &str) -> Result<String, CommandError> {
    if value
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(app(
            "bad_input",
            "Notes contain an unsupported control character.",
            false,
        ));
    }
    if value.chars().count() > 20_000 {
        return Err(app(
            "bad_input",
            "Notes are limited to 20,000 characters.",
            false,
        ));
    }
    Ok(value.to_string())
}

fn validate_url(url: &str) -> Result<(), CommandError> {
    let trimmed = url.trim();
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(app(
            "bad_url",
            "The link has a space or a line break. Paste the address only.",
            false,
        ));
    }
    let lower = trimmed.to_ascii_lowercase();
    let rest = if let Some(rest) = lower.strip_prefix("https://") {
        rest
    } else if let Some(rest) = lower.strip_prefix("http://") {
        rest
    } else {
        return Err(app("bad_url", "Use an http or https link.", false));
    };
    if rest.is_empty() || rest.starts_with('/') || rest.starts_with('.') {
        return Err(app("bad_url", "That link is missing a site name.", false));
    }
    if trimmed.chars().count() > 2000 {
        return Err(app("bad_url", "That link is too long.", false));
    }
    Ok(())
}

fn check_coord(value: f64, label: &str) -> Result<(), CommandError> {
    if !value.is_finite() || !(-1_000_000.0..=1_000_000.0).contains(&value) {
        return Err(app(
            "range",
            &format!("{label} is outside the range this desk can store."),
            false,
        ));
    }
    Ok(())
}

fn check_size(width: f64, height: f64, min_w: f64, min_h: f64) -> Result<(), CommandError> {
    if !width.is_finite() || !height.is_finite() || width < min_w || height < min_h || width > 8000.0 || height > 8000.0
    {
        return Err(app(
            "range",
            "That size is outside the range this desk can store.",
            false,
        ));
    }
    Ok(())
}

fn check_camera(camera: &CameraDto) -> Result<(), CommandError> {
    check_coord(camera.x, "The camera")?;
    check_coord(camera.y, "The camera")?;
    if !camera.zoom.is_finite() || !(0.15..=3.0).contains(&camera.zoom) {
        return Err(app("range", "Zoom must stay between 15% and 300%.", false));
    }
    Ok(())
}

fn check_color(color: &str) -> Result<(), CommandError> {
    if COLORS.contains(&color) {
        Ok(())
    } else {
        Err(app("bad_input", "Choose one of the desk colors.", false))
    }
}

fn check_icon(icon: &str) -> Result<(), CommandError> {
    if ICONS.contains(&icon) {
        Ok(())
    } else {
        Err(app("bad_input", "Choose one of the desk icons.", false))
    }
}

fn payload_json(notes: &str, url: Option<&str>) -> String {
    json!({ "notes": notes, "url": url }).to_string()
}

fn read_payload(raw: &str) -> (String, Option<String>) {
    let value: Value = serde_json::from_str(raw).unwrap_or_else(|_| json!({}));
    let notes = value
        .get("notes")
        .and_then(|item| item.as_str())
        .unwrap_or("")
        .to_string();
    let url = value
        .get("url")
        .and_then(|item| item.as_str())
        .map(str::to_string)
        .filter(|item| !item.is_empty());
    (notes, url)
}

fn file_name_of(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| path.to_string())
}

fn snippet_of(notes: &str) -> String {
    let flat: String = notes.split_whitespace().collect::<Vec<_>>().join(" ");
    let count = flat.chars().count();
    if count > 90 {
        format!("{}…", flat.chars().take(90).collect::<String>())
    } else {
        flat
    }
}

fn absolute_path(path: &str) -> Result<PathBuf, CommandError> {
    if path.chars().any(|c| c.is_control()) || path.len() > 4096 {
        return Err(app("bad_input", "That path cannot be stored.", false));
    }
    let trimmed = path.trim();
    let file = PathBuf::from(trimmed);
    if !file.is_absolute() {
        return Err(app(
            "bad_input",
            "Choose a full file path. Somewhere stores a reference, not a copy.",
            false,
        ));
    }
    Ok(file)
}

fn detect_kind(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext == "app" {
        return "application";
    }
    if path.is_dir() {
        return "folder";
    }
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "heic" | "tif" | "tiff" | "bmp" => "image",
        "exe" | "lnk" => "application",
        _ => "file",
    }
}

fn identity_hint(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok().and_then(|time| {
        time.duration_since(std::time::UNIX_EPOCH)
            .ok()
            .map(|duration| duration.as_secs())
    });
    Some(json!({ "len": meta.len(), "modified": modified }).to_string())
}

fn require_world(conn: &Connection, world_id: &str) -> Result<(), CommandError> {
    let found: Option<String> = conn
        .query_row("SELECT id FROM worlds WHERE id = ?1", params![world_id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(sql_err)?;
    if found.is_none() {
        return Err(app("not_found", "That desk is not on this computer anymore.", false));
    }
    Ok(())
}

fn zone_at(conn: &Connection, world_id: &str, x: f64, y: f64) -> Result<Option<String>, CommandError> {
    let mut stmt = conn
        .prepare("SELECT id, x, y, width, height FROM zones WHERE world_id = ?1")
        .map_err(sql_err)?;
    let rows = stmt
        .query_map(params![world_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, f64>(1)?,
                row.get::<_, f64>(2)?,
                row.get::<_, f64>(3)?,
                row.get::<_, f64>(4)?,
            ))
        })
        .map_err(sql_err)?;
    let mut best: Option<(String, f64)> = None;
    for row in rows {
        let (id, zx, zy, width, height) = row.map_err(sql_err)?;
        if x < zx || y < zy || x > zx + width || y > zy + height {
            continue;
        }
        let area = width * height;
        if best.as_ref().map(|(_, best_area)| area < *best_area).unwrap_or(true) {
            best = Some((id, area));
        }
    }
    Ok(best.map(|(id, _)| id))
}

fn next_z(conn: &Connection, world_id: &str) -> Result<i64, CommandError> {
    let max_z: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(z), 0) FROM placements WHERE world_id = ?1",
            params![world_id],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    Ok(max_z + 1)
}

fn read_placement(conn: &Connection, id: &str) -> Result<PlacementDto, CommandError> {
    conn.query_row(
        "SELECT id, object_id, world_id, zone_id, x, y, width, height, z, locked FROM placements WHERE id = ?1",
        params![id],
        map_placement,
    )
    .optional()
    .map_err(sql_err)?
    .ok_or_else(|| app("not_found", "That placement is no longer on the desk.", false))
}

fn map_placement(row: &rusqlite::Row<'_>) -> rusqlite::Result<PlacementDto> {
    Ok(PlacementDto {
        id: row.get(0)?,
        object_id: row.get(1)?,
        world_id: row.get(2)?,
        zone_id: row.get(3)?,
        x: row.get(4)?,
        y: row.get(5)?,
        width: row.get(6)?,
        height: row.get(7)?,
        z: row.get(8)?,
        locked: row.get::<_, i64>(9)? != 0,
    })
}

fn insert_placement(conn: &Connection, placement: &PlacementDto) -> Result<(), CommandError> {
    let zone = match &placement.zone_id {
        Some(zone_id) => conn
            .query_row(
                "SELECT id FROM zones WHERE id = ?1 AND world_id = ?2",
                params![zone_id, placement.world_id],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(sql_err)?,
        None => None,
    };
    conn.execute(
        "INSERT INTO placements (id, object_id, world_id, zone_id, x, y, width, height, z, locked)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            placement.id,
            placement.object_id,
            placement.world_id,
            zone,
            placement.x,
            placement.y,
            placement.width,
            placement.height,
            placement.z,
            placement.locked as i64
        ],
    )
    .map_err(sql_err)?;
    Ok(())
}

fn insert_object_bundle(
    conn: &Connection,
    object: &StoredObject,
    reference: Option<&StoredRef>,
) -> Result<(), CommandError> {
    conn.execute(
        "INSERT INTO objects (id, kind, title, payload_json, created_at, updated_at, prop, rotation)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            object.id,
            object.kind,
            object.title,
            payload_json(&object.notes, object.url.as_deref()),
            object.created_at,
            object.updated_at,
            object.prop,
            object.rotation
        ],
    )
    .map_err(sql_err)?;
    if let Some(reference) = reference {
        conn.execute(
            "INSERT INTO file_refs (object_id, path, platform, identity_hint, fingerprint, status)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
            params![
                reference.object_id,
                reference.path,
                reference.platform,
                reference.identity_hint,
                reference.status
            ],
        )
        .map_err(sql_err)?;
    }
    Ok(())
}

fn push_event(conn: &Connection, world_id: &str, hist: &Hist, coalesce: bool) -> Result<(), CommandError> {
    let payload = serde_json::to_string(hist).map_err(|_| {
        app("sqlite", "Somewhere could not record that edit for undo.", true)
    })?;
    let latest: Option<(i64, i64, String, String)> = conn
        .query_row(
            "SELECT id, undone, payload_json, created_at FROM events WHERE world_id = ?1 ORDER BY id DESC LIMIT 1",
            params![world_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(sql_err)?;

    if let Some((id, undone, previous, created_at)) = &latest {
        if *undone == 0 && coalesce {
            if let (Ok(Hist::Move { before, .. }), Hist::Move { after, .. }) = (
                serde_json::from_str::<Hist>(previous),
                hist.clone(),
            ) {
                let mut before_ids: Vec<_> = before.iter().map(|item| item.id.as_str()).collect();
                let mut after_ids: Vec<_> = after.iter().map(|item| item.id.as_str()).collect();
                before_ids.sort_unstable();
                after_ids.sort_unstable();
                if before_ids == after_ids && recent(created_at, 800) {
                    let merged = Hist::Move {
                        before,
                        after: after.clone(),
                    };
                    let merged_json = serde_json::to_string(&merged).map_err(|_| {
                        app("sqlite", "Somewhere could not record that edit for undo.", true)
                    })?;
                    conn.execute(
                        "UPDATE events SET payload_json = ?1, created_at = ?2 WHERE id = ?3",
                        params![merged_json, now(), id],
                    )
                    .map_err(sql_err)?;
                    return Ok(());
                }
            }
        }
    }

    conn.execute(
        "DELETE FROM events WHERE world_id = ?1 AND undone = 1",
        params![world_id],
    )
    .map_err(sql_err)?;
    conn.execute(
        "INSERT INTO events (world_id, undone, payload_json, created_at) VALUES (?1, 0, ?2, ?3)",
        params![world_id, payload, now()],
    )
    .map_err(sql_err)?;
    Ok(())
}

fn recent(timestamp: &str, window_ms: i64) -> bool {
    DateTime::parse_from_rfc3339(timestamp)
        .map(|parsed| (Utc::now() - parsed.with_timezone(&Utc)).num_milliseconds() < window_ms)
        .unwrap_or(false)
}

fn apply_hist(conn: &Connection, hist: &Hist, forward: bool) -> Result<(), CommandError> {
    match hist {
        Hist::Move { before, after } => {
            let rows = if forward { after } else { before };
            for geom in rows {
                let zone = live_zone(conn, geom.zone_id.as_deref())?;
                conn.execute(
                    "UPDATE placements SET x=?1, y=?2, width=?3, height=?4, z=?5, zone_id=?6 WHERE id=?7",
                    params![geom.x, geom.y, geom.width, geom.height, geom.z, zone, geom.id],
                )
                .map_err(sql_err)?;
            }
        }
        Hist::Create {
            objects,
            refs,
            placements,
        } => {
            if forward {
                for object in objects {
                    let reference = refs.iter().find(|reference| reference.object_id == object.id);
                    insert_object_bundle(conn, object, reference)?;
                }
                for placement in placements {
                    insert_placement(conn, placement)?;
                }
            } else {
                for placement in placements {
                    conn.execute("DELETE FROM placements WHERE id = ?1", params![placement.id])
                        .map_err(sql_err)?;
                }
                for object in objects {
                    conn.execute("DELETE FROM objects WHERE id = ?1", params![object.id])
                        .map_err(sql_err)?;
                }
            }
        }
        Hist::Remove { placements } => {
            if forward {
                for placement in placements {
                    conn.execute("DELETE FROM placements WHERE id = ?1", params![placement.id])
                        .map_err(sql_err)?;
                }
            } else {
                for placement in placements {
                    insert_placement(conn, placement)?;
                }
            }
        }
        Hist::Edit {
            object_id,
            before,
            after,
        } => {
            let text = if forward { after } else { before };
            conn.execute(
                "UPDATE objects SET title=?1, payload_json=?2, updated_at=?3 WHERE id=?4",
                params![
                    text.title,
                    payload_json(&text.notes, text.url.as_deref()),
                    now(),
                    object_id
                ],
            )
            .map_err(sql_err)?;
        }
        Hist::Lock { id, before, after } => {
            let locked = if forward { *after } else { *before };
            conn.execute(
                "UPDATE placements SET locked = ?1 WHERE id = ?2",
                params![locked as i64, id],
            )
            .map_err(sql_err)?;
        }
        Hist::Turn { object_id, before, after } => {
            let rotation = if forward { *after } else { *before };
            conn.execute(
                "UPDATE objects SET rotation = ?1, updated_at = ?2 WHERE id = ?3",
                params![rotation, now(), object_id],
            )
            .map_err(sql_err)?;
        }
        Hist::ZoneName { zone_id, before, after } => {
            let label = if forward { after } else { before };
            conn.execute("UPDATE zones SET label = ?1 WHERE id = ?2", params![label, zone_id])
                .map_err(sql_err)?;
        }
        Hist::Relink {
            object_id,
            before_path,
            after_path,
            before_kind,
            after_kind,
            before_hint,
            after_hint,
        } => {
            let path = if forward { after_path } else { before_path };
            let kind = if forward { after_kind } else { before_kind };
            let hint = if forward { after_hint } else { before_hint };
            let status = if Path::new(path).exists() { "present" } else { "missing" };
            conn.execute(
                "UPDATE file_refs SET path = ?1, identity_hint = ?2, status = ?3 WHERE object_id = ?4",
                params![path, hint, status, object_id],
            )
            .map_err(sql_err)?;
            conn.execute(
                "UPDATE objects SET kind = ?1, updated_at = ?2 WHERE id = ?3",
                params![kind, now(), object_id],
            )
            .map_err(sql_err)?;
        }
        Hist::SectionMove {
            zone_id,
            before_x,
            before_y,
            after_x,
            after_y,
            before,
            after,
        } => {
            let (x, y, rows) = if forward {
                (*after_x, *after_y, after)
            } else {
                (*before_x, *before_y, before)
            };
            conn.execute("UPDATE zones SET x = ?1, y = ?2 WHERE id = ?3", params![x, y, zone_id])
                .map_err(sql_err)?;
            for geom in rows {
                let zone = live_zone(conn, geom.zone_id.as_deref())?;
                conn.execute(
                    "UPDATE placements SET x=?1, y=?2, width=?3, height=?4, z=?5, zone_id=?6 WHERE id=?7",
                    params![geom.x, geom.y, geom.width, geom.height, geom.z, zone, geom.id],
                )
                .map_err(sql_err)?;
            }
        }
    }
    Ok(())
}

fn live_zone(conn: &Connection, zone_id: Option<&str>) -> Result<Option<String>, CommandError> {
    let Some(zone_id) = zone_id else {
        return Ok(None);
    };
    conn.query_row("SELECT id FROM zones WHERE id = ?1", params![zone_id], |row| {
        row.get::<_, String>(0)
    })
    .optional()
    .map_err(sql_err)
}

fn refresh_world_files(conn: &Connection, world_id: &str) -> Result<(), CommandError> {
    let mut stmt = conn
        .prepare(
            "SELECT f.object_id, f.path, f.status
             FROM file_refs f
             JOIN placements p ON p.object_id = f.object_id
             WHERE p.world_id = ?1",
        )
        .map_err(sql_err)?;
    let rows = stmt
        .query_map(params![world_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?))
        })
        .map_err(sql_err)?;
    let mut seen = HashSet::new();
    let mut updates = Vec::new();
    for row in rows {
        let (id, path, status) = row.map_err(sql_err)?;
        if !seen.insert(id.clone()) {
            continue;
        }
        let next = if Path::new(&path).exists() { "present" } else { "missing" };
        if next != status {
            updates.push((next.to_string(), id));
        }
    }
    for (status, id) in updates {
        conn.execute(
            "UPDATE file_refs SET status = ?1 WHERE object_id = ?2",
            params![status, id],
        )
        .map_err(sql_err)?;
    }
    Ok(())
}

fn unique_identity_match(path: &str, hint: &Option<String>) -> Option<String> {
    let hint = hint.as_ref()?;
    let parent = Path::new(path).parent()?;
    if !parent.is_dir() {
        return None;
    }
    let mut found = None;
    let entries = std::fs::read_dir(parent).ok()?;
    for entry in entries {
        let entry = entry.ok()?;
        let candidate = entry.path();
        if !candidate.is_file() {
            continue;
        }
        if identity_hint(&candidate).as_ref() != Some(hint) {
            continue;
        }
        if found.is_some() {
            return None;
        }
        found = Some(candidate.to_string_lossy().to_string());
    }
    found
}

pub fn refresh_references(conn: &Connection) -> Result<usize, CommandError> {
    let mut stmt = conn
        .prepare("SELECT object_id, path, status, identity_hint FROM file_refs")
        .map_err(sql_err)?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        })
        .map_err(sql_err)?;
    let mut updates = Vec::new();
    for row in rows {
        let (id, path, status, hint) = row.map_err(sql_err)?;
        if Path::new(&path).exists() {
            if status != "present" {
                updates.push((id, path, "present".to_string()));
            }
            continue;
        }
        if let Some(next_path) = unique_identity_match(&path, &hint) {
            updates.push((id, next_path, "present".to_string()));
        } else if status != "missing" {
            updates.push((id, path, "missing".to_string()));
        }
    }
    let count = updates.len();
    with_tx(conn, |tx| {
        for (id, path, status) in &updates {
            tx.execute(
                "UPDATE file_refs SET path = ?1, status = ?2 WHERE object_id = ?3",
                params![path, status, id],
            )
            .map_err(sql_err)?;
        }
        Ok(())
    })?;
    Ok(count)
}

pub fn list_worlds(conn: &Connection) -> Result<Vec<WorldSummary>, CommandError> {
    let mut stmt = conn
        .prepare(
            "SELECT w.id, w.name, w.created_at, w.archived_at,
                (SELECT COUNT(*) FROM placements p WHERE p.world_id = w.id),
                (SELECT COUNT(*) FROM zones z WHERE z.world_id = w.id),
                (SELECT COUNT(DISTINCT f.object_id) FROM file_refs f
                    JOIN placements p ON p.object_id = f.object_id
                    WHERE p.world_id = w.id AND f.status = 'missing')
             FROM worlds w
             ORDER BY (w.archived_at IS NOT NULL), w.created_at DESC",
        )
        .map_err(sql_err)?;
    let worlds = stmt
        .query_map([], |row| {
            Ok(WorldSummary {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
                archived_at: row.get(3)?,
                placement_count: row.get(4)?,
                zone_count: row.get(5)?,
                missing_count: row.get(6)?,
                zones: Vec::new(),
            })
        })
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)?;

    let mut zone_stmt = conn
        .prepare("SELECT world_id, label, color FROM zones ORDER BY y, x")
        .map_err(sql_err)?;
    let zone_rows = zone_stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?))
        })
        .map_err(sql_err)?;
    let mut by_world: HashMap<String, Vec<ZonePreview>> = HashMap::new();
    for row in zone_rows {
        let (world_id, label, color) = row.map_err(sql_err)?;
        let entry = by_world.entry(world_id).or_default();
        if entry.len() < 4 {
            entry.push(ZonePreview { label, color });
        }
    }
    Ok(worlds
        .into_iter()
        .map(|mut world| {
            world.zones = by_world.remove(&world.id).unwrap_or_default();
            world
        })
        .collect())
}

pub fn create_world(conn: &Connection, world: NewWorld) -> Result<String, CommandError> {
    let name = clean_line(&world.name, 120, "The desk name")?;
    check_camera(&world.camera)?;
    if world.zones.len() > 200 || world.objects.len() > 5000 || world.placements.len() > 5000 {
        return Err(app("bad_input", "That desk is larger than Somewhere can import in one pass.", false));
    }
    let mut zone_ids = HashSet::new();
    for zone in &world.zones {
        if !zone_ids.insert(zone.id.clone()) {
            return Err(app("bad_input", "Two rooms in this desk share an id.", false));
        }
        clean_line(&zone.label, 80, "A room name")?;
        check_color(&zone.color)?;
        check_icon(&zone.icon)?;
        check_coord(zone.x, "A room")?;
        check_coord(zone.y, "A room")?;
        check_size(zone.width, zone.height, 80.0, 80.0)?;
    }
    let mut object_ids = HashSet::new();
    for object in &world.objects {
        if !object_ids.insert(object.id.clone()) {
            return Err(app("bad_input", "Two items in this desk share an id.", false));
        }
        validate_new_object(object)?;
    }
    let mut placement_ids = HashSet::new();
    for placement in &world.placements {
        if !placement_ids.insert(placement.id.clone()) {
            return Err(app("bad_input", "Two placements share an id.", false));
        }
        if !object_ids.contains(&placement.object_id) {
            return Err(app("bad_input", "A placement points at an item that is not in the desk.", false));
        }
        if let Some(zone_id) = &placement.zone_id {
            if !zone_ids.contains(zone_id) {
                return Err(app("bad_input", "A placement points at a room that is not in the desk.", false));
            }
        }
        check_coord(placement.x, "A placement")?;
        check_coord(placement.y, "A placement")?;
        check_size(placement.width, placement.height, 48.0, 36.0)?;
        if !(-1_000..=100_000).contains(&placement.z) {
            return Err(app("range", "A placement has an invalid stacking order.", false));
        }
    }
    for zone in &world.zones {
        if let Some(parent) = &zone.parent_id {
            if parent == &zone.id || !zone_ids.contains(parent) {
                return Err(app("bad_input", "A room points at a parent that is not in the desk.", false));
            }
        }
    }

    let mut map: HashMap<String, String> = HashMap::new();
    let remap = |map: &mut HashMap<String, String>, id: &str| -> String {
        map.entry(id.to_string())
            .or_insert_with(|| Uuid::new_v4().to_string())
            .clone()
    };
    let world_id = Uuid::new_v4().to_string();
    let created = now();

    with_tx(conn, |tx| {
        tx.execute(
            "INSERT INTO worlds (id, name, theme_id, created_at, archived_at) VALUES (?1, ?2, NULL, ?3, NULL)",
            params![world_id, name, created],
        )
        .map_err(sql_err)?;
        for zone in &world.zones {
            let id = remap(&mut map, &zone.id);
            let parent = zone.parent_id.as_ref().map(|parent| remap(&mut map, parent));
            tx.execute(
                "INSERT INTO zones (id, world_id, parent_id, label, x, y, width, height, color, icon)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    id,
                    world_id,
                    parent,
                    zone.label.trim(),
                    zone.x,
                    zone.y,
                    zone.width,
                    zone.height,
                    zone.color,
                    zone.icon
                ],
            )
            .map_err(sql_err)?;
        }
        for object in &world.objects {
            let id = remap(&mut map, &object.id);
            let (kind, title, notes, url, reference) = materialize_object(object)?;
            tx.execute(
                "INSERT INTO objects (id, kind, title, payload_json, created_at, updated_at, prop, rotation)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7)",
                params![
                    id,
                    kind,
                    title,
                    payload_json(&notes, url.as_deref()),
                    created,
                    object.prop,
                    object.rotation
                ],
            )
            .map_err(sql_err)?;
            if let Some(reference) = reference {
                tx.execute(
                    "INSERT INTO file_refs (object_id, path, platform, identity_hint, fingerprint, status)
                     VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
                    params![id, reference.0, std::env::consts::OS, reference.1, reference.2],
                )
                .map_err(sql_err)?;
            }
        }
        for placement in &world.placements {
            let id = remap(&mut map, &placement.id);
            let object_id = remap(&mut map, &placement.object_id);
            let zone_id = placement.zone_id.as_ref().map(|zone| remap(&mut map, zone));
            tx.execute(
                "INSERT INTO placements (id, object_id, world_id, zone_id, x, y, width, height, z, locked)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    id,
                    object_id,
                    world_id,
                    zone_id,
                    placement.x,
                    placement.y,
                    placement.width,
                    placement.height,
                    placement.z,
                    placement.locked as i64
                ],
            )
            .map_err(sql_err)?;
        }
        tx.execute(
            "INSERT INTO cameras (world_id, x, y, zoom) VALUES (?1, ?2, ?3, ?4)",
            params![world_id, world.camera.x, world.camera.y, world.camera.zoom],
        )
        .map_err(sql_err)?;
        Ok(())
    })?;
    Ok(world_id)
}

fn validate_new_object(object: &NewObject) -> Result<(), CommandError> {
    clean_line(&object.title, 160, "An item title")?;
    clean_notes(&object.notes)?;
    let path = object.path.as_deref().map(str::trim).filter(|path| !path.is_empty());
    let url = object.url.as_deref().map(str::trim).filter(|url| !url.is_empty());
    match object.kind.as_str() {
        "note" => {
            if path.is_some() || url.is_some() {
                return Err(app("bad_input", "A note cannot also be a file or a link.", false));
            }
        }
        "link" => {
            let url = url.ok_or_else(|| app("bad_url", "A link needs an http or https address.", false))?;
            validate_url(url)?;
            if path.is_some() {
                return Err(app("bad_input", "A link cannot also point at a local file.", false));
            }
        }
        "furniture" => {
            if path.is_some() || url.is_some() {
                return Err(app("bad_input", "A piece of furniture is not a file.", false));
            }
            match object.prop.as_deref() {
                Some("desk" | "table" | "cupboard" | "shelf" | "chair" | "lamp" | "plant" | "monitor") => {}
                _ => return Err(app("bad_input", "Choose a desk, a table, a cupboard, a shelf, a chair, a lamp, a plant, or a monitor.", false)),
            }
        }
        "surface" | "model" => {
            let path = path.ok_or_else(|| {
                app("bad_input", "That piece needs a file on this Mac. Somewhere stores a reference, not a copy.", false)
            })?;
            absolute_path(path)?;
            if url.is_some() {
                return Err(app("bad_input", "A canvas piece cannot also be a web link.", false));
            }
        }
        "file" | "folder" | "image" | "application" => {
            let path = path.ok_or_else(|| {
                app("bad_input", "A file reference needs a full path. Somewhere does not copy the file.", false)
            })?;
            absolute_path(path)?;
        }
        _ => return Err(app("bad_input", "That item type is not supported.", false)),
    }
    Ok(())
}

fn materialize_object(
    object: &NewObject,
) -> Result<(String, String, String, Option<String>, Option<(String, Option<String>, String)>), CommandError> {
    let title = clean_line(&object.title, 160, "An item title")?;
    let notes = clean_notes(&object.notes)?;
    let path = object.path.as_deref().map(str::trim).filter(|path| !path.is_empty());
    let url = object.url.as_deref().map(str::trim).filter(|url| !url.is_empty());
    if object.kind == "furniture" {
        return Ok(("furniture".to_string(), title, notes, None, None));
    }
    if object.kind == "surface" || object.kind == "model" {
        let path = path.ok_or_else(|| {
            app("bad_input", "That piece needs a file on this Mac. Somewhere stores a reference, not a copy.", false)
        })?;
        let file = absolute_path(path)?;
        let exists = file.exists();
        let hint = if exists { identity_hint(&file) } else { None };
        let status = if exists { "present" } else { "missing" };
        return Ok((
            object.kind.clone(),
            title,
            notes,
            None,
            Some((file.to_string_lossy().to_string(), hint, status.to_string())),
        ));
    }
    if let Some(path) = path {
        let file = absolute_path(path)?;
        let exists = file.exists();
        let kind = if exists {
            detect_kind(&file).to_string()
        } else {
            object.kind.clone()
        };
        let hint = if exists { identity_hint(&file) } else { None };
        let status = if exists { "present" } else { "missing" };
        return Ok((
            kind,
            title,
            notes,
            None,
            Some((file.to_string_lossy().to_string(), hint, status.to_string())),
        ));
    }
    if object.kind == "link" {
        let url = url.ok_or_else(|| app("bad_url", "A link needs an http or https address.", false))?;
        validate_url(url)?;
        return Ok(("link".to_string(), title, notes, Some(url.to_string()), None));
    }
    Ok(("note".to_string(), title, notes, None, None))
}

pub fn get_world(conn: &Connection, world_id: &str) -> Result<WorldGraph, CommandError> {
    require_world(conn, world_id)?;
    refresh_world_files(conn, world_id)?;
    let world = conn
        .query_row(
            "SELECT id, name, created_at, archived_at FROM worlds WHERE id = ?1",
            params![world_id],
            |row| {
                Ok(WorldHeader {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    created_at: row.get(2)?,
                    archived_at: row.get(3)?,
                })
            },
        )
        .map_err(sql_err)?;
    let mut zone_stmt = conn
        .prepare(
            "SELECT id, world_id, parent_id, label, x, y, width, height, color, icon
             FROM zones WHERE world_id = ?1 ORDER BY y, x",
        )
        .map_err(sql_err)?;
    let zones = zone_stmt
        .query_map(params![world_id], |row| {
            Ok(ZoneDto {
                id: row.get(0)?,
                world_id: row.get(1)?,
                parent_id: row.get(2)?,
                label: row.get(3)?,
                x: row.get(4)?,
                y: row.get(5)?,
                width: row.get(6)?,
                height: row.get(7)?,
                color: row.get(8)?,
                icon: row.get(9)?,
            })
        })
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)?;
    let mut placement_stmt = conn
        .prepare(
            "SELECT id, object_id, world_id, zone_id, x, y, width, height, z, locked
             FROM placements WHERE world_id = ?1 ORDER BY z, id",
        )
        .map_err(sql_err)?;
    let placements = placement_stmt
        .query_map(params![world_id], map_placement)
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)?;
    let mut object_stmt = conn
        .prepare(
            "SELECT DISTINCT o.id, o.kind, o.title, o.payload_json, o.created_at, o.updated_at, f.path, f.status, o.prop, o.rotation
             FROM objects o
             JOIN placements p ON p.object_id = o.id
             LEFT JOIN file_refs f ON f.object_id = o.id
             WHERE p.world_id = ?1",
        )
        .map_err(sql_err)?;
    let objects = object_stmt
        .query_map(params![world_id], map_object)
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)?;
    let camera = conn
        .query_row(
            "SELECT x, y, zoom FROM cameras WHERE world_id = ?1",
            params![world_id],
            |row| {
                Ok(CameraDto {
                    x: row.get(0)?,
                    y: row.get(1)?,
                    zoom: row.get(2)?,
                })
            },
        )
        .optional()
        .map_err(sql_err)?
        .unwrap_or(CameraDto {
            x: 640.0,
            y: 420.0,
            zoom: 1.0,
        });
    let can_undo = exists(
        conn,
        "SELECT 1 FROM events WHERE world_id = ?1 AND undone = 0 LIMIT 1",
        world_id,
    )?;
    let can_redo = exists(
        conn,
        "SELECT 1 FROM events WHERE world_id = ?1 AND undone = 1 LIMIT 1",
        world_id,
    )?;
    Ok(WorldGraph {
        world,
        zones,
        objects,
        placements,
        camera,
        can_undo,
        can_redo,
    })
}

fn map_object(row: &rusqlite::Row<'_>) -> rusqlite::Result<ObjectDto> {
    let payload: String = row.get(3)?;
    let (notes, url) = read_payload(&payload);
    let path: Option<String> = row.get(6)?;
    let status: Option<String> = row.get(7)?;
    Ok(ObjectDto {
        id: row.get(0)?,
        kind: row.get(1)?,
        title: row.get(2)?,
        notes,
        url,
        file_name: path.as_deref().map(file_name_of),
        path,
        status: status.unwrap_or_else(|| "ready".to_string()),
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
        prop: row.get(8)?,
        rotation: row.get(9)?,
    })
}

fn exists(conn: &Connection, sql: &str, world_id: &str) -> Result<bool, CommandError> {
    let found: Option<i64> = conn
        .query_row(sql, params![world_id], |row| row.get(0))
        .optional()
        .map_err(sql_err)?;
    Ok(found.is_some())
}

pub fn save_camera(conn: &Connection, world_id: &str, camera: CameraDto) -> Result<(), CommandError> {
    require_world(conn, world_id)?;
    check_camera(&camera)?;
    conn.execute(
        "INSERT INTO cameras (world_id, x, y, zoom) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(world_id) DO UPDATE SET x = excluded.x, y = excluded.y, zoom = excluded.zoom",
        params![world_id, camera.x, camera.y, camera.zoom],
    )
    .map_err(sql_err)?;
    Ok(())
}

pub fn move_placements(
    conn: &Connection,
    world_id: &str,
    moves: Vec<PlacementMove>,
    coalesce: bool,
) -> Result<(), CommandError> {
    if moves.is_empty() {
        return Ok(());
    }
    if moves.len() > 500 {
        return Err(app("bad_input", "Move fewer placements at once.", false));
    }
    require_world(conn, world_id)?;
    with_tx(conn, |tx| {
        let mut before = Vec::new();
        let mut after = Vec::new();
        for movement in &moves {
            check_coord(movement.x, "A placement")?;
            check_coord(movement.y, "A placement")?;
            check_size(movement.width, movement.height, 48.0, 36.0)?;
            let current = read_placement(tx, &movement.id)?;
            if current.world_id != world_id {
                return Err(app("bad_input", "That placement belongs to another desk.", false));
            }
            if let Some(zone_id) = &movement.zone_id {
                let ok = tx
                    .query_row(
                        "SELECT 1 FROM zones WHERE id = ?1 AND world_id = ?2",
                        params![zone_id, world_id],
                        |row| row.get::<_, i64>(0),
                    )
                    .optional()
                    .map_err(sql_err)?;
                if ok.is_none() {
                    return Err(app("bad_input", "That room is not on this desk.", false));
                }
            }
            let changed = (current.x - movement.x).abs() > 0.01
                || (current.y - movement.y).abs() > 0.01
                || (current.width - movement.width).abs() > 0.01
                || (current.height - movement.height).abs() > 0.01
                || current.z != movement.z
                || current.zone_id != movement.zone_id;
            if current.locked && changed {
                return Err(app(
                    "conflict",
                    "Unlock a placement before moving or resizing it.",
                    false,
                ));
            }
            if !changed {
                continue;
            }
            before.push(Geom {
                id: current.id.clone(),
                x: current.x,
                y: current.y,
                width: current.width,
                height: current.height,
                z: current.z,
                zone_id: current.zone_id.clone(),
            });
            after.push(Geom {
                id: movement.id.clone(),
                x: movement.x,
                y: movement.y,
                width: movement.width,
                height: movement.height,
                z: movement.z,
                zone_id: movement.zone_id.clone(),
            });
            tx.execute(
                "UPDATE placements SET x=?1, y=?2, width=?3, height=?4, z=?5, zone_id=?6 WHERE id=?7",
                params![
                    movement.x,
                    movement.y,
                    movement.width,
                    movement.height,
                    movement.z,
                    movement.zone_id,
                    movement.id
                ],
            )
            .map_err(sql_err)?;
        }
        if !after.is_empty() {
            push_event(tx, world_id, &Hist::Move { before, after }, coalesce)?;
        }
        Ok(())
    })
}

pub fn update_object(
    conn: &Connection,
    object_id: &str,
    title: String,
    notes: String,
    url: Option<String>,
) -> Result<(), CommandError> {
    let title = clean_line(&title, 160, "The title")?;
    let notes = clean_notes(&notes)?;
    let row: Option<(String, String, String)> = conn
        .query_row(
            "SELECT kind, title, payload_json FROM objects WHERE id = ?1",
            params![object_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((kind, old_title, payload)) = row else {
        return Err(app("not_found", "That item is no longer stored.", false));
    };
    let (old_notes, old_url) = read_payload(&payload);
    let new_url = if kind == "link" {
        let next = url.unwrap_or(old_url.clone().unwrap_or_default());
        validate_url(&next)?;
        Some(next)
    } else {
        None
    };
    if old_title == title && old_notes == notes && old_url == new_url {
        return Ok(());
    }
    let world_id: Option<String> = conn
        .query_row(
            "SELECT world_id FROM placements WHERE object_id = ?1 ORDER BY id LIMIT 1",
            params![object_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_err)?;
    with_tx(conn, |tx| {
        tx.execute(
            "UPDATE objects SET title=?1, payload_json=?2, updated_at=?3 WHERE id=?4",
            params![title, payload_json(&notes, new_url.as_deref()), now(), object_id],
        )
        .map_err(sql_err)?;
        if let Some(world_id) = &world_id {
            push_event(
                tx,
                world_id,
                &Hist::Edit {
                    object_id: object_id.to_string(),
                    before: ObjectText {
                        title: old_title.clone(),
                        notes: old_notes.clone(),
                        url: old_url.clone(),
                    },
                    after: ObjectText {
                        title: title.clone(),
                        notes: notes.clone(),
                        url: new_url.clone(),
                    },
                },
                false,
            )?;
        }
        Ok(())
    })
}

pub fn remove_placements(conn: &Connection, ids: &[String]) -> Result<(), CommandError> {
    if ids.is_empty() {
        return Ok(());
    }
    if ids.len() > 500 {
        return Err(app("bad_input", "Remove fewer placements at once.", false));
    }
    with_tx(conn, |tx| {
        let mut placements = Vec::new();
        for id in ids {
            placements.push(read_placement(tx, id)?);
        }
        let world_id = placements[0].world_id.clone();
        if placements.iter().any(|placement| placement.world_id != world_id) {
            return Err(app("bad_input", "Remove placements from one desk at a time.", false));
        }
        for placement in &placements {
            tx.execute("DELETE FROM placements WHERE id = ?1", params![placement.id])
                .map_err(sql_err)?;
        }
        push_event(tx, &world_id, &Hist::Remove { placements }, false)?;
        Ok(())
    })
}

pub fn duplicate_placement(conn: &Connection, placement_id: &str, x: f64, y: f64) -> Result<String, CommandError> {
    check_coord(x, "A placement")?;
    check_coord(y, "A placement")?;
    let source = read_placement(conn, placement_id)?;
    let id = Uuid::new_v4().to_string();
    let zone_id = zone_at(conn, &source.world_id, x + source.width / 2.0, y + source.height / 2.0)?;
    let z = next_z(conn, &source.world_id)?;
    let placement = PlacementDto {
        id: id.clone(),
        object_id: source.object_id,
        world_id: source.world_id.clone(),
        zone_id,
        x,
        y,
        width: source.width,
        height: source.height,
        z,
        locked: false,
    };
    with_tx(conn, |tx| {
        insert_placement(tx, &placement)?;
        push_event(
            tx,
            &source.world_id,
            &Hist::Create {
                objects: Vec::new(),
                refs: Vec::new(),
                placements: vec![placement.clone()],
            },
            false,
        )?;
        Ok(())
    })?;
    Ok(id)
}

pub fn set_locked(conn: &Connection, placement_id: &str, locked: bool) -> Result<(), CommandError> {
    let current = read_placement(conn, placement_id)?;
    if current.locked == locked {
        return Ok(());
    }
    with_tx(conn, |tx| {
        tx.execute(
            "UPDATE placements SET locked = ?1 WHERE id = ?2",
            params![locked as i64, placement_id],
        )
        .map_err(sql_err)?;
        push_event(
            tx,
            &current.world_id,
            &Hist::Lock {
                id: placement_id.to_string(),
                before: current.locked,
                after: locked,
            },
            false,
        )?;
        Ok(())
    })
}

fn capture(
    conn: &Connection,
    world_id: &str,
    kind: &str,
    title: String,
    notes: String,
    url: Option<String>,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    require_world(conn, world_id)?;
    check_coord(x, "A placement")?;
    check_coord(y, "A placement")?;
    let title = if title.trim().is_empty() && kind == "link" {
        url.as_deref()
            .unwrap_or("Link")
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .trim_end_matches('/')
            .chars()
            .take(160)
            .collect()
    } else if title.trim().is_empty() {
        "Untitled".to_string()
    } else {
        clean_line(&title, 160, "The title")?
    };
    let notes = clean_notes(&notes)?;
    if kind == "link" {
        let url = url.ok_or_else(|| app("bad_url", "A link needs an http or https address.", false))?;
        validate_url(&url)?;
        return insert_captured(conn, world_id, "link", title, notes, Some(url), None, x, y);
    }
    insert_captured(conn, world_id, "note", title, notes, None, None, x, y)
}

fn insert_captured(
    conn: &Connection,
    world_id: &str,
    kind: &str,
    title: String,
    notes: String,
    url: Option<String>,
    reference: Option<StoredRef>,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    let created = now();
    let object_id = Uuid::new_v4().to_string();
    let placement_id = Uuid::new_v4().to_string();
    let zone_id = zone_at(conn, world_id, x + CARD_W / 2.0, y + CARD_H / 2.0)?;
    let z = next_z(conn, world_id)?;
    let object = StoredObject {
        id: object_id.clone(),
        kind: kind.to_string(),
        title,
        notes,
        url,
        created_at: created.clone(),
        updated_at: created,
        prop: None,
        rotation: 0.0,
    };
    let placement = PlacementDto {
        id: placement_id.clone(),
        object_id: object_id.clone(),
        world_id: world_id.to_string(),
        zone_id,
        x,
        y,
        width: CARD_W,
        height: CARD_H,
        z,
        locked: false,
    };
    let refs = reference.clone().into_iter().collect::<Vec<_>>();
    with_tx(conn, |tx| {
        insert_object_bundle(tx, &object, reference.as_ref())?;
        insert_placement(tx, &placement)?;
        push_event(
            tx,
            world_id,
            &Hist::Create {
                objects: vec![object.clone()],
                refs,
                placements: vec![placement.clone()],
            },
            false,
        )?;
        Ok(())
    })?;
    Ok(placement_id)
}

pub fn capture_note(
    conn: &Connection,
    world_id: &str,
    title: String,
    notes: String,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    capture(conn, world_id, "note", title, notes, None, x, y)
}

pub fn capture_link(
    conn: &Connection,
    world_id: &str,
    url: String,
    title: String,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    capture(conn, world_id, "link", title, String::new(), Some(url), x, y)
}

pub fn place_piece(
    conn: &Connection,
    world_id: &str,
    kind: String,
    title: String,
    prop: String,
    path: Option<String>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, CommandError> {
    require_world(conn, world_id)?;
    check_coord(x, "A placement")?;
    check_coord(y, "A placement")?;
    check_size(width, height, 48.0, 36.0)?;
    let title = clean_line(&title, 160, "The title")?;
    let prop = prop.trim().to_string();
    let path = path.and_then(|value| {
        let trimmed = value.trim().to_string();
        if trimmed.is_empty() { None } else { Some(trimmed) }
    });
    match kind.as_str() {
        "furniture" => {
            if path.is_some() {
                return Err(app("bad_input", "A piece of furniture is not a file.", false));
            }
            if !matches!(prop.as_str(), "desk" | "table" | "cupboard" | "shelf" | "chair" | "lamp" | "plant" | "monitor") {
                return Err(app("bad_input", "Choose a desk, a table, a cupboard, a shelf, a chair, a lamp, a plant, or a monitor.", false));
            }
        }
        "surface" => {
            if prop != "photo" && prop != "sticker" {
                return Err(app("bad_input", "Choose a photo to put on the canvas.", false));
            }
            let path = path.as_deref().ok_or_else(|| {
                app("bad_input", "Choose a photo on this Mac. Somewhere stores a reference, not a copy.", false)
            })?;
            absolute_path(path)?;
        }
        "model" => {
            if prop != "model" {
                return Err(app("bad_input", "Choose a glTF or GLB file.", false));
            }
            let path = path.as_deref().ok_or_else(|| {
                app("bad_input", "Choose a 3D file on this Mac. Somewhere stores a reference, not a copy.", false)
            })?;
            absolute_path(path)?;
        }
        _ => return Err(app("bad_input", "That piece cannot be placed on the canvas.", false)),
    }
    let created = now();
    let object_id = Uuid::new_v4().to_string();
    let reference = if let Some(path) = path {
        let file = absolute_path(&path)?;
        let exists = file.exists();
        Some(StoredRef {
            object_id: object_id.clone(),
            path: file.to_string_lossy().to_string(),
            platform: std::env::consts::OS.to_string(),
            identity_hint: if exists { identity_hint(&file) } else { None },
            status: if exists { "present".to_string() } else { "missing".to_string() },
        })
    } else {
        None
    };
    let object = StoredObject {
        id: object_id.clone(),
        kind,
        title,
        notes: String::new(),
        url: None,
        created_at: created.clone(),
        updated_at: created,
        prop: Some(prop),
        rotation: 0.0,
    };
    let zone_id = zone_at(conn, world_id, x + width / 2.0, y + height / 2.0)?;
    let placement = PlacementDto {
        id: Uuid::new_v4().to_string(),
        object_id: object_id.clone(),
        world_id: world_id.to_string(),
        zone_id,
        x,
        y,
        width,
        height,
        z: next_z(conn, world_id)?,
        locked: false,
    };
    let placement_id = placement.id.clone();
    let refs = reference.clone().into_iter().collect::<Vec<_>>();
    with_tx(conn, |tx| {
        insert_object_bundle(tx, &object, reference.as_ref())?;
        insert_placement(tx, &placement)?;
        push_event(
            tx,
            world_id,
            &Hist::Create {
                objects: vec![object],
                refs,
                placements: vec![placement],
            },
            false,
        )?;
        Ok(())
    })?;
    Ok(placement_id)
}

pub fn set_rotation(conn: &Connection, object_id: &str, rotation: f64) -> Result<(), CommandError> {
    if !rotation.is_finite() || rotation.abs() > 1_000.0 {
        return Err(app("range", "That turn is outside the range this canvas can store.", false));
    }
    let before: Option<f64> = conn
        .query_row("SELECT rotation FROM objects WHERE id = ?1", params![object_id], |row| row.get(0))
        .optional()
        .map_err(sql_err)?;
    let Some(before) = before else {
        return Err(app("not_found", "That item is no longer stored.", false));
    };
    let world_id: Option<String> = conn
        .query_row(
            "SELECT world_id FROM placements WHERE object_id = ?1 ORDER BY id LIMIT 1",
            params![object_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_err)?;
    with_tx(conn, |tx| {
        tx.execute(
            "UPDATE objects SET rotation = ?1, updated_at = ?2 WHERE id = ?3",
            params![rotation, now(), object_id],
        )
        .map_err(sql_err)?;
        if let Some(world_id) = &world_id {
            push_event(
                tx,
                world_id,
                &Hist::Turn {
                    object_id: object_id.to_string(),
                    before,
                    after: rotation,
                },
                false,
            )?;
        }
        Ok(())
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceEntry {
    pub name: String,
    pub path: String,
    pub kind: String,
}

fn home_dir() -> Result<PathBuf, CommandError> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_dir())
        .ok_or_else(|| app("desktop", "Somewhere could not find your home folder.", false))
}

pub fn list_place(place: &str) -> Result<Vec<PlaceEntry>, CommandError> {
    let folder = match place {
        "desktop" => "Desktop",
        "documents" => "Documents",
        "downloads" => "Downloads",
        _ => return Err(app("bad_input", "Choose Desktop, Documents, or Downloads.", false)),
    };
    let dir = home_dir()?.join(folder);
    if !dir.is_dir() {
        return Err(app("missing", "That folder is not on this Mac.", false));
    }
    let mut entries = Vec::new();
    let read = std::fs::read_dir(&dir).map_err(|_| app("desktop", "Somewhere could not open that folder.", true))?;
    for item in read.flatten() {
        if entries.len() >= 400 {
            break;
        }
        let path = item.path();
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "Icon\r" {
            continue;
        }
        entries.push(PlaceEntry {
            name,
            path: path.to_string_lossy().to_string(),
            kind: detect_kind(&path).to_string(),
        });
    }
    entries.sort_by(|a, b| {
        let folders = (b.kind == "folder").cmp(&(a.kind == "folder"));
        folders.then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    entries.truncate(80);
    Ok(entries)
}

pub fn file_thumbnail(conn: &Connection, path: &str, cache_dir: &Path) -> Result<String, CommandError> {
    let file = absolute_path(path)?;
    let known: Option<String> = conn
        .query_row(
            "SELECT path FROM file_refs WHERE path = ?1 LIMIT 1",
            params![file.to_string_lossy().to_string()],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_err)?;
    if known.is_none() || !file.exists() || file.is_dir() {
        return Ok(String::new());
    }
    thumbnail_for(&file, cache_dir)
}

pub fn peek_thumbnail(path: &str, cache_dir: &Path) -> Result<String, CommandError> {
    let file = absolute_path(path)?;
    if !file.exists() || file.is_dir() {
        return Ok(String::new());
    }
    let canonical = file.canonicalize().unwrap_or(file.clone());
    let home = home_dir()?;
    let home_root = home.canonicalize().unwrap_or(home);
    if !canonical.starts_with(&home_root) {
        return Ok(String::new());
    }
    thumbnail_for(&canonical, cache_dir)
}

fn thumbnail_for(file: &Path, cache_dir: &Path) -> Result<String, CommandError> {
    let ext = file
        .extension()
        .and_then(|item| item.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
        return Ok(file.to_string_lossy().to_string());
    }
    if !cfg!(target_os = "macos") {
        return Ok(String::new());
    }
    let mut hash: u64 = 14_695_981_039_346_656_037;
    for byte in file.to_string_lossy().as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(1_099_511_628_211);
    }
    let dir = cache_dir.join(format!("{hash:016x}"));
    std::fs::create_dir_all(&dir).map_err(|_| app("desktop", "Somewhere could not prepare a thumbnail.", true))?;
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let png = entry.path();
            if png.extension().and_then(|item| item.to_str()) == Some("png") {
                let fresh = std::fs::metadata(&png)
                    .and_then(|png_meta| file.metadata().map(|file_meta| png_meta.modified().ok() >= file_meta.modified().ok()))
                    .unwrap_or(false);
                if fresh {
                    return Ok(png.to_string_lossy().to_string());
                }
                let _ = std::fs::remove_file(&png);
            }
        }
    }
    let _ = Command::new("/usr/bin/qlmanage")
        .args(["-t", "-s", "512", "-o"])
        .arg(&dir)
        .arg("--")
        .arg(file)
        .output();
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let png = entry.path();
            if png.extension().and_then(|item| item.to_str()) == Some("png") {
                return Ok(png.to_string_lossy().to_string());
            }
        }
    }
    Ok(String::new())
}

pub fn import_references(
    conn: &Connection,
    world_id: &str,
    paths: Vec<String>,
    x: f64,
    y: f64,
) -> Result<Vec<String>, CommandError> {
    require_world(conn, world_id)?;
    check_coord(x, "A placement")?;
    check_coord(y, "A placement")?;
    if paths.is_empty() {
        return Ok(Vec::new());
    }
    if paths.len() > 100 {
        return Err(app("bad_input", "Drop up to 100 files at a time.", false));
    }
    let created = now();
    let mut bundles = Vec::new();
    for (index, path) in paths.iter().enumerate() {
        let file = absolute_path(path)?;
        let exists = file.exists();
        let kind = if exists {
            detect_kind(&file)
        } else if file.extension().and_then(|ext| ext.to_str()).unwrap_or("").eq_ignore_ascii_case("app") {
            "application"
        } else {
            "file"
        };
        let stem = file
            .file_stem()
            .or_else(|| file.file_name())
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "Untitled file".to_string());
        let title = clean_line(&stem, 160, "The file name").unwrap_or_else(|_| "Untitled file".to_string());
        let object_id = Uuid::new_v4().to_string();
        let placement_id = Uuid::new_v4().to_string();
        let column = (index % 4) as f64;
        let row = (index / 4) as f64;
        let px = x + column * (CARD_W + 24.0);
        let py = y + row * (CARD_H + 24.0);
        check_coord(px, "A placement")?;
        check_coord(py, "A placement")?;
        let object = StoredObject {
            id: object_id.clone(),
            kind: kind.to_string(),
            title,
            notes: String::new(),
            url: None,
            created_at: created.clone(),
            updated_at: created.clone(),
            prop: None,
            rotation: 0.0,
        };
        let reference = StoredRef {
            object_id: object_id.clone(),
            path: file.to_string_lossy().to_string(),
            platform: std::env::consts::OS.to_string(),
            identity_hint: if exists { identity_hint(&file) } else { None },
            status: if exists { "present".to_string() } else { "missing".to_string() },
        };
        let zone_id = zone_at(conn, world_id, px + CARD_W / 2.0, py + CARD_H / 2.0)?;
        let placement = PlacementDto {
            id: placement_id,
            object_id,
            world_id: world_id.to_string(),
            zone_id,
            x: px,
            y: py,
            width: CARD_W,
            height: CARD_H,
            z: 0,
            locked: false,
        };
        bundles.push((object, reference, placement));
    }
    let base_z = next_z(conn, world_id)?;
    with_tx(conn, |tx| {
        let mut objects = Vec::new();
        let mut refs = Vec::new();
        let mut placements = Vec::new();
        for (index, (object, reference, mut placement)) in bundles.into_iter().enumerate() {
            placement.z = base_z + index as i64;
            insert_object_bundle(tx, &object, Some(&reference))?;
            insert_placement(tx, &placement)?;
            objects.push(object);
            refs.push(reference);
            placements.push(placement);
        }
        push_event(
            tx,
            world_id,
            &Hist::Create {
                objects,
                refs,
                placements,
            },
            false,
        )?;
        Ok(())
    })?;
    Ok(paths)
}

pub fn relink_reference(conn: &Connection, object_id: &str, path: String) -> Result<(), CommandError> {
    let file = absolute_path(&path)?;
    if !file.exists() {
        return Err(app(
            "missing",
            "Nothing is at that path. Choose the file again.",
            false,
        ));
    }
    let previous: Option<(String, Option<String>, String)> = conn
        .query_row(
            "SELECT f.path, f.identity_hint, o.kind FROM file_refs f JOIN objects o ON o.id = f.object_id WHERE f.object_id = ?1",
            params![object_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((before_path, before_hint, before_kind)) = previous else {
        return Err(app("not_found", "That item is not a file reference.", false));
    };
    let kind = detect_kind(&file).to_string();
    let hint = identity_hint(&file);
    let after_path = file.to_string_lossy().to_string();
    let world_id: Option<String> = conn
        .query_row(
            "SELECT world_id FROM placements WHERE object_id = ?1 ORDER BY id LIMIT 1",
            params![object_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql_err)?;
    with_tx(conn, |tx| {
        tx.execute(
            "UPDATE file_refs SET path=?1, platform=?2, identity_hint=?3, status='present' WHERE object_id=?4",
            params![after_path, std::env::consts::OS, hint, object_id],
        )
        .map_err(sql_err)?;
        tx.execute(
            "UPDATE objects SET kind=?1, updated_at=?2 WHERE id=?3",
            params![kind, now(), object_id],
        )
        .map_err(sql_err)?;
        if let Some(world_id) = &world_id {
            push_event(
                tx,
                world_id,
                &Hist::Relink {
                    object_id: object_id.to_string(),
                    before_path,
                    after_path: after_path.clone(),
                    before_kind,
                    after_kind: kind.clone(),
                    before_hint,
                    after_hint: hint.clone(),
                },
                false,
            )?;
        }
        Ok(())
    })
}

pub fn place_object(conn: &Connection, object_id: &str, world_id: &str, x: f64, y: f64) -> Result<String, CommandError> {
    require_world(conn, world_id)?;
    check_coord(x, "A placement")?;
    check_coord(y, "A placement")?;
    let exists: Option<String> = conn
        .query_row("SELECT id FROM objects WHERE id = ?1", params![object_id], |row| row.get(0))
        .optional()
        .map_err(sql_err)?;
    if exists.is_none() {
        return Err(app("not_found", "That item is no longer stored.", false));
    }
    let id = Uuid::new_v4().to_string();
    let zone_id = zone_at(conn, world_id, x + CARD_W / 2.0, y + CARD_H / 2.0)?;
    let placement = PlacementDto {
        id: id.clone(),
        object_id: object_id.to_string(),
        world_id: world_id.to_string(),
        zone_id,
        x,
        y,
        width: CARD_W,
        height: CARD_H,
        z: next_z(conn, world_id)?,
        locked: false,
    };
    with_tx(conn, |tx| {
        insert_placement(tx, &placement)?;
        push_event(
            tx,
            world_id,
            &Hist::Create {
                objects: Vec::new(),
                refs: Vec::new(),
                placements: vec![placement.clone()],
            },
            false,
        )?;
        Ok(())
    })?;
    Ok(id)
}

pub fn search_objects(
    conn: &Connection,
    query: String,
    world_id: Option<String>,
) -> Result<Vec<SearchHit>, CommandError> {
    let query = query.trim().to_string();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    if query.chars().count() > 120 {
        return Err(app("bad_input", "Search with a shorter phrase.", false));
    }
    let pattern = like_contains(&query);
    let sql = "SELECT o.id, o.kind, o.title, o.payload_json, f.path, f.status,
            p.id, p.world_id, w.name, z.label
         FROM objects o
         LEFT JOIN file_refs f ON f.object_id = o.id
         LEFT JOIN placements p ON p.object_id = o.id
         LEFT JOIN worlds w ON w.id = p.world_id
         LEFT JOIN zones z ON z.id = p.zone_id
         WHERE (o.title LIKE ?1 ESCAPE '\\'
            OR json_extract(o.payload_json, '$.notes') LIKE ?1 ESCAPE '\\'
            OR IFNULL(z.label, '') LIKE ?1 ESCAPE '\\'
            OR IFNULL(f.path, '') LIKE ?1 ESCAPE '\\')
           AND (?2 IS NULL OR p.world_id = ?2)
         LIMIT 80";
    let mut stmt = conn.prepare(sql).map_err(sql_err)?;
    let rows = stmt
        .query_map(params![pattern, world_id], map_hit)
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)?;
    let mut hits = rows;
    let needle = query.to_lowercase();
    hits.sort_by(|a, b| {
        let rank = |hit: &SearchHit| {
            let title = hit.title.to_lowercase();
            if title == needle {
                0
            } else if title.starts_with(&needle) {
                1
            } else {
                2
            }
        };
        rank(a).cmp(&rank(b)).then(a.title.cmp(&b.title))
    });
    hits.truncate(40);
    Ok(hits)
}

fn map_hit(row: &rusqlite::Row<'_>) -> rusqlite::Result<SearchHit> {
    let payload: String = row.get(3)?;
    let (notes, _) = read_payload(&payload);
    let path: Option<String> = row.get(4)?;
    let status: Option<String> = row.get(5)?;
    Ok(SearchHit {
        object_id: row.get(0)?,
        kind: row.get(1)?,
        title: row.get(2)?,
        path: path.clone(),
        file_name: path.as_deref().map(file_name_of),
        status: status.unwrap_or_else(|| "ready".to_string()),
        placement_id: row.get(6)?,
        world_id: row.get(7)?,
        world_name: row.get(8)?,
        zone_label: row.get(9)?,
        snippet: snippet_of(&notes),
    })
}

fn like_contains(query: &str) -> String {
    let mut pattern = String::from('%');
    for ch in query.chars() {
        if ch == '%' || ch == '_' || ch == '\\' {
            pattern.push('\\');
        }
        pattern.push(ch);
    }
    pattern.push('%');
    pattern
}

pub fn list_missing(conn: &Connection) -> Result<Vec<SearchHit>, CommandError> {
    let mut stmt = conn
        .prepare(
            "SELECT o.id, o.kind, o.title, o.payload_json, f.path, f.status,
                p.id, p.world_id, w.name, z.label
             FROM file_refs f
             JOIN objects o ON o.id = f.object_id
             LEFT JOIN placements p ON p.object_id = o.id
             LEFT JOIN worlds w ON w.id = p.world_id
             LEFT JOIN zones z ON z.id = p.zone_id
             WHERE f.status = 'missing'
             ORDER BY o.title
             LIMIT 200",
        )
        .map_err(sql_err)?;
    stmt.query_map([], map_hit)
        .map_err(sql_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sql_err)
}

pub fn undo(conn: &Connection, world_id: &str) -> Result<bool, CommandError> {
    require_world(conn, world_id)?;
    with_tx(conn, |tx| {
        let row: Option<(i64, String)> = tx
            .query_row(
                "SELECT id, payload_json FROM events WHERE world_id = ?1 AND undone = 0 ORDER BY id DESC LIMIT 1",
                params![world_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(sql_err)?;
        let Some((id, payload)) = row else {
            return Ok(false);
        };
        let hist: Hist = serde_json::from_str(&payload).map_err(|_| {
            app("sqlite", "An older edit could not be read. It was left unchanged.", false)
        })?;
        apply_hist(tx, &hist, false)?;
        tx.execute("UPDATE events SET undone = 1 WHERE id = ?1", params![id])
            .map_err(sql_err)?;
        Ok(true)
    })
}

pub fn redo(conn: &Connection, world_id: &str) -> Result<bool, CommandError> {
    require_world(conn, world_id)?;
    with_tx(conn, |tx| {
        let row: Option<(i64, String)> = tx
            .query_row(
                "SELECT id, payload_json FROM events WHERE world_id = ?1 AND undone = 1 ORDER BY id ASC LIMIT 1",
                params![world_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(sql_err)?;
        let Some((id, payload)) = row else {
            return Ok(false);
        };
        let hist: Hist = serde_json::from_str(&payload).map_err(|_| {
            app("sqlite", "An older edit could not be read. It was left unchanged.", false)
        })?;
        apply_hist(tx, &hist, true)?;
        tx.execute("UPDATE events SET undone = 0 WHERE id = ?1", params![id])
            .map_err(sql_err)?;
        Ok(true)
    })
}

pub fn rename_world(conn: &Connection, world_id: &str, name: String) -> Result<(), CommandError> {
    require_world(conn, world_id)?;
    let name = clean_line(&name, 120, "The desk name")?;
    conn.execute("UPDATE worlds SET name = ?1 WHERE id = ?2", params![name, world_id])
        .map_err(sql_err)?;
    Ok(())
}

pub fn archive_world(conn: &Connection, world_id: &str, archived: bool) -> Result<(), CommandError> {
    require_world(conn, world_id)?;
    let stamp: Option<String> = if archived { Some(now()) } else { None };
    conn.execute(
        "UPDATE worlds SET archived_at = ?1 WHERE id = ?2",
        params![stamp, world_id],
    )
    .map_err(sql_err)?;
    Ok(())
}

pub fn delete_world(conn: &Connection, world_id: &str) -> Result<(), CommandError> {
    require_world(conn, world_id)?;
    with_tx(conn, |tx| {
        let mut stmt = tx
            .prepare("SELECT DISTINCT object_id FROM placements WHERE world_id = ?1")
            .map_err(sql_err)?;
        let object_ids = stmt
            .query_map(params![world_id], |row| row.get::<_, String>(0))
            .map_err(sql_err)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(sql_err)?;
        tx.execute("DELETE FROM events WHERE world_id = ?1", params![world_id])
            .map_err(sql_err)?;
        tx.execute("DELETE FROM worlds WHERE id = ?1", params![world_id])
            .map_err(sql_err)?;
        for object_id in object_ids {
            let left: i64 = tx
                .query_row(
                    "SELECT COUNT(*) FROM placements WHERE object_id = ?1",
                    params![object_id],
                    |row| row.get(0),
                )
                .map_err(sql_err)?;
            if left == 0 {
                tx.execute("DELETE FROM objects WHERE id = ?1", params![object_id])
                    .map_err(sql_err)?;
            }
        }
        Ok(())
    })
}

pub fn duplicate_world(conn: &Connection, world_id: &str) -> Result<String, CommandError> {
    let graph = get_world(conn, world_id)?;
    let name = {
        let base = format!("{} copy", graph.world.name);
        if base.chars().count() > 120 {
            graph.world.name.chars().take(120).collect()
        } else {
            base
        }
    };
    let mut zone_map = HashMap::new();
    let zones = graph
        .zones
        .iter()
        .map(|zone| {
            let id = Uuid::new_v4().to_string();
            zone_map.insert(zone.id.clone(), id.clone());
            NewZone {
                id,
                parent_id: zone.parent_id.clone(),
                label: zone.label.clone(),
                x: zone.x,
                y: zone.y,
                width: zone.width,
                height: zone.height,
                color: zone.color.clone(),
                icon: zone.icon.clone(),
            }
        })
        .collect::<Vec<_>>();
    let zones = zones
        .into_iter()
        .map(|mut zone| {
            zone.parent_id = zone.parent_id.and_then(|parent| zone_map.get(&parent).cloned());
            zone
        })
        .collect();
    let placements = graph
        .placements
        .iter()
        .map(|placement| NewPlacement {
            id: Uuid::new_v4().to_string(),
            object_id: placement.object_id.clone(),
            zone_id: placement.zone_id.as_ref().and_then(|zone| zone_map.get(zone).cloned()),
            x: placement.x,
            y: placement.y,
            width: placement.width,
            height: placement.height,
            z: placement.z,
            locked: placement.locked,
        })
        .collect();
    duplicate_sharing_objects(conn, &name, &graph.camera, zones, placements)
}

fn duplicate_sharing_objects(
    conn: &Connection,
    name: &str,
    camera: &CameraDto,
    zones: Vec<NewZone>,
    placements: Vec<NewPlacement>,
) -> Result<String, CommandError> {
    let world_id = Uuid::new_v4().to_string();
    let created = now();
    with_tx(conn, |tx| {
        tx.execute(
            "INSERT INTO worlds (id, name, theme_id, created_at, archived_at) VALUES (?1, ?2, NULL, ?3, NULL)",
            params![world_id, name, created],
        )
        .map_err(sql_err)?;
        for zone in &zones {
            tx.execute(
                "INSERT INTO zones (id, world_id, parent_id, label, x, y, width, height, color, icon)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    zone.id,
                    world_id,
                    zone.parent_id,
                    zone.label,
                    zone.x,
                    zone.y,
                    zone.width,
                    zone.height,
                    zone.color,
                    zone.icon
                ],
            )
            .map_err(sql_err)?;
        }
        for placement in &placements {
            tx.execute(
                "INSERT INTO placements (id, object_id, world_id, zone_id, x, y, width, height, z, locked)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    placement.id,
                    placement.object_id,
                    world_id,
                    placement.zone_id,
                    placement.x,
                    placement.y,
                    placement.width,
                    placement.height,
                    placement.z,
                    placement.locked as i64
                ],
            )
            .map_err(sql_err)?;
        }
        tx.execute(
            "INSERT INTO cameras (world_id, x, y, zoom) VALUES (?1, ?2, ?3, ?4)",
            params![world_id, camera.x, camera.y, camera.zoom],
        )
        .map_err(sql_err)?;
        Ok(())
    })?;
    Ok(world_id)
}

pub fn create_zone(conn: &Connection, world_id: &str, label: String) -> Result<String, CommandError> {
    require_world(conn, world_id)?;
    let label = clean_line(&label, 80, "The room name")?;
    let edge: f64 = conn
        .query_row(
            "SELECT COALESCE(MAX(x + width), 80) FROM zones WHERE world_id = ?1",
            params![world_id],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM zones WHERE world_id = ?1",
            params![world_id],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    let color = COLORS[(count as usize) % COLORS.len()];
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO zones (id, world_id, parent_id, label, x, y, width, height, color, icon)
         VALUES (?1, ?2, NULL, ?3, ?4, 140, 520, 360, ?5, 'square')",
        params![id, world_id, label, edge + 80.0, color],
    )
    .map_err(sql_err)?;
    Ok(id)
}

pub fn update_zone(
    conn: &Connection,
    zone_id: &str,
    label: String,
    color: String,
    icon: String,
) -> Result<(), CommandError> {
    let label = clean_line(&label, 80, "The room name")?;
    check_color(&color)?;
    check_icon(&icon)?;
    let previous: Option<(String, String)> = conn
        .query_row(
            "SELECT label, world_id FROM zones WHERE id = ?1",
            params![zone_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((before, world_id)) = previous else {
        return Err(app("not_found", "That room is no longer on the desk.", false));
    };
    with_tx(conn, |tx| {
        tx.execute(
            "UPDATE zones SET label=?1, color=?2, icon=?3 WHERE id=?4",
            params![label, color, icon, zone_id],
        )
        .map_err(sql_err)?;
        if before != label {
            push_event(
                tx,
                &world_id,
                &Hist::ZoneName {
                    zone_id: zone_id.to_string(),
                    before,
                    after: label.clone(),
                },
                false,
            )?;
        }
        Ok(())
    })
}

pub fn place_shape(
    conn: &Connection,
    world_id: &str,
    label: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, CommandError> {
    require_world(conn, world_id)?;
    let label = clean_line(&label, 80, "The section name")?;
    check_coord(x, "A section")?;
    check_coord(y, "A section")?;
    check_size(width, height, 80.0, 80.0)?;
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM zones WHERE world_id = ?1",
            params![world_id],
            |row| row.get(0),
        )
        .map_err(sql_err)?;
    if count >= 200 {
        return Err(app("range", "This canvas already has 200 sections.", false));
    }
    let color = COLORS[(count as usize) % COLORS.len()];
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO zones (id, world_id, parent_id, label, x, y, width, height, color, icon)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7, ?8, 'square')",
        params![id, world_id, label, x, y, width, height, color],
    )
    .map_err(sql_err)?;
    Ok(id)
}

pub fn move_zone(conn: &Connection, zone_id: &str, x: f64, y: f64) -> Result<(), CommandError> {
    move_section(conn, zone_id, x, y, Vec::new())
}

pub fn move_section(
    conn: &Connection,
    zone_id: &str,
    x: f64,
    y: f64,
    moves: Vec<PlacementMove>,
) -> Result<(), CommandError> {
    check_coord(x, "A section")?;
    check_coord(y, "A section")?;
    let previous: Option<(f64, f64, String)> = conn
        .query_row(
            "SELECT x, y, world_id FROM zones WHERE id = ?1",
            params![zone_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((before_x, before_y, world_id)) = previous else {
        return Err(app("not_found", "That section is no longer on the canvas.", false));
    };
    let mut before = Vec::new();
    let mut after = Vec::new();
    for movement in &moves {
        check_coord(movement.x, "A placement")?;
        check_coord(movement.y, "A placement")?;
        check_size(movement.width, movement.height, 48.0, 36.0)?;
        let current = read_placement(conn, &movement.id)?;
        if current.world_id != world_id {
            return Err(app("bad_input", "That placement belongs to another desk.", false));
        }
        before.push(Geom {
            id: current.id.clone(),
            x: current.x,
            y: current.y,
            width: current.width,
            height: current.height,
            z: current.z,
            zone_id: current.zone_id.clone(),
        });
        after.push(Geom {
            id: movement.id.clone(),
            x: movement.x,
            y: movement.y,
            width: movement.width,
            height: movement.height,
            z: movement.z,
            zone_id: movement.zone_id.clone(),
        });
    }
    with_tx(conn, |tx| {
        tx.execute("UPDATE zones SET x=?1, y=?2 WHERE id=?3", params![x, y, zone_id])
            .map_err(sql_err)?;
        for geom in &after {
            let zone = live_zone(tx, geom.zone_id.as_deref())?;
            tx.execute(
                "UPDATE placements SET x=?1, y=?2, width=?3, height=?4, z=?5, zone_id=?6 WHERE id=?7",
                params![geom.x, geom.y, geom.width, geom.height, geom.z, zone, geom.id],
            )
            .map_err(sql_err)?;
        }
        push_event(
            tx,
            &world_id,
            &Hist::SectionMove {
                zone_id: zone_id.to_string(),
                before_x,
                before_y,
                after_x: x,
                after_y: y,
                before,
                after,
            },
            false,
        )?;
        Ok(())
    })
}

pub fn delete_zone(conn: &Connection, zone_id: &str) -> Result<(), CommandError> {
    let changed = conn
        .execute("DELETE FROM zones WHERE id = ?1", params![zone_id])
        .map_err(sql_err)?;
    if changed == 0 {
        return Err(app("not_found", "That room is no longer on the desk.", false));
    }
    Ok(())
}

pub fn export_world(conn: &Connection, world_id: &str) -> Result<Manifest, CommandError> {
    let graph = get_world(conn, world_id)?;
    Ok(Manifest {
        format: "somewhere-world".to_string(),
        version: 1,
        exported_at: now(),
        name: graph.world.name,
        camera: graph.camera,
        zones: graph
            .zones
            .into_iter()
            .map(|zone| NewZone {
                id: zone.id,
                parent_id: zone.parent_id,
                label: zone.label,
                x: zone.x,
                y: zone.y,
                width: zone.width,
                height: zone.height,
                color: zone.color,
                icon: zone.icon,
            })
            .collect(),
        objects: graph
            .objects
            .into_iter()
            .map(|object| NewObject {
                id: object.id,
                kind: object.kind,
                title: object.title,
                notes: object.notes,
                url: object.url,
                path: object.path,
                prop: object.prop,
                rotation: object.rotation,
            })
            .collect(),
        placements: graph
            .placements
            .into_iter()
            .map(|placement| NewPlacement {
                id: placement.id,
                object_id: placement.object_id,
                zone_id: placement.zone_id,
                x: placement.x,
                y: placement.y,
                width: placement.width,
                height: placement.height,
                z: placement.z,
                locked: placement.locked,
            })
            .collect(),
    })
}

pub fn import_world(conn: &Connection, manifest: Manifest) -> Result<String, CommandError> {
    if manifest.format != "somewhere-world" {
        return Err(app("bad_input", "That file is not a Somewhere desk export.", false));
    }
    if manifest.version != 1 {
        return Err(app(
            "bad_input",
            "This file was made by a different Somewhere format. It was not imported.",
            false,
        ));
    }
    create_world(
        conn,
        NewWorld {
            name: manifest.name,
            camera: manifest.camera,
            zones: manifest.zones,
            objects: manifest.objects,
            placements: manifest.placements,
        },
    )
}

pub fn open_plan(conn: &Connection, object_id: &str) -> Result<OpenPlan, CommandError> {
    let row: Option<(String, String, String)> = conn
        .query_row(
            "SELECT o.kind, o.title, o.payload_json FROM objects o WHERE o.id = ?1",
            params![object_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((kind, title, payload)) = row else {
        return Err(app("not_found", "That item is no longer stored.", false));
    };
    if kind == "link" {
        let (_, url) = read_payload(&payload);
        let url = url.ok_or_else(|| app("bad_url", "This link has no address.", false))?;
        validate_url(&url)?;
        return Ok(OpenPlan {
            action: "url".to_string(),
            target: url,
            title,
        });
    }
    if kind == "note" {
        return Err(app(
            "bad_input",
            "Notes stay on the canvas.",
            false,
        ));
    }
    let reference: Option<(String, String)> = conn
        .query_row(
            "SELECT path, status FROM file_refs WHERE object_id = ?1",
            params![object_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(sql_err)?;
    let Some((path, status)) = reference else {
        return Err(app("missing", "This item has no file reference.", false));
    };
    if status == "missing" || !Path::new(&path).exists() {
        let _ = conn.execute(
            "UPDATE file_refs SET status = 'missing' WHERE object_id = ?1",
            params![object_id],
        );
        return Err(app(
            "missing",
            "The original was not found at the last path. Relink it, then open it.",
            false,
        ));
    }
    let action = if kind == "application" || detect_kind(Path::new(&path)) == "application" {
        "confirm-app"
    } else {
        "path"
    };
    Ok(OpenPlan {
        action: action.to_string(),
        target: path,
        title,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory() -> Connection {
        open_memory().expect("memory db")
    }

    fn note_world() -> NewWorld {
        NewWorld {
            name: "Desk".into(),
            camera: CameraDto { x: 400.0, y: 300.0, zoom: 1.0 },
            zones: vec![NewZone {
                id: "zone-desk".into(),
                parent_id: None,
                label: "Desk".into(),
                x: 40.0,
                y: 40.0,
                width: 800.0,
                height: 500.0,
                color: "bone".into(),
                icon: "desk".into(),
            }],
            objects: vec![NewObject {
                id: "obj-note".into(),
                kind: "note".into(),
                title: "Passport".into(),
                notes: "Navy cover. Expires March 2028.".into(),
                url: None,
                path: None,
                prop: None,
                rotation: 0.0,
            }],
            placements: vec![NewPlacement {
                id: "place-1".into(),
                object_id: "obj-note".into(),
                zone_id: Some("zone-desk".into()),
                x: 120.0,
                y: 140.0,
                width: 200.0,
                height: 132.0,
                z: 1,
                locked: false,
            }],
        }
    }

    #[test]
    fn remove_keeps_the_object_and_undo_restores_the_place() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let placement_id = graph.placements[0].id.clone();
        remove_placements(&conn, &[placement_id]).unwrap();
        let objects: i64 = conn
            .query_row("SELECT COUNT(*) FROM objects", [], |row| row.get(0))
            .unwrap();
        assert_eq!(objects, 1);
        assert!(get_world(&conn, &world_id).unwrap().placements.is_empty());
        assert!(undo(&conn, &world_id).unwrap());
        assert_eq!(get_world(&conn, &world_id).unwrap().placements.len(), 1);
    }

    #[test]
    fn move_undo_restores_coordinates() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let placement = &graph.placements[0];
        move_placements(
            &conn,
            &world_id,
            vec![PlacementMove {
                id: placement.id.clone(),
                x: 300.0,
                y: 260.0,
                width: placement.width,
                height: placement.height,
                z: placement.z,
                zone_id: placement.zone_id.clone(),
            }],
            false,
        )
        .unwrap();
        let moved = get_world(&conn, &world_id).unwrap();
        assert!((moved.placements[0].x - 300.0).abs() < 0.01);
        undo(&conn, &world_id).unwrap();
        let restored = get_world(&conn, &world_id).unwrap();
        assert!((restored.placements[0].x - 120.0).abs() < 0.01);
    }

    #[test]
    fn bad_link_writes_nothing() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let error = capture_link(&conn, &world_id, "javascript:alert(1)".into(), "Nope".into(), 10.0, 10.0)
            .unwrap_err();
        assert_eq!(error.code, "bad_url");
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM objects", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn broken_graph_rolls_back() {
        let conn = memory();
        let mut world = note_world();
        world.placements[0].object_id = "missing-object".into();
        assert!(create_world(&conn, world).is_err());
        let worlds: i64 = conn
            .query_row("SELECT COUNT(*) FROM worlds", [], |row| row.get(0))
            .unwrap();
        assert_eq!(worlds, 0);
    }

    #[test]
    fn import_references_original_and_ghost() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let dir = std::env::temp_dir().join(format!("somewhere-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("tickets.pdf");
        std::fs::write(&file, b"reference-only").unwrap();
        import_references(&conn, &world_id, vec![file.to_string_lossy().to_string()], 40.0, 40.0).unwrap();
        assert!(file.exists());
        std::fs::remove_file(&file).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let imported = graph.objects.iter().find(|object| object.kind == "file").unwrap();
        assert_eq!(imported.status, "missing");
        let placement = graph
            .placements
            .iter()
            .find(|placement| placement.object_id == imported.id)
            .unwrap();
        remove_placements(&conn, &[placement.id.clone()]).unwrap();
        let still: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM objects WHERE id = ?1",
                params![imported.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(still, 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn locked_move_is_rejected() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let placement = &graph.placements[0];
        set_locked(&conn, &placement.id, true).unwrap();
        let error = move_placements(
            &conn,
            &world_id,
            vec![PlacementMove {
                id: placement.id.clone(),
                x: 500.0,
                y: placement.y,
                width: placement.width,
                height: placement.height,
                z: placement.z,
                zone_id: placement.zone_id.clone(),
            }],
            false,
        )
        .unwrap_err();
        assert_eq!(error.code, "conflict");
        let current = get_world(&conn, &world_id).unwrap();
        assert!((current.placements[0].x - 120.0).abs() < 0.01);
    }

    #[test]
    fn search_finds_a_note_and_ranks_exact_title() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        capture_note(&conn, &world_id, "Passport photo".into(), "square".into(), 400.0, 200.0).unwrap();
        let hits = search_objects(&conn, "Passport".into(), Some(world_id)).unwrap();
        assert_eq!(hits[0].title, "Passport");
        assert!(hits.iter().any(|hit| hit.snippet.contains("Navy cover")));
    }

    #[test]
    fn active_world_survives_without_webview_storage() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        set_active_world(&conn, &world_id).unwrap();
        assert_eq!(active_world(&conn).unwrap().as_deref(), Some(world_id.as_str()));
    }

    #[test]
    fn rotation_and_section_rename_undo() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let before = get_world(&conn, &world_id).unwrap();
        set_rotation(&conn, &before.objects[0].id, 1.2).unwrap();
        update_zone(&conn, &before.zones[0].id, "Studio".into(), "bone".into(), "desk".into()).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        assert!((graph.objects[0].rotation - 1.2).abs() < 0.001);
        assert_eq!(graph.zones[0].label, "Studio");
        undo(&conn, &world_id).unwrap();
        undo(&conn, &world_id).unwrap();
        let restored = get_world(&conn, &world_id).unwrap();
        assert!((restored.objects[0].rotation - 0.0).abs() < 0.001);
        assert_eq!(restored.zones[0].label, "Desk");
    }

    #[test]
    fn section_move_undo_restores_the_section_and_its_contents() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let placement = &graph.placements[0];
        move_section(
            &conn,
            &graph.zones[0].id,
            80.0,
            90.0,
            vec![PlacementMove {
                id: placement.id.clone(),
                x: 160.0,
                y: 190.0,
                width: placement.width,
                height: placement.height,
                z: placement.z,
                zone_id: placement.zone_id.clone(),
            }],
        )
        .unwrap();
        undo(&conn, &world_id).unwrap();
        let restored = get_world(&conn, &world_id).unwrap();
        assert!((restored.zones[0].x - 40.0).abs() < 0.01);
        assert!((restored.placements[0].x - 120.0).abs() < 0.01);
    }

    #[test]
    fn rename_follows_only_a_unique_identity_match() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let dir = std::env::temp_dir().join(format!("somewhere-follow-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("proposal.pdf");
        std::fs::write(&file, b"same-bytes").unwrap();
        let stamp = |path: &std::path::Path| {
            let status = std::process::Command::new("touch")
                .args(["-t", "202601011200.00", path.to_str().unwrap()])
                .status()
                .unwrap();
            assert!(status.success());
        };
        stamp(&file);
        import_references(&conn, &world_id, vec![file.to_string_lossy().to_string()], 40.0, 40.0).unwrap();
        let renamed = dir.join("proposal-final.pdf");
        std::fs::rename(&file, &renamed).unwrap();
        refresh_references(&conn).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let imported = graph.objects.iter().find(|object| object.path.is_some()).unwrap();
        assert_eq!(imported.status, "present");
        assert_eq!(imported.path.as_deref(), Some(renamed.to_string_lossy().as_ref()));
        let moved = dir.join("proposal-moved.pdf");
        let twin = dir.join("proposal-copy.pdf");
        std::fs::rename(&renamed, &moved).unwrap();
        std::fs::copy(&moved, &twin).unwrap();
        stamp(&moved);
        stamp(&twin);
        refresh_references(&conn).unwrap();
        let after = get_world(&conn, &world_id).unwrap();
        let still = after.objects.iter().find(|object| object.id == imported.id).unwrap();
        assert_eq!(still.status, "missing");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn relink_undo_restores_the_previous_path() {
        let conn = memory();
        let world_id = create_world(&conn, note_world()).unwrap();
        let dir = std::env::temp_dir().join(format!("somewhere-relink-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = dir.join("one.pdf");
        let second = dir.join("two.pdf");
        std::fs::write(&first, b"one").unwrap();
        std::fs::write(&second, b"two").unwrap();
        import_references(&conn, &world_id, vec![first.to_string_lossy().to_string()], 40.0, 40.0).unwrap();
        let graph = get_world(&conn, &world_id).unwrap();
        let imported = graph.objects.iter().find(|object| object.path.is_some()).unwrap();
        relink_reference(&conn, &imported.id, second.to_string_lossy().to_string()).unwrap();
        undo(&conn, &world_id).unwrap();
        let restored = get_world(&conn, &world_id).unwrap();
        let object = restored.objects.iter().find(|item| item.id == imported.id).unwrap();
        assert_eq!(object.path.as_deref(), Some(first.to_string_lossy().as_ref()));
        assert!(first.exists());
        assert!(second.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
