const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path'),{pathToFileURL}=require('url');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{
const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4500);
await p.goto(pathToFileURL(path.resolve(__dirname,process.env.PORTABLE?'../RV32-Lab.html':'../index.html')).href);await p.waitForTimeout(600);
const click=id=>p.click('#'+id),txt=id=>p.textContent('#'+id);
console.log(await txt('title'),errors);assert.match(await txt('stats'),/84/);assert.match(await txt('event'),/暂停/);
if(process.env.PREVIEW)await p.screenshot({path:process.env.PREVIEW,fullPage:true});
assert.match(await txt('programSize'),/4 条指令/);
assert.equal(await p.locator('.stage.holding code strong').textContent(),'ADD');
await p.click('[data-stage="1"]');
assert.match(await txt('unpin'),/PC 0x0C/);
assert.equal(await p.locator('[data-stage="1"]').getAttribute('aria-pressed'),'true');
await click('next');
assert.equal(await p.locator('[data-stage="2"] code strong').textContent(),'气泡');
assert.match(await txt('unpin'),/PC 0x0C/);
await click('unpin');
assert.ok(await p.locator('#unpin').isHidden());
await click('regs');assert.match(await txt('memory'),/x31/);await click('matrix');await click('dmem');await p.fill('#addr','0x04');await click('go');
const group = name => p.getByRole('button',{name,exact:true}).click();
const select = n => p.locator('[data-experiment="'+n+'"]').click();
await click('configure');
assert.match(await txt('experimentName'),/加载暂停/);
assert.match(await txt('programLines'),/0x0C +ADD x12, x2, x2/);
assert.match(await txt('previewCycle'),/第 5 拍/);
assert.equal(await p.locator('#previewStages b').nth(2).textContent(),'LW');
await p.locator('[data-offset="1"]').click();
assert.match(await txt('previewCycle'),/第 6 拍/);
assert.equal(await p.locator('#previewStages b').nth(2).textContent(),'气泡');
await p.locator('[data-offset="0"]').click();
if(process.env.MENU_PREVIEW)await p.screenshot({path:process.env.MENU_PREVIEW});
const found = new Set();
for(const name of ['流水线演示','运算与逻辑','访存与跳转','自定义与板端']){
  await group(name);
  const ids = await p.locator('[data-experiment]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.experiment)));
  for(const id of ids){
    found.add(id);await select(id);
    assert.equal(await txt('menuNumber'),'板端菜单 '+String(id).padStart(2,'0'));
    assert.equal(await p.locator('#run').isDisabled(),id===0);
  }
}
assert.equal(found.size,17);
await p.keyboard.press('Escape');
assert.match(await txt('title'),/加载暂停/);
await click('configure');await group('运算与逻辑');await select(5);
await p.fill('#a','23');await p.fill('#b','19');
assert.match(await txt('programLines'),/x0, 23/);
await select(7);await p.fill('#b','32');assert.ok(await p.locator('#run').isDisabled());
await select(5);assert.equal(await p.inputValue('#a'),'23');assert.equal(await p.inputValue('#b'),'19');
await click('run');assert.match(await txt('stats'),/42 ✓/);
await click('configure');await group('自定义与板端');await select(1);
const sample=await p.inputValue('#raw');await p.fill('#raw','xyz');
assert.ok(await p.locator('#run').isDisabled());assert.match(await txt('inputError'),/机器码/);
await p.fill('#raw',sample);await p.fill('#read','3');assert.ok(await p.locator('#run').isDisabled());
await p.fill('#read','4');await click('run');assert.match(await txt('stats'),/7/);
await click('reset');await click('play');await p.waitForTimeout(1110);await click('play');assert.ok(+(await txt('cycle'))>1);
await click('io');const dl=p.waitForEvent('download');await click('export');const f=await (await dl).path();await p.setInputFiles('#file',f);await p.waitForSelector('#consoleBox',{state:'hidden'});assert.match(await txt('source'),/导入/);
await click('wave');await click('imem');for(const n of [14,15,16,12])await p.click('[data-id="'+n+'"]');
for(const width of [1920,1366,1024,390]){
  await p.setViewportSize({width,height:800});await p.waitForTimeout(120);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
  await click('configure');await group('运算与逻辑');await select(10);
  assert.ok(await p.locator('#form').evaluate(el=>el.scrollWidth<=el.clientWidth),'catalog overflow '+width);
  const runBox=await p.locator('#run').boundingBox();
  assert.ok(runBox.y>=0 && runBox.y+runBox.height<=800,'run out of view '+width);
  if(width===390 && process.env.MENU_MOBILE)await p.screenshot({path:process.env.MENU_MOBILE});
  await p.keyboard.press('Escape');
}
// Exercise the connected menu without opening or writing to a real serial port.
await p.evaluate(()=>{
  window.menuCalls=[];
  Object.defineProperty(Board.Link.prototype,'connected',{get:()=>true,configurable:true});
  Board.Link.prototype.run=async args=>{window.menuCalls.push(args);return Sim.run(args)};
});
await click('configure');await group('自定义与板端');await select(0);
assert.equal(await p.locator('#run').isDisabled(),false);
await group('运算与逻辑');await select(5);await p.fill('#a','9');await p.fill('#b','13');
assert.match(await txt('run'),/发送到开发板/);
assert.deepEqual(await p.evaluate(()=>window.menuCalls),[]);
await click('run');
assert.deepEqual(await p.evaluate(()=>window.menuCalls),[{choice:5,a:9,b:13}]);
assert.match(await txt('stats'),/22 ✓/);
assert.equal(await p.locator('#source.measured').count(),1);
assert.deepEqual(errors,[]);console.log('Browser interaction tests passed');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
