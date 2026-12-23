// Fitur Word ke PDF — mammoth (.docx -> HTML) disanitasi ketat dengan DOMPurify, lalu cetak ke PDF di browser.

import { buildSafeOutputName } from '../core/doc-parser.js';
import { loadDomPurify, loadMammoth } from '../core/lazy-loader.js';
import {
  DOMPURIFY_CONFIG,
  MARGIN_PRESETS,
  ORIENTATION_PRESETS,
  PAPER_PRESETS,
  buildPrintDocumentHtml,
  summarizeWordHtml,
} from '../core/word-pdf-helper.js';

/**
 * Memasang fitur Word ke PDF ke dalam halaman fitur Olyka.
 */
export function mountWordKePdf({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  optionsSlot.innerHTML = '';

  let paperKey = 'a4';
  let marginKey = 'normal';
  let orientation = 'portrait';
  let lastSafeBodyHtml = '';
  let lastDocTitle = 'Dokumen Word';
  let lastOutputBaseName = 'dokumen-word';
  let lastSummary = null;
  let lastHtmlBlobUrl = null;
  let previewFrameEl = null;

  const revokeHtmlUrl = () => {
    if (lastHtmlBlobUrl) {
      URL.revokeObjectURL(lastHtmlBlobUrl);
      lastHtmlBlobUrl = null;
    }
  };

  // Peringatan jujur tentang keterbatasan cetak browser dibanding Word/LibreOffice
  const warningNote = document.createElement('div');
  warningNote.className = 'word-pdf-warning';
  warningNote.setAttribute('role', 'note');
  const warnTitle = document.createElement('strong');
  warnTitle.textContent = 'Heads up';
  const warnBody = document.createElement('span');
  warnBody.textContent =
    'Kalau layout Word-nya ribet (kolom, text box, font custom), hasilnya di browser bisa sedikit geser dibanding Microsoft Word.';
  warningNote.append(warnTitle, warnBody);

  // Pilihan kertas, margin, dan orientasi
  const optsGrid = document.createElement('div');
  optsGrid.className = 'word-pdf-opts';

  const makeSelectField = (labelText, id, optionsMap, initialValue, onChange) => {
    const wrap = document.createElement('label');
    wrap.className = 'scan-select-label';
    wrap.htmlFor = id;
    const span = document.createElement('span');
    span.textContent = labelText;
    const select = document.createElement('select');
    select.id = id;
    select.className = 'scan-select';
    Object.entries(optionsMap).forEach(([key, preset]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = preset.label;
      select.appendChild(opt);
    });
    select.value = initialValue;
    select.addEventListener('change', () => onChange(select.value));
    wrap.append(span, select);
    return wrap;
  };

  const refreshPreviewDocument = () => {
    if (!lastSafeBodyHtml || !previewFrameEl) return;
    const printHtml = buildPrintDocumentHtml({
      safeBodyHtml: lastSafeBodyHtml,
      title: lastDocTitle,
      paperKey,
      marginKey,
      orientation,
    });
    previewFrameEl.srcdoc = printHtml;
    updateHtmlDownloadLink(printHtml);
  };

  let htmlDownloadLinkEl = null;
  const updateHtmlDownloadLink = (printHtml) => {
    if (!htmlDownloadLinkEl) return;
    revokeHtmlUrl();
    const blob = new Blob([printHtml], { type: 'text/html;charset=utf-8' });
    lastHtmlBlobUrl = URL.createObjectURL(blob);
    htmlDownloadLinkEl.href = lastHtmlBlobUrl;
    htmlDownloadLinkEl.download = `${lastOutputBaseName}.html`;
  };

  optsGrid.append(
    makeSelectField('Ukuran kertas', 'word-pdf-paper', PAPER_PRESETS, paperKey, (val) => {
      paperKey = val;
      refreshPreviewDocument();
    }),
    makeSelectField('Margin halaman', 'word-pdf-margin', MARGIN_PRESETS, marginKey, (val) => {
      marginKey = val;
      refreshPreviewDocument();
    }),
    makeSelectField('Orientasi kertas', 'word-pdf-orient', ORIENTATION_PRESETS, orientation, (val) => {
      orientation = val;
      refreshPreviewDocument();
    })
  );

  optionsSlot.append(warningNote, optsGrid);

  function renderEmptyResult() {
    resultsSlot.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result-box';
    const text = document.createElement('span');
    text.textContent =
      'Drop file Word (.docx), klik Mulai, terus save jadi PDF.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.disabled = true;
    btn.textContent = 'Save as PDF';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  renderEmptyResult();

  function showError(detailText) {
    resultsSlot.innerHTML = '';
    const errBox = document.createElement('div');
    errBox.className = 'file-feedback is-err';
    errBox.setAttribute('role', 'alert');
    const strong = document.createElement('strong');
    strong.textContent = 'Gagal baca file Word';
    const detail = document.createElement('span');
    detail.className = 'file-feedback-meta';
    detail.textContent =
      detailText || 'Pastikan file .docx nggak rusak atau dikunci password.';
    errBox.append(strong, detail);
    resultsSlot.appendChild(errBox);
  }

  function triggerPrint(statusEl) {
    if (!previewFrameEl || !previewFrameEl.contentWindow) {
      if (statusEl) statusEl.textContent = 'Preview belum siap.';
      return;
    }
    try {
      previewFrameEl.contentWindow.focus();
      previewFrameEl.contentWindow.print();
      if (statusEl) {
        statusEl.textContent =
          'Pilih tujuan “Simpan sebagai PDF” / “Save as PDF” di popup print.';
      }
      cat.setActivity('done', 'Pilih Save as PDF ya.', 2400);
    } catch {
      if (statusEl) {
        statusEl.textContent =
          'Print otomatis diblokir browser. Download file HTML di samping, buka di tab baru, terus Ctrl+P → Save as PDF.';
      }
      cat.setActivity('error', 'Print diblokir browser.', 2400);
    }
  }

  async function convert() {
    const file = getFile();
    if (!file) return;

    revokeHtmlUrl();
    previewFrameEl = null;
    htmlDownloadLinkEl = null;
    onBusy(true);
    cat.setActivity('working', 'Lagi baca Word…');

    try {
      const mammoth = await loadMammoth(onProgress);
      const DOMPurify = await loadDomPurify(onProgress);

      onProgress(55, 'Baca isi Word…');
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          // Gambar valid dikonversi ke data URI gambar raster saja agar tetap aman di DOMPurify
          convertImage: mammoth.images.imgElement(async (image) => {
            const mime = String(image.contentType || '').toLowerCase();
            if (!['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'].includes(mime)) {
              return { src: '' };
            }
            const base64 = await image.read('base64');
            return { src: `data:${mime};base64,${base64}` };
          }),
        }
      );

      onProgress(78, 'Cek keamanan HTML…');
      const rawHtml = result?.value || '';
      const safeBody = DOMPurify.sanitize(rawHtml, DOMPURIFY_CONFIG).trim();

      if (!safeBody) {
        throw new Error('File Word-nya kosong nih.');
      }

      lastSafeBodyHtml = safeBody;
      lastDocTitle = buildSafeOutputName(file.name, 'pdf').replace(/\.pdf$/i, '') || 'dokumen-word';
      lastOutputBaseName = lastDocTitle;
      lastSummary = summarizeWordHtml(safeBody);

      const printHtml = buildPrintDocumentHtml({
        safeBodyHtml: lastSafeBodyHtml,
        title: lastDocTitle,
        paperKey,
        marginKey,
        orientation,
      });

      resultsSlot.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'result-panel';

      const head = document.createElement('div');
      head.className = 'result-panel-head';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `Siap print: ${lastDocTitle}.pdf`;
      const meta = document.createElement('span');
      meta.className = 'result-meta';
      meta.textContent = `${lastSummary.words} kata · ${lastSummary.headings} judul · ${lastSummary.tables} tabel · ${lastSummary.images} gambar`;
      info.append(title, meta);

      const btnGroup = document.createElement('div');
      btnGroup.className = 'result-btn-group';

      const printBtn = document.createElement('button');
      printBtn.type = 'button';
      printBtn.className = 'btn-primary';
      printBtn.textContent = 'Save as PDF';

      const htmlLink = document.createElement('a');
      htmlLink.className = 'btn-secondary';
      htmlLink.textContent = 'Download HTML';
      htmlDownloadLinkEl = htmlLink;
      updateHtmlDownloadLink(printHtml);

      btnGroup.append(printBtn, htmlLink);
      head.append(info, btnGroup);

      const printTip = document.createElement('p');
      printTip.className = 'tool-inline-note word-pdf-tip';
      printTip.textContent =
        'Klik “Save as PDF”, terus pilih Tujuan → Save as PDF. Kertas & margin bisa diganti di atas kapan aja.';

      const warnings = Array.isArray(result?.messages)
        ? result.messages.filter((m) => m.type === 'warning')
        : [];
      const convNote = warnings.length
        ? (() => {
            const p = document.createElement('p');
            p.className = 'tool-inline-note';
            p.textContent = `Ada ${warnings.length} penyesuaian gaya kecil dari file Word-nya.`;
            return p;
          })()
        : null;

      // Iframe sandboxed: memblokir seluruh eksekusi script di dalam dokumen pratinjau
      const frameWrap = document.createElement('div');
      frameWrap.className = 'word-pdf-frame-wrap';
      const frame = document.createElement('iframe');
      frame.className = 'word-pdf-frame';
      frame.title = `Preview ${lastDocTitle}`;
      frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
      frame.srcdoc = printHtml;
      previewFrameEl = frame;
      frameWrap.appendChild(frame);

      printBtn.addEventListener('click', () => triggerPrint(printTip));

      card.append(head, printTip);
      if (convNote) card.appendChild(convNote);
      card.appendChild(frameWrap);
      resultsSlot.appendChild(card);

      onProgress(100, 'Beres!');
      cat.setActivity('done', 'Preview siap di-print.', 2400);
    } catch (err) {
      onProgress(0, 'Gagal.');
      showError(err?.message);
      cat.setActivity('error', 'Gagal baca Word.', 2400);
    } finally {
      onBusy(false);
    }
  }

  return {
    convert,
    reset() {
      revokeHtmlUrl();
      lastSafeBodyHtml = '';
      lastSummary = null;
      previewFrameEl = null;
      htmlDownloadLinkEl = null;
      renderEmptyResult();
      onProgress(0, 'Siap nih');
    },
    destroy() {
      revokeHtmlUrl();
      previewFrameEl = null;
      htmlDownloadLinkEl = null;
    },
  };
}
