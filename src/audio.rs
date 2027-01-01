use super::*;
use std::ffi::c_void;
#[link(name = "winmm")]
extern "system" {
    fn PlaySoundW(sound: *const u16, module: *mut c_void, flags: u32) -> i32;
}
// SND_MEMORY | SND_ASYNC requires the buffer to survive until playback is stopped.
static BUFFER: Mutex<Option<Vec<u8>>> = Mutex::new(None);
fn stop() -> bool {
    unsafe { PlaySoundW(std::ptr::null(), std::ptr::null_mut(), 0) != 0 }
}
#[tauri::command]
pub fn silence() -> ResultS<()> {
    let mut lock = BUFFER.lock().map_err(err)?;
    if lock.is_some() && stop() {
        *lock = None;
    }
    Ok(())
}
fn wrap(samples: &[u8]) -> ResultS<Vec<u8>> {
    if samples.is_empty() || samples.len() % 2 != 0 || samples.len() > 96000 * 600 {
        return Err("Invalid speech length".into());
    }
    let mut wav = Vec::with_capacity(samples.len() + 44);
    wav.extend(b"RIFF");
    wav.extend((samples.len() as u32 + 36).to_le_bytes());
    wav.extend(b"WAVEfmt ");
    for x in [16u32, 65537, 48000, 96000, 1048578] {
        wav.extend(x.to_le_bytes())
    }
    wav.extend(b"data");
    wav.extend((samples.len() as u32).to_le_bytes());
    wav.extend(samples);
    Ok(wav)
}
#[tauri::command]
pub async fn play_pcm(request: tauri::ipc::Request<'_>) -> ResultS<()> {
    let tauri::ipc::InvokeBody::Raw(pcm) = request.body() else {
        return Err("Expected PCM audio".into());
    };
    let wav = wrap(pcm)?;
    let mut lock = BUFFER.lock().map_err(err)?;
    if lock.is_some() && !stop() {
        return Err("Could not stop previous speech".into());
    }
    let ok = unsafe { PlaySoundW(wav.as_ptr().cast(), std::ptr::null_mut(), 0x0007) };
    if ok == 0 {
        return Err("Windows playback failed. Check your default output device.".into());
    }
    *lock = Some(wav);
    Ok(())
}
#[test]
fn pcm_header() {
    let v = wrap(&[0; 96000]).unwrap();
    assert_eq!(v.len(), 96044);
    assert_eq!(&v[36..40], b"data");
    assert!(wrap(&[0]).is_err());
}
