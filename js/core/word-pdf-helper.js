// Helper murni untuk fitur Word ke PDF (konfigurasi DOMPurify ketat & HTML cetak @page).
// Tidak bergantung pada DOM sehingga dapat diuji langsung dengan node:test.

export const PAPER_PRESETS = {
  a4: { label: 'A4 (210 × 297 mm)', cssSize: 'A4', widthMm: 210, heightMm: 297 },
  letter: { label: 'Letter (216 × 279 mm)', cssSize: 'Letter', widthMm: 216, heightMm: 279 },
};

export const MARGIN_PRESETS = {
  narrow: { label: 'Sempit (12 mm)', mm: 12 },
  normal: { label: 'Normal (20 mm)', mm: 20 },
  wide: { label: 'Lebar (28 mm)', mm: 28 },
};

export const ORIENTATION_PRESETS = {
  portrait: { label: 'Tegak (Potret)', css: 'portrait' },
  landscape: { label: 'Mendatar (Lanskap)', css: 'landscape' },
};

/**
 * Daftar izin ketat DOMPurify untuk konten dokumen Word hasil mammoth.
 * Memblokir skrip, iframe, form, SVG, gaya inline berbahaya, serta skema URL tak aman.
 */
export const DOMPURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'sub',
    'sup',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    'a',
    'img',
    'hr',
    'span',
    'div',
  ],
  ALLOWED_ATTR: ['href', 'title', 'src', 'alt', 'colspan', 'rowspan', 'id'],
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'svg', 'math'],
  FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover'],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|#|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i,
};

/**
 * Melakukan escape teks biasa agar aman disisipkan ke elemen <title> atau atribut HTML.
 */
export function escapeHtmlText(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Menghitung ringkasan ringan isi dokumen dari HTML yang sudah disanitasi.
 */
export function summarizeWordHtml(html) {
  const source = String(html || '');
  const headings = (source.match(/<h[1-6]\b/gi) || []).length;
  const tables = (source.match(/<table\b/gi) || []).length;
  const images = (source.match(/<img\b/gi) || []).length;
  const plain = source
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = plain ? plain.split(' ').length : 0;
  return { words, headings, tables, images };
}

/**
 * Membangun dokumen HTML siap cetak (tanpa tag <script> sama sekali) dengan aturan @page.
 */
export function buildPrintDocumentHtml({
  safeBodyHtml,
  title = 'Dokumen Word — Olyka',
  paperKey = 'a4',
  marginKey = 'normal',
  orientation = 'portrait',
}) {
  const paper = PAPER_PRESETS[paperKey] || PAPER_PRESETS.a4;
  const margin = MARGIN_PRESETS[marginKey] || MARGIN_PRESETS.normal;
  const orient = ORIENTATION_PRESETS[orientation] || ORIENTATION_PRESETS.portrait;
  const safeTitle = escapeHtmlText(title);

  // Hitung lebar kertas agar pratinjau di layar menyerupai lembar fisik sesungguhnya.
  const sheetWidthMm = orient.css === 'landscape' ? paper.heightMm : paper.widthMm;
  const sheetMinHeightMm = orient.css === 'landscape' ? paper.widthMm : paper.heightMm;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>${safeTitle}</title>
  <style>
    @page {
      size: ${paper.cssSize} ${orient.css};
      margin: ${margin.mm}mm;
    }

    * {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      color: #1f1b1d;
      font-family: "Poppins", "Liberation Sans", system-ui, -apple-system, "Segoe UI", Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.55;
      background: #f2f2f2;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .doc-sheet {
      width: min(100%, ${sheetWidthMm}mm);
      min-height: ${Math.min(sheetMinHeightMm, 220)}mm;
      margin: 16px auto;
      padding: ${margin.mm}mm;
      background: #ffffff;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.1);
      overflow-wrap: anywhere;
    }

    h1, h2, h3, h4, h5, h6 {
      color: #191316;
      line-height: 1.28;
      margin: 1.15em 0 0.45em;
      break-after: avoid;
      page-break-after: avoid;
    }

    h1 { font-size: 20pt; margin-top: 0; }
    h2 { font-size: 15pt; }
    h3 { font-size: 12.5pt; }

    p {
      margin: 0 0 0.72em;
    }

    ul, ol {
      margin: 0 0 0.8em;
      padding-left: 1.45em;
    }

    li {
      margin-bottom: 0.25em;
    }

    blockquote {
      margin: 0.9em 0;
      padding: 0.55em 1em;
      border-left: 3px solid #9d7f8b;
      background: #faf7f8;
      color: #3d3136;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.95em 0;
      font-size: 10pt;
    }

    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    th, td {
      border: 1px solid #bfb6ba;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }

    th {
      background: #f5eff2;
      font-weight: 700;
    }

    img {
      max-width: 100%;
      height: auto;
      display: inline-block;
      margin: 0.4em 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    a {
      color: #3a5b8c;
      text-decoration: underline;
    }

    pre, code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 9.5pt;
      background: #f6f4f5;
      border-radius: 4px;
    }

    pre {
      padding: 10px 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    code {
      padding: 1px 4px;
    }

    hr {
      border: 0;
      border-top: 1px solid #d7cfd3;
      margin: 1.2em 0;
    }

    @media print {
      html, body {
        background: #ffffff;
      }

      .doc-sheet {
        width: auto;
        min-height: 0;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <article class="doc-sheet">
    ${safeBodyHtml}
  </article>
</body>
</html>`;
}
