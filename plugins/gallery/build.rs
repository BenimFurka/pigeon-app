fn main() {
    tauri_plugin::Builder::new(&[
        "check_permissions",
        "request_permissions",
        "list_media",
        "load_thumbnail",
        "read_file",
        "save_to_downloads",
    ])
    .android_path("android")
    .build();
}
