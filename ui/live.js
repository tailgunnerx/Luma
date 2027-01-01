import {idleMotion,shuffleBag} from './idle.js'
import {gaze,remember} from './portrait.js'
import {expression} from './emotion.js'
import * as PIXI from 'pixi.js'
import {unzipSync} from 'fflate'
const asset=core=>window.__TAURI__.core.invoke('airi_asset',{core})
let library
async function load(){
 const js=await asset(true)
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',js)),x=>x.toString(16).padStart(2,'0')).join('')
 if(hash!=='944988f1523c9f888afe3611b630121ff503ea6246971d2eeee76f45cbfb8004')throw Error('This AIRI Cubism version is untested')
 const script=document.createElement('script')
 script.textContent=new TextDecoder().decode(js)
 document.head.append(script)
 window.PIXI=PIXI
 const {Live2DModel}=await import('pixi-live2d-display/cubism4')
 Live2DModel.registerTicker(PIXI.Ticker)
 return Live2DModel
}
export async function display(box){
 const Model=await (library??=load())
 const files=[]
 for(const [name,data] of Object.entries(unzipSync(new Uint8Array(await asset(false))))){
  const path=name.split('/runtime/')[1]
  if(!path||path.endsWith('/'))continue
  const file=new File([data],path.split('/').pop(),{type:path.endsWith('.png')?'image/png':'application/octet-stream'})
  Object.defineProperty(file,'webkitRelativePath',{value:path})
  files.push(file)
 }
 const model=await Model.from(files,{autoInteract:false})
 const motions=model.internalModel.motionManager
 const list=motions.definitions?.Idle||[]
 if(list.length>1){
  const original=motions.startRandomMotion.bind(motions)
  const pick=shuffleBag(list.map((_,i)=>i))
  motions.startRandomMotion=(group,priority)=>group==='Idle'?motions.startMotion(group,pick(),priority):original(group,priority)
 }
 box.dataset.motionSource='Live2D '+list.length
 const idle=idleMotion(),reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const app=new PIXI.Application({backgroundAlpha:0,antialias:true,resolution:Math.min(devicePixelRatio,1.6)})
 app.ticker.maxFPS=30
 box.append(app.view);app.stage.addChild(model);model.anchor.set(.5,.5)
 const w=model.width,h=model.height,eye=gaze(box)
 let framing=0,zoom=0,base=1,width=0,height=0
 function size(){
  const x=box.clientWidth,y=box.clientHeight;if(!x||!y)return
  width=x;height=y;app.renderer.resize(x,y);base=Math.min(x/w*1.4,y/h*1.045);model.position.set(x/2,y/2-10);model.scale.set(base)
 }
 const observer=new ResizeObserver(size);observer.observe(box);size()
 const face=expression(),state={}
 let thumb=false
 function frame(){
  const target=box.dataset.portrait==='true'?1:0
  zoom+=(target-zoom)*.18
  framing+=((box.closest('.clear')?1:0)-framing)*.16
  const ratio=Math.min(3.5-framing*1.33,Math.max(1,width/Math.max(1,height)*(5.3-framing*1.4)))
  const scale=base*(1+(ratio-1)*zoom)
  model.scale.set(scale)
  model.position.set(width/2,height/2-10+(scale-base)*h*.445)
  if(!thumb&&width&&height&&app.view.width){
   thumb=true
   try{
    const bitmap=app.renderer.extract.canvas(model)
    const tile=document.createElement('canvas');tile.width=tile.height=128
    const d=bitmap.height*.25
    tile.getContext('2d').drawImage(bitmap,(bitmap.width-d)/2,bitmap.height*.02,d,d,0,0,128,128)
    remember('00-Hiyori.live2d',tile.toDataURL())
   }catch{}
  }
 }
 app.ticker.add(frame)
 let talk=0,lean=0,look=0
 const core=model.internalModel.coreModel
 const add=(id,v)=>core.addParameterValueById(id,v)
 model.internalModel.on('beforeModelUpdate',()=>{
  const now=performance.now(),m=face.frame(now),cursor=eye.read(now)
  state.reduced=reduced.matches
  const rest=idle.read(now,state)
  add('ParamAngleX',rest.yaw*55)
  add('ParamAngleY',-rest.pitch*52)
  add('ParamAngleZ',rest.roll*55)
  add('ParamBodyAngleZ',rest.bend*56)
  add('ParamBodyAngleX',rest.yaw*15)
  add('ParamEyeBallX',rest.eyes)
  add('ParamShoulder',rest.lift*.65)
  add('ParamBodyAngleY',rest.lift*5)
  add('ParamAngleY',rest.lift*6)
  add('ParamMouthForm',rest.smile)
  add('ParamCheek',rest.smile*.62)
  for(const side of ['L','R']){
   add('ParamEye'+side+'Open',-rest.lids)
   add('ParamEye'+side+'Smile',rest.smile)
  }
  talk+=((state.talking||0)-talk)*.57
  lean+=((state.listening?1:0)-lean)*.12
  look+=((state.thinking?1:0)-look)*.09
  if(talk>.01)core.setParameterValueById('ParamMouthOpenY',Math.min(1,talk*1.25))
  add('ParamAngleX',look*12+lean*4+cursor.x*13)
  add('ParamAngleY',6*m.nod+7*look-cursor.y*8-11*m.sad+3*talk-4*lean)
  add('ParamAngleZ',12*m.tilt+lean*6-7*look)
  add('ParamBodyAngleZ',m.tilt*4+Math.sin(now*.006)*talk*3)
  add('ParamBodyAngleY',m.nod*4-lean*3)
  add('ParamMouthForm',m.smile*.94-m.sad*.75-m.angry*.5)
  add('ParamCheek',m.smile*.6)
  add('ParamMouthOpenY',m.surprise*.4)
  add('ParamEyeBallY',look*.42-cursor.y*.43);add('ParamEyeBallX',cursor.x*.56)
  for(const side of ['L','R']){
   add('ParamEye'+side+'Smile',m.smile)
   add('ParamBrow'+side+'Y',.6*m.surprise-.24*m.sad-.4*m.angry)
   add('ParamBrow'+side+'Angle',.53*m.angry-.58*m.sad)
  }
 })
 function react(m){
  idle.pause(performance.now(),3100);face.react(m)
  const group=({hello:'Tap',excited:'FlickUp',surprised:'Flick',love:'Tap@Body'})[m]
  if(group&&model.internalModel.motionManager.definitions?.[group])model.motion(group,undefined,3)
 }
 return {set(s){Object.assign(state,s)},react,wave(){react('hello')},dispose(){eye.dispose();observer.disconnect();app.ticker.remove(frame);app.destroy(true,{children:true,texture:true,baseTexture:true})}}
}
