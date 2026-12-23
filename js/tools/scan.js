// Fitur Scan Dokumen — luruskan foto dokumen 4 sudut, filter dokumen tajam, dan simpan ke PDF/PNG/JPG.

import { buildSafeOutputName } from '../core/doc-parser.js';
import { loadJsPdf } from '../core/lazy-loader.js';
import {
  applyScanFilter,
  clampCorner,
  computeOutputSize,
  detectDocumentCorners,
  fitImageToPdfPage,
  orderCorners,
  warpPerspectiveImageData,
} from '../core/scan-engine.js';

const PAPER_SIZES_MM = {
  a4: { label: 'A4 (210 × 297 mm)', w: 210, h: 297 },
  letter: { label: 'Letter (216 × 279 mm)', w: 216, h: 279 },
};

const FILTER_OPTIONS = [
  { id: 'cerah', label: 'Cerah' },
  { id: 'bw', label: 'Hitam-putih' },
  { id: 'abu', label: 'Abu-abu' },
  { id: 'warna', label: 'Asli' },
];

const HANDLE_LABELS = ['Kiri atas', 'Kanan atas', 'Kanan bawah', 'Kiri bawah'];

/**
 * Menggambar ulang berkas gambar asli ke canvas dengan rotasi 0/90/180/270 derajat.
 */
