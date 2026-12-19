'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const photo = byId('photo'), mask = byId('mask'), result = byId('result');
  const threshold = byId('threshold'), invert = byId('invert'), file = byId('file');
  const sizes = document.querySelectorAll('input[name=size]');
  let source, current, revision = 0, timer;
  let col = 1, row = 1;

  // Original local test fixture. It takes the same PNG decoding path as an upload.
  async function cat() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 640;
    const c = canvas.getContext('2d');
    c.scale(4, 4);
    c.fillStyle = '#ffead1';
    c.fillRect(0, 0, 160, 160);
    c.fillStyle = '#243846';
    c.fill(new Path2D('M23 65 Q17 29 22 15 Q26 9 59 47 Q80 41 101 47 Q134 9 138 15 ' +
      'Q143 29 137 65 Q153 101 129 122 C110 145 50 145 31 122 Q7 101 23 65'));
    for (const side of [-1, 1]) {
      c.save();
      c.translate(80, 0);
      c.scale(side, 1);
      c.fillStyle = '#cf8270';
      c.fill(new Path2D('M36 48 L51 30 L50 57 Z'));
      c.fillStyle = '#ffdf83';
      c.beginPath();
      c.arc(30, 90, 11, 0, 2 * Math.PI);
      c.fill();
      c.fillStyle = '#182f3e';
      c.beginPath();
      c.ellipse(29, 90, 3, 8, 0, 0, 2 * Math.PI);
      c.fill();
      c.strokeStyle = '#182f3e';
      c.lineWidth = 1.6;
      c.lineCap = 'round';
      c.stroke(new Path2D('M48 104 L73 100 M48 109 L72 114'));
      c.strokeStyle = '#f6c5ae';
      c.stroke(new Path2D('M0 106 Q3 115 10 110'));
      c.restore();
    }
    c.fillStyle = '#f6b19b';
    c.fill(new Path2D('M73 101 Q80 98 87 101 L80 108 Z'));
    return new File([await Pet.exportPNG(canvas)], '小猫示例.png', {type: 'image/png'});
  }

  function message(text = '') {
    byId('notice').textContent = text;
    byId('notice').hidden = !text;
  }

  function clearResult(text) {
    result.hidden = true;
    result.getContext('2d').clearRect(0, 0, result.width, result.height);
    byId('saveResult').disabled = true;
    byId('empty').textContent = text;
    byId('stats').textContent = '';
    byId('comparison').textContent = '';
  }

  function render() {
    const {size, bits} = current;
    Pet.draw(mask, bits, size);
    byId('count').textContent = bits.reduce((a, b) => a + b, 0) + ' 个前景像素';
    byId('saveMask').disabled = false;
    clearResult(size === 16 ? '当前模拟器仅支持 8×8。可编辑并导出 16×16 输入掩膜。' : '');
    if (size !== 8) return;
    try {
      const {output, matches, high, low, cycles} = PetTests.simulate8(bits);
      Pet.draw(result, output, size);
      result.hidden = false;
      byId('saveResult').disabled = false;
      byId('stats').textContent = 'DMEM[0x50] = ' + high + ' · x12 = ' + low + ' · ' + cycles + ' 拍';
      byId('comparison').textContent = matches + '/64 像素一致';
      byId('comparison').classList.toggle('fail', matches !== 64);
    } catch (error) {
      clearResult('无法取得模拟结果。' + error.message);
    }
  }

  function refresh(delay = 0) {
    if (!source) return;
    clearTimeout(timer);
    const id = ++revision;
    const size = sizes[0].checked ? 8 : 16;
    const options = {size, threshold: threshold.valueAsNumber, invert: invert.checked};
    byId('value').value = threshold.value;
    byId('grid').style.setProperty('--step', 100 / size + '%');
    byId('filename').textContent = source.name;
    byId('count').textContent = '';
    byId('saveMask').disabled = true;
    current = null;
    col = row = 1;
    markCell();
    message();
    photo.getContext('2d').clearRect(0, 0, photo.width, photo.height);
    mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    clearResult('正在读取…');
    timer = setTimeout(async () => {
      try {
        const prepared = await Pet.prepare(source, options);
        if (id !== revision) return;
        current = prepared;
        photo.width = current.preview.width;
        photo.height = current.preview.height;
        photo.getContext('2d').drawImage(current.preview, 0, 0);
        render();
      } catch (error) {
        if (id !== revision) return;
        current = null;
        clearResult('等待有效图片');
        message(error.message);
      }
    }, delay);
  }

  // The editor operates on the input copy only. Never modify simulator output.
  function flip() {
    current.bits[row * current.size + col] ^= 1;
    render();
  }
  function markCell() {
    byId('grid').replaceChildren();
    if (!current || !mask.matches(':focus-visible')) return;
    const cell = document.createElement('span');
    const step = 100 / current.size;
    Object.assign(cell.style, {position: 'absolute', boxShadow: 'inset 0 0 0 3px #f0ac36',
      left: col * step + '%', top: row * step + '%', width: step + '%', height: step + '%'});
    byId('grid').append(cell);
  }
  mask.onfocus = mask.onblur = markCell;
  mask.onclick = event => {
    if (!current) return;
    const rect = mask.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) * current.size / rect.width);
    const y = Math.floor((event.clientY - rect.top) * current.size / rect.height);
    if (x < 1 || y < 1 || x >= current.size - 1 || y >= current.size - 1) return;
    col = x;
    row = y;
    markCell();
    flip();
  };
  mask.onkeydown = event => {
    if (!current) return;
    const clamp = v => Math.min(current.size - 2, Math.max(1, v));
    switch (event.key) {
      case 'ArrowLeft': col = clamp(col - 1); break;
      case 'ArrowRight': col = clamp(col + 1); break;
      case 'ArrowUp': row = clamp(row - 1); break;
      case 'ArrowDown': row = clamp(row + 1); break;
      case ' ':
      case 'Enter': flip(); break;
      default: return;
    }
    event.preventDefault();
    markCell();
  };

  async function save(canvas, name) {
    if (!current) return;
    const size = current.size;
    try {
      const url = URL.createObjectURL(await Pet.exportPNG(canvas));
      const a = document.createElement('a');
      a.download = 'pet-' + name + '-' + size + 'x' + size + '.png';
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (error) {
      message(error.message);
    }
  }

  async function checkAll() {
    byId('again').disabled = true;
    byId('score').textContent = '运行中…';
    const tests = await PetTests.run();
    byId('reports').replaceChildren(...tests.map(t => {
      const item = document.createElement('li');
      item.textContent = t.ok ? '✓ ' + t.name : '✗ ' + t.name + ' · ' + t.error;
      item.classList.toggle('fail', !t.ok);
      return item;
    }));
    const passed = tests.filter(t => t.ok).length;
    byId('score').textContent = passed + '/' + tests.length + ' 通过';
    byId('score').classList.toggle('fail', passed !== tests.length);
    if (passed !== tests.length) byId('checks').open = true;
    byId('again').disabled = false;
  }

  byId('choose').onclick = () => file.click();
  file.onchange = () => {
    if (!file.files.length) return;
    source = file.files[0];
    file.value = '';
    refresh();
  };
  sizes.forEach(radio => radio.onchange = () => refresh());
  invert.onchange = () => refresh();
  threshold.oninput = () => refresh(90);
  byId('saveMask').onclick = () => save(mask, 'mask');
  byId('saveResult').onclick = () => save(result, 'simulation');
  byId('again').onclick = checkAll;
  cat().then(example => {
    byId('reset').onclick = () => {
      source = example;
      threshold.value = '128';
      invert.checked = false;
      sizes[0].checked = true;
      refresh();
    };
    if (!source) byId('reset').click();
  }).catch(error => message(error.message));
  checkAll();
})();
