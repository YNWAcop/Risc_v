// Bit i is column i. The outer frame is zero; a foreground pixel survives
// if any of its four neighbours is zero (positive binary Laplacian).
const Resolution = (() => {
  const source = `.equ N, 8             # 边长 4～16，修改后重新运行
.image N              # 原图采样，展开为 LUI / ADDI / SW
addi x1, x0, 0        # 输入地址，每行 2 字节
addi x2, x0, N
slli x2, x2, 1        # 结束地址 2 × N
addi x3, x0, 128      # 输出地址，每行 4 字节
addi x5, x0, 0        # 上一行
row:
lhu x4, 0(x1)         # 中心行
lhu x6, 2(x1)         # 下一行，末行中心为零
slli x7, x4, 1
srli x8, x4, 1
and x7, x7, x8        # 左右均为前景
and x7, x7, x5
and x7, x7, x6        # 四邻均为前景
xori x7, x7, -1
and x9, x4, x7        # 保留轮廓
sw x9, 0(x3)
addi x5, x4, 0
addi x3, x3, 4
addi x1, x1, 2
bne x1, x2, row
lui x12, 5
addi x12, x12, 512
addi x12, x12, N      # 结果标记 0x5200 + N`;

  // Sample one continuous heart at pixel centres, never enlarge an 8x8 bitmap.
  function sample(n){
    return Array.from({length:n*n},(_,i)=>{
      const col=i%n, row=Math.floor(i/n);
      if(!col||!row||col===n-1||row===n-1)return 0;
      const x=((col+0.5)/n-0.5)*2.6;
      const y=(0.55-(row+0.5)/n)*2.6;
      return Number((x*x+y*y-1)**3-x*x*y**3<=0);
    });
  }
  function unpack(r){
    const n=r.x12-0x5200;
    if(n<4||n>16)throw Error('请检查输出标记 x12 = 0x5200 + N');
    const bits=[];
    for(let y=0;y<n;y++){
      const address=128+y*4;
      const cell=r.memory.find(m=>m.address===address);
      if(!cell)throw Error('缺少输出行 DMEM['+address+']，请使用 v2 固件');
      for(let x=0;x<n;x++)bits.push(cell.value>>>x&1);
    }
    return bits;
  }
  return {source,sample,unpack};
})();
if(typeof module!=='undefined')module.exports=Resolution;
