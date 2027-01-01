const call=(...a)=>window.__TAURI__.core.invoke(...a)
function wav(blocks,rate){
 const len=blocks.reduce((n,b)=>n+b.length,0)*2
 const view=new DataView(new ArrayBuffer(44+len))
 function tag(p,s){for(let c of s)view.setUint8(p++,c.charCodeAt(0))}
 function u(p,n){view.setUint32(p,n,true)}
 tag(0,'RIFF');u(4,len+36);tag(8,'WAVEfmt ');u(16,16);u(20,65537);u(24,rate);u(28,rate*2);u(32,1048578);tag(36,'data');u(40,len)
 let p=44
 for(let b of blocks)for(let x of b){view.setInt16(p,Math.max(-1,Math.min(1,x))*32767,true);p+=2}
 let raw='',bytes=new Uint8Array(view.buffer)
 for(let k=0;k<bytes.length;k+=16384)raw+=String.fromCharCode(...bytes.subarray(k,k+16384))
 return btoa(raw)
}
export function voice({status,level,mouth,heard,error,disconnected}){
 let ctx,stream,node,blocked=false,pending=false,epoch=0,play=0,out,delay=0
 let chunks=[],active=0,quiet=0,noise=.001
 function reset(){chunks=[];quiet=active=0}
 function ready(){status(stream?'Listening':'Ready')}
 async function context(){ctx??=new AudioContext();await ctx.resume()}
 function stop(){
  epoch++;node?.disconnect();node=null;stream?.getTracks().forEach(t=>t.stop());stream=null;reset();pending=false;level(0);if(!blocked)ready()
 }
 async function start(id){
  stop();await context()
  stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id&&id!=='default'?{exact:id}:undefined,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
  const token=epoch
  stream.getAudioTracks()[0].onended=()=>{if(epoch===token){stop();disconnected?.();error('Microphone disconnected')}}
  node=ctx.createScriptProcessor(2048,1,1)
  ctx.createMediaStreamSource(stream).connect(node);node.connect(ctx.destination)
  ready()
  node.onaudioprocess=async e=>{
   if(blocked||pending||performance.now()<delay||token!==epoch)return
   const a=e.inputBuffer.getChannelData(0).slice()
   const rms=Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)
   level(Math.min(1,rms*16))
   const dt=a.length/ctx.sampleRate, loud=rms>Math.max(.005,noise*3)
   chunks.push(a)
   if(!active&&!loud){noise=.95*noise+.05*rms;if(chunks.length*dt>.32)chunks.shift();return}
   if(loud){active+=dt;quiet=0}else quiet+=dt
   if(active<dt*1.5)status('Hearing you')
   if(quiet<.8&&chunks.length*dt<25)return
   if(active<.14){reset();ready();return}
   pending=true;level(0);status('Transcribing')
   try{
    const bytes=wav(chunks,ctx.sampleRate);reset()
    const text=await call('listen',{bytes})
    if(token===epoch&&!blocked&&text.trim())await heard(text.trim())
   }catch(e){if(token===epoch)error('Whisper • '+e)}
   finally{if(token===epoch){pending=false;if(!blocked)ready()}}
  }
 }
 let abortSpeech;window.speechSynthesis?.getVoices();function cancel(){play++;abortSpeech?.();window.speechSynthesis?.cancel();out?.stop();out=null;mouth(0)}
 async function say(text,voice){
  cancel();const token=play;const abort=new Promise(resolve=>abortSpeech=resolve);await context();if(token!==play)return
  if(voice==='@windows'){
   const synth=window.speechSynthesis
   if(!synth)throw Error('Windows speech is unavailable. Choose F5-TTS.')
   const line=new SpeechSynthesisUtterance(text)
   const voices=synth.getVoices().filter(v=>v.localService)
   line.voice=voices.find(v=>v.lang.startsWith('en')&&v.name.includes('Zira'))||voices.find(v=>v.lang.startsWith('en'))||voices[0]||null
   if(!line.voice)throw Error('No local Windows voices found. Choose F5-TTS.')
   status('Speaking')
   const anim=setInterval(()=>mouth(.4+.32*Math.sin(performance.now()/64)),50)
   try{await Promise.race([abort,new Promise((resolve,reject)=>{
     line.onend=resolve;line.onerror=e=>token===play?reject(Error(e.error)):resolve()
     synth.speak(line)
   })])}finally{clearInterval(anim);mouth(0)}
   return
  }

  const parts=text.replace(/[*_#`]/g,'').match(/[^.!?\n]+[.!?]*|[.!?]+/g)||[text]
  const groups=[]
  for(let p of parts){if(groups.length&&groups.at(-1).length+p.length<155)groups[groups.length-1]+=p;else groups.push(p)}
  const load=p=>call('speech',{text:p.trim(),voice:voice||'default'}).then(b=>ctx.decodeAudioData(b)).catch(e=>({error:e}))
  status('Preparing voice')
  let next=load(groups[0])
  for(let i=0;i<groups.length;i++){
   let buf=await Promise.race([next,abort]);if(token!==play)return
   if(buf.error)throw Error('F5-TTS • '+buf.error)
   if(i+1<groups.length)next=load(groups[i+1])
   status('Speaking')
   const source=ctx.createBufferSource(),meter=ctx.createAnalyser()
   out=source;source.buffer=buf;meter.fftSize=1024;source.connect(meter);meter.connect(ctx.destination)
   const a=new Float32Array(1024)
   const timer=setInterval(()=>{meter.getFloatTimeDomainData(a);mouth(Math.min(1,Math.sqrt(a.reduce((s,x)=>s+x*x,0)/1024)*9))},32)
   await new Promise(resolve=>{source.onended=resolve;source.start()})
   clearInterval(timer);mouth(0);if(token!==play)return;out=null
  }
 }
 return {start,stop,say,cancel,busy(b){blocked=b;reset();level(0);if(!b){delay=performance.now()+450;ready()}else status('Thinking')}}
}

