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
 let testStream,ctx,stream,node,blocked=false,pending=false,epoch=0,play=0,delay=0
 let chunks=[],active=0,quiet=0,noise=.001
 function reset(){chunks=[];quiet=active=0}
 function ready(){status(stream?'Listening':'Ready')}
 async function context(){ctx??=new AudioContext();await ctx.resume()}
 function stop(){
  testStream?.getTracks().forEach(t=>t.stop());testStream=null;epoch++;node?.disconnect();node=null;stream?.getTracks().forEach(t=>t.stop());stream=null;reset();pending=false;level(0);if(!blocked)ready()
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
 let finish,serial=Promise.resolve()
 function cancel(){
  play++; finish?.();finish=null;mouth(0)
  serial=serial.then(()=>call('silence')).catch(()=>{})
 }
 async function say(text,voice){
  cancel()
  const token=play
  const aborted=new Promise(resolve=>finish=resolve)
  const plain=text.replace(/```[\s\S]*?```/g,' ').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_#`]/g,'').replace(/\s+/g,' ').trim()
  if(!plain)return
  const local=voice.startsWith('@')
  const label=voice==='@windows'?'Zira':local?'Piper':'F5-TTS'
  const sections=[]
  for(const part of plain.match(/[^.!?]+[.!?]*|[.!?]+/g)||[plain]){
   if(sections.length&&sections.at(-1).length+part.length<(local?1250:230))sections[sections.length-1]+=part
   else sections.push(part)
  }
  status('Preparing voice')
  // Offline resampling, peak limiting and lip analysis happen before the device starts.
  async function prepare(part){
   try{
    const bytes=await call('speech',{text:part.trim(),voice})
    if(play!==token)return
    const decoded=await new OfflineAudioContext(1,1,48000).decodeAudioData(bytes)
    const data=decoded.getChannelData(0),pcm=new Int16Array(data.length+12000)
    const levels=new Float32Array(Math.ceil(data.length/1440))
    let peak=.85
    for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]))
    const gain=.82/peak
    for(let i=0;i<data.length;i++){
     const x=data[i]*gain*Math.min(1,i/250,(data.length-i)/250)
     pcm[i]=x*32767;levels[Math.floor(i/1440)]+=x*x/1440
    }
    return {pcm,levels}
   }catch(e){return {error:e}}
  }
  let next=prepare(sections[0])
  for(let i=0;i<sections.length;i++){
   const clip=await Promise.race([next,aborted])
   if(token!==play)return
   if(clip.error)throw Error(label+' • '+clip.error)
   serial=serial.then(()=>token===play?call('play_pcm',new Uint8Array(clip.pcm.buffer)):undefined)
   try{await serial}catch(e){serial=Promise.resolve();throw e}
   if(token!==play)return
   status('Speaking')
   if(i+1<sections.length)next=prepare(sections[i+1])
   const start=performance.now()
   const meter=setInterval(()=>{
    const k=Math.floor((performance.now()-start)/30)
    mouth(Math.min(1,Math.sqrt(clip.levels[k]||0)*9))
   },30)
   let timer
   await Promise.race([aborted,new Promise(resolve=>timer=setTimeout(resolve,clip.pcm.length/48+100))])
   clearTimeout(timer);clearInterval(meter)
   if(token!==play)return
   mouth(0)
  }
  finish=null
 }
 async function sample(id){
  if(stream||blocked)throw Error('Stop hands-free mode and playback before testing.')
  const mic=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id&&id!=='default'?{exact:id}:undefined,echoCancellation:true,noiseSuppression:true}})
  let proc,source
  testStream=mic
  const blocks=[]
  try{
   await context()
   source=ctx.createMediaStreamSource(mic)
   proc=ctx.createScriptProcessor(2048,1,1)
   source.connect(proc);proc.connect(ctx.destination)
   proc.onaudioprocess=e=>{
    const a=e.inputBuffer.getChannelData(0).slice()
    level(Math.min(1,Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)*16));blocks.push(a)
   }
   status('Speak now · 4 seconds')
   await new Promise(r=>setTimeout(r,4000))
  }finally{proc?.disconnect();source?.disconnect();mic.getTracks().forEach(t=>t.stop());level(0);ready()}
  if(!testStream)throw Error('Microphone test cancelled')
  testStream=null
  if(!blocks.length)throw Error('No microphone signal. Check Windows input settings.')
  const transcript=await call('listen',{bytes:wav(blocks,ctx.sampleRate)})
  if(!transcript.trim())throw Error('No words detected. Check the microphone and try again.')
  return transcript
 }
 return {start,stop,sample,say,cancel,busy(b){blocked=b;reset();level(0);if(!b){delay=performance.now()+450;ready()}else status('Thinking')}}
}
