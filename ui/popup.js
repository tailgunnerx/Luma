import {quietControls} from './idle.js'
import {mount} from './avatar.js'
import {createElement,ArrowDownLeft,Blend,Hand,Grip,ScanFace} from 'lucide'
const {core:{invoke},event:{listen},window:{getCurrentWindow}}=window.__TAURI__
const win=getCurrentWindow(),q=s=>document.querySelector(s)
let actor,latest={},pulse=0,spoken=0
const reveal=quietControls(document.body)
function control(icon,label,fn){
 const b=document.createElement('button')
 b.title=label;b.setAttribute('aria-label',label);b.append(createElement(icon));b.onclick=fn;q('nav').append(b);return b
}
function frame(close){
 q('#model').dataset.portrait=String(close)
 document.body.classList.toggle('portrait',close)
}
frame(localStorage.getItem('stage.portrait')==='true')
control(ScanFace,'Portrait or full body',()=>{
 const close=!document.body.classList.contains('portrait');frame(close);localStorage.setItem('stage.portrait',String(close))
})
control(Hand,'Wave',()=>{actor?.wave();burst('hello')})
const backdrop=control(Blend,'Transparent background',()=>{
 localStorage.setItem('stage.clear',String(!document.body.classList.contains('clear')))
 applyBackdrop()
})
function applyBackdrop(){
 const clear=localStorage.getItem('stage.clear')==='true'
 document.body.classList.toggle('clear',clear)
 backdrop.title=clear?'Restore background':'Transparent background'
 backdrop.setAttribute('aria-label',backdrop.title)
 backdrop.setAttribute('aria-pressed',String(clear))
 reveal()
}
control(ArrowDownLeft,'Return to Luma',()=>invoke('pop_close'))
applyBackdrop()
q('#resize').append(createElement(Grip))
q('#resize').onpointerdown=()=>win.startResizeDragging('SouthEast')
for(const part of [q('main'),q('footer')])part.onpointerdown=e=>{if(e.button===0)win.startDragging()}
for(let i=0;i<30;i++){
 const el=document.createElement('span');el.className='star';el.textContent='✦'
 el.style.cssText='top:'+((i*43)%83+10)+'%;left:'+((i*31)%94+3)+'%;animation-delay:-'+i*.2+'s;font-size:'+(8+i%6*3)+'px'
 q('main').prepend(el)
}
function burst(mood){
 if(['sad','angry','calm'].includes(mood)||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 for(let i=0;i<7;i++){
  const el=document.createElement('span')
  el.className='fx';el.textContent=({love:'♥',curious:'?',sad:'·',surprised:'!',angry:'!',hello:'✧'})[mood]||'✦'
  el.style.left=(i%2?28:68)+'%';el.style.top=(26+i%4*7)+'%'
  q('main').append(el)
  el.animate([{opacity:0},{opacity:1,offset:.25},{opacity:0,transform:'translate('+(i%2?-1:1)*(20+i*8)+'px,-95px) rotate(35deg)'}],{duration:1300,delay:i*55}).onfinish=()=>el.remove()
 }
}
function render(s){
 latest=s
 if(s.name)q('#name').textContent=s.name
 if(s.talking)spoken=performance.now()+350
 const mode=performance.now()<spoken?'Speaking':s.thinking?'Thinking':s.listening?'Listening':''
 q('#status').textContent=mode;document.body.classList.toggle('busy',!!mode)
 actor?.set(s)
 if(actor&&s.pulse&&pulse!==s.pulse){pulse=s.pulse;actor.react(s.emotion);burst(s.emotion)}
}
async function boot(){
 await listen('performance',e=>render(e.payload))
 const item=await invoke('pop_initial')
 render(item.state||item)
 actor=await mount(q('#model'),item.id)
 q('#notice').textContent=''
 actor.wave();render(latest)
 setInterval(()=>{if(!latest.talking&&q('#status').textContent==='Speaking')render(latest)},400)
}
boot().catch(e=>q('#notice').textContent=String(e))
