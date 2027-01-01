const cache=new Map()
export function remember(id,source){
 if(!cache.has(id))cache.set(id,source)
}
export async function portrait(id){
 if(cache.has(id))return cache.get(id)
 if(id.endsWith('.live2d'))return null
 const bytes=await window.__TAURI__.core.invoke('model_data',{id})
 const view=new DataView(bytes),len=view.getUint32(12,true)
 const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)))
 const idx=meta.extensions?.VRMC_vrm?.meta?.thumbnailImage??meta.textures?.[meta.extensions?.VRM?.meta?.texture]?.source
 const image=meta.images?.[idx],area=meta.bufferViews?.[image?.bufferView]
 if(!area||!['image/png','image/jpeg','image/webp'].includes(image.mimeType))return null
 const src=URL.createObjectURL(new Blob([new Uint8Array(bytes,28+len+(area.byteOffset||0),area.byteLength)],{type:image.mimeType}))
 remember(id,src);return src
}
export function gaze(box){
 let x=0,y=0,tx=0,ty=0,last=0
 function move(e){
  const rect=box.getBoundingClientRect()
  tx=Math.max(-1,Math.min(1,(e.clientX-rect.left-rect.width*.5)/Math.max(rect.width*.7,1)))
  ty=Math.max(-1,Math.min(1,(e.clientY-rect.top-rect.height*.3)/Math.max(rect.height*.6,1)))
  last=performance.now()
 }
 window.addEventListener('pointermove',move,{passive:true})
 return {read(now){
  if(now-last>1700){tx=.25*Math.sin(now/2100);ty=.15*Math.cos(now/1500)}
  x+=(tx-x)*.09;y+=(ty-y)*.09;return {x,y}
 },dispose(){window.removeEventListener('pointermove',move)}}
}
