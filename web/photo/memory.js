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
   if(session?.photo){
     const {n,input,output,offline,packed,hi,x12,memory}=session.photo;
     if(!/^(0x[0-9a-f]+|[0-9]+)$/i.test(raw))return note('请输入有效字节地址');
     const source=offline?'离线模拟快照':'板端回读快照';
     if(packed){
       if(a%4||a>252)return note('请输入 0～252 的 4 的倍数');
       if(a===80||memory){
          const v=a===80?hi:memory[a/4].value;
          $('memValue').textContent='DMEM['+hex(a,2)+'] = '+hex(v);
          return note(source+' · '+v+' · x12 低位 '+hex(x12));
       }
       try{
         const r=await post('/memory',{address:a,rev:session.photo.rev});
         if(ticket!==seq)return;
         $('memValue').textContent='DMEM['+hex(a,2)+'] = '+hex(r.value);
         return note('PS 实板回读 · '+r.value);
       }catch(e){if(ticket===seq)note(e.message);return}
     }
     const out=a>=8192;
     const idx=out?a-8192:a-67,stride=out?n:66;
     const y=Math.floor(idx/stride),x=idx%stride;
     if(!out&&a>=0&&a<66*(n+2)&&(a%66)<=n+1&&
        (a<66||a>=66*(n+1)||a%66===0||a%66===n+1)){
        $('memValue').textContent=hex(a,4)+' = 0';return note('输入图边界补零 · 由布局推算');
     }
     if(y<0||x<0||y>=n||x>=n)return note('该地址不在本次输入或输出区域');
     const v=(out?output:input)[y*n+x];
     $('memValue').textContent=(out?'输出':'输入')+'['+hex(a,4)+'] = '+v+' ('+hex(v,2)+')';
     return note(source+' · 第 '+(y+1)+' 行，第 '+(x+1)+' 列');
   }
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
