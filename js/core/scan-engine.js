// Mesin murni Scan Dokumen (perspektif 4 sudut, deteksi tepi sederhana, dan filter dokumen).
// Tidak bergantung pada DOM sehingga dapat diuji langsung dengan node:test.

/**
 * Membatasi koordinat sudut ternormalisasi agar selalu berada di dalam area gambar [0, 1].
 */
export function clampCorner(pt) {
  return {
    x: Math.max(0, Math.min(1, Number.isFinite(pt?.x) ? pt.x : 0)),
    y: Math.max(0, Math.min(1, Number.isFinite(pt?.y) ? pt.y : 0)),
  };
}

/**
 * Mengurutkan 4 titik sudut sembarang menjadi [kiri-atas, kanan-atas, kanan-bawah, kiri-bawah].
 */
export function orderCorners(points) {
  if (!Array.isArray(points) || points.length !== 4) {
    throw new Error('Diperlukan tepat 4 titik sudut untuk meluruskan dokumen.');
  }
  const pts = points.map((p) => ({ x: p.x, y: p.y }));
  const sums = pts.map((p) => p.x + p.y);
  const diffs = pts.map((p) => p.x - p.y);

  const tlIdx = sums.indexOf(Math.min(...sums));
  const brIdx = sums.indexOf(Math.max(...sums));
  const trIdx = diffs.indexOf(Math.max(...diffs));
  const blIdx = diffs.indexOf(Math.min(...diffs));

  // Jika 4 indeks unik, langsung kembalikan urutan klasik.
  if (new Set([tlIdx, trIdx, brIdx, blIdx]).size === 4) {
    return [pts[tlIdx], pts[trIdx], pts[brIdx], pts[blIdx]];
  }

  // Fallback berbasis pusat massa (sudut polar) agar selalu aman.
  const cx = pts.reduce((acc, p) => acc + p.x, 0) / 4;
  const cy = pts.reduce((acc, p) => acc + p.y, 0) / 4;
  const sortedByY = [...pts].sort((a, b) => a.y - b.y);
  const top = sortedByY.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = sortedByY.slice(2, 4).sort((a, b) => a.x - b.x);
  if (top.length === 2 && bottom.length === 2) {
    return [top[0], top[1], bottom[1], bottom[0]];
  }
  return [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

/**
 * Menghitung ukuran hasil lurus berdasarkan panjang sisi-sisi dokumen, dibatasi agar ringan.
 */
export function computeOutputSize(corners, srcW, srcH, maxEdge = 2200) {
  const [tl, tr, br, bl] = orderCorners(corners);
  const dist = (a, b) => Math.hypot((a.x - b.x) * srcW, (a.y - b.y) * srcH);

  const topW = dist(tl, tr);
  const bottomW = dist(bl, br);
  const leftH = dist(tl, bl);
  const rightH = dist(tr, br);

  let width = Math.max(1, Math.round(Math.max(topW, bottomW)));
  let height = Math.max(1, Math.round(Math.max(leftH, rightH)));

  const longest = Math.max(width, height);
  if (longest > maxEdge) {
    const scale = maxEdge / longest;
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  return { width, height };
}

/**
 * Menyelesaikan sistem persamaan linear A * x = b menggunakan eliminasi Gauss + partial pivoting.
 */
export function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotVal = Math.abs(a[col][col]);
    for (let row = col + 1; row < n; row++) {
      const candidate = Math.abs(a[row][col]);
      if (candidate > pivotVal) {
        pivotVal = candidate;
        pivotRow = row;
      }
    }
    if (pivotVal < 1e-10) {
      throw new Error('Posisi 4 sudut terlalu segaris sehingga tidak bisa diluruskan.');
    }
    if (pivotRow !== col) {
      const temp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = temp;
    }

    const div = a[col][col];
    for (let k = col; k <= n; k++) {
      a[col][k] /= div;
    }
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      if (factor === 0) continue;
      for (let k = col; k <= n; k++) {
        a[row][k] -= factor * a[col][k];
      }
    }
  }

  return a.map((row) => row[n]);
}

