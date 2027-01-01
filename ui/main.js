import {quietControls} from './idle.js'
import {createElement, Sparkles, UsersRound, Settings2, X, Mic, MicOff, ArrowUp, PanelTop, Footprints, Eye, EyeOff, ChevronUp, ChevronDown, Plus, MessageCircle, Volume2, VolumeX, Square, RotateCcw, ArrowUpRight, Check, ArrowRight, ArrowLeft, WandSparkles, AudioLines, RefreshCw, ShieldCheck, Plug, Trash2, Minimize2, Heart, FolderOpen, FileBox, Bot, ScanFace, PersonStanding, Grip, Blend} from 'lucide'
import {portrait} from './portrait.js'
import {emotion} from './emotion.js'
import {mount} from './avatar.js'
import {voice} from './voice.js'

const $=id=>document.getElementById(id)
const invoke=(cmd,data)=>window.__TAURI__.core.invoke(cmd,data)
function el(tag,cls='',text=''){
  const e=document.createElement(tag)
  e.className=cls
  e.textContent=text
  return e
}
function icon(button,image,label,text=''){
  button.title=label
  button.setAttribute('aria-label',label)
  button.replaceChildren(createElement(image))
  if(text) button.append(text)
  return button
}
function action(image,label,fn,text=''){
  const b=icon(el('button'),image,label,text)
  b.onclick=fn
  return b
}
function error(msg){
  $('alert').hidden=false
  $('alert').firstElementChild.textContent=String(msg)
}
icon($('clear'),X,'Dismiss error').onclick=()=>$('alert').hidden=true
icon($('dismiss'),X,'Dismiss reply').onclick=()=>$('bubble').hidden=true
const frame=$('frame'),stage=$('stage'),drawer=$('drawer'),content=$('content')
const cfg={list:[],active:null,free:false,provider:'ollama',ollama:{url:'http://127.0.0.1:11434',model:'qwen3:8b'},cloud:{url:'https://api.openai.com/v1',model:''},audio:true,engine:'windows',voice:'default',device:'',panel:{},dock:{}}
try{Object.assign(cfg,JSON.parse(localStorage.getItem('luma.v1')))}catch{}
if(!cfg.voiceVersion){
  if(cfg.engine==='f5'&&cfg.voice==='default')cfg.engine='windows'
  cfg.voiceVersion=1
}
function save(){try{localStorage.setItem('luma.v1',JSON.stringify(cfg))}catch{error('Could not save preferences.')}}
const clamp=(value,max,min=0)=>Math.max(min,Math.min(value,max))
cfg.drawer??={}
const visible=()=>cfg.list.filter(c=>c.show)
const selected=()=>cfg.list.find(c=>c.id===cfg.active)
const actors=new Map(),logs=new Map()
const chatStore='luma.history'
if(cfg.persist)try{
  for(const [id,list] of JSON.parse(localStorage.getItem(chatStore)||'[]'))logs.set(id,list)
}catch{}
function saveLogs(){
  try{
    if(cfg.persist)localStorage.setItem(chatStore,JSON.stringify(Array.from(logs).slice(-24).map(([id,items])=>[id,items.slice(-30).map(m=>({role:m.role,content:m.content.slice(0,2400)}))])))
    else localStorage.removeItem(chatStore)
  }catch{error('Chat storage is full. Clear saved conversations in Settings.')}
}
let popped='',changing=false,lastUpdate=0,lastPayload='',pulse=0,mood='calm'
const onStage=()=>visible().filter(c=>c.id!==popped)
function react(c,text){
  const feeling=emotion(text)
  if(c.id===popped){mood=feeling;pulse++;return}
  const a=actors.get(c.id)
  a?.actor?.react?.(feeling)
  if(!a||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  if(['sad','angry','calm'].includes(feeling))return
  const burst=el('span','burst')
  for(let i=0;i<5;i++){
    const icon=createElement(feeling==='love'?Heart:Sparkles)
    icon.style.cssText='--dx:'+((i-2)*32)+'px;animation-delay:'+i*48+'ms'
    burst.append(icon)
  }
  a.node.append(burst)
  setTimeout(()=>burst.remove(),1250)
}
function updatePopup(now){
  if(!popped||now-lastUpdate<50)return
  lastUpdate=now
  const c=cfg.list.find(c=>c.id===popped)
  if(!c)return
  const state={idle:cfg.idle||'varied',speaking:pending===c&&speaking,name:c.name,talking:pending===c?mouth:0,thinking:pending===c&&!speaking,listening:live&&!pending&&selected()===c,emotion:mood,pulse}
  const payload=JSON.stringify(state)
  if(payload!==lastPayload){
    lastPayload=payload
    invoke('pop_state',{state}).catch(()=>lastPayload='')
  }
}
function returned(){
  if(!popped)return
  cfg.detached='';popped='';lastPayload='';mood='calm';pulse=0
  sync()
}
async function togglePopup(){
  const c=selected()
  if(changing||!c)return
  changing=true
  controls()
  try{
    if(popped){await invoke('pop_close');returned()}
    else{
      await invoke('pop_open',{id:c.id})
      popped=c.id;cfg.detached=c.id
      if(!c.show){await invoke('pop_close');returned();return}
      closePage()
      sync()
      setTimeout(()=>lastPayload='',1000)
    }
  }catch(e){error(e)}
  finally{changing=false;controls()}
}
window.__TAURI__?.event?.listen('pop_closed',returned).catch(error)
const popButton=action(ArrowUpRight,'Pop out',togglePopup)

let lastActivity=Date.now(),previewing=false,sampling=false
for(const event of ['pointerdown','keydown'])window.addEventListener(event,()=>lastActivity=Date.now(),true)
setInterval(()=>{
  const c=selected()
  if(hiddenInTray||!c||!cfg.checkIn||cfg.setup!==3||page||live||pending||sampling||cfg.provider!=='ollama'||$('message').value||!$('bubble').hidden||logs.get(logId(c.id))?.at(-1)?.checkIn)return
  if(Date.now()-lastActivity<Number(cfg.checkIn)*60000)return
  lastActivity=Date.now()
  send('Start a gentle spontaneous check-in with one short open question. Do not claim to see what I am doing.',true)
},15000)
let page='',key='',drag=null,live=false,pending=null,mouth=0,speaking=false
const v=voice({
  status:msg=>{$('state').textContent=msg || 'Ready'},
  level:value=>document.body.style.setProperty('--power',clamp(value,1)),
  mouth:value=>mouth=value,
  heard:text=>{if(live&&text.trim()) send(text)},
  disconnected:()=>{live=false;controls()},error
})
$('logo').append(createElement(Sparkles))
const mode=action(Footprints,'Desktop mode',()=>{
  cfg.free=!cfg.free
  closePage()
  sync()
})
const reveal=quietControls(frame)
const backdrop=action(Blend,'Transparent background',()=>{
 cfg.clearPortrait=!cfg.clearPortrait
 sync()
 reveal()
})
const framing=action(ScanFace,'Portrait view',()=>{
  cfg.portrait=!cfg.portrait
  sync()
})
$('tools').append(
  action(UsersRound,'Companions',()=>openPage('Companions')),
  framing,backdrop,mode,popButton,
  action(Settings2,'Settings',()=>openPage('Settings')),
  action(X,'Hide in system tray',()=>invoke('visibility',{visible:false}).catch(error))
)
for(let i=0;i<27;i++){
  const star=el('b')
  star.style.cssText='left:'+(5+i*43%90)+'%;top:'+(10+i*29%62)+'%;width:'+(5+i*7%13)+'px;animation-delay:-'+i*.27+'s'
  $('sky').append(star)
}
for(let i=0;i<13;i++){
  const mote=el('span','bokeh')
  mote.style.cssText='left:'+(i*47%91)+'%;top:'+(11+i*31%70)+'%;width:'+(9+i*13%31)+'px;animation-delay:-'+i*1.47+'s'
  $('sky').append(mote)
}
let priorPage='',priorScroll=0
const resume=action(WandSparkles,'Resume setup',()=>openPage('Setup'),'Resume setup')
resume.id='resume'
$('history').after(resume)
function resumeButton(){resume.hidden=cfg.setup===3||page==='Setup'}
resumeButton()
icon($('history'),MessageCircle,'Conversation').onclick=()=>openPage('Conversation')
$('audio').onclick=()=>{
  cfg.audio=!cfg.audio
  if(!cfg.audio) v.cancel()
  controls()
  save()
}
function controls(){
  document.body.dataset.state=speaking?'speaking':pending?'thinking':live?'listening':'idle'
  icon(framing,cfg.portrait?PersonStanding:ScanFace,cfg.portrait?'Full body view':'Portrait view')
  framing.setAttribute('aria-pressed',String(!!cfg.portrait))
  framing.classList.toggle('engaged',!!cfg.portrait&&!cfg.free)
  backdrop.hidden=!cfg.portrait||cfg.free||!onStage().length
  icon(backdrop,Blend,cfg.clearPortrait?'Restore background':'Transparent background')
  backdrop.setAttribute('aria-pressed',String(!!cfg.clearPortrait))
  backdrop.classList.toggle('engaged',!!cfg.clearPortrait)
  framing.disabled=!!cfg.free||!onStage().length
  icon(popButton,popped?Minimize2:ArrowUpRight,popped?'Return pop-out to panel':'Pop out')
  popButton.classList.toggle('engaged',!!popped)
  popButton.disabled=!selected()||changing
  if($('liveMic'))icon($('liveMic'),live?MicOff:Mic,live?'Stop listening':'Start listening',live?'Stop listening':'Start listening')

  icon($('audio'),cfg.audio?Volume2:VolumeX,cfg.audio?'Mute replies':'Speak replies')
  icon($('send'),speaking?Square:ArrowUp,speaking?'Stop speaking':'Send')
  icon($('listen'),live?MicOff:Mic,live?'Stop listening':'Start hands-free conversation')
  $('listen').classList.toggle('on',live)
  $('listen').disabled=!selected()||sampling
  $('send').disabled=sampling||(!speaking&&!!pending)||!selected()
  $('message').disabled=!selected()
  $('message').placeholder=selected()?'Message '+selected().name+'…':'Choose a companion'
}
let hiddenInTray=false
window.__TAURI__.event.listen('tray_hide',()=>{hiddenInTray=true;live=false;v.stop();v.cancel();controls();save()})
window.__TAURI__.event.listen('tray_show',()=>{hiddenInTray=false;lastActivity=Date.now();layout()})
window.__TAURI__.event.listen('tray_settings',()=>{if(page!=='Settings')openPage('Settings')})
async function toggleMic(){
  if(sampling)return
  if(live){live=false;v.stop();controls();return}
  $('alert').hidden=true
  $('listen').disabled=true
  try{await v.start(cfg.device);live=true}
  catch(e){error(e);v.stop()}
  controls()
}
$('listen').onclick=toggleMic
$('dock').onsubmit=e=>{
  e.preventDefault()
  if(speaking){v.cancel();return}
  if(!pending&&!sampling&&$('message').value.trim()){
    const text=$('message').value
    $('message').value=''
    send(text)
  }
}
async function send(text,checkIn=false){
  lastActivity=Date.now()
  const c=selected()
  if(!c||pending||sampling) return
  pending=c
  if(!checkIn)react(c,text)
  v.busy(true)
  controls()
  $('state').textContent=c.name+' is thinking…'
  $('alert').hidden=$('bubble').hidden=true
  const id=logId(c.id),log=logs.get(id)||[]
  logs.delete(id);logs.set(id,log)
  const message={role:'user',content:text.trim()}
  const past=cfg.persist&&c.rememberMood?log.filter(m=>m.role==='user').slice(-6).map(m=>emotion(m.content)).filter(feeling=>['sad','angry','love','excited','happy'].includes(feeling)):[]
  if(!checkIn)log.push(message)
  updateTranscript()
  if(page==='Conversation')historyPage()
  try{
    const system={role:'system',content:'You are '+c.name+', a friendly desktop companion. Speak naturally in short conversational replies. Avoid markdown, stage directions and emoji unless asked. '+(c.persona||'')}
    if(past.length)system.content+=' Recent messages had possible tones of '+past.join(', ')+'. Adapt gently, defer to the current message and never assume a mood.'
    const answer=await invoke('chat',{provider:cfg.provider,...cfg[cfg.provider],key:cfg.provider==='cloud'?key:'',messages:[system,...log.slice(-17),...(checkIn?[message]:[])]})
    log.push({role:'assistant',content:answer,checkIn})
    if(log.length>60)log.splice(0,log.length-60)
    saveLogs()
    if(c!==selected())return
    react(c,answer)
    $('reply').textContent=answer
    $('bubble').hidden=!$('transcript').hidden
    updateTranscript()
    if(page==='Conversation') historyPage()
    if(!hiddenInTray&&cfg.audio&&!checkIn){
      speaking=true
      controls()
      $('state').textContent='Preparing voice…'
      await v.say(answer,voiceId(c))
    }
  }catch(e){
    if(log.at(-1)===message){
      log.pop()
      updateTranscript()
      if(!$('message').value&&c===selected())$('message').value=text
      if(page==='Conversation')historyPage()
    }
    error(e)
  }finally{
    speaking=false
    pending=null
    mouth=0
    $('state').textContent=live?'Listening…':'Ready'
    v.busy(false)
    if(page==='Conversation')historyPage()
    controls()
  }
}

function select(c){
  if(c.id!==cfg.active){
    if(speaking)v.cancel()
    $('bubble').hidden=true
    cfg.active=c.id
  }
  sync()
}
function createActor(c){
  const node=el('div','actor'),model=el('div','model','Loading…'),plate=el('button','plate')
  model.dataset.portrait=String(!!cfg.portrait&&!cfg.free)
  const entry={node,model,plate,direction:1,next:performance.now()+2500,walking:false}
  actors.set(c.id,entry)
  node.append(model,plate)
  stage.append(node)
  plate.onclick=()=>{select(c);entry.actor?.wave();if(page==='Companions')manager();if(page==='Conversation')historyPage()}
  model.onpointerdown=e=>startDrag(e,c)
  mount(model,c.id).then(actor=>{
    if(actors.get(c.id)!==entry){actor.dispose();return}
    entry.actor=actor
    entry.failed=false
    for(const child of model.childNodes)if(child.nodeType===3) child.remove()
    actor.wave()
  }).catch(e=>{
    if(actors.get(c.id)!==entry)return
    entry.failed=true
    model.textContent=''
    const retry=action(RotateCcw,'Retry loading',()=>{actors.delete(c.id);node.remove();sync()},'Retry')
    retry.onpointerdown=e=>e.stopPropagation()
    model.append(retry)
    error(c.name+' · '+e)
  })
  return entry
}
function sync(){
  const list=visible()
  if(!list.includes(selected())){
    if(speaking)v.cancel()
    cfg.active=list[0]?.id
    $('bubble').hidden=true
  }
  if(!list.length){
    if(live)toggleMic()
  }
  $('empty').hidden=!!list.length
  mode.disabled=!onStage().length&&!cfg.free
  document.body.classList.toggle('free',cfg.free)
  icon(mode,cfg.free?PanelTop:Footprints,cfg.free?'Return to panel':'Walk on desktop')
  for(const [id,entry] of actors)if(!list.some(c=>c.id===id)||id===popped){
    entry.actor?.dispose()
    entry.node.remove()
    actors.delete(id)
  }
  onStage().forEach((c,index)=>{
    const entry=actors.get(c.id)||createActor(c)
    entry.node.style.order=index
    entry.node.classList.toggle('selected',c===selected())
    entry.plate.replaceChildren(el('span','',c.name))
    entry.plate.title='Talk to '+c.name
  })
  controls()
  layout()
  updateTranscript()
  save()
}
function updateTranscript(){
  const transcript=$('transcript')
  const c=selected()
  transcript.hidden=!c||(!cfg.free&&onStage().length>0)
  if(transcript.hidden)return
  $('bubble').hidden=true
  const head=el('div','chatHead')
  const title=el('h2','',c.name)
  const subtitle=el('small','',c.id===popped?'In the pop-out':'On your desktop')
  const info=el('div')
  info.append(title,subtitle)
  head.append(face(c),info)
  const thread=el('div','thread')
  thread.tabIndex=0
  thread.setAttribute('aria-label','Recent messages')
  const log=logs.get(logId(c.id))||[]
  if(!log.length)thread.append(el('p','','Send a message or start listening to talk to '+c.name+'.'))
  for(const message of log.slice(-30))thread.append(el('div','line '+message.role,message.content))
  transcript.replaceChildren(head,thread)
  thread.scrollTop=thread.scrollHeight
}
function layout(){
  const list=onStage(),count=Math.max(list.length,1)
  const panel=cfg.panel
  const w=clamp(panel.w||366,innerWidth-12,Math.min(330,innerWidth-12))
  const h=clamp(panel.h||668,innerHeight-12,Math.min(388,innerHeight-12))
  frame.style.width=w+'px'
  frame.style.height=h+'px'
  frame.style.left=clamp(panel.x??(innerWidth-w)/2,innerWidth-w-6,6)+'px'
  frame.style.top=clamp(panel.y??(innerHeight-h)/2,innerHeight-h-6,6)+'px'
  frame.classList.toggle('portraitMode',!!cfg.portrait&&!cfg.free&&list.length>0)
  const clear=!!cfg.clearPortrait&&frame.classList.contains('portraitMode')
  if(clear!==frame.classList.contains('clear')){
    frame.classList.toggle('clear',clear)
    reveal()
  }
  const stageHeight=Math.max(100,stage.clientHeight-38)
  const colWidth=(w-28)/count
  list.forEach((c,i)=>{
    const a=actors.get(c.id)
    const portraitMode=!!cfg.portrait&&!cfg.free
    const bodyHeight=Math.min(stageHeight,colWidth*1.65)
    const ah=cfg.free?Math.min(innerHeight-80,innerWidth*1.6,c.size):portraitMode?Math.min(stageHeight,colWidth*1.46):Math.min(bodyHeight,c.size/460*bodyHeight)
    a.width=cfg.free?ah/1.65:portraitMode?colWidth:Math.min(colWidth,ah/1.65)
    a.height=ah+38
    a.node.style.width=a.width+'px'
    a.node.style.height=a.height+'px'
    if(a.model.dataset.portrait!==String(portraitMode)){
      a.model.dataset.portrait=String(portraitMode)
      a.model.dispatchEvent(new Event('portraitchange'))
    }
    if(cfg.free){
      if(c.x==null){
        const left=frame.offsetLeft-a.width-16,right=frame.offsetLeft+frame.offsetWidth+16
        const canRight=right<=innerWidth-a.width
        const canLeft=left>=0
        c.x=canRight&&(!canLeft||i%2===0)?right+(innerWidth-a.width-right)*(.5+Math.floor(i/2)*.35):
          canLeft?left*(.5-Math.floor(i/2)*.35):(innerWidth-a.width)*(i+1)/(count+1)
      }
      c.y??=innerHeight-a.height-76
      place(c,a)
    }else{
      a.node.style.left=a.node.style.top=''
    }
  })
  $('bubble').classList.remove('below')
  positionPage()
  zones()
}
function place(c,a){
  c.x=clamp(c.x,innerWidth-a.width)
  c.y=clamp(c.y,innerHeight-a.height)
  a.node.style.left=c.x+'px'
  a.node.style.top=c.y+'px'
}
function startDrag(e,c=null){
  if(e.button!==0||e.target.closest('button,input,article'))return
  if(c){
    select(c)
    if(page==='Companions')manager()
    if(page==='Conversation')historyPage()
  }
  const target=cfg.free&&c?c:cfg.panel
  drag={target,c,x:e.clientX,y:e.clientY,left:target===c?c.x:frame.offsetLeft,top:target===c?c.y:frame.offsetTop}
  e.currentTarget.setPointerCapture(e.pointerId)
  zones()
}
for(const node of [$('bar'),$('sky'),stage,document.querySelector('footer')]){
  node.onpointerdown=e=>{if(!drag)startDrag(e)}
}
function resizeBox(box,target,w,h,left,top){
  target.x=left;target.y=top
  target.w=clamp(w,innerWidth-left-6,Math.min(330,innerWidth-left-6))
  target.h=clamp(h,innerHeight-top-6,Math.min(box===drawer?320:388,innerHeight-top-6))
  layout()
}
for(const [box,id,title] of [[frame,'frameGrip','Resize companion panel'],[drawer,'drawerGrip','Resize side panel']]){
  const grip=icon($(id),Grip,title)
  grip.onpointerdown=e=>{
    if(e.button!==0)return
    drag={resize:box,target:box===drawer?cfg.drawer:cfg.panel,x:e.clientX,y:e.clientY,w:box.offsetWidth,h:box.offsetHeight,left:box.offsetLeft,top:box.offsetTop}
    grip.setPointerCapture(e.pointerId)
    zones()
  }
  grip.onkeydown=e=>{
    const dir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(!dir)return
    e.preventDefault()
    resizeBox(box,box===drawer?cfg.drawer:cfg.panel,box.offsetWidth+dir[0]*14,box.offsetHeight+dir[1]*14,box.offsetLeft,box.offsetTop)
    save()
  }
}
drawer.querySelector('header').onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button'))return
  drag={target:cfg.drawer,x:e.clientX,y:e.clientY,left:drawer.offsetLeft,top:drawer.offsetTop}
  e.currentTarget.setPointerCapture(e.pointerId)
  zones()
}
window.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.hypot(dx,dy)<4&&!drag.moved)return
  drag.moved=true
  if(drag.resize){
    resizeBox(drag.resize,drag.target,drag.w+dx,drag.h+dy,drag.left,drag.top)
    return
  }
  drag.target.x=drag.left+dx
  drag.target.y=drag.top+dy
  layout()
}
window.onpointerup=window.onpointercancel=()=>{
  if(!drag)return
  if(drag.c){
    const a=actors.get(drag.c.id)
    if(a){a.walking=false;a.next=performance.now()+4500;if(!drag.moved)a.actor?.wave()}
  }
  drag=null
  save()
  zones()
}
let last=0
function tick(now){
  requestAnimationFrame(tick)
  if(now-last<28)return
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  updatePopup(now)
  for(const c of visible()){
    const a=actors.get(c.id)
    if(!a)continue
    if(now>a.next){
      a.walking=!a.walking
      a.next=now+2500+Math.random()*4500
      if(a.walking&&Math.random()<.5)a.direction*=-1
    }
    const walking=!!(cfg.free&&c.walk&&a.walking&&!drag&&c!==pending)
    if(walking){
      c.x+=a.direction*dt*56
      const left=frame.offsetLeft-a.width-8,right=frame.offsetLeft+frame.offsetWidth+8
      const crosses=c.y<frame.offsetTop+frame.offsetHeight&&c.y+a.height>frame.offsetTop
      if(crosses&&c.x>left&&c.x<right){
        if(a.direction===1&&c.x-left<8&&left>0){c.x=left;a.direction=-1}
        if(a.direction===-1&&right-c.x<8&&right<innerWidth-a.width){c.x=right;a.direction=1}
      }
      if(c.x<0||c.x>innerWidth-a.width)a.direction*=-1
      place(c,a)
    }
    a.actor?.set({idle:cfg.idle||'varied',speaking:pending===c&&speaking,listening:live&&!pending&&c===selected(),walking,direction:a.direction,held:drag?.c===c&&!!drag.moved,talking:c===pending?mouth:0,thinking:c===pending&&!speaking})
  }
}
let lastZones=''
function zones(){
  const transparent=frame.classList.contains('clear')&&frame.classList.contains('resting')&&!frame.querySelector(':focus-visible,#message:focus')&&document.body.dataset.state==='idle'
  const rects=drag?[[0,0,innerWidth,innerHeight]]:[...document.querySelectorAll(transparent?'.zone:not(#frame):not([hidden]),#stage .model':'.zone:not([hidden]),.free .actor,#bubble:not([hidden])')].map(n=>{
    const {left,top,right,bottom}=n.getBoundingClientRect()
    return [Math.floor(left),Math.floor(top),Math.ceil(right),Math.ceil(bottom)]
  })
  const id=JSON.stringify(rects)
  if(id===lastZones||!window.__TAURI__)return
  lastZones=id
  invoke('zones',{rects}).catch(e=>{lastZones='';error(e)})
}

