const $=id=>document.getElementById(id),hex=n=>(n>>>0).toString(16).padStart(8,'0').toUpperCase(),bin=n=>n.toString(2).padStart(4,'0'),bits=x=>Array.from(x,h=>bin(parseInt(h,16))).join('').split('').map(Number),pack=a=>BigInt('0b'+a.join('')).toString(16).padStart(a.length/4,'0').toUpperCase()
const modes=['基础循环','指令调度','双倍展开','调度＋展开'],names=['流水线调试','像素绘制','轮廓回读','程序配置'],labels=[['运行','暂停','单步','选页'],['写入','退一组','清空','返回'],['下一组','上一组','回起点','返回'],['载入图像','载入短程序','查看周期','返回']]
function reference(pic){
 const a=bits(pic),n=Math.sqrt(a.length)
 return pack(a.map((v,i)=>Number(v&&!(a[i-1]&&a[i+1]&&a[i-n]&&a[i+n]))))
}
const sizes=[8,16,32,64], dim=pic=>Math.sqrt(pic.length*4), fmt=n=>n+'×'+n
let banks=sizes.map(n=>n===8?pack(Pixels.heart):'0'.repeat(n*n/4))
function output(){return live||s.pic.length>16?s.out:hex(s.h)+hex(s.x)}
let cached='',model
function simulate(img,m,pic){
 let id=img?m+pic:'short'
 if(id===cached)return model
 if(!img)model=Sim.run({choice:15})
 else{
 let n=dim(pic),wide=n>8; let p=Pixels.compile(Pixels.heart),w=p.words.slice(p.loop-4),mem=Array(n===64?1024:wide?n*n/4+2:64).fill(0)
 if(wide){if(n===64)w[0]=0x113;w[1]=n===64?0x11b7:((n*n+8)<<20)|0x193;w[5]=((-n<<20)|0x14283)>>>0;w[6]=(n<<20)|0x14303;w[17]=0x04902a23}
 bits(pic).forEach((x,i)=>mem[(n===64?0:2)+(i>>2)]|=x<<(8*(i%4)))
 if(m&1)[w[19],w[20]]=[w[20],w[19]]
 if(m&2){w.splice(21,0,...w.slice(4,21));w[38]=0xf6311ce3}
 model=Sim.run({choice:1,words:w,initialMemory:mem,wide})
 }
 cached=id;return model
}
let live=false,port,reader,tm,s,last='',fresh=0,bridge=location.host==='127.0.0.1:8765',playing=false
function reset(img=false){
 clearInterval(tm);playing=false
 s={pic:pack(Pixels.heart),sw:0,page:0,m:0,pos:0,pressed:0,seq:0,key:0,img,c:0}
 offline()
}
function offline(){
 let a=simulate(s.img,s.m,s.pic),f=a.frames[s.c-1],r=a.frames.slice(0,s.c)
 let count=s.pic.length*4;s.out=s.pic.length>16?pack(Array(count).fill(0).concat(r.filter(z=>z.write?.address===84).map(z=>z.write.value&1)).slice(-count)):null
 s.done=s.c===a.stats.cycles;s.x=f?.registers?.[12]||0;s.h=f?.dmem?.[20]||0;s.mem=f?.dmem?.[0]||0
 s.st=r.filter(z=>z.stall).length;s.j=r.filter(z=>z.jump).length;s.f=r.filter(z=>z.stages[2]!=null).reduce((v,z)=>v+!!z.fwdA+!!z.fwdB,0)
 s.rgb=[s.done?7:playing?2:1,5,3,6][s.page]
 s.led=[8*!!s.j+4*!!s.st+2*!!s.f+Number(s.done),s.sw,parseInt(output()[s.pos],16),(s.sw&3)===3?1<<sizes.indexOf(dim(s.pic)):(s.sw&12)|s.m][s.page]
 render()
}
function press(i){
 if(live)return
 clearInterval(tm);playing=false;s.key=1<<i;s.seq++
 let p=s.page
 if(i===3){
 s.page=p?0:s.sw&3
 if(!p){s.pos=0;if(s.page<2){s.img=false;s.c=0;s.m=s.sw>>2}}
 }else if(p===0){
 let n=simulate(s.img,s.m,s.pic).stats.cycles
 if(i===0)s.c=n;if(i===2)s.c=Math.min(n,s.c+1)
  }else if(p===3&&i===2&&(s.sw&3)===3){let d=sizes.indexOf(dim(s.pic));banks[d]=s.pic;s.pic=banks[(d+1)%4];s.c=0;s.img=true;s.pos=0
 }else if(p===3&&i<2){s.img=i===0;s.m=s.sw>>2;s.c=0;s.page=0}
 else if(p===1||p===2){
 if(p===1&&i===0){let b=bits(s.pic),d=Math.sqrt(b.length);b.splice(4*s.pos,4,...bin(s.sw).split('').map(Number));s.pic=pack(b.map((v,k)=>k<d||k>=b.length-d||k%d===0||k%d===d-1?0:v))}
 if(p===1&&i===2)s.pic='0'.repeat(s.pic.length)
 s.pos=i===2?0:(s.pos+(i?-1:1))&(s.pic.length-1)
 }
 offline()
}
function grid(title,str,focus){
 return '<div>'+title+'<div class="grid '+(str.length>16?'wide':'')+'" style="grid-template-columns:repeat('+dim(str)+',1fr)">'+bits(str).map((v,i)=>'<i class="'+(v?'active ':'')+((i>>2)===focus?'focus':'')+'"></i>').join('')+'</div></div>'
}
let historyPic='',measured={};function render(){
 let {page:p,sw,m,pos,img,c,done,pic,x,h,mem,st,f,j,led,rgb}=s,word=output(),n=dim(pic),wide=n>8,ref=[20,19,18.5,18].map(k=>k*n*n+9),expected=reference(pic),a=img&&live?{stats:{cycles:ref[m]},frames:[]}:simulate(img,m,pic),frame=a.frames[c-1],order=[3,2,1,0]
 if(p===3&&typeof syncSize==='function')syncSize(n,pic)
 $('resolution').innerHTML=sizes.map(k=>'<span class="'+(k===n?'chosen':'')+'">'+fmt(k)+'</span>').join('')
 labels[3][2]=(sw&3)===3?'切分辨率':'查看周期'
 $('presets').hidden=live;$('presets').style.display=live?'none':'flex'
 $('auto').textContent=playing?'暂停播放':'逐拍播放';$('auto').disabled=p!==0
 $('title').textContent=names[p]+'　·　'+(p===1?'每次写入四点':p===3?modes[sw>>2]:img?modes[m]:'42 + 42')
 $('guide').textContent=[
 done?(img?'拨到 0010，按 BTN3 查看轮廓，再按 BTN0 逐组核对灯光。':'下一步试试图像实验。拨到 0011，按 BTN3 进入配置，再按两次 BTN0 完成载入和运行。'):img?'按 BTN0 执行边缘检测。想逐拍观察时按 BTN2。':'按 BTN2 走一个时钟，观察 42 如何存入、读回并相加。按 BTN0 直接跑完。',
 '调 SW3～SW0，按 BTN0 写入橙框并前进。外圈固定为黑。完成后按 BTN3 返回，再拨 0011 按 BTN3。',
 '按 BTN0 向后读四位，灯亮代表 1。按 BTN1 回看，BTN3 返回调试。'+(!img||!done?' 当前还没有完整的图像结果。':''),
 '用 SW3、SW2 选择算法。按 BTN0 载入并返回，再按 BTN0 运行。BTN1 可换回四条指令。'][p]
 if(p===3)$('guide').textContent=(sw&3)===3?'当前 '+fmt(n)+'。按 BTN2 切换分辨率，BTN0 载入，再按 BTN0 运行。SW3、SW2 选择优化方式。':'将 SW1 和 SW0 均拨为 1 后按 BTN2 切分辨率。'
 if(img&&done&&p===0&&pic!==pack(Pixels.heart))$('guide').textContent='拨 0010 → BTN3 查看轮廓。按 BTN0 逐组核对，或在上方切换方案，再点「载入并运行」比较周期。'
 if(img&&p===0&&!/[1-9A-F]/.test(pic))$('guide').textContent='这一档还没有图像，请先在上方载入照片。'
 $('rgb').innerHTML='<i class="lamp" style="background:'+['gray','#558aff','#43d994','cyan','red','#db80ff','#ffd347','white'][rgb]+'"></i> LD6 '+['灭','蓝','绿','青','红','紫','黄','白'][rgb]
 $('lamps').innerHTML=order.map(i=>'<div><i class="lamp '+(led>>i&1?'lit':'')+'"></i> LD'+i+'<br><small>'+(!p&&!(s.pressed&2)?['完成','前递','停顿','跳转'][i]:p===3&&(sw&3)===3?fmt(sizes[i]):'位 '+i)+'</small></div>').join('')
 $('swval').textContent=bin(sw)
 $('switches').innerHTML=order.map(i=>'<button '+(live?'disabled':'')+' onclick="s.sw^=1<<'+i+';offline()">SW'+i+'<span class="toggle '+(sw>>i&1?'up':'')+'"></span>'+(sw>>i&1)+'</button>').join('')
 $('keys').innerHTML=order.map(i=>'<button '+(live?'disabled':'')+' class="'+(s.pressed>>i&1?'hit':'')+'" onclick="press('+i+')">BTN'+i+'<br>'+labels[p][i]+'</button>').join('')
 $('trace').textContent=(s.key?'最近按键 BTN'+[0,1,2,3].filter(i=>s.key>>i&1).join('+BTN')+'　#'+s.seq:'等待按键')+'　·　'+(p===0?'BTN3 → '+names[sw&3]:p===3?'已选 '+modes[m]:'第 '+(pos+1)+' / '+pic.length+' 组')
 $('source').textContent=live?'计数和数值来自实板':'离线模型 · 可点击左侧开关和按键'
 $('work').textContent=img||p===1?fmt(n)+'　边缘检测':'五级流水线 · 按周期推演'
 $('stats').innerHTML=[c,st,f,j].map((v,i)=>'<div class=tile><small>'+['周期','停顿','前递','重定向'][i]+'</small><span class=num>'+v+'</span></div>').join('')
 if(img||p===1){
 $('viz').innerHTML='<div class=pics>'+grid('输入图案',pic,p===1?pos:-1)+grid('参考轮廓',expected,-1)+grid(done?'输出轮廓':'尚未完成',word,p===2?pos:-1)+'</div>'
 $('result').textContent=done?(expected===word?'✓ '+(pic.length*4)+' 位全部一致':'输出与参考不符')+'　'+(wide?'轮廓点数 '+bits(word).reduce((a,b)=>a+b,0):word):p===1?'当前四位 '+bin(sw):'等待完成　·　参考周期 '+a.stats.cycles
 $('explain').textContent='每个亮点检查上、下、左、右四个邻点。只要有一个暗点，就保留该亮点。'+(p===2?' 当前输出组 '+bin(parseInt(word[pos],16)):'')
 }else{
 $('viz').innerHTML='<div class=five>'+['IF 取指','ID 译码','EX 执行','MEM 访存','WB 写回'].map((t,i)=>{let k=frame?.stages[i];return '<div class="stage '+(k==null?'blank':frame.stall&&i===1?'warn':'')+'">'+t+'<code>'+(k==null?'—':['ADDI x1','SW x1','LW x2','ADD x12'][k])+'</code><small>'+(k==null?'空闲':'PC 0x'+hex(k*4).slice(-2))+'</small></div>'}).join('')+'</div>'
 $('result').textContent='DMEM[0] = '+mem+'　→　x12 = '+x+(done?(x===84&&mem===42?'　✓ 结果正确':'　请核对结果'):'')
 $('explain').textContent=frame?.stall?'此时 ADD 要用 x2，但 LW 还没读完。流水线停一拍，避免读到旧值。':done?'先把 42 写入地址 0，再读到 x2。最后执行 ADD x12, x2, x2，得到 84。':'五级位置由程序与周期推算。先用 ADDI 生成 42，再观察 SW 写入地址 0。'
 }
 if(live&&historyPic!==pic){measured={};historyPic=pic}
 if(live&&done&&img)measured[m]={c,ok:expected===word}
 $('gain').textContent='调度减少数据等待，展开减少回跳。'+(live&&measured[0]?.ok&&measured[3]?.ok?'实测减少 '+(measured[0].c-measured[3].c)+' 拍，周期缩短 '+((1-measured[3].c/measured[0].c)*100).toFixed(2)+'%。':'组合方案预计少用 '+(ref[0]-ref[3])+' 拍。')
 $('barrow').innerHTML=modes.map((t,i)=>'<div>'+t+'　<b>'+(live&&measured[i]?'实测 '+measured[i].c+(measured[i].ok?' ✓':' ×'):'参考 '+ref[i])+'</b><br><span class="bar '+(i===(p===3?sw>>2:img?m:-1)?'sel':'')+'" style="width:'+100*(live&&measured[i]?measured[i].c:ref[i])/ref[0]+'%"></span></div>').join('')
}

