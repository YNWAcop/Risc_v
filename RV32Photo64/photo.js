const cv=$('preview'),ctx=cv.getContext('2d')
let photoCrop,photo,token=0,cx,cy,rect,prepared=[],draft=Array(4096).fill(0),pending=false,photoName='',manual=false
const sz=()=>sizes[$('dimension').selectedIndex]
$('dimension').onchange=()=>{if(prepared.length){draft=prepared[$('dimension').selectedIndex];showDraft();tip('预览 '+fmt(sz())+' · 载入时同时更新四档。')}}
function syncSize(n,pic){
 const d=sizes.indexOf(n)
 if(pending||!prepared[d])return
 if(pack(prepared[d])!==pic){$('dimension').selectedIndex=d;draft=prepared[d];showDraft();tip('当前 '+fmt(n)+' · 预览与板上图案不同。下方按实板输入校验，点载入可更新四档。');return}
 if(sz()===n)return
 $('dimension').selectedIndex=d;draft=prepared[d];showDraft();tip('已跟随配置页选择 '+fmt(n)+' · BTN0 载入，再按 BTN0 运行。')
}
function tip(t){$('message').textContent=t}
function showDraft(){
 $('candidate').innerHTML=grid('待载入 '+fmt(sz())+' · '+draft.reduce((a,b)=>a+b,0)+' 点',pack(draft),-1)+'<small>点击格子修正</small>'
 $('candidate').querySelectorAll('i').forEach((el,i)=>el.onclick=()=>{
 if(!photo||pending||i<sz()||i>=draft.length-sz()||i%sz()===0||i%sz()===sz()-1)return
 draft[i]^=1;manual=true;showDraft();tip('已修正当前档预览。重新调节阈值会重新取样。')
 })
}
function crop(){
 if(!photo||pending)return
 const w=photo.width,h=photo.height,k=Math.min(cv.width/w,cv.height/h),dx=(cv.width-w*k)/2,dy=(cv.height-h*k)/2
 rect={k,dx,dy}
 let side=Math.max(w,h)*$('zoom').value/100,x=w<side?(w-side)/2:Math.max(0,Math.min(w-side,cx-side/2)),y=h<side?(h-side)/2:Math.max(0,Math.min(h-side,cy-side/2))
 ctx.clearRect(0,0,432,284);ctx.drawImage(photo,dx,dy,w*k,h*k)
 ctx.strokeStyle='#00ffe0';ctx.lineWidth=3;ctx.strokeRect(dx+Math.max(0,x)*k,dy+Math.max(0,y)*k,Math.min(side,w)*k,Math.min(side,h)*k)
 prepared=sizes.map(n=>{
 let z=(n-2)*8,c=document.createElement('canvas');c.width=c.height=z
 let a=c.getContext('2d',{willReadFrequently:true});a.fillStyle='white';a.fillRect(0,0,z,z);a.drawImage(photo,x,y,side,side,0,0,z,z)
 if(n===64)photoCrop=c
 let data=a.getImageData(0,0,z,z).data,gray=Array(n*n).fill(0)
 for(let i=0;i<z*z;i++)gray[n+1+n*Math.floor(i/(8*z))+Math.floor(i%z/8)]+=(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2])/64
 let t=+$('threshold').value;$('val').textContent=t
 return gray.map((v,i)=>+(i>=n&&i<n*n-n&&i%n!==0&&i%n!==n-1&&($('invert').checked?v<t:v>=t)))
 })
 draft=prepared[$('dimension').selectedIndex]
 manual=false;showDraft();tip(draft.includes(1)?'一次载入四档，照片在浏览器内取样。下方显示当前输入。':'没有前景。请调整取样范围、阈值或反色。')
 if(s.page===3)syncSize(dim(s.pic),s.pic)
}
async function choose(file){
 if(pending)return
 let id=++token
 $('controls').disabled=true
 try{
 let im=new Image()
 let url=file?URL.createObjectURL(file):catSource
 try{im.src=url;await im.decode()}finally{if(file)URL.revokeObjectURL(url)}
 if(id!==token)return
 photo=im;photoName=file?file.name:'欧洲短毛猫 · 全身'
 cx=im.width/2;cy=im.height/2
 $('zoom').value=100;$('threshold').value=file?128:219;$('invert').checked=true
 $('caption').textContent=photoName;$('caption').style.overflowWrap='anywhere';crop()
 }catch{tip('照片无法解码，保留上一张。请使用 JPG、PNG 或 WebP。')}
 finally{if(token===id)$('controls').disabled=false}
}
cv.onclick=e=>{
 if(!rect||pending)return
 const b=cv.getBoundingClientRect();cx=((e.clientX-b.left)*432/b.width-rect.dx)/rect.k;cy=((e.clientY-b.top)*284/b.height-rect.dy)/rect.k;crop()
}
for(let id of ['threshold','zoom','invert'])$(id).oninput=crop
$('upload').onclick=()=>$('file').click()
$('file').onchange=e=>{let f=e.target.files[0];e.target.value='';if(f)choose(f)}
$('sample').onclick=()=>choose()
async function submitPhoto(run,heart=false){
 if(pending)return
 if(!prepared.length)return tip('请先选择照片')
 let payload=prepared.map(pack),idx=heart?0:$('dimension').selectedIndex
 if(heart)payload[0]=pack(Pixels.heart)
 let img=heart?Pixels.heart:draft,mask=pack(img),m=$('choice').selectedIndex
 if(!img.includes(1))return tip('请先调整图片，当前没有前景。')
 pending=true;$('controls').disabled=true
 try{
 if(!live){
 if(bridge||port)throw Error('等待实板连接，或切换离线。')
 reset(true);banks=payload.slice();s.m=m;s.pic=mask;offline();if(run)press(0);tip('离线模拟 · '+(fmt(dim(mask))));return
 }
 if(!s.cap||Date.now()-fresh>1200)throw Error('请加载照片版固件并确认串口在线。')
 let ack=s.ack,body=[...payload.join('').match(/../g).map(v=>parseInt(v,16)),m+(run?4:0)+(idx<<3)]
 let packet=new Uint8Array([165,92,...body,body.reduce((a,b)=>a^b,0)])
 tip('等待板上确认…')
 if(bridge){
 let r=await fetch('/mask',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:packet,signal:AbortSignal.timeout(1800)})
 if(!r.ok)throw Error('请启动照片版 Live.cmd。')
 }else{
 let writer=port.writable.getWriter();try{await writer.write(packet)}finally{writer.releaseLock()}
 }
 for(let i=0;i<60;i++){
 await new Promise(r=>setTimeout(r,35))
 if(live&&s.ack!==ack&&s.pic===mask&&s.img&&s.m===m&&(!run||s.done)){
 tip('实板确认 · '+(heart?'心形':photoName+(manual?'（已修正）':''))+' · '+(fmt(dim(mask)))+(run?' · 结果见下方':' · 请按实体 BTN0'));return
 }
 }
 throw Error('未收到匹配回读，请检查固件和连接。')
 }catch(e){tip(e.message)}finally{pending=false;$('controls').disabled=false}
}
$('load').onclick=()=>submitPhoto(false)
$('send').onclick=()=>submitPhoto(true)
$('restore').onclick=()=>submitPhoto(false,true)
$('save').onclick=()=>{
 if(!s.img||!s.done||live&&Date.now()-fresh>1200)return tip('请先完成一次有效图像运行。')
 let n=dim(s.pic),c=document.createElement('canvas');c.width=c.height=n;let g=c.getContext('2d')
 bits(output()).forEach((v,i)=>{g.fillStyle=v?'white':'black';g.fillRect(i%n,Math.floor(i/n),1,1)})
 let a=document.createElement('a');a.download=(live?'board':'sim')+'-'+n+'.png';a.href=c.toDataURL();a.click()
}
choose()

