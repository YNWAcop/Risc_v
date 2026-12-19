/* Trace viewer. Input cycle and instruction indexes are zero based. */
(function () {
  'use strict';
  const cache = new WeakMap();
  const names = ['IF','ID','EX','MEM','WB'];
  const cn = ['取指','译码','执行','访存','写回'];
  const ink = ['#286790','#69528c','#945c13','#196e5c','#a74765'];
  const fill = ['#e3eff5','#eee8f5','#f8ebce','#dff0e6','#f8e6eb'];
  const esc = t => String(t).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const txt = (x,y,s,color='#243a50',size=12,weight=600,anchor='middle') =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="central">${esc(s)}</text>`;
  const box = (x,y,w,h,c,r=0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  const line = (d,c,w=1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
  const id = n => 'I'+(Number(n)+1);
  const valid = n => Number.isInteger(n) && n >= 0;
  const svg = (w,h,s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="display:block;max-width:none!important;width:${w}px;height:${h}px;font-family:ui-monospace,Consolas,'Microsoft YaHei',monospace">${s}</svg>`;
  const css = `
    .rv-scope{min-width:0;max-width:100%;font:13px/1.5 system-ui,"Microsoft YaHei",sans-serif;color:#263f54}
    .rv-scope .rv-pane{position:relative;isolation:isolate;max-height:450px;overflow:auto;overscroll-behavior-x:contain;border:1px solid #dfE7ed;border-radius:10px;background:white;scrollbar-color:#aec2cb #f4f7f9;scrollbar-width:thin}
    .rv-scope .rv-pane:focus-visible{outline:2px solid #007f80;outline-offset:2px}
    .rv-scope .rv-strip{display:flex;align-items:stretch;width:max-content}
    .rv-scope .rv-axis{position:sticky;top:0;z-index:3;border-bottom:1px solid #dde6ed;background:#f6f9fb}
    .rv-scope .rv-label{position:sticky;left:0;z-index:2;background:#fff;box-shadow:1px 0 #dce6ec,6px 0 10px -8px #7794a8}
    .rv-scope .rv-axis .rv-label{background:#f6f9fb}
    .rv-scope .rv-head{height:31px;display:flex;align-items:center;padding-left:11px;font-size:12px;font-weight:650;color:#536c81}
    .rv-scope .rv-name{display:flex;align-items:center;gap:9px;box-sizing:border-box;padding:0 10px;white-space:nowrap;border-bottom:1px solid #eef2f5}
    .rv-scope .rv-name strong{font:700 13px/1.4 Consolas,monospace}
    .rv-scope .rv-name span{font-size:12px;color:#566c81;overflow:hidden;text-overflow:ellipsis}
    .rv-scope .rv-name.rv-active{background:#f0faf9}
    .rv-scope .rv-plot{position:relative;cursor:crosshair}
    .rv-scope .rv-marker{position:absolute;pointer-events:none;top:0;bottom:0;box-sizing:border-box;border-inline:1px solid #10a6a6;background:rgba(0,154,154,.065)}
    .rv-scope .rv-hover{position:absolute;top:0;bottom:0;pointer-events:none;background:rgba(26,74,123,.045)}
    .rv-scope .rv-note{margin:9px 0 0;color:#566c81;font-size:12px;line-height:1.7}
  `;
  function mount(el) {
    el.innerHTML = `<style>${css}</style><div class="rv-scope"><div class="rv-pane" tabindex="0" role="group" aria-label="周期轨迹，点击列或使用左右方向键选周期"><div class="rv-axis rv-strip"><div class="rv-label rv-head" style="box-sizing:border-box"></div><div class="rv-plot"></div></div><div class="rv-body rv-strip"><div class="rv-label"></div><div class="rv-plot"></div></div></div><div class="rv-note"></div></div>`;
    const q = sel => el.querySelector(sel);
    const v = {pane:q('.rv-pane'),head:q('.rv-head'),axis:q('.rv-axis .rv-plot'),
      side:q('.rv-body .rv-label'),body:q('.rv-body .rv-plot'),note:q('.rv-note'),pos:-1};
    const pick = e => Math.floor((e.clientX-v.body.getBoundingClientRect().left)/v.dx);
    v.pane.addEventListener('click', e => {
      if(!e.target.closest('.rv-plot')) return;
      const i=pick(e);
      if(i>=0 && i<v.data.frames.length) v.data.onSeek?.(i);
    });
    v.pane.addEventListener('pointermove',e=>{
      const i=pick(e), h=v.body.querySelector('.rv-hover');
      if(!h)return;
      h.hidden=!e.target.closest('.rv-plot') || i<0 || i>=v.data.frames.length;
      h.style.left=i*v.dx+'px';
    });
    v.pane.addEventListener('pointerleave',()=>{const h=v.body.querySelector('.rv-hover');if(h)h.hidden=true;});
    v.pane.addEventListener('keydown',e=>{
      const keys={ArrowLeft:v.pos-1,ArrowRight:v.pos+1,Home:0,End:v.data.frames.length-1};
      if(!(e.key in keys)||!v.data.frames.length)return;
      e.preventDefault(); e.stopPropagation();
      v.data.onSeek?.(Math.max(0,Math.min(v.data.frames.length-1,keys[e.key])));
    });
    cache.set(el,v);
    if(typeof ResizeObserver!=='undefined'){
      const ro=new ResizeObserver(()=>{
        if(!el.contains(v.pane)){ro.disconnect();return;}
        if(v.data && el.clientWidth!==v.outer) draw(el,v.data);
      });
      ro.observe(el);
    }
    return v;
  }
  function rowsFor(frames, labels, matrix) {
    if(!matrix)return [
      ['CLK','示意', '#637b93'], ...names.map((n,i)=>[n,cn[i],ink[i]]),
      ['stall','暂停','#bd6911'],['fwdA','前递 A','#007f80'],['fwdB','前递 B','#007f80'],['jump','重定向','#8054cc']
    ].map(([name,sub,c])=>({name,sub,c,h:31}));
    const ids=new Set(labels.map((_,i)=>i));
    for(const f of frames) for(const n of f.stages) if(valid(n)) ids.add(n);
    return [...ids].sort((a,b)=>a-b).map(n=>{
      const cells=frames.map(f=>names.map((_,k)=>k).filter(k=>f.stages[k]===n));
      return {name:id(n),sub:labels[n]||'未解码',c:'#29425a',n,cells,
        h:Math.max(36,8+24*Math.max(0,...cells.map(a=>a.length)))};
    });
  }
  function plot(v,rows,matrix) {
    const {frames,labels}=v.data, dx=v.dx, w=frames.length*dx;
    const h=rows.reduce((n,r)=>n+r.h,0);
    let s='',y=0;
    rows.forEach((r,j)=>{
      if(j%2)s+=box(0,y,w,r.h,'#f6f9f5');
      s+=line(`M0 ${y+r.h-.5}H${w}`,'#dde7df');
      y+=r.h;
    });
    frames.forEach((_,i)=>{s+=line(`M${i*dx+.5} 0V${h}`,'#dfe8e1');});
    y=0;
    rows.forEach((r,j)=>{
      const mid=y+r.h/2,low=mid+8,high=mid-8;
      const val=f=>j<6?f.stages[j-1]:f[r.name];
      frames.forEach((f,i)=>{
        const x=i*dx, m=x+dx/2;
        let cell='',tip='周期 '+(v.data.offset+i+1)+' · '+r.name+' ';
        if(matrix){
          const stack=r.cells[i];
          tip+=r.sub+' · '+(stack.map(k=>names[k]).join(' / ')||'—');
          stack.forEach((k,l)=>{
            const top=mid-12*stack.length+l*24+1;
            const step=branchStep(f,k);
            if(step){
              tip+=' · '+step;
              cell+=box(x+2,top,dx-4,22,'#bc243b',4)+txt(m,top+11,names[k],'white');
              return;
            }
            cell+=box(x+2,top,dx-4,22,fill[k],4)+txt(m,top+11,names[k],ink[k]);
          });
        }else if(j===0){
          tip+='示意时钟，无实测时间刻度';
          cell=line(`M${x} ${low}V${high}H${m}V${low}H${x+dx}`,r.c,1.6);
        }else{
          const n=val(f),prev=i?val(frames[i-1]):null;
          if(j<6){
            tip+=valid(n)?id(n)+' '+(labels[n]||''):'空级';
            const step=branchStep(f,j-1);
            if(step)tip+=' · '+step;
            cell=step?box(x+2,mid-10,dx-4,20,'#bc243b',4)+txt(m,mid,id(n),'white'):valid(n)?box(x+2,mid-10,dx-4,20,fill[j-1],4)+txt(m,mid,id(n),r.c):
              txt(m,mid,'·','#b2c2cd',14);
          }else if(n==null){tip+='未采集';cell=txt(m,mid,'—','#9baeba');}
          else if(j===6||j===9){
            const level=+n?high:low;
            tip+='= '+Number(n);
            if(+n)cell+=box(x,high,dx,16,j===6?'#fff0ce':'#f2e9ff');
            cell+=line(`M${x} ${prev==null?level:(+prev?high:low)}V${level}H${x+dx}`,r.c,2);
            if(+n)cell+=txt(m,mid+1,'1',r.c,11);
          }else{
            const a=i && prev===n?0:4,b=i+1<frames.length && val(frames[i+1])===n?0:4;
            const c=+n?r.c:'#a6b7c4', bits=Number(n).toString(2).padStart(2,'0');
            tip+='= '+bits+'（二进制）';
            if(+n)cell+=box(x+2,high,dx-4,16,'#e1f6f1');
            cell+=line(`M${x} ${a?mid:high}L${x+a} ${high}H${x+dx-b}L${x+dx} ${b?mid:high}M${x} ${a?mid:low}L${x+a} ${low}H${x+dx-b}L${x+dx} ${b?mid:low}`,c,1.3);
            cell+=txt(m,mid,bits,+n?r.c:'#627a8a',11);
          }
        }
        s+=`<g><title>${esc(tip)}</title>${cell}${box(x,y,dx,r.h,'transparent')}</g>`;
      });
      y+=r.h;
    });
    v.body.innerHTML=svg(w,h,s)+`<div class="rv-hover" hidden style="width:${dx}px"></div><div class="rv-marker" style="width:${dx}px"></div>`;
  }
  function draw(el,data) {
    const existing=cache.get(el);
    const v=existing && el.contains(existing.pane)?existing:mount(el);
    const {frames=[],labels=[],mode='wave',cycle=0,offset=0,onSeek}=data;
    v.data={frames,labels,mode,cycle,offset,onSeek};
    v.outer=el.clientWidth;
    const matrix=mode==='matrix',n=frames.length;
    const pos=Math.max(0,Math.min(n-1,cycle)),left=matrix?(v.outer<540?124:200):(v.outer<540?78:108);
    const dx=Math.max(43,Math.floor((v.pane.clientWidth-left)/Math.max(1,n)));
    const key=JSON.stringify([offset,mode,frames,labels,left,dx,v.outer]);
    const changed=key!==v.key;
    if(changed){
      const sx=v.pane.scrollLeft,sy=v.pane.scrollTop;
      v.dx=dx;v.key=key;v.head.style.width=v.side.style.width=left+'px';
      v.head.textContent=matrix?'指令 / 周期':'信号 / 周期';
      v.rows=rowsFor(frames,labels,matrix);
      v.side.innerHTML=v.rows.map(r=>`<div class="rv-name" style="height:${r.h}px" title="${esc(r.sub)}"><strong style="color:${r.c}">${r.name}</strong><span>${esc(r.sub)}</span></div>`).join('');
      plot(v,v.rows,matrix);
      v.note.textContent=!n?'暂无周期轨迹。':matrix?'横轴为周期。每行对应一个指令地址，重复执行会再次出现，同时在多个阶段时分行显示。点击任意列定位。':'CLK 仅示意周期，无实测时间刻度。I1 对应原始索引 0，点号表示空级。前递为两位二进制编码。点击任意列定位。';
      v.pane.scrollLeft=sx;v.pane.scrollTop=v.mode===mode?sy:0;v.mode=mode;
    }
    if(!changed && v.pos===pos)return;
    v.pos=pos;
    v.axis.innerHTML=svg(dx*n,31,frames.map((_,i)=>
      (pos===i?box(i*dx+2,3,dx-4,25,'#1f6455',5):'')+
      txt((i+.5)*dx,15,offset+i+1,pos===i?'#fff':'#4c685d')).join(''));
    const marker=v.body.querySelector('.rv-marker');marker.style.left=pos*dx+'px';marker.hidden=!n;
    if(matrix) v.rows.forEach((r,i)=>v.side.children[i].classList.toggle('rv-active',!!r.cells[pos]?.length));
    const x=pos*dx, visible=v.pane.clientWidth-left;
    if(x<v.pane.scrollLeft||x+dx>v.pane.scrollLeft+visible)
      v.pane.scrollLeft=Math.max(0,x-Math.floor(visible*.35));
  }
  window.drawTrace=draw;
})();
