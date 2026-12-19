let ff
async function probe(bytes){
 if(!bytes.length)return ''
 if(!ff){
  const base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core'
  const {default:create}=await import(base+'.js')
  ff=await create({mainScriptUrlOrBlob:base+'.js#'+btoa(JSON.stringify({wasmURL:base+'.wasm'}))})
 }
 const fs=ff.FS
 try{
  fs.writeFile('sample.bin',bytes)
  ff.setTimeout(8000)
  ff.ffprobe('-v','error','-protocol_whitelist','file','-format_whitelist','mpegts,mov,matroska,webm','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0:s=x','-o','size.txt','sample.bin')
  const match=fs.readFile('size.txt',{encoding:'utf8'}).match(/^([1-9]\d{0,4})x([1-9]\d{0,4})/m)
  return match?match[1]+'×'+match[2]:''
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
export async function resolution(text,url,read){
 const sizes=[]
 for(const m of text.matchAll(/^#EXT-X-STREAM-INF:.*?\bRESOLUTION=(\d{1,5})x(\d{1,5})/gmi))
  sizes.push([Number(m[1]),Number(m[2])])
 if(sizes.length){
  const [w,h]=sizes.sort((a,b)=>b[0]*b[1]-a[0]*a[1])[0]
  return 'màx. '+w+'×'+h
 }
 if(/#EXT-X-KEY:METHOD=(?!NONE)/.test(text))return ''
 const part=text.split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!l.startsWith('#'))
 const init=text.match(/#EXT-X-MAP:[^\n]*?URI="([^"]+)"/)?.[1]
 if(!part&&!init)return ''
 return probe(await read(absolute(init||part,url)))
}