/**
 * Menghitung matriks homografi 3×3 yang memetakan titik asal (src) ke tujuan (dst).
 * Untuk inverse warp tanpa lubang piksel, kirim src = koordinat tujuan dan dst = sudut asli foto.
 */
export function computePerspectiveTransform(srcPts, dstPts) {
  const A = [];
  const b = [];

  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = srcPts[i];
    const { x, y } = dstPts[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const h = solveLinearSystem(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Menerapkan inverse perspective warp dengan interpolasi bilinear agar teks tetap halus.
 */
export function warpPerspectiveImageData(srcData, srcW, srcH, normalizedCorners, dstW, dstH) {
  const ordered = orderCorners(normalizedCorners);
  const dstQuadPx = ordered.map((p) => ({
    x: p.x * (srcW - 1),
    y: p.y * (srcH - 1),
  }));
  const targetRect = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 },
  ];

  // Memetakan koordinat keluaran (u, v) kembali ke piksel foto asli (sx, sy)
  const H = computePerspectiveTransform(targetRect, dstQuadPx);
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const maxX = srcW - 1;
  const maxY = srcH - 1;

  for (let v = 0; v < dstH; v++) {
    const rowBase = v * dstW * 4;
    const h1v = H[1] * v + H[2];
    const h4v = H[4] * v + H[5];
    const h7v = H[7] * v + H[8];

    for (let u = 0; u < dstW; u++) {
      const denom = H[6] * u + h7v;
      const sx = (H[0] * u + h1v) / denom;
      const sy = (H[3] * u + h4v) / denom;

      const idx = rowBase + u * 4;
      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) {
        out[idx] = 255;
        out[idx + 1] = 255;
        out[idx + 2] = 255;
        out[idx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      out[idx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[idx + 1] =
        srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      out[idx + 2] =
        srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      out[idx + 3] = 255;
    }
  }

  return out;
}

/**
 * Membangun integral image untuk perhitungan rata-rata lokal O(1) (metode Bradley–Roth).
 */
function buildIntegralGray(rgba, width, height) {
  const gray = new Float32Array(width * height);
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    const intOff = (y + 1) * stride;
    const prevIntOff = y * stride;
    for (let x = 0; x < width; x++) {
      const i = (rowOff + x) * 4;
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      gray[rowOff + x] = lum;
      rowSum += lum;
      integral[intOff + x + 1] = integral[prevIntOff + x + 1] + rowSum;
    }
  }

  return { gray, integral, stride };
}

function getLocalMean(integral, stride, width, height, x, y, radius) {
  const x0 = Math.max(0, x - radius);
  const y0 = Math.max(0, y - radius);
  const x1 = Math.min(width - 1, x + radius);
  const y1 = Math.min(height - 1, y + radius);
  const count = (x1 - x0 + 1) * (y1 - y0 + 1);
  const sum =
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0];
  return sum / count;
}

/**
 * Menerapkan filter scan dokumen pada piksel RGBA tanpa mengubah array sumber.
 * mode: 'warna' | 'cerah' | 'abu' | 'bw'
 * strength: 0..100 (default 50)
 */
export function applyScanFilter(rgba, width, height, mode = 'cerah', strength = 50) {
  const out = new Uint8ClampedArray(rgba.length);
  const s = Math.max(0, Math.min(100, Number.isFinite(strength) ? strength : 50));
  const totalPixels = width * height;

  if (mode === 'warna') {
    const contrast = 0.85 + (s / 100) * 0.45; // ~1.07 di nilai 50
    for (let i = 0; i < rgba.length; i += 4) {
      out[i] = (rgba[i] - 128) * contrast + 128;
      out[i + 1] = (rgba[i + 1] - 128) * contrast + 128;
      out[i + 2] = (rgba[i + 2] - 128) * contrast + 128;
      out[i + 3] = 255;
    }
    return out;
  }

  const { gray, integral, stride } = buildIntegralGray(rgba, width, height);

  if (mode === 'abu') {
    // Stretch histogram persentil sederhana (abaikan 2% ekstrem agar tahan noise).
    const hist = new Uint32Array(256);
    for (let p = 0; p < totalPixels; p++) {
      hist[Math.max(0, Math.min(255, Math.round(gray[p])))]++;
    }
    const lowTarget = Math.floor(totalPixels * 0.02);
    const highTarget = Math.floor(totalPixels * 0.98);
    let acc = 0;
    let lo = 0;
    let hi = 255;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= lowTarget) {
        lo = i;
        break;
      }
    }
    acc = 0;
    for (let i = 255; i >= 0; i--) {
      acc += hist[i];
      if (acc >= totalPixels - highTarget) {
        hi = i;
        break;
      }
    }
    const span = Math.max(20, hi - lo);
    const gain = 0.9 + (s / 100) * 0.55;
    for (let p = 0; p < totalPixels; p++) {
      const norm = ((gray[p] - lo) / span) * 255;
      const v = (norm - 128) * gain + 132;
      const idx = p * 4;
      out[idx] = v;
      out[idx + 1] = v;
      out[idx + 2] = v;
      out[idx + 3] = 255;
    }
    return out;
  }

  const radius = Math.max(8, Math.round(Math.min(width, height) * 0.045));

  if (mode === 'bw') {
    // Ambang adaptif lokal (Bradley–Roth): kebal terhadap bayangan miring.
    // Semakin tinggi strength (0..100), semakin tegas teks gelap yang ditangkap.
    const ratio = 0.94 - (s / 100) * 0.14; // default 50 -> 0.87
    const minInkDelta = 6;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const mean = getLocalMean(integral, stride, width, height, x, y, radius);
        const isDark = gray[p] < mean * ratio && mean - gray[p] > minInkDelta;
        const val = isDark ? 16 : 255;
        const idx = p * 4;
        out[idx] = val;
        out[idx + 1] = val;
        out[idx + 2] = val;
        out[idx + 3] = 255;
      }
    }
    return out;
  }

  // Default: 'cerah' (Dokumen Cerah — ratakan cahaya kertas tapi pertahankan warna tinta/stempel)
  const whiteBoost = 0.96 + (s / 100) * 0.16; // default ~1.04
  const gamma = 1.0 + (s / 100) * 0.55;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const mean = Math.max(32, getLocalMean(integral, stride, width, height, x, y, radius));
      const scale = Math.min(2.6, (255 * whiteBoost) / mean);
      const idx = p * 4;

      const r = Math.min(1, (rgba[idx] * scale) / 255);
      const g = Math.min(1, (rgba[idx + 1] * scale) / 255);
      const b = Math.min(1, (rgba[idx + 2] * scale) / 255);

      // Kurva kontras lembut agar latar putih bersih dan tulisan tetap pekat.
      out[idx] = Math.pow(r, gamma) * 255;
      out[idx + 1] = Math.pow(g, gamma) * 255;
      out[idx + 2] = Math.pow(b, gamma) * 255;
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Menghitung ambang Otsu untuk memisahkan kertas terang dari latar meja gelap.
 */
