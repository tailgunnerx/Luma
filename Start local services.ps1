$ErrorActionPreference = "Stop"
$base = Join-Path $HOME ".gemini\antigravity\scratch\f5-tts"
function Test-LumaService([int]$Port) {
    $socket = [System.Net.Sockets.TcpClient]::new()
    try { return $socket.ConnectAsync("127.0.0.1",$Port).Wait(450) -and $socket.Connected }
    catch { return $false }
    finally { $socket.Dispose() }
}
if (!(Test-LumaService 11434)) {
    Start-Process -FilePath (Get-Command ollama.exe).Source -ArgumentList "serve" -WindowStyle Hidden
}
if (!(Test-LumaService 7860)) {
    Start-Process -FilePath "$base\venv\Scripts\f5-tts_infer-gradio.exe" -ArgumentList "--host 127.0.0.1 --port 7860" -WorkingDirectory $base -WindowStyle Hidden
}
if (!(Test-LumaService 8000)) {
    Start-Process -FilePath "$base\venv\Scripts\python.exe" -ArgumentList "f5_openai_bridge.py" -WorkingDirectory $base -WindowStyle Hidden
}
foreach ($port in 11434,7860,8000) {
    for ($i=0; $i -lt 100 -and !(Test-LumaService $port); $i++) { Start-Sleep -Seconds 1 }
    if (!(Test-LumaService $port)) { throw "Local service on port $port did not start." }
}
Write-Output "Local services are listening. Open Luma.exe."
