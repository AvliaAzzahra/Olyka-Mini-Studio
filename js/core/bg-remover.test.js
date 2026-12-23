import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colorDistance,
  compositeOnBackground,
  detectEdgeDominantColor,
  hexToRgb,
  removeSolidBackground,
  rgbToHex,
} from './bg-remover.js';

function makeBoxScene() {
  // Gambar 20x20: latar putih, kotak hitam 4..15, lubang putih 8..11 di tengah kotak
  const w = 20;
  const h = 20;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inBox = x >= 4 && x <= 15 && y >= 4 && y <= 15;
      const inHole = x >= 8 && x <= 11 && y >= 8 && y <= 11;
      const v = inBox && !inHole ? 25 : 252;
      const i = (y * w + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { w, h, data };
}

test('hexToRgb dan rgbToHex mengonversi warna dengan aman', () => {
  assert.deepEqual(hexToRgb('#F49AB9'), { r: 244, g: 154, b: 185 });
  assert.deepEqual(hexToRgb('#fff'), { r: 255, g: 255, b: 255 });
  assert.equal(rgbToHex(244, 154, 185), '#f49ab9');
  assert.ok(colorDistance(255, 255, 255, 255, 255, 255) === 0);
  assert.ok(colorDistance(255, 0, 0, 0, 0, 255) > 300);
});

test('detectEdgeDominantColor menemukan warna latar tepi foto', () => {
  const { w, h, data } = makeBoxScene();
  const dom = detectEdgeDominantColor(data, w, h);
  assert.equal(dom.r, 252);
  assert.equal(dom.g, 252);
  assert.equal(dom.b, 252);
  assert.equal(dom.hex, '#fcfcfc');
});

test('removeSolidBackground mode flood menjaga lubang dalam, mode global menghapusnya', () => {
  const { w, h, data } = makeBoxScene();

  const floodRes = removeSolidBackground(data, w, h, {
    targetRgb: { r: 255, g: 255, b: 255 },
    tolerance: 20,
    feather: 0,
    mode: 'flood',
  });
  // Sudut luar (0,0) jadi transparan
  assert.equal(floodRes.data[3], 0);
  // Lubang putih tertutup di tengah (10,10) tetap solid
  assert.equal(floodRes.data[(10 * w + 10) * 4 + 3], 255);
  // Kotak hitam (5,5) tetap solid
  assert.equal(floodRes.data[(5 * w + 5) * 4 + 3], 255);
  assert.ok(floodRes.removedRatio > 0.5 && floodRes.removedRatio < 0.7);

  const globalRes = removeSolidBackground(data, w, h, {
    targetRgb: { r: 255, g: 255, b: 255 },
    tolerance: 20,
    feather: 0,
    mode: 'global',
  });
  // Pada mode global, lubang putih di tengah (10,10) ikut transparan
  assert.equal(globalRes.data[(10 * w + 10) * 4 + 3], 0);
  assert.equal(globalRes.data[(5 * w + 5) * 4 + 3], 255);
});

test('compositeOnBackground mengisi piksel transparan dengan warna latar pilihan', () => {
  const src = new Uint8ClampedArray([
    0, 0, 0, 0, // transparan
    10, 20, 30, 255, // opak
  ]);
  const out = compositeOnBackground(src, 2, 1, '#FFE0EA');
  assert.deepEqual(Array.from(out.slice(0, 4)), [255, 224, 234, 255]);
  assert.deepEqual(Array.from(out.slice(4, 8)), [10, 20, 30, 255]);
});
