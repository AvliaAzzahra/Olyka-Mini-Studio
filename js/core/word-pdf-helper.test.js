import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOMPURIFY_CONFIG,
  MARGIN_PRESETS,
  PAPER_PRESETS,
  buildPrintDocumentHtml,
  escapeHtmlText,
  summarizeWordHtml,
} from './word-pdf-helper.js';

test('DOMPURIFY_CONFIG memblokir tag dan atribut berbahaya serta membatasi URI aman', () => {
  assert.ok(DOMPURIFY_CONFIG.FORBID_TAGS.includes('script'));
  assert.ok(DOMPURIFY_CONFIG.FORBID_TAGS.includes('iframe'));
  assert.ok(DOMPURIFY_CONFIG.FORBID_TAGS.includes('svg'));
  assert.ok(!DOMPURIFY_CONFIG.ALLOWED_TAGS.includes('script'));
  assert.ok(!DOMPURIFY_CONFIG.ALLOWED_ATTR.includes('onerror'));
  assert.equal(DOMPURIFY_CONFIG.ALLOW_DATA_ATTR, false);

  const uriRe = DOMPURIFY_CONFIG.ALLOWED_URI_REGEXP;
  assert.equal(uriRe.test('https://example.com'), true);
  assert.equal(uriRe.test('mailto:user@example.com'), true);
  assert.equal(uriRe.test('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(uriRe.test('javascript:alert(1)'), false);
  assert.equal(uriRe.test('data:text/html,<script>alert(1)</script>'), false);
});

test('escapeHtmlText mengamankan karakter HTML khusus', () => {
  assert.equal(
    escapeHtmlText('<script>"uji" & \'aman\'</script>'),
    '&lt;script&gt;&quot;uji&quot; &amp; &#39;aman&#39;&lt;/script&gt;'
  );
});

test('buildPrintDocumentHtml menyusun aturan @page sesuai kertas, margin, orientasi tanpa script', () => {
  const html = buildPrintDocumentHtml({
    safeBodyHtml: '<h1>Judul Dokumen</h1><p>Isi paragraf.</p>',
    title: 'Laporan <Uji>',
    paperKey: 'letter',
    marginKey: 'wide',
    orientation: 'landscape',
  });

  assert.match(html, /size:\s*Letter landscape;/);
  assert.match(html, /margin:\s*28mm;/);
  assert.ok(html.includes('<title>Laporan &lt;Uji&gt;</title>'));
  assert.ok(!html.includes('<script'));
  assert.equal(PAPER_PRESETS.a4.cssSize, 'A4');
  assert.equal(MARGIN_PRESETS.normal.mm, 20);
});

test('summarizeWordHtml menghitung kata, judul, tabel, dan gambar', () => {
  const summary = summarizeWordHtml(
    '<h1>Halo Dunia</h1><p>Satu dua tiga.</p><table><tr><td>A</td></tr></table><img src="data:image/png;base64,AA==" alt="logo">'
  );
  assert.deepEqual(summary, {
    words: 6,
    headings: 1,
    tables: 1,
    images: 1,
  });
});
