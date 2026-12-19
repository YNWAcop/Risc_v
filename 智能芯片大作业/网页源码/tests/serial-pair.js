const assert = require('node:assert/strict');
require('../sim.js');
const {Link} = require('../protocol.js');

async function check() {
  const link = new Link({timeout:1000});
  const sent = [];
  link.port = {};
  link.writer = {write:async bytes => sent.push(new TextDecoder().decode(bytes))};
  for (let first=2; first<=13; first++) {
    for (let second=2; second<=13; second++) {
      const pair = [{choice:first,a:3,b:4},{choice:second,a:15,b:4}];
      const job = link.run({choice:14,pair});
      assert.equal(sent.shift(),'14\r\n');
      for (const [slot,operation] of pair.entries()) {
        link.line((slot ? 'Second' : 'First')+' operation (2..13):');
        assert.equal(sent.shift(),operation.choice+'\r\n');
        if (operation.choice<=11) {
          link.line('First operand (0..2047):');
          assert.equal(sent.shift(),operation.a+'\r\n');
        }
        if (operation.choice<=10) {
          link.line('Second operand (0..2047):');
          assert.equal(sent.shift(),operation.b+'\r\n');
        }
      }
      assert.equal(sent.length,0);
      const result=Sim.run({choice:14,pair});
      const {words,frames,stats,x12}=result;
      link.line(`Loading ${words.length} instructions (${words.length*4} bytes).`);
      words.forEach((word,index)=>link.line(`I${index+1} at IMEM byte address ${index*4}: ${word} (0x${word.toString(16)})`));
      link.line(`x12 = ${x12} (signed ${x12|0}), expected ${x12}: PASS`);
      link.line(`DMEM[0x04] = ${result.memory[1].value}, expected ${result.memory[1].value}: PASS`);
      for (const [index,name] of ['cycles','stalls','forwarded operands','redirects','retired instructions'].entries()) {
        link.line(`${name} = ${Object.values(stats)[index]}`);
      }
      link.line(`First ${frames.length} CPU cycles`);
      for (const frame of frames) {
        const stages=frame.stages.map(stage=>stage??'-').join(' ');
        link.line(`${frame.cycle} | ${stages} | ${frame.stall} ${frame.fwdA} ${frame.fwdB} ${frame.jump}`);
      }
      link.line('Select a number:');
      const parsed=await job;
      assert.deepEqual(parsed.stats,stats);
      assert.deepEqual(parsed.words,words);
      assert.equal(parsed.memory[0].value,result.memory[1].value);
      assert.equal(parsed.x12,x12);
    }
  }
  console.log('144 paired menu handshakes passed');
}
check().catch(error=>{console.error(error);process.exitCode=1});
