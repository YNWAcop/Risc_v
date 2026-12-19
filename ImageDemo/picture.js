const picture = (() => {
  let bits=Pixels.heart.slice();
  let program;
  function draw(id, values) {
    const canvas=$(id);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#0c1722';
    ctx.fillRect(0,0,192,192);
    values.forEach((v,i)=>{
      ctx.fillStyle=v?(id==='inputPic'?'#ff887c':'#71e8cd'):'#203445';
      ctx.fillRect(i%8*24+1,Math.floor(i/8)*24+1,22,22);
    });
  }
  function preview() {
    program=Pixels.compile(bits);
    draw('inputPic',bits);
    draw('outputPic',bits.map(()=>0));
    $('picResult').textContent='等待运行 · '+program.words.length+' 条机器码';
    $('picListing').textContent=program.words.map((w,i)=>
      'I'+String(i+1).padStart(2,'0')+'  '+hex(w)+'  '+String(w).padStart(10)+'  '+
      Sim.decode(w).padEnd(24)+'  '+program.notes[i]).join('\n');
  }
  $('inputPic').onclick=e=>{
    if(busy)return;
    const x=Math.floor(e.offsetX*8/e.target.clientWidth);
    const y=Math.floor(e.offsetY*8/e.target.clientHeight);
    if(x<1||x>6||y<1||y>6)return;
    bits[y*8+x]^=1;
    preview();
  };
  $('restorePic').onclick=()=>{if(!busy){bits=Pixels.heart.slice();preview();}};
  $('runPic').onclick=()=>run({...program,imageDemo:true});
  function display(r,hw) {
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
  return {display,current:()=>program,matches:args=>args.address===80 && args.words.join()===program.words.join()};
})();
