import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PDF_COMPRESS_PRESETS,
  clampCustomWidth,
  clampQualityPercent,
  computeImageResizeDimensions,
  computeSavingsSummary,
  getPdfPageRenderScale,
  pointsToMm,
} from './compress-engine.js';

test('clampQualityPercent dan clampCustomWidth menjaga batas aman', () => {
  assert.equal(clampQualityPercent(5), 10);
  assert.equal(clampQualityPercent(78.4), 78);
  assert.equal(clampQualityPercent(140), 100);
  assert.equal(clampQualityPercent('bukan-angka'), 75);

  assert.equal(clampCustomWidth(20), 64);
  assert.equal(clampCustomWidth(1280), 1280);
  assert.equal(clampCustomWidth(99999), 8192);
  assert.equal(clampCustomWidth(''), null);
});

test('computeImageResizeDimensions menjaga rasio aspek dan tidak memperbesar gambar kecil', () => {
  const orig = computeImageResizeDimensions(1200, 800, null);
  assert.deepEqual(orig, { width: 1200, height: 800, resized: false });

  const noUpscale = computeImageResizeDimensions(800, 600, 1920);
  assert.deepEqual(noUpscale, { width: 800, height: 600, resized: false });

  const scaled = computeImageResizeDimensions(4000, 2000, 1280);
  assert.deepEqual(scaled, { width: 1280, height: 640, resized: true });

  const portrait = computeImageResizeDimensions(2000, 4000, 800);
  assert.deepEqual(portrait, { width: 800, height: 1600, resized: true });
});

test('getPdfPageRenderScale dan pointsToMm menghitung skala dan ukuran cetak akurat', () => {
  const ringan = getPdfPageRenderScale(595.28, 841.89, 'ringan');
  const sedang = getPdfPageRenderScale(595.28, 841.89, 'sedang');
  const kuat = getPdfPageRenderScale(595.28, 841.89, 'kuat');

  assert.ok(ringan > sedang && sedang > kuat);
  assert.ok(kuat >= 0.6 && ringan <= 2.8);
  assert.ok(PDF_COMPRESS_PRESETS.kuat.jpegQuality < PDF_COMPRESS_PRESETS.ringan.jpegQuality);

  // A4: 595.28 x 841.89 pt ≈ 210 x 297 mm
  assert.ok(Math.abs(pointsToMm(595.28) - 210) < 0.2);
  assert.ok(Math.abs(pointsToMm(841.89) - 297) < 0.2);
});

test('computeSavingsSummary memformat penghematan dan kenaikan ukuran dengan jujur', () => {
  const smaller = computeSavingsSummary(4.2 * 1024 * 1024, 380 * 1024);
  assert.equal(smaller.isSmaller, true);
  assert.equal(smaller.savedPercent, 91);
  assert.equal(smaller.label, '4,20 MB → 380,0 KB, hemat 91%');

  const larger = computeSavingsSummary(100 * 1024, 150 * 1024);
  assert.equal(larger.isSmaller, false);
  assert.equal(larger.savedPercent, -50);
  assert.equal(larger.label, '100,0 KB → 150,0 KB, ukuran naik 50%');

  const same = computeSavingsSummary(2048, 2048);
  assert.equal(same.isSame, true);
  assert.equal(same.label, '2,0 KB → 2,0 KB (ukuran sama)');
});
