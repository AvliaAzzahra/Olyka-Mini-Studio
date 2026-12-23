// Mesin murni Hapus Background Mode Sederhana (deteksi warna tepi, flood-fill, feather, & komposit).
// Tidak bergantung pada DOM sehingga dapat diuji langsung dengan node:test.

export const AI_BG_MODELS = {
  isnet_quint8: {
    id: 'isnet_quint8',
    label: 'Cepat & ringan (disarankan untuk HP)',
    sizeNote: '~44 MB model + ~12 MB runtime WASM',
  },
  isnet_fp16: {
    id: 'isnet_fp16',
    label: 'Detail lebih halus (disarankan untuk desktop)',
    sizeNote: '~88 MB model + ~12 MB runtime WASM',
  },
};

/**
 * Mengubah kode warna hex (#RRGGBB) menjadi objek { r, g, b }.
 */
export function hexToRgb(hex) {
  const clean = String(hex || '')
    .trim()
    .replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 255, g: 255, b: 255 };
}

/**
 * Mengubah komponen RGB (0..255) menjadi kode warna hex huruf kecil (#rrggbb).
 */
export function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Jarak warna perseptual (redmean weighted Euclidean distance, rentang ~0..765).
 * Lebih akurat dibanding jarak Euclidean biasa untuk warna kulit, bayangan, dan kertas.
 */
export function colorDistance(r1, g1, b1, r2, g2, b2) {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Mengambil sampel warna dari tepi foto untuk menebak warna latar belakang dominan.
 */
export function detectEdgeDominantColor(rgba, width, height) {
  if (!rgba || width <= 0 || height <= 0) {
    return { r: 255, g: 255, b: 255, hex: '#ffffff' };
  }

  const rs = [];
  const gs = [];
  const bs = [];
  const stepX = Math.max(1, Math.floor(width / 24));
  const stepY = Math.max(1, Math.floor(height / 24));

  const pushPx = (x, y) => {
    const i = (y * width + x) * 4;
    if (rgba[i + 3] < 20) return;
    rs.push(rgba[i]);
    gs.push(rgba[i + 1]);
    bs.push(rgba[i + 2]);
  };

  for (let x = 0; x < width; x += stepX) {
    pushPx(x, 0);
    if (height > 1) pushPx(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += stepY) {
    pushPx(0, y);
    if (width > 1) pushPx(width - 1, y);
  }

  if (rs.length === 0) {
    return { r: 255, g: 255, b: 255, hex: '#ffffff' };
  }

  const median = (arr) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const r = median(rs);
  const g = median(gs);
  const b = median(bs);
  return { r, g, b, hex: rgbToHex(r, g, b) };
}

/**
 * Menghapus latar belakang warna polos/seragam pada piksel RGBA.
 * mode: 'flood' (mulai dari tepi agar warna sama di dalam objek aman) | 'global'
 */
export function removeSolidBackground(
  rgba,
  width,
  height,
  {
    targetRgb = { r: 255, g: 255, b: 255 },
    tolerance = 28,
    feather = 30,
    mode = 'flood',
    defringe = true,
  } = {}
) {
  const total = width * height;
  const out = new Uint8ClampedArray(rgba);
  const tol = Math.max(0, Math.min(100, Number.isFinite(tolerance) ? tolerance : 28));
  const fth = Math.max(0, Math.min(100, Number.isFinite(feather) ? feather : 30));

  // Skala ambang perseptual (0..765): tolerance 28 -> ~98, max 100 -> ~340
  const hardDist = Math.max(6, tol * 3.2 + 8);
  const softBand = fth > 0 ? Math.max(4, (fth / 100) * 110) : 0;
  const maxDist = hardDist + softBand;

  const isBg = new Uint8Array(total);
  const tr = targetRgb.r;
  const tg = targetRgb.g;
  const tb = targetRgb.b;

  const distAt = (p) => {
    const i = p * 4;
    if (rgba[i + 3] === 0) return 0;
    return colorDistance(rgba[i], rgba[i + 1], rgba[i + 2], tr, tg, tb);
  };

  if (mode === 'global') {
    for (let p = 0; p < total; p++) {
      if (distAt(p) <= hardDist) {
        isBg[p] = 1;
      }
    }
  } else {
    // Flood-fill BFS dari keempat sisi gambar agar bagian serupa di tengah objek tetap utuh.
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const trySeed = (x, y) => {
      const p = y * width + x;
      if (isBg[p]) return;
      if (distAt(p) <= hardDist) {
        isBg[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < width; x++) {
      trySeed(x, 0);
      if (height > 1) trySeed(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      trySeed(0, y);
      if (width > 1) trySeed(width - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;

      if (x > 0) {
        const n = p - 1;
        if (!isBg[n] && distAt(n) <= hardDist) {
          isBg[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x + 1 < width) {
        const n = p + 1;
        if (!isBg[n] && distAt(n) <= hardDist) {
          isBg[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = p - width;
        if (!isBg[n] && distAt(n) <= hardDist) {
          isBg[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y + 1 < height) {
        const n = p + width;
        if (!isBg[n] && distAt(n) <= hardDist) {
          isBg[n] = 1;
          queue[tail++] = n;
        }
      }
    }
  }

  let removedCount = 0;

  for (let p = 0; p < total; p++) {
    const idx = p * 4;
    if (isBg[p]) {
      out[idx + 3] = 0;
      removedCount++;
      continue;
    }

    if (softBand > 0) {
      const x = p % width;
      const y = (p - x) / width;
      const touchesBg =
        (x > 0 && isBg[p - 1]) ||
        (x + 1 < width && isBg[p + 1]) ||
        (y > 0 && isBg[p - width]) ||
        (y + 1 < height && isBg[p + width]);

      if (touchesBg) {
        const d = distAt(p);
        if (d < maxDist) {
          const factor = Math.max(0, Math.min(1, (d - hardDist) / softBand));
          // Haluskan alpha di tepi objek agar tidak bergerigi
          const newAlpha = Math.round(out[idx + 3] * factor);
          out[idx + 3] = Math.min(out[idx + 3], newAlpha);

          // Bersihkan sedikit warna bias latar (halo) pada piksel tepi semi-transparan
          if (defringe && factor > 0.08 && factor < 0.95) {
            const inv = 1 / factor;
            out[idx] = Math.max(0, Math.min(255, Math.round((out[idx] - tr * (1 - factor)) * inv)));
            out[idx + 1] = Math.max(
              0,
              Math.min(255, Math.round((out[idx + 1] - tg * (1 - factor)) * inv))
            );
            out[idx + 2] = Math.max(
              0,
              Math.min(255, Math.round((out[idx + 2] - tb * (1 - factor)) * inv))
            );
          }
        }
      }
    }
  }

  return {
    data: out,
    removedRatio: total > 0 ? removedCount / total : 0,
  };
}

/**
 * Menggabungkan gambar RGBA transparan di atas warna latar belakang solid tertentu.
 */
export function compositeOnBackground(rgba, width, height, fillHex = '#ffffff') {
  const { r: br, g: bg, b: bb } = hexToRgb(fillHex);
  const out = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    const inv = 1 - a;
    out[i] = Math.round(rgba[i] * a + br * inv);
    out[i + 1] = Math.round(rgba[i + 1] * a + bg * inv);
    out[i + 2] = Math.round(rgba[i + 2] * a + bb * inv);
    out[i + 3] = 255;
  }

  return out;
}
