'use strict';
// Exercise exactly the instruction words the web page sends via the P packet.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Binary=require('../web/photo/binary');
const Pixels=require('../web/shared/pixels');
const {assemble}=require('../web/image_studio/assembler');
require('../web/shared/sim');
const cat=Uint8Array.from(fs.readFileSync('tests/cat64.hex','utf8').trim().split(/\s+/),v=>parseInt(v,16));

function stencil(bits,n){
  const at=(x,y)=>x<0||x>=n||y<0||y>=n?0:bits[y*n+x];
  return bits.map((c,i)=>{
    const x=i%n,y=Math.floor(i/n);
    return +(4*c-at(x,y-1)-at(x,y+1)-at(x-1,y)-at(x+1,y)>0);
  });
}

async function test(){
  const vectors=[];
  let count=0;
  for(const n of [16,32,64]){
    for(const sample of ['photo','heart','black','dot','square','pet','solid','corners']){
      const base=sample==='solid'?new Uint8Array(4096):cat.slice();
      if(sample==='corners'){
        base.fill(255);
        base[0]=base[63]=base[4032]=base[4095]=0;
      }
      const type=['solid','corners'].includes(sample)?'photo':sample;
      for(const mode of ['rv32i','xlap']){
        const p=Binary.compile(type,base,mode,n);
        const {bits,words}=p;
        const xlap=mode==='xlap';
        const expected=stencil(bits,n);
        assert.deepEqual(Pixels.reference(bits,n),expected);
        assert.equal(words.length,xlap?26:25);
        assert.equal(words[0],(n<<20)|0x613);
        assert.deepEqual(assemble(words.map(Sim.decode).join('\n')).words,words);
        const wire=Binary.photoBytes(p);
        assert.equal(wire.length,4096);
        const idx=i=>Math.floor((2*i+1)*32/n);
        bits.forEach((bit,i)=>{
          const j=idx(Math.floor(i/n))*64+idx(i%n);
          assert.equal(wire[j],bit);
          if(type==='photo')assert.equal(bit,+(base[j]<128));
        });
        if(sample==='solid')assert.equal(expected.reduce((a,b)=>a+b),4*n-4);
        if(sample==='dot')assert.equal(expected.reduce((a,b)=>a+b),1);
        if(n===64&&sample==='corners')assert.equal(expected.reduce((a,b)=>a+b),4);
        for(const predict of [false,true]){
          const r=await Binary.readback(p,predict,true);
          assert.equal(r.x12,n);
          assert.equal(r.writes,n*n);
          assert.equal(r.branches,n*(n+1));
          assert.equal(r.misses,predict?n+3:n*n-1);
          assert.deepEqual(r.pixels,expected.map(bit=>bit*255));
          assert.equal(r.frames.length,32);
          assert.ok(r.frames.every((f,i)=>f.cycle===r.cycles-31+i));
          if(sample==='photo'||sample==='solid'){
            // The RTL testbench constructs its own input, padding and oracle.
            vectors.push([n,+xlap,+predict,+(sample==='solid'),words.length,r.cycles,
              r.retired,r.stalls,r.forwarded,r.misses,...words,...Array(64-words.length).fill(19)]);
          }
          count++;
        }
      }
    }
  }
  const cutoff=Uint8Array.from({length:4096},(_,i)=>127+(i%2));
  assert.deepEqual(Binary.compile('photo',cutoff,'xlap',64).bits.slice(0,4),[1,0,1,0]);
  assert.ok(Binary.compile('photo',cutoff,'xlap',64,129).bits.every(Boolean));
  assert.throws(()=>Binary.compile('photo',cat,'xlap',128));
  assert.throws(()=>Binary.compile('photo',cat,'xlap',64,-1));
  if(process.argv.includes('--fixtures')){
    const hex=[vectors.length,...vectors.flat()].map(w=>w.toString(16).padStart(8,'0'));
    fs.writeFileSync('.photo-test/xlap-photo.hex',hex.join('\n')+'\n');
  }
  console.log('PHOTO XLAP PASS',count,'programs,',vectors.length,'RTL vectors');
}
test().catch(e=>{console.error(e);process.exitCode=1});
