import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_BYTES,
  detectFileKind,
  filterTools,
  formatBytes,
  parseRoute,
  validateFileHeader,
} from './validation.js';

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const DOCX_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const FAKE_BYTES = new Uint8Array([0x68, 0x65, 0x6c, 0x6c, 0x6f]);

test('detectFileKind mengenali magic bytes PDF, DOCX, JPEG, PNG, dan WebP', () => {
  assert.equal(detectFileKind(PDF_BYTES), 'pdf');
  assert.equal(detectFileKind(DOCX_BYTES), 'docx');
  assert.equal(detectFileKind(JPEG_BYTES), 'jpeg');
  assert.equal(detectFileKind(PNG_BYTES), 'png');
  assert.equal(detectFileKind(WEBP_BYTES), 'webp');
  assert.equal(detectFileKind(FAKE_BYTES), null);
});

test('validateFileHeader menolak berkas palsu, kosong, atau terlalu besar', () => {
  const spoofed = validateFileHeader({
    name: 'palsu.pdf',
    size: 1200,
    bytes: FAKE_BYTES,
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
  });
  assert.equal(spoofed.ok, false);

  const empty = validateFileHeader({
    name: 'kosong.pdf',
    size: 0,
    bytes: new Uint8Array(),
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
  });
  assert.equal(empty.ok, false);

  const tooBig = validateFileHeader({
    name: 'besar.pdf',
    size: MAX_DOCUMENT_BYTES + 1,
    bytes: PDF_BYTES,
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
  });
  assert.equal(tooBig.ok, false);

  const tooManyPx = validateFileHeader({
    name: 'raksasa.png',
    size: 2 * 1024 * 1024,
    bytes: PNG_BYTES,
    allowedKinds: ['png'],
    maxBytes: MAX_IMAGE_BYTES,
    dimensions: { width: 6000, height: 5000 }, // 30 MP
  });
  assert.equal(tooManyPx.ok, false);
});

test('validateFileHeader menerima berkas valid dan memformat ukuran', () => {
  const okPdf = validateFileHeader({
    name: 'tugas.pdf',
    size: 2048,
    bytes: PDF_BYTES,
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
  });
  assert.equal(okPdf.ok, true);
  assert.equal(okPdf.label, 'PDF');

  const okImg = validateFileHeader({
    name: 'foto.webp',
    size: 512000,
    bytes: WEBP_BYTES,
    allowedKinds: ['jpeg', 'png', 'webp'],
    maxBytes: MAX_IMAGE_BYTES,
    dimensions: { width: 1920, height: 1080 },
  });
  assert.equal(okImg.ok, true);
  assert.equal(okImg.label, 'WebP');

  assert.equal(formatBytes(1024), '1,0 KB');
  assert.equal(formatBytes(1024 * 1024 * 2), '2,00 MB');
});

test('filterTools dan parseRoute bekerja dengan tepat', () => {
  assert.equal(filterTools('pindai').length, 1);
  assert.equal(filterTools('pindai')[0].id, 'scan');
  const scanIds = filterTools('scan').map((t) => t.id);
  assert.ok(scanIds.includes('scan'));
  assert.ok(scanIds.includes('kompres'));
  assert.equal(filterTools('markdown').length, 2);
  assert.equal(filterTools('kompres')[0]?.id, 'kompres');
  assert.equal(filterTools('hd-gambar').length, 0);
  assert.equal(parseRoute('#/hapus-bg').tool?.id, 'hapus-bg');
  assert.equal(parseRoute('#/kompres').tool?.id, 'kompres');
  assert.equal(parseRoute('#/hd-gambar').view, 'home');
  assert.equal(parseRoute('#/tidak-ada').view, 'home');
  assert.equal(parseRoute('#/dokumen').section, 'dokumen');
});
