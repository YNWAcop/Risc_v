// node tests/xlap.cjs [--fixtures] -- also feed identical programs to tb_photo.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
require('../web/shared/sim');
const Pixels = require('../web/shared/pixels');
const {assemble} = require('../web/image_studio/assembler');
const asm = source => assemble(source).words;
const tests = [];
const pack = bits => bits.reduce((n, b) => ((n<<1)|b)>>>0, 0);
function check(name,words,x12,high,hits,predict=false,stalls){
  const r=Sim.run({choice:1,words,predict});
  assert.equal(r.x12,x12,name);
  assert.equal(r.memory[20].value,high,name);
  if(stalls!==undefined)assert.equal(r.stats.stalls,stalls,name);
  const {cycles,retired,forwarded,redirects}=r.stats;
  tests.push([words.length,+predict,x12,high,hits,cycles,retired,r.stats.stalls,forwarded,
              redirects,...words,...Array(64-words.length).fill(19)]);
  return r;
}

assert.deepEqual(asm('XLAP x9,x4,x5\nxlap x12,x4,x5'),[0x0052048b,0x0052060b]);
assert.equal(Sim.decode(0x0052060b),'XLAP x12, x4, x5');
assert.throws(()=>asm('xlap x32,x0,x1'));
assert.throws(()=>asm('xlap x1,x2'));
for(const n of [14,15]){
  const v=Number(n===14);
  check('probe '+n,[0x00100213,(n<<20)|0x293,0x0052060b,0x04c02823],v,v,1,false,0);
}
for(let c=0;c<2;c++)for(let n=0;n<16;n++){
  const v=Number(4*c-(n&1)-(n>>1&1)-(n>>2&1)-(n>>3&1)>0);
  check('upper bits',asm(`li x4,${c+2}\nli x5,${n+16}\nxlap x12,x4,x5\nsw x12,80(x0)`),v,v,1);
}
const setup='li x4,1\nli x5,14\n';
check('load center → ALU',asm(setup+'sw x4,0(x0)\nlw x6,0(x0)\nxlap x9,x6,x5\naddi x12,x9,6'),7,0,1,false,1);
check('load neighbors',asm('li x4,1\nli x5,15\nsw x5,0(x0)\nlw x6,0(x0)\nxlap x12,x4,x6'),0,0,1,false,1);
check('branch + flush',asm(setup+'xlap x9,x4,x5\nbne x9,x0,ok\nxlap x12,x4,x5\nok: addi x12,x12,3'),3,0,1,false,1);
check('zero register',asm(setup+'xlap x0,x4,x5\naddi x12,x0,4'),4,0,1,false,0);
check('inert funct3/funct7',asm(setup+'li x12,7\n0x0052160b\n0x0252060b'),7,0,0,false,0);
assert.match(Sim.decode(0x0052160b),/^\.word/);
assert.match(Sim.decode(0x0252060b),/^\.word/);

// Independent signed stencil. Out-of-image samples are zero.
function reference(bits){
  function at(x,y){return x<0||x>7||y<0||y>7?0:bits[8*y+x]}
  return bits.map((v,i)=>{
    const x=i%8,y=i>>3;
    return Number(4*v-at(x,y-1)-at(x,y+1)-at(x-1,y)-at(x+1,y)>0);
  });
}
const cases={
  heart:Pixels.heart,
  black:Array(64).fill(0),
  dot:Array.from({length:64},(_,i)=>+(i===27)),
  square:Array.from({length:64},(_,i)=>+(i%8>=2&&i%8<=5&&i>=16&&i<48)),
  pet:['00000000','01000010','01100110','01111110','01011010','01111110','00111100','00000000'].join('').split('').map(Number)
};
for(const [name,bits] of Object.entries(cases)){
  const expected=reference(bits);
  const hi=pack(expected.slice(0,32)),lo=pack(expected.slice(32));
  if(name==='heart')assert.deepEqual([hi,lo],[2382402,1109661696]);
  if(name==='square')assert.equal(expected.reduce((a,b)=>a+b),12);
  for(const predict of [false,true])for(const mode of ['rv32i','xlap']){
    const {words,loop}=Pixels.compile(bits,mode),x=mode==='xlap';
    assert.ok(words.length<=64);
    assert.deepEqual(asm(words.map(Sim.decode).join('\n')),words);
    assert.equal(Sim.decode(words.at(-2)), 'BNE x2, x3, '+(loop-words.length+2)*4);
    const r=check(name,words,lo,hi,x?64:0,predict,64);
    if(name==='heart'){
      assert.equal(words.length,x?54:53);
      assert.equal(loop,34);
      if(x)assert.equal(words[45],0x0052048b);
      assert.equal(r.stats.retired,x?1251:1187);
      assert.equal(r.stats.cycles,(x?1383:1319)-(predict?61:0));
    }
  }
}
assert.throws(()=>Pixels.compile(Array(64).fill(255),'xlap'));
if(process.argv.includes('--fixtures')){
  const hex=[tests.length,...tests.flat()].map(n=>n.toString(16).padStart(8,'0'));
  fs.writeFileSync('.photo-test/xlap.hex',hex.join('\n')+'\n');
}
console.log('XLAP PASS',tests.length,'cases including 5 masks × 2 algorithms × 2 predictors');
