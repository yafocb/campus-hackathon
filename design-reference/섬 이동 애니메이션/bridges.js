export async function mount(atlas, options={}) {
 const url=new URL('./catalog.json',import.meta.url)
 const c=await (await fetch(url)).json()
 const settings={...c.options,...options}
 async function load(path){
  const image=new Image()
  image.src=new URL(path,url)
  await image.decode()
  return image
 }
 const [sea,tide]=await Promise.all([load(c.sea.path),load(c.sea.tidePath)])
 const layers=await Promise.all(c.assets.sort((a,b)=>a.z-b.z).map(async a=>{
   const img=new Image()
   img.src=new URL(a.path,url)
   await img.decode()
   return {...a,img,depth:a.tidePath?await load(a.tidePath):null,teal:a.brightPath?await load(a.brightPath):img}
 }))
 const canvas=document.createElement('canvas')
 ;[canvas.width,canvas.height]=c.pixels
 canvas.setAttribute('aria-hidden','true')
 canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated'
 atlas.prepend(canvas)
 const ctx=canvas.getContext('2d')
 const media=matchMedia('(prefers-reduced-motion: reduce)')
 let last=-Infinity,dirty=true,off=false
 function clear(){
  ctx.globalAlpha=1
  ctx.clearRect(0,0,...c.pixels)
  if(settings.brightSea){
   ctx.globalCompositeOperation=c.sea.blend
   ctx.drawImage(settings.tide?tide:sea,...c.sea.anchor)
  }
 }
 clear()
 function draw(ms,x,y){
  const s=settings,p=c.performance,d=c.distance
  if(media.matches||s.reduced||(!s.background&&!s.lighting)||ms<=0){
   if(!off)clear()
   off=true;last=-Infinity;return
  }
  const dt=ms-last
  if(!dirty&&dt>=0&&dt<1000/(s.low?p.lowFps:p.fps))return
  dirty=off=false;last=ms;clear()
  for(const a of layers){
   const light=a.z>=19, detailed=s.brightSea&&s.tide
   if(a.tideOnly&&!detailed)continue
   if(!(light?s.lighting:s.background)||(s.low&&p.skipLow.includes(a.channel)))continue
   const [w,h]=a.frame
   for(const i of a.instances){
    const u=i.x-a.anchor[0],v=i.y-a.anchor[1]
    let alpha=i.gain*(s[a.channel]??1)*(s[a.id]??1)
    if(a.id===a.channel)alpha=i.gain*(s[a.id]??1)
    if(light){
     const dist=Math.hypot((u+w/2)*c.world[0]/canvas.width-x,(v+h/2)*c.world[1]/canvas.height-y)
     const t=Math.min(1,Math.max(0,(d.far-dist)/(d.far-d.near)))
     const target=d.idle+(d.active-d.idle)*t*t*(3-2*t)
     i.level=dt<0||!Number.isFinite(dt)?target:target+((i.level??target)-target)*Math.exp(-dt/d.smoothingMs)
     alpha*=i.level
    }
    if(detailed)alpha*=a.tideGain??1
    if(a.channel==="wake")alpha*=s.koi??1
    if(alpha<=0)continue
    ctx.globalAlpha=Math.min(1,alpha)
    ctx.globalCompositeOperation=a.blend
    const f=(Math.floor(ms*a.count/a.durationMs)+i.phase)%a.count
    ctx.drawImage(detailed&&a.depth?a.depth:s.brightSea?a.teal:a.img,f%a.columns*w,Math.floor(f/a.columns)*h,w,h,u,v,w,h)
   }
  }
 }
 function reset(){clear();last=-Infinity;dirty=true}
 media.addEventListener('change',reset)
 return {draw,canvas,configure(o){Object.assign(settings,o);reset()},destroy(){media.removeEventListener('change',reset);canvas.remove()}}
}
