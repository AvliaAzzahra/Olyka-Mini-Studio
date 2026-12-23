// Fitur PDF ke Word (.docx) — ekstraksi teks pdf.js lalu susun dokumen dengan pustaka docx

import {
  blocksToMarkdown,
  buildSafeOutputName,
  summarizeBlocks,
} from '../core/doc-parser.js';
import { loadDocx } from '../core/lazy-loader.js';
import { extractPdfStructure } from './pdf-extract.js';

/**
 * Membangun paragraf docx dari blok terstruktur hasil ekstraksi PDF.
 */
function buildDocxChildren(docx, blocks) {
  const { HeadingLevel, PageBreak, Paragraph, TextRun } = docx;
  const children = [];

  for (const block of blocks) {
    if (block.type === 'pageBreak') {
      children.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }

    if (block.type === 'heading') {
      const headingMap = {
        1: HeadingLevel.HEADING_1,
        2: HeadingLevel.HEADING_2,
        3: HeadingLevel.HEADING_3,
      };
      children.push(
        new Paragraph({
          text: block.text,
          heading: headingMap[block.level] || HeadingLevel.HEADING_2,
          spacing: { before: 220, after: 100 },
        })
      );
      continue;
    }

    if (block.type === 'bullet') {
      children.push(
        new Paragraph({
          text: block.text,
          bullet: { level: 0 },
          spacing: { after: 60 },
        })
      );
      continue;
    }

    if (block.type === 'ordered') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${block.marker || '1.'} `, bold: true }),
            new TextRun(block.text),
          ],
          indent: { left: 360 },
          spacing: { after: 60 },
        })
      );
      continue;
    }

    if (block.type === 'paragraph') {
      children.push(
        new Paragraph({
          children: [new TextRun(block.text)],
          spacing: { after: 120 },
        })
      );
    }
  }

  return children;
}

/**
 * Menjalankan konversi PDF ke berkas Word (.docx) lengkap dengan opsi dan hasil pratinjau.
 */
export function mountPdfKeWord({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  // Opsi sederhana: sertakan pemisah halaman
  optionsSlot.innerHTML = '';
  const optLabel = document.createElement('label');
  optLabel.className = 'tool-check-option';

  const pageBreakCheck = document.createElement('input');
  pageBreakCheck.type = 'checkbox';
  pageBreakCheck.id = 'pdf-word-pagebreak';
  pageBreakCheck.checked = true;

  const optText = document.createElement('span');
  optText.textContent = 'Pisahin per halaman';
  optLabel.append(pageBreakCheck, optText);
  optionsSlot.appendChild(optLabel);

  let currentBlobUrl = null;
  let currentFileName = '';

  const revokeUrl = () => {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
  };

  function renderEmptyResult() {
    resultsSlot.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result-box';
    const text = document.createElement('span');
    text.textContent = 'Drop PDF teks, terus klik Mulai.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.disabled = true;
    btn.textContent = 'Download .docx';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  renderEmptyResult();

  async function convert() {
    const file = getFile();
    if (!file) return;

    revokeUrl();
    onBusy(true);
    cat.setActivity('working', 'Lagi ubah ke Word…');

    try {
      onProgress(5, 'Mulai baca PDF…');
      const [{ totalPages, blocks }, docx] = await Promise.all([
        extractPdfStructure(file, {
          includePageBreaks: pageBreakCheck.checked,
          onProgress,
        }),
        loadDocx(onProgress),
      ]);

      onProgress(86, 'Bikin file Word…');
      const children = buildDocxChildren(docx, blocks);
      const doc = new docx.Document({
        creator: 'Olyka',
        title: buildSafeOutputName(file.name, 'docx').replace(/\.docx$/i, ''),
        sections: [
          {
            properties: {},
            children,
          },
        ],
      });

      onProgress(95, 'Bungkus file .docx…');
      const blob = await docx.Packer.toBlob(doc);
      currentBlobUrl = URL.createObjectURL(blob);
      currentFileName = buildSafeOutputName(file.name, 'docx');

      const summary = summarizeBlocks(blocks);
      const previewText = blocksToMarkdown(blocks).slice(0, 2200);

      resultsSlot.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'result-panel';

      const head = document.createElement('div');
      head.className = 'result-panel-head';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `Beres: ${currentFileName}`;
      const meta = document.createElement('span');
      meta.className = 'result-meta';
      meta.textContent = `${totalPages} hal. · ${summary.headings} judul · ${summary.paragraphs} paragraf · ${summary.words} kata`;
      info.append(title, meta);

      const downloadLink = document.createElement('a');
      downloadLink.href = currentBlobUrl;
      downloadLink.download = currentFileName;
      downloadLink.className = 'btn-primary';
      downloadLink.textContent = 'Download .docx';

      head.append(info, downloadLink);

      const previewLabel = document.createElement('p');
      previewLabel.className = 'preview-label';
      previewLabel.textContent = 'Preview teks (gambar nggak ikut kesalin):';

      const preview = document.createElement('pre');
      preview.className = 'result-preview';
      preview.textContent = previewText + (blocksToMarkdown(blocks).length > 2200 ? '\n\n… (sisa teks ada di file .docx)' : '');

      card.append(head, previewLabel, preview);
      resultsSlot.appendChild(card);

      onProgress(100, 'Beres!');
      cat.setActivity('done', 'Done, siap download.', 2400);
    } catch (err) {
      onProgress(0, 'Gagal.');
      resultsSlot.innerHTML = '';
      const errBox = document.createElement('div');
      errBox.className = 'file-feedback is-err';
      errBox.setAttribute('role', 'alert');
      const strong = document.createElement('strong');
      strong.textContent = 'Gagal ubah PDF ke Word';
      const detail = document.createElement('span');
      detail.className = 'file-feedback-meta';
      detail.textContent = err?.message || 'PDF-nya nggak kebaca nih.';
      errBox.append(strong, detail);
      resultsSlot.appendChild(errBox);
      cat.setActivity('error', 'Waduh, gagal.', 2400);
    } finally {
      onBusy(false);
    }
  }

  return {
    convert,
    reset() {
      revokeUrl();
      renderEmptyResult();
      onProgress(0, 'Siap nih');
    },
    destroy() {
      revokeUrl();
    },
  };
}
