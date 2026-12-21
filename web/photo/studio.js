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
 for(const id of ['asm','file','reset','demo','predict','mode','mask','algorithm','binarySize','threshold','seg','usePhoto'])$(id).disabled=busy;
 $('simulate').disabled=busy||!program;
 $('run').disabled=busy||!program||!online||(!general&&!binary&&!base);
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
let channels=[];
// Otsu separation on the actual sampled grid, including chromatic contrast.
function segment(n){
 const picks=[];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   if(n===8&&(!x||!y||x===7||y===7))continue;
   picks.push(Math.floor((2*y+1)*32/n)*64+Math.floor((2*x+1)*32/n));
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
   const part=auto?segment(n):{values:base,name:'灰度'};
   if(auto)$('threshold').value=part.cut;
   txt('cutoff',$('threshold').value);
   const p=Binary.compile($('mask').value,part.values,algorithm,n,Number($('threshold').value));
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
 const edited=Binary.edit(code,p.n===8);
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
 txt('hint',hand?'按 BTN3 进入拨码所选页面。配置页由 SW3:2 选择档位，覆盖首条指令的边长。':'编辑 .equ N, 32 的边长（8～64）和 LIMIT 阈值。支持完整汇编或每行一条机器码。');
 if(general)txt('hint','输入汇编或机器码，最多 64 条。支持 XLAP x12, x4, x5。示例运行后查询地址 0 与 4。');
 txt('run',hand?'下发照片和程序 · 等待按键':'编译并发送到开发板 →');
 try{
  if(binary){
   $('usePhoto').hidden=color||!base;
   txt('originName',color?'当前输入 · 彩色照片 → 二值分割':'当前输入 · 测试图案「'+$('mask').selectedOptions[0].textContent+'」');
   $('thresholdRow').hidden=$('mask').value!=='photo';
   txt('cutoff',$('threshold').value);
   program=binaryEditor(event?.target===$('asm'));
   txt('hint',(program.n===8?'可直接编辑汇编或机器码。8×8 图案写在初始化指令中，切换图案分别保留草稿。结果高位存入 DMEM[80]，低位写入 x12。':'首行 .equ N 可改为 16、32、64。保留 x12 边长，从 0x2000 连续写入 0 或 255。')+' 支持标签和 XLAP，最多 64 条。');
   txt('planned',program.title+' · '+program.words.length+' 条');
   txt('words',program.words.map(w=>Dmem.hex(w)).join('\n'));
   preview();msg('已编译窗口内容 · 可离线模拟或发送到开发板');lock();return;
  }
  const {words}=Assembler.assemble($('asm').value,()=>{throw Error('照片通过数据区装载，请移除 .image')});
  const n=words[0]>>>20;
  if(!general&&((words[0]&0xfffff)!==0x613||n<8||n>64))throw Error('首条指令应为 addi x12, x0, N，N 取 8～64');
  if(hand&&![8,16,32,64].includes(n))throw Error('手动模式的初始边长请选择 8、16、32 或 64');
  program={n,words,manual:hand};txt('planned',(general?(words.some(w=>(w&0xfe00707f)===11)?'RV32I + XLAP':'RV32I'):dim(n))+' · '+words.length+' 条');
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
 const n=r.n||p.n,words=p.words.slice();
 if(r.manual)words[0]=(n<<20)|0x613;
 const {cycles,branches,misses,x12,hi,trace,frames,offline,rev,memory}=r;
 const predict=offline?r.predict:!!(r.status&32);
 const data={n,words,cycles,branches,misses,x12,hi,trace,frames,offline,rev,memory,predict,
  packed,input:Array.from(input),output,kind:binary?p.title:'灰度卷积'};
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
 trace(r);
 if(binary){
   actual=p.n;
   const bits=p.n===8?Binary.unpack(r.hi,r.x12):r.pixels.map(v=>v/255);
   const ref=Pixels.reference(p.bits,p.n);
   const matches=bits.filter((bit,i)=>bit===ref[i]).length;
   txt('actual',r.retired);
   const output=bits.map(v=>v*255);
   canvas('out',output,p.n);
   diagnose(p.bits,ref,output,source);
   $('waiting').hidden=true;$('save').disabled=false;
   txt('save','导出'+source+' PNG ↓');
   txt('output',source+' · '+p.title);
   const stored=p.n===8?'DMEM[80] = '+r.hi:'0x2000 起写入 '+r.writes+' 字节';
   txt('readback','x12 = '+r.x12+'　 '+stored+'　 停顿 '+r.stalls+' 拍');
   txt('check',source+' · '+matches+'/'+ref.length+' 像素一致');
   msg(matches===ref.length?'结果与参考轮廓一致':p.custom?'自定义程序与参考轮廓相差 '+(ref.length-matches)+' 个像素':'存在像素差异，请检查程序和位流',!p.custom&&matches!==ref.length);
   saveReplay(p,r,bits.map(b=>b*255),p.bits,binary&&p.n===8);
   r.pixels=bits;
   txt('binaryCompare',Binary.compare(p,r));
 }else if(general){
   txt('actual',r.x12|0);txt('check','程序执行完毕');
   msg(source+' · 已完成 '+r.retired+' 条指令 · x12 = '+Dmem.hex(r.x12)+' · 写入 '+r.writes+' 个字');
   Dmem.attach(r,0);
 }else{
 txt('input',source+'输入 · '+dim(r.n));canvas('gray',r.gray,r.n);
 if(r.manual)txt('panel',['调试页 · BTN0 运行，BTN1 暂停，BTN2 单步。SW1:0 设为 01 手绘、10 回读、11 配置，再按 BTN3。','手绘页 · 四位拨码指定四像素，BTN0 写入，BTN1 后退，BTN2 清空，BTN3 保存退出。','回读页 · BTN0 下一组，BTN1 上一组，BTN2 回起点，BTN3 退出。','配置页 · BTN2 循环切换边长，BTN0 装载返回，再按 BTN0 运行。'][r.page]+' 当前组 '+r.pos);
 if(!ok){
  const fail=r.status&25;
  msg(r.status&8?'程序超过 200 万拍，已停止':fail?'输出不完整。检查 x12、SB 地址和写入数 '+r.writes:r.status&2?'正在运行':'已装载 · 等待板上按键',!!fail);
  return;
 }
 saveReplay(p,r,r.pixels,r.gray,false);
 canvas('out',r.pixels,r.n);diagnose(r.gray,null,r.pixels,source);$('waiting').hidden=true;$('save').disabled=false;
 txt('output',source+'输出 · '+dim(r.n));txt('save','导出'+source+' PNG ↓');txt('check',source+' · '+r.writes+' 像素');
 msg(source+'完成 · x12 = '+r.x12+'，DMEM 从 0x2000 起连续写入 '+r.writes+' 字节');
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
async function run(offline){
 const p=program,predict=!!Number($('predict').value);
 busy=true;observing=false;lock();clearResult();
 msg(offline?'正在离线模拟…':general||binary?'正在下发程序…':'正在下发程序与灰度图…');
 try{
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
$('demo').onclick=async()=>photo(await (await fetch('/cat.png')).blob());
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
 template=await (await fetch('/kernel.s')).text();$('asm').value=template;
 await $('demo').onclick();poll();setInterval(poll,650);
})();
