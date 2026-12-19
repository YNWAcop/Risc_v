'use strict';

const PetTests = (() => {
  // Asymmetric by design: flips, transposition and a swapped high/low word all fail.
  const rows = [
    '00000000', '01110000', '01111000', '01111100',
    '00101110', '00001100', '00001000', '00000000'
  ];
  const sample = Uint8Array.from(rows.join(''), Number);

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function equalBits(actual, expected) {
    check(actual.length === expected.length, '像素数量不符');
    const index = expected.findIndex((bit, i) => bit !== actual[i]);
    check(index === -1, '像素 ' + index + ' 不符');
  }

  function canvas(width, height) {
    const el = document.createElement('canvas');
    el.width = width;
    el.height = height;
    return el;
  }

  async function fixture(w, h, paint) {
    const el = canvas(w, h);
    paint(el.getContext('2d'));
    const blob = await new Promise(resolve => el.toBlob(resolve, 'image/png'));
    return new File([blob], 'sample.png', {type: 'image/png'});
  }

  function centered(w, h) {
    return fixture(w, h, ctx => {
      const x = (w - 80) / 2, y = (h - 80) / 2;
      ctx.fillRect(0, 0, w, h); // Discard the black strips outside the square.
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, 80, 80);
      ctx.fillStyle = '#000';
      sample.forEach((v, i) => {
        if (v) ctx.fillRect(x + i % 8 * 10, y + Math.floor(i / 8) * 10, 10, 10);
      });
    });
  }

  // Only the test page bridges to B's current 8x8 program and simulator.
  function simulate8(bits) {
    check(bits.length === 64, '模拟器只接收 8×8');
    const input = Array.from(bits);
    const program = Pixels.compile(input);
    const result = Sim.run(program);
    const high = result.memory.find(m => m.address === 0x50)?.value;
    check(Number.isInteger(high) && Number.isInteger(result.x12), '缺少模拟器回读值');
    const output = Uint8Array.from({length: 64}, (_, i) =>
      (i < 32 ? high : result.x12) >>> (31 - i % 32) & 1);
    const matches = Pixels.reference(input).filter((v, i) => v === output[i]).length;
    return {output, matches, high, low: result.x12, cycles: result.stats.cycles};
  }

  async function run() {
    const reports = [];
    async function test(name, fn) {
      try {
        await fn();
        reports.push({name, ok: true});
      } catch (error) {
        reports.push({name, ok: false, error: error.message});
      }
    }
    for (const [label, w, h] of [['横图', 160, 80], ['竖图', 80, 160]]) {
      await test(label + '居中裁剪、原图预览与行序', async () => {
        const {size, bits, preview} = await Pet.prepare(await centered(w, h), {size: 8});
        check(size === 8 && bits instanceof Uint8Array, '输出类型有误');
        check(preview instanceof HTMLCanvasElement && preview.width === w && preview.height === h,
              '预览丢失原图比例或尺寸');
        equalBits(bits, sample);
      });
    }
    await test('16×16 独立采样与零边框', async () => {
      const file = await fixture(160, 160, ctx => {
        ctx.fillRect(0, 0, 160, 160);
        ctx.fillStyle = 'white';
        ctx.fillRect(10, 10, 140, 140);
        ctx.fillStyle = 'black';
        ctx.fillRect(60, 80, 10, 10);
      });
      for (const size of [8, 16]) {
        const {bits} = await Pet.prepare(file, {size, threshold: 128});
        const expected = new Uint8Array(size * size);
        if (size === 16) expected[8 * 16 + 6] = 1;
        equalBits(bits, expected);
      }
    });
    await test('透明底、半透明边缘与反色', async () => {
      const file = await fixture(8, 8, ctx => {
        ctx.fillRect(2, 1, 1, 1);
        ctx.fillStyle = 'white';
        ctx.fillRect(3, 1, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(4, 1, 1, 1);
      });
      for (const invert of [false, true]) {
        const expected = new Uint8Array(64);
        expected[invert ? 11 : 10] = 1;
        equalBits((await Pet.prepare(file, {invert})).bits, expected);
      }
    });
    await test('加权灰度与阈值 0、128、255', async () => {
      const file = await fixture(8, 8, ctx => {
        ['#000', '#808080', '#fff', '#f00', '#0f0', '#00f'].forEach((color, x) => {
          ctx.fillStyle = color;
          ctx.fillRect(x + 1, 2, 1, 1);
        });
      });
      for (const [threshold, row] of [[0, '000000'], [128, '100101'], [255, '110111']]) {
        const {bits} = await Pet.prepare(file, {threshold});
        check(bits.slice(17, 23).join('') === row, '阈值 ' + threshold + ' 分类错误');
      }
    });
    await test('无效文件及越界参数', async () => {
      const valid = await centered(80, 80);
      const invalid = [
        [null], [new Blob()], [new Blob(['text'], {type: 'text/plain'})],
        [new File(['bad'], 'bad.png', {type: 'image/png'})],
        [valid, {size: 12}], [valid, {threshold: -1}], [valid, {threshold: 256}],
        [valid, {threshold: NaN}], [valid, {invert: 'false'}]
      ];
      for (const args of invalid) {
        const rejected = await Pet.prepare(...args).then(() => false, () => true);
        check(rejected, '错误输入被接受');
      }
    });
    await test('重复上传与像素副本隔离', async () => {
      const file = await centered(80, 80);
      const [a, b] = await Promise.all([Pet.prepare(file), Pet.prepare(file)]);
      a.bits[9] ^= 1;
      check(a.preview !== b.preview, '预览被复用');
      equalBits(b.bits, sample);
      equalBits((await Pet.prepare(file)).bits, sample);
    });
    await test('绘制回读像素、保留边框与 PNG 往返', async () => {
      for (const size of [8, 16]) {
        const out = canvas(193, 181);
        const bits = new Uint8Array(size * size);
        bits[0] = bits[size + 3] = bits[bits.length - 1] = 1;
        Pet.draw(out, bits, size);
        const blob = await Pet.exportPNG(out);
        check(blob instanceof Blob && blob.type === 'image/png', 'PNG 类型错误');
        const decoded = await createImageBitmap(blob);
        const ctx = canvas(out.width, out.height).getContext('2d');
        try {
          check(decoded.width === out.width && decoded.height === out.height, 'PNG 尺寸不符');
          ctx.drawImage(decoded, 0, 0);
        } finally {
          decoded.close();
        }
        const rgba = ctx.getImageData(0, 0, out.width, out.height).data;
        bits.forEach((v, i) => {
          const x = Math.floor((i % size + 0.5) * out.width / size);
          const y = Math.floor((Math.floor(i / size) + 0.5) * out.height / size);
          const offset = 4 * (y * out.width + x);
          check(rgba[offset + 1] === (v ? 232 : 52) && rgba[offset + 3] === 255,
                'PNG 像素 ' + i + ' 不符');
        });
      }
    });
    await test('拒绝错误回读数组和空画布', async () => {
      for (const bits of [sample.slice(1), Array(64).fill(2), Array(64)]) {
        let rejected = false;
        try { Pet.draw(canvas(80, 80), bits, 8); } catch { rejected = true; }
        check(rejected, '接受了错误的回读数据');
      }
      check(await Pet.exportPNG(canvas(0, 0)).then(() => false, () => true), '空画布不应导出');
    });
    await test('8×8 固定掩膜经五级模拟器回读', async () => {
      const {bits} = await Pet.prepare(await centered(160, 80), {size: 8});
      const {output, matches} = simulate8(bits);
      check(matches === 64, '回读与参考值不符');
      equalBits(output, Uint8Array.from([
        '00000000', '01110000', '01001000', '01010100',
        '00101010', '00001100', '00001000', '00000000'
      ].join(''), Number));
    });
    await test('默认爱心的寄存器和内存回归', () => {
      const {matches, high, low} = simulate8(Pixels.heart);
      check(matches === 64 && high === 2382402 && low === 1109661696, '爱心回读不符');
    });
    return reports;
  }
  return {run, simulate8};
})();
