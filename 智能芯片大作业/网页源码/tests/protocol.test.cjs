/* Run from demo_ui with node --test tests/protocol.test.cjs.
 * Synthetic serial bytes exercise the original ARM menu format, not silicon.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {Link, parse} = require('../protocol.js');

const menu='RISC-V demonstration menu\r\nSelect a number:\r\n';
function transcript(words=[0x00300093,0x00400113], raw=false) {
  return [
    'Loading '+words.length+' instructions ('+words.length*4+' bytes).',
    ...words.map((w,i)=>'  I'+(i+1)+' at IMEM byte address '+(4*i)+': '+w+' (0x'+w.toString(16).padStart(8,'0').toUpperCase()+')'),
    ...(raw ? ['x12 = 4294967295 (signed -1)'] : ['x12 = 7 (signed 7), expected 7: PASS','DMEM[0x00] = 7, expected 7: PASS']),
    'cycles = 44','stalls = 1','forwarded operands = 2','redirects = 1','retired instructions = 11',
    'First 2 CPU cycles (stage values are zero-based instruction indexes):',
    'cycle | IF ID EX MEM WB | stall fwdA fwdB jump',
    '    1 |  0  -  -  -  - |   0     0     0     0',
    '    2 |  1  0  -  -  - |   1     2     1     1',
    ...(raw ? ['Optional DMEM byte address to inspect (0..252, multiple of 4; -1 skip):'] :
      ['Input A DMEM[4] = 3, expected 3: PASS','Input B DMEM[8] = 4, expected 4: PASS']),
    ''
  ].join('\r\n');
}
test('parse the most recent run, preserve sparse stage values, unsigned words and independent total cycles',()=>{
  const data=transcript()+menu+transcript([0xffffffff,0],true)+'DMEM[0xFC] = 4294967295\r\n';
  const run=parse(data);
  assert.deepEqual(run.words,[4294967295,0]);
  assert.deepEqual(run.frames[1],{cycle:2,stages:[1,0,null,null,null],stall:1,fwdA:2,fwdB:1,jump:1});
  assert.deepEqual(run.stats,{cycles:44,stalls:1,forwarded:2,redirects:1,retired:11});
  assert.equal(run.x12,4294967295);
  assert.equal(run.expected,null);
  assert.deepEqual(run.memory,[{address:252,value:4294967295}]);
});
test('preserve reported mismatches, reject partial or corrupted frames and instructions',()=>{
  const t=transcript();
  const r=parse(t.replace('expected 7: PASS','expected 6: FAIL'));
  assert.equal(r.expected,6);
  assert.equal(r.x12,7);
  assert.deepEqual(r.memory,[{address:0,value:7,expected:7},{address:4,value:3,expected:3},{address:8,value:4,expected:4}]);
  for(const bad of ['',t.replace('First 2','First 3'),t.replace('    2 |','    4 |'),t.replace('I2 at','I3 at'),t.replace('0x00300093','0x00000000'),t.replace('stalls =','xxx ='),t+'PL rejected RUN.'])assert.throws(()=>parse(bad));
});
async function harness(t,reply,opts={}) {
  let source,closed=false;
  const writes=[];
  const emit=str=>{
    const data=new TextEncoder().encode(str);
    // Break CR/LF pairs, instruction records and integer fields across reads.
    for(let i=0;i<data.length;i+=7)source.enqueue(data.slice(i,i+7));
  };
  const port={
    async open(config){
      assert.equal(config.baudRate,115200);
      assert.equal(config.parity,'none');
      this.readable=new ReadableStream({start(c){source=c}});
      this.writable=new WritableStream({write(bytes){
        const s=new TextDecoder().decode(bytes);
        assert.match(s,/^-?\d+\n$/);
        writes.push(s.trim());
        reply(writes,emit);
      }});
    },
    async close(){closed=true}
  };
  const prev=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serial:{requestPort:async()=>port}}});
  const link=new Link({timeout:500,...opts});
  t.after(async()=>{
    await link.close();
    if(prev)Object.defineProperty(globalThis,'navigator',prev);
    else delete globalThis.navigator;
    assert.ok(closed);
  });
  await link.connect();
  return {link,writes,unplug:()=>source.close()};
}
test('Web Serial mock, fragmented menu and two operands, then exit',async t=>{
  let log='';
  const {link,writes}=await harness(t,(w,emit)=>{
    if(w.length===1)emit(menu+'First operand (0..2047):\r\n');
    if(w.length===2)emit('Received 3.\r\nSecond operand (0..2047):\r\n');
    if(w.length===3)emit('Received 4.\r\n'+transcript()+menu);
  },{onLog:s=>log+=s});
  const run=await link.run({choice:5,a:3,b:4});
  assert.deepEqual(run,parse(log));
  assert.equal(await link.run({choice:0}),null);
  assert.deepEqual(writes,['5','3','4','0']);
});
test('raw 64-word upload, optional final address, no writes before matching prompts',async t=>{
  const words=Array.from({length:64},(_,i)=>0xffffffff-i);
  const {link,writes}=await harness(t,(w,emit)=>{
    if(w.length===1)emit('How many machine-code instructions (1..64):\r\n');
    else if(w.length<=65)emit('Instruction '+(w.length-1)+', unsigned decimal (0..4294967295):\r\n');
    else if(w.length===66)emit(transcript(words,true));
    else emit('DMEM[0xFC] = 8\r\n'+menu);
  });
  const r=await link.run({choice:1,words,address:252});
  assert.deepEqual(writes,['1','64',...words.map(String),'252']);
  assert.deepEqual(r.words,words);
  assert.equal(r.memory[0].value,8);
});
test('invalid inputs fail locally before any serial writes',async t=>{
  const {link,writes}=await harness(t,()=>{});
  for(const args of [{choice:17},{choice:2,a:2048,b:0},{choice:7,a:1,b:32},{choice:1,words:[]},{choice:1,words:[0x100000000]},{choice:1,words:[0],address:3}])await assert.rejects(link.run(args));
  assert.deepEqual(writes,[]);
});
test('board rejection, timeouts and unplug reject pending operations',async t=>{
  let reason;
  const {link,unplug}=await harness(t,(w,emit)=>{if(w.length===1)emit('PL rejected LOAD.\r\n')},{timeout:55,onDisconnect:s=>reason=s});
  await assert.rejects(link.run({choice:14}),/rejected/);
  await assert.rejects(link.run({choice:14}),/超时/);
  const op=link.run({choice:15});
  await assert.rejects(link.run({choice:14}),/未结束/);
  unplug();
  await assert.rejects(op,/断开/);
  assert.equal(link.connected,false);
  await new Promise(r=>setTimeout(r,0));
  assert.match(reason,/断开/);
});
