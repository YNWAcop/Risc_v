'use strict';
const $=id=>document.getElementById(id), hex=(n,k=8)=>'0x'+(n>>>0).toString(16).toUpperCase().padStart(k,'0');
const names=['退出板端程序','自定义机器码','AND 按位与','OR 按位或','NOR 或非','ADD 加法','SUB 减法','SLL 左移','SRL 右移','SLT 小于比较','ADDI 立即数加法','LW / SW 访存','分支跳转','J 无条件跳转','连续运算','加载暂停','数据前递'];
const stages=['IF','ID','EX','MEM','WB'],cn=['取指','译码','执行','访存','写回'],colors=['#71c7ff','#c4a4ff','#ffcb70','#61e0c6','#ff98b7'];
let data,labels,cycle=0,mode='wave',bank='imem',focus=-1,timer=0,busy=false,choice=15,origin='',addr=0;
const link=new Board.Link({onLog:t=>{const l=$('log');l.value=(l.value+t).slice(-300000);l.scrollTop=l.scrollHeight},onDisconnect:r=>{notice(r||'连接已断开');status()}});
function notice(t=''){$('notice').textContent=t;$('notice').hidden=!t}
function status(){
 machine.statusText();
 $('connect').textContent=link.connected?'断开串口':'连接开发板';
 $('connect').classList.toggle('connected', link.connected);
 $('linkState').textContent=link.connected?'已连接 · 下一次运行将发送到板端':'未连接 · 可离线演示或导入串口文本';
 $('configure').disabled=busy;
 $('predictMode').disabled=busy;
 $('runPic').disabled=busy;
 $('restorePic').disabled=busy;
 $('runPic').textContent=link.connected?'发送到开发板 · 描边':'离线描边';
 for (const button of $('presets').children) {
   const active = Number(button.dataset.id) === choice;
   button.disabled = busy;
   button.classList.toggle('active', active);
   button.setAttribute('aria-pressed', String(active));
 }
 if ($('form').open) menu.updateTarget();
}
function stop(){clearInterval(timer);timer=0;$('machinePlay').textContent='播放';$('play').textContent='▶ 播放'}
function seek(n,manual=true){if(manual)stop();cycle=Math.max(0,Math.min(data.frames.length-1,n));render()}
function play(){if(timer)return stop();if(cycle===data.frames.length-1)seek(0);$('machinePlay').textContent='暂停';$('play').textContent='Ⅱ 暂停';timer=setInterval(()=>{seek(cycle+1,false);if(cycle===data.frames.length-1)stop()},1000/+$('speed').value)}
function branchStep(f,k){
 if(k>1 || f.stages[k]==null || (data.words[f.stages[k]]&127)!==99)return '';
 if(!data.predictor)return '旧记录 · 预测未采集';
 if(k===0)return f.predicted?'IF 预测跳转':'IF 预测不跳';
 if(f.stall)return 'ID 等待操作数';
 return (f.idPredicted===f.actual?'ID 命中':'ID 失误')+(f.actual?' · 跳转':' · 顺序执行');
}
function event(f){return f.stall||f.jump||f.stages[2]!=null&&(f.fwdA||f.fwdB)}
function explain(f){
 let title='顺序推进',why=[],paths=[];
 const arrow=(from,to,y,color,tag)=>{paths.push('<path d="M'+from+' 0 V'+y+' H'+to+' V6" fill="none" stroke="'+color+'" stroke-width="2" class="flow"/><path d="M'+(to-6)+' 8 L'+to+' 0 L'+(to+6)+' 8" fill="'+color+'"/><text x="'+((from+to)/2)+'" y="'+(y-3)+'" fill="'+color+'" text-anchor="middle" font-size="13">'+tag+'</text>')};
 if(f.stages[2]!=null)for(const [key,v] of [['A',f.fwdA],['B',f.fwdB]])if(v===1||v===2){
   const src=v===2?'MEM':'WB';title='数据前递';why.push(src+' → EX.'+key+'（选择码 '+v+'）');arrow(v===2?695:890,key==='A'?480:525,key==='A'?17:36,v===2?colors[3]:colors[4],key);
 }
 if(f.jump){title='跳转生效';why.unshift('译码级改变取指地址，清除错误路径的取指');arrow(300,100,25,colors[1],'PC')}
 if(f.stall){title='暂停一拍';why.unshift('译码依赖尚未就绪，保持取指与译码，下一拍 EX 插入气泡');arrow(300,100,25,colors[2],'HOLD')}
 const step=branchStep(f,1)||branchStep(f,0);
 if(step){
   if(!f.stall && !f.jump || branchStep(f,1)) title=step;
   why.unshift(data.predictor?.enabled?'动态预测 · BHT + BTB':data.predictor?'静态顺序取指':'预测未采集');
 }
 $('event').style.color=step?'#ff6868':'';
 if(f.write)why.push('本拍写入 DMEM['+hex(f.write.address,2)+'] = '+f.write.value);
 if(f.readAddress!=null)why.push('本拍读取 DMEM['+hex(f.readAddress,2)+']');
 if(f.wb)why.push('写回 x'+f.wb.rd+' = '+f.wb.value);
 if(!why.length)why.push(f.stages.every(x=>x==null)?'这一拍各级均为空。':f.stages[0]==null?'当前没有新指令进入，观察后续阶段。':'指令沿 IF → ID → EX → MEM → WB 推进。');
 $('arcs').innerHTML=paths.join('');$('event').textContent=title;$('event').className=f.stall?'warn':'';$('reason').textContent=why.join('　·　');
}
// Compact datapath symbols for fetch, decode, ALU, memory and writeback.
const stageSymbols = [
  'M2 7h8v6H2z M10 10h6m-3-3 3 3-3 3 M17 4h11v13H17z M19 8h7m-7 4h5',
  'M2 10h5m0-6v12m0-6h5m0-6v12m0-12h6m-6 6h6m-6 6h6 M19 2h9v4h-9zm0 6h9v4h-9zm0 6h9v4h-9z',
  'M2 5h7m-7 10h7 M9 2l12 4v2l-3 2 3 2v2L9 18v-6l3-2-3-2z M21 10h7m-3-3 3 3-3 3',
  'M5 4h20v12H5z M5 8h20M5 12h20M12 4v12M18 4v12 M2 6h3m-3 8h3m20-8h3m-3 8h3',
  'M3 3h11v6H3z M14 6h10v8H11m3-3-3 3 3 3 M3 12h5v5H3z',
];
let previous=-1,previousData;
function render(){
 const f=data.frames[cycle],n=data.frames.length;
 machine.follow(f,cycle+1);
 $('cycle').textContent=f.cycle;$('total').textContent=data.stats.cycles;$('seek').max=n-1;$('seek').value=cycle;
 $('seek').setAttribute('aria-valuetext', '第 ' + f.cycle + ' 拍，共 ' + data.stats.cycles + ' 拍');
 $('prev').disabled=!cycle;$('next').disabled=cycle===n-1;
 const moving=previousData===data&&cycle===previous+1,prior=data.frames[previous];previous=cycle;previousData=data;
 const previousFrame = data.frames[cycle - 1];
 $('unpin').hidden = focus < 0;
 if (focus >= 0) {
   $('unpin').textContent = '已固定 I' + (focus + 1) + ' · PC ' + hex(focus * 4, 2) + ' ×';
   $('unpin').setAttribute('aria-label', '取消固定第 ' + (focus + 1) + ' 条指令');
 }
 $('stages').innerHTML = f.stages.map((id, i) => {
   const bubble = i === 2 && id == null && previousFrame?.stall;
   const instruction = id == null ? (bubble ? '气泡' : '空闲') : labels[id] || '未知指令';
   const [mnemonic, ...operands] = instruction.split(' ');
   const waiting = i === 1 && id != null && f.stall;
   const className = (id == null ? 'empty' : id === focus ? 'chosen' : '') + (branchStep(f,i)?' branch-step':'');
   const stageState = waiting ? '<span class="hold-mark">保持</span>' : '';
   return '<button class="stage ' + className + (waiting ? ' holding' : '') + '" style="--c:' + colors[i] + '" data-stage="' + i + '" aria-pressed="' + (id != null && id === focus) + '">' +
     '<span class="stage-heading"><b>' + stages[i] + '</b><em>' + cn[i] + '</em>' + stageState + '</span>' +
     '<svg class="stage-symbol" viewBox="0 0 30 20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="' + stageSymbols[i] + '"/></svg>' +
     '<code><strong>' + mnemonic + '</strong><span>' + operands.join(' ') + '</span></code>' +
     '<small>' + (id == null ? '—' : 'I' + (id + 1) + ' · PC ' + hex(id * 4, 2)) + '</small></button>';
 }).join('');
 $('seek').style.setProperty('--progress', (n > 1 ? cycle / (n - 1) * 100 : 0) + '%');
 if(moving&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
 const nodes=[...document.querySelectorAll('.stage')];
 nodes.forEach((el,i)=>{
 if(!i||f.stages[i]==null||prior.stages[i-1]!==f.stages[i])return;
 const dx=nodes[i-1].offsetLeft-el.offsetLeft;
 for(const tag of ['code','small'])el.querySelector(tag).animate([{opacity:.3,transform:'translateX('+dx+'px)'},{opacity:1,transform:'none'}],{duration:Math.min(390,820/+$('speed').value),easing:'ease-out'});
 });
 }
 explain(f);
 for (const id of ['wave', 'matrix', 'imem', 'dmem', 'regs']) {
   const active = id === mode || id === bank;
   $(id).classList.toggle('active', active);
   $(id).setAttribute('aria-pressed', String(active));
 }
 const base=Math.floor(cycle/32)*32;
 drawTrace($('trace'),{frames:data.frames.slice(base,base+32),labels,cycle:cycle-base,mode,onSeek:i=>seek(base+i),offset:base+(data.offset||0)});
 $('scope').textContent=(n>32?'当前窗口从总第 '+(base+1)+' 拍开始。':'')+''+(data.stats.cycles>n?' 本次共 '+data.stats.cycles+' 拍，仅回传第 '+((data.offset||0)+1)+' 拍起的 '+n+' 拍。':'');
 memory(f);
}
function memory(f){
 const el=$('memory'),old=el.scrollTop;
 if(bank==='regs'){
 const values=Array.isArray(f.registers)&&f.registers.length===32&&f.registers.every(Number.isInteger)?f.registers:null;
 el.innerHTML='<p class="note">'+(values?'离线模拟 · 本拍结束后的寄存器，突出显示本拍写回。':'板端只回传执行结束时的 x12。')+'</p>'+(values||[data.x12]).map((v,i)=>'<div class="word '+(values&&f.wb?.rd===i?'sel':'')+'"><b>x'+(values?i:12)+'</b><span>'+hex(v)+'<small>有符号 '+(v|0)+'</small></span><i>'+(values&&f.wb?.rd===i?'写回':v)+'</i></div>').join('');
 }else if(bank==='imem'){
 const i=focus>=0?focus:f.stages[2]??f.stages[1]??f.stages[0]??f.stages[3]??f.stages[4]??0;
 el.innerHTML='<div class="detail">I'+(i+1)+'　'+labels[i]+'<br>'+hex(data.words[i])+'　·　字节地址 '+hex(i*4,2)+'<br>'+data.words[i].toString(2).padStart(32,'0').match(/.{4}/g).join(' ')+'</div><p class="note">点击指令固定查看，再点一次恢复跟随。</p>'+labels.map((s,j)=>'<button class="word '+(j===i?'sel':'')+'" data-i="'+j+'"><span>'+hex(j*4,2)+'<small>I'+(j+1)+'</small></span><span>'+s+'<small>'+hex(data.words[j])+'</small></span><i>'+stages.filter((_,k)=>f.stages[k]===j).join('/')+'</i></button>').join('');
 }else{
 const snapshot=Array.isArray(f.dmem),live=f.write?.address??f.readAddress;
 const value=a=>snapshot?f.dmem[a/4]:data.memory.find(m=>m.address===a)?.value;
 const v=value(addr),cell=data.memory.find(m=>m.address===addr);
 el.innerHTML='<div class="detail">字节地址 <input class="addr" id="addr" value="'+hex(addr,2)+'" aria-label="字节地址"> <button id="go">定位</button><br>'+(v==null?'此地址未回传':hex(v)+' · 无符号 '+v+' · 有符号 '+(v|0)+'<br>低地址 → 高地址　'+[0,8,16,24].map(b=>hex(v>>>b&255,2)).join(' '))+(cell?.expected!=null?'<br>结束时预期 '+cell.expected+' · 实际 '+cell.value+(cell.expected===cell.value?' ✓':' ✗'):'')+'</div><p class="note">'+(snapshot?'离线模拟 · 每拍结束后的值，初始清零。':'仅显示执行结束时回传的值，未回传地址未知。')+'</p>'+Array.from({length:64},(_,i)=>i*4).filter(a=>snapshot||value(a)!=null).map(a=>'<button class="word '+(addr===a?'sel':'')+'" data-addr="'+a+'"><span>'+hex(a,2)+'</span><span>'+hex(value(a))+'</span><i>'+(a===live?(f.write?'写入':'读取'):value(a))+'</i></button>').join('');
 $('go').onclick=()=>{const a=Number($('addr').value);if(!Number.isInteger(a)||a<0||a>252||a%4)return notice('请输入 0～252 之间的 4 字节对齐地址。');addr=a;notice();memory(f);el.querySelector('.sel')?.scrollIntoView({block:'nearest'})};
 $('addr').onkeydown=e=>{if(e.key==='Enter')$('go').click()};
 }
 el.scrollTop=old;
}
function show(r,c,src,start=0,args){
 if(!r?.frames?.length||!r.words?.length)throw Error('没有可展示的周期');
 machine.capture(r,args);
 stop();data=r;choice=c;origin=src;focus=-1;addr=r.memory.find(m=>m.expected!=null)?.address??r.memory[0]?.address??0;
 labels=r.words.map(w=>Sim.decode(w));$('title').textContent=names[c]||'导入的实验';$('source').textContent=src;$('source').classList.toggle('measured',src.startsWith('开发板串口'));$('programSize').textContent=r.words.length+' 条指令';
 const s=r.stats,ok=r.expected==null?'':r.expected===r.x12?'ok':'bad';
 $('stats').innerHTML=[['总周期',s.cycles],['完成指令',s.retired],['暂停拍数',s.stalls],['前递操作数',s.forwarded],['跳转次数',s.redirects],['最终 x12'+(ok?' · 预期 '+r.expected:''),r.x12+(ok==='ok'?' ✓':ok?' ✗':'')]].map(([k,v],i)=>'<div><small>'+k+'</small><b class="'+(i===5?ok:'')+'">'+v+'</b></div>').join('');
 const bp=r.predictor;
 $('bpReport').textContent=bp
   ? (bp.enabled?'动态预测':'静态顺序')+' · 条件分支 '+bp.branches+' · 实际跳转 '+bp.taken+
     ' · 命中 '+(bp.branches-bp.misses)+' · 失误 '+bp.misses+
     (bp.branches?' · '+((1-bp.misses/bp.branches)*100).toFixed(2)+'%':'')
   : '旧固件或历史记录 · 未采集预测信息';
 notice();status();seek(start);$('memory').scrollTop=0;
}
async function run(args){
 if(busy)return;stop();busy=true;status();const hw=link.connected && !args.offline;
 if(args.imageDemo||args.image) $('picResult').textContent='运行中…';
 try{
   if(args.choice===1){
     args.predict=$('predictMode').value==='dynamic';
     args.extended=$('predictMode').value!=='legacy';
   }
   if(hw && args.image && !args.extended)throw Error('分辨率程序需要 v2 固件');
   notice(hw?'等待板端回传，当前画面仍为上一次记录…':'');const r=hw?await link.run(args):Sim.run(args);
 if(r){
   if(hw && args.words && args.words.join()!==r.words.join()) throw Error('板端回显与发送程序不同');
   if(hw && args.extended && !r.predictor)throw Error('请加载配套 v2 位流和 ELF');
   show(r,args.choice,hw?'开发板串口 · 实测回放':'离线模拟 · 无需开发板',0,args);
   if(args.imageDemo) picture.display(r,hw);
   else if(args.editor && (args.image || (r.x12>=0x5204 && r.x12<=0x5210 && r.memory.some(m=>m.address===128))))
     picture.showRows(r,hw,args.image);
 }
 else {await link.close();notice('已发送退出命令。再次使用前请重新启动板端应用。')}
 }catch(e){if(args.imageDemo||args.image) $('picResult').textContent=e.message;notice(e.message)}finally{busy=false;status()}
}
const menu = ExperimentMenu.mount({names, connected: () => link.connected, execute: run});
for (const id of [14, 15, 16, 12]) {
  const button = document.createElement('button');
  button.dataset.id = id;
  button.type = 'button';
  button.innerHTML = '<span class="preset-sign" aria-hidden="true"></span><span><b></b><small></small></span>';
  button.querySelector('b').textContent = names[id];
  button.querySelector('small').textContent = ExperimentMenu.shortHints[id];
  button.onclick = () => run({choice: id});
  $('presets').append(button);
}
$('configure').onclick = () => { stop(); menu.open(choice); };
$('unpin').onclick = () => { focus = -1; render(); };
$('play').onclick=play;$('prev').onclick=()=>seek(cycle-1);$('next').onclick=()=>seek(cycle+1);$('reset').onclick=()=>seek(0);
$('seek').oninput=e=>seek(+e.target.value);$('speed').onchange=()=>{if(timer){stop();play()}};
$('nextEvent').onclick=()=>{let i=data.frames.findIndex((f,k)=>k>cycle&&event(f));if(i<0)i=data.frames.findIndex(event);if(i>=0)seek(i);else notice('这段记录中没有暂停、前递或跳转。')};
for(const id of ['wave','matrix','imem','dmem','regs'])$(id).onclick=()=>{if(id.endsWith('mem')||id==='regs')bank=id;else mode=id;render()};
$('stages').onclick=e=>{const b=e.target.closest('[data-stage]');if(!b)return;const i=data.frames[cycle].stages[+b.dataset.stage];if(i!=null){stop();focus=focus===i?-1:i;bank='imem';render();$('memory').scrollTop=0}};
$('memory').onclick=e=>{const b=e.target.closest('.word');if(!b||bank==='regs')return;stop();if(b.dataset.i!=null)focus=focus===+b.dataset.i?-1:+b.dataset.i;else addr=+b.dataset.addr;render();$('memory').scrollTop=0};
document.onkeydown=e=>{if(document.querySelector('dialog[open]')||e.target.matches('input,select,textarea')||(e.key===' '&&e.target.closest('button'))||e.ctrlKey||e.altKey||e.metaKey)return;if([' ','ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();if(e.key===' ')play();else seek(cycle+(e.key==='ArrowRight'?1:-1))}};
$('screen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice('浏览器未允许全屏，可按 F11。')}};
$('help').onclick=()=>{stop();$('guide').showModal()};document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('connect').onclick=async()=>{stop();try{if(link.connected){await link.close();notice('已断开。下一次运行使用离线模拟。')}else{await link.connect();notice('串口已连接。确认板端在菜单等待后，点击实验开始采集。下方仍显示原记录。')}}catch(e){notice(e.message)}status()};
$('io').onclick=()=>{stop();status();$('ioError').textContent='';$('consoleBox').showModal()};
$('export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,origin,choice,data})],{type:'application/json'}));a.download='RV32-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)};
function imported(text){
 if(text.trimStart().startsWith('{')){
 const obj=JSON.parse(text),r=obj.data,u=x=>Number.isInteger(x)&&x>=0&&x<=4294967295;
 if(obj.version!==1||!Array.isArray(r.words)||r.words.length>64||!r.words.every(u)||!u(r.x12)||!(r.expected==null||u(r.expected))||!['cycles','stalls','forwarded','redirects','retired'].every(k=>u(r.stats[k]))||!Array.isArray(r.memory)||!r.memory.every(m=>u(m.address)&&m.address<=252&&!(m.address%4)&&u(m.value)&&(m.expected==null||u(m.expected)))||!Array.isArray(r.frames)||r.frames.length>4096||!r.frames.every(f=>Array.isArray(f.stages)&&f.stages.length===5&&f.stages.every(i=>i===null||u(i)&&i<r.words.length)&&[f.stall,f.jump,f.fwdA,f.fwdB].every(x=>u(x)&&x<=3)&&(f.dmem==null||Array.isArray(f.dmem)&&f.dmem.length===64&&f.dmem.every(u))&&(!f.write||u(f.write.address)&&u(f.write.value))&&(f.readAddress==null||u(f.readAddress))&&(!f.wb||u(f.wb.rd)&&u(f.wb.value))))throw Error('记录格式无效');
 show(r,Number.isInteger(obj.choice)?obj.choice:-1,'导入回放 · '+(r.frames[0]?.dmem?'模拟记录':'采集记录（来源未核实）'));
 }else show(Board.parse(text),-1,'导入回放 · 串口文本');
 $('consoleBox').close();
}
$('parse').onclick=()=>{try{imported($('log').value)}catch(e){$('ioError').textContent=e.message}};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>12000000)throw Error('文件超过 12 MB');imported(await f.text())}catch(err){$('ioError').textContent=err.message}finally{e.target.value=''}};
