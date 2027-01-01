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
 const app=new PIXI.Application({backgroundAlpha:0,antialias:true,resolution:Math.min(devicePixelRatio,1.6)})
 app.ticker.maxFPS=30
 box.append(app.view);app.stage.addChild(model);model.anchor.set(.5,.5)
 const w=model.width,h=model.height
 function size(){
  const x=box.clientWidth,y=box.clientHeight;if(!x||!y)return
  app.renderer.resize(x,y);model.position.set(x/2,y/2-6);model.scale.set(Math.min(x/w*1.4,y/h*1.06))
 }
 const observer=new ResizeObserver(size);observer.observe(box);size()
 let mouth=0
 model.internalModel.on('beforeModelUpdate',()=>{if(mouth)model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY',mouth)})
 return {set(state){mouth=state.talking||0},wave(){model.motion('Idle',undefined,3)},dispose(){observer.disconnect();app.destroy(true,{children:true,texture:true,baseTexture:true})}}
}

