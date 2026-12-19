// Run with node tests/program.cjs
const assert=require('node:assert/strict');
require('../web/shared/sim');
const board=require('../web/image_studio/protocol');
const pixels=require('../web/shared/pixels');
const {assemble}=require('../web/image_studio/assembler');
const resolution=require('../web/image_studio/resolution');

for(const predict of [false,true]){
  const heart=Sim.run({...pixels.compile(pixels.heart),predict});
  assert.equal(heart.stats.cycles,predict?1258:1319);
  assert.equal(heart.predictor.misses,predict?2:63);
  assert.equal(heart.x12,1109661696);
  assert.equal(heart.memory[20].value,2382402);
  for(let n=4;n<=16;n++){
    const code=resolution.source.replace('N, 8','N, '+n);
    const a=assemble(code,resolution.sample);
    const expanded=a.words.map(Sim.decode).join('\n');
    assert.deepEqual(assemble(expanded).words,a.words);
    const r=Sim.run({choice:1,words:a.words,predict});
    const input=a.image.bits;
    const expected=input.map((v,i)=>Number(4*v-input[i-1]-input[i+1]-input[i-n]-input[i+n]>0));
    assert.deepEqual(resolution.unpack(r),expected);
    assert.equal(r.predictor.branches,n);
  }
}
const mixed=assemble('addi x1,x0,3\n4194579\nadd x12,x1,x2');
assert.equal(Sim.run({choice:1,...mixed}).x12,7);
assert.throws(()=>assemble('addi x32,x0,1'));
assert.throws(()=>assemble('bne x1,x0,missing'));
assert.throws(()=>assemble('.image 17',resolution.sample));
const sample=board.parse([
  'Loading 1 instructions (4 bytes).','I1 at IMEM byte address 0: 19 (0x00000013)',
  'x12 = 0 (signed 0)','cycles = 6','stalls = 0','forwarded operands = 0',
  'redirects = 0','retired instructions = 1','Predictor 1 0 0 0','Trace offset = 5',
  'First 1 CPU cycles','BP 1 0','1 | - - - - - | 0 0 0 0'
].join('\n'));
assert.equal(sample.frames[0].cycle,6);
assert.equal(sample.predictor.enabled,true);
console.log('PASS: static/dynamic prediction, all sizes, assembly, trace offset');
