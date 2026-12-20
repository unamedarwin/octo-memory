let ff
async function probe(bytes){
 if(!bytes.length)return {}
 if(!ff){
  const base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core'
  const {default:create}=await import(base+'.js')
  ff=await create({mainScriptUrlOrBlob:base+'.js#'+btoa(JSON.stringify({wasmURL:base+'.wasm'}))})
 }
 const fs=ff.FS
 try{
  fs.writeFile('sample.bin',bytes)
  ff.setTimeout(8000)
  ff.ffprobe('-v','error','-protocol_whitelist','file','-format_whitelist','mpegts,mov,matroska,webm','-select_streams','v:0','-show_entries','stream=width,height,avg_frame_rate,r_frame_rate:format=bit_rate,duration','-of','json','-o','size.txt','sample.bin')
  const {streams=[],format={}}=JSON.parse(fs.readFile('size.txt',{encoding:'utf8'}))
  const v=streams[0]||{}
  const rate=raw=>{
   const [a,b=1]=String(raw).split('/').map(Number)
   return b>0&&a/b>0&&a/b<=500?a/b:0
  }
  return {w:+v.width||0,h:+v.height||0,fps:rate(v.avg_frame_rate)||rate(v.r_frame_rate),
          bitrate:format.duration>0?Number(format.bit_rate)||0:0,estimated:true}
 }finally{
  for(const f of ['sample.bin','size.txt'])try{fs.unlink(f)}catch{}
  ff.reset()
 }
}
function absolute(path,base){
 const u=new URL(path,base)
 if(u.protocol!=='https:'||u.username||u.password)throw Error('URL')
 return u.href
}
export function qualityOrder(a,b){
 return ((b.w*b.h)||0)-((a.w*a.h)||0)||(b.fps||0)-(a.fps||0)||(b.bitrate||0)-(a.bitrate||0)
}
export async function resolution(text,url,read){
 const variants=[]
 for(const m of text.matchAll(/^#EXT-X-STREAM-INF:([^\r\n]+)/gmi)){
  const attrs=Object.fromEntries(Array.from(m[1].matchAll(/([A-Z-]+)=("[^"]*"|[^,]+)/g),x=>[x[1],x[2]]))
  const [w,h]=(attrs.RESOLUTION||'').split('x').map(Number)
  variants.push({w:w||0,h:h||0,fps:Number(attrs['FRAME-RATE'])||0,
   bitrate:Number(attrs['AVERAGE-BANDWIDTH'])||Number(attrs.BANDWIDTH)||0,
   peak:!attrs['AVERAGE-BANDWIDTH'],master:true})
 }
 if(variants.length)return variants.sort(qualityOrder)[0]
 if(/#EXT-X-KEY:METHOD=(?!NONE)/.test(text))return {}
 const part=text.split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!l.startsWith('#'))
 const init=text.match(/#EXT-X-MAP:[^\n]*?URI="([^"]+)"/)?.[1]
 if(!part)return {}
 let bytes=await read(absolute(part,url))
 if(init){
  const header=await read(absolute(init,url))
  const joined=new Uint8Array(header.length+bytes.length)
  joined.set(header);joined.set(bytes,header.length);bytes=joined
 }
 let info=await probe(bytes)
 if(!init&&(!info.w||!info.h)){
  const next=text.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#'))[1]
  for(const path of [part,next]){
   if(!path)continue
   try{
    const sample=await read(absolute(path,url),2097152)
    const retry=await probe(sample)
    if(retry.w&&retry.h)return retry
   }catch{}
  }
  info.fps=0
 }
 const duration=Number(text.match(/^#EXTINF:([\d.]+)/m)?.[1])
 if(!init&&bytes.length>0&&bytes.length<524288&&duration>0)
  info.bitrate=bytes.length*8/duration
 return info
}
