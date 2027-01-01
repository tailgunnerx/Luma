import sys,io,base64,json,wave,os,contextlib
os.environ['OMP_NUM_THREADS']='3'
os.environ['ORT_NUM_THREADS']='3'
import numpy as np
with contextlib.redirect_stdout(sys.stderr):
    from kokoro_onnx import Kokoro
    model=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin')
for line in sys.stdin.buffer:
    try:
        voice,text=json.loads(line)
        if voice not in ['af_heart','af_bella','bf_emma']:raise ValueError('Unknown voice')
        with contextlib.redirect_stdout(sys.stderr):
            pcm,rate=model.create(text,voice=voice,speed=1.0,lang='en-gb' if voice.startswith('bf') else 'en-us')
        data=io.BytesIO()
        with wave.open(data,'wb') as f:
            f.setparams((1,2,rate,0,'NONE','not compressed'))
            f.writeframes((np.clip(pcm,-1,1)*30000).astype('<i2').tobytes())
        print(base64.b64encode(data.getvalue()).decode('ascii'),flush=True)
    except Exception as exc:
        print('ERROR '+str(exc).replace('\n',' '),flush=True)
