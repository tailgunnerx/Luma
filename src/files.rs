use super::*;
use std::{io::Read, os::windows::process::CommandExt, path::Path, process::Command};
static PICKED_GGUF: Mutex<Option<PathBuf>> = Mutex::new(None);
static PICKED_WAV: Mutex<Option<PathBuf>> = Mutex::new(None);
async fn pick(ext: &'static str, title: &'static str) -> ResultS<Option<PathBuf>> {
    tauri::async_runtime::spawn_blocking(move || {
        rfd::FileDialog::new()
            .set_title(title)
            .add_filter(title, &[ext])
            .pick_file()
    })
    .await
    .map_err(err)
}
fn verified(path: &Path, ext: &str, magic: &[u8]) -> ResultS<u64> {
    if !path
        .extension()
        .is_some_and(|v| v.eq_ignore_ascii_case(ext))
    {
        return Err(format!("Choose a .{ext} file"));
    }
    let mut f = fs::File::open(path).map_err(err)?;
    let mut buf = [0u8; 12];
    f.read_exact(&mut buf).map_err(err)?;
    let size = f.metadata().map_err(err)?.len();
    if !buf.starts_with(magic) || size < 48 {
        return Err(format!("Invalid {ext} file"));
    }
    if ext == "wav" && (&buf[8..] != b"WAVE" || size > 30_000_000) {
        return Err("Choose a short WAV under 30 MB".into());
    }
    Ok(size)
}
fn clean(path: &Path) -> String {
    path.file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .chars()
        .filter(|c| c.is_alphanumeric() || " _-".contains(*c))
        .take(48)
        .collect()
}
fn stamp() -> u128 {
    std::time::UNIX_EPOCH.elapsed().unwrap().as_millis()
}
#[tauri::command]
pub async fn pick_avatar(app: AppHandle) -> ResultS<Option<Value>> {
    let Some(p) = pick("vrm", "Select a VRM avatar").await? else {
        return Ok(None);
    };
    if verified(&p, "vrm", b"glTF")? > 150_000_000 {
        return Err("Choose a VRM under 150 MB".into());
    }
    let data = fs::read(&p).map_err(err)?;
    let n = u32::from_le_bytes(data[12..16].try_into().unwrap()) as usize;
    let j: Value =
        serde_json::from_slice(data.get(20..20 + n).ok_or("Damaged VRM")?).map_err(err)?;
    if j.pointer("/extensions/VRM/humanoid").is_none()
        && j.pointer("/extensions/VRMC_vrm/humanoid").is_none()
    {
        return Err("No VRM humanoid rig in this file.".into());
    }
    let id = format!("{}-{}.vrm", stamp(), clean(&p));
    let dir = folder(&app)?;
    let target = dir.join(&id);
    fs::write(&target, data).map_err(err)?;
    let mut value = entry(&id);
    value["path"] = json!(target);
    Ok(Some(value))
}
#[tauri::command]
pub async fn pick_gguf() -> ResultS<Option<Value>> {
    let Some(p) = pick("gguf", "Select a local GGUF model").await? else {
        return Ok(None);
    };
    let size = verified(&p, "gguf", b"GGUF")?;
    *PICKED_GGUF.lock().unwrap() = Some(p.clone());
    Ok(Some(json!({"path":p,"size":size})))
}
fn local_url(url: &str) -> ResultS<String> {
    let parsed = reqwest::Url::parse(url).map_err(err)?;
    if parsed.scheme() != "http"
        || !matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Use the local Ollama URL, for example http://127.0.0.1:11434".into());
    }
    Ok(parsed.origin().ascii_serialization())
}
#[tauri::command]
pub async fn ollama_models(url: String) -> ResultS<Vec<String>> {
    let root = local_url(&url)?;
    let v: Value = send(
        http()?
            .get(format!("{root}/api/tags"))
            .timeout(Duration::from_secs(5)),
    )
    .await?
    .json()
    .await
    .map_err(err)?;
    Ok(v["models"]
        .as_array()
        .ok_or("Missing model list")?
        .iter()
        .filter_map(|m| m["name"].as_str().map(String::from))
        .collect())
}
#[tauri::command]
pub async fn import_gguf(path: String, url: String) -> ResultS<String> {
    let root = local_url(&url)?;
    if PICKED_GGUF.lock().unwrap().as_ref() != Some(&PathBuf::from(&path)) {
        return Err("Select the file again.".into());
    }
    let p = PathBuf::from(&path);
    verified(&p, "gguf", b"GGUF")?;
    let name = format!(
        "luma-{}-{}",
        clean(&p)
            .to_ascii_lowercase()
            .replace(' ', "-")
            .chars()
            .filter(char::is_ascii)
            .collect::<String>(),
        stamp()
    );
    let tag = format!("{name}:latest");
    tauri::async_runtime::spawn_blocking(move || {
        let spec = std::env::temp_dir().join(format!("luma-{}.modelfile", stamp()));
        if path.contains(['\n', '\r', '"']) {
            return Err("Invalid model path".to_string());
        }
        fs::write(&spec, format!("FROM \"{}\"\n", path.replace('\\', "/"))).map_err(err)?;
        let output = Command::new("ollama.exe")
            .env("OLLAMA_HOST", root)
            .creation_flags(0x08000000)
            .args(["create", &name, "-f"])
            .arg(&spec)
            .output();
        let _ = fs::remove_file(spec);
        let r = output.map_err(err)?;
        if !r.status.success() {
            let stderr = String::from_utf8_lossy(&r.stderr);
            return Err(format!(
                "Ollama import failed. {}",
                stderr
                    .lines()
                    .last()
                    .unwrap_or("")
                    .chars()
                    .take(240)
                    .collect::<String>()
            ));
        }
        Ok(tag)
    })
    .await
    .map_err(err)?
}
pub fn voices() -> PathBuf {
    std::env::var_os("LUMA_F5_VOICES")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default())
                .join(".gemini/antigravity/scratch/f5-tts/voices")
        })
}
#[tauri::command]
pub fn f5_voices() -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(voices())
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.extension().is_some_and(|v| v.eq_ignore_ascii_case("wav"))
                && p.with_extension("txt").is_file()
        })
        .filter_map(|p| p.file_stem()?.to_str().map(String::from))
        .collect();
    names.sort();
    names
}
#[tauri::command]
pub async fn pick_reference() -> ResultS<Option<Value>> {
    let Some(p) = pick("wav", "Select an authorized voice reference").await? else {
        return Ok(None);
    };
    verified(&p, "wav", b"RIFF")?;
    *PICKED_WAV.lock().unwrap() = Some(p.clone());
    Ok(Some(json!({"path":p,"name":clean(&p)})))
}
#[tauri::command]
pub fn save_reference(path: String, transcript: String) -> ResultS<String> {
    let p = PathBuf::from(path);
    if PICKED_WAV.lock().unwrap().as_ref() != Some(&p) {
        return Err("Select the WAV again.".into());
    }
    verified(&p, "wav", b"RIFF")?;
    if transcript.trim().is_empty() {
        return Err("Enter the words spoken in the WAV.".into());
    }
    let name = format!("{}-{}", clean(&p), stamp());
    let dir = voices();
    if !dir.is_dir() {
        return Err("F5 bridge voices directory missing.".into());
    }
    fs::copy(&p, dir.join(format!("{name}.wav"))).map_err(err)?;
    fs::write(dir.join(format!("{name}.txt")), transcript.trim()).map_err(err)?;
    Ok(name)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn endpoints() {
        assert!(local_url("https://example.com").is_err());
        assert!(local_url("http://localhost:11434/").is_ok());
        assert!(local_url("http://localhost:11434/v1").is_err());
    }
    #[test]
    fn reject_fake() {
        assert!(verified(Path::new("Cargo.toml"), "gguf", b"GGUF").is_err());
    }
    #[test]
    #[ignore]
    fn import_real() {
        let path = std::env::var("LUMA_TEST_MODEL").unwrap();
        *PICKED_GGUF.lock().unwrap() = Some(path.clone().into());
        let url = "http://127.0.0.1:11434".to_string();
        tauri::async_runtime::block_on(async {
            let id = import_gguf(path, url.clone()).await.unwrap();
            println!("CREATED {id}");
            assert!(ollama_models(url).await.unwrap().contains(&id));
        });
    }
}
