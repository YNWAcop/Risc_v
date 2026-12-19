const assert = require('node:assert/strict');
require('../sim.js');
const cases = [];
for (let choice=2;choice<=16;choice++){
  const sample={choice,a:73,b:7};
  cases.push(sample);
  for(const [a,b] of [[0,0],[73,7],[3,4],[2047,[7,8].includes(choice)?31:2047]]){
    const r=Sim.run({choice,a,b});
    assert.equal(r.x12,r.expected);
    for(const cell of r.memory)if('expected' in cell)assert.equal(cell.value,cell.expected);
    assert.equal(r.stats.cycles,r.frames.length);
    assert.ok(r.frames.at(-1).stages.every(x=>x===null));
    assert.equal(r.registers[0],0);
  }
}
const demo=Sim.run({choice:15});
assert.deepEqual(demo.stats,{cycles:10,stalls:1,forwarded:3,redirects:0,retired:4});
assert.deepEqual(demo.frames.find(f=>f.write).write,{address:0,value:42});
assert.equal(Sim.run({choice:14}).memory[1].value,11);
for (let first=2;first<=13;first++) {
  for (let second=2;second<=13;second++) {
    const pair=[{choice:first,a:17,b:3},{choice:second,a:12,b:5}];
    cases.push({choice:14,pair});
    const result=Sim.run({choice:14,pair});
    assert.equal(result.x12,Sim.run(pair[0]).expected);
    assert.equal(result.memory[1].value,Sim.run(pair[1]).expected);
  }
}
assert.equal(Sim.run({choice:12}).stats.redirects,1);
assert.throws(()=>Sim.run({choice:1,words:[0x6f]}),/4096/);
assert.throws(()=>Sim.run({choice:1,words:[]}));
assert.throws(()=>Sim.run({choice:7,a:1,b:32}));
assert.equal(Sim.run({choice:1,words:[0x2603],initialMemory:Array(64).fill(9)}).x12,9);
cases.push(...[
 [0xfff00093,0x001000a3,0x00104603,0x00100603], // SB, LBU, LB
 [0x00000097,0x00c08093,0x000082e7,0x00028613], // AUIPC, JALR, link
 [0x00300093,0xfff08093,0xfe009ee3,0x00108613], // backwards BNE
 [0xffffffff,0x800000b7,0x41f0d613,0x00101123,0x00205603],
 [0x00002083,0x00008463,0x06300613,0x00800613],
 Array(64).fill(0x00160613)
].map(words=>({choice:1,words})));
console.log('Offline menu and validation tests passed.');
module.exports=cases;
