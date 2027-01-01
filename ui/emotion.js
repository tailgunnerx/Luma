export function emotion(text=''){
 const s=text.toLowerCase()
 for(const [key,re] of [
  ['sad',/\b(sad|hurt|cry|lonely|grief|sorry|heartbroken|depressed|worried|rough day|upset|miss you|scared)\b|😢|😭/],
  ['angry',/\b(mad|angry|furious|frustrated|annoyed)\b|😠/],
  ['love',/\b(love|hug|cute|sweet|adorable|lovely|cuddle)\b|❤|🥰/],
  ['excited',/\b(excited|amazing|hooray|we won|celebrate|yay|congrats|fantastic|awesome)\b|🎉/],
  ['hello',/\b(hello|hi|hey|wave|good morning|howdy|welcome|goodbye|bye)\b/],
  ['surprised',/\b(wow|surprise|really|unbelievable|whoa|oh my)\b|😮/],
  ['happy',/\b(happy|smile|great|funny|laugh|thanks|thank you|nice|wonderful|haha|lol)\b|😊|😂/],
  ['curious',/\?|\b(curious|wonder|why|how come|what if|think)\b/]
 ])if(re.test(s))return key
 return 'calm'
}
export function expression(){
 let active='calm',start=-5000
 return {
  react(m){active=m;start=performance.now()},
  frame(now){
   const t=Math.max(0,(now-start)/1000),v=Math.min(1,t*5)*Math.max(0,Math.min(1,(3.2-t)/1.1))
   const weight=(...names)=>names.includes(active)?v:0
   return {smile:weight('hello','happy','excited','love'),sad:weight('sad'),angry:weight('angry'),jump:weight('excited')*Math.max(0,Math.sin(t*8))**2*Math.max(0,1-t/1.6),tilt:weight('love','curious'),surprise:weight('surprised'),nod:Math.sin(t*8)*v*Math.max(0,1-t/1.3)}
  }
 }
}
