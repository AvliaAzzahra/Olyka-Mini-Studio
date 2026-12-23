// Fitur Word (.docx) ke Markdown (.md) — mammoth + turndown dengan dukungan tabel & lewati gambar

import {
  buildSafeOutputName,
  convertTableMatrixToMarkdown,
} from '../core/doc-parser.js';
import { loadMammoth, loadTurndown } from '../core/lazy-loader.js';

/**
 * Mengubah elemen <table> DOM terisolasi menjadi tabel Markdown (GFM).
 */
function tableElementToMarkdown(tableEl) {
  const rowEls = Array.from(tableEl.querySelectorAll('tr'));
  const matrix = rowEls.map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) => cell.textContent || '')
  );
  return convertTableMatrixToMarkdown(matrix);
}

/**
 * Memasang aturan konversi tabel GFM yang bersih pada instance Turndown.
 */
function configureTurndown(TurndownService) {
  const service = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
  });

  service.addRule('gfmTable', {
    filter: 'table',
    replacement(_content, node) {
      const mdTable = tableElementToMarkdown(node);
      return mdTable ? `\n\n${mdTable}\n\n` : '';
    },
  });

  // Pastikan tag gambar jika masih tersisa tidak membuang data base64 ke Markdown
  service.addRule('skipImages', {
    filter: 'img',
    replacement() {
      return '';
    },
  });

  return service;
}

/**
 * Menjalankan konversi Word (.docx) ke Markdown (.md).
 */
export function mountWordKeMarkdown({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  optionsSlot.innerHTML = '';
  const note = document.createElement('p');
  note.className = 'tool-inline-note';
  note.textContent = 'Tabel ikut kebawa. Gambar otomatis diskip (nanti dikasih tau jumlahnya).';
  optionsSlot.appendChild(note);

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
    text.textContent = 'Drop file Word (.docx), terus klik Mulai.';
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
    cat.setActivity('working', 'Lagi ubah ke Markdown…');

    try {
      onProgress(8, 'Siapin tool…');
      const [mammoth, TurndownService] = await Promise.all([
        loadMammoth(onProgress),
        loadTurndown(onProgress),
      ]);

      onProgress(55, 'Baca file Word…');
      const arrayBuffer = await file.arrayBuffer();
      let skippedImages = 0;

      const mammothResult = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          convertImage: mammoth.images.imgElement(() => {
            skippedImages += 1;
            return Promise.resolve({ src: '' });
          }),
        }
      );

      onProgress(82, 'Convert ke Markdown…');
      // Parse HTML di dokumen terisolasi agar tidak pernah menyentuh innerHTML halaman aktif
      const parser = new DOMParser();
      const parsedDoc = parser.parseFromString(mammothResult.value || '', 'text/html');
      const tableCount = parsedDoc.querySelectorAll('table').length;

      const service = configureTurndown(TurndownService);
      lastMarkdown = service.turndown(parsedDoc.body).replace(/\n{3,}/g, '\n\n').trim();

      if (!lastMarkdown) {
        throw new Error(
          'Nggak ada teks di file Word ini (mungkin isinya gambar doang).'
        );
      }

      const outputName = buildSafeOutputName(file.name, 'md');
      const blob = new Blob([lastMarkdown], { type: 'text/markdown;charset=utf-8' });
      currentBlobUrl = URL.createObjectURL(blob);
      const wordCount = lastMarkdown.split(/\s+/).filter(Boolean).length;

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
      meta.textContent = `${wordCount} kata · ${tableCount} tabel`;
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

      card.appendChild(head);

      // Beri tahu dengan jelas apabila ada gambar yang dilewati
      if (skippedImages > 0) {
        const imgNotice = document.createElement('p');
        imgNotice.className = 'stage-notice';
        imgNotice.textContent = `${skippedImages} gambar diskip ya, soalnya Markdown cuma teks & tabel.`;
        card.appendChild(imgNotice);
      }

      const preview = document.createElement('pre');
      preview.className = 'result-preview';
      preview.textContent = lastMarkdown;
      card.appendChild(preview);

      resultsSlot.appendChild(card);

      onProgress(100, 'Beres!');
      cat.setActivity('done', 'Done, siap pakai.', 2400);
    } catch (err) {
      onProgress(0, 'Gagal.');
      resultsSlot.innerHTML = '';
      const errBox = document.createElement('div');
      errBox.className = 'file-feedback is-err';
      errBox.setAttribute('role', 'alert');
      const strong = document.createElement('strong');
      strong.textContent = 'Gagal ubah Word ke Markdown';
      const detail = document.createElement('span');
      detail.className = 'file-feedback-meta';
      detail.textContent =
        err?.message || 'File .docx-nya nggak kebaca. Cek lagi ya.';
      errBox.append(strong, detail);
      resultsSlot.appendChild(errBox);
      cat.setActivity('error', 'Gagal baca Word.', 2400);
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