function accept(line){
 line=line.trim()
 if(!/^RV3( [0-9A-F]{8}){16,268}$/.test(line))return
 let w=line.split(' ').slice(1).map(v=>parseInt(v,16)),t=w[0],u=w[10]
 let words=2<<(2*(t&3));if(w.length!==12+words*2)return
 if(w.reduce((a,b)=>a^b,0)!==0)return
 fresh=Date.now()
 $('status').textContent='● 实板在线　'+(bridge?'USB 串口':'Web Serial')
 if(line===last&&live){if($('note').textContent.includes('确认已下载'))$('note').textContent=s.cap?'照片可下发　·　按键在板上操作':'旧固件只读，请更新照片版';return}
 clearInterval(tm);playing=false;live=true;last=line
 s={cap:t>>>31,ack:t>>>28&7,led:t>>2&15,sw:t>>6&15,pressed:t>>10&15,pos:w[5],page:t>>18&3,m:t>>20&3,img:t>>22&1,done:t>>24&1,rgb:t>>25&7,c:w[1],st:w[2],f:w[3],j:w[4],pic:w.slice(11,11+words).map(hex).join(''),out:w.slice(11+words,-1).map(hex).join(''),h:w[7],x:w[8],mem:w[9],seq:u>>4&255,key:u&15}
 $('note').textContent=s.cap?'照片可下发　·　按键在板上操作':'旧固件只读，请更新照片版'
 render()
}
async function poll(){
 if(!bridge)return
 try{let v=await (await fetch('/frame',{signal:AbortSignal.timeout(1000)})).text();if(bridge)accept(v)}catch{}
 setTimeout(poll,80)
}
setInterval(()=>{if((port||bridge||live)&&Date.now()-fresh>1300){
 $('status').textContent=live?'信号中断 · 已冻结':'未收到板卡帧 · 离线模拟'
 $('note').textContent='请确认已下载 live.bit 和 live.elf'
}},400)
async function closeSerial(){
 bridge=false
 if(reader)await reader.cancel().catch(()=>{})
 if(port)await port.close().catch(()=>{})
 port=null;live=false;last='';$('connect').textContent='连接串口';$('status').textContent='离线模拟';$('note').textContent='';reset()
}
$('connect').onclick=async()=>{
 if(port||bridge||live)return closeSerial()
 if(!navigator.serial){$('note').textContent='请使用桌面 Edge / Chrome 或 Live.cmd';return}
 try{
 const selected=await navigator.serial.requestPort()
 await selected.open({baudRate:115200});port=selected
 $('connect').textContent='断开串口'
 reader=port.readable.getReader()
 let buf='',decoder=new TextDecoder()
 try{while(true){
 let {value,done}=await reader.read();if(done)break
 let lines=(buf+decoder.decode(value)).split('\n');buf=lines.pop().slice(-2600)
 lines.forEach(accept)
 }}finally{reader.releaseLock();reader=null}
 }catch(e){$('note').textContent=e.message}
}
$('legacy').onclick=()=>{
 let show=$('old').hidden
 if(show&&!$('old').srcdoc)$('old').srcdoc=original
 $('old').hidden=!show;document.querySelector('main').hidden=show
 $('legacy').textContent=show?'返回实板演示':'原版图像实验 ↗'
}
$('auto').onclick=()=>{
 if(live||s.page)return
 if(playing){clearInterval(tm);playing=false;offline();return}
 if(s.done)s.c=0
 playing=true;tm=setInterval(()=>{
 let n=simulate(s.img,s.m,s.pic).stats.cycles
 s.c=Math.min(n,s.c+(s.img&&s.pic.length>16?s.pic.length:1));if(s.c===n){clearInterval(tm);playing=false}
 offline()
 },s.img?30:850)
}
$('reset').onclick=()=>reset()
$('heart').onclick=()=>reset(true)
reset()
if(bridge){$('connect').textContent='切换离线';$('connect').onclick=()=>{if(bridge){bridge=false;live=false;last='';$('status').textContent='离线模拟';$('connect').textContent='返回实板';$('note').textContent='';reset()}else{bridge=true;fresh=0;$('connect').textContent='切换离线';poll()}};poll()}