$('compare').onclick=()=>{
 if(!s.img||!s.done||live&&Date.now()-fresh>1200)return tip('请先完成 照片处理。')
 let n=dim(s.pic),cell=640/n
 if(!photoCrop||s.pic!==pack(prepared[sizes.indexOf(n)]))return tip('照片预览和板上输入不同，请先载入当前预览并运行。')
 const cropImage=photoCrop,source=bits(s.pic),edges=bits(output()),preview=live?'实板':'离线'
 $('showtitle').textContent=preview+'快照　/　'+fmt(n)+'　·　'+modes[s.m]
 $('showdata').textContent=s.c+' 周期　·　'+edges.reduce((a,b)=>a+b)+' 个轮廓点　·　'+(output()===reference(s.pic)?n*n+' 位全部一致':'与参考不一致')
 $('credit').textContent=photoName+(manual?' · 手工修正':'')+(photo.src===catSource?' · Heikki Siltala / catza.net · YukiKoKo 去背 · CC BY-SA 4.0':'')
 function paint(id,arr,over){
  let c=$(id);c.width=c.height=640;let a=c.getContext('2d')
  a.fillStyle='#edf3f5';a.fillRect(0,0,640,640)
  if(over)a.drawImage(cropImage,cell,cell,640-2*cell,640-2*cell)
  a.fillStyle=over?'#00cdb6':'#086f69'
  arr.forEach((v,i)=>{if(v)a.fillRect(i%n*cell,Math.floor(i/n)*cell,cell,cell)})
 }
 paint('orig',[],true);paint('binary',source,false)
 let over=false
 function refresh(){paint('outline',edges,over);$('outlabel').textContent=preview+(over?'轮廓叠加':'输出轮廓');$('overlay').textContent=over?'单看轮廓':'叠加在照片上'}
 $('overlay').onclick=()=>{over=!over;refresh()}
 refresh();$('showcase').showModal()
}
