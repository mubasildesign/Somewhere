mod db;
mod error;

use db::{
    CameraDto, Db, Manifest, NewWorld, OpenPlan, PlaceEntry, PlacementMove, SearchHit, StorageInfo, WorldGraph,
    WorldSummary,
};
use error::CommandError;
use tauri::Manager;
use tauri::State;

fn lock<'a>(db: &'a State<'a, Db>) -> Result<std::sync::MutexGuard<'a, rusqlite::Connection>, CommandError> {
    db.conn.lock().map_err(|_| {
        CommandError::new(
            "sqlite",
            "The database was busy. Try that again.",
            true,
        )
    })
}

#[tauri::command]
fn storage_info(db: State<Db>) -> StorageInfo {
    StorageInfo {
        engine: "sqlite".to_string(),
        path: db.path.clone(),
    }
}

#[tauri::command]
fn list_worlds(db: State<Db>) -> Result<Vec<WorldSummary>, CommandError> {
    db::list_worlds(&*lock(&db)?)
}

#[tauri::command]
fn active_world(db: State<Db>) -> Result<Option<String>, CommandError> {
    db::active_world(&*lock(&db)?)
}

#[tauri::command]
fn set_active_world(db: State<Db>, world_id: String) -> Result<(), CommandError> {
    db::set_active_world(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn create_world(db: State<Db>, world: NewWorld) -> Result<String, CommandError> {
    db::create_world(&*lock(&db)?, world)
}

#[tauri::command]
fn get_world(db: State<Db>, world_id: String) -> Result<WorldGraph, CommandError> {
    db::get_world(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn save_camera(db: State<Db>, world_id: String, camera: CameraDto) -> Result<(), CommandError> {
    db::save_camera(&*lock(&db)?, &world_id, camera)
}

#[tauri::command]
fn move_placements(
    db: State<Db>,
    world_id: String,
    moves: Vec<PlacementMove>,
    coalesce: bool,
) -> Result<(), CommandError> {
    db::move_placements(&*lock(&db)?, &world_id, moves, coalesce)
}

#[tauri::command]
fn update_object(
    db: State<Db>,
    object_id: String,
    title: String,
    notes: String,
    url: Option<String>,
) -> Result<(), CommandError> {
    db::update_object(&*lock(&db)?, &object_id, title, notes, url)
}

#[tauri::command]
fn remove_placements(db: State<Db>, ids: Vec<String>) -> Result<(), CommandError> {
    db::remove_placements(&*lock(&db)?, &ids)
}

#[tauri::command]
fn duplicate_placement(db: State<Db>, placement_id: String, x: f64, y: f64) -> Result<String, CommandError> {
    db::duplicate_placement(&*lock(&db)?, &placement_id, x, y)
}

#[tauri::command]
fn set_locked(db: State<Db>, placement_id: String, locked: bool) -> Result<(), CommandError> {
    db::set_locked(&*lock(&db)?, &placement_id, locked)
}

#[tauri::command]
fn capture_note(
    db: State<Db>,
    world_id: String,
    title: String,
    notes: String,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    db::capture_note(&*lock(&db)?, &world_id, title, notes, x, y)
}

#[tauri::command]
fn capture_link(
    db: State<Db>,
    world_id: String,
    url: String,
    title: String,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    db::capture_link(&*lock(&db)?, &world_id, url, title, x, y)
}

#[tauri::command]
fn import_references(
    db: State<Db>,
    world_id: String,
    paths: Vec<String>,
    x: f64,
    y: f64,
) -> Result<Vec<String>, CommandError> {
    db::import_references(&*lock(&db)?, &world_id, paths, x, y)
}

#[tauri::command]
fn relink_reference(db: State<Db>, object_id: String, path: String) -> Result<(), CommandError> {
    db::relink_reference(&*lock(&db)?, &object_id, path)
}

#[tauri::command]
fn place_object(
    db: State<Db>,
    object_id: String,
    world_id: String,
    x: f64,
    y: f64,
) -> Result<String, CommandError> {
    db::place_object(&*lock(&db)?, &object_id, &world_id, x, y)
}

#[tauri::command]
fn search_objects(
    db: State<Db>,
    query: String,
    world_id: Option<String>,
) -> Result<Vec<SearchHit>, CommandError> {
    db::search_objects(&*lock(&db)?, query, world_id)
}

#[tauri::command]
fn list_missing(db: State<Db>) -> Result<Vec<SearchHit>, CommandError> {
    db::list_missing(&*lock(&db)?)
}

#[tauri::command]
fn refresh_references(db: State<Db>) -> Result<usize, CommandError> {
    db::refresh_references(&*lock(&db)?)
}

#[tauri::command]
fn undo(db: State<Db>, world_id: String) -> Result<bool, CommandError> {
    db::undo(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn redo(db: State<Db>, world_id: String) -> Result<bool, CommandError> {
    db::redo(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn rename_world(db: State<Db>, world_id: String, name: String) -> Result<(), CommandError> {
    db::rename_world(&*lock(&db)?, &world_id, name)
}

#[tauri::command]
fn archive_world(db: State<Db>, world_id: String, archived: bool) -> Result<(), CommandError> {
    db::archive_world(&*lock(&db)?, &world_id, archived)
}

#[tauri::command]
fn delete_world(db: State<Db>, world_id: String) -> Result<(), CommandError> {
    db::delete_world(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn duplicate_world(db: State<Db>, world_id: String) -> Result<String, CommandError> {
    db::duplicate_world(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn create_zone(db: State<Db>, world_id: String, label: String) -> Result<String, CommandError> {
    db::create_zone(&*lock(&db)?, &world_id, label)
}

#[tauri::command]
fn update_zone(
    db: State<Db>,
    zone_id: String,
    label: String,
    color: String,
    icon: String,
) -> Result<(), CommandError> {
    db::update_zone(&*lock(&db)?, &zone_id, label, color, icon)
}

#[tauri::command]
fn delete_zone(db: State<Db>, zone_id: String) -> Result<(), CommandError> {
    db::delete_zone(&*lock(&db)?, &zone_id)
}

#[tauri::command]
fn place_shape(
    db: State<Db>,
    world_id: String,
    label: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, CommandError> {
    db::place_shape(&*lock(&db)?, &world_id, label, x, y, width, height)
}

#[tauri::command]
fn move_zone(db: State<Db>, zone_id: String, x: f64, y: f64) -> Result<(), CommandError> {
    db::move_zone(&*lock(&db)?, &zone_id, x, y)
}

#[tauri::command]
fn move_section(
    db: State<Db>,
    zone_id: String,
    x: f64,
    y: f64,
    moves: Vec<PlacementMove>,
) -> Result<(), CommandError> {
    db::move_section(&*lock(&db)?, &zone_id, x, y, moves)
}

#[tauri::command]
fn export_world(db: State<Db>, world_id: String) -> Result<Manifest, CommandError> {
    db::export_world(&*lock(&db)?, &world_id)
}

#[tauri::command]
fn import_world(db: State<Db>, manifest: Manifest) -> Result<String, CommandError> {
    db::import_world(&*lock(&db)?, manifest)
}

#[tauri::command]
fn open_plan(db: State<Db>, object_id: String) -> Result<OpenPlan, CommandError> {
    db::open_plan(&*lock(&db)?, &object_id)
}

#[tauri::command]
fn place_piece(
    db: State<Db>,
    world_id: String,
    kind: String,
    title: String,
    prop: String,
    path: Option<String>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, CommandError> {
    db::place_piece(&*lock(&db)?, &world_id, kind, title, prop, path, x, y, width, height)
}

#[tauri::command]
fn set_rotation(db: State<Db>, object_id: String, rotation: f64) -> Result<(), CommandError> {
    db::set_rotation(&*lock(&db)?, &object_id, rotation)
}

#[tauri::command]
fn file_thumbnail(db: State<Db>, path: String) -> Result<String, CommandError> {
    let cache = thumb_cache(&db);
    db::file_thumbnail(&*lock(&db)?, &path, &cache)
}

#[tauri::command]
fn list_place(place: String) -> Result<Vec<PlaceEntry>, CommandError> {
    db::list_place(&place)
}

#[tauri::command]
fn peek_thumbnail(db: State<Db>, path: String) -> Result<String, CommandError> {
    db::peek_thumbnail(&path, &thumb_cache(&db))
}

fn thumb_cache(db: &State<Db>) -> std::path::PathBuf {
    std::path::Path::new(&db.path)
        .parent()
        .unwrap_or(std::path::Path::new("."))
        .join("thumbs")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let path = dir.join("somewhere.sqlite");
            let path_string = path.display().to_string();
            let connection = db::open(&path)?;
            app.manage(Db {
                conn: std::sync::Mutex::new(connection),
                path: path_string,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            storage_info,
            list_worlds,
            active_world,
            set_active_world,
            create_world,
            get_world,
            save_camera,
            move_placements,
            update_object,
            remove_placements,
            duplicate_placement,
            set_locked,
            capture_note,
            capture_link,
            import_references,
            relink_reference,
            place_object,
            search_objects,
            list_missing,
            refresh_references,
            undo,
            redo,
            rename_world,
            archive_world,
            delete_world,
            duplicate_world,
            create_zone,
            update_zone,
            delete_zone,
            place_shape,
            move_zone,
            move_section,
            export_world,
            import_world,
            open_plan,
            place_piece,
            set_rotation,
            file_thumbnail,
            list_place,
            peek_thumbnail
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
