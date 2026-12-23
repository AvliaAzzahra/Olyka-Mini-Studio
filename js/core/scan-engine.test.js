import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyScanFilter,
  computeOutputSize,
  computePerspectiveTransform,
  detectDocumentCorners,
  fitImageToPdfPage,
  orderCorners,
  solveLinearSystem,
  warpPerspectiveImageData,
} from './scan-engine.js';

test('orderCorners selalu mengurutkan sebagai kiri-atas, kanan-atas, kanan-bawah, kiri-bawah', () => {
  const shuffled = [
    { x: 0.9, y: 0.85 }, // BR
    { x: 0.12, y: 0.88 }, // BL
    { x: 0.88, y: 0.15 }, // TR
    { x: 0.1, y: 0.1 }, // TL
  ];
  const ordered = orderCorners(shuffled);
  assert.deepEqual(ordered, [
    { x: 0.1, y: 0.1 },
    { x: 0.88, y: 0.15 },
    { x: 0.9, y: 0.85 },
    { x: 0.12, y: 0.88 },
  ]);
});

test('solveLinearSystem dan computePerspectiveTransform akurat untuk transformasi identitas dan skala', () => {
  const sol = solveLinearSystem(
    [
      [2, 1],
      [1, -1],
    ],
    [5, 1]
  );
  assert.ok(Math.abs(sol[0] - 2) < 1e-6);
  assert.ok(Math.abs(sol[1] - 1) < 1e-6);

  const src = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 200 },
    { x: 0, y: 200 },
  ];
  const dst = [
    { x: 10, y: 20 },
    { x: 210, y: 20 },
    { x: 210, y: 420 },
    { x: 10, y: 420 },
  ];
  const H = computePerspectiveTransform(src, dst);
  const mapPoint = (u, v) => {
    const d = H[6] * u + H[7] * v + H[8];
    return { x: (H[0] * u + H[1] * v + H[2]) / d, y: (H[3] * u + H[4] * v + H[5]) / d };
  };
  const p = mapPoint(50, 100);
  assert.ok(Math.abs(p.x - 110) < 1e-5);
  assert.ok(Math.abs(p.y - 220) < 1e-5);
});

test('warpPerspectiveImageData meluruskan sudut dengan bersih tanpa piksel kosong', () => {
  const srcW = 40;
  const srcH = 40;
  const src = new Uint8ClampedArray(srcW * srcH * 4);
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const i = (y * srcW + x) * 4;
      // Bagian kiri biru, bagian kanan merah
      const isLeft = x < 20;
      src[i] = isLeft ? 20 : 220;
      src[i + 1] = 40;
      src[i + 2] = isLeft ? 220 : 30;
      src[i + 3] = 255;
    }
  }
  const fullCorners = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const out = warpPerspectiveImageData(src, srcW, srcH, fullCorners, 20, 20);
  assert.equal(out.length, 20 * 20 * 4);
  // Piksel kiri harus tetap kebiruan
  assert.ok(out[2] > out[0]);
  // Piksel kanan baris pertama harus tetap kemerahan
  const rightIdx = 19 * 4;
  assert.ok(out[rightIdx] > out[rightIdx + 2]);
});

test('applyScanFilter mode hitam-putih adaptif mempertahankan teks gelap di bawah bayangan', () => {
  const w = 64;
  const h = 48;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Kertas lebih gelap di kiri (bayangan), lebih terang di kanan
      const paper = x < 32 ? 120 : 230;
      const isInk = (x === 16 || x === 48) && y >= 10 && y <= 38;
      const v = isInk ? paper * 0.25 : paper;
      const i = (y * w + x) * 4;
      src[i] = v;
      src[i + 1] = v;
      src[i + 2] = v;
      src[i + 3] = 255;
    }
  }

  const bw = applyScanFilter(src, w, h, 'bw', 50);
  // Teks di area berbayang tetap hitam
  assert.equal(bw[(24 * w + 16) * 4], 16);
  // Kertas di area berbayang tetap putih bersih
  assert.equal(bw[(24 * w + 8) * 4], 255);
  // Teks di area terang tetap hitam
  assert.equal(bw[(24 * w + 48) * 4], 16);

  const abu = applyScanFilter(src, w, h, 'abu', 50);
  assert.equal(abu[0], abu[1]);
  assert.equal(abu[1], abu[2]);

  const cerah = applyScanFilter(src, w, h, 'cerah', 50);
  assert.ok(cerah[(24 * w + 8) * 4] > 200);
});

test('detectDocumentCorners mengenali kertas putih di meja gelap dan fallback pada gambar polos', () => {
  const w = 100;
  const h = 80;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = x >= 20 && x <= 80 && y >= 15 && y <= 65;
      const v = inside ? 240 : 40;
      const i = (y * w + x) * 4;
      src[i] = v;
      src[i + 1] = v;
      src[i + 2] = v;
      src[i + 3] = 255;
    }
  }

  const detected = detectDocumentCorners(src, w, h);
  assert.equal(detected.autoDetected, true);
  assert.ok(Math.abs(detected.corners[0].x - 0.2) < 0.05);
  assert.ok(Math.abs(detected.corners[2].x - 0.8) < 0.05);

  const uniform = new Uint8ClampedArray(w * h * 4).fill(180);
  const fallback = detectDocumentCorners(uniform, w, h);
  assert.equal(fallback.autoDetected, false);
});

test('computeOutputSize dan fitImageToPdfPage menjaga rasio aspek dan batas ukuran', () => {
  const size = computeOutputSize(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    4000,
    3000,
    2000
  );
  assert.deepEqual(size, { width: 2000, height: 1500 });

  const fit = fitImageToPdfPage(1000, 2000, 210, 297, 10);
  assert.ok(fit.width <= 190.001 && fit.height <= 277.001);
  assert.ok(Math.abs(fit.width / fit.height - 0.5) < 0.001);
  assert.ok(Math.abs(fit.x - (210 - fit.width) / 2) < 0.001);
});
