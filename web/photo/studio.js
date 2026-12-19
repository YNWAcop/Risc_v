'use strict';
const $=id=>document.getElementById(id),txt=(id,s)=>$(id).textContent=s,dim=n=>n+' × '+n;
const arithmetic=`# x12 = 10 + 3，x13 = 10 - 3
addi x1, x0, 10
addi x2, x0, 3
add x12, x1, x2
sub x13, x1, x2
sw x12, 0(x0)
sw x13, 4(x0)`;
let general=false,photoDraft='',generalDraft=arithmetic;
let base,program,template,online=false,busy=false,observing=false,stamp='',lastKey='',rows={},actual=0;
function msg(s,error=false){txt('notice',s);$('notice').classList.toggle('bad',error)}
function lock(){
 for(const id of ['asm','file','reset','demo','predict','mode'])$(id).disabled=busy;
 $('run').disabled=busy||!program||!online||(!general&&!base);
}
function canvas(id,data,n){
 const c=$(id);c.width=c.height=n;
 const ctx=c.getContext('2d'),img=ctx.createImageData(n,n);
 data.forEach((v,i)=>img.data.set([v,v,v,255],i*4));ctx.putImageData(img,0,0);
}
function preview(){
 if(general||!base||!program)return;
 const n=program.n,idx=i=>Math.floor((2*i+1)*32/n);
 canvas('gray',Array.from({length:n*n},(_,i)=>base[idx(Math.floor(i/n))*64+idx(i%n)]),n);
 txt('input','采样预览 · '+dim(n));
}
function clearResult(){
 Dmem.reset();$('out').width=64;$('waiting').hidden=false;$('save').disabled=true;
 txt('output','板端卷积');txt('check','等待发送');
 for(const key of ['actual','cycles','miss','rate','trace','panel'])txt(key,key==='trace'||key==='panel'?'':'—');
}
function resetRows(){
 rows={};lastKey='';txt('compare','同图同程序分别运行两次');
 for(const id of ['static','dynamic'])for(const cell of [...$(id).cells].slice(1))cell.textContent='—';
}
function compile(){
 observing=false;clearResult();resetRows();program=null;txt('words','');
 document.body.classList.toggle('general',general);
 $('generalBlock').hidden=!general;$('photoBlock').hidden=general;
 document.querySelector('h1').textContent=general?'通用汇编编程':'照片边缘提取';
 txt('measure',general?'x12（有符号）':'执行分辨率');
 const hand=$('mode').value==='hand';
 txt('hint',hand?'按 BTN3 进入拨码所选页面。配置页由 SW3:2 选择档位，覆盖首条指令的边长。':'编辑 .equ N, 32 的边长（8～64）和 LIMIT 阈值。支持完整汇编或每行一条机器码。');
 if(general)txt('hint','可直接输入汇编或机器码，最多 64 条。无需设置 N。示例运行后查询地址 0 与 4。');
 txt('run',hand?'下发照片和程序 · 等待按键':'编译并发送到开发板 →');
 try{
  const {words}=Assembler.assemble($('asm').value,()=>{throw Error('照片通过数据区装载，请移除 .image')});
  const n=words[0]>>>20;
  if(!general&&((words[0]&0xfffff)!==0x613||n<8||n>64))throw Error('首条指令应为 addi x12, x0, N，N 取 8～64');
  if(hand&&![8,16,32,64].includes(n))throw Error('手动模式的初始边长请选择 8、16、32 或 64');
  program={n,words,manual:hand};txt('planned',(general?'RV32I':dim(n))+' · '+words.length+' 条');
  txt('words',words.map(w=>'0x'+w.toString(16).padStart(8,'0')).join('\n'));
  preview();msg('编译通过 · 等待下发');
 }catch(e){txt('planned','未通过编译');msg(e.message,true)}
 lock();
}
async function photo(file){
 busy=true;lock();observing=false;
 try{
  const img=await createImageBitmap(file),w=img.width,h=img.height,d=Math.min(w,h);
  txt('original',dim(w).replaceAll(' ',''));
  const ctx=$('src').getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  ctx.drawImage(img,(w-d)/2,(h-d)/2,d,d,0,0,384,384);img.close();
  const small=document.createElement('canvas');small.width=small.height=64;
  const g=small.getContext('2d');g.imageSmoothingQuality='high';g.drawImage($('src'),0,0,64,64);
  const data=g.getImageData(0,0,64,64).data;
  base=Uint8Array.from({length:4096},(_,i)=>Math.round(.299*data[4*i]+.587*data[4*i+1]+.114*data[4*i+2]));
  compile();
 }catch(e){msg('无法解码照片，请换用 JPG 或 PNG',true)}
 finally{busy=false;lock()}
}
function trace(r){
 const body=$('trace');body.replaceChildren();
 const count=Math.min(r.cycles,32);
 r.trace.slice(0,count).forEach((v,i)=>{
  const bits=(j,len=1)=>Math.floor(v/2**j)%2**len;
  const tr=body.insertRow(),cell=s=>tr.insertCell().textContent=s;
  cell(r.cycles-count+i+1);
  for(let j=0;j<5;j++)cell(bits(34-j)?bits(j*6,6):'–');
  if(bits(43)){
   tr.className=bits(42)===bits(44)?'hit':'bad';
   cell((bits(42)?'跳':'顺序')+' / '+(bits(44)?'跳':'顺序'));
  }else cell(bits(35)?'停顿':'');
 });
}
function show(r){
 clearResult();actual=r.n;
 const ok=(r.status&1)&&!(r.status&24)&&r.writes===r.n*r.n&&r.x12===r.n;
 const name=r.status&32?'dynamic':'static';
 const rate=r.branches?((1-r.misses/r.branches)*100).toFixed(2)+'%':'—';
 txt('actual',dim(r.n));txt('cycles',r.cycles);txt('miss',r.misses+' / '+r.branches);txt('rate',rate);
 trace(r);
 if(general){
   txt('actual',r.x12|0);txt('check','程序执行完毕');
   msg('已完成 '+r.retired+' 条指令 · x12 = '+Dmem.hex(r.x12)+' · 写入 '+r.writes+' 个字');
   Dmem.attach(r,0);
 }else{
 txt('input','板端输入 · '+dim(r.n));canvas('gray',r.gray,r.n);
 if(r.manual)txt('panel',['调试页 · BTN0 运行，BTN1 暂停，BTN2 单步。SW1:0 设为 01 手绘、10 回读、11 配置，再按 BTN3。','手绘页 · 四位拨码指定四像素，BTN0 写入，BTN1 后退，BTN2 清空，BTN3 保存退出。','回读页 · BTN0 下一组，BTN1 上一组，BTN2 回起点，BTN3 退出。','配置页 · BTN2 循环切换边长，BTN0 装载返回，再按 BTN0 运行。'][r.page]+' 当前组 '+r.pos);
 if(!ok){
  const fail=r.status&25;
  msg(r.status&8?'程序超过 200 万拍，已停止':fail?'输出不完整。检查 x12、SB 地址和写入数 '+r.writes:r.status&2?'正在运行':'已装载 · 等待板上按键',!!fail);
  return;
 }
 canvas('out',r.pixels,r.n);$('waiting').hidden=true;$('save').disabled=false;
 txt('output','实板输出 · '+dim(r.n));txt('check','已回读 '+r.writes+' 像素');
 msg('完成 · x12 = '+r.x12+'，DMEM 从 0x2000 起连续写入 '+r.writes+' 字节');
 }
 const key=JSON.stringify([program.words,r.gray]);
 if(key!==lastKey){resetRows();lastKey=key}
 rows[name]=r;
 [r.cycles,r.misses,rate,general?String(r.x12|0):dim(r.n)].forEach((v,i)=>$(name).cells[i+1].textContent=v);
 if(rows.static&&rows.dynamic){
  const equal=rows.static.x12===rows.dynamic.x12&&rows.static.pixels.every((v,i)=>v===rows.dynamic.pixels[i]);
  txt('compare',equal?'输出一致 · 动态节省 '+(rows.static.cycles-rows.dynamic.cycles)+' 拍':'两次输出不同，请检查程序');
 }
}
async function request(url,options){
 const r=await (await fetch(url,options)).json();
 if(r.error)throw Error(r.error);return r;
}
function signature(r){return [r.rev,r.n,r.page,r.pos,r.cycles,r.status&63].join('/')}
let polling=false;
async function poll(){
 if(polling||busy)return;
 polling=true;
 try{
  const r=await request('/state');if(busy)return;
  online=true;txt('link','●  Zybo Z7-10 在线　·　单核');
  if(observing&&!r.manual){observing=false;clearResult();msg('另一程序已接管开发板，请重新下发照片',true)}
  if(observing&&r.n&&signature(r)!==stamp){
   const data=await request('/read');if(observing&&!busy){stamp=signature(data);show(data)}
  }
 }catch(e){online=false;txt('link',e.message)}
 finally{polling=false;lock()}
}
$('run').onclick=async()=>{
 busy=true;observing=false;lock();clearResult();msg(general?'正在下发程序…':'正在下发程序与灰度图…');
 try{
  const r=general?await Dmem.post('/execute',{words:program.words,predict:+$('predict').value}):await request('/run',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...program,predict:+$('predict').value,gray:btoa(String.fromCharCode(...base))})});
  if(!general&&r.n!==program.n)throw Error('板端边长与本次程序不一致');
  show(r);stamp=signature(r);observing=!!r.manual;
 }catch(e){msg(e.message,true)}
 finally{busy=false;lock()}
};
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=$('out').toDataURL('image/png');
 a.download='rv32-convolution-'+actual+'x'+actual+'.png';a.click();
};
$('toggle').onclick=()=>{$('words').hidden=!$('words').hidden;txt('toggle',$('words').hidden?'查看机器码':'收起机器码')};
$('file').onchange=e=>{if(e.target.files.length)photo(e.target.files[0]);e.target.value=''};
$('demo').onclick=async()=>photo(await (await fetch('/cat.png')).blob());
$('reset').onclick=()=>{$('asm').value=general?arithmetic:template;compile()};
$('asm').oninput=compile;
$('mode').onchange=()=>{
 const next=$('mode').value==='general';
 if(next!==general){
  if(next)photoDraft=$('asm').value;else generalDraft=$('asm').value;
  general=next;$('asm').value=general?generalDraft:photoDraft;
 }
 compile();
};
$('predict').onchange=()=>{observing=false;clearResult();preview();msg('策略已更改，等待重新发送')};
(async()=>{
 template=await (await fetch('/kernel.s')).text();$('asm').value=template;
 await $('demo').onclick();poll();setInterval(poll,650);
})();
