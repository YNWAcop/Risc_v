const {chromium}=require('playwright');
(async()=>{let b=await chromium.launch({channel:'msedge',headless:true});try{
let p=await b.newPage({viewport:{width:1366,height:800}})
p.on('pageerror',e=>console.error(e.message))
await p.route('**/*',r=>/^https?:/.test(r.request().url())&&!r.request().url().startsWith('http://127.0.0.1:8765/')?r.abort():r.continue())
await p.goto('http://127.0.0.1:8765/')
await p.waitForTimeout(700)
console.log(await p.evaluate(()=>[s,live,$('result').innerText,$('status').innerText]))
await p.screenshot({path:'../rvqa.png',fullPage:true})
await p.click('#connect')
console.log(await p.evaluate(()=>{press(2);press(0);let a=[s,$('result').innerText];for(let i=0;i<4;i++){reset(true);s.m=i;press(0);a.push([s.c,s.st,s.j,$('result').innerText])}return a}))
await p.click('#legacy');await p.waitForTimeout(350);console.log(await p.frames()[1].evaluate(()=>document.body.innerText.slice(0,60)))
}finally{await b.close()}})()
