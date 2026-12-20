// Browser-side teaching model of rv32_pipeline.v. No board code is imported or patched.
(function(root) {
  'use strict';
  const u = x => x >>> 0;
  function integer(x, lo, hi, label) {
    if (x == null || String(x).trim()==='' || !Number.isInteger(+x) || +x < lo || +x > hi)
      throw Error(label+' 需要 '+lo+' 至 '+hi+' 的整数');
    return +x;
  }
  const I=(k,s,d,f=0,op=19)=>u(k<<20|s<<15|f<<12|d<<7|op);
  const R=(s,t,d,f=0,sub=0)=>u(sub<<30|t<<20|s<<15|f<<12|d<<7|51);
  const S=(k,t)=>u(t<<20|2<<12|k<<7|35); // template offsets: 0,4,8
  const defaultPair = [{choice:5,a:3,b:4},{choice:6,a:15,b:4}];
  function pairProgram(pair) {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error('请选择两组运算');
    const program = [];
    const results = pair.map((operation, slot) => {
      const code = integer(operation.choice,2,13,'运算编号');
      const source = 1 + slot * 2, target = 12 + slot;
      if (code >= 12) {
        if (code === 12) program.push(I(1,0,source), u(source<<20 | source<<15 | 0x463));
        else program.push(0x0080006f);
        program.push(I(99,0,target), I(8,0,target));
        return 8;
      }
      const first = integer(operation.a,0,2047,'操作数 A');
      program.push(I(first,0,source));
      if (code === 11) {
        program.push(S(slot*4,source),I(slot*4,0,target,2,3));
        return first;
      }
      const second = integer(operation.b,0,[7,8].includes(code)?31:2047,'操作数 B');
      if (code !== 10) program.push(I(second,0,source+1));
      return emitAlu(program,code,first,second,source,target);
    });
    program.push(S(4,13));
    return [program, results[0], {4:results[1]}];
  }
  function emitAlu(program,code,a,b,source,target) {
    const funct = [7,6,6,0,0,1,5,2][code-2];
    program.push(code===10 ? I(b,source,target) : R(source,source+1,target,funct,+(code===6)));
    if (code===4) program.push(I(-1,target,target,4));
    return u([a&b,a|b,~(a|b),a+b,a-b,a<<b,a>>>b,+(a<b),a+b][code-2]);
  }
  function build({choice,a,b,words,pair=defaultPair}) {
    const n=integer(choice,1,16,'菜单编号');
    if(n===1) {
      if(!words || !words.length || words.length>64) throw Error('请输入 1 至 64 条机器码');
      return [Array.from(words,w=>integer(w,0,4294967295,'机器码')),null,{}];
    }
    if(n===12)return [[I(1,0,1),0x00108463,I(99,0,12),I(8,0,12)],8,{}];
    if(n===13)return [[0x0080006f,I(99,0,12),I(8,0,12),19],8,{}];
    if(n===14)return pairProgram(pair);
    if(n===15)return [[I(42,0,1),S(0,1),I(0,0,2,2,3),R(2,2,12)],84,{0:42}];
    if(n===16)return [[I(10,0,1),I(12,0,2),R(1,2,12,7),S(4,12)],8,{4:8}];
    a=integer(a,0,2047,'操作数 A');
    if(n===11)return [[I(a,0,1),S(0,1),I(0,0,12,2,3),19],a,{0:a}];
    b=integer(b,0,n===7||n===8?31:2047,'操作数 B');
    const p=[I(a,0,1),I(b,0,2),S(4,1),S(8,2)];
    const expected=emitAlu(p,n,a,b,1,12);
    p.push(S(0,12));
    return [p,expected,{0:expected,4:a,8:b}];
  }

  // Keep exactly the supported encoding subset. Unsupported words retire inertly.
  function unpack(w) {
    const op=w&127, f=w>>>12&7, h=w>>>25, r=w>>>7&31, s=w>>>15&31, t=w>>>20&31;
    let k=w>>20, name, args, rs=s, rt=t, rd=r;
    if(op===0x0b && f===0 && h===0){
      name='XLAP';
      args='x'+r+', x'+s+', x'+t;
    } else if(op===51||op===19){
      name=['ADD','SLL','SLT','SLTU','XOR','SRL','OR','AND'][f];
      if(h===32 && f===5) name='SRA';
      else if(h===32 && f===0 && op===51)name='SUB';
      else if(h && (op===51||f===1||f===5))name=null;
      if(op===19){
        rt=0;
        if(name)name=name==='ADD'?'ADDI':name==='SLTU'?'SLTIU':name+'I';
        if(f===1||f===5)k=t;
      }
      args='x'+r+', x'+s+', '+(op===51?'x'+t:k);
    } else if(op===3||op===35||op===103) {
      if(op===35){rd=0;k=(w>>25<<5)|r;name=['SB','SH','SW'][f];}
      else {rt=0;name=op===3?['LB','LH','LW',null,'LBU','LHU'][f]:f===0?'JALR':null;}
      args='x'+(op===35?t:r)+', '+k+'(x'+s+')';
    } else if(op===99){
      rd=0;k=(w>>31<<12)|((w&128)<<4)|((w>>>25&63)<<5)|(r&30);
      name=['BEQ','BNE',null,null,'BLT','BGE','BLTU','BGEU'][f];
      args='x'+s+', x'+t+', '+k;
    } else if(op===111||op===55||op===23) {
      rs=rt=0;
      if(op===111){
        k=(w>>31<<20)|(w&0xff000)|((w>>>20&1)<<11)|(w>>>20&2046);
        name='JAL';args='x'+r+', '+k;
      } else {
        k=w&0xfffff000;name=op===55?'LUI':'AUIPC';args='x'+r+', 0x'+(w>>>12).toString(16);
      }
    }
    if(!name)return {op:0,rd:0,rs:0,rt:0,f:0,k:0,text:'.word 0x'+u(w).toString(16).padStart(8,'0')};
    return {op,f,k,rd,rs,rt,text:name+' '+args};
  }
  function execute(e,a,b){
    const {op,f,k,pc}=e;
    if(op===0x0b)return Number((a&1)!==0 && (b&15)!==15);
    if(op===55)return u(k);
    if(op===23)return u(pc+k);
    if(op===111||op===103)return u(pc+4);
    if(op===3||op===35)return u(a+k);
    if(op===19)b=u(k);
    return u([e.text.startsWith('SUB')?a-b:a+b,a<<b,+( (a|0)<(b|0) ),+(a<b),a^b,
      e.text.startsWith('SRA')?a>>b:a>>>b,a|b,a&b][f]);
  }
  function load(word,address,f){
    const v=word>>>(8*(address&3));
    return u([v<<24>>24,v<<16>>16,word,0,v&255,v&65535][f]);
  }
  function run(options){
    const [words,expected,checks]=build(options);
    // Single-photo port: byte reads in a zero-padded 66×66 input and
    // sequential SB writes to a separate output buffer starting at 0x2000.
    const photo=options.photo;
    let input,pixels;
    if(photo){
      const {n,bits}=photo;
      if(!Number.isInteger(n)||n<8||n>64||bits.length!==n*n)throw Error('照片尺寸错误');
      input=new Uint8Array(66*66);
      for(let y=0;y<n;y++)input.set(bits.slice(y*n,(y+1)*n),67+y*66);
      pixels=[];
    }
    const instructions=words.map((w,i)=>({...unpack(w),pc:4*i}));
    const rf=Array(32).fill(0), mem=options.initialMemory?Array.from(options.initialMemory,u):Array(64).fill(0);
    // 兼容标准 64 字与 C 组 16/32/64 宽图仿真（66 / 258 / 1024 字）
    if(![64,66,258,1024].includes(mem.length))throw Error('初始 DMEM 长度不支持：'+mem.length);
    const stats={cycles:0,stalls:0,forwarded:0,redirects:0,retired:0}, frames=[];
    const bht=new Uint8Array(64).fill(1), btb=new Array(64);
    const predictor={enabled:!!options.predict,branches:0,misses:0,taken:0};
    let pc=0,d=null,e=null,m=null,w=null;
    // RTL retains the EX source IDs across bubbles. Ungated forward selectors
    // are sampled even on an invalid EX cycle, but do not increment the counter.
    let exA=0,exB=0,latchedD=null;
    for(;;){
      if(stats.cycles>=(photo?2000000:options.wide?90000:4096))throw Error('离线演示已达到周期上限，请检查跳转或循环。');
      const fetch=instructions[pc/4]||null;
      const stages=[fetch,d,e,m,w].map(x=>x?x.pc/4:null);
      const empty=stages.every(x=>x===null);
      const dep=x=>!!(d&&x?.rd&&(d.rs===x.rd||d.rt===x.rd));
      const early=d?.op===99||d?.op===103;
      const stall=+(!!((dep(e)&&(e.op===3||early))||(early&&dep(m)&&m.op===3)));
      const src=r=>r&&m?.rd===r&&m.op!==3?2:r&&w?.rd===r?1:0;
      const fwdA=src(exA),fwdB=src(exB);
      // A WB write is visible to ID on the same edge.
      if(w?.rd)rf[w.rd]=w.value;
      const read=r=>src(r)===2?m.value:rf[r];
      const a=d?read(d.rs):0,b=d?read(d.rt):0;
      const taken=[a===b,a!==b,false,false,(a|0)<(b|0),(a|0)>=(b|0),a<b,a>=b];
      // IF observes the table before ID trains it at this edge.
      const slot=pc>>>2;
      const predicted=!!(fetch && predictor.enabled && bht[slot]>=2 && btb[slot]!=null);
      const resolved=d?.op===99 && !stall;
      const actual=!!(resolved && taken[d.f]);
      const nextPC=predicted?btb[slot]:pc+4;
      const target=d?.op===103?u((a+d.k)&~1):d?u(d.pc+d.k):0;
      const correct=resolved && !actual ? d.pc+4 : target;
      const jump=+!!(d&&!stall&&(d.op===111||d.op===103||(resolved && d.nextPC!==correct)));
      if(resolved){
        const i=d.pc>>>2;
        predictor.branches++;
        predictor.taken+=+actual;
        predictor.misses+=+(actual!==d.predicted);
        bht[i]=Math.min(3,Math.max(0,bht[i]+(actual?1:-1)));
        btb[i]=target;
      }
      let write=null,readAddress=null;
      let nextW=m;
      if(photo && m?.op===3){
        if(m.f!==4 || m.value>=input.length)throw Error('照片读取须用有效地址的 LBU');
        readAddress=m.value;
        nextW={...m,value:input[m.value]};
      } else if(photo && m?.op===35){
        if(m.f!==0 || m.value!==0x2000+pixels.length || pixels.length>=photo.n**2)
          throw Error('照片输出须从 0x2000 连续执行 SB');
        write={address:m.value,value:m.store&255};
        pixels.push(write.value);
      } else if(m?.op===3){
        readAddress=m.value&(options.wide?0xfffffffc:252);
        nextW={...m,value:load(mem[readAddress>>>2],m.value,m.f)};
      } else if(m?.op===35){
        const address=m.value&252,i=address>>>2,shift=8*(m.value&3);
        const mask=m.f===2?-1:(m.f===1?65535:255)<<shift;
        if(!options.wide)mem[i]=u((mem[i]&~mask)|((m.store<<shift)&mask));
        write={address,value:options.wide?m.store:mem[i]};
      }
      const nextM=e?{...e,value:execute(e,read(e.rs),read(e.rt)),store:read(e.rt)}:null;
      stats.cycles++;stats.stalls+=stall;stats.redirects+=jump;stats.retired+=+!!w;
      if(e)stats.forwarded+=+(fwdA!==0)+(fwdB!==0);
      // Mirror the board's 32-cycle trace window for large photo programs.
      const frame={predicted,idPredicted:!!d?.predicted,actual,resolved,cycle:stats.cycles,stages,stall,fwdA,fwdB,jump,write,readAddress,
        registers:photo||options.wide?null:rf.slice(),dmem:photo||options.wide?null:mem.slice(),pc,wb:w?.rd?{rd:w.rd,value:w.value}:null};
      if(photo)frames[(stats.cycles-1)%32]=frame;
      else frames.push(frame);
      if(empty)break;
      w=nextW;m=nextM;e=stall?null:d;
      if(!stall){
        exA=latchedD?.rs||0;exB=latchedD?.rt||0;
        if(jump){pc=correct;d=null;}
        else {d=fetch?{...fetch,predicted,nextPC}:null;if(fetch){latchedD=fetch;pc=nextPC;}}
      }
    }
    if(photo){
      if(pixels.length!==photo.n**2 || rf[12]!==photo.n)throw Error('照片输出不完整或 x12 边长错误');
      frames.sort((a,b)=>a.cycle-b.cycle);
    }
    return {words,frames,stats,predictor,x12:rf[12],expected,registers:rf,pixels,
      memory:mem.map((value,i)=>({address:i*4,value,...(i*4 in checks?{expected:checks[i*4]}:{})}))};
  }
  root.Sim={run,defaultPair,program:options=>build(options)[0],decode:w=>unpack(w).text};
})(globalThis);
