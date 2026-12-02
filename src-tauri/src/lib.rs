use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const SAVE_FILE: &str = "save.json";
const BACKUP_FILE: &str = "save.bak.json";

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Returns the saved game JSON, or None on first launch.
#[tauri::command]
fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = data_dir(&app)?.join(SAVE_FILE);
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path).map(Some).map_err(|e| e.to_string())
}

/// Writes the save atomically: write a temp file, keep the previous save as a
/// backup, then swap the temp file into place.
#[tauri::command]
fn save_state(app: AppHandle, data: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let path = dir.join(SAVE_FILE);
    let tmp = dir.join("save.tmp");
    fs::write(&tmp, data.as_bytes()).map_err(|e| e.to_string())?;
    if path.exists() {
        let _ = fs::copy(&path, dir.join(BACKUP_FILE));
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

/// Where the save file lives, for display in Settings.
#[tauri::command]
fn save_location(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.join(SAVE_FILE).display().to_string())
}

/// Writes an export copy into the user's Downloads folder and returns its path.
#[tauri::command]
fn export_save(app: AppHandle, data: String, file_name: String) -> Result<String, String> {
    let safe: String = file_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .collect();
    let name = if safe.is_empty() { "habit-rpg-export.json".to_string() } else { safe };
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| data_dir(&app))
        .map_err(|e| e.to_string())?;
    let path = dir.join(name);
    fs::write(&path, data.as_bytes()).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            save_location,
            export_save
        ])
        .run(tauri::generate_context!())
        .expect("error while running Habit RPG");
}