function positionPage(){
  if(!page)return
  const pref=cfg.drawer
  const w=clamp(pref.w||414,innerWidth-12,Math.min(330,innerWidth-12))
  const h=clamp(pref.h||702,innerHeight-12,Math.min(320,innerHeight-12))
  drawer.style.width=w+'px'
  drawer.style.height=h+'px'
  const left=frame.offsetLeft,right=left+frame.offsetWidth
  const x=right+w+20<innerWidth?right+14:left>w+20?left-w-14:(innerWidth-w)/2
  drawer.style.left=clamp(pref.x??x,innerWidth-w-6,6)+'px'
  drawer.style.top=clamp(pref.y??frame.offsetTop,innerHeight-h-6,6)+'px'
}
function endSetup(){
  if(previewing)v.cancel()
  if(page==='Setup'){
    if(cfg.setup===3)delete cfg.setupStep
    else cfg.setupStep=step
    save()
  }
}
function closePage(){
  if(page==='Conversation'&&priorPage){
    const restore=priorPage,scroll=priorScroll
    priorPage=''
    openPage(restore)
    content.scrollTop=scroll
    return
  }
  endSetup()
  page=''
  resumeButton()
  drawer.hidden=true
  zones()
}
icon($('back'),X,'Close').onclick=closePage
function openPage(title){
  if(page===title)return closePage()
  if(page==='Conversation'&&priorPage===title)return closePage()
  priorPage=title==='Conversation'?page:''
  priorScroll=content.scrollTop
  endSetup()
  page=title
  resumeButton()
  drawer.dataset.page=page
  content.scrollTop=0
  drawer.hidden=false
  drawer.querySelector('h2').textContent=page
  if(page==='Companions')manager()
  if(page==='Settings')settings()
  if(page==='Setup'){
    step=cfg.setup===3?0:clamp(Number(cfg.setupStep)||0,3)
    if(!selected())step=0
    if(step>1&&!validated())step=1
    cfg.setup=0
    setup()
  }
  if(page==='Conversation')historyPage()
  resumeButton()
  positionPage()
  zones()
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(!$('alert').hidden)$('alert').hidden=true
    else if(page)closePage()
    else $('bubble').hidden=true
  }
})
function field(title,value,change,kind='text',options=[]){
  const label=el('label','',title)
  const input=el(kind==='select'||kind==='textarea'?kind:'input')
  if(kind==='select')for(const [value,name] of options)input.add(new Option(name,value))
  else if(kind!=='textarea')input.type=kind
  if(kind==='range'){input.min=180;input.max=Math.max(700,innerHeight-80);input.step=10}
  input.value=value
  input.autocomplete='off'
  const update=()=>{change(input.value);save()}
  if(kind==='select')input.onchange=update
  else input.oninput=update
  label.append(input)
  content.append(label)
  return input
}
function logId(id){return JSON.stringify([id,cfg.provider,cfg[cfg.provider].url])}
function historyPage(){
  content.replaceChildren()
  const log=logs.get(logId(cfg.active))||[]
  if(priorPage){
    const label=priorPage==='Setup'?'Return to setup':'Return to '+priorPage
    const back=action(ArrowLeft,label,closePage,label)
    back.className='accent return'
    content.append(back)
  }
  content.append(el('small','',selected()?selected().name+(cfg.persist?' · Saved on this PC':' · This session'):'No companion selected'))
  for(const m of log)content.append(el('div','line '+m.role,m.content))
  if(!log.length)content.append(el('p','','Your messages will appear here.'))
  else{
    const reset=action(RotateCcw,'Clear conversation',()=>{
      logs.delete(logId(cfg.active));saveLogs();updateTranscript()
      $('bubble').hidden=true
      historyPage()
    },'Clear conversation')
    reset.disabled=!!pending
    content.append(reset)
  }
  content.scrollTop=content.scrollHeight
}
function sourcePath(path){
  if(!path)return
  const line=el('small','path',path)
  line.title=path
  line.tabIndex=0
  content.append(line)
}
const portraits=new Map()
function face(c){
  const avatar=el('span','portrait',c.name.slice(0,1).toUpperCase())
  if(!portraits.has(c.id))portraits.set(c.id,portrait(c.id).catch(()=>null))
  portraits.get(c.id).then(src=>{
    if(src&&avatar.isConnected){
      const img=el('img')
      img.alt=''
      img.onload=()=>avatar.replaceChildren(img)
      img.src=src
    }
  })
  return avatar
}
function manager(){
  content.replaceChildren(el('small','',visible().length+' of 4 visible · Select a name to edit'))
  cfg.list.forEach((c,i)=>{
    const row=el('div','entry'+(selected()===c?' active':''))
    const toggle=async()=>{
      if(c.id===popped){try{await invoke('pop_close');returned()}catch(e){error(e);return}}
      if(!c.show&&visible().length>=4)return error('Hide a companion first. Up to four can be visible.')
      c.show=!c.show
      if(c.show)select(c)
      else sync()
      manager()
    }
    const move=d=>{
      cfg.list.splice(i,1)
      cfg.list.splice(i+d,0,c)
      sync()
      manager()
    }
    const up=action(ChevronUp,'Move up',()=>move(-1)),down=action(ChevronDown,'Move down',()=>move(1))
    up.disabled=!i
    down.disabled=i===cfg.list.length-1
    const name=el('button','name')
    const description=el('span','identity')
    description.append(el('b','displayName',c.name),el('small','',c.id.endsWith('.live2d')?'Live2D':'VRM'))
    name.append(face(c),description)
    name.title=c.name
    name.onclick=()=>{if(c.show){select(c);manager()}else toggle()}
    row.append(name,up,down,action(c.show?Eye:EyeOff,c.show?'Hide':'Show',toggle))
    content.append(row)
  })
  const add=action(FolderOpen,'Browse for a VRM file',pickAvatar,'Browse for a VRM file')
  add.className='primary'
  content.append(add)
  const c=selected()
  if(!c)return
  sourcePath(c.path)
  const name=field('Name on plaque',c.name,value=>{
    c.name=value.trim()||'Companion'
    content.querySelector('.active .displayName').textContent=c.name
    sync()
  })
  name.maxLength=36
  field('Character voice',c.engine||'',value=>{
    if(previewing)v.cancel()
    c.engine=value
    manager()
  },'select',[['','Default · '+(voices.find(([id])=>id===cfg.engine)?.[1]||cfg.engine)],...voices])
  if(c.engine==='f5')f5Settings(c)
  previewButton(c)
  if(cfg.persist)field('Remember recent tone',c.rememberMood?'yes':'no',value=>c.rememberMood=value==='yes','select',[['no','Off'],['yes','Adapt to saved conversation']])
  else content.append(el('small','','Turn on saved chats in Settings → System to enable tone memory.'))
  field('Personality',c.persona||'',value=>c.persona=value,'textarea').placeholder='Warm, playful and curious…'
  field('Character size',c.size,value=>{c.size=Number(value);layout()},'range')
  const walk=action(c.walk?Check:Footprints,'Toggle walking',()=>{c.walk=!c.walk;save();manager()},c.walk?'Walking enabled':'Enable walking')
  content.append(walk,el('small','','Walking applies in desktop mode. Drag a character to move them or tap to wave.'))
}
function addCharacter(item){
  const c={...item,size:460,walk:true,show:visible().length<4}
  cfg.list.push(c)
  return c
}
$('add').onclick=pickAvatar
async function pickAvatar(event){
  const button=event.currentTarget
  button.disabled=true
  $('alert').hidden=true
  button.textContent='Choosing a character…'
  try{
    const item=await invoke('pick_avatar')
    if(!item)return
    const c=cfg.list.find(c=>c.id===item.id)||addCharacter(item)
    if(visible().length<4)c.show=true
    if(c.show)select(c)
    else{save();error('Imported. Hide another companion in Companions to show this one.')}
    if(page==='Companions')manager()
    if(page==='Setup')setup()
  }catch(e){error(e)}
  finally{button.disabled=false;icon(button,FolderOpen,'Browse for a VRM file','Browse for a VRM file')}
}
async function boot(){
  try{
    if(!cfg.f5DefaultsV1){
      const refs=await invoke('f5_voices').catch(()=>[])
      if(refs.includes('Luma Amy')&&(!cfg.voice||cfg.voice==='default'))cfg.voice='Luma Amy'
      cfg.f5DefaultsV1=true
    }
    const items=await invoke('avatars')
    cfg.list=cfg.list.filter(c=>items.some(item=>item.id===c.id))
    for(const c of cfg.list)c.path=items.find(a=>a.id===c.id)?.path
    const first=!cfg.list.length
    for(const item of items)if(!cfg.list.some(c=>c.id===item.id)){
      const c=addCharacter(item)
      if(first&&cfg.list.length>1)c.show=false
    }
  }catch(e){error(e)}
  sync()
  requestAnimationFrame(tick)
  if(cfg.setup!==3)openPage('Setup')
  else if(cfg.detached&&cfg.detached===selected()?.id)await togglePopup()
  refresh()
}
new ResizeObserver(positionPage).observe(drawer)
window.addEventListener('resize',layout)
setInterval(zones,50)



