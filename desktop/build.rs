fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "backend_start",
            "backend_request",
            "save_export",
            "update_status",
            "check_update",
            "install_update",
            "open_release_notes",
            "open_downloads",
            "open_license",
        ]),
    ))
    .expect("Unable to build desktop permissions");
}
