'use strict';

const ExperimentMenu = (() => {
  const groups = [
    {label: '流水线演示', ids: [14, 15, 16, 12]},
    {label: '运算与逻辑', ids: [5, 6, 10, 2, 3, 4, 7, 8, 9]},
    {label: '访存与跳转', ids: [11, 12, 13]},
    {label: '自定义与板端', ids: [1, 0]},
  ];
  const entries = [
    ['END', '结束 ARM 菜单程序。再次实验时，需要在 Vitis 中重新启动板端应用。'],
    ['HEX', '输入自己的 32 位机器码，在预览中核对指令地址和解码结果。'],
    ['AND', '对两个输入逐位取与，只有对应位都为 1 时结果位才为 1。'],
    ['OR', '对两个输入逐位取或，观察哪些位保留在 x12 中。'],
    ['NOR', '先执行 OR，再用 XORI 对结果逐位取反。'],
    ['ADD', '将两个输入相加，观察加法结果写入 x12 和数据存储器。'],
    ['SUB', '计算 A 减 B，同时查看结果的有符号和无符号表示。'],
    ['SLL', '将 A 左移指定位数，观察低位补零后的结果。'],
    ['SRL', '将 A 逻辑右移指定位数，观察高位补零后的结果。'],
    ['SLT', '比较 A 与 B。A 小于 B 时，x12 写入 1，否则写入 0。'],
    ['ADDI', '将 B 编入指令立即数字段，再与寄存器里的 A 相加。'],
    ['LW/SW', '将 A 存入地址 0x00，再从同一地址加载到 x12。'],
    ['BEQ', '观察相等分支在 ID 级改变取指地址，跳过顺序路径上的指令。'],
    ['JAL', '用 JAL x0 无条件跳转，观察 PC 越过下一条指令。'],
    ['ALU', '跟踪两组运算怎样重叠执行，对照 x12 与地址 0x04 的结果。'],
    ['STALL', '第 5 拍，LW 在 EX，等待 x2 的 ADD 停在 ID。前进一步，观察 EX 中的气泡。'],
    ['FWD', '跟踪 AND 的两个源操作数，观察前面的运算结果如何送到 EX。'],
  ];
  const shortHints = {
    14: '3 + 4 与 15 − 4', 15: '加载依赖与气泡',
    16: '操作数旁路', 12: '改变取指方向',
  };
  const rawDefault = '0x00300093\n0x00400113\n0x00208633';

  function mount({names, connected, execute}) {
    const get = id => document.getElementById(id);
    const dialog = get('form');
    const drafts = new Map();
    let selected = 15;
    let category = 0;
    let valid = true;
    let example = null;
    let keyCycle = -1;

    const keyFrames = {
      14: f => f.stages.every(index => index !== null),
      15: f => f.stall,
      16: f => f.stages[2] !== null && f.fwdA && f.fwdB,
      12: f => f.jump,
    };
    function showPreviewCycle(offset) {
      const cycle = keyCycle + offset;
      const stages = example.frames[cycle].stages;
      get('previewCycle').textContent = '离线预览 · 第 ' + (cycle + 1) + ' 拍';
      const cells = stages.map((index, i) => {
        const cell = document.createElement('div');
        const label = document.createElement('span');
        label.textContent = ['IF', 'ID', 'EX', 'MEM', 'WB'][i];
        const instruction = document.createElement('b');
        const emptyLabel = i === 2 && example.frames[cycle - 1]?.stall ? '气泡' : '空闲';
        instruction.textContent = index === null ? emptyLabel : Sim.decode(example.words[index]).split(' ')[0];
        cell.classList.toggle('vacant', index === null);
        cell.append(label, instruction);
        return cell;
      });
      get('previewStages').replaceChildren(...cells);
      for (const button of get('cyclePreview').querySelectorAll('[data-offset]')) {
        const step = Number(button.dataset.offset);
        button.setAttribute('aria-pressed', String(step === offset));
        button.disabled = !example.frames[keyCycle + step];
      }
    }
    get('cyclePreview').onclick = event => {
      const button = event.target.closest('[data-offset]');
      if (button && !button.disabled) showPreviewCycle(Number(button.dataset.offset));
    };

    function renderList() {
      for (const [index, button] of Array.from(get('groups').children).entries()) {
        button.setAttribute('aria-pressed', String(index === category));
      }
      const list = get('experimentList');
      list.replaceChildren();
      for (const id of groups[category].ids) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.experiment = id;
        button.className = 'experiment-item';
        button.innerHTML = '<span class="opcode"></span><span class="item-name"></span><span class="selection-mark" aria-hidden="true">✓</span>';
        button.querySelector('.opcode').textContent = entries[id][0];
        button.querySelector('.item-name').textContent = names[id].replace(/^[A-Z]+\s+(?:\/\s+[A-Z]+\s+)?/, '');
        button.setAttribute('aria-label', names[id] + '，板端菜单 ' + id);
        button.setAttribute('aria-pressed', String(id === selected));
        list.append(button);
      }
    }

    function renderParams() {
      const draft = drafts.get(selected) || {};
      const params = get('params');
      params.replaceChildren();
      if (selected === 1) {
        params.innerHTML = '<label>32 位机器码 <small>1～64 条，十进制或 0x 十六进制</small><textarea id="raw" rows="3" spellcheck="false" required></textarea></label><label>回读 DMEM 字节地址 <small>0～252，4 字节对齐；−1 跳过</small><input id="read" type="number" min="-1" max="252" required></label>';
        get('raw').value = draft.raw ?? rawDefault;
        get('read').value = draft.read ?? '-1';
      } else if (selected === 14) {
        Sim.defaultPair.forEach((defaults,slot) => {
          const group = document.createElement('div');
          group.className = 'pair-operation';
          const operation = document.createElement('select');
          operation.id = 'op' + slot;
          const label = document.createElement('label');
          label.textContent = slot ? '第二组 → DMEM[0x04]' : '第一组 → x12';
          for (let code=2; code<=13; code++) operation.add(new Option(names[code],code));
          operation.value = draft[operation.id] ?? defaults.choice;
          label.append(operation);
          group.append(label);
          const code = Number(operation.value);
          for (const field of code>=12 ? [] : code===11 ? ['a'] : ['a','b']) {
            const input = document.createElement('input');
            input.type='number'; input.required=true; input.min=0;
            input.max = field==='b' && [7,8].includes(code) ? 31 : 2047;
            input.id = field + slot;
            input.value = draft[input.id] ?? defaults[field];
            const caption = document.createElement('label');
            caption.textContent = field.toUpperCase() + '（0～' + input.max + '）';
            caption.append(input);
            group.append(caption);
          }
          params.append(group);
        });
      } else if (selected >= 2 && selected <= 11) {
        const shift = selected === 7 || selected === 8;
        const labelB = shift ? '移位位数 B' : selected === 10 ? '立即数 B' : '操作数 B';
        params.innerHTML = '<label>操作数 A <small>0～2047</small><input id="a" type="number" min="0" max="2047" required></label>';
        if (selected !== 11) {
          params.insertAdjacentHTML('beforeend', '<label>' + labelB + ' <small>0～' + (shift ? 31 : 2047) + '</small><input id="b" type="number" min="0" max="' + (shift ? 31 : 2047) + '" required></label>');
          get('b').value = draft.b ?? '4';
        }
        get('a').value = draft.a ?? '3';
      }
      params.classList.toggle('raw-fields', selected === 1);
    }

    function argsFromInputs() {
      const args = {choice: selected};
      if (selected === 14) {
        args.pair = [0,1].map(slot => ({choice:Number(get('op'+slot).value),
          a:get('a'+slot)?.valueAsNumber,b:get('b'+slot)?.valueAsNumber}));
      }
      if (selected === 1) {
        const tokens = get('raw').value.trim().split(/[\s,，]+/);
        if (tokens.length > 64 || tokens.some(t => !/^(0x[\da-f]+|\d+)$/i.test(t) || Number(t) > 0xffffffff)) {
          throw Error('请输入 1～64 条有效的无符号 32 位机器码。');
        }
        args.words = tokens.map(Number);
        args.address = get('read').valueAsNumber;
        if (!Number.isInteger(args.address) || (args.address !== -1 && (args.address < 0 || args.address > 252 || args.address % 4))) {
          throw Error('回读地址须为 0～252 之间 4 的倍数，或填 −1 跳过。');
        }
      } else {
        for (const key of ['a', 'b']) {
          const input = get(key);
          if (!input) continue;
          if (!input.validity.valid) throw Error('请将' + (key === 'a' ? ' A ' : ' B ') + '设为 0～' + input.max + ' 的整数。');
          args[key] = input.valueAsNumber;
        }
      }
      return args;
    }

    function updateTarget() {
      const hw = connected();
      get('formNote').textContent = hw ? '运行位置 · 开发板串口' : '运行位置 · 浏览器离线';
      get('formNote').classList.toggle('board-target', hw);
      get('run').textContent = selected === 0 ? '退出板端程序' : hw ? '发送到开发板 →' : '运行模拟 →';
      get('run').disabled = !valid || (selected === 0 && !hw);
      if (selected === 0) get('formNote').textContent = hw ? '已连接开发板' : '连接开发板后可退出板端程序';
    }

    function preview() {
      const error = get('inputError');
      error.hidden = true;
      valid = true;
      get('programPreview').hidden = selected === 0;
      if (selected !== 0) {
        try {
          const args = argsFromInputs();
          const words = Sim.program(args);
          if (selected===14) {
            example=Sim.run(args);
            keyCycle=example.frames.findIndex(keyFrames[14]);
            get('cyclePreview').hidden=keyCycle<0;
            if (keyCycle>=0) showPreviewCycle(0);
          }
          get('wordCount').textContent = words.length + ' 条 · ' + words.length * 4 + ' 字节';
          const lines = document.createDocumentFragment();
          words.forEach((word, i) => {
            const offset = document.createElement('span');
            offset.className = 'instruction-offset';
            offset.textContent = '0x' + (i * 4).toString(16).toUpperCase().padStart(2, '0');
            lines.append(offset, '    ' + Sim.decode(word) + (i === words.length - 1 ? '' : '\n'));
          });
          get('programLines').replaceChildren(lines);
        } catch (e) {
          valid = false;
          get('wordCount').textContent = '';
          get('programLines').textContent = '等待有效输入';
          error.textContent = e.message;
          error.hidden = false;
        }
      }
      updateTarget();
    }

    function select(id) {
      selected = id;
      get('menuNumber').textContent = '板端菜单 ' + String(id).padStart(2, '0');
      get('experimentName').textContent = names[id];
      get('experimentHint').textContent = entries[id][1];
      for (const button of get('experimentList').children) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.experiment) === id));
      }
      renderParams();
      example = keyFrames[id] ? Sim.run({choice: id}) : null;
      keyCycle = example ? example.frames.findIndex(keyFrames[id]) : -1;
      get('cyclePreview').hidden = keyCycle === -1;
      if (keyCycle >= 0) showPreviewCycle(0);
      preview();
      get('programLines').scrollTop = 0;
    }

    groups.forEach((group, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = group.label;
      button.onclick = () => {
        if (category === i) return;
        category = i;
        const id = group.ids.includes(selected) ? selected : group.ids[0];
        renderList();
        select(id);
        dialog.querySelector('.catalog-scroll').scrollTop = 0;
      };
      get('groups').append(button);
    });
    get('experimentList').onclick = event => {
      const button = event.target.closest('[data-experiment]');
      if (!button) return;
      select(Number(button.dataset.experiment));
      if (matchMedia('(max-width: 680px)').matches) {
        dialog.querySelector('.experiment-detail').scrollIntoView({block: 'start'});
      }
    };
    get('params').oninput = event => {
      const saved = drafts.get(selected) || {};
      saved[event.target.id] = event.target.value;
      drafts.set(selected, saved);
      if (event.target.tagName==='SELECT') renderParams();
      preview();
    };
    get('inputs').onsubmit = event => {
      event.preventDefault();
      preview();
      if (get('run').disabled) return;
      const args = argsFromInputs();
      dialog.close();
      execute(args);
    };
    return {
      open(current) {
        const id = Number.isInteger(current) && current >= 0 && current < names.length ? current : 15;
        category = groups.findIndex(group => group.ids.includes(id));
        renderList();
        select(id);
        dialog.showModal();
        dialog.querySelector('.catalog-scroll').scrollTop = 0;
        get('groups').children[category].focus({preventScroll: true});
      },
      updateTarget,
    };
  }
  return {mount, shortHints};
})();
