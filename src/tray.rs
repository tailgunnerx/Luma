use super::*;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter,
};
#[tauri::command]
pub fn visibility(app: AppHandle, visible: bool) {
    if !visible {
        let _ = app.emit_to("main", "tray_hide", ());
        let _ = audio::silence();
    }
    for label in ["main", "stage"] {
        if let Some(w) = app.get_webview_window(label) {
            if visible {
                let _ = w.show();
                let _ = w.unminimize();
            } else {
                let _ = w.hide();
            }
        }
    }
    if visible {
        let _ = app.emit_to("main", "tray_show", ());
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_focus();
        }
    }
}
pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Luma", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Hide Luma", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "exit", "Quit Luma", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &hide, &settings, &quit])?;
    TrayIconBuilder::with_id("luma")
        .icon(app.default_window_icon().expect("bundled icon").clone())
        .tooltip("Luma")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => visibility(app.clone(), true),
            "hide" => visibility(app.clone(), false),
            "settings" => {
                visibility(app.clone(), true);
                let _ = app.emit_to("main", "tray_settings", ());
            }
            "exit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let visible = app
                    .get_webview_window("main")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
                visibility(app.clone(), !visible);
            }
        })
        .build(app)?;
    Ok(())
}
