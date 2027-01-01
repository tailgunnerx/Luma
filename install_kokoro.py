from pathlib import Path
import os, subprocess, sys, concurrent.futures, urllib.request, shutil
base=Path(os.environ['LOCALAPPDATA'])/'Luma'/'kokoro'
base.mkdir(parents=True,exist_ok=True)
def get(file,size):
    target=base/file
    if target.exists() and target.stat().st_size==size:return
    src='https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'+file
    temp=base/(file+'.partial')
    with urllib.request.urlopen(src,timeout=120) as response,temp.open('wb') as f:shutil.copyfileobj(response,f)
    if temp.stat().st_size!=size:raise ValueError(file)
    temp.replace(target)
    print(file,'installed',flush=True)
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    tasks=[pool.submit(get,f,n) for f,n in [('kokoro-v1.0.onnx',325532387),('voices-v1.0.bin',28214398)]]
    py=base/'venv'/'Scripts'/'python.exe'
    if not py.exists():subprocess.run([sys.executable,'-m','venv',str(base/'venv')],check=True)
    subprocess.run([str(py),'-m','pip','install','--disable-pip-version-check','kokoro-onnx==0.7.0'],check=True)
    for task in tasks:task.result()
