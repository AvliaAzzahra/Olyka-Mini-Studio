// Mesin murni untuk fitur “Kompres & Konversi” (gambar & PDF sisi browser).

import { formatBytes } from './validation.js';

export const IMAGE_OUTPUT_FORMATS = {
  jpeg: {
    id: 'jpeg',
    label: 'JPG',
    mime: 'image/jpeg',
    ext: 'jpg',
    lossy: true,
  },
  png: {
    id: 'png',
    label: 'PNG',
    mime: 'image/png',
    ext: 'png',
    lossy: false,
  },
  webp: {
    id: 'webp',
    label: 'WebP',
    mime: 'image/webp',
    ext: 'webp',
    lossy: true,
  },
};

export const IMAGE_RESIZE_PRESETS = [
  { id: 'original', label: 'Ukuran asli', maxWidthPx: null },
  { id: '1920', label: '1920 px', maxWidthPx: 1920 },
  { id: '1280', label: '1280 px', maxWidthPx: 1280 },
  { id: '800', label: '800 px', maxWidthPx: 800 },
  { id: 'custom', label: 'Custom', maxWidthPx: null },
];

export const PDF_COMPRESS_PRESETS = {
  ringan: {
    id: 'ringan',
    label: 'Ringan',
    sublabel: 'Tajam',
    maxWidthPx: 1550,
    jpegQuality: 0.85,
    desc: 'Teks masih super tajam, size turun dikit.',
  },
  sedang: {
    id: 'sedang',
    label: 'Sedang',
    sublabel: 'Pas',
    maxWidthPx: 1180,
    jpegQuality: 0.68,
    desc: 'Enak dibaca, size jauh lebih enteng.',
  },
  kuat: {
    id: 'kuat',
    label: 'Kuat',
    sublabel: 'Paling kecil',
    maxWidthPx: 860,
    jpegQuality: 0.48,
    desc: 'Paling hemat — cocok buat KK, KTP, atau surat scan.',
  },
};

export const MIN_CUSTOM_WIDTH = 64;
export const MAX_CUSTOM_WIDTH = 8192;
export const MIN_QUALITY_PERCENT = 10;
export const MAX_QUALITY_PERCENT = 100;

/**
 * Membatasi nilai kualitas slider di rentang 10–100%.
 */
export function clampQualityPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 75;
  return Math.max(MIN_QUALITY_PERCENT, Math.min(MAX_QUALITY_PERCENT, Math.round(num)));
}

/**
 * Memvalidasi lebar custom agar aman untuk memori browser (64–8192 px).
 */
export function clampCustomWidth(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(MIN_CUSTOM_WIDTH, Math.min(MAX_CUSTOM_WIDTH, Math.round(num)));
}

/**
 * Menghitung dimensi keluaran gambar sambil menjaga rasio aspek.
 * Tidak memperbesar gambar jika lebar aslinya sudah lebih kecil dari batas maksimal.
 */
export function computeImageResizeDimensions(srcW, srcH, maxWidthPx = null) {
  const w = Math.max(1, Math.round(Number(srcW) || 1));
  const h = Math.max(1, Math.round(Number(srcH) || 1));

  if (maxWidthPx === null || maxWidthPx === undefined || maxWidthPx === '') {
    return { width: w, height: h, resized: false };
  }

  const targetMax = clampCustomWidth(maxWidthPx);
  if (!targetMax || w <= targetMax) {
    return { width: w, height: h, resized: false };
  }

  const ratio = targetMax / w;
  return {
    width: targetMax,
    height: Math.max(1, Math.round(h * ratio)),
    resized: true,
  };
}

/**
 * Menghitung skala render halaman PDF (pdf.js) agar lebar piksel sesuai tingkat kompresi
 * dan tetap aman di RAM perangkat HP.
 */
export function getPdfPageRenderScale(pageWidthPt, pageHeightPt, presetId = 'sedang') {
  const preset = PDF_COMPRESS_PRESETS[presetId] || PDF_COMPRESS_PRESETS.sedang;
  const wPt = Math.max(1, Number(pageWidthPt) || 595.28);
  const hPt = Math.max(1, Number(pageHeightPt) || 841.89);

  // Gunakan sisi terpanjang untuk halaman lanskap agar hasil tetap proporsional
  const refSidePt = Math.max(wPt, hPt * 0.72);
  const rawScale = preset.maxWidthPx / refSidePt;

  return Math.max(0.6, Math.min(2.8, Number(rawScale.toFixed(3))));
}

/**
 * Mengonversi ukuran halaman PDF dari point (1/72 inci) ke milimeter untuk jsPDF.
 */
export function pointsToMm(pt) {
  return (Math.max(1, Number(pt) || 1) * 25.4) / 72;
}

/**
 * Menyusun ringkasan perbandingan ukuran asli vs hasil (contoh: “4,20 MB → 380,0 KB, hemat 91%”).
 */
export function computeSavingsSummary(originalBytes, outputBytes) {
  const orig = Math.max(0, Number(originalBytes) || 0);
  const out = Math.max(0, Number(outputBytes) || 0);
  const origText = formatBytes(orig);
  const outText = formatBytes(out);

  if (orig === 0) {
    return {
      savedBytes: 0,
      savedPercent: 0,
      isSmaller: false,
      isSame: true,
      label: `${origText} → ${outText}`,
    };
  }

  const savedBytes = orig - out;
  const rawPct = (Math.abs(savedBytes) / orig) * 100;
  const roundedPct = Math.round(rawPct);

  if (savedBytes > 0) {
    return {
      savedBytes,
      savedPercent: roundedPct,
      isSmaller: true,
      isSame: false,
      label: `${origText} → ${outText}, hemat ${roundedPct}%`,
    };
  }

  if (savedBytes < 0) {
    return {
      savedBytes,
      savedPercent: -roundedPct,
      isSmaller: false,
      isSame: false,
      label: `${origText} → ${outText}, ukuran naik ${roundedPct}%`,
    };
  }

  return {
    savedBytes: 0,
    savedPercent: 0,
    isSmaller: false,
    isSame: true,
    label: `${origText} → ${outText} (ukuran sama)`,
  };
}