let step=0,tab='Chat',health={},checking=false
const geminiURL='https://generativelanguage.googleapis.com/v1beta/openai'
const presets={
  ollama:['Ollama · Local','http://127.0.0.1:11434','qwen3:8b'],
  openai:['OpenAI','https://api.openai.com/v1','gpt-4o-mini'],
  gemini:['Gemini',geminiURL,'gemini-2.5-flash'],
  openrouter:['OpenRouter','https://openrouter.ai/api/v1','openai/gpt-4o-mini'],
  groq:['Groq','https://api.groq.com/openai/v1','llama-3.3-70b-versatile'],
  custom:['Custom · OpenAI compatible','','']
}
const voices=[['af_heart','Heart · Kokoro US'],['af_bella','Bella · Kokoro US'],['bf_emma','Emma · Kokoro UK'],['amy','Amy · US English'],['lessac','Lessac · US English'],['jenny','Jenny · British English'],['windows','Microsoft Zira · US English'],['f5','F5-TTS · Voice reference']]
function voiceId(c){
  const engine=c?.engine||cfg.engine
  return engine==='f5'?(c?.engine==='f5'&&c.voice||cfg.voice||'default'):'@'+engine
}
function rerender(){
  if(page==='Setup')setup()
  else if(page==='Settings')settings()
}
async function refresh(){
  if(checking)return
  checking=true
  statusList()
  try{
    health=await invoke('services')
    if(health.kokoro&&!cfg.neuralDefault){
      cfg.engine='af_heart';cfg.neuralDefault=true;cfg.voiceVersion=2;save()
    }
    if(cfg.voiceVersion===1){
      if(health.piper&&cfg.engine==='windows')cfg.engine='amy'
      cfg.voiceVersion=2;save()
    }
  }catch(e){health={failure:String(e)}}
  finally{
    checking=false
    statusList()

    if($('voiceChoice'))$('voiceChoice').value=cfg.engine
    if($('configured'))$('configured').hidden=!health.gemini
  }
}
function statusList(){
  const box=$('services')
  if(!box)return
  box.replaceChildren()
  const refreshBtn=action(RefreshCw,'Check services',refresh)
  refreshBtn.disabled=checking
  const top=el('div','row')
  top.append(el('h3','',checking?'Checking local services…':'Local services'),refreshBtn)
  box.append(top)
  if(health.failure){box.append(el('small','warning',health.failure));return}
  for(const [k,label,hint] of [['ollama','Ollama','11434'],['whisper','Whisper','8000'],['f5','F5-TTS','7860'],['kokoro','Kokoro','Heart, Bella, Emma'],['piper','Piper','Offline voices']]){
    const row=el('div','service')
    const ok=!!health[k]
    row.append(el('span','',label),el('small','',hint),el('b',ok?'good':'warning',checking?'Checking':ok?'Ready':['piper','kokoro'].includes(k)?'Missing':'Offline'))
    box.append(row)
  }
}
function diagnostics(){
  const box=el('div','diagnostics');box.id='services';content.append(box);statusList()
}
let lastConnection='',checkConnection=null,gguf=null,importBusy=false
const connection=()=>JSON.stringify([cfg.provider,cfg[cfg.provider].url,cfg[cfg.provider].model,key])
const validated=()=>!gguf&&connection()===lastConnection
function chatSettings(){
  const choice=cfg.provider==='ollama'?'ollama':cfg.cloud.custom?'custom':Object.keys(presets).find(k=>presets[k][1]===cfg.cloud.url)||'custom'
  const btn=action(Plug,'Test connection',test,'Test connection')
  const result=el('small','result');result.role='status'
  const p=cfg[cfg.provider]
  let generation=0
  function invalidate(){generation++;lastConnection='';result.textContent='';$('bubble').hidden=true;updateTranscript()}
  field('Chat provider',choice,val=>{
    gguf=null
    cfg.provider=val==='ollama'?'ollama':'cloud'
    if(val!=='ollama'){
      const [,url,model]=presets[val]
      cfg.cloud={url,model:val==='gemini'&&health.geminiModel||model,custom:val==='custom'}
    }
    key='';invalidate();rerender()
  },'select',Object.entries(presets).map(([id,p])=>[id,p[0]]))
  let refreshModels=()=>{}
  if(choice==='custom'||choice==='ollama'){
    field('Base URL',p.url,value=>{
      p.url=value.trim();refreshModels()
      key=''
      if($('token'))$('token').value=''
      invalidate()
    }).placeholder=choice==='custom'?'https://example.com/v1':presets.ollama[1]
  }
  const model=field(choice==='ollama'?'Ollama model name':'Cloud model ID',p.model,value=>{p.model=value.trim();invalidate()})
  model.placeholder='Model ID'
  if(choice==='ollama'){
    const hint=el('small','','Checking installed models…')
    const list=el('datalist')
    list.id='models'
    model.setAttribute('list','models')
    const load=action(RefreshCw,'Refresh installed models',()=>refreshModels(0))
    const models=el('div','row installed')
    models.append(hint,load)
    content.append(list,models)
    let timer,sequence=0
    refreshModels=(wait=350)=>{
      const id=++sequence
      clearTimeout(timer)
      list.replaceChildren()
      hint.textContent='Checking installed models…'
      timer=setTimeout(async()=>{
        try{
          const names=await invoke('ollama_models',{url:p.url})
          if(sequence!==id)return
          list.replaceChildren(...names.map(n=>new Option(n,n)))
          hint.textContent=names.length?'Installed here · '+names.join(', '):'No installed models. Import a GGUF below.'
          if(cfg.provider==='ollama'&&!names.includes(p.model)&&names.length===1&&p.model==='qwen3:8b'&&!model.matches(':focus')&&model.isConnected){
            model.value=p.model=names[0]
            save()
            invalidate()
          }
        }catch(e){if(id===sequence)hint.textContent='Check Ollama and its address. '+String(e)}
      },wait)
    }
    refreshModels(0)
    const area=el('section','fileBox')
    const caption=el('h3','','Use a local model file')
    const path=el('small','path');path.tabIndex=0
    const status=el('small','result');status.role='status'
    const browse=action(FolderOpen,'Browse for GGUF',async()=>{
      browse.disabled=true
      try{
        const picked=await invoke('pick_gguf')
        if(picked){gguf=picked;status.textContent='';invalidate();update()}
      }catch(e){status.className='result warning';status.textContent=String(e)}
      finally{browse.disabled=false}
    },'Browse for GGUF')
    browse.className='accent'
    const buttons=el('div','row')
    const dismiss=action(X,'Discard file choice',()=>{gguf=null;update();status.textContent=''})
    const confirm=action(FileBox,'Import into Ollama',async()=>{
      const selectedFile=gguf
      if(!selectedFile||importBusy)return
      importBusy=true
      confirm.disabled=dismiss.disabled=browse.disabled=true
      const url=p.url
      status.className='result';status.textContent='Importing into Ollama… Large files can take several minutes.'
      try{
        const name=await invoke('import_gguf',{path:selectedFile.path,url})
        if(gguf===selectedFile&&p.url===url&&cfg.provider==='ollama'){
          gguf=null
          p.model=model.value=name
          p.sourceFile={name,path:selectedFile.path}
          invalidate();save();refreshModels(0)
          status.className='result good';status.textContent='Installed '+name
          if(!area.isConnected)rerender()
        }else status.textContent='Installed '+name+' on '+url
      }catch(e){status.className='result warning';status.textContent=String(e);if(!area.isConnected)error(e)}
      finally{importBusy=false;confirm.disabled=dismiss.disabled=browse.disabled=false;update()}
    },'Import into Ollama')
    confirm.className='primary'
    buttons.append(confirm,dismiss)
    function update(){
      buttons.hidden=!gguf
      path.textContent=gguf?gguf.path+' · '+(gguf.size/1073741824).toFixed(2)+' GB':p.sourceFile?.name===p.model?p.sourceFile.path:''
      path.hidden=!path.textContent
    }
    model.addEventListener('input',update)
    update()
    area.append(caption,el('small','','Already using an installed model? Skip this. Import adds a GGUF file to Ollama and may use extra disk space.'),browse,path,buttons,status)
    content.append(area)
  }else{
    const token=field('API key · This session only',key==='@configured'?'':key,value=>{key=value.trim();invalidate();token.placeholder='Paste an API key'},'password')
    token.id='token';token.autocomplete='new-password';token.placeholder=key==='@configured'?'Using configured Gemini key':'Paste an API key'
    if(choice==='gemini'){
      const use=action(ShieldCheck,'Use configured key',()=>{
        key='@configured';token.value='';token.placeholder='Using configured Gemini key';invalidate()
      },'Use configured key')
      use.id='configured';use.hidden=!health.gemini;content.append(use)
    }
    content.append(el('small','','Chat sends messages, recent history and personality to '+(p.url||'your endpoint')+'. Audio stays on this PC. Testing sends a short request and may use credits.'))
  }
  async function test(){
    if(validated()&&page==='Setup')return true
    if(btn.disabled)return false
    const at=generation
    result.className='result';result.textContent='Connecting…';btn.disabled=true
    try{
      if(gguf||importBusy)throw Error('Import the file or discard the file choice first.')
      if(!p.model||!p.url)throw Error('Enter the provider address and model first.')
      if(choice!=='ollama'&&!key)throw Error('Enter an API key first.')
      const snapshot=connection()
      const msg=await invoke('probe',{provider:cfg.provider,url:p.url,key:choice==='ollama'?'':key,model:p.model})
      if(at===generation&&snapshot===connection()){
        lastConnection=snapshot
        result.className='result good';result.textContent=msg||'Connected'
        return true
      }
    }catch(e){
      if(at===generation){result.className='result warning';result.textContent=key?String(e).replaceAll(key,'••••'):String(e)}
    }finally{btn.disabled=false}
    return false
  }
  checkConnection=test
  btn.className='accent'
  if(page!=='Setup')content.append(btn)
  content.append(result)
}
const references=new Map()
function f5Settings(owner){
  const local=owner!==cfg
  const slot=local?owner.id:'default'
  const current=()=>owner.voice||(local?'':'default')
  const options=[...(local?[['','Use default F5 reference']]:[]),['default','Built-in voice · Male']]
  const picker=field('F5-TTS reference',current(),value=>{
    if(previewing)v.cancel()
    owner.voice=value
    status.textContent=''
    status.className='result'
  },'select',options)
  const status=el('small','result')
  status.role='status'
  const panel=el('section','fileBox')
  const choose=action(FolderOpen,'Import reference WAV',async()=>{
    if(previewing)v.cancel()
    choose.disabled=true
    try{
      const file=await invoke('pick_reference')
      if(!file)return
      references.set(slot,{...file,transcript:''})
      status.textContent=''
      render()
    }catch(e){warning(e)}
    finally{choose.disabled=false}
  },'Import reference WAV')
  choose.className='accent'
  function warning(e){
    status.className='result warning'
    status.textContent=String(e)
  }
  async function load(){
    try{
      const names=await invoke('f5_voices')
      if(!picker.isConnected)return
      const entries=[...options,...names.filter(name=>name&&name!=='default').map(name=>[name,name.startsWith('Luma ')?name+' · Female':name])]
      if(!entries.some(([id])=>id===current())){
        entries.push([current(),current()+' · Missing'])
        warning('Choose an available reference or import another WAV.')
      }
      picker.replaceChildren(...entries.map(([id,name])=>new Option(name,id)))
      picker.value=current()
    }catch(e){warning(e)}
  }
  function render(){
    const draft=references.get(slot)
    panel.replaceChildren(choose,el('small','','Only use recordings you have permission to use. The recording and transcript stay on this PC.'))
    if(draft){
      const path=el('small','path',draft.path)
      path.tabIndex=0
      const label=el('label','','Exact words in the recording')
      const transcript=el('textarea')
      transcript.value=draft.transcript
      transcript.placeholder='Type what the person says in this WAV.'
      transcript.oninput=()=>{draft.transcript=transcript.value}
      label.append(transcript)
      const controls=el('div','row')
      const discard=action(X,'Discard reference',()=>{references.delete(slot);render();status.textContent=''})
      const submit=action(Check,'Save reference',async()=>{
        if(!draft.transcript.trim()){warning('Enter the transcript first.');transcript.focus();return}
        submit.disabled=choose.disabled=transcript.disabled=discard.disabled=picker.disabled=true
        status.className='result'
        status.textContent='Saving the reference…'
        try{
          const name=await invoke('save_reference',{path:draft.path,transcript:draft.transcript.trim()})
          owner.voice=name
          save()
          references.delete(slot)
          if(!panel.isConnected){if(page==='Companions')manager();else if(page==='Setup'||page==='Settings')rerender();return}
          render()
          status.className='result good'
          status.textContent='Selected '+name+'. Preview the voice below.'
          await load()
        }catch(e){warning(e)}
        finally{submit.disabled=choose.disabled=transcript.disabled=discard.disabled=picker.disabled=false}
      },'Save reference')
      submit.className='primary'
      controls.append(submit,discard)
      panel.append(path,label,controls)
    }
  }
  content.append(panel,status)
  render()
  load()
}
function previewButton(c){
  const preview=action(Volume2,'Preview voice',async()=>{
    if(pending||sampling){
      if(previewing)v.cancel()
      else error('Wait for the current activity to finish.')
      return
    }
    pending=c||selected()||{}
    speaking=previewing=true
    controls()
    v.busy(true)
    icon(preview,Square,'Stop preview','Stop preview')
    try{await v.say('Hey! I was just thinking about you. How did your day go?',voiceId(c))}
    catch(e){error(e)}
    finally{
      mouth=0;pending=null;speaking=previewing=false;v.busy(false);controls()
      icon(preview,Volume2,'Preview voice','Preview voice')
    }
  },'Preview voice')
  preview.className='accent'
  content.append(preview)
}
function soundSettings(){
  const picker=field('Spoken replies',cfg.engine,value=>{if(previewing)v.cancel();cfg.engine=value;cfg.voiceVersion=2;rerender()},'select',voices)
  picker.id='voiceChoice'
  if(cfg.engine==='f5')f5Settings(cfg)
  if(/^[ab]f_/.test(cfg.engine)&&health.kokoro===false)content.append(el('small','warning','Run install_kokoro.py or choose a different installed voice.'))
  if(['amy','lessac','jenny'].includes(cfg.engine)&&health.piper===false)content.append(el('small','warning','Piper is unavailable. Choose Microsoft Zira or install the local voices.'))
  previewButton()
  if(selected()?.engine)content.append(el('small','','This previews the default voice. '+selected().name+' uses a custom voice in Companions.'))
  field('Speak replies aloud',cfg.audio?'yes':'no',v2=>{
    cfg.audio=v2==='yes';if(!cfg.audio)v.cancel();controls()
  },'select',[['yes','On'],['no','Off · Text only']])
  const mic=field('Microphone',cfg.device,value=>{
    if(live)toggleMic()
    cfg.device=value
  },'select',[['','System default']])
  navigator.mediaDevices?.enumerateDevices().then(devices=>{
    for(const d of devices.filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'))mic.add(new Option(d.label||'Microphone '+mic.length,d.deviceId))
    if(cfg.device&&![...mic.options].some(o=>o.value===cfg.device))mic.add(new Option('Saved microphone · Unavailable',cfg.device))
    mic.value=cfg.device
  }).catch(error)
  const row=el('div','row micRow')
  const liveBtn=action(live?MicOff:Mic,live?'Stop listening':'Start listening',async()=>{
    liveBtn.disabled=true;await toggleMic();liveBtn.disabled=false
  },live?'Stop listening':'Start listening')
  liveBtn.id='liveMic';liveBtn.disabled=!selected()
  row.append(liveBtn,el('div','meter'))
  const transcript=el('small','result')
  transcript.role='status'
  const testMic=action(Mic,'Test microphone',async()=>{
    if(sampling||live||pending){error('Stop hands-free chat and wait for any speech to finish before testing.');return}
    sampling=true
    controls()
    testMic.disabled=mic.disabled=liveBtn.disabled=true
    transcript.textContent='Speak for four seconds. This recording goes only to local Whisper.'
    transcript.className='result'
    try{
      const text=await v.sample(cfg.device)
      transcript.textContent=text?'You said “'+text+'”':'No words detected. Check your microphone and try again.'
      transcript.className=text?'result good':'result warning'
    }catch(e){transcript.className='result warning';transcript.textContent=String(e)}
    finally{
      sampling=false;controls()
      testMic.disabled=mic.disabled=false
      liveBtn.disabled=!selected()
    }
  },'Test microphone')
  testMic.className='accent'
  content.append(testMic,transcript)
  content.append(row,el('small','','Listening starts hands-free chat. Speak in English, then pause. Whisper transcribes locally. Changing devices stops listening.'))
}
function generalSettings(){
  field('Idle motion',cfg.idle||'varied',value=>cfg.idle=value,'select',[['original','Original motions'],['varied','Varied · relaxed'],['lively','Varied · lively']])
  field('Portrait background',cfg.clearPortrait?'clear':'sky',value=>{
    cfg.clearPortrait=value==='clear';sync()
  },'select',[['sky','Pastel sky'],['clear','Transparent']])
  content.append(el('small','','Move the pointer over a transparent portrait to reveal its controls. The pop-out has its own background toggle.'))
  field('Local check-ins',String(cfg.checkIn||0),value=>{cfg.checkIn=Number(value);lastActivity=Date.now()},'select',[['0','Off'],['15','After 15 minutes'],['30','After 30 minutes'],['60','After an hour']])
  content.append(el('small','','When Luma is idle with the mic off, Ollama can send a quiet text check-in. Dismiss it before the next one.'))

  field('Save chats on this PC',cfg.persist?'yes':'no',value=>{
    cfg.persist=value==='yes'
    saveLogs()
  },'select',[['no','Off · Session only'],['yes','On · Keep recent chats']])
  content.append(el('small','','Stores up to 30 recent messages in each of 24 conversations, separated by companion and provider URL. Turning this off removes saved history.'))
  const clear=action(Trash2,'Clear all chats',()=>{
    if(pending){error('Wait for the reply to finish.');return}
    if(!clear.dataset.confirm){clear.dataset.confirm='true';clear.textContent='Confirm clearing all chats';return}
    logs.clear();saveLogs();updateTranscript();$('bubble').hidden=true;clear.textContent='Chats cleared';clear.disabled=true
  },'Clear all chats')
  content.append(clear)
  content.append(action(RotateCcw,'Reset positions',()=>{
    cfg.panel={};cfg.dock={};cfg.drawer={}
    for(const c of cfg.list){delete c.x;delete c.y;c.size=460}
    sync()
  },'Reset positions & sizes'))
  diagnostics()
  content.append(action(X,'Quit Luma',()=>invoke('quit'),'Quit Luma'))
  content.append(el('small','','If a service is offline, run Start local services.ps1 on this PC and check again.'))
}
function settings(){
  content.replaceChildren()
  const tabs=el('div','tabs')
  for(const [name,image] of [['Chat',Bot],['Voice',AudioLines],['System',Settings2]]){
    const b=action(image,name,()=>{if(previewing)v.cancel();tab=name;settings()},name)
    b.classList.toggle('current',tab===name)
    b.setAttribute('aria-pressed',String(tab===name))
    tabs.append(b)
  }
  content.append(tabs)
  if(tab==='Chat')chatSettings()
  if(tab==='Voice')soundSettings()
  if(tab==='System')generalSettings()
  const start=action(WandSparkles,'Run setup',()=>openPage('Setup'),'Run setup again')
  start.className='quiet'
  content.append(start)
}
function setup(){
  content.replaceChildren()
  content.scrollTop=0
  cfg.setupStep=step
  save()
  const titles=['Meet your companion','Choose a chat model','Find your voice','Make room to move']
  const progress=el('div','steps')
  let startMode=cfg.setupView||(popped?'pop':cfg.free?'desktop':'pop')
  for(let i=0;i<titles.length;i++)progress.append(el('i',i<=step?'done':''))
  content.append(progress,el('small','step','STEP '+(step+1)+' OF 4'),el('h2','topic',titles[step]))
  if(step===0){
    content.append(el('p','','Choose who you want to talk to. You can show up to four companions and switch between them anytime.'))
    if(cfg.list.length)field('Companion',cfg.active||'',value=>{
      const c=cfg.list.find(c=>c.id===value)
      if(!c)return
      if(!c.show&&visible().length===4){error('Hide a companion first.');setup();return}
      c.show=true;select(c);setup()
    },'select',[...(!selected()?[['','Choose a companion…']]:[]),...cfg.list.map(c=>[c.id,c.name])])
    sourcePath(selected()?.path)
    const browse=action(FolderOpen,'Browse for a VRM file',pickAvatar,'Browse for a VRM file')
    browse.className='accent'
    content.append(browse,el('small','','Import a self-contained .vrm character from your PC. You’ll choose a chat model in the next step.'))
    diagnostics()
  }else if(step===1)chatSettings()
  else if(step===2)soundSettings()
  else{
    content.append(el('p','','Use the arrow in the toolbar to open a full-body window. Tap your companion to greet them, or use the footprints to let them walk across your desktop.'))
    field('Start in',startMode,id=>{
      cfg.setupView=startMode=id
    },'select',[['panel','Panel'],['pop','Full-body pop-out'],['desktop','Walk on desktop']])
    content.append(el('small','','Drag the top bar to move the chat panel. You can change these choices anytime in Settings.'))
  }
  const row=el('div','stepActions')
  const prev=action(ArrowLeft,'Back',()=>{if(previewing)v.cancel();step--;setup()},'Back')
  prev.hidden=!step
  const last=step===3
  const label=last?'Finish setup':step===1?'Test and continue':'Continue'
  function finish(){
    cfg.setup=3
    delete cfg.setupStep
    delete cfg.setupView
    closePage()
    resumeButton()
    save()
  }
  const next=action(last?Check:ArrowRight,label,async()=>{
    if(!selected()){step=0;setup();error('Choose a character or browse for a VRM file first.');return}
    if(step===0&&selected().id!==popped){
      const a=actors.get(selected().id)
      if(!a?.actor){error(a?.failed?'This character failed to load. Choose another file or retry.':'Please wait for the character to load.');return}
    }
    if(step===1){
      next.disabled=true
      icon(next,RefreshCw,'Testing model','Testing model…')
      const ok=await checkConnection()
      if(!next.isConnected)return
      next.disabled=false
      icon(next,ArrowRight,label,label)
      if(!ok){content.querySelector('.result.warning')?.scrollIntoView({block:'center'});return}
    }
    if(step===2){
      if(sampling){error('Wait for the microphone test to finish.');return}
      if(previewing)v.cancel()
      if(cfg.audio&&/^[ab]f_/.test(selected()?.engine||cfg.engine)&&health.kokoro===false){error('Install Kokoro or select another voice.');return}
      if(cfg.audio&&(selected()?.engine||cfg.engine)==='f5'&&health.f5===false){error('Start F5 or select a different voice.');return}
      if(cfg.audio&&['amy','lessac','jenny'].includes(selected()?.engine||cfg.engine)&&health.piper===false){
        error('Choose an installed voice, install Piper or switch off spoken replies.');return
      }
    }
    $('alert').hidden=true
    if(!last){step++;setup();return}
    if(!validated()){step=1;setup();return}
    if(startMode==='pop'){
      if(popped&&popped!==selected()?.id)await togglePopup()
      if(!popped)await togglePopup()
      if(!popped)return
    }else{
      if(popped)await togglePopup()
      if(popped)return
      cfg.free=startMode==='desktop';sync()
    }
    finish()
  },label)
  next.className='primary'
  row.append(prev,next)
  content.append(row,action(X,'Skip setup',finish,'Skip setup'))
}
boot()
