import {assets,sdk} from './config.js'
const base=new URL(assets,import.meta.url)
function disk(bytes){
 return {size:bytes.length,readOnly:true,flags:1,read(offset,views){
 for(const v of views){v.set(bytes.subarray(offset,offset+v.length));offset+=v.length}
 },write(){throw Error('RO')}}
}
async function read(file){
 const r=await fetch(new URL(file,base));if(!r.ok)throw Error(file+' '+r.status)
 return new Uint8Array(await r.arrayBuffer())
}
export async function boot(server,progress){
 const {createKernel,wispBackend}=await import(new URL('web.mjs',new URL(sdk,import.meta.url)).href)
 async function assemble(prefix,count,size,step){
  const data=new Uint8Array(size)
  let off=0
  for(let i=0;i<count;i++){
   const block=await read(prefix+String(i).padStart(2,'0'))
   data.set(block,off);off+=block.length;progress(5+(step+i)*3)
  }
  if(off!==size)throw Error('Imatge incompleta')
  return data
 }
 const deb=await assemble('os-',4,77791232,0)
 const lib=await assemble('lib-',11,220217344,4)
 const vm=await createKernel({distro:disk(deb),disks:[disk(lib)],...(server?{net:wispBackend(server)}:{})})
 const r=await vm.exec('sh',['-c','sudo mkdir -p /mnt/lib; for d in /dev/wd?; do if sudo mount -t erofs -o ro "$d" /mnt/lib && test -f /mnt/lib/chromium/chromium-headless-shell; then exit 0; fi; sudo umount /mnt/lib; done; exit 1'])
 if(r.exitCode)throw Error('Disc '+r.stderr.slice(-200))
 progress(60);return vm
}
export const command='export LD_LIBRARY_PATH=/mnt/lib/aarch64-linux-gnu:/mnt/lib/aarch64-linux-gnu/pulseaudio:/mnt/lib/chromium; timeout 110 /mnt/lib/chromium/chromium-headless-shell --disable-gpu --disable-dev-shm-usage --disable-background-networking --virtual-time-budget=10000 --dump-dom --log-net-log=/tmp/net.json "$1"'
