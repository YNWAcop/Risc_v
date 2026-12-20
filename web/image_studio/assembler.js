// Two passes: resolve label PCs after data expansion, then encode RV32I.
const Assembler = (() => {
  const registers='zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');
  const alu=['add','sll','slt','sltu','xor','srl','or','and'];
  const immediate=['addi','slli','slti','sltiu','xori','srli','ori','andi'];
  const load=['lb','lh','lw',null,'lbu','lhu'];
  const store=['sb','sh','sw'];
  const branches=['beq','bne',null,null,'blt','bge','bltu','bgeu'];
  function fail(message){throw Error(message)}
  function reg(s){
    const n=/^x\d+$/.test(s)?Number(s.slice(1)):registers.indexOf(s);
    if(n<0||n>31)fail('无效寄存器 '+s);
    return n;
  }
  function encode([op,...args],pc,labels,constants){
    function count(n){if(args.length!==n)fail(op+' 需要 '+n+' 个操作数')}
    function num(s,min,max){
      const x=constants.get(s)??Number(s);
      if(!Number.isInteger(x)||x<min||x>max)fail(s+' 超出范围 '+min+'～'+max);
      return x;
    }
    function relative(s,limit){
      const k=labels.has(s)?labels.get(s)-pc:num(s,-limit,limit-1);
      if(k%4)fail('跳转偏移应为 4 的倍数');
      return k;
    }
    const [a,b,c]=args;
    if(op==='.word'){count(1);return num(a,-2147483648,4294967295)}
    if(op==='nop'){count(0);return 19}
    if(op==='mv'||op==='li'||op==='not'){
      count(2);
      if(op==='li')return num(b,-2048,2047)<<20|reg(a)<<7|19;
      return (op==='not'?0xfff04000:0)|reg(b)<<15|reg(a)<<7|19;
    }
    if(op==='lui'||op==='auipc'){
      count(2);
      return num(b,0,0xfffff)<<12|reg(a)<<7|(op==='lui'?55:23);
    }
    if(op==='jal'||op==='j'){
      const implicit=op==='j'||args.length===1;
      count(implicit?1:2);
      const rd=implicit?Number(op==='jal'):reg(a);
      const k=relative(implicit?a:b,1<<20);
      return (k&0x100000)<<11|(k&0x7fe)<<20|(k&2048)<<9|(k&0xff000)|rd<<7|111;
    }
    if(load.includes(op)||store.includes(op)||op==='jalr'){
      count(2);
      const match=/^([^()]*)\((\w+)\)$/.exec(b);
      if(!match)fail('地址格式应为 偏移量(x寄存器)');
      const k=num(match[1]||'0',-2048,2047);
      const base=reg(match[2])<<15;
      if(store.includes(op))
        return (k>>5)<<25|reg(a)<<20|base|store.indexOf(op)<<12|(k&31)<<7|35;
      return k<<20|base|reg(a)<<7|(op==='jalr'?103:load.indexOf(op)<<12|3);
    }
    count(3);
    if(branches.includes(op)){
      const k=relative(c,4096);
      return (k&4096)<<19|(k&2016)<<20|reg(b)<<20|reg(a)<<15|
        branches.indexOf(op)<<12|(k&30)<<7|(k&2048)>>4|99;
    }
    const common=reg(a)<<7|reg(b)<<15;
    if(op==='xlap')return reg(c)<<20|common|0x0b;
    if(alu.includes(op)||op==='sub'||op==='sra'){
      const f=op==='sub'?0:op==='sra'?5:alu.indexOf(op);
      return (alu.includes(op)?0:1<<30)|reg(c)<<20|common|f<<12|51;
    }
    if(immediate.includes(op)||op==='srai'){
      const f=op==='srai'?5:immediate.indexOf(op);
      const k=f===1||f===5?num(c,0,31):num(c,-2048,2047);
      return (op==='srai'?1<<30:0)|k<<20|common|f<<12|19;
    }
    fail('未知指令 '+op);
  }
  function assemble(source,sample){
    const labels=new Map(),constants=new Map(),lines=[],code=[];
    let line=0,image;
    function emit(parts){
      if(code.length===64)fail('IMEM 最多 64 条指令');
      lines.push(line);
      code.push(parts);
    }
    try{
      for(const raw of source.split('\n')){
        line++;
        let s=raw.replace(/#.*|;.*|\/\/.*/,'').trim().toLowerCase();
        const label=/^([a-z_]\w*):/.exec(s);
        if(label){
          if(labels.has(label[1]))fail('重复标签 '+label[1]);
          labels.set(label[1],code.length*4);
          s=s.slice(label[0].length).trim();
        }
        if(!s)continue;
        const parts=s.split(/[\s,，]+/);
        if(parts[0]==='.equ'){
          if(parts.length!==3||!/^[a-z_]\w*$/.test(parts[1])||constants.has(parts[1])||
             !Number.isSafeInteger(Number(parts[2])))fail('请使用 .equ 名称, 整数');
          constants.set(parts[1],Number(parts[2]));
        }else if(parts[0]==='.image'){
          const n=constants.get(parts[1])??Number(parts[1]);
          if(image||parts.length!==2||!Number.isInteger(n)||n<4||n>16)fail('只允许一次 .image，边长 4～16');
          const bits=sample(n);
          image={size:n,bits};
          // Each adjacent pair of 16-bit rows occupies one little-endian word.
          for(let y=0;y<n;y+=2){
            let word=0;
            for(let j=0;j<2&&y+j<n;j++)
              for(let x=0;x<n;x++)word|=bits[(y+j)*n+x]<<(16*j+x);
            const lo=word<<20>>20;
            emit(['lui','x31',String((word-lo)>>>12)]);
            emit(['addi','x31','x31',String(lo)]);
            emit(['sw','x31',(y*2)+'(x0)']);
          }
        }else if(/^\d/.test(s)){
          for(const token of parts){
            if(!/^(0x[a-f0-9]+|\d+)$/.test(token))fail('无效机器码 '+token);
            emit(['.word',token]);
          }
        }else emit(parts);
      }
      if(!code.length)fail('请输入汇编或机器码');
      const words=code.map((parts,i)=>{
        line=lines[i];
        return encode(parts,i*4,labels,constants)>>>0;
      });
      return {words,lines,image};
    }catch(e){throw Error('第 '+line+' 行 · '+e.message)}
  }
  return {assemble};
})();
if(typeof module!=='undefined')module.exports=Assembler;
