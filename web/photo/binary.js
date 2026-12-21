'use strict';
// Keep the original packed 8x8 lab. Larger masks use the photo port (P).
const Binary = (() => {
  const pixels=typeof module==='undefined'?Pixels:require('../shared/pixels');
  const assembler=typeof module==='undefined'?Assembler:require('../image_studio/assembler');
  const masks={
    heart:pixels.heart,
    black:Array(64).fill(0),
    dot:Array.from({length:64},(_,i)=>+(i===27)),
    square:Array.from({length:64},(_,i)=>+(i%8>=2&&i%8<=5&&i>=16&&i<48)),
    pet:['00000000','01000010','01100110','01111110','01011010','01111110','00111100','00000000'].join('').split('').map(Number)
  };
  function photoProgram(n,mode){
    // x2 scans the padded input, x3 the linear output. The first instruction
    // and x12 are the existing photo firmware's size contract.
    const compute=mode==='xlap'?`
      slli x6,x6,1
      slli x7,x7,2
      slli x8,x8,3
      or x5,x5,x6
      or x5,x5,x7
      or x5,x5,x8
      xlap x9,x4,x5`:`
      slli x4,x4,2
      sub x4,x4,x5
      sub x4,x4,x6
      sub x4,x4,x7
      sub x4,x4,x8
      slt x9,x0,x4`;
    return assembler.assemble(`
      addi x12,x0,${n}
      li x2,67
      lui x3,2
      mv x10,x12
    row:
      mv x11,x12
    pixel:
      lbu x4,0(x2)
      lbu x5,-66(x2)
      lbu x6,66(x2)
      lbu x7,-1(x2)
      lbu x8,1(x2)
      ${compute}
      sub x9,x0,x9  # 0/1 -> 0/255 after SB
      sb x9,0(x3)
      addi x3,x3,1
      addi x11,x11,-1
      addi x2,x2,1
      bne x11,x0,pixel
      addi x10,x10,-1
      addi x2,x2,${66-n}
      bne x10,x0,row
    `).words;
  }
  function compile(sample,base,mode,n=8,threshold=128){
    if(![8,16,32,64].includes(n)||!['rv32i','xlap'].includes(mode))throw Error('无效的二值程序参数');
    if(sample==='photo'&&base?.length!==4096)throw Error('请先导入照片');
    if(!Number.isInteger(threshold)||threshold<0||threshold>255)throw Error('阈值应为 0～255');
    const center=k=>Math.floor((2*k+1)*32/n);
    const bits=Array.from({length:n*n},(_,i)=>{
      const x=i%n,y=Math.floor(i/n);
      if(sample==='photo'){
        // Only the original packed 8x8 loop needs a blank interior frame.
        if(n===8&&(x===0||x===7||y===0||y===7))return 0;
        return +(base[center(y)*64+center(x)]<threshold);
      }
      if(sample==='dot')return +(x===3*n/8&&y===3*n/8);
      return masks[sample][Math.floor(y*8/n)*8+Math.floor(x*8/n)];
    });
    const p=n===8?pixels.compile(bits,mode):{words:photoProgram(n,mode),mode,bits};
    return {...p,n,sample,title:mode==='xlap'?'XLAP':'普通指令'};
  }
  // Branch labels keep targets correct when an instruction is inserted.
  function source(p,decode){
    const lines=p.words.map(w=>decode(w));
    if(p.n===8){
      lines[p.loop]='pixel: '+lines[p.loop];
      lines[lines.length-2]='BNE x2, x3, pixel';
    }else{
      lines[0]='.equ N, '+p.n+'\nADDI x12, x0, N';
      lines[4]='row: '+lines[4];
      lines[5]='pixel: '+lines[5];
      lines[lines.length-4]='BNE x11, x0, pixel';
      lines[lines.length-2]='ADDI x2, x2, 66-N';
      lines[lines.length-1]='BNE x10, x0, row';
    }
    return lines.join('\n');
  }
  function edit(text,packed){
    const size=/^\s*\.equ\s+n[\s,，]+(\d+)\s*(?:[#;]|\/\/|$)/im.exec(text);
    const src=size?text.replace(/\b66-N\b/gi,String(66-Number(size[1]))):text;
    const {words}=assembler.assemble(src,()=>{throw Error('请用左侧图案选择输入，不支持 .image')});
    const n=packed?8:words[0]>>>20;
    if(!packed&&((words[0]&0xfffff)!==0x613||![16,32,64].includes(n)))
      throw Error('大图首条应为 ADDI x12, x0, N，N 取 16、32 或 64。8×8 请用尺寸菜单切换。');
    if(!packed&&size&&Number(size[1])!==n)throw Error('N 与首条指令边长不一致');
    return {n,words,mode:words.some(w=>(w&0xfe00707f)===11)?'xlap':'rv32i'};
  }
  function photoBytes(p){
    // The PS always accepts 4096 bytes, then samples each cell at its center.
    const scale=64/p.n;
    return Uint8Array.from({length:4096},(_,i)=>
      p.bits[Math.floor(i/(64*scale))*p.n+Math.floor(i%64/scale)]);
  }
  function unpack(hi,lo){
    return Array.from({length:64},(_,i)=>(i<32?hi:lo)>>>(31-i%32)&1);
  }
  async function readback(p,predict,offline){
    if(offline){
      const r=Sim.run({choice:1,words:p.words,predict,photo:p.n>8?p:null});
      if(p.n>8&&r.pixels.some(v=>v!==0&&v!==255))throw Error('二值程序应逐像素写入 0 或 255');
      return {...r.stats,memory:p.n===8?r.memory:undefined,x12:r.x12,hi:p.n===8?r.memory[20].value:undefined,
              pixels:r.pixels,writes:r.pixels?.length,branches:r.predictor.branches,
              misses:r.predictor.misses,frames:r.frames.slice(-32),offline:true,predict};
    }
    async function execute(words,prediction){
      const r=await Dmem.post('/execute',{words,predict:+prediction});
      const {value}=await Dmem.post('/memory',{address:80,rev:r.rev});
      return {...r,hi:value,predict:!!(r.status&32)};
    }
    if(p.mode==='xlap'){
      // Older cores silently retire custom-0 as a no-op. Require a nonzero result.
      const probe=await execute([0x00100213,0x00e00293,0x0052060b,0x04c02823],false);
      if(probe.x12!==1||probe.hi!==1)throw Error('XLAP 自检未通过。请确认已加载本分支的单核位流。');
    }
    if(p.n===8)return execute(p.words,predict);
    const r=await Dmem.post('/run',{n:p.n,words:p.words,predict:+predict,manual:false,
      gray:btoa(String.fromCharCode(...photoBytes(p)))});
    if((r.status&0x5f)!==1 || !!(r.status&32)!==predict || r.manual || r.n!==p.n || r.x12!==p.n ||
       r.writes!==p.bits.length || r.pixels?.length!==p.bits.length ||
       r.pixels.some(v=>v!==0&&v!==255))throw Error('板端二值输出不完整，请检查程序、预测策略和位流');
    if(r.gray?.length!==p.bits.length || r.gray.some((v,i)=>v!==p.bits[i]))
      throw Error('板端输入与本次二值图不一致，请重新下发');
    return {...r,predict};
  }
  // Retain a pair only for the same input, execution source and predictor.
  let lastKey='',pair={};
  function compare(p,r){
    if(p.custom){lastKey='';pair={};return '自定义程序 · 参考图仍按四邻域内轮廓计算。'}
    const key=JSON.stringify([p.bits,!!r.offline,r.predict]);
    if(key!==lastKey){pair={};lastKey=key}
    pair[p.mode]=r;
    const {rv32i,xlap}=pair;
    if(!rv32i||!xlap)return '保持图案和预测策略不变，切换指令模板再运行一次即可对照。';
    const matches=rv32i.pixels.filter((v,i)=>v===xlap.pixels[i]).length;
    return '普通指令 '+rv32i.cycles+' 拍 · XLAP '+xlap.cycles+' 拍 · 两版 '+matches+'/'+p.bits.length+' 像素一致';
  }
  return {source,edit,compile,unpack,readback,compare,photoBytes};
})();
if(typeof module!=='undefined')module.exports=Binary;
