use super::{backend_start, Runtime};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::{sync::Mutex, time::timeout};

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[tauri::command]
pub fn update_status() -> bool {
    cfg!(all(
        not(debug_assertions),
        target_arch = "x86_64",
        any(windows, target_os = "linux")
    )) && !option_env!("GENTUM_UPDATER_PUBLIC_KEY")
        .unwrap_or_default()
        .trim()
        .is_empty()
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, Pending>,
) -> Result<Option<String>, String> {
    if !update_status() {
        return Err("Updates disabled".into());
    }
    let mut slot = pending.0.try_lock().map_err(|_| "Busy")?;
    *slot = None;
    let updater = app
        .updater_builder()
        .pubkey(
            option_env!("GENTUM_UPDATER_PUBLIC_KEY")
                .unwrap_or_default()
                .trim(),
        )
        .timeout(Duration::from_secs(120))
        .restart_after_install(true)
        .version_comparator(|current, release| {
            release.version.pre.is_empty() && release.version > current
        })
        .build()
        .map_err(|e| e.to_string())?;
    *slot = timeout(Duration::from_secs(15), updater.check())
        .await
        .map_err(|_| "Timeout")?
        .map_err(|e| e.to_string())?;
    Ok(slot.as_ref().map(|u| u.version.clone()))
}

#[tauri::command]
pub async fn open_release_notes(
    version: String,
    pending: State<'_, Pending>,
) -> Result<(), String> {
    let url = {
        let slot = pending.0.try_lock().map_err(|_| "Busy")?;
        let update = slot
            .as_ref()
            .filter(|update| update.version == version)
            .ok_or("Check again")?;
        format!(
            "https://github.com/matheustecchio/gentum-finance/releases/tag/v{}",
            update.version
        )
    };
    super::open_page(&url).await
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    version: String,
    pending: State<'_, Pending>,
) -> Result<(), String> {
    let mut slot = pending.0.try_lock().map_err(|_| "Busy")?;
    let update = slot
        .take()
        .filter(|u| u.version == version)
        .ok_or("Check again")?;
    let prefix =
        format!("https://github.com/matheustecchio/gentum-finance/releases/download/v{version}/");
    let suffix = if cfg!(windows) { ".exe" } else { ".deb" };
    if !update.download_url.as_str().starts_with(&prefix)
        || !update.download_url.path().ends_with(suffix)
    {
        return Err("Unexpected installer".into());
    }
    // download verifies both the bytes and the signed version before touching IPC.
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|_| "Download failed")?;
    let runtime = app.state::<Runtime>();
    let mut backend = runtime.0.lock().await;
    // EOF lets Go close the ledgers and stop PostgreSQL. Never force kill for an update.
    let clean = if let Some(mut process) = backend.take() {
        drop(process.input);
        matches!(process.child.wait().await, Ok(status) if status.success())
    } else {
        false
    };
    let stopped = app.path().app_local_data_dir().is_ok_and(|dir| {
        matches!(
            dir.join("postgres-17/postmaster.pid").try_exists(),
            Ok(false)
        )
    });
    let installed = clean && stopped && update.install(bytes).is_ok();
    if !installed {
        drop(backend);
        backend_start(app.clone(), app.state()).await?;
        return Err("Installer failed".into());
    }
    drop(backend);
    app.restart()
}
