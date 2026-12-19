'use strict';
const Dmem=(()=>{
 const $=id=>document.getElementById(id);
 const hex=(x,n=8)=>'0x'+(x>>>0).toString(16).toUpperCase().padStart(n,'0');
 const post=async(path,data)=>{
   const r=await (await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json();
   if(r.error)throw Error(r.error);return r;
 };
 let session=null,seq=0,timer;
 function reset(){
   session=null;seq++;clearTimeout(timer);
   $('memValue').textContent='—';$('memInfo').textContent='运行程序后查询最终值';
   $('readBtn').disabled=true;
 }
 async function read(){
   clearTimeout(timer);
   const ticket=++seq,raw=$('address').value.trim(),a=Number(raw);
   $('memValue').textContent='—';
   const note=t=>$('memInfo').textContent=t;
   if(!/^(0x[0-9a-f]+|[0-9]+)$/i.test(raw)||a<0||a>252||a%4)
     return note('请输入 0～252 的 4 的倍数，如 0x04');
   if(!session)return note('请先运行程序');
   const hw=session.rev!==undefined;
   note(hw?'正在从 PL 读取…':'离线模拟');
   try{
    const value=hw?(await post('/memory',{address:a,rev:session.rev})).value:session.memory[a/4].value;
    if(ticket!==seq)return;
    $('memValue').textContent='DMEM['+hex(a,2)+'] = '+hex(value);
    note((hw?'PS 实板回读':'离线模拟')+' · 无符号 '+(value>>>0)+' · 有符号 '+(value|0));
   }catch(e){if(ticket===seq)note(e.message)}
 }
 function attach(r,a){
   reset();session=r;$('readBtn').disabled=false;
   if(a!==undefined)$('address').value=hex(a,2);
   return read();
 }
 $('address').oninput=()=>{seq++;clearTimeout(timer);$('memValue').textContent='—';timer=setTimeout(read,280)};
 $('address').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();read()}};
 $('readBtn').onclick=read;
 reset();
 return {reset,attach,post,hex};
})();
