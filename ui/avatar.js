import {idleMotion} from './idle.js'
import {VRMAnimationLoaderPlugin,createVRMAnimationHumanoidTracks} from '@pixiv/three-vrm-animation'
import {gaze} from './portrait.js'
import {expression} from './emotion.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm'
const invoke=(...a)=>window.__TAURI__.core.invoke(...a)
let airiLoop
async function loadLoop(){
 const data=await invoke('airi_asset',{core:false,idle:true})
 const manager=new T.LoadingManager()
 manager.setURLModifier(()=>{throw Error('Unexpected external resource in motion')})
 const loader=new GLTFLoader(manager)
 loader.register(parser=>new VRMAnimationLoaderPlugin(parser))
 const clip=(await loader.parseAsync(data,'')).userData.vrmAnimations?.[0]
 if(!clip?.duration)throw Error('Missing idle track')
 return clip
}
async function retarget(vrm){
 // Sample in normalized bone space. Use relative hip travel to preserve foot placement.
 const clip=await (airiLoop??=loadLoop())
 const {rotation,translation}=createVRMAnimationHumanoidTracks(clip,vrm.humanoid,vrm.meta.metaVersion)
 const layers=[]
 for(const [name,track] of rotation){
  const node=vrm.humanoid.getNormalizedBoneNode(name)
  if(node)layers.push({node,sample:track.createInterpolant(),initial:node.quaternion.clone(),weight:/head|neck|spine/i.test(name)?.38:1})
 }
 const hips=vrm.humanoid.getNormalizedBoneNode('hips')
 const base=hips.position.clone(),hipTrack=translation.get('hips')?.createInterpolant()
 const origin=hipTrack?new T.Vector3().fromArray(hipTrack.evaluate(0)):null
 const q=new T.Quaternion(),delta=new T.Vector3()
 let mix=0
 return {
  reset(){for(const l of layers)l.node.quaternion.copy(l.initial);hips.position.copy(base)},
  apply(t,dt,weight){
   mix+=(weight-mix)*(1-Math.exp(-dt*7))
   const time=t%clip.duration
   for(const l of layers)l.node.quaternion.slerp(q.fromArray(l.sample.evaluate(time)),mix*l.weight)
   if(hipTrack)hips.position.addScaledVector(delta.fromArray(hipTrack.evaluate(time)).sub(origin),mix)
  }
 }
}
export async function mount(box,id){
 if(id.endsWith('.live2d'))return (await import('./live.js')).display(box)
 const data=await invoke('model_data',{id})
 const manager=new T.LoadingManager()
 manager.setURLModifier(url=>{if(!/^(blob:|data:)/.test(url))throw Error('Only embedded VRM resources are supported');return url})
 const loader=new GLTFLoader(manager)
 loader.register(p=>new VRMLoaderPlugin(p))
 const vrm=(await loader.parseAsync(data,'')).userData.vrm
 if(!vrm?.humanoid)throw Error('Missing VRM humanoid rig')
 VRMUtils.rotateVRM0(vrm)
 const scene=new T.Scene(),root=new T.Group(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,30)
 root.add(vrm.scene);scene.add(root)
 vrm.scene.traverse(o=>{o.frustumCulled=false})
 const light=new T.DirectionalLight(0xfff4ea,1.75)
 light.position.set(2,4,3)
 scene.add(light,new T.HemisphereLight(0xfffaff,0xffe0ef,1.65))
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.65))
 renderer.domElement.style.cssText='width:150%;left:-25%;right:auto';box.append(renderer.domElement)
 const bounds=new T.Box3().setFromObject(vrm.scene,true)
 const height=bounds.max.y-bounds.min.y
 cam.position.set(0,bounds.min.y+height*.515,5)
 function size(){
  const w=box.clientWidth*1.5,h=box.clientHeight;if(!w||!h)return
  renderer.setSize(w,h,false)
  cam.top=height*.55;cam.bottom=-cam.top;cam.right=cam.top*w/h;cam.left=-cam.right;cam.updateProjectionMatrix()
 }
 const eye=gaze(box)
 const observer=new ResizeObserver(size);observer.observe(box);size()
 const bone=n=>vrm.humanoid.getNormalizedBoneNode(n)
 const pose=(n,x,y,z)=>bone(n)?.rotation.set(x,y,vrm.meta.metaVersion==="0"?-z:z)
 const face=expression(),idle=idleMotion(),reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let loop=null
 try{loop=await retarget(vrm);box.dataset.motionSource='AIRI VRMA'}catch{box.dataset.motionSource='Local'}

 const state={walking:false,held:false,direction:1,talking:0}
 let zoom=0,framing=0
 let last=0,frame,wave=-5000,t=0,walk=0,hold=0
 function tick(now){
  frame=requestAnimationFrame(tick)
  if(now-last<30||!box.clientHeight)return
  const dt=Math.min(.05,(now-last)/1000);last=now;t+=dt
  const {sin,cos,max,abs,PI}=Math
  walk+=((+!!state.walking)-walk)*dt*8
  hold+=((+!!state.held)-hold)*dt*9
  const greet=sin(PI*T.MathUtils.clamp((now-wave)/1700,0,1))
  const m=face.frame(now),cursor=eye.read(now)
  const close=box.dataset.portrait==='true'
  zoom+=((close?1:0)-zoom)*Math.min(1,dt*7)
  framing+=((box.closest('.clear')?1:0)-framing)*Math.min(1,dt*7)
  const fit=Math.min(3.35-framing*1.15,Math.max(1,box.clientWidth/Math.max(1,box.clientHeight)*(5.3-framing*1.25)))
  cam.zoom=1+(fit-1)*zoom
  cam.position.y=bounds.min.y+height*(.515+(.485-.48/fit)*zoom)
  cam.updateProjectionMatrix()
  state.reduced=reduced.matches
  const rest=idle.read(now,state)
  loop?.reset()
  const stride=sin(t*6)*walk,breath=sin(t*2.25)
  root.rotation.y+=(walk*state.direction*1.13-root.rotation.y)*dt*7
  root.position.y=height*(.009*abs(stride)+.019*greet+.003*breath+.026*m.jump)
  pose('spine',.02*breath+.1*m.sad-.05*m.surprise,.04*sin(t),.023*sin(t*1.6)+hold*.11*sin(t*7))
  pose('head',.04*cos(t*2)+cursor.y*.13+.07*(state.talking||0)+m.nod*.115+.15*m.sad-.06*m.surprise,.08*sin(t*1.2)+cursor.x*.26,.06*sin(t*1.4)+.14*greet+.18*m.tilt+(state.listening?.07:0)+(state.thinking?.16:0))
  for(const [side,s] of [['left',1],['right',-1]]){
   const hi=s<0?greet:0
   pose(side+'UpperArm',.06+s*.38*stride,0,s*(-1.27+.035*breath+hi*1.4+hold*.72+m.jump*.66+.24*m.surprise))
   pose(side+'LowerArm',0,-s*.24,s*hi*(1.04+.32*sin(t*16)))
   pose(side+'Hand',0,0,s*(hi*.23*sin(t*16)-.08))
   pose(side+'UpperLeg',-s*.36*stride-.12*walk+hold*s*.18*sin(t*7),0,s*.025)
   pose(side+'LowerLeg',max(0,-s*cos(t*6))*.46*walk+hold*.36,0,0)
  }
  loop?.apply(t,dt,reduced.matches?0:(1-walk)*(1-hold)*(1-greet))
  const head=bone('head'),spine=bone('spine')
  if(head){head.rotation.y+=rest.yaw;head.rotation.x+=rest.pitch;head.rotation.z+=rest.roll}
  if(spine){spine.rotation.z+=rest.bend;spine.rotation.x-=rest.lift*.08}
  for(const [side,s] of [['left',1],['right',-1]]){
   const arm=bone(side+'UpperArm'),fore=bone(side+'LowerArm')
   const sign=vrm.meta.metaVersion==='0'?-s:s
   if(arm)arm.rotation.z+=sign*rest.lift*.57
   if(fore)fore.rotation.z+=sign*rest.lift*.42
  }
  const exp=vrm.expressionManager
  exp?.setValue('blink',max(rest.lids,1-abs(t%4.1-3.5)*10))
  exp?.setValue('happy',Math.min(.82,.06+.52*greet+.65*m.smile+rest.smile))
  exp?.setValue('sad',.74*m.sad)
  exp?.setValue('angry',.48*m.angry)
  exp?.setValue('surprised',.72*m.surprise)
  exp?.setValue('relaxed',.22*m.tilt)
  exp?.setValue('aa',state.talking||0)
  vrm.update(dt);renderer.render(scene,cam)
 }
 frame=requestAnimationFrame(tick)
 return {react(m){idle.pause(performance.now(),3100);face.react(m);if(m==="hello")wave=performance.now()},set:s=>Object.assign(state,s),wave(){wave=performance.now();idle.pause(wave)},dispose(){
  cancelAnimationFrame(frame);eye.dispose();observer.disconnect();VRMUtils.deepDispose(vrm.scene);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
 }}
}


