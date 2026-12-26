'use strict';
const $=id=>document.getElementById(id),txt=(id,s)=>$(id).textContent=s,dim=n=>n+' × '+n;
const arithmetic=`# x12 = 10 + 3，x13 = 10 - 3
addi x1, x0, 10
addi x2, x0, 3
add x12, x1, x2
sub x13, x1, x2
sw x12, 0(x0)
sw x13, 4(x0)`;
let general=false,binary=false,photoDraft='',generalDraft=arithmetic;
let photoPredict='1',binaryPredict='1';
let base,program,template,online=false,busy=false,observing=false,stamp='',lastKey='',rows={},actual=0;
function msg(s,error=false){txt('notice',s);$('notice').classList.toggle('bad',error)}
function lock(){
 const held=busy||keyLock;
 for(const id of ['asm','file','reset','demo','predict','mode','mask','algorithm','binarySize','threshold','seg','usePhoto'])$(id).disabled=held;
 $('simulate').disabled=held||!program;
 $('run').disabled=held||!program||!online||(!general&&!binary&&!base);
}
function canvas(id,data,n){
 const c=$(id);c.width=c.height=n;
 const ctx=c.getContext('2d',{willReadFrequently:true}),img=ctx.createImageData(n,n);
 data.forEach((v,i)=>img.data.set([v,v,v,255],i*4));ctx.putImageData(img,0,0);
}
// Count the data before drawing, then check the actual canvas backing pixels.
function diagnose(input,ref,out,source=''){
 const count=a=>a.reduce((k,v)=>k+Number(v>0),0);
 const n=count(input),m=ref?count(ref):null,k=out?count(out):null;
 const fields=['输入非零 '+n+'/'+input.length];
 if(ref)fields.push('参考轮廓 '+m);
 if(out)fields.push(source+'输出非零 '+k);
 let why='';
 if(!n&&binary&&$('mask').value==='black')why='当前选择了全黑测试图案，点击「使用当前照片」切回照片';
 else if(!n)why=binary?'输入已全黑，请检查采样尺寸、自动分割和阈值':'采样灰度全零，请检查原图';
 else if(out&&!k)why=ref&&m?'参考有轮廓，结果全零，请核对程序和读取结果':binary?'没有提取到轮廓':'卷积结果全零，可尝试降低 LIMIT';
 if(out){
   const c=$('out'),rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   if(out.some((v,i)=>rgba[4*i]!==v))why='数据与画布像素不一致，请检查浏览器渲染';
   else if(k)fields.push('画布像素已核对');
 }
 $('diagnosis').classList.toggle('bad',!!why);
 txt('diagnosis',fields.concat(why?[why]:[]).join(' · '));
}
function preview(){
 if(program?.n===128&&!general)txt('hint',tileHint);
 if(binary&&program){
  const {n,bits}=program;
  canvas('gray',bits.map(v=>v*255),n);
  const ref=Pixels.reference(bits,n);
  canvas('expected',ref.map(v=>v*255),n);
  diagnose(bits,ref);
  txt('referenceTitle','参考轮廓 · '+dim(n));
  txt('input','二值输入 · '+dim(n));
  return;
 }
 if(general||!base||!program)return;
 if(program.n===128){canvas('gray',gray128,128);txt('input','采样预览 · 128 × 128');return}
 const n=program.n,idx=i=>Math.floor((2*i+1)*32/n);
 canvas('gray',Array.from({length:n*n},(_,i)=>base[idx(Math.floor(i/n))*64+idx(i%n)]),n);
 txt('input','采样预览 · '+dim(n));
}
function clearResult(){
 txt('diagnosis','');txt('readback','');txt('binaryCompare','');txt('traceTitle','五级流水线 · 末 32 拍');
 $('replay').hidden=true;txt('strategy','预测命中率');txt('waiting','等待运行');txt('save','导出板端 PNG ↓');
 Dmem.reset();$('out').width=64;$('waiting').hidden=false;$('save').disabled=true;
 txt('output',binary?'运行结果':'板端卷积');txt('check',binary?'等待运行':'等待发送');
 for(const key of ['actual','cycles','miss','rate','trace','panel'])txt(key,key==='trace'||key==='panel'?'':'—');
}
function resetRows(){
 rows={};lastKey='';txt('compare','同图同程序分别运行两次');
 for(const id of ['static','dynamic'])for(const cell of [...$(id).cells].slice(1))cell.textContent='—';
}
const binaryDrafts=new Map();
let draftKey='';
let channels=[],gray128,rgb128;
const tileHint='128×128 分 9 块运行，每块 N=64。周期合计，回放和地址仅对应右下块。';
// N is logical image size. Keep the existing 64-byte tile and stride-66 kernel.
function tileSource(src){
 const re=/^(\s*\.equ\s+n[\s,，]+)128(?=\s*(?:#|;|\/\/|$))/im;
 return src.replace(re,(_,prefix)=>prefix+'64');
}
async function runTiles(p,predict,offline){
 const image=binary?p.bits:gray128, pixels=new Array(16384);
 const totals={cycles:0,branches:0,misses:0,stalls:0,retired:0};
 let last,part=0;
 // Each tile owns only its central region except at the real image boundary.
 for(const y of [0,32,64])for(const x of [0,32,64]){
  msg('128×128 · 处理分块 '+(++part)+' / 9');
  const gray=Array.from({length:4096},(_,i)=>image[(y+(i>>6))*128+x+(i&63)]);
  if(binary){
   last=await Binary.readback({...p,n:64,bits:gray},predict,offline);
  }else if(offline){
   const sim=Sim.run({choice:1,words:p.words,predict,photo:{n:64,bits:gray}});
   last={...sim.stats,status:1,x12:sim.x12,pixels:sim.pixels,branches:sim.predictor.branches,
     misses:sim.predictor.misses,frames:sim.frames,offline,predict,writes:sim.pixels.length};
  }else{
   last=await request('/run',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({n:64,manual:false,predict:+predict,words:p.words,gray:btoa(String.fromCharCode(...gray))})});
   if(last.n!==64||last.manual||!!(last.status&32)!==predict||last.gray?.length!==4096||last.gray.some((v,i)=>v!==gray[i]))throw Error('分块输入或预测模式不匹配');
  }
  if((!offline&&(last.status&25)!==1)||last.x12!==64||last.writes!==4096||last.pixels?.length!==4096)throw Error('第 '+part+' 块结果不完整');
  last={...last,n:64,gray};
  for(const k in totals)totals[k]+=last[k];
  for(let j=y?16:0;j<(y===64?64:48);j++)
   for(let i=x?16:0;i<(x===64?64:48);i++)
    pixels[(y+j)*128+x+i]=last.pixels[j*64+i];
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 return {...last,...totals,n:128,gray:Array.from(image),pixels,tail:last};
}
// Otsu separation on the actual sampled grid, including chromatic contrast.
function segment(n,base,channels){
 const picks=[];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   if(n===8&&(!x||!y||x===7||y===7))continue;
   picks.push(n===128?y*128+x:Math.floor((2*y+1)*32/n)*64+Math.floor((2*x+1)*32/n));
 }
 let best={values:base,name:'灰度',cut:128,score:0};
 for(const [i,values] of [base,...channels].entries()){
   const hist=new Uint32Array(256);
   let sum=0,left=0,total=0;
   for(const k of picks){hist[values[k]]++;sum+=values[k]}
   for(let v=0;v<255;v++){
     left+=hist[v];total+=hist[v]*v;
     const right=picks.length-left;
     if(!left||!right)continue;
     const score=left*right*(total/left-(sum-total)/right)**2;
     if(score>best.score)best={values,name:['灰度','红通道','绿通道','蓝通道'][i],cut:v+1,score};
   }
 }
 if(!best.score)best.cut=base[picks[0]]<255?base[picks[0]]+1:255;
 return best;
}
function binaryEditor(editing){
 const input=$('asm'),size=$('binarySize'),algorithm=$('algorithm').value;
 const make=n=>{
   const image=$('mask').value==='photo';
   const auto=image&&$('seg').value==='auto';
   const values=n===128?gray128:base;
   const part=auto?segment(n,values,n===128?rgb128:channels):{values,name:'灰度'};
   if(auto)$('threshold').value=part.cut;
   txt('cutoff',$('threshold').value);
   const threshold=Number($('threshold').value);
   const p=Binary.compile($('mask').value,n===128?base:part.values,algorithm,Math.min(n,64),threshold);
   if(n===128){
     const old=p.bits;
     p.n=n;
     p.bits=Array.from({length:16384},(_,i)=>image?+(part.values[i]<threshold):
      p.sample==='dot'?+(i===48*128+48):old[(i>>8)*64+((i&127)>>1)]);
   }
   if(image){
     const count=p.bits.reduce((a,b)=>a+b,0);
     txt('segmentInfo',part.name+' · 前景 '+count+' / '+n*n+
      (auto&&!part.score?' · 采样区颜色单一，请增大分辨率或换图':!count?' · 无前景，请提高阈值或改用自动分割':' · 调节滑块切换为手动灰度'));
   }
   return p;
 };
 let p=make(Number(size.value));
 // Small programs embed the mask as instructions. Large ones receive it via P.
 const key=()=>algorithm+':'+p.n+(p.n===8?':'+p.bits.join(''):'');
 if(!editing){
   draftKey=key();
   const src=binaryDrafts.get(draftKey)??Binary.source(p,Sim.decode);
   if(input.value!==src)input.value=src;
 }
 const code=input.value;
 const edited=Binary.edit(tileSource(code),p.n===8);
 if(tileSource(code)!==code)edited.n=128;
 if(edited.n!==p.n){
   p=make(edited.n);size.value=String(p.n);
   draftKey=key();
   txt('subtitle',dim(p.n)+' 二值图　·　四邻域拉普拉斯　·　中心为 1 且至少一个邻点为 0');
 }
 binaryDrafts.set(draftKey,code);
 const custom=p.words.join()!==edited.words.join();
 return {...p,...edited,custom,title:(custom?'自定义 · ':'')+(edited.mode==='xlap'?'XLAP':'普通指令')};
}
function compile(event){
 observing=false;clearResult();resetRows();program=null;txt('words','');
 document.body.classList.toggle('general',general);
 $('generalBlock').hidden=!general;$('photoBlock').hidden=general;
 $('binaryTools').hidden=$('reference').hidden=!binary;
 $('keyBox').hidden=!binary||$('algorithm').value!=='xlap';
 const color=binary&&$('mask').value==='photo';
 $('originalPhoto').hidden=binary&&!color;
 document.querySelector('.pictures').classList.toggle('color',color);
 txt('segmentInfo','');
 txt('reset',binary?'恢复当前模板':'恢复示例');
 $('simulate').hidden=$('mode').value==='hand';
 document.querySelector('h1').textContent=binary?'二值内轮廓对照':general?'通用汇编编程':'照片边缘提取';
 txt('subtitle',binary?dim($('binarySize').value)+' 二值图　·　四邻域拉普拉斯　·　中心为 1 且至少一个邻点为 0':'3 × 3 拉普拉斯卷积　·　零填充　·　绝对值阈值');
 txt('measure',binary?'完成指令':general?'x12（有符号）':'执行分辨率');
 const hand=$('mode').value==='hand';
 txt('hint',hand?'按 BTN3 进入拨码所选页面。配置页由 SW3:2 选择档位，覆盖首条指令的边长。':'编辑 .equ N, 32 的边长（8～64 或 128）和 LIMIT 阈值。支持完整汇编或每行一条机器码。');
 if(general)txt('hint','输入汇编或机器码，最多 64 条。支持 XLAP x12, x4, x5。示例运行后查询地址 0 与 4。');
 txt('run',hand?'下发照片和程序 · 等待按键':'编译并发送到开发板 →');
 try{
  if(binary){
   $('usePhoto').hidden=color||!base;
   txt('originName',color?'当前输入 · 彩色照片 → 二值分割':'当前输入 · 测试图案「'+$('mask').selectedOptions[0].textContent+'」');
   $('thresholdRow').hidden=$('mask').value!=='photo';
   txt('cutoff',$('threshold').value);
   program=binaryEditor(event?.target===$('asm'));
   txt('hint',(program.n===8?'可直接编辑汇编或机器码。8×8 图案写在初始化指令中，切换图案分别保留草稿。结果高位存入 DMEM[80]，低位写入 x12。':'首行 .equ N 可改为 16、32、64 或 128。保留 x12 边长，从 0x2000 连续写入 0 或 255。')+' 支持标签和 XLAP，最多 64 条。');
   txt('planned',program.title+' · '+program.words.length+' 条');
   txt('words',program.words.map(w=>Dmem.hex(w)).join('\n'));
   preview();msg('已编译窗口内容 · 可离线模拟或发送到开发板');lock();return;
  }
  const src=$('asm').value;
  const tiled=!general&&!hand&&src!==tileSource(src);
  const {words}=Assembler.assemble(tiled?tileSource(src):src,()=>{throw Error('照片通过数据区装载，请移除 .image')});
  const n=words[0]>>>20;
  if(!general&&((words[0]&0xfffff)!==0x613||n<8||n>64))throw Error('首条指令应为 addi x12, x0, N，N 取 8～64');
  if(hand&&![8,16,32,64].includes(n))throw Error('手动模式的初始边长请选择 8、16、32 或 64');
  if(tiled&&n!==64)throw Error("分块程序首条应为 ADDI x12,x0,N");
  program={n:tiled?128:n,words,manual:hand};txt('planned',(general?(words.some(w=>(w&0xfe00707f)===11)?'RV32I + XLAP':'RV32I'):dim(program.n))+' · '+words.length+' 条');
  txt('words',words.map(w=>'0x'+w.toString(16).padStart(8,'0')).join('\n'));
  preview();msg('编译通过 · 等待下发');
 }catch(e){txt('planned','未通过编译');msg(e.message,true)}
 lock();
}
async function photo(file){
 busy=true;lock();observing=false;
 try{
  const img=await createImageBitmap(file),w=img.width,h=img.height,d=Math.min(w,h);
  txt('original',w+'×'+h);
  const ctx=$('src').getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  ctx.drawImage(img,(w-d)/2,(h-d)/2,d,d,0,0,384,384);img.close();
  const small=document.createElement('canvas');small.width=small.height=64;
  const g=small.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage($('src'),0,0,64,64);
  const data=g.getImageData(0,0,64,64).data;
  base=Uint8Array.from({length:4096},(_,i)=>Math.round(.299*data[4*i]+.587*data[4*i+1]+.114*data[4*i+2]));
  channels=[0,1,2].map(c=>Uint8Array.from({length:4096},(_,i)=>data[i*4+c]));
  small.width=small.height=128;
  g.imageSmoothingQuality='high';g.drawImage($('src'),0,0,128,128);
  const full=g.getImageData(0,0,128,128).data;
  rgb128=[0,1,2].map(c=>Uint8Array.from({length:16384},(_,i)=>full[i*4+c]));
  gray128=Uint8Array.from({length:16384},(_,i)=>Math.round(.299*full[4*i]+.587*full[4*i+1]+.114*full[4*i+2]));
  if(file instanceof File||binary){
    $('mask').value='photo';$('seg').value='auto';
    if($('binarySize').value==='8')$('binarySize').value='32';
  }
  compile();
 }catch(e){msg('无法解码照片，请换用 JPG 或 PNG',true)}
 finally{busy=false;lock()}
}
function trace(r){
 const body=$('trace');body.replaceChildren();
 const count=Math.min(r.cycles,32);
 txt('traceTitle','五级流水线 · '+(r.offline?'离线模拟':'板端')+'末 32 拍');
 (r.offline?r.frames:r.trace.slice(0,count)).forEach((v,i)=>{
  const tr=body.insertRow(),cell=s=>tr.insertCell().textContent=s;
  cell(r.cycles-count+i+1);
  const bits=(j,len=1)=>Math.floor(v/2**j)%2**len;
  const frame=r.offline?v:{stages:Array.from({length:5},(_,j)=>bits(34-j)?bits(j*6,6):null),
    resolved:bits(43),idPredicted:bits(42),actual:bits(44),stall:bits(35)};
  frame.stages.forEach(j=>cell(j??'–'));
  if(frame.resolved){
   tr.className=frame.idPredicted===frame.actual?'hit':'bad';
   cell((frame.idPredicted?'跳':'顺序')+' / '+(frame.actual?'跳':'顺序'));
  }else cell(frame.stall?'停顿':'');
 });
}
function saveReplay(p,r,output,input,packed){
 const suffix=r.tail?' · 128 图右下块':'';
 if(r.tail){r=r.tail;input=r.gray;output=r.pixels}
 const n=r.n||p.n,words=p.words.slice();
 if(r.manual)words[0]=(n<<20)|0x613;
 const {cycles,branches,misses,x12,hi,trace,frames,offline,rev,memory}=r;
 const predict=offline?r.predict:!!(r.status&32);
 const data={n,words,cycles,branches,misses,x12,hi,trace,frames,offline,rev,memory,predict,
  packed,input:Array.from(input),output,kind:(binary?p.title:'灰度卷积')+suffix};
 try{sessionStorage.setItem('rv-photo',JSON.stringify(data));$('replay').hidden=false}
 catch{txt('readback','浏览器无法保存本次回放，请检查网站存储权限')}
}
function show(r,p=program){
 clearResult();actual=r.n;
 const ok=(r.status&1)&&!(r.status&24)&&r.writes===r.n*r.n&&r.x12===r.n;
 const name=(r.offline?r.predict:r.status&32)?'dynamic':'static';
 const source=r.offline?'离线模拟':'实板';
 const rate=r.branches?((1-r.misses/r.branches)*100).toFixed(2)+'%':'—';
 txt('actual',dim(r.n));txt('cycles',r.cycles);txt('miss',r.misses+' / '+r.branches);txt('rate',rate);
 txt('strategy',name==='dynamic'?'动态命中率':'静态顺序命中率');
 trace(r.tail||r);
 if(r.tail)txt('traceTitle','128 图右下块 · 末 32 拍');
 if(binary){
   actual=p.n;
   const bits=p.n===8&&!p.photoKey?Binary.unpack(r.hi,r.x12):r.pixels.map(v=>v/255);
   const ref=Pixels.reference(p.bits,p.n);
   const matches=bits.filter((bit,i)=>bit===ref[i]).length;
   txt('actual',r.retired);
   const output=bits.map(v=>v*255);
   canvas('out',output,p.n);
   diagnose(p.bits,ref,output,source);
   $('waiting').hidden=true;$('save').disabled=false;
   txt('save','导出'+source+' PNG ↓');
   txt('output',source+' · '+p.title);
   const stored=p.n===8&&!p.photoKey?'DMEM[80] = '+r.hi:'0x2000 起写入 '+r.writes+' 字节';
   txt('readback','x12 = '+r.x12+'　 '+stored+'　 停顿 '+r.stalls+' 拍');
   txt('check',source+' · '+matches+'/'+ref.length+' 像素一致');
   msg(matches===ref.length?'结果与参考轮廓一致':p.custom?'自定义程序与参考轮廓相差 '+(ref.length-matches)+' 个像素':'存在像素差异，请检查程序和位流',!p.custom&&matches!==ref.length);
   saveReplay(p,r,bits.map(b=>b*255),p.bits,binary&&p.n===8&&!p.photoKey);
   r.pixels=bits;
   txt('binaryCompare',Binary.compare(p,r));
 }else if(general){
   txt('actual',r.x12|0);txt('check','程序执行完毕');
   msg(source+' · 已完成 '+r.retired+' 条指令 · x12 = '+Dmem.hex(r.x12)+' · 写入 '+r.writes+' 个字');
   Dmem.attach(r,0);
 }else{
 txt('input',source+'输入 · '+dim(r.n));canvas('gray',r.gray,r.n);
 if(r.manual)txt('panel',['调试页 · BTN0 运行，BTN1 暂停，BTN2 单步。SW1:0 设为 01 手绘、10 回读、11 配置，再按 BTN3。','手绘页 · 四位拨码指定四像素，BTN0 写入，BTN1 后退，BTN2 清空，BTN3 保存退出。','回读页 · BTN0 下一组，BTN1 上一组，BTN2 回起点，BTN3 退出。','配置页 · BTN2 循环切换边长，BTN0 装载返回，再按 BTN0 运行。'][r.page]+' 当前组 '+r.pos);
 if(!ok&&!r.tail){
  const fail=r.status&25;
  msg(r.status&8?'程序超过 200 万拍，已停止':fail?'输出不完整。检查 x12、SB 地址和写入数 '+r.writes:r.status&2?'正在运行':'已装载 · 等待板上按键',!!fail);
  return;
 }
 saveReplay(p,r,r.pixels,r.gray,false);
 canvas('out',r.pixels,r.n);diagnose(r.gray,null,r.pixels,source);$('waiting').hidden=true;$('save').disabled=false;
 txt('output',source+'输出 · '+dim(r.n));txt('save','导出'+source+' PNG ↓');txt('check',source+' · '+r.writes+' 像素');
 msg(source+'完成 · x12 = '+r.x12+'，DMEM 从 0x2000 起连续写入 '+r.writes+' 字节');
 }
 if(r.tail){
  txt('readback','9 块合计执行 '+r.retired+' 条指令，拼接后 16384 像素');
  txt('output',source+'输出 · 128 × 128');
  if(!binary){txt('check',source+' · 16384 像素');msg(tileHint)}
 }
 const key=JSON.stringify([source,p.words,p.mode,p.bits,r.gray]);
 if(key!==lastKey){resetRows();lastKey=key}
 rows[name]=r;
 [r.cycles,r.misses,rate,general?String(r.x12|0):dim(actual)].forEach((v,i)=>$(name).cells[i+1].textContent=v);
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
// Keep the photo editor mounted while the lab owns the screen.
let labFrame;
function openLab(e){
 e.preventDefault();
 if(busy||labFrame)return;
 const frame=document.createElement('iframe');
 frame.title='流水线实验';
 frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10000;background:white';
 const root=document.documentElement;
 const overflow=root.style.overflow;
 const scroll=window.scrollY;
 const back=()=>{
  frame.remove();labFrame=null;
  root.style.overflow=overflow;
  document.querySelector('main').inert=document.querySelector('header').inert=false;
  window.scrollTo(0,scroll);
  window.removeEventListener('popstate',back);
  poll();
 };
 frame.addEventListener('load',()=>{
  const nav=frame.contentDocument?.querySelector('nav a[href="/"]');
  if(nav)nav.onclick=event=>{event.preventDefault();history.back()};
 });
 history.pushState({lab:true},'','#lab');
 window.addEventListener('popstate',back);
 frame.src=e.currentTarget.getAttribute('href');
 labFrame=frame;
 root.style.overflow='hidden';
 document.querySelector('main').inert=document.querySelector('header').inert=true;
 document.body.append(frame);
}
document.querySelector('nav a[href="/lab"]').onclick=openLab;
$('replay').onclick=openLab;

// The PS latches debounced edges even between browser polls.
let keyLock=false,keyStamp='',armFailed=false,skipSend=0;
function keyUI(active,info){
 keyLock=active;
 txt('keyStatus',info);
 lock();
}
function keyTemplate(n,gray){
 const p=Binary.compile('heart',null,'xlap',64);
 p.n=n;p.bits=gray;p.photoKey=true;p.title='按键 XLAP · '+dim(n);
 p.words[0]=(n<<20)|0x613;
 p.words[p.words.length-2]=((66-n)<<20)|0x10113;
 return p;
}
async function checkKeys(r){
 const enabled=binary&&$('algorithm').value==='xlap';
 $('keyBox').hidden=!enabled;
 if(!enabled){
  if(r.page>=8)await Dmem.post('/keys',{action:'leave'});
  keyLock=false;armFailed=false;return;
 }
 if(!Number.isInteger(r.page))return;
 if(r.page<8){
  if(armFailed)return;
  try{r=await Dmem.post('/keys',{action:'arm'})}
  catch(e){armFailed=true;keyUI(false,'按键不可用，请检查新版串口桥和 ELF。网页仍可直接运行。');return}
 }
 if(!binary||busy||labFrame)return;
 if(r.page===8){keyUI(false,'等待 BTN3 进入手动控制');return}
 if(r.page===9){keyUI(true,'已进入手动控制，按 BTN2 下发当前图案或照片');return}
 if(r.page===10){
  if(skipSend===r.rev)return;
  skipSend=r.rev;
  keyUI(true,'正在下发 64 × 64 二值图，请等待确认提示');
  try{
   const photo=$('mask').value==='photo';
   const a=photo&&$('seg').value==='auto'?segment(64,base,channels):{values:base,cut:+$('threshold').value};
   const p=Binary.compile($('mask').value,a.values,'xlap',64,a.cut);
   r=await Dmem.post('/keys',{action:'send',n:64,manual:false,words:p.words,predict:+$('predict').value,
     gray:btoa(String.fromCharCode(...p.bits))});
   clearResult();
  }catch(e){keyUI(true,e.message+'，请按 BTN2 重试或 BTN3 退出');return}
 }
 if(r.page===11){
  keyUI(true,(r.pos===16?'拨码无效，请只拨高一位。':'图片已下发。')+'选好档位后按 BTN1 确认');return
 }
 if(r.page===12||r.page===13){
  keyUI(true,dim(r.n)+(r.page===12?' 已确认，按 BTN0 运行':' 正在执行'));return
 }
 if(r.page===14||r.page===15){
  const exited=r.page===15;
  keyUI(!exited,exited?'已退出，按 BTN3 可再次进入':dim(r.n)+' 已完成，按 BTN3 退出或重新选档并按 BTN1');
  const id=[r.n,r.cycles,r.rev-(exited?1:0)].join('/');
  if(id===keyStamp)return;
  const data=await request('/read');
  if(busy||labFrame||![14,15].includes(data.page))return;
  if((data.status&0x5f)!==1||data.x12!==data.n||data.writes!==data.n**2||
   data.pixels.some(v=>v!==0&&v!==255)){
   msg('按键程序未正确完成，请检查位流和 XLAP 支持',true);return
  }
  const p=keyTemplate(data.n,data.gray);
  canvas('gray',p.bits.map(v=>v*255),p.n);
  canvas('expected',Pixels.reference(p.bits,p.n).map(v=>v*255),p.n);
  txt('input','实板二值输入 · '+dim(p.n));txt('referenceTitle','参考轮廓 · '+dim(p.n));
  txt('segmentInfo','板端采样 · 前景 '+p.bits.reduce((a,b)=>a+b,0)+' / '+p.bits.length);
  txt('subtitle','按键实板输出 '+dim(p.n)+'，右侧编辑器保留网页程序');
  show(data,p);keyStamp=id;
 }
}

let polling=false;
async function poll(){
 if(polling||busy||labFrame)return;
 polling=true;
 try{
  const r=await request('/state');if(busy)return;
  online=true;txt('link','●  Zybo Z7-10 在线　·　单核');
  if(labFrame)return;
  await checkKeys(r);
  if(observing&&!r.manual){observing=false;clearResult();msg('另一程序已接管开发板，请重新下发照片',true)}
  if(observing&&r.n&&signature(r)!==stamp){
   const data=await request('/read');if(observing&&!busy){stamp=signature(data);show(data)}
  }
 }catch(e){online=false;keyLock=false;txt('link',e.message)}
 finally{polling=false;lock()}
}
async function run(offline){
 const p=program,predict=!!Number($('predict').value);
 busy=true;observing=false;lock();clearResult();
 msg(offline?'正在离线模拟…':general||binary?'正在下发程序…':'正在下发程序与灰度图…');
 try{
  if(!general&&p.n===128){show(await runTiles(p,predict,offline),p);return}
  if(binary){
   const result=await Binary.readback(p,predict,offline);
   show(result,p);return;
  }
  if(offline&&!general){
   const n=p.n,at=i=>Math.floor((2*i+1)*32/n);
   const gray=Array.from({length:n*n},(_,i)=>base[at(Math.floor(i/n))*64+at(i%n)]);
   const sim=Sim.run({choice:1,words:p.words,predict,photo:{n,bits:gray}});
   show({...sim.stats,n,gray,status:1,pixels:sim.pixels,writes:sim.pixels.length,x12:sim.x12,
     branches:sim.predictor.branches,misses:sim.predictor.misses,frames:sim.frames,offline:true,predict},p);
   return;
  }
  if(offline){
   const sim=Sim.run({choice:1,words:p.words,predict});
   show({...sim.stats,memory:sim.memory,x12:sim.x12,branches:sim.predictor.branches,misses:sim.predictor.misses,
         predict,pixels:[],offline:true,frames:sim.frames.slice(-32),writes:sim.frames.filter(f=>f.write).length},p);
   return;
  }
  const r=general?await Dmem.post('/execute',{words:p.words,predict:+predict}):await request('/run',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...p,predict:+predict,gray:btoa(String.fromCharCode(...base))})});
  if(!general&&r.n!==p.n)throw Error('板端边长与本次程序不一致');
  show(r,p);stamp=signature(r);observing=!!r.manual;
 }catch(e){msg(e.message,true)}
 finally{busy=false;lock()}
}
$('run').onclick=()=>run(false);
$('simulate').onclick=()=>run(true);
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=$('out').toDataURL('image/png');
 a.download='rv32-convolution-'+actual+'x'+actual+'.png';a.click();
};
$('toggle').onclick=()=>{$('words').hidden=!$('words').hidden;txt('toggle',$('words').hidden?'查看机器码':'收起机器码')};
$('file').onchange=e=>{if(e.target.files.length)photo(e.target.files[0]);e.target.value=''};
$('demo').onclick=async()=>photo(await (await fetch('/2cat.jpg')).blob());
$('reset').onclick=()=>{
 if(binary)binaryDrafts.delete(draftKey);
 else $('asm').value=general?arithmetic:template;
 compile();
};
$('binarySize').onchange=$('algorithm').onchange=compile;
$('usePhoto').onclick=()=>{
 $('seg').value='auto';$('mask').value='photo';$('mask').onchange();
};
$('mask').onchange=()=>{
 if($('mask').value==='photo'&&$('binarySize').value==='8')$('binarySize').value='32';
 compile();
};
$('threshold').oninput=()=>{$('seg').value='manual';compile()};
$('seg').onchange=compile;
$('asm').oninput=compile;
$('mode').onchange=()=>{
 if(general)generalDraft=$('asm').value;
 else if(!binary)photoDraft=$('asm').value;
 if(binary)binaryPredict=$('predict').value;else photoPredict=$('predict').value;
 general=$('mode').value==='general';binary=$('mode').value==='binary';
 $('predict').value=binary?binaryPredict:photoPredict;
 $('asm').value=general?generalDraft:binary?'':photoDraft;
 compile();
};
$('predict').onchange=()=>{observing=false;clearResult();preview();msg('策略已更改，等待重新发送')};
(async()=>{
 template=await (await fetch('/kernel.s')).text();photoDraft=template;binary=true;$('mode').value='binary';$('algorithm').value='xlap';$('predict').value='1';
 await $('demo').onclick();poll();setInterval(poll,300);
})();
