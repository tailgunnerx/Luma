#![windows_subsystem = "windows"]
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
    Ok(names
        .iter()
        .map(|s| {
            if s.ends_with(".live2d") {
                json!({"id":s,"name":"Hiyori"})
            } else {
                entry(s)
            }
        })
        .collect())
}
#[tauri::command]
async fn import_avatar(app: AppHandle, name: String, bytes: String) -> ResultS<Value> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(bytes.rsplit(',').next().unwrap())
        .map_err(err)?;
    if !data.starts_with(b"glTF") || data.len() > 150_000_000 {
        return Err("Choose a VRM under 150 MB".into());
    }
    let clean: String = name
        .trim_end_matches(".vrm")
        .chars()
        .filter(|c| c.is_alphanumeric() || " _-".contains(*c))
        .take(48)
        .collect();
    let id = format!(
        "{}-{}.vrm",
        std::time::UNIX_EPOCH.elapsed().unwrap().as_millis(),
        clean
    );
    fs::write(folder(&app)?.join(&id), data).map_err(err)?;
    Ok(entry(&id))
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
            .bearer_auth(key)
    };
    let out: Value = send(request.json(&body)).await?.json().await.map_err(err)?;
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
    if !voice
        .chars()
        .all(|c| c.is_alphanumeric() || " _-".contains(c))
    {
        return Err("Invalid voice name".into());
    }
    let r = send(
        http()?
            .post("http://127.0.0.1:8000/v1/audio/speech")
            .json(&json!({"input":text,"voice":voice,"model":"f5-tts","response_format":"wav"})),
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
            avatars,
            import_avatar,
            model_data,
            airi_asset,
            speech,
            listen,
            chat,
            zones,
            quit
        ])
        .setup(|app| {
            let w = app.get_webview_window("main").unwrap();
            let m = w.primary_monitor()?.unwrap();
            let area = m.work_area();
            w.set_size(area.size)?;
            w.set_position(area.position)?;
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
async fn airi_asset(core: bool) -> ResultS<Response> {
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
    let a = if core {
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
