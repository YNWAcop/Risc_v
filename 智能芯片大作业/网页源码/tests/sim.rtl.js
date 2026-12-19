// Optional Windows differential test. Requires Node and Vivado XSim.
// node tests/sim.rtl.js [RTL directory] [Vivado bin] [ASCII scratch parent]
const cases=require('./sim.test.js');
const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict');
const [rtl='F:/RISC_V/project_2/project_1.srcs/sources_1/imports/rtl',bin='F:/FPGA/Downloads/2025.2/Vivado/bin',tmp=require('node:os').tmpdir()]=process.argv.slice(2);
const dir=fs.mkdtempSync(p.join(tmp,'rvcheck-'));
console.log('Scratch:',dir);
const load=fs.readFileSync(p.join(rtl,'riscvsingle_dynamic_load.v'),'utf8');
const mem=load.match(/module dmem\s*\([\s\S]*?endmodule/)[0];
fs.copyFileSync(p.join(rtl,'rv32_pipeline.v'),p.join(dir,'core.v'));
const runs=cases.map(Sim.run);
let tb=`${mem}
module tb;
reg clk=0,reset=0,run=0; reg [31:0] bytes; reg [31:0] rom[0:63];
wire [31:0] pc,addr,wd,rd,x12,cycles,stalls,fw,red,ret;
wire [3:0] be;wire we,done;
integer i,k,idx;
rv32_pipeline dut(.clk(clk),.reset(reset),.run(run),.program_bytes(bytes),.pc(pc),.instruction(rom[pc[7:2]]),
 .data_address(addr),.store_data(wd),.byte_enable(be),.mem_write(we),.load_data(rd),.result_x12(x12),
 .done(done),.cycle_count(cycles),.stall_count(stalls),.forward_count(fw),.redirect_count(red),.retired_count(ret),.trace_read_addr(5'd0));
dmem mem(.clk(clk),.we(we),.a(addr),.wd(wd),.rd(rd),.be(be),.peek_word_addr(6'd0));
task play;begin
 reset=1;run=0;#2;for(i=0;i<64;i=i+1)mem.RAM[i]=0;
 reset=0;run=1;k=0;
 while(!done&&k<500)begin
  #4;
  $display("FRAME %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d",idx,
    dut.dbg_valid[4]?{26'd0,dut.dbg_if}:99,dut.d_valid?{26'd0,dut.dbg_id}:99,dut.e_valid?{26'd0,dut.dbg_ex}:99,
    dut.m_valid?{26'd0,dut.dbg_mem}:99,dut.w_valid?{26'd0,dut.dbg_wb}:99,dut.stall,dut.forward_a,dut.forward_b,dut.redirect);
  clk=1;#4;clk=0;k=k+1;
  for(i=0;i<32;i=i+1)$display("RF %0d %0d %0d %0d",idx,k,i,dut.rf[i]);
  for(i=0;i<64;i=i+1)$display("RAM %0d %0d %0d %0d",idx,k,i,mem.RAM[i]);
 end
 $display("RESULT %0d %0d %0d %0d %0d %0d %0d",idx,x12,cycles,stalls,fw,red,ret);
end endtask
initial begin
`;
runs.forEach(({words},idx)=>{
  tb+='idx='+idx+';bytes='+words.length*4+';\n';
  words.forEach((w,i)=>tb+='rom['+i+"]=32'h"+w.toString(16)+';\n');
  tb+='play;\n';
});
fs.writeFileSync(p.join(dir,'tb.v'),tb+'$finish;end endmodule\n');
function exec(tool,args){
 const path=p.join(bin,tool+'.bat');
 return cp.execSync('"'+path+'" '+args,{cwd:dir,encoding:'utf8',maxBuffer:32e6,windowsHide:true});
}
exec('xvlog','core.v tb.v');exec('xelab','tb -s checksnap');
const log=exec('xsim','checksnap -runall');
let count=0,frames=0,cells=0;
const pos=runs.map(()=>0);
for(const line of log.split(/\r?\n/)){
 const [type,...rest]=line.trim().split(/\s+/);
 if(!['FRAME','RF','RAM','RESULT'].includes(type))continue;
 const [id,...v]=rest.map(Number),r=runs[id],s=r.stats;
 if(type==='FRAME'){
   const f=r.frames[pos[id]++];
   assert.deepEqual(v,[...f.stages.map(x=>x??99),f.stall,f.fwdA,f.fwdB,f.jump],line);frames++;
 }else if(type==='RESULT'){
   assert.deepEqual(v,[r.x12,s.cycles,s.stalls,s.forwarded,s.redirects,s.retired],line);
   assert.equal(pos[id],r.frames.length);count++;
 }else{
   assert.equal(v[2],r.frames[v[0]-1][type==='RF'?'registers':'dmem'][v[1]],line);cells++;
 }
}
assert.equal(count,runs.length);assert.equal(cells,frames*96);
console.log('XSim matched',count,'programs,',frames,'cycles,',cells,'register/memory values.');
