"""Install optional local Piper voices into the current user's Luma directory."""
from pathlib import Path
import os, subprocess, sys, json, hashlib, urllib.request, concurrent.futures
base=Path(os.environ['LOCALAPPDATA'])/'Luma'/'speech'
base.mkdir(parents=True,exist_ok=True)
url='https://huggingface.co/rhasspy/piper-voices/resolve/main/'
def fetch(name):
    with urllib.request.urlopen(url+name,timeout=90) as f:return f.read()
catalog=json.loads(fetch('voices.json'))
def install(entry):
    alias,model=entry
    for path,info in catalog[model]['files'].items():
        target=base/(alias+('.onnx.json' if path.endswith('.json') else '.onnx' if path.endswith('.onnx') else '-MODEL_CARD.txt'))
        if target.exists() and hashlib.md5(target.read_bytes()).hexdigest()==info['md5_digest']:continue
        data=fetch(path)
        if hashlib.md5(data).hexdigest()!=info['md5_digest']:raise ValueError(path)
        target.write_bytes(data)
    print('Ready',alias,flush=True)
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    tasks=[pool.submit(install,e) for e in [('amy','en_US-amy-medium'),('lessac','en_US-lessac-medium'),('jenny','en_GB-jenny_dioco-medium')]]
    py=base/'venv'/'Scripts'/'python.exe'
    if not py.exists(): subprocess.run([sys.executable,'-m','venv',str(base/'venv')],check=True)
    subprocess.run([str(py),'-m','pip','install','--disable-pip-version-check','piper-tts==1.4.2'],check=True)
    for task in tasks: task.result()
