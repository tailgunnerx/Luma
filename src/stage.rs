use super::*;
use tauri::{Emitter, WebviewUrl, WebviewWindowBuilder};
static CURRENT: Mutex<Option<Value>> = Mutex::new(None);
#[tauri::command]
pub async fn pop_open(app: AppHandle, id: String) -> ResultS<()> {
    let item = avatars(app.clone())?
        .into_iter()
        .find(|c| c["id"] == id)
        .ok_or("Unknown companion")?;
    if app.get_webview_window("stage").is_some() {
        return Err("A character is already detached".into());
    }
    *CURRENT.lock().unwrap() = Some(item);
    let main = app.get_webview_window("main").ok_or("Missing dock")?;
    let m = main
        .primary_monitor()
        .map_err(err)?
        .ok_or("Missing monitor")?;
    let area = m.work_area();
    let scale = m.scale_factor();
    let height = (area.size.height as f64 / scale * 0.87).min(1080.);
    let width = (height * 0.61).max(285.);
    let x = (area.position.x as f64 + area.size.width as f64) / scale - width - 24.;
    let y = area.position.y as f64 / scale + area.size.height as f64 / scale * 0.06;
    let layout = app
        .path()
        .app_data_dir()
        .map_err(err)?
        .join("stage-bounds.json");
    let saved = fs::read(&layout)
        .ok()
        .and_then(|data| serde_json::from_slice::<[f64; 4]>(&data).ok())
        .unwrap_or([x, y, width, height]);
    let max_w = area.size.width as f64 / scale;
    let max_h = area.size.height as f64 / scale;
    let left = area.position.x as f64 / scale;
    let top = area.position.y as f64 / scale;
    let width = saved[2].clamp(245., max_w.max(245.));
    let height = saved[3].clamp(395., max_h.max(395.));
    let x = saved[0].clamp(left, left + (max_w - width).max(0.));
    let y = saved[1].clamp(top, top + (max_h - height).max(0.));
    let stage = WebviewWindowBuilder::new(&app, "stage", WebviewUrl::App("popup.html".into()))
        .title("Luma • Stage")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .inner_size(width, height)
        .min_inner_size(245., 395.)
        .position(x, y)
        .build()
        .map_err(err)?;
    let bounds = [x, y, width, height];
    let saved_bounds = Mutex::new(bounds);
    stage.on_window_event(move |event| {
        if let Ok(mut b) = saved_bounds.lock() {
            match event {
                tauri::WindowEvent::Moved(pos) => {
                    if pos.x > -30000 && pos.y > -30000 {
                        b[0] = pos.x as f64 / scale;
                        b[1] = pos.y as f64 / scale;
                    }
                }
                tauri::WindowEvent::Resized(size) => {
                    if size.width > 100 && size.height > 100 {
                        b[2] = size.width as f64 / scale;
                        b[3] = size.height as f64 / scale;
                    }
                }
                tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                    let _ = fs::write(&layout, json!(*b).to_string());
                }
                _ => {}
            }
        }
        if matches!(event, tauri::WindowEvent::Destroyed) {
            *CURRENT.lock().unwrap() = None;
            let _ = app.emit_to("main", "pop_closed", ());
        }
    });
    Ok(())
}
#[tauri::command]
pub fn pop_state(app: AppHandle, state: Value) {
    if let Some(item) = CURRENT.lock().unwrap().as_mut() {
        item["state"] = state.clone();
    }
    let _ = app.emit_to("stage", "performance", state);
}
#[tauri::command]
pub fn pop_initial() -> Option<Value> {
    CURRENT.lock().unwrap().clone()
}
#[tauri::command]
pub async fn pop_close(app: AppHandle) -> ResultS<()> {
    if let Some(w) = app.get_webview_window("stage") {
        w.close().map_err(err)?
    }
    Ok(())
}
