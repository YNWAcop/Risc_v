// Classic script. No controls, event listeners or simulator dependencies.
globalThis.Pet = (() => {
  'use strict';

  function checkSize(size) {
    if (size !== 8 && size !== 16) throw new RangeError('图像尺寸只能是 8 或 16。');
  }

  function newCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function context(canvas) {
    const ctx = canvas?.getContext?.('2d');
    if (!ctx) throw new TypeError('需要可用的二维画布。');
    return ctx;
  }

  // Sample from the decoded image on every call. Each cell averages a square
  // of samples so a single hair or bright pixel cannot decide the whole cell.
  function mask(image, size, threshold, invert) {
    const side = Math.min(image.width, image.height);
    const resolution = 512; // Divisible by both grid sizes.
    const ctx = context(newCanvas(resolution, resolution));
    ctx.imageSmoothingEnabled = side > resolution;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2,
                  side, side, 0, 0, resolution, resolution);
    const rgba = ctx.getImageData(0, 0, resolution, resolution).data;
    const bits = new Uint8Array(size * size);
    const step = resolution / size;
    // Skip the outer ring only for inputs. Output rendering must preserve all bits.
    for (let row = 1; row < size - 1; row++) {
      for (let col = 1; col < size - 1; col++) {
        let alpha = 0, light = 0;
        for (let y = row * step; y < (row + 1) * step; y++) {
          let i = (y * resolution + col * step) * 4;
          for (let x = 0; x < step; x++, i += 4) {
            const a = rgba[i + 3];
            alpha += a;
            light += a * (299 * rgba[i] + 587 * rgba[i + 1] + 114 * rgba[i + 2]);
          }
        }
        // Transparent background stays background even with inverted polarity.
        if (alpha < 127.5 * step * step) continue;
        const dark = light < threshold * 1000 * alpha;
        bits[row * size + col] = Number(invert ? !dark : dark);
      }
    }
    return bits;
  }

  async function prepare(file, {size = 8, threshold = 128, invert = false} = {}) {
    checkSize(size);
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
      throw new RangeError('灰度阈值须为 0 到 255 的整数。');
    }
    if (typeof invert !== 'boolean') throw new TypeError('反色参数须为布尔值。');
    if (!(file instanceof Blob) || !file.size || (file.type && !file.type.startsWith('image/'))) {
      throw new TypeError('请选择非空的本地图片文件。');
    }
    let image;
    try {
      image = await createImageBitmap(file, {imageOrientation: 'from-image'});
    } catch {
      throw new Error('无法解码图片，请检查文件或改用 PNG、JPEG、WebP。');
    }
    try {
      // Keep the complete, oriented photo for display, with bounded preview memory.
      const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
      const preview = newCanvas(Math.max(1, Math.round(image.width * scale)),
                                Math.max(1, Math.round(image.height * scale)));
      context(preview).drawImage(image, 0, 0, preview.width, preview.height);
      return {size, bits: mask(image, size, threshold, invert), preview};
    } finally {
      image.close();
    }
  }

  // Use the caller's backing resolution, including non-square canvas sizes.
  function draw(canvas, bits, size) {
    checkSize(size);
    if ((!Array.isArray(bits) && !(bits instanceof Uint8Array)) || bits.length !== size * size) {
      throw new TypeError('像素数组长度须与图像尺寸匹配。');
    }
    for (const bit of bits) {
      if (bit !== 0 && bit !== 1) throw new TypeError('像素值只能是 0 或 1。');
    }
    const ctx = context(canvas);
    const {width, height} = canvas;
    if (width < size || height < size) throw new RangeError('画布宽高不能小于像素网格。');
    ctx.save();
    try {
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#203445';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#71e8cd';
      for (let i = 0; i < bits.length; i++) {
        if (!bits[i]) continue;
        const col = i % size, row = Math.floor(i / size);
        const x = Math.round(col * width / size), y = Math.round(row * height / size);
        ctx.fillRect(x, y, Math.round((col + 1) * width / size) - x,
                          Math.round((row + 1) * height / size) - y);
      }
    } finally {
      ctx.restore();
    }
  }

  function exportPNG(canvas) {
    return new Promise((resolve, reject) => {
      if (!canvas?.width || !canvas?.height || typeof canvas.toBlob !== 'function') {
        throw new TypeError('请选择可导出的非空画布。');
      }
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 编码失败。'));
      }, 'image/png');
    });
  }

  return Object.freeze({prepare, draw, exportPNG});
})();
