const picture = (() => {
  let bits=Pixels.heart.slice();
  let program, rowView=false;
  function draw(id, values) {
    const canvas=$(id);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#0c1722';
    ctx.fillRect(0,0,192,192);
    const size=Math.sqrt(values.length), step=192/size;
    values.forEach((v,i)=>{
      ctx.fillStyle=v?(id==='inputPic'?'#ff887c':'#71e8cd'):'#203445';
      ctx.fillRect(i%size*step+1,Math.floor(i/size)*step+1,step-2,step-2);
    });
  }
  function preview() {
    rowView=false;
    $('picTitle').textContent='8 × 8　像素描边';
    $('inputPic').parentElement.lastChild.textContent='输入 · 点击内部格修改';
    program=Pixels.compile(bits);
    draw('inputPic',bits);
    draw('outputPic',bits.map(()=>0));
    $('picResult').textContent='等待运行 · '+program.words.length+' 条机器码';
    $('picListing').textContent=program.words.map((w,i)=>
      'I'+String(i+1).padStart(2,'0')+'  '+hex(w)+'  '+String(w).padStart(10)+'  '+
      Sim.decode(w).padEnd(24)+'  '+program.notes[i]).join('\n');
  }
  $('inputPic').onclick=e=>{
    if(busy||rowView)return;
    const x=Math.floor(e.offsetX*8/e.target.clientWidth);
    const y=Math.floor(e.offsetY*8/e.target.clientHeight);
    if(x<1||x>6||y<1||y>6)return;
    bits[y*8+x]^=1;
    preview();
  };
  $('restorePic').onclick=()=>{if(!busy){bits=Pixels.heart.slice();preview();}};
  // 接入 A 组 Pet 宠物图片采样与轮廓 PNG 导出能力
  if ($('loadPetPic') && $('petFile') && globalThis.Pet) {
    $('loadPetPic').onclick = () => { if (!busy) $('petFile').click(); };
    $('petFile').onchange = async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || busy) return;
      try {
        const res = await Pet.prepare(file, { size: 8, threshold: 128, invert: false });
        bits = Array.from(res.bits);
        preview();
        $('picResult').textContent = '已由本地照片采样为 8×8 掩膜 · ' + program.words.length + ' 条机器码';
      } catch (err) {
        $('picResult').textContent = '照片采样失败：' + (err?.message || err);
      }
    };
  }
  if ($('exportPic') && globalThis.Pet) {
    $('exportPic').onclick = async () => {
      try {
        const blob = await Pet.exportPNG($('outputPic'));
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'rv32-outline.png';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        $('picResult').textContent = 'PNG 导出失败：' + (err?.message || err);
      }
    };
  }
  $('runPic').onclick=()=>{
    if(rowView)preview();
    run({...program,imageDemo:true});
  };
  function display(r,hw) {
    if(rowView)preview();
    const upper=r.memory.find(m=>m.address===80)?.value;
    if(upper==null || r.words.join()!==program.words.join()) throw Error('回读地址或机器码与原图不匹配');
    const output=[upper,r.x12].flatMap(word=>Array.from({length:32},(_,i)=>word>>>(31-i)&1));
    draw('outputPic',output);
    const errors=Pixels.reference(bits).filter((v,i)=>v!==output[i]).length;
    $('picResult').textContent=(hw?'实板':'离线')+' · '+(errors?errors+' 像素不符':'PASS · 64/64 像素一致')+
      ' ｜ DMEM[0x50] = '+upper+' ｜ x12 = '+r.x12;
    $('title').textContent='图像描边 · 3×3 卷积';
  }
  preview();
  function showRows(r,hw,image){
    const output=Resolution.unpack(r);
    const n=Math.sqrt(output.length);
    if(image && image.size!==n)throw Error('输出尺寸与 .image 不一致');
    rowView=true;
    $('picTitle').textContent=n+' × '+n+'　按行描边';
    $('inputPic').parentElement.lastChild.textContent='输入 · 由汇编装载';
    const input=Array.from({length:n*n},(_,i)=>{
      const row=Math.floor(i/n);
      const word=r.memory.find(m=>m.address===4*(row>>1));
      if(!word)throw Error('缺少输入行，请检查 v2 固件');
      return word.value>>>((row%2)*16+i%n)&1;
    });
    draw('inputPic',input);
    draw('outputPic',output);
    const wrong=output.filter((bit,i)=>{
      const inside=input[i]&&input[i-1]&&input[i+1]&&input[i-n]&&input[i+n];
      return bit!==Number(input[i]&&!inside) || (image && input[i]!==image.bits[i]);
    }).length;
    $('picResult').textContent=(hw?'实板':'离线')+' · '+(wrong?wrong+' 像素与参考不同':'PASS · '+output.length+' 像素')+' · DMEM[128…'+(128+4*(n-1))+']';
    $('picListing').textContent=r.words.map((w,i)=>'I'+(i+1)+'  '+hex(w)+'  '+Sim.decode(w)).join('\n');
  }
  return {display,showRows,current:()=>program,matches:args=>args.address===80 && args.words.join()===program.words.join()};
})();
