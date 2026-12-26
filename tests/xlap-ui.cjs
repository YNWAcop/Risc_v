// From the repository root: node tests/xlap-ui.cjs (Playwright + Edge).
// Isolated preview server: no serial device is opened.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {chromium} = require('playwright');
const server = spawn('python',['-u','-c',`
import sys
sys.path.insert(0,'board/photo')
import bridge
with bridge.http.server.ThreadingHTTPServer(('127.0.0.1',0),bridge.Handler) as s:
    bridge.HOST='127.0.0.1:'+str(s.server_port)
    print('http://'+bridge.HOST,flush=True)
    s.serve_forever()
`],{stdio:['ignore','pipe','inherit']});
(async()=>{
  const [url]=await once(server.stdout,'data');
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
  try {
    const page=await browser.newPage({viewport:{width:1366,height:900}});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let context=page;const el=id=>context.locator('#'+id);
    const value=id=>el(id).textContent();
    const select=(id,v)=>el(id).selectOption(v);
    context=page;await page.goto(String(url).trim());
    await page.waitForFunction(()=>document.querySelector('#planned').textContent.includes('XLAP'));
    assert.equal(await el('mode').inputValue(),'binary');
    assert.equal(await el('algorithm').inputValue(),'xlap');
    assert.equal(await el('predict').inputValue(),'1');
    await select('mode','asm');
    const original=await el('asm').inputValue();
    await select('mode','binary');
    assert.equal(await el('predict').inputValue(),'1');
    assert.equal(await el('run').isDisabled(),true);
    await select('binarySize','8');
    for (const sample of ['heart','dot','square','black','pet','photo']){
      await select('mask',sample);
      await select('binarySize','8');
      for(const algorithm of ['rv32i','xlap']){
        await select('algorithm',algorithm);
        assert.equal((await el('asm').inputValue()).includes('XLAP'),algorithm==='xlap');
        for(const pred of ['0','1']){
          await select('predict',pred);
          await el('simulate').click();
          assert.match(await value('check'),/离线模拟 · 64\/64/);
          if(sample==='heart'){
            assert.match(await value('readback'),/1109661696.*2382402/);
            assert.equal(+(await value('cycles')),(algorithm==='xlap'?1383:1319)-61*Number(pred));
          }
        }
        assert.match(await value('compare'),/输出一致/);
      }
    }
    await select('mask','heart');
    await select('predict','0');
    await select('algorithm','rv32i');
    await el('simulate').click();
    await select('algorithm','xlap');
    await el('simulate').click();
    assert.match(await value('binaryCompare'),/1319.*1383.*64\/64/);
    if(process.env.XLAP_SCREEN)await page.screenshot({path:process.env.XLAP_SCREEN,fullPage:true});
    const download=once(page,'download');
    await el('save').click();
    assert.match((await download)[0].suggestedFilename(),/8x8\.png/);
    await select('mode','general');
    const probe='0x00100213\n0x00e00293\n0x0052060b\n0x04c02823';
    await el('asm').fill(probe);
    await el('simulate').click();
    await el('address').fill('80');await el('address').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#memValue').textContent.endsWith('00000001'));
    await select('mode','asm');
    assert.equal(await el('asm').inputValue(),original);
    await select('mode','general');
    assert.equal(await el('asm').inputValue(),probe);
    await select('mode','binary');
    await select('mask','heart');
    await select('algorithm','xlap');
    await select('predict','0');
    assert.equal(await el('asm').isEditable(),true);
    const heart=await el('asm').inputValue();
    await el('asm').fill(heart.replace('XLAP x9, x4, x5','ADDI x9, x0, 0'));
    await el('simulate').click();
    assert.match(await value('readback'),/x12 = 0.*DMEM\[80\] = 0/);
    await el('reset').click();
    await select('binarySize','16');
    const source=await el('asm').inputValue();
    await el('asm').fill(source.replace('N, 16','N, 32')+'\nNOP');
    assert.equal(await el('binarySize').inputValue(),'32');
    await el('simulate').click();
    assert.match(await value('check'),/1024\/1024/);
    await select('binarySize','16');
    assert.equal(await el('asm').inputValue(),source);
    await select('binarySize','32');
    assert.match(await el('asm').inputValue(),/NOP$/);
    await el('asm').fill('invalid x3');
    assert.equal(await el('simulate').isDisabled(),true);
    await el('reset').click();
    await el('asm').fill(await value('words'));
    await el('simulate').click();
    assert.match(await value('check'),/1024\/1024/);
    await el('reset').click();
    await select('binarySize','8');
    // Test only browser transport and revision matching using explicit mock replies.
    const calls=[];
    let old=true;
    await page.route('**/state',route=>route.fulfill({json:{manual:0}}));
    await page.route('**/execute',route=>{
      const {words,predict}=route.request().postDataJSON();
      calls.push(words.length);
      const tiny=words.length===4;
      return route.fulfill({json:{status:65+predict*32,x12:tiny?+!old:1109661696,
        cycles:tiny?9:1383,stalls:64,rev:calls.length,retired:1251,branches:64,misses:63,
        trace:Array(32).fill(0)}});
    });
    await page.route('**/memory',route=>{
      const {rev,address}=route.request().postDataJSON();
      if(address!==80||rev!==calls.length)errors.push('DMEM revision or address mismatch');
      return route.fulfill({json:{value:calls.at(-1)===4?+!old:2382402}});
    });
    await el('run').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('自检未通过'));
    assert.deepEqual(calls,[4]);
    old=false;
    await el('run').click();
    await page.waitForFunction(()=>document.querySelector('#check').textContent.includes('实板 · 64/64'));
    assert.deepEqual(calls,[4,4,54]);
    await el('simulate').click();
    assert.match(await value('check'),/离线模拟/);
    assert.doesNotMatch(await value('binaryCompare'),/两版/);
    // Upload a real photo, run both programs and predictors at every large size.
    await el('file').setInputFiles(path.join(__dirname,'../web/panel64_live/assets/chelsea.png'));
    await page.waitForFunction(()=>document.querySelector('#mask').value==='photo');
    assert.match(await el('asm').inputValue(),/^\.equ N, 32/);
    await el('simulate').click();
    console.log('cat',await value('diagnosis'));
    assert.match(await value('diagnosis'),/输出非零 [1-9].*画布像素已核对/);
    for(const n of [16,32,64]){
      await select('binarySize',String(n));
      for(const alg of ['rv32i','xlap']){
        await select('algorithm',alg);
        for(const pred of ['0','1']){
          await select('predict',pred);
          await el('simulate').click();
          assert.equal(await value('check'),'离线模拟 · '+n*n+'/'+n*n+' 像素一致');
          assert.equal(await el('out').getAttribute('width'),String(n));
          assert.equal(await page.locator('#trace tr').count(),32);
        }
        assert.match(await value('compare'),/输出一致/);
      }
    }
    await select('algorithm','rv32i');await el('simulate').click();
    await select('algorithm','xlap');await el('simulate').click();
    assert.match(await value('binaryCompare'),/69963.*74059.*4096\/4096/);
    if(process.env.XLAP64_SCREEN){
      await page.unroute('**/state');
      await page.waitForFunction(()=>document.querySelector('#link').textContent.includes('预览模式'));
      await page.screenshot({path:process.env.XLAP64_SCREEN,fullPage:true});
      await page.route('**/state',route=>route.fulfill({json:{manual:0}}));
    }
    const [png]=await Promise.all([page.waitForEvent('download'),el('save').click()]);
    assert.match(png.suggestedFilename(),/64x64\.png/);
    const file=fs.readFileSync(await png.path());
    assert.equal(file.readUInt32BE(16),64);
    assert.equal(file.readUInt32BE(20),64);
    // Verify the actual outgoing 0/1 byte payload, then emulate the PS sampling
    // and return a separately computed output, not the browser's own reference.
    let truncate=false;
    const photoCalls=[];
    await page.route('**/run',route=>{
      const {gray,n,words,predict,manual}=route.request().postDataJSON();
      const wire=Buffer.from(gray,'base64');
      if(wire.length!==4096||wire.some(v=>v>1)||!wire.includes(1)||!wire.includes(0)||
         words[0]!==((n<<20)|0x613)||!words.includes(0x0052048b)||manual)
        errors.push('invalid photo packet');
      const at=i=>Math.floor((2*i+1)*32/n);
      const input=Array.from({length:n*n},(_,i)=>wire[64*at(Math.floor(i/n))+at(i%n)]);
      const pixel=(x,y)=>x<0||y<0||x>=n||y>=n?0:input[y*n+x];
      const pixels=input.map((v,i)=>{
        const x=i%n,y=Math.floor(i/n);
        return 4*v>pixel(x-1,y)+pixel(x+1,y)+pixel(x,y+1)+pixel(x,y-1)?255:0;
      });
      photoCalls.push(n);
      if(truncate)pixels.pop();
      return route.fulfill({json:{n,manual:0,gray:input,pixels,status:1+32*predict,x12:n,
        cycles:74059,retired:73988,writes:n*n,branches:n*n+n,misses:67,stalls:0,trace:Array(32).fill(0)}});
    });
    for(const n of [16,32,64]){
      await select('binarySize',String(n));
      await el('run').click();
      await page.waitForFunction(()=>document.querySelector('#check').textContent.includes('实板'));
      assert.equal(await value('check'),'实板 · '+n*n+'/'+n*n+' 像素一致');
    }
    assert.deepEqual(photoCalls,[16,32,64]);
    const snapshot=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('rv-photo')));
    assert.equal(snapshot.output.length,4096);
    assert.equal(snapshot.predict,true);
    assert.equal(snapshot.input.length,4096);
    const saved=await el('asm').inputValue();
    await el('asm').fill(saved+'\nNOP');
    const send=page.waitForRequest(r=>r.url().endsWith('/run'));
    await el('run').click();
    assert.equal((await send).postDataJSON().words.at(-1),19);
    await page.waitForFunction(()=>document.querySelector('#check').textContent.includes('实板'));
    await el('reset').click();
    truncate=true;
    await el('run').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('输出不完整'));
    assert.equal(await el('save').isDisabled(),true);
    await el('threshold').fill('0');
    await el('simulate').click();
    assert.equal(await value('cutoff'),'0');
    assert.equal(await value('check'),'离线模拟 · 4096/4096 像素一致');
    assert.doesNotMatch(await value('binaryCompare'),/两版/);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await page.setViewportSize({width:1366,height:900});
    const pngData=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=64;
      const g=c.getContext('2d');g.fillStyle='#ffff00';g.fillRect(0,0,32,64);
      g.fillStyle='#00ffff';g.fillRect(32,0,32,64);
      return c.toDataURL().split(',')[1];
    });
    await el('file').setInputFiles({name:'bright.png',mimeType:'image/png',buffer:Buffer.from(pngData,'base64')});
    await page.waitForFunction(()=>document.querySelector('#segmentInfo').textContent.includes('2048 / 4096'));
    await el('simulate').click();
    console.log('color',await value('diagnosis'));
    assert.match(await value('diagnosis'),/输出非零 [1-9].*画布像素已核对/);
    await el('replay').click();context=page.frameLocator('iframe');
    await el('memValue').filter({hasText:'0x2000'}).waitFor();
    await el('firstInput').click();
    assert.match(await value('memValue'),/0x0043/);
    await el('address').fill('12287');await el('address').press('Enter');
    assert.match(await value('memValue'),/0x2FFF/);
    await el('address').fill('12288');await el('address').press('Enter');
    assert.match(await value('memInfo'),/不在/);
    await el('branch').click();
    assert.match(await value('explain'),/预测/);
    await context.locator('nav a[href="/"]').click();context=page;
    await page.waitForSelector('iframe',{state:'detached'});
    assert.equal(await el('binarySize').inputValue(),'64');
    assert.match(await value('check'),/4096\/4096/);
    await select('mode','asm');
    await el('simulate').click();
    await el('replay').click();context=page.frameLocator('iframe');
    await el('memValue').filter({hasText:'0x2000'}).waitFor();
    context=page;await page.goto(String(url).trim());
    await page.waitForFunction(()=>document.querySelector('#planned').textContent.includes('XLAP'));
    await select('binarySize','8');
    await el('simulate').click();
    await el('replay').click();context=page.frameLocator('iframe');
    await el('memValue').filter({hasText:'0x50'}).waitFor();
    context=page;await page.goto(String(url).trim());
    await page.waitForFunction(()=>document.querySelector('#planned').textContent.includes('XLAP'));
    assert.equal(await el('mode').inputValue(),'binary');
    assert.equal(await el('algorithm').inputValue(),'xlap');
    assert.equal(await el('predict').inputValue(),'1');
    await select('mode','asm');
    await select('mode','binary');
    await select('mask','black');
    assert.match(await value('diagnosis'),/全黑测试图案/);
    await el('usePhoto').click();
    assert.equal(await el('originalPhoto').isVisible(),true);
    assert.match(await el('asm').inputValue(),/^\.equ N, 32/);
    await page.setViewportSize({width:1366,height:720});
    await select('algorithm','xlap');
    await el('asm').fill((await el('asm').inputValue()).replace('N, 32','N, 128'));
    assert.equal(await el('binarySize').inputValue(),'128');
    const simulate128=async()=>{
      await el('simulate').click();
      await page.waitForFunction(()=>!document.getElementById('simulate').disabled);
      console.log(await value('check'),await value('notice'));
      assert.match(await value('check'),/16384/);
    };
    await simulate128();
    assert.match(await value('check'),/16384\/16384/);
    const bounds=await page.locator('.pictures canvas').evaluateAll(cs=>cs.map(c=>{const r=c.getBoundingClientRect();return [r.x,r.bottom]}));
    console.log(bounds);
    assert.ok(bounds.every(b=>b[1]<=720&&b[1]===bounds[0][1]));
    const [pic]=await Promise.all([page.waitForEvent('download'),el('save').click()]);
    const png128=fs.readFileSync(await pic.path());
    assert.equal(png128.readUInt32BE(16),128);assert.equal(png128.readUInt32BE(20),128);
    await select('mode','asm');
    await el('asm').fill((await el('asm').inputValue()).replace('N, 32','N, 128'));
    await simulate128();
    const bad=await page.evaluate(()=>{
      const {gray,pixels}=rows.dynamic||rows.static;
      return pixels.filter((v,i)=>{
       let a=8*gray[i];
       for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const x=i%128+dx,y=(i>>7)+dy;
        if((dx||dy)&&x>=0&&x<128&&y>=0&&y<128)a-=gray[y*128+x];
       }
       return v!==(Math.abs(a)>48?255:0);
      }).length
    });
    assert.equal(bad,0);console.log('gray verified',bad);
    await page.goto(String(url).trim());
    await page.waitForFunction(()=>document.querySelector('#planned').textContent.includes('XLAP'));
    let state={page:0,manual:0,rev:0},sent=null;
    await page.route('**/state',route=>route.fulfill({json:state}));
    await page.route('**/keys',route=>{
      const packet=route.request().postDataJSON();
      if(packet.action==='arm')state.page=8;
      if(packet.action==='send'){sent=packet;state.page=11}
      return route.fulfill({json:state});
    });
    const keyText=async s=>el('keyStatus').filter({hasText:s}).waitFor();
    await keyText('等待 BTN3');
    state={page:9,manual:2,rev:1};await keyText('按 BTN2 下发');
    state={page:10,manual:2,rev:2};await keyText('图片已下发');
    assert.equal(sent.n,64);assert.equal(sent.words.length,26);
    assert.equal(sent.predict,1);assert.equal(Buffer.from(sent.gray,'base64').length,4096);
    state={page:12,n:8,manual:2,rev:3};await keyText('按 BTN0');
    const bits=Array.from({length:64},(_,i)=>+(i===27));
    await page.route('**/read',route=>route.fulfill({json:{...state,gray:bits,pixels:bits.map(b=>b*255),trace:Array(32).fill(0)}}));
    state={page:14,n:8,manual:2,rev:5,cycles:1234,branches:72,misses:11,x12:8,writes:64,status:33};
    await el('check').filter({hasText:'64/64'}).waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('rv-photo')).packed),false);
    state={...state,page:15,manual:0,rev:6};await keyText('已退出');
    assert.equal(await el('asm').isEditable(),true);
    assert.match(await value('check'),/64\/64/);
    assert.deepEqual(errors,[]);
    console.log('UI PASS 8/16/32/64, real photo upload, 64x64 PNG, DMEM, drafts, mock board and truncated output');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());


