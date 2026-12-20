'use strict';
// The single-photo target runs binary kernels through L/M (classroom DMEM).
// Full grayscale photos still use P and the unmodified 66-byte row stride.
const Binary = (() => {
  const masks={
    heart:Pixels.heart,
    black:Array(64).fill(0),
    dot:Array.from({length:64},(_,i)=>+(i===27)),
    square:Array.from({length:64},(_,i)=>+(i%8>=2&&i%8<=5&&i>=16&&i<48)),
    pet:['00000000','01000010','01100110','01111110','01011010','01111110','00111100','00000000'].join('').split('').map(Number)
  };
  function compile(sample,base,mode){
    // Keep a black border: the byte loop reads left/right at +/-1.
    const bits=sample==='photo'?Array.from({length:64},(_,i)=>{
      const x=i%8,y=i>>3;
      return +(x>0&&x<7&&y>0&&y<7&&base[(8*y+4)*64+8*x+4]<128);
    }):masks[sample];
    const p=Pixels.compile(bits,mode);
    return {...p,sample,title:mode==='xlap'?'XLAP':'普通指令'};
  }
  function unpack(hi,lo){
    return Array.from({length:64},(_,i)=>(i<32?hi:lo)>>>(31-i%32)&1);
  }
  async function readback(p,predict,offline){
    if(offline){
      const r=Sim.run({choice:1,words:p.words,predict});
      return {...r.stats,x12:r.x12,hi:r.memory[20].value,branches:r.predictor.branches,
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
    return execute(p.words,predict);
  }
  // Retain a pair only for the same input, execution source and predictor.
  let lastKey='',pair={};
  function compare(p,r){
    const key=JSON.stringify([p.bits,!!r.offline,r.predict]);
    if(key!==lastKey){pair={};lastKey=key}
    pair[p.mode]=r;
    const {rv32i,xlap}=pair;
    if(!rv32i||!xlap)return '保持图案和预测策略不变，切换指令模板再运行一次即可对照。';
    const matches=rv32i.pixels.filter((v,i)=>v===xlap.pixels[i]).length;
    return '普通指令 '+rv32i.cycles+' 拍 · XLAP '+xlap.cycles+' 拍 · 两版 '+matches+'/64 像素一致';
  }
  return {compile,unpack,readback,compare};
})();