function computeOtsuThreshold(gray) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[Math.max(0, Math.min(255, Math.round(gray[i])))]++;
  }
  const total = gray.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];

  let sumBg = 0;
  let wBg = 0;
  let maxVar = -1;
  let threshold = 140;

  for (let t = 0; t < 256; t++) {
    wBg += hist[t];
    if (wBg === 0) continue;
    const wFg = total - wBg;
    if (wFg === 0) break;
    sumBg += t * hist[t];
    const mBg = sumBg / wBg;
    const mFg = (sumAll - sumBg) / wFg;
    const variance = wBg * wFg * (mBg - mFg) * (mBg - mFg);
    if (variance > maxVar) {
      maxVar = variance;
      threshold = t;
    }
  }
  return threshold;
}

function quadArea(pts) {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    sum += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Deteksi otomatis batas dokumen terang di atas latar yang lebih kontras.
 * Bekerja paling optimal pada citra yang sudah diperkecil (sekitar 200–480 px).
 */
export function detectDocumentCorners(rgba, width, height) {
  const defaultQuad = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
  ];

  if (!rgba || width < 24 || height < 24) {
    return { corners: defaultQuad, autoDetected: false };
  }

  const total = width * height;
  const gray = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }

  const threshold = computeOtsuThreshold(gray);

  // Periksa apakah pinggir gambar cenderung lebih gelap daripada tengah (khas foto kertas di meja).
  let borderSum = 0;
  let borderCount = 0;
  let centerSum = 0;
  let centerCount = 0;
  const mx = Math.floor(width * 0.22);
  const my = Math.floor(height * 0.22);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const val = gray[y * width + x];
      if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) {
        borderSum += val;
        borderCount++;
      } else if (x >= mx && x < width - mx && y >= my && y < height - my) {
        centerSum += val;
        centerCount++;
      }
    }
  }

  const borderMean = borderCount ? borderSum / borderCount : 0;
  const centerMean = centerCount ? centerSum / centerCount : 0;
  if (centerMean - borderMean < 14) {
    return { corners: defaultQuad, autoDetected: false };
  }

  // Pilih piksel terang yang juga memiliki tetangga terang (mengurangi bintik pantulan).
  let tl = null;
  let tr = null;
  let br = null;
  let bl = null;
  let minSum = Infinity;
  let maxSum = -Infinity;
  let maxDiff = -Infinity;
  let minDiff = Infinity;
  let brightCount = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (gray[idx] <= threshold) continue;
      // Pastikan minimal 2 tetangga juga terang agar bukan satu piksel noise.
      let neighbors = 0;
      if (gray[idx - 1] > threshold) neighbors++;
      if (gray[idx + 1] > threshold) neighbors++;
      if (gray[idx - width] > threshold) neighbors++;
      if (gray[idx + width] > threshold) neighbors++;
      if (neighbors < 3) continue;

      brightCount++;
      const sum = x + y;
      const diff = x - y;
      if (sum < minSum) {
        minSum = sum;
        tl = { x: x / (width - 1), y: y / (height - 1) };
      }
      if (sum > maxSum) {
        maxSum = sum;
        br = { x: x / (width - 1), y: y / (height - 1) };
      }
      if (diff > maxDiff) {
        maxDiff = diff;
        tr = { x: x / (width - 1), y: y / (height - 1) };
      }
      if (diff < minDiff) {
        minDiff = diff;
        bl = { x: x / (width - 1), y: y / (height - 1) };
      }
    }
  }

  const coverage = brightCount / total;
  if (!tl || !tr || !br || !bl || coverage < 0.1 || coverage > 0.92) {
    return { corners: defaultQuad, autoDetected: false };
  }

  const ordered = orderCorners([tl, tr, br, bl]).map(clampCorner);
  const area = quadArea(ordered);
  if (area < 0.15 || area > 0.96) {
    return { corners: defaultQuad, autoDetected: false };
  }

  return { corners: ordered, autoDetected: true };
}

/**
 * Menghitung ukuran dan posisi gambar agar muat proporsional di dalam halaman PDF.
 */
export function fitImageToPdfPage(imgW, imgH, pageW, pageH, margin = 10) {
  const usableW = Math.max(10, pageW - margin * 2);
  const usableH = Math.max(10, pageH - margin * 2);
  const scale = Math.min(usableW / Math.max(1, imgW), usableH / Math.max(1, imgH));
  const width = imgW * scale;
  const height = imgH * scale;
  return {
    x: (pageW - width) / 2,
    y: (pageH - height) / 2,
    width,
    height,
  };
}
