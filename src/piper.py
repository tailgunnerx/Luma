import sys, io, wave, json, base64
from piper import PiperVoice
from pathlib import Path
voice=None
last=None
for line in sys.stdin.buffer:
    try:
        name,text=json.loads(line)
        if name not in ('amy','jenny','lessac'): raise ValueError('Unknown voice')
        if last!=name:
            voice=PiperVoice.load(str(Path(name+'.onnx').absolute()))
            last=name
        audio=io.BytesIO()
        with wave.open(audio,'wb') as dest:
            voice.synthesize_wav(text,dest)
        print(base64.b64encode(audio.getvalue()).decode('ascii'),flush=True)
    except Exception as exc:
        print('ERROR '+str(exc).replace('\n',' '),flush=True)
