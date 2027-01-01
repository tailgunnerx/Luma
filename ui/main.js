import {createElement, Sparkles, UsersRound, Settings2, X, Mic, MicOff, ArrowUp, PanelTop, Footprints, Eye, EyeOff, ChevronUp, ChevronDown, Plus, MessageCircle, Volume2, VolumeX, Square, RotateCcw, Pencil, Check} from 'lucide'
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
const cfg={list:[],active:null,free:false,provider:'ollama',ollama:{url:'http://127.0.0.1:11434',model:'qwen3:8b'},cloud:{url:'https://api.openai.com/v1',model:''},audio:true,engine:'f5',voice:'default',device:'',panel:{},dock:{}}
try{Object.assign(cfg,JSON.parse(localStorage.getItem('luma.v1')))}catch{}
function save(){try{localStorage.setItem('luma.v1',JSON.stringify(cfg))}catch{error('Could not save preferences.')}}
const clamp=(value,max,min=0)=>Math.max(min,Math.min(value,max))
const visible=()=>cfg.list.filter(c=>c.show)
const selected=()=>cfg.list.find(c=>c.id===cfg.active)
const actors=new Map(),logs=new Map()
let page='',key='',drag=null,live=false,pending=null,mouth=0,speaking=false
const v=voice({
  status:msg=>{$('state').textContent=msg || 'Ready'},
  level:value=>$('listen').style.setProperty('--power',clamp(value,1)),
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
$('tools').append(
  action(UsersRound,'Companions',()=>openPage('Companions')),
  mode,
  action(Settings2,'Settings',()=>openPage('Settings')),
  action(X,'Quit Luma',()=>invoke('quit').catch(error))
)
for(let i=0;i<27;i++){
  const star=el('b')
  star.style.cssText='left:'+(5+i*43%90)+'%;top:'+(10+i*29%62)+'%;width:'+(5+i*7%13)+'px;animation-delay:-'+i*.27+'s'
  $('sky').append(star)
}
icon($('history'),MessageCircle,'Conversation').onclick=()=>openPage('Conversation')
$('audio').onclick=()=>{
  cfg.audio=!cfg.audio
  if(!cfg.audio) v.cancel()
  controls()
  save()
}
function controls(){
  icon($('audio'),cfg.audio?Volume2:VolumeX,cfg.audio?'Mute replies':'Speak replies')
  icon($('send'),speaking?Square:ArrowUp,speaking?'Stop speaking':'Send')
  icon($('listen'),live?MicOff:Mic,live?'Stop listening':'Start hands-free conversation')
  $('listen').classList.toggle('on',live)
  $('listen').disabled=!selected()
  $('send').disabled=(!speaking&&!!pending)||!selected()
  $('message').disabled=!selected()
  $('message').placeholder=selected()?'Message '+selected().name+'…':'Choose a companion'
}
async function toggleMic(){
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
  if(!pending&&$('message').value.trim()){
    const text=$('message').value
    $('message').value=''
    send(text)
  }
}
async function send(text){
  const c=selected()
  if(!c||pending) return
  pending=c
  v.busy(true)
  controls()
  $('state').textContent=c.name+' is thinking…'
  $('alert').hidden=$('bubble').hidden=true
  const log=logs.get(logId(c.id))||[]
  logs.set(logId(c.id),log)
  const message={role:'user',content:text.trim()}
  log.push(message)
  if(page==='Conversation')historyPage()
  try{
    const system={role:'system',content:'You are '+c.name+', a friendly desktop companion. Speak naturally in short conversational replies. Avoid markdown, stage directions and emoji unless asked. '+(c.persona||'')}
    const answer=await invoke('chat',{provider:cfg.provider,...cfg[cfg.provider],key:cfg.provider==='cloud'?key:'',messages:[system,...log.slice(-17)]})
    log.push({role:'assistant',content:answer})
    if(c!==selected())return
    $('reply').textContent=answer
    $('bubble').hidden=false
    if(page==='Conversation') historyPage()
    if(cfg.audio){
      speaking=true
      controls()
      $('state').textContent='Preparing voice…'
      await v.say(answer,cfg.engine==='windows'?'@windows':cfg.voice)
    }
  }catch(e){
    if(log.at(-1)===message){
      log.pop()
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
  const entry={node,model,plate,direction:1,next:performance.now()+2500,walking:false}
  actors.set(c.id,entry)
  node.append(model,plate)
  stage.append(node)
  plate.onclick=()=>{select(c);entry.actor?.wave();if(page==='Companions')manager();if(page==='Conversation')historyPage()}
  model.onpointerdown=e=>startDrag(e,c)
  mount(model,c.id).then(actor=>{
    if(actors.get(c.id)!==entry){actor.dispose();return}
    entry.actor=actor
    for(const child of model.childNodes)if(child.nodeType===3) child.remove()
    actor.wave()
  }).catch(e=>{
    if(actors.get(c.id)!==entry)return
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
    cfg.free=false
    if(live)toggleMic()
  }
  $('empty').hidden=!!list.length
  mode.disabled=!list.length
  document.body.classList.toggle('free',cfg.free)
  icon(mode,cfg.free?PanelTop:Footprints,cfg.free?'Return to panel':'Walk on desktop')
  for(const [id,entry] of actors)if(!list.some(c=>c.id===id)){
    entry.actor?.dispose()
    entry.node.remove()
    actors.delete(id)
  }
  list.forEach((c,index)=>{
    const entry=actors.get(c.id)||createActor(c)
    entry.node.style.order=index
    entry.node.classList.toggle('selected',c===selected())
    entry.plate.replaceChildren(el('span','',c.name))
    entry.plate.title='Talk to '+c.name
  })
  controls()
  layout()
  save()
}
function layout(){
  const list=visible(),count=Math.max(list.length,1)
  const ideal=Math.min(Math.max(320,...list.map(c=>c.size)),Math.max(100,innerHeight-224))
  const w=Math.min(innerWidth*.96,Math.max(366,cfg.free?0:count*(ideal/1.65)+32))
  frame.style.width=w+'px'
  const room=Math.max(100,Math.min(innerHeight-224,(w-28)*1.65/count))
  const height=Math.min(room,Math.max(320,...list.map(c=>c.size)))
  stage.style.height=cfg.free?'0px':height+38+'px'
  list.forEach((c,i)=>{
    const a=actors.get(c.id)
    const h=cfg.free?Math.min(innerHeight-80,innerWidth*1.6,c.size):Math.min(room,c.size)
    a.width=h/1.65
    a.height=h+38
    a.node.style.width=a.width+'px'
    a.node.style.height=a.height+'px'
    if(cfg.free){
      c.x??=(innerWidth-a.width)*(i+1)/(count+1)
      c.y??=innerHeight-a.height-76
      place(c,a)
    }else{
      a.node.style.left=a.node.style.top=''
    }
  })
  const pos=cfg.free?cfg.dock:cfg.panel
  const maxX=innerWidth-w,maxY=innerHeight-frame.offsetHeight
  frame.style.left=clamp(pos.x??(cfg.free?24:maxX/2),maxX-6,6)+'px'
  frame.style.top=clamp(pos.y??(cfg.free?maxY-80:maxY/2),maxY-6,6)+'px'
  const top=frame.offsetTop+frame.offsetHeight-106
  $('bubble').classList.toggle('below',top<innerHeight*.2+75)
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
  const target=cfg.free&&c?c:cfg.free?cfg.dock:cfg.panel
  drag={target,c,x:e.clientX,y:e.clientY,left:target===c?c.x:frame.offsetLeft,top:target===c?c.y:frame.offsetTop}
  e.currentTarget.setPointerCapture(e.pointerId)
  zones()
}
for(const node of [$('bar'),$('sky'),stage,document.querySelector('footer')]){
  node.onpointerdown=e=>{if(!drag)startDrag(e)}
}
window.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.hypot(dx,dy)<4&&!drag.moved)return
  drag.moved=true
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
      if(c.x<0||c.x>innerWidth-a.width)a.direction*=-1
      place(c,a)
    }
    a.actor?.set({walking,direction:a.direction,held:drag?.c===c&&!!drag.moved,talking:c===pending?mouth:0,thinking:c===pending&&!speaking})
  }
}
let lastZones=''
function zones(){
  const rects=drag?[[0,0,innerWidth,innerHeight]]:[...document.querySelectorAll('.zone:not([hidden]),.free .actor,#bubble:not([hidden])')].map(n=>{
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
  const {left,top,right}=frame.getBoundingClientRect()
  const w=drawer.offsetWidth
  drawer.style.left=(right+w+24<innerWidth?right+14:left>w+24?left-w-14:(innerWidth-w)/2)+'px'
  drawer.style.top=clamp(top,innerHeight-drawer.offsetHeight-14,14)+'px'
}
function closePage(){
  page=''
  drawer.hidden=true
  zones()
}
icon($('back'),X,'Close').onclick=closePage
function openPage(title){
  if(page===title)return closePage()
  page=title
  drawer.hidden=false
  drawer.querySelector('h2').textContent=page
  if(page==='Companions')manager()
  if(page==='Settings')settings()
  if(page==='Conversation')historyPage()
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
  input.oninput=()=>{change(input.value);save()}
  label.append(input)
  content.append(label)
  return input
}
function logId(id){return JSON.stringify([id,cfg.provider,cfg[cfg.provider].url])}
function historyPage(){
  content.replaceChildren()
  const log=logs.get(logId(cfg.active))||[]
  content.append(el('small','',selected()?selected().name+' · This provider · This session':'No companion selected'))
  for(const m of log)content.append(el('div','line '+m.role,m.content))
  if(!log.length)content.append(el('p','','Your messages will appear here.'))
  else{
    const reset=action(RotateCcw,'Clear conversation',()=>{
      logs.delete(logId(cfg.active))
      $('bubble').hidden=true
      historyPage()
    },'Clear conversation')
    reset.disabled=!!pending
    content.append(reset)
  }
  content.scrollTop=content.scrollHeight
}
function manager(){
  content.replaceChildren(el('small','',visible().length+' of 4 visible · Select a name to edit'))
  cfg.list.forEach((c,i)=>{
    const row=el('div','entry'+(selected()===c?' active':''))
    const toggle=()=>{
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
    const name=el('button','name',c.name)
    name.title=c.name
    name.onclick=()=>{if(c.show){select(c);manager()}else toggle()}
    row.append(name,up,down,action(c.show?Eye:EyeOff,c.show?'Hide':'Show',toggle))
    content.append(row)
  })
  const add=action(Plus,'Import VRM',()=>$('file').click(),'Import VRM')
  add.className='primary'
  content.append(add)
  const c=selected()
  if(!c)return
  const name=field('Name on plaque',c.name,value=>{
    c.name=value.trim()||'Companion'
    content.querySelector('.active .name').textContent=c.name
    sync()
  })
  name.maxLength=36
  field('Personality',c.persona||'',value=>c.persona=value,'textarea').placeholder='Warm, playful and curious…'
  field('Character size',c.size,value=>{c.size=Number(value);layout()},'range')
  const walk=action(c.walk?Check:Footprints,'Toggle walking',()=>{c.walk=!c.walk;save();manager()},c.walk?'Walking enabled':'Enable walking')
  content.append(walk,el('small','','Walking applies in desktop mode. Drag a character to move them or tap to wave.'))
}
function settings(){
  content.replaceChildren()
  field('Chat provider',cfg.provider,value=>{cfg.provider=value;settings()},'select',[['ollama','Local · Ollama'],['cloud','Cloud · OpenAI compatible']])
  const p=cfg[cfg.provider]
  field('Base URL',p.url,value=>{p.url=value.trim();if(cfg.provider==='cloud'){key='';$('token').value=''}})
  field('Model',p.model,value=>p.model=value.trim())
  if(cfg.provider==='cloud'){
    field('API key · This session only',key,value=>key=value.trim(),'password').id='token'
    content.append(el('small','','Cloud chat sends text and recent conversation to this endpoint. Voice processing stays local.'))
  }
  const mic=field('Microphone',cfg.device,value=>cfg.device=value,'select',[['','System default']])
  navigator.mediaDevices?.enumerateDevices().then(devices=>{
    for(const d of devices.filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'))mic.add(new Option(d.label||'Microphone '+mic.length,d.deviceId))
    mic.value=cfg.device
    if(mic.selectedIndex<0)mic.selectedIndex=0
  }).catch(error)
  field('Spoken replies',cfg.engine,value=>{cfg.engine=value;settings()},'select',[['f5','F5-TTS · Local'],['windows','Windows · Quick']])
  if(cfg.engine==='f5')field('F5-TTS voice',cfg.voice,value=>cfg.voice=value.trim()||'default')
  content.append(el('small','','Restart listening after changing microphones. Whisper and F5-TTS use the local bridge on port 8000.'))
  content.append(action(RotateCcw,'Reset positions',()=>{
    cfg.panel={};cfg.dock={}
    for(const c of cfg.list){delete c.x;delete c.y;c.size=460}
    sync()
  },'Reset positions & sizes'))
}
function addCharacter(item){
  const c={...item,size:460,walk:true,show:visible().length<4}
  cfg.list.push(c)
  return c
}
$('add').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const file=$('file').files[0]
  $('file').value=''
  if(!file)return
  if(file.size>150000000)return error('Choose a VRM under 150 MB.')
  if(!/\.vrm$/i.test(file.name))return error('Please choose a .vrm file.')
  $('state').textContent='Importing…'
  try{
    const bytes=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(file)
    })
    const item=await invoke('import_avatar',{name:file.name,bytes})
    const c=cfg.list.find(c=>c.id===item.id)||addCharacter(item)
    if(visible().length<4)c.show=true
    if(c.show)select(c)
    else{save();error('Imported. Hide another companion to show this one.')}
    if(page==='Companions')manager()
  }catch(e){error(e)}
  finally{$('state').textContent=live?'Listening…':'Ready'}
}
async function boot(){
  try{
    const items=await invoke('avatars')
    cfg.list=cfg.list.filter(c=>items.some(item=>item.id===c.id))
    const first=!cfg.list.length
    for(const item of items)if(!cfg.list.some(c=>c.id===item.id)){
      const c=addCharacter(item)
      if(first&&cfg.list.length>1)c.show=false
    }
  }catch(e){error(e)}
  sync()
  requestAnimationFrame(tick)
}
new ResizeObserver(positionPage).observe(drawer)
window.addEventListener('resize',layout)
setInterval(zones,50)
boot()


