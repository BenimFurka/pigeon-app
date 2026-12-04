use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime, Manager
};


/// Android namespace + class name used by `register_android_plugin`.
#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.furka.pigeon_app.gallery";
#[cfg(target_os = "android")]
const PLUGIN_CLASS: &str = "GalleryPlugin";

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gallery")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api
                    .register_android_plugin(PLUGIN_IDENTIFIER, PLUGIN_CLASS)
                    .expect("failed to register gallery plugin");
                app.manage(handle);
            }
            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }
            Ok(())
        })
        .build()
}
