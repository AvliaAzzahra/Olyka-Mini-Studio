// Utilitas bersama ekstraksi teks PDF memakai pdf.js (4.10.38) dengan isEvalSupported: false

import {
  buildStructuredBlocks,
  groupTextItemsIntoLines,
  isScannedPdf,
} from '../core/doc-parser.js';
import { loadPdfJs } from '../core/lazy-loader.js';

/**
 * Mengekstrak struktur judul, paragraf, dan daftar dari berkas PDF.
 * Melempar error ramah berbahasa Indonesia jika terkunci sandi, rusak, atau hasil scan.
 */
export async function extractPdfStructure(file, { includePageBreaks = false, onProgress = () => {} } = {}) {
  const pdfjsLib = await loadPdfJs(onProgress);

  onProgress(32, 'Baca PDF…');
  const arrayBuffer = await file.arrayBuffer();
  const data = new Uint8Array(arrayBuffer);

  let pdfDoc = null;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data,
      // Matikan evaluasi dinamis untuk mitigasi keamanan (termasuk CVE-2024-4367)
      isEvalSupported: false,
      useSystemFonts: true,
      disableFontFace: true,
    });
    pdfDoc = await loadingTask.promise;

    const totalPages = pdfDoc.numPages;
    const pagesLines = [];

    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const pct = Math.round(35 + (pageNum / Math.max(1, totalPages)) * 45);
      onProgress(pct, `Baca hal. ${pageNum}/${totalPages}…`);

      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines = groupTextItemsIntoLines(textContent.items);
      pagesLines.push(lines);
      if (typeof page.cleanup === 'function') page.cleanup();
    }

    const { bodyFontSize, blocks } = buildStructuredBlocks(pagesLines, { includePageBreaks });

    if (isScannedPdf(blocks)) {
      const scanErr = new Error(
        'PDF ini kayaknya hasil scan/gambar doang (nggak ada teksnya). Rapiin lewat Scan Dokumen atau OCR dulu ya.'
      );
      scanErr.code = 'SCANNED_PDF';
      throw scanErr;
    }

    return {
      totalPages,
      bodyFontSize,
      blocks,
    };
  } catch (err) {
    if (err?.code === 'SCANNED_PDF') throw err;
    if (err?.name === 'PasswordException') {
      throw new Error('PDF ini dikunci password. Buka dulu kuncinya ya.');
    }
    if (err?.name === 'InvalidPDFException') {
      throw new Error('File PDF-nya kayaknya rusak. Coba download ulang aslinya.');
    }
    throw new Error(err?.message || 'Gagal baca PDF. Cek filenya nggak rusak ya.');
  } finally {
    if (pdfDoc && typeof pdfDoc.destroy === 'function') {
      try {
        await pdfDoc.destroy();
      } catch {
        // Abaikan error pembersihan worker
      }
    }
  }
}
