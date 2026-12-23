function createTrophies([catalog, sources], storage=localStorage, namespace='mogak.trophy.') {
  const {version,slots,parts}=catalog
  const groups=slots.map(slot=>parts.filter(p=>p.slot===slot))
  const images=new Map()
  function get(id) {
    const record=JSON.parse(storage.getItem(namespace+id))
    if(record && (record.version!==version || record.id!==id ||
      record.parts?.length!==slots.length ||
      groups.some((g,i)=>!g.some(p=>p.id===record.parts[i]))))
      throw Error('저장 데이터 또는 카탈로그 버전을 확인하세요.')
    return record
  }
  function award(id) {
    if(typeof id!=='string'||!id.trim()) throw Error('획득 ID가 필요합니다.')
    const old=get(id)
    if(old) return old
    const bytes=crypto.getRandomValues(new Uint8Array(slots.length))
    const record={id,version,time:Date.now(),parts:groups.map((g,i)=>{
      if(g.length!==8) throw Error('슬롯별 8종 필요')
      return g[bytes[i]%8].id
    })}
    storage.setItem(namespace+id,JSON.stringify(record))
    return record
  }
  function list() {
    return Array.from({length:storage.length},(_,i)=>storage.key(i))
      .filter(k=>k.startsWith(namespace)).map(k=>get(k.slice(namespace.length)))
      .sort((a,b)=>b.time-a.time)
  }
  async function render(record,canvas=document.createElement('canvas'),scale=1) {
    const layers=record.parts.map(id=>parts.find(p=>p.id===id)).sort((a,b)=>a.layer-b.layer)
    const loaded=await Promise.all(layers.map(async p=>{
      if(!images.has(p.id)){
        const img=new Image()
        img.src=sources[p.id]||p.path
        images.set(p.id,img)
      }
      const img=images.get(p.id)
      await img.decode()
      return img
    }))
    canvas.width=canvas.height=96*scale
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingEnabled=false
    loaded.forEach(img=>ctx.drawImage(img,0,0,canvas.width,canvas.height))
    return canvas
  }
  return {get,award,list,render}
}
