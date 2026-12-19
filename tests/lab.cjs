const fs=require('fs');
require('../web/shared/sim.js');
const cases=Array.from({length:15},(_,i)=>({choice:i+2,a:10,b:3}));
cases.push({choice:1,words:require('../web/image_studio/assembler.js').assemble(
 'addi x1,x0,10\naddi x2,x0,3\nadd x12,x1,x2\nsub x13,x1,x2\nsw x12,0(x0)\nsw x13,252(x0)').words});
const values=[];
for(const options of cases){
 const r=Sim.run(options);
 const {cycles,stalls,forwarded,redirects,retired}=r.stats;
 const words=r.words.concat(Array(16-r.words.length).fill(19));
 values.push(options.choice,r.words.length,r.x12,cycles,stalls,forwarded,redirects,retired,...words,...r.memory.slice(0,64).map(m=>m.value));
}
fs.writeFileSync('.photo-test/lab.hex',values.map(v=>(v>>>0).toString(16)).join('\n'));
