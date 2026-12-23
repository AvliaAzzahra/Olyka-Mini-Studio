// Fitur Kompres & Konversi — Tab Gambar (JPG/PNG/WebP + kualitas + resize) dan Tab PDF (pdf.js + jsPDF).

import {
  IMAGE_OUTPUT_FORMATS,
  IMAGE_RESIZE_PRESETS,
  MAX_CUSTOM_WIDTH,
  MAX_QUALITY_PERCENT,
  MIN_CUSTOM_WIDTH,
  MIN_QUALITY_PERCENT,
  PDF_COMPRESS_PRESETS,
  clampCustomWidth,
  clampQualityPercent,
  computeImageResizeDimensions,
  computeSavingsSummary,
  getPdfPageRenderScale,
  pointsToMm,
} from '../core/compress-engine.js';
import { buildSafeOutputName } from '../core/doc-parser.js';
import { loadJsPdf, loadPdfJs } from '../core/lazy-loader.js';
import { MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from '../core/validation.js';

const IMAGE_UPLOAD_SPEC = {
  accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
  allowedKinds: ['jpeg', 'png', 'webp'],
  maxBytes: MAX_IMAGE_BYTES,
  isImage: true,
  formatLabel: 'JPG, PNG, WebP (maks. 20 MB, 25 MP)',
  idlePrompt: 'Siap nih',
};

const PDF_UPLOAD_SPEC = {
  accept: '.pdf,application/pdf',
  allowedKinds: ['pdf'],
  maxBytes: MAX_DOCUMENT_BYTES,
  isImage: false,
  formatLabel: 'PDF (maks. 30 MB)',
  idlePrompt: 'Siap nih',
};

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal bikin file hasil kompres.'));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Memperkecil gambar bertahap agar tepi tetap halus saat ukuran turun drastis.
 */
function resizeImageToCanvas(sourceImg, dstW, dstH, fillWhiteBg) {
  const srcW = sourceImg.naturalWidth;
  const srcH = sourceImg.naturalHeight;

  let curW = srcW;
  let curH = srcH;
  let curCanvas = null;
  let currentSource = sourceImg;

  // Jika turun > 2×, lakukan langkah bertahap ~0.55× agar hasil tetap tajam tanpa gerigi
  while (curW * 0.5 > dstW && curH * 0.5 > dstH) {
    const nextW = Math.max(dstW, Math.round(curW * 0.55));
    const nextH = Math.max(dstH, Math.round(curH * 0.55));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const stepCtx = stepCanvas.getContext('2d');
    if (fillWhiteBg) {
      stepCtx.fillStyle = '#FFFFFF';
      stepCtx.fillRect(0, 0, nextW, nextH);
    }
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = 'high';
    stepCtx.drawImage(currentSource, 0, 0, nextW, nextH);

    if (curCanvas) releaseCanvas(curCanvas);
    curCanvas = stepCanvas;
    currentSource = stepCanvas;
    curW = nextW;
    curH = nextH;
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = dstW;
  finalCanvas.height = dstH;
  const fCtx = finalCanvas.getContext('2d');
  if (fillWhiteBg) {
    fCtx.fillStyle = '#FFFFFF';
    fCtx.fillRect(0, 0, dstW, dstH);
  }
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'high';
  fCtx.drawImage(currentSource, 0, 0, dstW, dstH);

  if (curCanvas) releaseCanvas(curCanvas);
  return finalCanvas;
}

/**
 * Memasang fitur Kompres & Konversi (Tab Gambar & Tab PDF) ke halaman fitur Olyka.
 */
export function mountKompresTool({
  optionsSlot,
  resultsSlot,
  getFile,
  onProgress,
  onBusy,
  setUploadSpec,
  cat,
}) {
  optionsSlot.innerHTML = '';

  let activeTab = 'gambar'; // 'gambar' | 'pdf'
  let imageQuality = 75;
  let imageFormatId = 'jpeg'; // 'jpeg' | 'png' | 'webp'
  let resizePresetId = 'original'; // 'original' | '1920' | '1280' | '800' | 'custom'
  let customWidth = 1200;
  let pdfPresetId = 'sedang'; // 'ringan' | 'sedang' | 'kuat'

  let sourceImage = null;
  let sourceObjectUrl = null;
  let isConverting = false;

  const managedUrls = new Set();
  const trackUrl = (url) => {
    managedUrls.add(url);
    return url;
  };
  const clearResultUrls = () => {
    managedUrls.forEach((url) => URL.revokeObjectURL(url));
    managedUrls.clear();
  };
  const revokeSourceUrl = () => {
    if (sourceObjectUrl) {
      URL.revokeObjectURL(sourceObjectUrl);
      sourceObjectUrl = null;
    }
  };

  // ===== Tab Utama: Gambar vs PDF =====
  const tabList = document.createElement('div');
  tabList.className = 'bg-mode-tabs';
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', 'Jenis file Kompres & Konversi');

  const imgTabBtn = document.createElement('button');
  imgTabBtn.type = 'button';
  imgTabBtn.className = 'bg-mode-tab is-active';
  imgTabBtn.id = 'kompres-tab-gambar';
  imgTabBtn.setAttribute('role', 'tab');
  imgTabBtn.setAttribute('aria-selected', 'true');
  imgTabBtn.textContent = 'Gambar (JPG/PNG/WebP)';

  const pdfTabBtn = document.createElement('button');
  pdfTabBtn.type = 'button';
  pdfTabBtn.className = 'bg-mode-tab';
  pdfTabBtn.id = 'kompres-tab-pdf';
  pdfTabBtn.setAttribute('role', 'tab');
  pdfTabBtn.setAttribute('aria-selected', 'false');
  pdfTabBtn.textContent = 'PDF (Scan / Lampiran)';

  tabList.append(imgTabBtn, pdfTabBtn);

  // ===== Panel Tab Gambar =====
  const imgPanel = document.createElement('div');
  imgPanel.className = 'bg-panel';

  const formatAndQualityGrid = document.createElement('div');
  formatAndQualityGrid.className = 'kompres-top-grid';

  // Format keluaran
  const fmtBlock = document.createElement('div');
  fmtBlock.className = 'scan-control-block';
  const fmtLabel = document.createElement('span');
  fmtLabel.className = 'scan-control-label';
  fmtLabel.textContent = 'Format hasil';
  const fmtRow = document.createElement('div');
  fmtRow.className = 'scan-filter-row';

  const fmtButtons = new Map();
  Object.values(IMAGE_OUTPUT_FORMATS).forEach((fmt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-filter-btn';
    btn.dataset.format = fmt.id;
    btn.textContent = fmt.label;
    const active = fmt.id === imageFormatId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', () => {
      imageFormatId = fmt.id;
      fmtButtons.forEach((el, id) => {
        const isAct = id === imageFormatId;
        el.classList.toggle('is-active', isAct);
        el.setAttribute('aria-pressed', String(isAct));
      });
      syncImageHints();
    });
    fmtButtons.set(fmt.id, btn);
    fmtRow.appendChild(btn);
  });
  fmtBlock.append(fmtLabel, fmtRow);

  // Slider kualitas
  const qualBlock = document.createElement('div');
  qualBlock.className = 'scan-control-block';
  const qualHead = document.createElement('div');
  qualHead.className = 'scan-slider-head';
  const qualLabel = document.createElement('label');
  qualLabel.className = 'scan-control-label';
  qualLabel.htmlFor = 'kompres-quality-range';
  qualLabel.textContent = 'Kualitas';
  const qualVal = document.createElement('span');
  qualVal.className = 'scan-slider-val';
  qualVal.id = 'kompres-quality-val';
  qualVal.textContent = `${imageQuality}%`;
  qualHead.append(qualLabel, qualVal);

  const qualInput = document.createElement('input');
  qualInput.type = 'range';
  qualInput.id = 'kompres-quality-range';
  qualInput.className = 'scan-range';
  qualInput.min = String(MIN_QUALITY_PERCENT);
  qualInput.max = String(MAX_QUALITY_PERCENT);
  qualInput.value = String(imageQuality);
  qualInput.addEventListener('input', () => {
    imageQuality = clampQualityPercent(qualInput.value);
    qualVal.textContent = `${imageQuality}%`;
  });

  const pngNote = document.createElement('p');
  pngNote.className = 'tool-inline-note kompres-png-note';
  pngNote.hidden = true;
  pngNote.textContent =
    'PNG itu lossless, jadi slider nggak ngaruh. Pindah ke JPG/WebP atau kecilin lebarnya aja.';

  qualBlock.append(qualHead, qualInput, pngNote);
  formatAndQualityGrid.append(fmtBlock, qualBlock);

  // Opsi ubah ukuran (resize)
  const resizeBlock = document.createElement('div');
  resizeBlock.className = 'bg-output-block';
  const resizeLabel = document.createElement('span');
  resizeLabel.className = 'scan-control-label';
  resizeLabel.textContent = 'Resize (opsional, rasio aman)';

  const resizeRow = document.createElement('div');
  resizeRow.className = 'scan-filter-row';

  const customWrap = document.createElement('div');
  customWrap.className = 'kompres-custom-wrap';
  customWrap.hidden = true;

  const customLabel = document.createElement('label');
  customLabel.className = 'kompres-custom-label';
  customLabel.htmlFor = 'kompres-custom-width';
  customLabel.textContent = 'Lebar maks (px):';

  const customInput = document.createElement('input');
  customInput.type = 'number';
  customInput.id = 'kompres-custom-width';
  customInput.className = 'kompres-number-input';
  customInput.min = String(MIN_CUSTOM_WIDTH);
  customInput.max = String(MAX_CUSTOM_WIDTH);
  customInput.step = '1';
  customInput.value = String(customWidth);
  customInput.addEventListener('input', () => {
    const parsed = clampCustomWidth(customInput.value);
    if (parsed !== null) {
      customWidth = parsed;
    }
    syncImageHints();
  });
  customWrap.append(customLabel, customInput);

  const resizeHint = document.createElement('p');
  resizeHint.className = 'tool-inline-note kompres-resize-hint';
  resizeHint.textContent = 'Upload gambar dulu buat cek estimasi ukuran.';

  const resizeButtons = new Map();
  IMAGE_RESIZE_PRESETS.forEach((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-filter-btn';
    btn.dataset.resize = preset.id;
    btn.textContent = preset.label;
    const active = preset.id === resizePresetId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', () => {
      resizePresetId = preset.id;
      resizeButtons.forEach((el, id) => {
        const isAct = id === resizePresetId;
        el.classList.toggle('is-active', isAct);
        el.setAttribute('aria-pressed', String(isAct));
      });
      customWrap.hidden = resizePresetId !== 'custom';
      syncImageHints();
    });
    resizeButtons.set(preset.id, btn);
    resizeRow.appendChild(btn);
  });

  resizeBlock.append(resizeLabel, resizeRow, customWrap, resizeHint);
  imgPanel.append(formatAndQualityGrid, resizeBlock);

  function getActiveMaxWidth() {
    if (resizePresetId === 'original') return null;
    if (resizePresetId === 'custom') return clampCustomWidth(customInput.value) || customWidth;
    const found = IMAGE_RESIZE_PRESETS.find((p) => p.id === resizePresetId);
    return found ? found.maxWidthPx : null;
  }

  function syncImageHints() {
    const fmt = IMAGE_OUTPUT_FORMATS[imageFormatId] || IMAGE_OUTPUT_FORMATS.jpeg;
    const isLossless = !fmt.lossy;
    qualInput.disabled = isLossless;
    pngNote.hidden = !isLossless;
    qualVal.textContent = isLossless ? 'Lossless' : `${imageQuality}%`;

    if (!sourceImage) {
      resizeHint.textContent = 'Upload gambar dulu buat cek estimasi ukuran.';
      return;
    }

    const srcW = sourceImage.naturalWidth;
    const srcH = sourceImage.naturalHeight;
    const maxW = getActiveMaxWidth();
    const out = computeImageResizeDimensions(srcW, srcH, maxW);
    if (out.resized) {
      resizeHint.textContent = `Hasil: ${srcW} × ${srcH} px → ${out.width} × ${out.height} px (${fmt.label})`;
    } else if (maxW && srcW <= maxW) {
      resizeHint.textContent = `Tetap ${srcW} × ${srcH} px (udah ≤ ${maxW} px · ${fmt.label})`;
    } else {
      resizeHint.textContent = `Tetap ${srcW} × ${srcH} px (${fmt.label})`;
    }
  }

  // ===== Panel Tab PDF =====
  const pdfPanel = document.createElement('div');
  pdfPanel.className = 'bg-panel';
  pdfPanel.hidden = true;

  const pdfLevelBlock = document.createElement('div');
  pdfLevelBlock.className = 'bg-output-block';
  const pdfLevelLabel = document.createElement('span');
  pdfLevelLabel.className = 'scan-control-label';
  pdfLevelLabel.textContent = 'Level kompres PDF';

  const pdfLevelGrid = document.createElement('div');
  pdfLevelGrid.className = 'kompres-pdf-grid';

  const pdfButtons = new Map();
  Object.values(PDF_COMPRESS_PRESETS).forEach((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kompres-preset-card';
    btn.dataset.preset = preset.id;
    const isAct = preset.id === pdfPresetId;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-pressed', String(isAct));

    const titleSpan = document.createElement('strong');
    titleSpan.textContent = `${preset.label} · ${preset.sublabel}`;
    const descSpan = document.createElement('span');
    descSpan.textContent = preset.desc;
    btn.append(titleSpan, descSpan);

    btn.addEventListener('click', () => {
      pdfPresetId = preset.id;
      pdfButtons.forEach((el, id) => {
        const active = id === pdfPresetId;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
    });

    pdfButtons.set(preset.id, btn);
    pdfLevelGrid.appendChild(btn);
  });

  pdfLevelBlock.append(pdfLevelLabel, pdfLevelGrid);

  // Peringatan ramah di bawah opsi PDF sesuai permintaan pengguna
  const pdfWarning = document.createElement('div');
  pdfWarning.className = 'word-pdf-warning';
  pdfWarning.setAttribute('role', 'note');
  const warnTitle = document.createElement('strong');
  warnTitle.textContent = 'Heads up';
  const warnText = document.createElement('span');
  warnText.textContent =
    'Tiap halaman PDF bakal diubah jadi gambar biar sizenya turun maksimal. Cocok buat KK, KTP, atau surat scan, tapi teks hasilnya nggak bisa di-copy ya.';
  pdfWarning.append(warnTitle, warnText);

  pdfPanel.append(pdfLevelBlock, pdfWarning);
  optionsSlot.append(tabList, imgPanel, pdfPanel);

  function renderEmptyResult() {
    resultsSlot.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result-box';
    const text = document.createElement('span');
    text.textContent =
      activeTab === 'gambar'
        ? 'Upload gambar, atur kualitas/format/ukuran, terus klik Mulai.'
        : 'Upload PDF (maks. 30 MB), pilih Ringan/Sedang/Kuat, terus klik Mulai.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.disabled = true;
    btn.textContent = activeTab === 'gambar' ? 'Download' : 'Download PDF';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  function showError(headingText, detailText) {
    resultsSlot.innerHTML = '';
    const errBox = document.createElement('div');
    errBox.className = 'file-feedback is-err';
    errBox.setAttribute('role', 'alert');
    const strong = document.createElement('strong');
    strong.textContent = headingText;
    const detail = document.createElement('span');
    detail.className = 'file-feedback-meta';
    detail.textContent = detailText || 'Gagal kompres file.';
    errBox.append(strong, detail);
    resultsSlot.appendChild(errBox);
  }

  function switchTab(nextTab) {
    if (isConverting || nextTab === activeTab) return;
    activeTab = nextTab;
    const isImg = nextTab === 'gambar';

    imgTabBtn.classList.toggle('is-active', isImg);
    imgTabBtn.setAttribute('aria-selected', String(isImg));
    pdfTabBtn.classList.toggle('is-active', !isImg);
    pdfTabBtn.setAttribute('aria-selected', String(!isImg));

    imgPanel.hidden = !isImg;
    pdfPanel.hidden = isImg;

    clearResultUrls();
    revokeSourceUrl();
    sourceImage = null;
    syncImageHints();
    renderEmptyResult();

    if (typeof setUploadSpec === 'function') {
      setUploadSpec(isImg ? IMAGE_UPLOAD_SPEC : PDF_UPLOAD_SPEC, { resetFile: true });
    }
    onProgress(0, isImg ? IMAGE_UPLOAD_SPEC.idlePrompt : PDF_UPLOAD_SPEC.idlePrompt);
  }

  imgTabBtn.addEventListener('click', () => switchTab('gambar'));
  pdfTabBtn.addEventListener('click', () => switchTab('pdf'));

  // Sinkronkan aturan unggah awal saat halaman dibuka
  if (typeof setUploadSpec === 'function') {
    setUploadSpec(IMAGE_UPLOAD_SPEC, { resetFile: false });
  }
  syncImageHints();
  renderEmptyResult();

  function onFileSelected(file) {
    if (!file) return;
    clearResultUrls();
    revokeSourceUrl();
    sourceImage = null;

    if (activeTab === 'pdf') {
      renderEmptyResult();
      return;
    }

    const url = URL.createObjectURL(file);
    sourceObjectUrl = url;

    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      syncImageHints();
    };
    img.onerror = () => {
      revokeSourceUrl();
      showError('Gambar gagal kebuka', 'Cek file JPG, PNG, atau WebP-nya nggak rusak.');
    };
    img.src = url;
  }

  async function convertImage(file) {
    if (!sourceImage) {
      await new Promise((resolve, reject) => {
        if (!sourceObjectUrl) {
          sourceObjectUrl = URL.createObjectURL(file);
        }
        const img = new Image();
        img.onload = () => {
          sourceImage = img;
          resolve();
        };
        img.onerror = () => reject(new Error('Gagal baca ukuran gambar.'));
        img.src = sourceObjectUrl;
      });
    }

    const fmt = IMAGE_OUTPUT_FORMATS[imageFormatId] || IMAGE_OUTPUT_FORMATS.jpeg;
    const quality = clampQualityPercent(imageQuality) / 100;
    const srcW = sourceImage.naturalWidth;
    const srcH = sourceImage.naturalHeight;
    const maxW = getActiveMaxWidth();
    const target = computeImageResizeDimensions(srcW, srcH, maxW);

    onProgress(22, `Atur ke ${target.width} × ${target.height} px…`);
    cat.setActivity('working', 'Lagi ngecilin gambar…');
    await new Promise((r) => window.requestAnimationFrame(() => r()));

    const canvas = resizeImageToCanvas(
      sourceImage,
      target.width,
      target.height,
      fmt.id === 'jpeg'
    );

    let outBlob = null;
    try {
      onProgress(65, `Simpan jadi ${fmt.label}…`);
      outBlob = await canvasToBlob(canvas, fmt.mime, fmt.lossy ? quality : undefined);
    } finally {
      releaseCanvas(canvas);
    }

    const outUrl = trackUrl(URL.createObjectURL(outBlob));
    const base = buildSafeOutputName(file.name || 'gambar', fmt.ext).replace(
      new RegExp(`\\.${fmt.ext}$`, 'i'),
      ''
    );
    const outName = `${base}-kompres.${fmt.ext}`;
    const savings = computeSavingsSummary(file.size, outBlob.size);

    resultsSlot.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'result-panel';

    const head = document.createElement('div');
    head.className = 'result-panel-head';

    const info = document.createElement('div');
    info.className = 'kompres-result-info';
    const title = document.createElement('strong');
    title.textContent = `Beres: ${outName}`;

    const savingsBadge = document.createElement('span');
    savingsBadge.className = savings.isSmaller
      ? 'kompres-savings is-saved'
      : 'kompres-savings is-larger';
    savingsBadge.textContent = savings.label;

    const meta = document.createElement('span');
    meta.className = 'result-meta';
    meta.textContent = `${srcW} × ${srcH} px → ${target.width} × ${target.height} px · ${fmt.label}${fmt.lossy ? ` (${imageQuality}%)` : ' (lossless)'}`;

    info.append(title, savingsBadge, meta);

    const dl = document.createElement('a');
    dl.href = outUrl;
    dl.download = outName;
    dl.className = 'btn-primary';
    dl.textContent = `Download ${fmt.label}`;

    head.append(info, dl);

    const previewWrap = document.createElement('div');
    previewWrap.className = 'kompres-preview-wrap';
    const previewImg = document.createElement('img');
    previewImg.src = outUrl;
    previewImg.alt = `Hasil kompres ${outName}`;
    previewImg.className = 'kompres-preview-img';
    previewWrap.appendChild(previewImg);

    card.append(head, previewWrap);

    if (!savings.isSmaller && !savings.isSame) {
      const tip = document.createElement('p');
      tip.className = 'tool-inline-note word-pdf-tip';
      tip.textContent =
        fmt.id === 'png'
          ? 'Tip: PNG emang gede buat foto. Coba JPG atau WebP biar jauh lebih ringan.'
          : 'Tip: Hasilnya agak naik. Turunin slider kualitas atau kecilin lebarnya aja.';
      card.appendChild(tip);
    }

    resultsSlot.appendChild(card);
    onProgress(100, 'Done, siap download.');
    cat.setActivity('done', savings.isSmaller ? 'Lumayan hemat.' : 'Beres.', 2500);
  }

  async function convertPdf(file) {
    const preset = PDF_COMPRESS_PRESETS[pdfPresetId] || PDF_COMPRESS_PRESETS.sedang;
    cat.setActivity('working', 'Lagi ngecilin PDF…');

    const pdfjsLib = await loadPdfJs(onProgress);
    const JsPDF = await loadJsPdf(onProgress);

    onProgress(30, 'Baca PDF…');
    const arrayBuffer = await file.arrayBuffer();
    const pdfBytes = new Uint8Array(arrayBuffer);

    let pdfDoc = null;
    const tempCanvas = document.createElement('canvas');

    try {
      const loadingTask = pdfjsLib.getDocument({
        data: pdfBytes,
        // Matikan evaluasi dinamis demi keamanan (mitigasi CVE-2024-4367)
        isEvalSupported: false,
        useSystemFonts: true,
      });
      pdfDoc = await loadingTask.promise;

      const totalPages = pdfDoc.numPages;
      let outputDoc = null;

      for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
        const pct = Math.round(35 + ((pageNum - 1) / Math.max(1, totalPages)) * 55);
        onProgress(pct, `Kompres hal. ${pageNum}/${totalPages}…`);

        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const pageWidthMm = pointsToMm(baseViewport.width);
        const pageHeightMm = pointsToMm(baseViewport.height);
        const orientation = pageWidthMm > pageHeightMm ? 'landscape' : 'portrait';

        const renderScale = getPdfPageRenderScale(
          baseViewport.width,
          baseViewport.height,
          preset.id
        );
        const viewport = page.getViewport({ scale: renderScale });

        tempCanvas.width = Math.max(1, Math.round(viewport.width));
        tempCanvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = tempCanvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          background: 'rgb(255,255,255)',
        }).promise;

        const jpegBlob = await canvasToBlob(tempCanvas, 'image/jpeg', preset.jpegQuality);
        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());

        // Kosongkan canvas & halaman pdf.js segera agar RAM HP tetap lega
        releaseCanvas(tempCanvas);
        if (typeof page.cleanup === 'function') page.cleanup();

        if (!outputDoc) {
          outputDoc = new JsPDF({
            orientation,
            unit: 'mm',
            format: [pageWidthMm, pageHeightMm],
            compress: true,
          });
        } else {
          outputDoc.addPage([pageWidthMm, pageHeightMm], orientation);
        }

        outputDoc.addImage(
          jpegBytes,
          'JPEG',
          0,
          0,
          pageWidthMm,
          pageHeightMm,
          undefined,
          'FAST'
        );

        const donePct = Math.round(35 + (pageNum / Math.max(1, totalPages)) * 55);
        onProgress(donePct, `Beres hal. ${pageNum}/${totalPages}…`);
      }

      onProgress(94, 'Rangkai PDF baru…');
      const outBlob = outputDoc.output('blob');
      const outUrl = trackUrl(URL.createObjectURL(outBlob));
      const base = buildSafeOutputName(file.name || 'dokumen.pdf', 'pdf').replace(/\.pdf$/i, '');
      const outName = `${base}-kompres.pdf`;
      const savings = computeSavingsSummary(file.size, outBlob.size);

      resultsSlot.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'result-panel';

      const head = document.createElement('div');
      head.className = 'result-panel-head';

      const info = document.createElement('div');
      info.className = 'kompres-result-info';
      const title = document.createElement('strong');
      title.textContent = `Beres: ${outName}`;

      const savingsBadge = document.createElement('span');
      savingsBadge.className = savings.isSmaller
        ? 'kompres-savings is-saved'
        : 'kompres-savings is-larger';
      savingsBadge.textContent = savings.label;

      const meta = document.createElement('span');
      meta.className = 'result-meta';
      meta.textContent = `${totalPages} hal. · ${preset.label} (${preset.sublabel})`;

      info.append(title, savingsBadge, meta);

      const dl = document.createElement('a');
      dl.href = outUrl;
      dl.download = outName;
      dl.className = 'btn-primary';
      dl.textContent = 'Download PDF';

      head.append(info, dl);
      card.appendChild(head);

      if (!savings.isSmaller) {
        const tip = document.createElement('p');
        tip.className = 'tool-inline-note word-pdf-tip';
        tip.textContent =
          'Tip: PDF aslinya udah enteng banget. Coba level “Kuat” kalau mau lebih kecil.';
        card.appendChild(tip);
      }

      resultsSlot.appendChild(card);
      onProgress(100, 'Done, siap download.');
      cat.setActivity('done', savings.isSmaller ? 'PDF udah ramping.' : 'PDF beres.', 2500);
    } catch (err) {
      if (err?.name === 'PasswordException') {
        throw new Error('PDF ini dikunci password. Buka dulu kuncinya ya.');
      }
      if (err?.name === 'InvalidPDFException') {
        throw new Error('File PDF-nya kayaknya rusak. Coba download ulang aslinya.');
      }
      throw err;
    } finally {
      releaseCanvas(tempCanvas);
      if (pdfDoc && typeof pdfDoc.destroy === 'function') {
        try {
          await pdfDoc.destroy();
        } catch {
          // Abaikan error pembersihan worker
        }
      }
    }
  }

  async function convert() {
    const file = getFile();
    if (!file || isConverting) return;

    isConverting = true;
    clearResultUrls();
    onBusy(true);
    imgTabBtn.disabled = true;
    pdfTabBtn.disabled = true;

    try {
      if (activeTab === 'gambar') {
        await convertImage(file);
      } else {
        await convertPdf(file);
      }
    } catch (err) {
      onProgress(0, 'Gagal kompres.');
      showError(
        activeTab === 'gambar' ? 'Gagal kompres gambar' : 'Gagal kompres PDF',
        err?.message || 'Coba file lain atau level kompres yang lebih ringan.'
      );
      cat.setActivity('error', 'Error pas kompres.', 2500);
    } finally {
      isConverting = false;
      imgTabBtn.disabled = false;
      pdfTabBtn.disabled = false;
      onBusy(false);
    }
  }

  return {
    getUploadSpec: () => (activeTab === 'gambar' ? IMAGE_UPLOAD_SPEC : PDF_UPLOAD_SPEC),
    onFileSelected,
    convert,
    reset() {
      revokeSourceUrl();
      clearResultUrls();
      sourceImage = null;
      syncImageHints();
      renderEmptyResult();
      onProgress(
        0,
        activeTab === 'gambar' ? IMAGE_UPLOAD_SPEC.idlePrompt : PDF_UPLOAD_SPEC.idlePrompt
      );
    },
    destroy() {
      revokeSourceUrl();
      clearResultUrls();
      sourceImage = null;
    },
  };
}
