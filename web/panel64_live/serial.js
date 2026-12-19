function accept(line){
 line=line.trim()
 if(!/^RV1( [0-9A-F]{8}){12}$/.test(line))return
 let w=line.split(' ').slice(1).map(v=>parseInt(v,16)),t=w[0],u=w[10]
 if(w.reduce((a,b)=>a^b,0)!==0)return
 fresh=Date.now()
 $('status').textContent='● 实板在线　'+(bridge?'USB 串口':'Web Serial')
 if(line===last&&live)return
 clearInterval(tm);playing=false;live=true;last=line
 s={led:t>>2&15,sw:t>>6&15,pressed:t>>10&15,pos:t>>14&15,page:t>>18&3,m:t>>20&3,img:t>>22&1,done:t>>24&1,rgb:t>>25&7,c:w[1],st:w[2],f:w[3],j:w[4],pic:hex(w[5])+hex(w[6]),h:w[7],x:w[8],mem:w[9],seq:u>>4&255,key:u&15}
 $('note').textContent='请操作实体板　·　网页只读'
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
 let lines=(buf+decoder.decode(value)).split('\n');buf=lines.pop().slice(-160)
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
 s.c=Math.min(n,s.c+1);if(s.c===n){clearInterval(tm);playing=false}
 offline()
 },s.img?30:850)
}
$('reset').onclick=()=>reset()
$('heart').onclick=()=>reset(true)
reset()
if(bridge){$('connect').textContent='切换离线';$('connect').onclick=()=>{if(bridge){bridge=false;live=false;last='';$('status').textContent='离线模拟';$('connect').textContent='返回实板';$('note').textContent='';reset()}else{bridge=true;fresh=0;$('connect').textContent='切换离线';poll()}};poll()}

