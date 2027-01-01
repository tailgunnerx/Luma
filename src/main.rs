#![windows_subsystem = "windows"]
mod audio;
mod files;
mod local;
mod stage;
mod tray;
use base64::Engine;
use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Mutex, time::Duration};
use tauri::{ipc::Response, AppHandle, Manager};
type ResultS<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn folder(app: &AppHandle) -> ResultS<PathBuf> {
    let p = app.path().app_data_dir().map_err(err)?.join("models");
    fs::create_dir_all(&p).map_err(err)?;
    Ok(p)
}
fn entry(id: &str) -> Value {
    let stem = id.trim_end_matches(".vrm");
    json!({"id":id,"name":stem.split_once('-').map_or(stem,|x|x.1)})
}
#[tauri::command]
fn avatars(app: AppHandle) -> ResultS<Vec<Value>> {
    let mut names = fs::read_dir(folder(&app)?)
        .map_err(err)?
        .flatten()
        .filter_map(|f| f.file_name().into_string().ok())
        .filter(|n| n.ends_with(".vrm"))
        .collect::<Vec<_>>();
    names.sort();
    if airi_path().exists() {
        names.insert(0, "00-Hiyori.live2d".into())
    }
    let dir = folder(&app)?;
    Ok(names
        .iter()
        .map(|s| {
            if s.ends_with(".live2d") {
                json!({"id":s,"name":"Hiyori","path":airi_path()})
            } else {
                let mut value = entry(s);
                value["path"] = json!(dir.join(s));
                value
            }
        })
        .collect())
}
#[tauri::command]
async fn model_data(app: AppHandle, id: String) -> ResultS<Response> {
    if id.contains(['/', '\\', ':']) || !id.ends_with(".vrm") {
        return Err("Invalid model".into());
    }
    Ok(Response::new(
        fs::read(folder(&app)?.join(id)).map_err(err)?,
    ))
}
fn http() -> ResultS<reqwest::Client> {
    reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(100))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(err)
}
async fn send(req: reqwest::RequestBuilder) -> ResultS<reqwest::Response> {
    let r = req.send().await.map_err(err)?;
    if !r.status().is_success() {
        return Err(format!(
            "{} {}",
            r.status(),
            r.text()
                .await
                .unwrap_or_default()
                .chars()
                .take(220)
                .collect::<String>()
        ));
    }
    Ok(r)
}
#[tauri::command]
async fn chat(
    provider: String,
    url: String,
    model: String,
    key: String,
    messages: Value,
) -> ResultS<String> {
    let local = provider == "ollama";
    let root = url.trim_end_matches('/');
    let parsed = reqwest::Url::parse(root).map_err(err)?;
    if (local && !matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")))
        || (!local && parsed.scheme() != "https")
    {
        return Err("Use localhost for Ollama or HTTPS for cloud".into());
    }
    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err("Use a base URL without credentials, query parameters or a fragment.".into());
    }
    let mut body = json!({"model":model,"messages":messages,"stream":false});
    let request = if local {
        if model.starts_with("qwen3") {
            body["think"] = json!(false);
        }
        body["options"] = json!({"num_predict":180,"num_ctx":4096});
        if model == "qwen3:8b" {
            body["options"]["num_gpu"] = json!(18);
        }
        http()?.post(format!("{root}/api/chat"))
    } else {
        http()?
            .post(format!("{root}/chat/completions"))
            .bearer_auth(local::resolve(root, key)?)
    };
    let result = request
        .json(&body)
        .send()
        .await
        .map_err(|e| err(e.without_url()))?;
    let status = result.status();
    if !status.is_success() {
        let hint = match status.as_u16() {
            401 | 403 => "Check the API key and account access.",
            404 => "Check the base URL and model ID.",
            429 => "Rate limit or quota reached.",
            _ => "Check the model and provider settings.",
        };
        return Err(format!("{status} • {hint}"));
    }
    let out: Value = result.json().await.map_err(err)?;
    out.pointer(if local {
        "/message/content"
    } else {
        "/choices/0/message/content"
    })
    .and_then(Value::as_str)
    .filter(|s| !s.trim().is_empty())
    .map(String::from)
    .ok_or("No answer from the selected model".into())
}
#[tauri::command]
async fn speech(text: String, voice: String) -> ResultS<Response> {
    if matches!(
        voice.as_str(),
        "@amy" | "@lessac" | "@jenny" | "@af_heart" | "@af_bella" | "@bf_emma"
    ) {
        return tauri::async_runtime::spawn_blocking(move || local::piper(&voice[1..], &text))
            .await
            .map_err(err)?;
    }
    if voice == "@windows" {
        return zira(&text);
    }
    if !voice
        .chars()
        .all(|c| c.is_alphanumeric() || " _-".contains(c))
    {
        return Err("Invalid voice name".into());
    }
    if voice != "default" && !files::f5_voices().contains(&voice) {
        return Err("That F5 voice is missing. Select a listed reference.".into());
    }
    let r = send(
        http()?
            .post("http://127.0.0.1:8000/v1/audio/speech")
            .json(&json!({"input":format!("{} ...",text.trim()),"voice":voice,"model":"f5-tts","response_format":"wav","speed":0.93})),
    )
    .await?;
    Ok(Response::new(r.bytes().await.map_err(err)?.to_vec()))
}
#[tauri::command]
async fn listen(bytes: String) -> ResultS<String> {
    let file = reqwest::multipart::Part::bytes(
        base64::engine::general_purpose::STANDARD
            .decode(bytes)
            .map_err(err)?,
    )
    .file_name("mic.wav");
    let r = send(
        http()?
            .post("http://127.0.0.1:8000/v1/audio/transcriptions")
            .multipart(
                reqwest::multipart::Form::new()
                    .part("file", file)
                    .text("language", "en"),
            ),
    )
    .await?;
    let data: Value = r.json().await.map_err(err)?;
    Ok(data["text"].as_str().unwrap_or("").to_string())
}
static RECTS: Mutex<Vec<[f64; 4]>> = Mutex::new(Vec::new());
#[tauri::command]
fn zones(rects: Vec<[f64; 4]>) {
    *RECTS.lock().unwrap() = rects
}
#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0)
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            tray::visibility,
            avatars,
            files::pick_avatar,
            files::pick_gguf,
            files::import_gguf,
            files::ollama_models,
            files::f5_voices,
            files::pick_reference,
            files::save_reference,
            model_data,
            airi_asset,
            stage::pop_open,
            stage::pop_close,
            stage::pop_initial,
            stage::pop_state,
            audio::play_pcm,
            audio::silence,
            local::probe,
            local::services,
            speech,
            listen,
            chat,
            zones,
            quit
        ])
        .setup(|app| {
            tray::setup(app)?;
            let w = app.get_webview_window("main").unwrap();
            let m = w.primary_monitor()?.unwrap();
            let area = m.work_area();
            w.set_size(area.size)?;
            w.set_position(area.position)?;
            w.on_window_event({
                let app = app.handle().clone();
                move |e| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                        api.prevent_close();
                        tray::visibility(app.clone(), false);
                    }
                    if matches!(e, tauri::WindowEvent::Destroyed) {
                        app.exit(0)
                    }
                }
            });
            w.show()?;
            std::thread::spawn(move || {
                let mut ignored = false;
                loop {
                    std::thread::sleep(Duration::from_millis(20));
                    let (Ok(pos), Ok(origin), Ok(scale)) =
                        (w.cursor_position(), w.inner_position(), w.scale_factor())
                    else {
                        break;
                    };
                    let (x, y) = (
                        (pos.x - origin.x as f64) / scale,
                        (pos.y - origin.y as f64) / scale,
                    );
                    let next = !RECTS
                        .lock()
                        .unwrap()
                        .iter()
                        .any(|[l, t, r, b]| x >= *l && x <= *r && y >= *t && y <= *b);
                    if ignored != next && w.set_ignore_cursor_events(next).is_ok() {
                        ignored = next
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Luma failed to start");
}
fn airi_path() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default())
        .join("Programs/airi/resources/app.asar")
}
#[tauri::command]
async fn airi_asset(core: bool, idle: Option<bool>) -> ResultS<Response> {
    use std::io::{Read, Seek, SeekFrom};
    let mut f = fs::File::open(airi_path()).map_err(err)?;
    let mut hdr = [0u8; 16];
    f.read_exact(&mut hdr).map_err(err)?;
    let num = |i| u32::from_le_bytes(hdr[i..i + 4].try_into().unwrap()) as usize;
    let mut data = vec![0; num(12).min(32000000)];
    f.read_exact(&mut data).map_err(err)?;
    let j: Value = serde_json::from_slice(&data).map_err(err)?;
    let assets =
        &j["files"]["out"]["files"]["bundle"]["files"]["renderer"]["files"]["assets"]["files"];
    let a = if idle.unwrap_or(false) {
        &assets["vrm"]["files"]["animations"]["files"]["idle_loop.vrma"]
    } else if core {
        &assets["js"]["files"]["CubismSdkForWeb-5-r.3"]["files"]["Core"]["files"]
            ["live2dcubismcore.min.js"]
    } else {
        assets
            .as_object()
            .and_then(|o| {
                o.iter()
                    .find(|(k, _)| k.starts_with("hiyori_pro_zh") && k.ends_with(".zip"))
            })
            .map(|(_, v)| v)
            .unwrap_or(&Value::Null)
    };
    let off = a["offset"]
        .as_str()
        .and_then(|s| s.parse::<u64>().ok())
        .ok_or("AIRI model missing")?;
    f.seek(SeekFrom::Start(8 + num(4) as u64 + off))
        .map_err(err)?;
    let mut buf = vec![0; a["size"].as_u64().unwrap_or(0).min(8000000) as usize];
    f.read_exact(&mut buf).map_err(err)?;
    Ok(Response::new(buf))
}
fn zira(text: &str) -> ResultS<Response> {
    use std::io::Write;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    const SCRIPT: &str = r#"
 $ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.Speech
 $s=New-Object System.Speech.Synthesis.SpeechSynthesizer
 $s.SelectVoice('Microsoft Zira Desktop')
 $m=New-Object System.IO.MemoryStream
 $s.SetOutputToWaveStream($m)
 $s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine())))
 $s.SetOutputToNull()
 $s.Dispose()
 $m.WriteTo([Console]::OpenStandardOutput())
 "#;
    let exe = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Missing Windows directory")?)
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let mut child = Command::new(exe)
        .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    let input = base64::engine::general_purpose::STANDARD.encode(text);
    writeln!(
        child.stdin.take().ok_or("Voice input unavailable")?,
        "{input}"
    )
    .map_err(err)?;
    let out = child.wait_with_output().map_err(err)?;
    if !out.status.success() || !out.stdout.starts_with(b"RIFF") || out.stdout.len() < 1000 {
        return Err(
            "Microsoft Zira Desktop could not generate speech. Select another voice in Settings."
                .into(),
        );
    }
    Ok(Response::new(out.stdout))
}
#[test]
fn zira_synthesizes_wav() {
    zira("Hello there! Can you hear me?").expect("Zira WAV output");
}
