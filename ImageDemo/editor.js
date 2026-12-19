// Keep the captured program independent of the next editable serial transaction.
const machine = (() => {
  const input=$('machineInput'), list=$('machineRows'), address=$('machineAddress');
  let record, savedAddress, draft, dirty=false, rows=[], active=[];
  function statusText() {
    $('machineSend').textContent=link.connected?'串口发送并运行':'离线运行';
    $('machineSend').disabled=busy || !draft;
    $('machineSim').hidden=!link.connected;
    $('machineSim').disabled=busy || !draft;
    $('sizeProgram').disabled=busy;
    $('expandAsm').disabled=busy||!draft;
    input.readOnly=busy;
    address.disabled=busy;
    $('machineRestore').disabled=busy;
    $('machinePicture').disabled=busy;
  }
  function validate() {
    draft=null;
    const hint=$('machineHint');
    try {
      const {words,lines,image}=Assembler.assemble(input.value,Resolution.sample);
      const a=address.valueAsNumber;
      if(!Number.isInteger(a)||a!==-1&&(a<0||a>252||a%4)) throw Error('DMEM 地址填 −1 或 0～252 的 4 的倍数');
      draft={choice:1,words,address:a,image};
      const line=input.value.slice(0,input.selectionStart).split('\n').length;
      const pos=lines.findIndex(n=>n>=line);
      const i=pos<0?words.length-1:pos;
      hint.textContent=(dirty?'草稿 · ':'')+words.length+'/64 ｜ I'+(i+1)+' '+hex(words[i])+' '+Sim.decode(words[i]);
    }catch(e){hint.textContent=e.message}
    hint.classList.toggle('bad',!draft);
    statusText();
  }
  function fill(words,a,isDraft) {
    input.value=words.map(w=>hex(w)).join('\n');
    input.setSelectionRange(0,0);
    input.scrollTop=0;
    address.value=a;
    dirty=isDraft;
    validate();
  }
  function restore(){
    fill(record.words,savedAddress,false);
  }
  function capture(r,args) {
    record=r;
    savedAddress=args?.address ?? r.memory.find(m=>m.expected!=null)?.address ?? (r.frames[0]?.dmem ? -1 : r.memory[0]?.address ?? -1);
    rows=r.words.map((w,i)=>{
      const row=document.createElement('div');
      for(const text of ['', 'I'+(i+1),hex(i*4,2),hex(w),Sim.decode(w),'']){
        const cell=document.createElement('span');
        cell.textContent=text;
        row.append(cell);
      }
      row.title='十进制 '+w;
      return row;
    });
    list.replaceChildren(...rows);
    list.scrollTop=0;
    active=[];
    if(args?.editor) {
      dirty=false;
      validate();
    } else if(!dirty) {
      restore();

    }
  }
  function follow(frame,n) {
    $('machinePrev').disabled=n===1;
    $('machineNext').disabled=n===record.frames.length;
    for(const row of active){
      row.classList.remove('pc-active','branch-row');
      row.firstChild.textContent=row.lastChild.textContent='';
    }
    active=[];
    const stage=Number($('machineStage').value);
    const index=frame.stages[stage];
    frame.stages.forEach((i,k)=>{
      if(i==null||!rows[i])return;
      const row=rows[i];
      const badge=document.createElement('b');
      badge.textContent=stages[k];
      if(branchStep(frame,k))row.classList.add('branch-row');
      badge.style.color=colors[k];
      row.lastChild.append(badge);
      active.push(row);
    });
    $('machineCycle').textContent='第 '+frame.cycle+' 拍 · '+(index==null?'空拍':'I'+(index+1));
    $('branchInfo').textContent=branchStep(frame,1)||branchStep(frame,0)||'';
    if(rows[index]){
      rows[index].classList.add('pc-active');
      rows[index].firstChild.textContent='▶';
    }
    const row=rows[index]||active.find(r=>r.classList.contains('branch-row'));
    if(!row)return;
    const top=row.offsetTop;
    if(top<list.scrollTop||top+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=top-2*row.offsetHeight;
  }
  function submit(offline=false) {
    if(!draft||busy)return;
    const imageDemo=picture.matches(draft);
    run({...draft,editor:true,offline,imageDemo});
  }
  function setSource(source){
    input.value=source;
    input.setSelectionRange(0,0);
    input.scrollTop=0;
    dirty=true;
    validate();
    input.focus();
  }
  $('sizeProgram').onclick=()=>{
    address.value=-1;
    setSource(Resolution.source);
  };
  $('expandAsm').onclick=()=>{
    if(draft)setSource(draft.words.map(w=>Sim.decode(w)).join('\n'));
  };
  input.oninput=address.oninput=()=>{dirty=true;validate()};
  input.onkeyup=input.onclick=validate;
  input.onkeydown=e=>{
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){
      e.preventDefault();
      if(!e.repeat)submit();
    }
  };
  $('nextBranch').onclick=()=>{
    const resolved=f=>branchStep(f,1)&&!f.stall;
    let next=data.frames.findIndex((f,i)=>i>cycle&&resolved(f));
    if(next<0)next=data.frames.findIndex(resolved);
    if(next>=0)seek(next);
    else $('branchInfo').textContent='记录内无分支判定，请用离线回放查看完整程序';
  };
  $('machinePrev').onclick=()=>seek(cycle-1);
  $('machineNext').onclick=()=>seek(cycle+1);
  $('machinePlay').onclick=play;
  $('machineRestore').onclick=restore;
  $('machinePicture').onclick=()=>fill(picture.current().words,80,true);
  $('machineSend').onclick=()=>submit();
  $('machineSim').onclick=()=>submit(true);
  $('machineStage').onchange=()=>follow(data.frames[cycle],cycle+1);
  $('machineLog').onclick=()=>$('io').click();
  return {capture,follow,statusText};
})();

const initial=Sim.run({choice:15});show(initial,15,'离线模拟 · 无需开发板',Math.max(0,initial.frames.findIndex(f=>f.stall)));
