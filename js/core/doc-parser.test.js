import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blocksToMarkdown,
  buildSafeOutputName,
  buildStructuredBlocks,
  convertTableMatrixToMarkdown,
  detectBodyFontSize,
  groupTextItemsIntoLines,
  isScannedPdf,
  summarizeBlocks,
} from './doc-parser.js';

test('groupTextItemsIntoLines menyatukan fragmen sebaris dan mengurutkan atas ke bawah', () => {
  const items = [
    { str: 'Baris', transform: [12, 0, 0, 12, 10, 700], width: 28, height: 12 },
    { str: 'pertama', transform: [12, 0, 0, 12, 44, 700], width: 40, height: 12 },
    { str: 'Judul', transform: [20, 0, 0, 20, 10, 760], width: 50, height: 20, fontName: 'Bold' },
  ];

  const lines = groupTextItemsIntoLines(items);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, 'Judul');
  assert.equal(lines[1].text, 'Baris pertama');
  assert.equal(lines[0].isBold, true);
});

test('detectBodyFontSize dan buildStructuredBlocks mengenali judul, daftar, dan paragraf gabungan', () => {
  const pageLines = [
    { text: 'Bab Satu', y: 760, fontSize: 20, isBold: true },
    { text: 'Ini adalah kalimat pertama yang', y: 720, fontSize: 12, isBold: false },
    { text: 'berlanjut di baris berikutnya.', y: 704, fontSize: 12, isBold: false },
    { text: '• Poin pertama', y: 676, fontSize: 12, isBold: false },
    { text: '• Poin kedua', y: 660, fontSize: 12, isBold: false },
    { text: '1. Langkah awal', y: 632, fontSize: 12, isBold: false },
    { text: '2. Langkah akhir', y: 616, fontSize: 12, isBold: false },
  ];

  assert.equal(detectBodyFontSize(pageLines), 12);
  const { blocks } = buildStructuredBlocks([pageLines]);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[1].text, 'Ini adalah kalimat pertama yang berlanjut di baris berikutnya.');
  assert.equal(blocks[2].type, 'bullet');
  assert.equal(blocks[2].text, 'Poin pertama');
  assert.equal(blocks[4].type, 'ordered');
  assert.equal(blocks[4].text, 'Langkah awal');

  const md = blocksToMarkdown(blocks);
  assert.match(md, /^# Bab Satu/m);
  assert.match(md, /- Poin pertama/);
  assert.match(md, /1\. Langkah awal/);

  const summary = summarizeBlocks(blocks);
  assert.equal(summary.headings, 1);
  assert.equal(summary.paragraphs, 1);
  assert.equal(summary.listItems, 4);
});

test('isScannedPdf mendeteksi PDF tanpa teks', () => {
  assert.equal(isScannedPdf([]), true);
  assert.equal(isScannedPdf([{ type: 'paragraph', text: 'abc' }]), true);
  assert.equal(isScannedPdf([{ type: 'paragraph', text: 'Dokumen ini punya cukup teks.' }]), false);
});

test('convertTableMatrixToMarkdown membentuk tabel GFM dan mengamankan karakter pipe', () => {
  const md = convertTableMatrixToMarkdown([
    ['Nama', 'Status'],
    ['Olyka | Web', 'Aktif'],
    ['Kucing', 'Kenyang'],
  ]);
  assert.equal(
    md,
    '| Nama | Status |\n| --- | --- |\n| Olyka \\| Web | Aktif |\n| Kucing | Kenyang |'
  );
});

test('buildSafeOutputName mengganti ekstensi dan membersihkan karakter ilegal', () => {
  assert.equal(buildSafeOutputName('Laporan: 2026?.pdf', 'docx'), 'Laporan- 2026-.docx');
  assert.equal(buildSafeOutputName('catatan.docx', '.md'), 'catatan.md');
});
