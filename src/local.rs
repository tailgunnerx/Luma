use super::*;
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
const GEMINI: &str = "https://generativelanguage.googleapis.com/v1beta/openai";
fn configured() -> bool {
    std::env::var("OPENAI_BASE_URL").is_ok_and(|u| u.trim_end_matches('/') == GEMINI)
        && std::env::var("OPENAI_API_KEY").is_ok_and(|s| !s.trim().is_empty())
}
pub fn resolve(root: &str, key: String) -> ResultS<String> {
    if key == "@configured" {
        if !configured() || root != GEMINI {
            return Err(
                "Configured key is only available for the configured Gemini endpoint.".into(),
            );
        }
        return std::env::var("OPENAI_API_KEY").map_err(err);
    }
    if key.trim().is_empty() {
        return Err("Enter an API key first.".into());
    }
    Ok(key)
}
fn speech_dir() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Luma/speech")
}
fn python() -> PathBuf {
    speech_dir().join("venv/Scripts/python.exe")
}
static NEURAL: Mutex<Option<Child>> = Mutex::new(None);
fn neural_dir() -> PathBuf {
    speech_dir().with_file_name("kokoro")
}
fn neural_ready() -> bool {
    [
        "venv/Scripts/python.exe",
        "kokoro-v1.0.onnx",
        "voices-v1.0.bin",
        "venv/Lib/site-packages/kokoro_onnx/__init__.py",
    ]
    .iter()
    .all(|p| neural_dir().join(p).is_file())
}
static ENGINE: Mutex<Option<Child>> = Mutex::new(None);
pub fn piper(name: &str, text: &str) -> ResultS<Response> {
    let neural = matches!(name, "af_heart" | "af_bella" | "bf_emma");
    let (exe, dir, script, worker) = if neural {
        (
            neural_dir().join("venv/Scripts/python.exe"),
            neural_dir(),
            include_str!("neural.py"),
            &NEURAL,
        )
    } else {
        (python(), speech_dir(), include_str!("piper.py"), &ENGINE)
    };
    let mut engine = worker.lock().map_err(err)?;
    if let Some(child) = engine.as_mut() {
        if child.try_wait().map_err(err)?.is_some() {
            *engine = None
        }
    }
    if engine.is_none() {
        *engine = Some(
            Command::new(exe)
                .current_dir(dir)
                .args(["-I", "-u", "-c", script])
                .creation_flags(0x08000000)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|_| "Run the voice installer or select Microsoft Zira.".to_string())?,
        )
    }
    let child = engine.as_mut().unwrap();
    writeln!(child.stdin.as_mut().unwrap(), "{}", json!([name, text])).map_err(err)?;
    let mut line = String::new();
    BufReader::new(child.stdout.as_mut().unwrap())
        .read_line(&mut line)
        .map_err(err)?;
    if line.starts_with("ERROR") || line.is_empty() {
        return Err(format!(
            "Local voice unavailable. Check installation. {}",
            line.trim()
        ));
    }
    let data = base64::engine::general_purpose::STANDARD
        .decode(line.trim())
        .map_err(err)?;
    if !data.starts_with(b"RIFF") || data.len() < 1000 {
        return Err("Empty speech clip".into());
    }
    Ok(Response::new(data))
}
#[tauri::command]
pub async fn services() -> ResultS<Value> {
    let client = http()?;
    let mut out = json!({"gemini":configured(),"geminiModel":if configured(){std::env::var("OPENAI_MODEL").unwrap_or_default()}else{String::new()},"models":[],"piper":python().exists()&&["amy","lessac","jenny"].iter().all(|n|speech_dir().join(format!("{n}.onnx")).exists())});
    out["kokoro"] = json!(neural_ready());
    for (name, url) in [
        ("ollama", "http://127.0.0.1:11434/api/tags"),
        ("whisper", "http://127.0.0.1:8000/health"),
        ("f5", "http://127.0.0.1:7860/"),
    ] {
        let r = client.get(url).timeout(Duration::from_secs(2)).send().await;
        out[name] = json!(r.as_ref().is_ok_and(|s| s.status().is_success()));
        if name == "ollama" {
            if let Ok(r) = r {
                if let Ok(tags) = r.json::<Value>().await {
                    out["models"] = tags["models"]
                        .as_array()
                        .map(|m| m.iter().map(|i| i["name"].clone()).collect())
                        .unwrap_or(json!([]));
                }
            }
        }
    }
    if out["whisper"] != true {
        out["f5"] = json!(false)
    }
    Ok(out)
}
#[tauri::command]
pub async fn probe(provider: String, url: String, key: String, model: String) -> ResultS<String> {
    if model.trim().is_empty() {
        return Err("Choose a model first.".into());
    }
    chat(
        provider,
        url,
        model.clone(),
        key,
        json!([{"role":"user","content":"Reply only with OK."}]),
    )
    .await?;
    Ok(format!("{model} responded"))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires locally installed Piper voices"]
    fn voices() {
        for name in ["amy", "jenny", "lessac"] {
            piper(name, "Hello! How are you today?").unwrap();
            println!("{name} WAV ok");
        }
    }
    #[test]
    #[ignore = "requires Kokoro"]
    fn natural_voices() {
        for v in ["af_heart", "af_bella", "bf_emma"] {
            piper(v, "Hey, how are you doing today?").unwrap();
        }
    }
    #[test]
    fn protect_key() {
        assert!(resolve("https://example.org", "@configured".into()).is_err())
    }
    #[test]
    #[ignore]
    fn connection() {
        let p = std::env::var("TEST_PROVIDER").unwrap();
        let (url, key, model) = if p == "ollama" {
            ("http://127.0.0.1:11434", "", "qwen3:8b".to_string())
        } else {
            (
                GEMINI,
                "@configured",
                std::env::var("OPENAI_MODEL").unwrap(),
            )
        };
        let result = tauri::async_runtime::block_on(probe(p, url.into(), key.into(), model));
        match result {
            Ok(s) => println!("{s}"),
            Err(e) => panic!("Probe failed {}", e.chars().take(28).collect::<String>()),
        }
    }
}
