// Separate gesture clocks keep multiple characters from mirroring each other.
export const gestures=['glance','nod','stretch','curious','daydream','sway','smile','sleepy']
export function shuffleBag(values,random=Math.random){
 let bag=[],last
 return ()=>{
  if(!bag.length){
   bag=values.slice()
   for(let i=bag.length-1;i>0;i--){
    const k=Math.floor(random()*(i+1))
    ;[bag[i],bag[k]]=[bag[k],bag[i]]
   }
   if(bag.length>1&&bag.at(-1)===last)bag.unshift(bag.pop())
  }
  return last=bag.pop()
 }
}
export function idleMotion(random=Math.random){
 const pick=shuffleBag(gestures,random)
 let start=0,duration=0,side=1,kind='',next=0,restUntil=0,weight=0,last=-1
 const frame={yaw:0,pitch:0,roll:0,bend:0,lift:0,eyes:0,smile:0,lids:0}
 function pause(now,delay=1800){restUntil=now+delay}
 return {pause,read(now,state){
  const dt=last<0?0:Math.max(0,Math.min(120,now-last))
  if(last<0)next=now+1500+random()*1700
  last=now
  const mode=state.idle||'varied'
  const busy=state.walking||state.held||state.listening||state.thinking||state.talking>.01||state.speaking
  if(busy)pause(now)
  const enabled=mode!=='original'&&!state.reduced&&now>=restUntil
  if(enabled&&now>=next){
   kind=pick();side=random()<.5?-1:1;start=now
   duration=kind==='nod'?1950:3200+random()*2100
   next=start+duration+(mode==='lively'?800+random()*1800:3500+random()*5500)
  }
  weight+=((enabled?1:0)-weight)*(1-Math.exp(-dt/210))
  const u=duration?Math.min(1,(now-start)/duration):1
  const e=Math.sin(Math.PI*u)**2*weight
  const drift=Math.sin(2*Math.PI*u)
  const k=name=>kind===name?e:0
  frame.yaw=side*(.24*k('glance')+.11*k('daydream')+.08*k('curious'))
  frame.pitch=.16*k('nod')*Math.sin(4*Math.PI*u)-.14*k('daydream')+.12*k('sleepy')-.08*k('stretch')
  frame.roll=side*(.19*k('curious')+.09*k('smile')+.09*k('sway')*drift+.06*k('sleepy'))
  frame.bend=side*(.055*k('curious')+.08*k('sway')*drift+.024*k('glance'))
  frame.lift=k('stretch')
  frame.eyes=side*(.49*k('glance')+.25*k('daydream'))
  frame.smile=.62*k('smile')+.26*k('curious')+.28*k('stretch')
  frame.lids=.7*k('sleepy')+.35*k('stretch')
  return frame
 }}
}
export function quietControls(root){
 let timer
 function reveal(){
  root.classList.remove('resting')
  clearTimeout(timer)
  if(root.classList.contains('clear'))timer=setTimeout(()=>root.classList.add('resting'),2400)
 }
 for(const type of ['pointermove','pointerdown','keydown','focusin'])root.addEventListener(type,reveal)
 return reveal
}
