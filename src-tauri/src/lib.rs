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

// ------------------------------------------------------------ AI images

/// Only plain file names inside the app's ai folder (no paths).
fn ai_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let ok = !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && !name.contains("..");
    if !ok {
        return Err("bad image name".into());
    }
    let dir = data_dir(app)?.join("ai");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(name))
}

/// Stores a generated image (base64) under the app data dir.
#[tauri::command]
fn save_image(app: AppHandle, name: String, data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    fs::write(ai_file(&app, &name)?, bytes).map_err(|e| e.to_string())
}

/// Returns a stored image as base64, or None if it's gone.
#[tauri::command]
fn load_image(app: AppHandle, name: String) -> Result<Option<String>, String> {
    use base64::Engine;
    let p = ai_file(&app, &name)?;
    if !p.exists() {
        return Ok(None);
    }
    let bytes = fs::read(p).map_err(|e| e.to_string())?;
    Ok(Some(base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// Removes a stored image (missing is fine).
#[tauri::command]
fn delete_image(app: AppHandle, name: String) -> Result<(), String> {
    let p = ai_file(&app, &name)?;
    if p.exists() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Names of every stored image, newest first.
#[tauri::command]
fn list_images(app: AppHandle) -> Result<Vec<String>, String> {
    let dir = data_dir(&app)?.join("ai");
    let Ok(rd) = fs::read_dir(dir) else { return Ok(vec![]) };
    let mut files: Vec<(std::time::SystemTime, String)> = rd
        .filter_map(|e| e.ok())
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.file_name().into_string().ok()?)))
        .collect();
    files.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(files.into_iter().map(|f| f.1).collect())
}

/// Starts ComfyUI via the user's launcher script (.bat) in its own window.
#[tauri::command]
fn start_comfy(script: String) -> Result<(), String> {
    let p = PathBuf::from(&script);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !p.is_file() || !(ext == "bat" || ext == "cmd") {
        return Err(format!("Launcher not found (needs a .bat): {script}"));
    }
    // Run the script directly in a new console window. (`cmd /C start "title" ...` breaks here
    // because Rust doesn't quote the title, so `start` treats it as the program to run.)
    let mut cmd = std::process::Command::new("cmd");
    cmd.arg("/C").arg(&p).current_dir(p.parent().unwrap_or(&p));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        cmd.creation_flags(CREATE_NEW_CONSOLE);
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

// ------------------------------------------------------------ Claude Code (subscription)

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CLAUDE_EXE: &str = if cfg!(windows) { "claude.exe" } else { "claude" };

fn quiet(program: impl AsRef<std::ffi::OsStr>) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Claude Code executables worth trying: PATH, the native installer, the VS Code extension's binary.
fn find_claude(app: &AppHandle) -> Option<PathBuf> {
    let mut paths: Vec<PathBuf> = Vec::new();
    if let Ok(o) = quiet(if cfg!(windows) { "where.exe" } else { "which" }).arg("claude").output() {
        for l in String::from_utf8_lossy(&o.stdout).lines() {
            let low = l.to_lowercase();
            if !cfg!(windows) || low.ends_with(".exe") || low.ends_with(".cmd") {
                paths.push(PathBuf::from(l.trim()));
            }
        }
    }
    if let Ok(home) = app.path().home_dir() {
        paths.push(home.join(".local").join("bin").join(CLAUDE_EXE));
        paths.push(home.join(".claude").join("local").join(CLAUDE_EXE));
        for editor in [".vscode", ".vscode-insiders", ".cursor", ".windsurf"] {
            let dir = home.join(editor).join("extensions");
            let mut names: Vec<String> = fs::read_dir(&dir)
                .map(|it| it.flatten().map(|d| d.file_name().to_string_lossy().into_owned()).filter(|n| n.starts_with("anthropic.claude-code-")).collect())
                .unwrap_or_default();
            names.sort();
            names.reverse(); // newest version first (good enough for x.y.z of equal width)
            paths.extend(names.iter().map(|n| dir.join(n).join("resources").join("native-binary").join(CLAUDE_EXE)));
        }
    }
    paths.into_iter().find(|p| p.exists())
}

/// Runs Claude Code headless with no tools (uses the logged-in Claude subscription) and returns its reply.
#[tauri::command]
async fn claude_code(app: AppHandle, system: String, prompt: String, model: String) -> Result<String, String> {
    let path = find_claude(&app).ok_or("Claude Code not found. Install it, then run `claude` once in a terminal to log in.")?;
    let workdir = data_dir(&app)?.join("claude");
    fs::create_dir_all(&workdir).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        let mut cmd = quiet(&path);
        cmd.args(["-p", "--output-format", "json", "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence", "--effort", "low", "--system-prompt", &system]);
        if !model.is_empty() {
            cmd.args(["--model", &model]);
        }
        cmd.current_dir(&workdir)
            .env_remove("CLAUDECODE")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| format!("Could not start Claude Code ({}): {e}", path.display()))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(prompt.as_bytes());
        }
        let out = child.wait_with_output().map_err(|e| e.to_string())?;
        let stdout = String::from_utf8_lossy(&out.stdout);
        let v: serde_json::Value = serde_json::from_str(stdout.trim()).map_err(|_| {
            let err = String::from_utf8_lossy(&out.stderr);
            if err.trim().is_empty() { format!("Claude Code gave no answer: {}", stdout.chars().take(300).collect::<String>()) } else { err.trim().to_string() }
        })?;
        if v["is_error"] == true || v["subtype"] != "success" {
            return Err(v["result"].as_str().unwrap_or("Claude Code failed").to_string());
        }
        Ok(v["result"].as_str().unwrap_or_default().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            save_location,
            export_save,
            save_image,
            load_image,
            list_images,
            delete_image,
            start_comfy,
            claude_code
        ])
        .run(tauri::generate_context!())
        .expect("error while running Habit RPG");
}
