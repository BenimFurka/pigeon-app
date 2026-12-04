fn main() {
    tauri_plugin::Builder::new(&["get_keyboard_height"])
        .android_path("android")
        .build();
}
