// From the repository root: node tests/xlap-ui.cjs (Playwright + Edge).
// Isolated preview server: no serial device is opened.
'use strict';
const assert = require('node:assert/strict');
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
    const el=id=>page.locator('#'+id);
    const value=id=>el(id).textContent();
    const select=(id,v)=>el(id).selectOption(v);
    await page.goto(String(url).trim());
    await page.waitForFunction(()=>document.querySelector('#planned').textContent.includes('38'));
    const original=await el('asm').inputValue();
    await select('mode','binary');
    assert.equal(await el('predict').inputValue(),'0');
    assert.equal(await el('run').isDisabled(),true);
    for (const sample of ['heart','dot','square','black','pet','photo']){
      await select('mask',sample);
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
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log('UI PASS 24 combinations, paired comparison, PNG, DMEM, drafts, mocked board compatibility and readback');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
