use std::sync::Arc;
use tokio::sync::Mutex;
use reqwest::{Client, Method, header::{HeaderMap, HeaderName, HeaderValue}};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use log::{info, warn, error, debug};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use env_logger;
use lazy_static::lazy_static;

mod websocket;
use websocket::WebSocketClient;

lazy_static! {
    static ref WS_CLIENT: Arc<Mutex<Option<WebSocketClient>>> = Arc::new(Mutex::new(None));
    static ref HTTP_CLIENT: Client = Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .unwrap_or_else(|_| Client::new());
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                if let Ok(cache_dir) = app.path().app_cache_dir() {
                    std::env::set_var("TMPDIR", cache_dir);
                }
            }
            app.handle().plugin(tauri_plugin_fs::init())?;
            app.handle().plugin(tauri_plugin_gallery::init())?;
            app.handle().plugin(tauri_plugin_keyboard::init())?;
            if cfg!(debug_assertions) || cfg!(any(target_os = "android", target_os = "ios")) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            let _ = env_logger::builder().is_test(true).try_init();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            make_request,
            upload_attachment,
            download_media,
            init_websocket,
            send_websocket_message,
            disconnect_websocket
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[derive(Debug, Serialize, Deserialize)]
struct ApiResponse {
    success: bool,
    status: u16,
    message: Option<String>,
    data: Option<serde_json::Value>,
    /// The server's error envelope: {"error": {"code": 403, "message": "..."}}
    error: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct RequestOptions {
    url: String,
    method: Option<String>,
    body: Option<serde_json::Value>,
    headers: Option<serde_json::Value>,
}

#[tauri::command]
async fn make_request(options: RequestOptions) -> Result<ApiResponse, String> {
    info!("Making request to: {}", options.url);
    debug!("Request options: {:?}", options);

    let client = HTTP_CLIENT.clone();
    let mut headers = HeaderMap::new();
    headers.insert("Content-Type", HeaderValue::from_static("application/json"));

    if let Some(custom_headers) = options.headers {
        if let serde_json::Value::Object(headers_map) = custom_headers {
            for (key, value) in headers_map {
                if let serde_json::Value::String(value_str) = value {
                    if let Ok(header_name) = HeaderName::from_bytes(key.as_bytes()) {
                        if let Ok(header_value) = HeaderValue::from_str(&value_str) {
                            headers.insert(header_name, header_value);
                        }
                    }
                }
            }
        }
    }

    let method = match options.method.as_deref() {
        Some("GET") => Method::GET,
        Some("POST") => Method::POST,
        Some("PUT") => Method::PUT,
        Some("DELETE") => Method::DELETE,
        Some("PATCH") => Method::PATCH,
        _ => {
            warn!("Unknown method specified, defaulting to GET");
            Method::GET
        }
    };

    debug!("Using method: {:?}", method);

    let mut request_builder = client.request(method.clone(), &options.url).headers(headers.clone());

    if method != Method::GET {
        if let Some(body) = &options.body {
            if let serde_json::Value::String(body_str) = body {
                match serde_json::from_str::<serde_json::Value>(body_str) {
                    Ok(parsed_body) => { request_builder = request_builder.json(&parsed_body); }
                    Err(_) => { request_builder = request_builder.body(body_str.clone()); }
                }
            } else {
                request_builder = request_builder.json(body);
            }
        }
    }

    let response = match request_builder.send().await {
        Ok(resp) => { info!("Request successful, status: {}", resp.status()); resp },
        Err(e) => { error!("Request failed: {}", e); return Err(e.to_string()); }
    };

    let status = response.status();
    let response_text = match response.text().await {
        Ok(text) => { debug!("Response text: {}", text); text },
        Err(e) => { error!("Failed to read response text: {}", e); return Err(e.to_string()); }
    };

    let response_data = if !response_text.is_empty() {
        match serde_json::from_str(&response_text) {
            Ok(data) => data,
            Err(_) => {
                warn!("Failed to parse response as JSON, using null");
                serde_json::Value::Null
            }
        }
    } else {
        debug!("Empty response received");
        serde_json::Value::Null
    };

    let success = status.is_success();
    let message = response_data.get("message").and_then(|m| m.as_str()).map(|s| s.to_string());
    let data = response_data.get("data").cloned();
    let error = response_data.get("error").cloned();

    info!("Request completed with success: {}", success);
    Ok(ApiResponse { success, status: status.as_u16(), message, data, error })
}

#[tauri::command]
async fn init_websocket(app: AppHandle, url: String, token: String) -> Result<(), String> {
    info!("Initializing WebSocket connection to: {}", url);
    let mut client = WS_CLIENT.lock().await;

    if let Some(ws_client) = client.as_ref() {
        info!("Disconnecting existing WebSocket client");
        ws_client.disconnect().await;
    }

    let ws_client = WebSocketClient::new(&url, &token, app)
        .await
        .map_err(|e| { error!("Failed to create WebSocket client: {}", e); e.to_string() })?;

    *client = Some(ws_client);
    info!("WebSocket client initialized successfully");
    Ok(())
}

#[tauri::command]
async fn send_websocket_message(message: String) -> Result<(), String> {
    debug!("Sending WebSocket message: {}", message);
    let client = WS_CLIENT.lock().await;

    if let Some(ws_client) = client.as_ref() {
        ws_client.send_message(&message).await.map_err(|e| {
            error!("Failed to send WebSocket message: {}", e);
            e.to_string()
        })?;
        info!("WebSocket message sent successfully");
        Ok(())
    } else {
        warn!("WebSocket client is not initialized when trying to send message");
        Err("WebSocket client is not initialized".to_string())
    }
}

#[derive(Debug, Deserialize)]
struct UploadOptions {
    url: String,
    file_path: String,
    headers: Option<serde_json::Value>,
    /// Multipart field name: "file" (default) or "avatar"
    #[serde(default = "default_field_name")]
    field_name: String,
    /// Explicit MIME type from the browser (file.type)
    mime_type: Option<String>,
}

fn default_field_name() -> String {
    "file".to_string()
}

#[derive(Debug, Deserialize)]
struct DownloadMediaOptions {
    url: String,
    headers: Option<serde_json::Value>,
}

/// Download media bytes via Rust reqwest
/// CORS bypass
#[tauri::command]
async fn download_media(options: DownloadMediaOptions) -> Result<Vec<u8>, String> {
    info!("Downloading media from: {}", options.url);

    let client = HTTP_CLIENT.clone();
    let mut headers = HeaderMap::new();

    if let Some(custom_headers) = options.headers {
        if let serde_json::Value::Object(headers_map) = custom_headers {
            for (key, value) in headers_map {
                if let serde_json::Value::String(value_str) = value {
                    if let Ok(header_name) = HeaderName::from_bytes(key.as_bytes()) {
                        if let Ok(header_value) = HeaderValue::from_str(&value_str) {
                            headers.insert(header_name, header_value);
                        }
                    }
                }
            }
        }
    }

    let response = match client.get(&options.url).headers(headers).send().await {
        Ok(resp) => resp,
        Err(e) => {
            error!("Media download request failed: {}", e);
            return Err(format!("Failed to fetch media: {}", e));
        }
    };

    if !response.status().is_success() {
        error!("Media download returned status: {}", response.status());
        return Err(format!("Media HTTP {}", response.status()));
    }

    let bytes = match response.bytes().await {
        Ok(b) => b.to_vec(),
        Err(e) => {
            error!("Failed to read media body: {}", e);
            return Err(format!("Failed to read media body: {}", e));
        }
    };

    info!("Media downloaded successfully, {} bytes", bytes.len());
    Ok(bytes)
}

#[tauri::command]
async fn upload_attachment(options: UploadOptions) -> Result<ApiResponse, String> {
    info!("Uploading attachment to: {}", options.url);
    info!("Reading file from path: {}", options.file_path);
    debug!("Upload options: {:?}", options);

    let file_content = tokio::fs::read(&options.file_path)
        .await
        .map_err(|e| {
            error!("Failed to read file at '{}': {}", options.file_path, e);
            format!("Failed to read file '{}': {}", options.file_path, e)
        })?;

    info!("File read successfully, size: {} bytes", file_content.len());

    let file_name = std::path::Path::new(&options.file_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");

    let mime_type = options.mime_type
        .clone()
        .filter(|m| !m.is_empty() && m != "application/octet-stream")
        .unwrap_or_else(|| {
            mime_guess::from_path(&options.file_path)
                .first_or_octet_stream()
                .to_string()
        });

    let client = HTTP_CLIENT.clone();
    let mut headers = HeaderMap::new();

    if let Some(custom_headers) = options.headers {
        if let serde_json::Value::Object(headers_map) = custom_headers {
            for (key, value) in headers_map {
                if let serde_json::Value::String(value_str) = value {
                    if let Ok(header_name) = HeaderName::from_bytes(key.as_bytes()) {
                        if let Ok(header_value) = HeaderValue::from_str(&value_str) {
                            headers.insert(header_name, header_value);
                        }
                    }
                }
            }
        }
    }

    let field_name: &'static str = Box::leak(options.field_name.clone().into_boxed_str());

    let part = reqwest::multipart::Part::bytes(file_content)
        .file_name(file_name.to_string())
        .mime_str(&mime_type)
        .map_err(|e| format!("Failed to set MIME type: {}", e))?;

    let form = reqwest::multipart::Form::new().part(field_name, part);

    let response = match client.post(&options.url)
        .headers(headers)
        .multipart(form)
        .send()
        .await {
        Ok(resp) => { info!("Upload successful, status: {}", resp.status()); resp },
        Err(e) => { error!("Upload failed: {}", e); return Err(e.to_string()); }
    };

    let status = response.status();
    let response_text = match response.text().await {
        Ok(text) => { debug!("Response text: {}", text); text },
        Err(e) => { error!("Failed to read response text: {}", e); return Err(e.to_string()); }
    };

    let response_data = if !response_text.is_empty() {
        match serde_json::from_str(&response_text) {
            Ok(data) => data,
            Err(_) => {
                warn!("Failed to parse response as JSON, using null");
                serde_json::Value::Null
            }
        }
    } else {
        debug!("Empty response received");
        serde_json::Value::Null
    };

    let success = status.is_success();
    let message = response_data.get("message").and_then(|m| m.as_str()).map(|s| s.to_string());
    let data = response_data.get("data").cloned();
    let error = response_data.get("error").cloned();

    info!("Upload completed with success: {}", success);
    Ok(ApiResponse { success, status: status.as_u16(), message, data, error })
}

#[tauri::command]
async fn disconnect_websocket() {
    info!("Disconnecting WebSocket");
    let client = WS_CLIENT.lock().await;
    if let Some(ws_client) = client.as_ref() {
        ws_client.disconnect().await;
        info!("WebSocket disconnected successfully");
    } else {
        warn!("No WebSocket client to disconnect");
    }
}