function buildRotatedCanvas(sourceImg, rotationDeg, maxEdge = 2400) {
  const angle = ((rotationDeg % 360) + 360) % 360;
  const swap = angle === 90 || angle === 270;
  let drawW = sourceImg.naturalWidth;
  let drawH = sourceImg.naturalHeight;

  const longest = Math.max(drawW, drawH);
  if (longest > maxEdge) {
    const scale = maxEdge / longest;
    drawW = Math.max(1, Math.round(drawW * scale));
    drawH = Math.max(1, Math.round(drawH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(sourceImg, -drawW / 2, -drawH / 2, drawW, drawH);
  return canvas;
}

/**
 * Menjaga rasio gambar dari canvas sumber ke ImageData lebih kecil untuk pratinjau cepat.
 */
function downsampleCanvas(srcCanvas, maxEdge) {
  const longest = Math.max(srcCanvas.width, srcCanvas.height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const w = Math.max(1, Math.round(srcCanvas.width * scale));
  const h = Math.max(1, Math.round(srcCanvas.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcCanvas, 0, 0, w, h);
  return {
    canvas,
    width: w,
    height: h,
    imageData: ctx.getImageData(0, 0, w, h),
  };
}

/**
 * Membuat HTMLCanvasElement hasil pelurusan + filter dokumen.
 */
function renderScannedCanvas(srcCanvas, corners, filterMode, strength, maxOutputEdge) {
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height).data;
  const { width: dstW, height: dstH } = computeOutputSize(
    corners,
    srcCanvas.width,
    srcCanvas.height,
    maxOutputEdge
  );
  const warped = warpPerspectiveImageData(
    srcData,
    srcCanvas.width,
    srcCanvas.height,
    corners,
    dstW,
    dstH
  );
  const filtered = applyScanFilter(warped, dstW, dstH, filterMode, strength);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const outCtx = outCanvas.getContext('2d');
  outCtx.putImageData(new ImageData(filtered, dstW, dstH), 0, 0);
  return outCanvas;
}

/**
 * Mengonversi satu canvas menjadi Blob secara aman.
 */
function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal bikin file gambar hasil scan.'));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

/**
 * Membuat dokumen PDF dari daftar halaman hasil scan menggunakan jsPDF (4.2.1).
 */
async function buildPdfBlobFromPages(pages, { paperKey, orientationMode, onProgress }) {
  const JsPDF = await loadJsPdf(onProgress);
  const paper = PAPER_SIZES_MM[paperKey] || PAPER_SIZES_MM.a4;
  let pdf = null;

  pages.forEach((page, index) => {
    const isLandscape =
      orientationMode === 'landscape'
        ? true
        : orientationMode === 'portrait'
          ? false
          : page.width > page.height;
    const orientation = isLandscape ? 'landscape' : 'portrait';
    const pageW = isLandscape ? paper.h : paper.w;
    const pageH = isLandscape ? paper.w : paper.h;

    if (!pdf) {
      pdf = new JsPDF({ orientation, unit: 'mm', format: [pageW, pageH] });
    } else {
      pdf.addPage([pageW, pageH], orientation);
    }

    const fit = fitImageToPdfPage(page.width, page.height, pageW, pageH, 8);
    pdf.addImage(page.jpegDataUrl, 'JPEG', fit.x, fit.y, fit.width, fit.height, undefined, 'FAST');

    if (onProgress && pages.length > 0) {
      const pct = 65 + Math.round(((index + 1) / pages.length) * 28);
      onProgress(pct, `Bikin halaman PDF ${index + 1}/${pages.length}…`);
    }
  });

  return pdf.output('blob');
}

/**
 * Memasang fitur Scan Dokumen ke dalam slot halaman fitur Olyka.
 */
export function mountScanTool({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  optionsSlot.innerHTML = '';

  // Status internal alat
  let sourceImage = null;
  let sourceObjectUrl = null;
  let sourceFileName = 'dokumen-scan';
  let rotationDeg = 0;
  let workingCanvas = null; // Resolusi kerja (maks 2200 px)
  let previewSample = null; // Resolusi ringan (maks 560 px) untuk pratinjau mulus
  let corners = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
  ];
  let activeFilter = 'cerah';
  let filterStrength = 50;
  let paperKey = 'a4';
  let orientationMode = 'auto';
  let draggingIndex = -1;
  let previewTimer = null;

  // Daftar halaman PDF gabungan (multi-halaman opsional)
  const pdfQueue = [];
  const managedBlobUrls = new Set();

  function trackUrl(url) {
    managedBlobUrls.add(url);
    return url;
  }

  function revokeUrl(url) {
    if (!url) return;
    URL.revokeObjectURL(url);
    managedBlobUrls.delete(url);
  }

  function clearResultUrls() {
    managedBlobUrls.forEach((url) => URL.revokeObjectURL(url));
    managedBlobUrls.clear();
  }

  function revokeSourceUrl() {
    if (sourceObjectUrl) {
      URL.revokeObjectURL(sourceObjectUrl);
      sourceObjectUrl = null;
    }
  }

  // ===== Antarmuka Opsi & Area Luruskan Perspektif =====
  const editorWrap = document.createElement('div');
  editorWrap.className = 'scan-editor';
  editorWrap.hidden = true;

  const detectBanner = document.createElement('p');
  detectBanner.className = 'tool-inline-note scan-detect-note';
  detectBanner.setAttribute('aria-live', 'polite');

  const toolbar = document.createElement('div');
  toolbar.className = 'scan-toolbar';

  const makeToolBtn = (text, label, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-chip-btn';
    btn.textContent = text;
    if (label) btn.setAttribute('aria-label', label);
    btn.addEventListener('click', onClick);
    return btn;
  };

  toolbar.append(
    makeToolBtn('Auto deteksi', 'Deteksi ulang 4 sudut kertas', () => {
      if (!workingCanvas) return;
      runAutoDetect();
      drawCropCanvas();
      scheduleLivePreview(0);
    }),
    makeToolBtn('Full foto', 'Pilih semua area foto', () => {
      corners = [
        { x: 0.01, y: 0.01 },
        { x: 0.99, y: 0.01 },
        { x: 0.99, y: 0.99 },
        { x: 0.01, y: 0.99 },
      ];
      detectBanner.textContent = 'Full foto dipilih. Geser titiknya kalau mau crop tepi.';
      drawCropCanvas();
      scheduleLivePreview(0);
    }),
    makeToolBtn('↺ Putar kiri', 'Putar 90 derajat ke kiri', () => {
      if (!sourceImage) return;
      rotationDeg = (rotationDeg + 270) % 360;
      rebuildWorkingImage(true);
    }),
    makeToolBtn('↻ Putar kanan', 'Putar 90 derajat ke kanan', () => {
      if (!sourceImage) return;
      rotationDeg = (rotationDeg + 90) % 360;
      rebuildWorkingImage(true);
    })
  );

  // Dua kanvas berdampingan (desktop) / bertumpuk (HP): Kiri = pilih 4 sudut, Kanan = pratinjau lurus
  const stageGrid = document.createElement('div');
  stageGrid.className = 'scan-stage-grid';

  const cropCard = document.createElement('div');
  cropCard.className = 'scan-canvas-card';
  const cropCaption = document.createElement('p');
  cropCaption.className = 'scan-canvas-caption';
  cropCaption.textContent = '1. Geser 4 titik ke sudut kertas';
  const cropCanvas = document.createElement('canvas');
  cropCanvas.className = 'scan-crop-canvas';
  cropCanvas.setAttribute('data-testid', 'scan-crop-canvas');
  cropCanvas.setAttribute('aria-label', 'Area crop 4 sudut dokumen');
  cropCard.append(cropCaption, cropCanvas);

  const liveCard = document.createElement('div');
  liveCard.className = 'scan-canvas-card';
  const liveCaption = document.createElement('p');
  liveCaption.className = 'scan-canvas-caption';
  liveCaption.textContent = '2. Preview hasil';
  const liveCanvas = document.createElement('canvas');
  liveCanvas.className = 'scan-live-canvas';
  liveCanvas.setAttribute('data-testid', 'scan-live-canvas');
  liveCanvas.setAttribute('aria-label', 'Preview scan');
  liveCard.append(liveCaption, liveCanvas);

  stageGrid.append(cropCard, liveCard);

  // Kontrol filter + slider ketegasan + pilihan kertas PDF
  const controlsGrid = document.createElement('div');
  controlsGrid.className = 'scan-controls-grid';

  const filterBlock = document.createElement('div');
  filterBlock.className = 'scan-control-block';
  const filterTitle = document.createElement('span');
  filterTitle.className = 'scan-control-label';
  filterTitle.textContent = 'Filter';
  const filterRow = document.createElement('div');
  filterRow.className = 'scan-filter-row';
  filterRow.setAttribute('role', 'group');
  filterRow.setAttribute('aria-label', 'Pilihan filter scan');

  const filterButtons = new Map();
  FILTER_OPTIONS.forEach((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-filter-btn';
    btn.dataset.filter = opt.id;
    btn.textContent = opt.label;
    const isActive = opt.id === activeFilter;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.addEventListener('click', () => {
      activeFilter = opt.id;
      filterButtons.forEach((el, key) => {
        const active = key === activeFilter;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
      updateStrengthLabel();
      scheduleLivePreview(0);
    });
    filterButtons.set(opt.id, btn);
    filterRow.appendChild(btn);
  });
  filterBlock.append(filterTitle, filterRow);

  const sliderBlock = document.createElement('div');
  sliderBlock.className = 'scan-control-block';
  const sliderHead = document.createElement('div');
  sliderHead.className = 'scan-slider-head';
  const sliderLabel = document.createElement('label');
  sliderLabel.className = 'scan-control-label';
  sliderLabel.htmlFor = 'scan-strength-range';
  const sliderValue = document.createElement('span');
  sliderValue.className = 'scan-slider-val';
  sliderHead.append(sliderLabel, sliderValue);

  const strengthInput = document.createElement('input');
  strengthInput.type = 'range';
  strengthInput.id = 'scan-strength-range';
  strengthInput.className = 'scan-range';
  strengthInput.min = '0';
  strengthInput.max = '100';
  strengthInput.value = String(filterStrength);

  function updateStrengthLabel() {
    if (activeFilter === 'bw') {
      sliderLabel.textContent = 'Tebal tinta';
    } else if (activeFilter === 'warna') {
      sliderLabel.textContent = 'Kontras';
    } else if (activeFilter === 'abu') {
      sliderLabel.textContent = 'Kontras';
    } else {
      sliderLabel.textContent = 'Kecerahan';
    }
    sliderValue.textContent = `${filterStrength}%`;
  }
  updateStrengthLabel();

  strengthInput.addEventListener('input', () => {
    filterStrength = Number(strengthInput.value);
    updateStrengthLabel();
    scheduleLivePreview(60);
  });
  sliderBlock.append(sliderHead, strengthInput);

  // Pilihan kertas PDF
  const pdfBlock = document.createElement('div');
  pdfBlock.className = 'scan-control-block scan-pdf-opts';
  const paperWrap = document.createElement('label');
  paperWrap.className = 'scan-select-label';
  const paperText = document.createElement('span');
  paperText.textContent = 'Kertas PDF';
  const paperSelect = document.createElement('select');
  paperSelect.className = 'scan-select';
  Object.entries(PAPER_SIZES_MM).forEach(([key, val]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = val.label;
    paperSelect.appendChild(opt);
  });
  paperSelect.value = paperKey;
  paperSelect.addEventListener('change', () => {
    paperKey = paperSelect.value;
  });
  paperWrap.append(paperText, paperSelect);

  const orientWrap = document.createElement('label');
  orientWrap.className = 'scan-select-label';
  const orientText = document.createElement('span');
  orientText.textContent = 'Orientasi';
  const orientSelect = document.createElement('select');
  orientSelect.className = 'scan-select';
  [
    ['auto', 'Auto'],
    ['portrait', 'Portrait'],
    ['landscape', 'Landscape'],
  ].forEach(([val, text]) => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = text;
    orientSelect.appendChild(opt);
  });
  orientSelect.value = orientationMode;
  orientSelect.addEventListener('change', () => {
    orientationMode = orientSelect.value;
  });
  orientWrap.append(orientText, orientSelect);

  pdfBlock.append(paperWrap, orientWrap);
  controlsGrid.append(filterBlock, sliderBlock, pdfBlock);

  editorWrap.append(detectBanner, toolbar, stageGrid, controlsGrid);

  // Slot daftar halaman PDF gabungan (muncul bila pengguna menambah halaman)
  const queueWrap = document.createElement('div');
  queueWrap.className = 'scan-queue';
  queueWrap.hidden = true;

  optionsSlot.append(editorWrap, queueWrap);

  // ===== Render Hasil Kosong Awal =====
  function renderEmptyResult() {
    resultsSlot.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result-box';
    const text = document.createElement('span');
    text.textContent = 'Upload foto dokumen, rapihin 4 sudutnya, terus klik Mulai.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.disabled = true;
    btn.textContent = 'Download PDF';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  renderEmptyResult();

  // ===== Fungsi Bantu Kanvas Interaktif =====
  function getCropDisplayScale() {
    const maxW = 520;
    const maxH = 440;
    const scale = Math.min(1, maxW / workingCanvas.width, maxH / workingCanvas.height);
    return {
      width: Math.max(120, Math.round(workingCanvas.width * scale)),
      height: Math.max(120, Math.round(workingCanvas.height * scale)),
    };
  }

  function drawCropCanvas() {
    if (!workingCanvas) return;
    const { width, height } = getCropDisplayScale();
    if (cropCanvas.width !== width || cropCanvas.height !== height) {
      cropCanvas.width = width;
      cropCanvas.height = height;
    }

    const ctx = cropCanvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(workingCanvas, 0, 0, width, height);

    const pts = corners.map((c) => ({ x: c.x * width, y: c.y * height }));

    // Gelapkan area di luar 4 sudut dokumen memakai evenodd fill rule
    ctx.save();
    ctx.fillStyle = 'rgba(26, 13, 18, 0.45)';
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Garis tepi dokumen aktif
    ctx.save();
    ctx.strokeStyle = '#F49AB9';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.stroke();

    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#FFFCEB';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 4 titik pegangan sudut yang besar & nyaman disentuh di HP
    const radius = Math.max(9, Math.min(13, Math.round(Math.min(width, height) * 0.032)));
    pts.forEach((p, idx) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius + 2, 0, Math.PI * 2);
      ctx.fillStyle = '#3D2B30';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = draggingIndex === idx ? '#FFE680' : '#F49AB9';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, radius * 0.34), 0, Math.PI * 2);
      ctx.fillStyle = '#FFFCEB';
      ctx.fill();
      ctx.restore();
    });
  }

  function renderLivePreview() {
    if (!previewSample) return;
    try {
      const srcData = previewSample.imageData.data;
      const { width: dstW, height: dstH } = computeOutputSize(
        corners,
        previewSample.width,
        previewSample.height,
        460
      );
      const warped = warpPerspectiveImageData(
        srcData,
        previewSample.width,
        previewSample.height,
        corners,
        dstW,
        dstH
      );
      const filtered = applyScanFilter(warped, dstW, dstH, activeFilter, filterStrength);
      liveCanvas.width = dstW;
      liveCanvas.height = dstH;
      const ctx = liveCanvas.getContext('2d');
      ctx.putImageData(new ImageData(filtered, dstW, dstH), 0, 0);
    } catch {
      // Abaikan sementara jika 4 titik sedang segaris saat pengguna menyeret
    }
  }

  function scheduleLivePreview(delay = 50) {
    if (previewTimer) window.clearTimeout(previewTimer);
    if (delay <= 0) {
      renderLivePreview();
      return;
    }
    previewTimer = window.setTimeout(() => {
      previewTimer = null;
      renderLivePreview();
    }, delay);
  }

  function runAutoDetect() {
    if (!workingCanvas) return;
    const sample = downsampleCanvas(workingCanvas, 320);
    const result = detectDocumentCorners(sample.imageData.data, sample.width, sample.height);
    corners = result.corners;
    detectBanner.textContent = result.autoDetected
      ? 'Sudut udah kedeteksi. Geser lagi aja kalau kurang pas.'
      : 'Tepinya kurang jelas — geser 4 titiknya manual ya.';
  }

  function rebuildWorkingImage(runDetect = true) {
    if (!sourceImage) return;
    workingCanvas = buildRotatedCanvas(sourceImage, rotationDeg, 2200);
    previewSample = downsampleCanvas(workingCanvas, 520);
    if (runDetect) {
      runAutoDetect();
    }
    drawCropCanvas();
    scheduleLivePreview(0);
  }

  // ===== Interaksi Seret 4 Sudut (Mouse & Sentuh) =====
  function getNormalizedPointerPos(event) {
    const rect = cropCanvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width);
    const y = (event.clientY - rect.top) / Math.max(1, rect.height);
    return clampCorner({ x, y });
  }

  cropCanvas.addEventListener('pointerdown', (event) => {
    if (!workingCanvas) return;
    const pos = getNormalizedPointerPos(event);
    const rect = cropCanvas.getBoundingClientRect();
    const hitRadiusPx = 30;

    let closest = -1;
    let bestDist = Infinity;
    corners.forEach((c, idx) => {
      const dx = (c.x - pos.x) * rect.width;
      const dy = (c.y - pos.y) * rect.height;
      const d = Math.hypot(dx, dy);
      if (d < bestDist && d <= hitRadiusPx) {
        bestDist = d;
        closest = idx;
      }
    });

    if (closest >= 0) {
      draggingIndex = closest;
      cropCanvas.setPointerCapture(event.pointerId);
      cropCanvas.setAttribute('aria-label', `Geser sudut ${HANDLE_LABELS[closest]}`);
      drawCropCanvas();
      event.preventDefault();
    }
  });

  cropCanvas.addEventListener('pointermove', (event) => {
    if (draggingIndex < 0 || !workingCanvas) return;
    corners[draggingIndex] = getNormalizedPointerPos(event);
    drawCropCanvas();
    scheduleLivePreview(45);
    event.preventDefault();
  });

  const endDrag = (event) => {
    if (draggingIndex < 0) return;
    try {
      if (cropCanvas.hasPointerCapture(event.pointerId)) {
        cropCanvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Abaikan jika capture sudah dilepas browser
    }
    draggingIndex = -1;
    corners = orderCorners(corners);
    cropCanvas.setAttribute('aria-label', 'Area crop 4 sudut dokumen');
    drawCropCanvas();
    scheduleLivePreview(0);
  };

  cropCanvas.addEventListener('pointerup', endDrag);
  cropCanvas.addEventListener('pointercancel', endDrag);

  // ===== Daftar Halaman PDF Gabungan =====
  function renderQueue() {
    queueWrap.innerHTML = '';
    if (pdfQueue.length === 0) {
      queueWrap.hidden = true;
      return;
    }

    queueWrap.hidden = false;
    const head = document.createElement('div');
    head.className = 'scan-queue-head';
    const title = document.createElement('strong');
    title.textContent = `PDF gabungan (${pdfQueue.length} hal.)`;

    const mergeBtn = document.createElement('button');
    mergeBtn.type = 'button';
    mergeBtn.className = 'btn-primary scan-merge-btn';
    mergeBtn.textContent = 'Download Gabungan';
    mergeBtn.addEventListener('click', async () => {
      if (pdfQueue.length === 0) return;
      onBusy(true);
      cat.setActivity('working', 'Gabungin PDF…');
      try {
        const blob = await buildPdfBlobFromPages(pdfQueue, {
          paperKey,
          orientationMode,
          onProgress,
        });
        const url = trackUrl(URL.createObjectURL(blob));
        const a = document.createElement('a');
        a.href = url;
        a.download = `olyka-scan-gabungan-${pdfQueue.length}-halaman.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        onProgress(100, `PDF gabungan (${pdfQueue.length} hal.) siap.`);
        cat.setActivity('done', 'Gabungan beres.', 2500);
      } catch (err) {
        onProgress(0, 'Gagal gabungin PDF.');
        cat.setActivity('error', 'Error pas gabungin.', 2500);
        showErrorBox('Gagal gabungin PDF', err?.message);
      } finally {
        onBusy(false);
      }
    });

    head.append(title, mergeBtn);
    queueWrap.appendChild(head);

    const list = document.createElement('div');
    list.className = 'scan-queue-list';

    pdfQueue.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'scan-queue-item';

      const thumb = document.createElement('img');
      thumb.src = item.thumbDataUrl;
      thumb.alt = `Halaman scan ${idx + 1}`;
      thumb.className = 'scan-queue-thumb';

      const meta = document.createElement('div');
      meta.className = 'scan-queue-meta';
      const label = document.createElement('strong');
      label.textContent = `Hal. ${idx + 1}`;
      const desc = document.createElement('span');
      desc.textContent = `${item.name} · ${item.width} × ${item.height} px`;
      meta.append(label, desc);

      const controls = document.createElement('div');
      controls.className = 'scan-queue-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'scan-mini-btn';
      upBtn.textContent = '↑';
      upBtn.setAttribute('aria-label', `Pindahkan halaman ${idx + 1} ke atas`);
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        const tmp = pdfQueue[idx - 1];
        pdfQueue[idx - 1] = pdfQueue[idx];
        pdfQueue[idx] = tmp;
        renderQueue();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'scan-mini-btn';
      downBtn.textContent = '↓';
      downBtn.setAttribute('aria-label', `Pindahkan halaman ${idx + 1} ke bawah`);
      downBtn.disabled = idx === pdfQueue.length - 1;
      downBtn.addEventListener('click', () => {
        const tmp = pdfQueue[idx + 1];
        pdfQueue[idx + 1] = pdfQueue[idx];
        pdfQueue[idx] = tmp;
        renderQueue();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'scan-mini-btn is-del';
      delBtn.textContent = '×';
      delBtn.setAttribute('aria-label', `Hapus halaman ${idx + 1}`);
      delBtn.addEventListener('click', () => {
        pdfQueue.splice(idx, 1);
        renderQueue();
      });

      controls.append(upBtn, downBtn, delBtn);
      card.append(thumb, meta, controls);
      list.appendChild(card);
    });

    queueWrap.appendChild(list);
  }

  function showErrorBox(headingText, detailText) {
    resultsSlot.innerHTML = '';
    const errBox = document.createElement('div');
    errBox.className = 'file-feedback is-err';
    errBox.setAttribute('role', 'alert');
    const strong = document.createElement('strong');
    strong.textContent = headingText;
    const detail = document.createElement('span');
    detail.className = 'file-feedback-meta';
    detail.textContent = detailText || 'Gagal proses gambarnya.';
    errBox.append(strong, detail);
    resultsSlot.appendChild(errBox);
  }

  // ===== Muat Foto Baru ke Editor =====
  async function onFileSelected(file) {
    if (!file) return;
    revokeSourceUrl();
    sourceFileName = file.name || 'dokumen-scan';
    rotationDeg = 0;

    onProgress(10, 'Lagi baca foto…');
    const url = URL.createObjectURL(file);
    sourceObjectUrl = url;

    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      editorWrap.hidden = false;
      rebuildWorkingImage(true);
      onProgress(0, 'Atur sudut & filter, terus klik Mulai.');
    };
    img.onerror = () => {
      showErrorBox('Foto gagal kebuka', 'Coba foto JPG, PNG, atau WebP lain.');
      onProgress(0, 'Gagal buka foto.');
    };
    img.src = url;
  }

  // ===== Proses Konversi Akhir (Resolusi Tinggi + PDF/PNG/JPG) =====
  async function convert() {
    const file = getFile();
    if (!file || !workingCanvas) return;

    clearResultUrls();
    onBusy(true);
    cat.setActivity('working', 'Lagi rapiin scan…');

    try {
      onProgress(18, 'Lurusin sudut & pasang filter…');
      // Beri kesempatan browser memperbarui UI progres sebelum komputasi piksel
      await new Promise((r) => window.requestAnimationFrame(() => r()));

      const finalCanvas = renderScannedCanvas(
        workingCanvas,
        corners,
        activeFilter,
        filterStrength,
        2000
      );

      onProgress(42, 'Bikin PNG, JPG & preview…');
      const pngBlob = await canvasToBlob(finalCanvas, 'image/png');
      const jpgBlob = await canvasToBlob(finalCanvas, 'image/jpeg', 0.9);
      const jpegDataUrl = finalCanvas.toDataURL('image/jpeg', 0.88);
      const thumbCanvas = downsampleCanvas(finalCanvas, 120).canvas;
      const thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

      const currentPageObj = {
        name: sourceFileName,
        width: finalCanvas.width,
        height: finalCanvas.height,
        jpegDataUrl,
        thumbDataUrl,
      };

      const pdfBlob = await buildPdfBlobFromPages([currentPageObj], {
        paperKey,
        orientationMode,
        onProgress,
      });

      const pdfUrl = trackUrl(URL.createObjectURL(pdfBlob));
      const pngUrl = trackUrl(URL.createObjectURL(pngBlob));
      const jpgUrl = trackUrl(URL.createObjectURL(jpgBlob));

      const pdfName = buildSafeOutputName(sourceFileName, 'pdf');
      const pngName = buildSafeOutputName(sourceFileName, 'png');
      const jpgName = buildSafeOutputName(sourceFileName, 'jpg');

      const activeFilterLabel =
        FILTER_OPTIONS.find((f) => f.id === activeFilter)?.label || 'Dokumen Cerah';

      resultsSlot.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'result-panel';

      const head = document.createElement('div');
      head.className = 'result-panel-head';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `Beres: ${pdfName}`;
      const meta = document.createElement('span');
      meta.className = 'result-meta';
      meta.textContent = `${finalCanvas.width} × ${finalCanvas.height} px · ${activeFilterLabel} · ${PAPER_SIZES_MM[paperKey].label.split(' ')[0]}`;
      info.append(title, meta);

      const btnGroup = document.createElement('div');
      btnGroup.className = 'result-btn-group';

      const dlPdf = document.createElement('a');
      dlPdf.href = pdfUrl;
      dlPdf.download = pdfName;
      dlPdf.className = 'btn-primary';
      dlPdf.textContent = 'Download PDF';

      const dlPng = document.createElement('a');
      dlPng.href = pngUrl;
      dlPng.download = pngName;
      dlPng.className = 'btn-secondary';
      dlPng.textContent = 'PNG';

      const dlJpg = document.createElement('a');
      dlJpg.href = jpgUrl;
      dlJpg.download = jpgName;
      dlJpg.className = 'btn-secondary';
      dlJpg.textContent = 'JPG';

      const addQueueBtn = document.createElement('button');
      addQueueBtn.type = 'button';
      addQueueBtn.className = 'btn-secondary';
      addQueueBtn.textContent = '+ Gabung PDF';
      addQueueBtn.addEventListener('click', () => {
        pdfQueue.push({ ...currentPageObj });
        renderQueue();
        addQueueBtn.textContent = `Masuk (${pdfQueue.length} hal.)`;
        cat.setActivity('done', `Masuk hal. ${pdfQueue.length}.`, 1800);
      });

      btnGroup.append(dlPdf, dlPng, dlJpg, addQueueBtn);
      head.append(info, btnGroup);

      const previewWrap = document.createElement('div');
      previewWrap.className = 'scan-result-preview-wrap';
      const previewImg = document.createElement('img');
      previewImg.src = pngUrl;
      previewImg.alt = `Hasil scan ${sourceFileName}`;
      previewImg.className = 'scan-result-img';
      previewWrap.appendChild(previewImg);

      card.append(head, previewWrap);
      resultsSlot.appendChild(card);

      onProgress(100, 'Done, siap download.');
      cat.setActivity('done', 'Scan beres.', 2500);
    } catch (err) {
      onProgress(0, 'Gagal scan.');
      showErrorBox('Gagal proses scan', err?.message);
      cat.setActivity('error', 'Error pas scan.', 2500);
    } finally {
      onBusy(false);
    }
  }

  return {
    onFileSelected,
    convert,
    reset() {
      if (previewTimer) {
        window.clearTimeout(previewTimer);
        previewTimer = null;
      }
      revokeSourceUrl();
      clearResultUrls();
      sourceImage = null;
      workingCanvas = null;
      previewSample = null;
      rotationDeg = 0;
      editorWrap.hidden = true;
      renderEmptyResult();
      onProgress(0, 'Siap nih');
    },
    destroy() {
      if (previewTimer) {
        window.clearTimeout(previewTimer);
        previewTimer = null;
      }
      revokeSourceUrl();
      clearResultUrls();
    },
  };
}
