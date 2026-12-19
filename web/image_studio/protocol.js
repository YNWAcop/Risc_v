/* Browser-side adapter for the existing ARM menu in riscv_ps_app/helloworld.c.
 * PC talks text to the PS UART. Never send binary PL commands to this port.
 * No dependencies. Also usable from Node for offline transcript tests.
 */
(function (root) {
  'use strict';
  const fail = message => { throw new Error(message); };
  const uint = (x, max = 0xffffffff, min = 0) => {
    if (x == null || String(x).trim() === '' || !Number.isInteger(+x) || +x < min || +x > max)
      fail('数值应为 ' + min + ' 到 ' + max + ' 之间的整数');
    return +x;
  };
  const problem = /PL rejected|Invalid trace length|Invalid selection|Input outside supported range|initialization failed|DMEM read rejected/i;
  const clean = text => text.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/\r/g, '');
  function parse(text) {
    const full = clean(String(text));
    const headers = [...full.matchAll(/Loading (\d+) instructions \((\d+) bytes\)\./g)];
    if (!headers.length) fail('缺少 Loading 指令列表，请从加载指令开始保留完整串口输出');
    const h = headers.at(-1), count = uint(h[1],64,1);
    const data = full.slice(h.index);
    const issue = data.split('\n').find(s => problem.test(s));
    if (issue) fail('板端报告错误：' + issue);
    if (+h[2] !== 4*count) fail('指令字节数不匹配');
    const words = [], memory = [], frames = [], stats = {};
    for (const m of data.matchAll(/I(\d+) at IMEM byte address (\d+): (\d+) \(0x([a-f\d]+)\)/gi)) {
      if (+m[1] !== words.length+1 || +m[2] !== words.length*4 || +m[3] !== parseInt(m[4],16))
        fail('IMEM 地址、顺序或指令校验失败');
      words.push(uint(m[3]));
    }
    if (words.length !== count) fail('串口指令列表不完整');
    const result = /x12 = (\d+) \(signed -?\d+\)(?:, expected (\d+): (PASS|FAIL))?/.exec(data);
    if (!result) fail('缺少 x12 执行结果');
    for (const m of data.matchAll(/DMEM\[(0x[a-f\d]+|\d+)\] = (\d+)(?:, expected (\d+): (PASS|FAIL))?/gi)) {
      const address = uint(m[1],252);
      if (address % 4) fail('DMEM 字节地址未按 4 字节对齐');
      const cell = {address,value:uint(m[2])};
      if (m[3] !== undefined) cell.expected = uint(m[3]);
      memory.push(cell);
    }
    const labels = {cycles:'cycles', stalls:'stalls', 'forwarded operands':'forwarded',
      redirects:'redirects', 'retired instructions':'retired'};
    for (const m of data.matchAll(/^(cycles|stalls|forwarded operands|redirects|retired instructions) = (\d+)\s*$/gm))
      stats[labels[m[1]]] = uint(m[2]);
    if (Object.keys(stats).length !== 5) fail('缺少板端计数器数据');
    const length = /First (\d+) CPU cycles/.exec(data);
    if (!length || !uint(length[1],32)) fail('没有可回放的板端周期');
    for (const line of data.split('\n')) {
      const m = /^\s*(\d+)\s*\|\s*([\d -]+?)\s*\|\s*([01])\s+([0-3])\s+([0-3])\s+([01])\s*$/.exec(line);
      if (!m) continue;
      const stages = m[2].trim().split(/\s+/).map(v => v==='-' ? null : uint(v,63));
      if (+m[1] !== frames.length+1 || stages.length !== 5) fail('周期缺失或流水级列数不正确');
      frames.push({cycle:+m[1],stages,stall:+m[3],fwdA:+m[4],fwdB:+m[5],jump:+m[6]});
    }
    if (frames.length !== +length[1]) fail('轨迹不完整，应有 '+length[1]+' 个周期，收到 '+frames.length+' 个');
    const bp=/Predictor ([01]) (\d+) (\d+) (\d+)/.exec(data);
    let predictor;
    const offset=Number(/Trace offset = (\d+)/.exec(data)?.[1]||0);
    if(bp){
      const [,enabled,branches,misses,taken]=bp.map(Number);
      const flags=[...data.matchAll(/^BP (\d+) (\d+)$/gm)];
      if(flags.length!==frames.length || offset+frames.length!==stats.cycles ||
         misses>branches || taken>branches) fail('预测统计或轨迹长度错误');
      predictor={enabled:!!enabled,branches,misses,taken};
      frames.forEach((frame,i)=>{
        if(+flags[i][1]!==i+1) fail('预测轨迹不连续');
        const bits=uint(flags[i][2],15);
        Object.assign(frame,{cycle:offset+i+1,predicted:!!(bits&1),idPredicted:!!(bits&2),
          resolved:!!(bits&4),actual:!!(bits&8)});
      });
    }
    return {predictor,offset,words, frames, stats, memory, x12:uint(result[1]), expected:result[2] == null ? null : uint(result[2])};
  }

  // One decimal line per firmware prompt. Waiting prevents UART FIFO overrun,
  // notably for the raw program mode which can request 64 ten-digit words.
  function plan({choice,a,b,words,address=-1,pair}) {
    const c=uint(choice,16), steps=[];
    if (c===1) {
      if (!Array.isArray(words) && !ArrayBuffer.isView(words)) fail('请提供机器码列表');
      steps.push([/How many machine-code instructions/,uint(words.length,64,1)]);
      Array.from(words).forEach((v,i)=>steps.push([new RegExp('Instruction '+(i+1)+', unsigned decimal'),uint(v)]));
      const addr=uint(address,252,-1);
      if (addr!==-1 && addr%4) fail('内存地址应为 4 的倍数，或填 -1 跳过');
      steps.push([/Optional DMEM byte address/,addr]);
    } else if (c===14) {
      const operations = pair ?? root.Sim.defaultPair;
      if (!Array.isArray(operations) || operations.length !== 2) fail('请选择两组运算');
      operations.forEach((operation,slot)=>{
        const code = uint(operation.choice,13,2);
        steps.push([slot===0 ? /First operation/ : /Second operation/,code]);
        steps.push(...plan({...operation,choice:code}).steps);
      });
    } else if (c>=2 && c<=11) {
      steps.push([/First operand/,uint(a,2047)]);
      if(c!==11) steps.push([/Second operand/,uint(b,c===7||c===8 ? 31 : 2047)]);
    }
    return {c,steps};
  }

  class Link {
    constructor({onLog=()=>{},onDisconnect=()=>{},timeout=30000}={}) {
      this.onLog=onLog; this.onDisconnect=onDisconnect; this.timeout=timeout;
      this.port=null; this.bridge=null; this.job=null; this.opening=false;
    }
    get connected() { return !!(this.port || this.bridge); }
    async connect() {
      if(this.connected||this.opening) fail('串口已连接或正在连接');
      this.opening=true;
      let port;
      try {
        // 优先检测统一本地串口桥接服务 (http://127.0.0.1:8765)，支持同一串口共享 64x64 与 A+B 实验室
        const origin = (root.location?.origin && root.location.origin.startsWith('http://127.0.0.1:8765'))
          ? root.location.origin : 'http://127.0.0.1:8765';
        try {
          const r = await fetch(origin + '/bridge', {cache:'no-store'});
          if (r.ok) {
            const info = await r.json();
            if (info && info.ok) {
              this.bridge = origin;
              this.onLog('[Unified Bridge] 已连接统一板卡服务 (' + (info.port || 'COM') + ')\n');
              return;
            }
          }
        } catch {}
        if(!root.navigator?.serial) fail('未检测到本地桥接服务 (Run-Web.cmd)，且当前浏览器不支持 Web Serial');
        port=await root.navigator.serial.requestPort();
        await port.open({baudRate:115200,dataBits:8,stopBits:1,parity:'none',flowControl:'none',bufferSize:65536});
        this.reader=port.readable.getReader();
        this.writer=port.writable.getWriter();
        this.port=port;
        this.pump=this.readLoop(port,this.reader);
      } catch(e) {
        if(port) await port.close().catch(()=>{});
        throw e;
      } finally { this.opening=false; }
    }
    async readLoop(port,reader) {
      const decoder=new TextDecoder();
      let pending='', reason='串口已断开';
      try {
        while(this.port===port) {
          const {done,value}=await reader.read();
          if(done) break;
          if(this.port!==port) break;
          const text=decoder.decode(value,{stream:true});
          this.onLog(text);
          pending+=text;
          if(pending.length>65536) fail('串口长时间没有换行，请核对 115200 8N1 和端口');
          const lines=pending.split('\n');
          pending=lines.pop();
          for(const raw of lines) this.line(clean(raw).trim());
        }
      } catch(e) { reason=e.message; }
      finally {
        reader.releaseLock();
        if(this.port===port) {
          this.port=null;
          this.end(new Error(reason));
          try {this.writer.releaseLock();} catch {}
          await port.close().catch(()=>{});
          this.onDisconnect(reason);
        }
      }
    }
    async close() {
      if(this.bridge) { this.bridge=null; return; }
      const port=this.port;
      if(!port) return;
      this.port=null;
      const {reader,writer,pump}=this;
      this.end(new Error('串口已关闭'));
      await reader.cancel().catch(()=>{});
      await pump;
      try { writer.releaseLock(); } catch {}
      await port.close().catch(()=>{});
    }
    end(err,value) {
      const j=this.job;
      if(!j) return;
      clearTimeout(j.timer); this.job=null;
      if(err) j.reject(err); else j.resolve(value);
    }
    arm(j) {
      clearTimeout(j.timer);
      j.timer=setTimeout(()=>{if(this.job===j)this.end(new Error('串口超时。请确认板端正在运行、已回到 Select a number 菜单，必要时在 Vitis 重新启动应用。'));},this.timeout);
    }
    async send(j,v) {
      try {
        await this.writer.write(new TextEncoder().encode(String(v)+'\r\n'));
        if(this.job===j && !j.c) this.end(null,null);
      } catch(e) {if(this.job===j)this.end(e);}
    }
    line(line) {
      const j=this.job;
      if(!j || !line) return;
      this.arm(j);
      j.lines.push(line);
      if(j.lines.length>2048) return this.end(new Error('串口输出异常，请重新确认端口'));
      if(problem.test(line)) return this.end(new Error('板端报告错误：'+line));
      if(j.steps.length && j.steps[0][0].test(line)) {
        this.send(j,j.steps.shift()[1]);
      }
      if(/^Loading \d+ instructions/.test(line)) {
        if(j.c===14 && j.steps.length) return this.end(new Error('板端为旧版固定双运算，请加载整合包中的 start_1207.tcl。'));
        j.loaded=true;
      }
      // A menu may already be in flight when the connection opens.
      if(j.loaded && /Select a number:/.test(line)) {
        if(j.steps.length) return this.end(new Error('板端提示与所选实验不匹配，请检查串口记录'));
        try {
          const result=parse(j.lines.join('\n'));
          if(j.c===14 && !result.memory.some(cell=>cell.address===4)) fail('缺少第二组运算的 DMEM[4] 回读');
          if(j.readAddress>=0 && !result.memory.some(m=>m.address===j.readAddress)) fail('板端未返回请求的内存地址');
          if(j.c>=2 && j.c<=10 && ![0,4,8].every(a=>result.memory.some(m=>m.address===a))) fail('板端回读不完整，请重试');
          this.end(null,result);
        } catch(e) {this.end(e);}
      }
    }
    async run(args) {
      if(!this.connected) fail('请先连接开发板串口');
      if(this.job) fail('上一次实验还未结束');
      const {c,steps}=plan(args);
      const menuCode = c===1 && args.extended ? (args.predict?17:18) : c;
      if(this.bridge) {
        const payload = {menu: menuCode, steps: steps.map(([re, val]) => [re.source, String(val)])};
        const resp = await fetch(this.bridge + '/serial', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(payload),
        });
        const body = await resp.json().catch(() => ({}));
        if(!resp.ok || !body.ok) fail(body.error || ('统一串口桥请求失败 (' + resp.status + ')'));
        const text = String(body.text || '');
        this.onLog(text);
        if(!c) return null;
        const result = parse(text);
        const readAddress = c===1 ? Number(args.address??-1) : -1;
        if(c===14 && !result.memory.some(cell=>cell.address===4)) fail('缺少第二组运算的 DMEM[4] 回读');
        if(readAddress>=0 && !result.memory.some(m=>m.address===readAddress)) fail('板端未返回请求的内存地址');
        if(c>=2 && c<=10 && ![0,4,8].every(a=>result.memory.some(m=>m.address===a))) fail('板端回读不完整，请重试');
        return result;
      }
      return new Promise((resolve,reject)=>{
        const j=this.job={c,steps,resolve,reject,lines:[],loaded:false,readAddress:c===1?Number(args.address??-1):-1};
        this.arm(j);
        this.send(j,menuCode);
      });
    }
  }
  root.Board={parse,Link};
  if(typeof module!=='undefined' && module.exports) module.exports=root.Board;
})(globalThis);
