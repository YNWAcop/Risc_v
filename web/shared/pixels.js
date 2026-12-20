// One byte per pixel, with a black frame. x13:x12 is the 64-bit output.
const Pixels = (() => {
  const heart = ['00000000','00100100','01111110','01111110',
                 '01111110','00111100','00011000','00000000'].join('').split('').map(Number);
  function compile(bits, mode='rv32i') {
    if(!['rv32i','xlap'].includes(mode))throw Error('未知的二值轮廓算法');
    if(bits.length!==64 || !Array.from(bits).every(v=>v===0||v===1))
      throw Error('请输入 8×8 的 0 / 1 像素');
    const words = [], notes = [];
    function emit(word, note) {
      words.push(word >>> 0);
      notes.push(note);
    }
    function imm(rd, rs, k, note, f=0, op=19) {
      emit(k<<20 | rs<<15 | f<<12 | rd<<7 | op, note);
    }
    function reg(rd, a, b, f, note, sub=false) {
      emit(Number(sub)<<30 | b<<20 | a<<15 | f<<12 | rd<<7 | 51, note);
    }
    function store(rs, addr, note) {
      emit((addr>>5)<<25 | rs<<20 | 2<<12 | (addr&31)<<7 | 35, note);
    }
    // Store repeated four-pixel groups with one constant load.
    const groups = new Map([[0,[0,4,72,76]]]);
    for(let i=0; i<64; i+=4) {
      const value=bits.slice(i,i+4).reduce((n,bit,j)=>n+(bit<<(8*j)),0);
      if(!groups.has(value)) groups.set(value,[]);
      groups.get(value).push(i+8);
    }
    for(const [v,addresses] of groups) {
      if(v>>>12) emit((v&0xfffff000) | 1<<7 | 55,'装入像素高位');
      if(v&4095) imm(1,v>>>12?1:0,v&4095,'装入像素低位');
      for(const a of addresses) store(v?1:0,a,a<8||a>=72?'上下补零':'写入四个像素');
    }
    imm(2,0,8,'第一像素地址');
    imm(3,0,72,'结束地址');
    imm(12,0,0,'清零低 32 位');
    imm(13,0,0,'清零高 32 位');
    const loop=words.length;
    [0,-8,8,-1,1].forEach((offset,i)=>imm(4+i,2,offset,'读取'+['中心','上','下','左','右'][i],4,3));
    if(mode==='xlap'){
      // x5[3:0] = {right, left, down, up}. x6..8 reload on every iteration.
      for(let j=6;j<=8;j++) imm(j,j,j-5,'邻点移位',1);
      for(let j=6;j<=8;j++) reg(5,5,j,6,'打包四邻域');
      emit(5<<20 | 4<<15 | 9<<7 | 0x0b,'XLAP 二值内轮廓');
    }else{
      imm(4,4,2,'中心乘 4',1);
      for(let j=5;j<=8;j++) reg(4,4,j,0,'减去邻点',true);
      reg(9,0,4,2,'有符号判断响应 > 0');
    }
    imm(10,12,31,'提出进位',5);
    imm(13,13,1,'高位左移',1);
    reg(13,13,10,6,'合并进位');
    imm(12,12,1,'低位左移',1);
    reg(12,12,9,6,'写入当前轮廓位');
    imm(2,2,1,'移动一个像素');
    const k=(loop-words.length)*4;
    emit((k&4096)<<19 | (k&2016)<<20 | 3<<20 | 2<<15 | 1<<12 |
         (k&30)<<7 | (k&2048)>>4 | 99,'未满 64 个像素则回到循环');
    store(13,80,'保存上半图供 PS 查询');
    if(words.length>64) throw Error('超过 IMEM 容量');
    return {choice:1,words,address:80,notes,loop,mode,bits:Array.from(bits)};
  }
  function reference(bits,n=8) {
    // Samples outside the square are zero, including at row boundaries.
    return bits.map((v,i)=>Number(v && (i%n===0 || i%n===n-1 ||
      !bits[i-n] || !bits[i+n] || !bits[i-1] || !bits[i+1])));
  }
  return {heart,compile,reference};
})();
if(typeof module!=='undefined') module.exports=Pixels;
