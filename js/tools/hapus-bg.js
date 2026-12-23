// Fitur Hapus Background — Mode Sederhana (instan flood-fill/global) dan Mode AI (@imgly/background-removal 1.7.0).

import {
  AI_BG_MODELS,
  compositeOnBackground,
  detectEdgeDominantColor,
  hexToRgb,
  removeSolidBackground,
  rgbToHex,
} from '../core/bg-remover.js';
import { buildSafeOutputName } from '../core/doc-parser.js';
import { BG_REMOVAL_AI, loadBgRemovalAi } from '../core/lazy-loader.js';

const BG_PRESETS = [
  { id: 'transparent', label: 'Transparan', hex: null },
  { id: 'white', label: 'Putih', hex: '#ffffff' },
  { id: 'black', label: 'Hitam', hex: '#000000' },
  { id: 'pink', label: 'Pink pastel', hex: '#ffe0ea' },
  { id: 'custom', label: 'Warna lain', hex: '#fff4c2' },
];

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal bikin file gambar.'));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

function drawImageToCanvas(img, maxEdge = 2400) {
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/**
 * Memasang fitur Hapus Background (Mode Sederhana & Mode AI) ke halaman fitur Olyka.
 */
export function mountHapusBg({ optionsSlot, resultsSlot, getFile, onProgress, onBusy, cat }) {
  optionsSlot.innerHTML = '';

  let activeMode = 'simple'; // 'simple' | 'ai'
  let aiModelId = 'isnet_quint8';
  let simpleRegionMode = 'flood'; // 'flood' | 'global'
  let targetHex = '#ffffff';
  let tolerance = 28;
  let feather = 30;
  let defringe = true;
  let outputBgId = 'transparent';
  let customOutputHex = '#fff4c2';

  let sourceImage = null;
  let sourceObjectUrl = null;
  let sourceFileName = 'gambar-tanpa-bg';
  let workingCanvas = null;
  let previewCanvasSample = null;
  let previewTimer = null;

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

  // ===== Tab Pilihan Mode: Sederhana vs AI =====
  const modeWrap = document.createElement('div');
  modeWrap.className = 'bg-mode-tabs';
  modeWrap.setAttribute('role', 'tablist');
  modeWrap.setAttribute('aria-label', 'Mode hapus background');

  const simpleTabBtn = document.createElement('button');
  simpleTabBtn.type = 'button';
  simpleTabBtn.className = 'bg-mode-tab is-active';
  simpleTabBtn.setAttribute('role', 'tab');
  simpleTabBtn.setAttribute('aria-selected', 'true');
  simpleTabBtn.textContent = 'Sederhana (Cepat)';

  const aiTabBtn = document.createElement('button');
  aiTabBtn.type = 'button';
  aiTabBtn.className = 'bg-mode-tab';
  aiTabBtn.setAttribute('role', 'tab');
  aiTabBtn.setAttribute('aria-selected', 'false');
  aiTabBtn.textContent = 'Mode AI (Foto ramai)';

  modeWrap.append(simpleTabBtn, aiTabBtn);

  // ===== Panel Kontrol Mode Sederhana =====
  const simplePanel = document.createElement('div');
  simplePanel.className = 'bg-panel';

  const simpleIntro = document.createElement('p');
  simpleIntro.className = 'tool-inline-note';
  simpleIntro.textContent =
    'Pas buat BG polos (putih, hitam, green screen). Langsung jalan tanpa download model. Klik aja area BG di foto kiri buat pilih warnanya.';

  const simpleControls = document.createElement('div');
  simpleControls.className = 'bg-controls-grid';

  // Warna latar yang dihapus
  const colorBlock = document.createElement('div');
  colorBlock.className = 'scan-control-block';
  const colorLabel = document.createElement('label');
  colorLabel.className = 'scan-control-label';
  colorLabel.htmlFor = 'bg-target-color';
  colorLabel.textContent = 'Warna BG';

  const colorRow = document.createElement('div');
  colorRow.className = 'bg-color-row';
  const colorPicker = document.createElement('input');
  colorPicker.type = 'color';
  colorPicker.id = 'bg-target-color';
  colorPicker.className = 'bg-color-picker';
  colorPicker.value = targetHex;

  const colorHexText = document.createElement('span');
  colorHexText.className = 'bg-hex-badge';
  colorHexText.textContent = targetHex.toUpperCase();

  const autoColorBtn = document.createElement('button');
  autoColorBtn.type = 'button';
  autoColorBtn.className = 'scan-chip-btn';
  autoColorBtn.textContent = 'Auto tepi';
  autoColorBtn.addEventListener('click', () => {
    if (!previewCanvasSample) return;
    detectTargetColorFromPreview();
    scheduleSimplePreview(0);
  });

  colorPicker.addEventListener('input', () => {
    targetHex = colorPicker.value;
    colorHexText.textContent = targetHex.toUpperCase();
    scheduleSimplePreview(40);
  });
  colorRow.append(colorPicker, colorHexText, autoColorBtn);
  colorBlock.append(colorLabel, colorRow);

  // Area penghapusan: Dari tepi saja vs Global
  const regionBlock = document.createElement('div');
  regionBlock.className = 'scan-control-block';
  const regionLabel = document.createElement('span');
  regionLabel.className = 'scan-control-label';
  regionLabel.textContent = 'Area hapus';
  const regionRow = document.createElement('div');
  regionRow.className = 'scan-filter-row';

  const floodBtn = document.createElement('button');
  floodBtn.type = 'button';
  floodBtn.className = 'scan-filter-btn is-active';
  floodBtn.setAttribute('aria-pressed', 'true');
  floodBtn.textContent = 'Dari tepi (aman)';

  const globalBtn = document.createElement('button');
  globalBtn.type = 'button';
  globalBtn.className = 'scan-filter-btn';
  globalBtn.setAttribute('aria-pressed', 'false');
  globalBtn.textContent = 'Semua warna sama';

  const setRegionMode = (mode) => {
    simpleRegionMode = mode;
    floodBtn.classList.toggle('is-active', mode === 'flood');
    floodBtn.setAttribute('aria-pressed', String(mode === 'flood'));
    globalBtn.classList.toggle('is-active', mode === 'global');
    globalBtn.setAttribute('aria-pressed', String(mode === 'global'));
    scheduleSimplePreview(0);
  };
  floodBtn.addEventListener('click', () => setRegionMode('flood'));
  globalBtn.addEventListener('click', () => setRegionMode('global'));
  regionRow.append(floodBtn, globalBtn);
  regionBlock.append(regionLabel, regionRow);

  // Slider Toleransi
  const tolBlock = document.createElement('div');
  tolBlock.className = 'scan-control-block';
  const tolHead = document.createElement('div');
  tolHead.className = 'scan-slider-head';
  const tolLabel = document.createElement('label');
  tolLabel.className = 'scan-control-label';
  tolLabel.htmlFor = 'bg-tol-range';
  tolLabel.textContent = 'Toleransi';
  const tolVal = document.createElement('span');
  tolVal.className = 'scan-slider-val';
  tolVal.textContent = `${tolerance}%`;
  tolHead.append(tolLabel, tolVal);
  const tolInput = document.createElement('input');
  tolInput.type = 'range';
  tolInput.id = 'bg-tol-range';
  tolInput.className = 'scan-range';
  tolInput.min = '0';
  tolInput.max = '100';
  tolInput.value = String(tolerance);
  tolInput.addEventListener('input', () => {
    tolerance = Number(tolInput.value);
    tolVal.textContent = `${tolerance}%`;
    scheduleSimplePreview(50);
  });
  tolBlock.append(tolHead, tolInput);

  // Slider Haluskan Pinggiran
  const fthBlock = document.createElement('div');
  fthBlock.className = 'scan-control-block';
  const fthHead = document.createElement('div');
  fthHead.className = 'scan-slider-head';
  const fthLabel = document.createElement('label');
  fthLabel.className = 'scan-control-label';
  fthLabel.htmlFor = 'bg-fth-range';
  fthLabel.textContent = 'Haluskan tepi';
  const fthVal = document.createElement('span');
  fthVal.className = 'scan-slider-val';
  fthVal.textContent = `${feather}%`;
  fthHead.append(fthLabel, fthVal);
  const fthInput = document.createElement('input');
  fthInput.type = 'range';
  fthInput.id = 'bg-fth-range';
  fthInput.className = 'scan-range';
  fthInput.min = '0';
  fthInput.max = '100';
  fthInput.value = String(feather);
  fthInput.addEventListener('input', () => {
    feather = Number(fthInput.value);
    fthVal.textContent = `${feather}%`;
    scheduleSimplePreview(50);
  });
  fthBlock.append(fthHead, fthInput);

  // Checkbox defringe
  const defringeLabel = document.createElement('label');
  defringeLabel.className = 'tool-check-option bg-defringe-opt';
  const defringeCheck = document.createElement('input');
  defringeCheck.type = 'checkbox';
  defringeCheck.checked = defringe;
  defringeCheck.addEventListener('change', () => {
    defringe = defringeCheck.checked;
    scheduleSimplePreview(0);
  });
  const defringeText = document.createElement('span');
  defringeText.textContent = 'Hapus sisa halo di pinggiran';
  defringeLabel.append(defringeCheck, defringeText);

  simpleControls.append(colorBlock, regionBlock, tolBlock, fthBlock, defringeLabel);

  // Pratinjau interaktif Mode Sederhana (muncul saat foto dimuat)
  const simpleStage = document.createElement('div');
  simpleStage.className = 'scan-stage-grid';
  simpleStage.hidden = true;

  const srcCard = document.createElement('div');
  srcCard.className = 'scan-canvas-card';
  const srcCaption = document.createElement('p');
  srcCaption.className = 'scan-canvas-caption';
  srcCaption.textContent = '1. Foto asli (klik warna BG)';
  const srcCanvas = document.createElement('canvas');
  srcCanvas.className = 'bg-source-canvas';
  srcCanvas.setAttribute('aria-label', 'Foto asli, klik area BG');
  srcCard.append(srcCaption, srcCanvas);

  const outCard = document.createElement('div');
  outCard.className = 'scan-canvas-card';
  const outCaption = document.createElement('p');
  outCaption.className = 'scan-canvas-caption';
  outCaption.textContent = '2. Preview hasil';
  const outWrap = document.createElement('div');
  outWrap.className = 'bg-checker-wrap';
  const outCanvas = document.createElement('canvas');
  outCanvas.className = 'scan-live-canvas';
  outCanvas.setAttribute('aria-label', 'Preview hasil hapus BG');
  outWrap.appendChild(outCanvas);
  outCard.append(outCaption, outWrap);

  simpleStage.append(srcCard, outCard);

  // Klik foto asli sebagai pipet warna
  srcCanvas.addEventListener('click', (event) => {
    if (!previewCanvasSample) return;
    const rect = srcCanvas.getBoundingClientRect();
    const px = Math.max(
      0,
      Math.min(
        previewCanvasSample.width - 1,
        Math.floor(((event.clientX - rect.left) / Math.max(1, rect.width)) * previewCanvasSample.width)
      )
    );
    const py = Math.max(
      0,
      Math.min(
        previewCanvasSample.height - 1,
        Math.floor(((event.clientY - rect.top) / Math.max(1, rect.height)) * previewCanvasSample.height)
      )
    );
    const i = (py * previewCanvasSample.width + px) * 4;
    const d = previewCanvasSample.imageData.data;
    targetHex = rgbToHex(d[i], d[i + 1], d[i + 2]);
    colorPicker.value = targetHex;
    colorHexText.textContent = targetHex.toUpperCase();
    scheduleSimplePreview(0);
    cat.setActivity('done', `Pilih ${targetHex.toUpperCase()}.`, 1500);
  });

  simplePanel.append(simpleIntro, simpleControls, simpleStage);

  // ===== Panel Kontrol Mode AI =====
  const aiPanel = document.createElement('div');
  aiPanel.className = 'bg-panel';
  aiPanel.hidden = true;

  const aiNotice = document.createElement('div');
  aiNotice.className = 'word-pdf-warning';
  aiNotice.setAttribute('role', 'note');
  const aiNoticeTitle = document.createElement('strong');
  aiNoticeTitle.textContent = 'Heads up Mode AI';
  const aiNoticeText = document.createElement('span');
  aiNoticeText.textContent = `Tetap jalan di browser. Pertama kali dipakai bakal download @imgly/background-removal (${BG_REMOVAL_AI.version}) dari esm.sh & model dari staticimgly.com, habis itu ke-cache.`;
  aiNotice.append(aiNoticeTitle, aiNoticeText);

  const aiModelWrap = document.createElement('label');
  aiModelWrap.className = 'scan-select-label';
  aiModelWrap.htmlFor = 'bg-ai-model';
  const aiModelText = document.createElement('span');
  aiModelText.textContent = 'Model AI';
  const aiModelSelect = document.createElement('select');
  aiModelSelect.id = 'bg-ai-model';
  aiModelSelect.className = 'scan-select';
  Object.values(AI_BG_MODELS).forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `${m.label} — ${m.sizeNote}`;
    aiModelSelect.appendChild(opt);
  });
  aiModelSelect.value = aiModelId;
  aiModelSelect.addEventListener('change', () => {
    aiModelId = aiModelSelect.value;
  });
  aiModelWrap.append(aiModelText, aiModelSelect);
  aiPanel.append(aiNotice, aiModelWrap);

  // ===== Pilihan Latar Pengganti Hasil (Berlaku untuk Kedua Mode) =====
  const outBgBlock = document.createElement('div');
  outBgBlock.className = 'bg-output-block';
  const outBgLabel = document.createElement('span');
  outBgLabel.className = 'scan-control-label';
  outBgLabel.textContent = 'BG hasil';

  const outBgRow = document.createElement('div');
  outBgRow.className = 'scan-filter-row';

  const customOutPicker = document.createElement('input');
  customOutPicker.type = 'color';
  customOutPicker.className = 'bg-color-picker';
  customOutPicker.value = customOutputHex;
  customOutPicker.hidden = true;
  customOutPicker.setAttribute('aria-label', 'Pilih warna latar pengganti');
  customOutPicker.addEventListener('input', () => {
    customOutputHex = customOutPicker.value;
    if (activeMode === 'simple') scheduleSimplePreview(40);
  });

  const outBgBtns = new Map();
  BG_PRESETS.forEach((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-filter-btn';
    btn.textContent = preset.label;
    const active = preset.id === outputBgId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', () => {
      outputBgId = preset.id;
      outBgBtns.forEach((el, k) => {
        const isAct = k === outputBgId;
        el.classList.toggle('is-active', isAct);
        el.setAttribute('aria-pressed', String(isAct));
      });
      customOutPicker.hidden = outputBgId !== 'custom';
      if (activeMode === 'simple') scheduleSimplePreview(0);
    });
    outBgBtns.set(preset.id, btn);
    outBgRow.appendChild(btn);
  });
  outBgRow.appendChild(customOutPicker);
  outBgBlock.append(outBgLabel, outBgRow);

  optionsSlot.append(modeWrap, simplePanel, aiPanel, outBgBlock);

  // Perpindahan tab mode
  const setMode = (mode) => {
    activeMode = mode;
    const isSimple = mode === 'simple';
    simpleTabBtn.classList.toggle('is-active', isSimple);
    simpleTabBtn.setAttribute('aria-selected', String(isSimple));
    aiTabBtn.classList.toggle('is-active', !isSimple);
    aiTabBtn.setAttribute('aria-selected', String(!isSimple));
    simplePanel.hidden = !isSimple;
    aiPanel.hidden = isSimple;
    if (isSimple && previewCanvasSample) {
      scheduleSimplePreview(0);
    }
  };
  simpleTabBtn.addEventListener('click', () => setMode('simple'));
  aiTabBtn.addEventListener('click', () => setMode('ai'));

  function getSelectedOutputHex() {
    if (outputBgId === 'transparent') return null;
    if (outputBgId === 'custom') return customOutputHex;
    return BG_PRESETS.find((p) => p.id === outputBgId)?.hex || null;
  }

  function renderEmptyResult() {
    resultsSlot.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result-box';
    const text = document.createElement('span');
    text.textContent = 'Upload foto, pilih mode Sederhana atau AI, terus klik Mulai.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.disabled = true;
    btn.textContent = 'Download PNG';
    box.append(text, btn);
    resultsSlot.appendChild(box);
  }

  renderEmptyResult();

  function showError(headingText, detailText) {
    resultsSlot.innerHTML = '';
    const errBox = document.createElement('div');
    errBox.className = 'file-feedback is-err';
    errBox.setAttribute('role', 'alert');
    const strong = document.createElement('strong');
    strong.textContent = headingText;
    const detail = document.createElement('span');
    detail.className = 'file-feedback-meta';
    detail.textContent = detailText || 'Gagal hapus BG.';
    errBox.append(strong, detail);
    resultsSlot.appendChild(errBox);
  }

  function detectTargetColorFromPreview() {
    if (!previewCanvasSample) return;
    const dom = detectEdgeDominantColor(
      previewCanvasSample.imageData.data,
      previewCanvasSample.width,
      previewCanvasSample.height
    );
    targetHex = dom.hex;
    colorPicker.value = targetHex;
    colorHexText.textContent = targetHex.toUpperCase();
  }

  function renderSimplePreview() {
    if (!previewCanvasSample || activeMode !== 'simple') return;
    const { width, height, imageData } = previewCanvasSample;
    const removed = removeSolidBackground(imageData.data, width, height, {
      targetRgb: hexToRgb(targetHex),
      tolerance,
      feather,
      mode: simpleRegionMode,
      defringe,
    });
    const outHex = getSelectedOutputHex();
    const displayData = outHex
      ? compositeOnBackground(removed.data, width, height, outHex)
      : removed.data;
    outCanvas.width = width;
    outCanvas.height = height;
    outCanvas.getContext('2d').putImageData(new ImageData(displayData, width, height), 0, 0);
  }

  function scheduleSimplePreview(delay = 45) {
    if (previewTimer) window.clearTimeout(previewTimer);
    if (delay <= 0) {
      renderSimplePreview();
      return;
    }
    previewTimer = window.setTimeout(() => {
      previewTimer = null;
      renderSimplePreview();
    }, delay);
  }

  function onFileSelected(file) {
    if (!file) return;
    revokeSourceUrl();
    sourceFileName = file.name || 'gambar-tanpa-bg';
    const url = URL.createObjectURL(file);
    sourceObjectUrl = url;

    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      workingCanvas = drawImageToCanvas(img, 2000);
      const previewCanvas = drawImageToCanvas(img, 420);
      const pCtx = previewCanvas.getContext('2d', { willReadFrequently: true });
      previewCanvasSample = {
        width: previewCanvas.width,
        height: previewCanvas.height,
        imageData: pCtx.getImageData(0, 0, previewCanvas.width, previewCanvas.height),
      };

      srcCanvas.width = previewCanvas.width;
      srcCanvas.height = previewCanvas.height;
      srcCanvas.getContext('2d').drawImage(previewCanvas, 0, 0);
      simpleStage.hidden = false;

      detectTargetColorFromPreview();
      scheduleSimplePreview(0);
    };
    img.onerror = () => {
      showError('Foto gagal kebuka', 'Cek filenya nggak rusak ya (JPG/PNG/WebP).');
    };
    img.src = url;
  }

  async function renderFinalResult(transparentCanvas, modeLabel, extraNote = '') {
    const outHex = getSelectedOutputHex();
    const w = transparentCanvas.width;
    const h = transparentCanvas.height;
    const rawRgba = transparentCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;

    // PNG selalu menyimpan hasil pilihan pengguna (transparan atau warna latar solid)
    const pngCanvas = document.createElement('canvas');
    pngCanvas.width = w;
    pngCanvas.height = h;
    const pngData = outHex ? compositeOnBackground(rawRgba, w, h, outHex) : rawRgba;
    pngCanvas.getContext('2d').putImageData(new ImageData(pngData, w, h), 0, 0);

    // JPG tidak mendukung transparansi, jadi otomatis diisi warna latar pilihan atau putih
    const jpgCanvas = document.createElement('canvas');
    jpgCanvas.width = w;
    jpgCanvas.height = h;
    const jpgData = compositeOnBackground(rawRgba, w, h, outHex || '#ffffff');
    jpgCanvas.getContext('2d').putImageData(new ImageData(jpgData, w, h), 0, 0);

    const pngBlob = await canvasToBlob(pngCanvas, 'image/png');
    const jpgBlob = await canvasToBlob(jpgCanvas, 'image/jpeg', 0.92);

    const pngUrl = trackUrl(URL.createObjectURL(pngBlob));
    const jpgUrl = trackUrl(URL.createObjectURL(jpgBlob));
    const pngName = buildSafeOutputName(sourceFileName, 'png');
    const jpgName = buildSafeOutputName(sourceFileName, 'jpg');

    resultsSlot.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'result-panel';

    const head = document.createElement('div');
    head.className = 'result-panel-head';

    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `Beres: ${pngName}`;
    const meta = document.createElement('span');
    meta.className = 'result-meta';
    const bgLabel = outHex ? `BG ${outHex.toUpperCase()}` : 'Transparan';
    meta.textContent = `${w} × ${h} px · ${modeLabel} · ${bgLabel}`;
    info.append(title, meta);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'result-btn-group';

    const dlPng = document.createElement('a');
    dlPng.href = pngUrl;
    dlPng.download = pngName;
    dlPng.className = 'btn-primary';
    dlPng.textContent = 'Download PNG';

    const dlJpg = document.createElement('a');
    dlJpg.href = jpgUrl;
    dlJpg.download = jpgName;
    dlJpg.className = 'btn-secondary';
    dlJpg.textContent = 'JPG';

    btnGroup.append(dlPng, dlJpg);
    head.append(info, btnGroup);

    card.append(head);

    if (extraNote) {
      const note = document.createElement('p');
      note.className = 'tool-inline-note';
      note.textContent = extraNote;
      card.appendChild(note);
    }

    const previewWrap = document.createElement('div');
    previewWrap.className = 'bg-result-preview-wrap bg-checker-wrap';
    const img = document.createElement('img');
    img.src = pngUrl;
    img.alt = `Hasil hapus background ${sourceFileName}`;
    img.className = 'scan-result-img';
    previewWrap.appendChild(img);

    card.appendChild(previewWrap);
    resultsSlot.appendChild(card);
  }

  async function convert() {
    const file = getFile();
    if (!file || !workingCanvas) return;

    clearResultUrls();
    onBusy(true);

    try {
      if (activeMode === 'simple') {
        cat.setActivity('working', 'Lagi hapus BG…');
        onProgress(20, 'Hapus BG warna polos…');
        await new Promise((r) => window.requestAnimationFrame(() => r()));

        const w = workingCanvas.width;
        const h = workingCanvas.height;
        const srcData = workingCanvas
          .getContext('2d', { willReadFrequently: true })
          .getImageData(0, 0, w, h).data;
        const removed = removeSolidBackground(srcData, w, h, {
          targetRgb: hexToRgb(targetHex),
          tolerance,
          feather,
          mode: simpleRegionMode,
          defringe,
        });

        const resCanvas = document.createElement('canvas');
        resCanvas.width = w;
        resCanvas.height = h;
        resCanvas.getContext('2d').putImageData(new ImageData(removed.data, w, h), 0, 0);

        onProgress(78, 'Bikin PNG & JPG…');
        const pctRemoved = Math.round(removed.removedRatio * 100);
        await renderFinalResult(
          resCanvas,
          `Sederhana (${simpleRegionMode === 'flood' ? 'Tepi' : 'Global'})`,
          `Sekitar ${pctRemoved}% BG udah dihapus. Kalau fotonya ramai, pindah ke Mode AI aja.`
        );
        onProgress(100, 'Done, siap download.');
        cat.setActivity('done', 'BG udah bersih.', 2500);
      } else {
        // Mode AI memakai @imgly/background-removal@1.7.0
        cat.setActivity('working', 'Jalanin Mode AI…');
        const removeBackground = await loadBgRemovalAi(onProgress);
        onProgress(15, 'Siapin model AI (sekali aja)…');

        const resultBlob = await removeBackground(file, {
          publicPath: BG_REMOVAL_AI.publicPath,
          model: aiModelId,
          output: { format: 'image/png', quality: 0.92 },
          progress: (key, current, total) => {
            if (total > 0) {
              const ratio = Math.max(0, Math.min(1, current / total));
              const isFetch = String(key).includes('fetch');
              const pct = isFetch ? 15 + Math.round(ratio * 55) : 70 + Math.round(ratio * 22);
              const label = isFetch
                ? `Download model AI (${Math.round(ratio * 100)}%)…`
                : `Misahin objek (${Math.round(ratio * 100)}%)…`;
              onProgress(pct, label);
            }
          },
        });

        onProgress(94, 'Bikin preview…');
        const tempUrl = URL.createObjectURL(resultBlob);
        try {
          const outImg = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Gagal baca hasil dari AI.'));
            img.src = tempUrl;
          });
          const resCanvas = drawImageToCanvas(outImg, 2400);
          await renderFinalResult(resCanvas, `Mode AI (${aiModelId})`);
        } finally {
          URL.revokeObjectURL(tempUrl);
        }

        onProgress(100, 'Done, siap download.');
        cat.setActivity('done', 'BG udah hilang.', 2500);
      }
    } catch (err) {
      onProgress(0, 'Gagal hapus BG.');
      showError(
        activeMode === 'ai' ? 'Mode AI gagal jalan' : 'Gagal hapus BG',
        err?.message ||
          'Coba foto yang lebih kecil atau pakai Mode Sederhana aja.'
      );
      cat.setActivity('error', 'Error pas hapus BG.', 2500);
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
      previewCanvasSample = null;
      simpleStage.hidden = true;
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
