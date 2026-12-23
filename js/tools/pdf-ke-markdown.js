// Fitur PDF ke Markdown (.md) — ekstraksi teks pdf.js menjadi Markdown rapi

import {
  blocksToMarkdown,
  buildSafeOutputName,
  summarizeBlocks,
} from '../core/doc-parser.js';
import { extractPdfStructure } from './pdf-extract.js';

/**
 * Menjalankan konversi PDF ke berkas Markdown (.md) lengkap dengan pratinjau dan salin teks.
 */
export function mountPdfKeMarkdown({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  optionsSlot.innerHTML = '';
  const optLabel = document.createElement('label');
  optLabel.className = 'tool-check-option';

  const pageBreakCheck = document.createElement('input');
  pageBreakCheck.type = 'checkbox';
  pageBreakCheck.id = 'pdf-md-pagebreak';
  pageBreakCheck.checked = false;

  const optText = document.createElement('span');
  optText.textContent = 'Kasih garis pemisah per halaman (---)';
  optLabel.append(pageBreakCheck, optText);
  optionsSlot.appendChild(optLabel);

  let currentBlobUrl = null;
  let lastMarkdown = '';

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
    btn.textContent = 'Download .md';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  renderEmptyResult();

  async function convert() {
    const file = getFile();
    if (!file) return;

    revokeUrl();
    onBusy(true);
    cat.setActivity('working', 'Lagi bikin Markdown…');

    try {
      onProgress(5, 'Mulai baca PDF…');
      const { totalPages, blocks } = await extractPdfStructure(file, {
        includePageBreaks: pageBreakCheck.checked,
        onProgress,
      });

      onProgress(90, 'Rapiin format .md…');
      lastMarkdown = blocksToMarkdown(blocks);
      const outputName = buildSafeOutputName(file.name, 'md');
      const blob = new Blob([lastMarkdown], { type: 'text/markdown;charset=utf-8' });
      currentBlobUrl = URL.createObjectURL(blob);

      const summary = summarizeBlocks(blocks);

      resultsSlot.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'result-panel';

      const head = document.createElement('div');
      head.className = 'result-panel-head';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `Beres: ${outputName}`;
      const meta = document.createElement('span');
      meta.className = 'result-meta';
      meta.textContent = `${totalPages} hal. · ${summary.headings} judul · ${summary.paragraphs} paragraf · ${summary.words} kata`;
      info.append(title, meta);

      const btnGroup = document.createElement('div');
      btnGroup.className = 'result-btn-group';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-secondary';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(lastMarkdown);
          copyBtn.textContent = 'Copied!';
          window.setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1800);
        } catch {
          copyBtn.textContent = 'Gagal copy';
        }
      });

      const downloadLink = document.createElement('a');
      downloadLink.href = currentBlobUrl;
      downloadLink.download = outputName;
      downloadLink.className = 'btn-primary';
      downloadLink.textContent = 'Download .md';

      btnGroup.append(copyBtn, downloadLink);
      head.append(info, btnGroup);

      const preview = document.createElement('pre');
      preview.className = 'result-preview';
      preview.textContent = lastMarkdown;

      card.append(head, preview);
      resultsSlot.appendChild(card);

      onProgress(100, 'Beres!');
      cat.setActivity('done', 'Done, tinggal copy/download.', 2400);
    } catch (err) {
      onProgress(0, 'Gagal.');
      resultsSlot.innerHTML = '';
      const errBox = document.createElement('div');
      errBox.className = 'file-feedback is-err';
      errBox.setAttribute('role', 'alert');
      const strong = document.createElement('strong');
      strong.textContent = 'Gagal ubah PDF ke Markdown';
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
      lastMarkdown = '';
      renderEmptyResult();
      onProgress(0, 'Siap nih');
    },
    destroy() {
      revokeUrl();
    },
  };
}
