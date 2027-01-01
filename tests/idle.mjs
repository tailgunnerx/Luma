import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gestures,idleMotion,shuffleBag} from '../ui/idle.js'
test('each gesture occurs once per cycle without adjacent repeats',()=>{
 const next=shuffleBag(gestures)
 let last
 for(let i=0;i<50;i++){
  const group=new Set()
  for(const _ of gestures){const item=next();assert.notEqual(item,last);group.add(item);last=item}
  assert.equal(group.size,gestures.length)
 }
})
test('varied idles fade out while busy and respect original mode',()=>{
 for(const state of [{idle:'original'},{speaking:true},{listening:true},{held:true},{walking:true},{reduced:true},{thinking:true}]){
  const idle=idleMotion(()=>.4)
  let peak=0
  for(let now=0;now<=6000;now+=32){
   const value=Math.max(...Object.values(idle.read(now,now<4000?{}:state)).map(Math.abs))
   if(now<4000)peak=Math.max(peak,value)
   if(now>5700)assert.ok(value<.001)
  }
  assert.ok(peak>.03)
 }
})
