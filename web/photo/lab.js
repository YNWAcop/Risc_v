'use strict';
const $=id=>document.getElementById(id);
const names=['','','AND 按位与','OR 按位或','NOR 或非','ADD 加法','SUB 减法','SLL 左移','SRL 右移','SLT 小于比较','ADDI 立即数加法','LW / SW 访存','分支跳转','J 无条件跳转','连续运算','加载暂停','数据前递'];
const stages=['IF','ID','EX','MEM','WB'],cn=['取指','译码','执行','访存','写回'],colors=['#71c7ff','#c4a4ff','#ffcb70','#61e0c6','#ff98b7'];
let hw=false,busy=false,choice=15,frames=[],labels=[],words=[],cycle=0,mode='wave',timer;
let offset=0,showingPhoto=false;
const text=(id,v)=>$(id).textContent=v;
const menu=ExperimentMenu.mount({names,connected:()=>hw,execute:run});
for(const id of [14,15,16,12]){
 const b=document.createElement('button');
 b.dataset.id=id;b.innerHTML=names[id]+'<small>'+ExperimentMenu.shortHints[id]+'</small>';
 b.onclick=()=>run({choice:id});$('presets').append(b);
}
$('catalog').onclick=()=>menu.open(choice);
document.querySelector('[data-close]').onclick=()=>$('form').close();
function branchStep(f,k){
 if(k>1||f.stages[k]==null||(words[f.stages[k]]&127)!==99)return '';
 if(k===0)return f.predicted?'IF 预测跳转':'IF 预测顺序';
 if(f.stall)return 'ID 等待操作数';
 return f.actual?'ID 跳转':'ID 顺序执行';
}
function decodeTrace(r){
 if(r.cycles<1)throw Error('实验记录超出 32 拍');
 return r.trace.slice(0,r.cycles).map((v,i)=>{
  const bits=(j,len=1)=>Math.floor(v/2**j)%2**len;
  return {cycle:i+1,stages:stages.map((_,j)=>bits(34-j)?bits(6*j,6):null),
    predicted:bits(41),idPredicted:bits(42),resolved:bits(43),actual:bits(44),stall:bits(35),jump:bits(36),fwdA:bits(37,2),fwdB:bits(39,2)};
 });
}
function viewPhoto(){
 if(busy)return;
 const r=JSON.parse(sessionStorage.getItem('rv-photo')||'null');
 if(!r)return;
 stop();showingPhoto=true;
 words=r.words;labels=words.map(Sim.decode);frames=r.offline?r.frames:decodeTrace(r);
 offset=r.cycles-frames.length;
 $('lastPhoto').classList.add('active');
 for(const b of $('presets').children)b.classList.remove('active');
 text('source',r.offline?'离线模拟 · 照片快照':'板端回读 · 照片快照');
 text('title',r.kind+' · '+r.n+' × '+r.n);
 text('count','末 '+frames.length+' 拍');text('total',r.cycles);
 $('branch').hidden=false;$('photoRange').hidden=r.packed;
 text('memRange',r.packed?'8×8 打包 · 0x50 高 32 位，x12 低 32 位':'输入 0x0043 起，行距 66 · 输出 0x2000～'+Dmem.hex(8191+r.n*r.n,4)+'，逐字节');
 const stats=[['总周期',r.cycles],['预测',r.predict?'动态':'静态'],['条件分支',r.branches],['误判',r.misses],
 ['命中率',r.branches?((1-r.misses/r.branches)*100).toFixed(2)+'%':'—'],['x12',r.x12]];
 $('summary').innerHTML=stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('');
 $('time').max=frames.length-1;
 seek(Math.max(0,frames.findIndex(f=>f.resolved)));
 Dmem.attach({photo:r},r.packed?80:8192);
}
$('lastPhoto').onclick=viewPhoto;
$('branch').onclick=()=>{
 for(let k=1;k<=frames.length;k++){
  const j=(cycle+k)%frames.length;
  if(frames[j].resolved)return seek(j);
 }
 text('explain','末 32 拍内没有条件分支判定');
};
for(const [id,a] of [['firstInput',67],['firstOutput',8192]])$(id).onclick=()=>{
 $('address').value=Dmem.hex(a,4);$('readBtn').click();
};
async function run(args,preview=false){
 if(busy)return;
 busy=true;stop();Dmem.reset();
 const onBoard=hw&&!preview;
 for(const b of document.querySelectorAll('aside button'))b.disabled=true;
 try{
  const ref=Sim.run(args);
  const r=onBoard?await Dmem.post('/execute',{words:ref.words,predict:false}):ref;
  const next=onBoard?decodeTrace(r):ref.frames;
  if(next.some(f=>f.stages.some(j=>j!==null&&j>=ref.words.length)))throw Error('采集到无效指令编号');
  offset=0;showingPhoto=false;$('lastPhoto').classList.remove('active');
  $('branch').hidden=$('photoRange').hidden=true;
  text('memRange','最终值 · 字节地址 0x00～0xFC，4 字节对齐');
  choice=args.choice;words=ref.words;labels=words.map(Sim.decode);frames=next;
  const st=onBoard?r:ref.stats;
  text('source',onBoard?'开发板 · 真实 Trace':'离线模拟 · 未下发');
  text('title',names[choice]);text('count',words.length+' 条指令');text('total',frames.length);
  for(const b of $('presets').children)b.classList.toggle('active',+b.dataset.id===choice);
  const stats=[['总周期',st.cycles],['完成指令',st.retired],['暂停拍数',st.stalls],['前递操作数',st.forwards??st.forwarded],['跳转次数',st.redirects],['最终 x12 · 预期 '+(ref.expected|0),(r.x12|0)+((r.x12>>>0)===(ref.expected>>>0)?' ✓':' ✗')]];
  $('summary').innerHTML=stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('');
  $('time').max=frames.length-1;
  const key=frames.findIndex(f=>choice===14?f.stages.every(x=>x!==null):choice===15?f.stall:choice===16?f.fwdA&&f.fwdB:f.jump);
  seek(Math.max(0,key));
  await Dmem.attach(r,[14,16].includes(choice)?4:0);
 }catch(e){text('link',e.message);text('source','本次失败 · 下方保留上次回放')}
 finally{busy=false;for(const b of document.querySelectorAll('aside button'))b.disabled=false}
}
function stop(){clearInterval(timer);timer=null;text('play','▶ 播放')}
function seek(k,pause=true){
 if(pause)stop();if(!frames.length)return;
 cycle=Math.max(0,Math.min(k,frames.length-1));
 const f=frames[cycle],bubble=frames[cycle-1]?.stall;
 text('current',offset+cycle+1);$('time').value=cycle;
 $('pipe').innerHTML=f.stages.map((j,i)=>{
  const [op,...args]=j===null?[i===2&&bubble?'气泡':'空闲']:labels[j].split(' ');
  const cls=f.stall&&i<2?'hold':f.jump&&i<2?'jump':'';
  return '<article class="'+cls+'" style="--c:'+colors[i]+'"><b>'+stages[i]+' '+cn[i]+(cls==='hold'?' · 保持':'')+'</b><span>'+op+'</span><code>'+args.join(' ')+'</code><small>'+(j===null?'—':'I'+(j+1)+' · PC '+Dmem.hex(j*4,2))+'</small></article>';
 }).join('');
 const bypass=['寄存器','WB','MEM'];
 let note=f.stall?'暂停一拍 · 保持 IF / ID，下一拍 EX 插入气泡':f.jump?'改向 · 丢弃顺序路径取指，下一拍跳至目标地址':bubble?'EX 气泡 · 等待上游数据就绪':f.stages[2]!=null&&(f.fwdA||f.fwdB)?'数据前递 · A 来自 '+bypass[f.fwdA]+'，B 来自 '+bypass[f.fwdB]:cycle===frames.length-1?'流水线已排空 · 可查询最终内存':'按程序顺序推进';
 if(f.stages.every(x=>x!==null))note='五级同时有效 · '+note;
 if(showingPhoto&&f.resolved)note='预测'+(f.idPredicted?'跳转':'顺序')+' · 实际'+(f.actual?'跳转':'顺序')+' · '+(+f.idPredicted===+f.actual?'命中':'误判');
 text('explain',note);
 $('code').innerHTML=labels.map((l,j)=>'<div class="'+(f.stages[$('follow').selectedIndex]===j?'active':'')+'"><b>'+stages.filter((_,i)=>f.stages[i]===j).join(' ')+'</b>I'+(j+1)+'　'+l+'<small>PC '+Dmem.hex(j*4,2)+'　'+Dmem.hex(words[j])+'</small></div>').join('');
 const active=$('code').querySelector('.active');
 if(active&&showingPhoto)$('code').scrollTop=active.offsetTop-$('code').firstElementChild.offsetTop-80;
 drawTrace($('timeline'),{frames,labels,cycle,offset,mode,onSeek:seek});
}
$('prev').onclick=()=>seek(cycle-1);$('next').onclick=()=>seek(cycle+1);
$('home').onclick=()=>seek(0);$('time').oninput=e=>seek(+e.target.value);
$('follow').onchange=()=>seek(cycle);
$('event').onclick=()=>{
 for(let i=1;i<=frames.length;i++){
  const j=(cycle+i)%frames.length,f=frames[j];
  if(f.jump||f.stall||(f.stages[2]!==null&&(f.fwdA||f.fwdB)))return seek(j);
 }
};
$('play').onclick=()=>{
 if(timer)return stop();if(cycle===frames.length-1)seek(0);
 text('play','Ⅱ 暂停');
 timer=setInterval(()=>{seek(cycle+1,false);if(cycle===frames.length-1)stop()},1000/parseFloat($('speed').value));
};
$('speed').onchange=()=>{if(timer){stop();$('play').click()}};
for(const m of ['wave','matrix'])$(m).onclick=()=>{
 mode=m;for(const k of ['wave','matrix'])$(k).setAttribute('aria-pressed',String(m===k));seek(cycle);
};
$('wave').click();
try{$('lastPhoto').hidden=!sessionStorage.getItem('rv-photo')}catch{}
(async()=>{
 try{
  const r=await (await fetch('/state')).json();
  if(r.error&&!r.error.includes('预览模式'))throw Error(r.error);
  hw=!r.error;text('link',hw?'● 已连接 · 选择实验即可上板':'离线预览');
  if(!$('lastPhoto').hidden)viewPhoto();else await run({choice:15},true);
 }catch(e){text('link',e.message);if(!$('lastPhoto').hidden)viewPhoto();else await run({choice:15},true)}
})();
