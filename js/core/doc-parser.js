// Logika murni pengelompokan teks PDF, deteksi judul/daftar, tabel Markdown, dan nama berkas aman

const BULLET_REGEX = /^(?:[•◦▪▫●○■□‣⁃–—\-*])\s+(.+)$/;
const ORDERED_REGEX = /^(\d{1,3}[.)])\s+(.+)$/;

/**
 * Menghitung ukuran huruf utama (body text) dari sekumpulan baris teks.
 * Menggunakan modus terbobot berdasarkan jumlah karakter agar judul tidak mendominasi.
 */
export function detectBodyFontSize(lines) {
  const weights = new Map();

  for (const line of lines) {
    const text = (line.text || '').trim();
    if (!text) continue;
    const rounded = Math.round((line.fontSize || 12) * 2) / 2;
    weights.set(rounded, (weights.get(rounded) || 0) + text.length);
  }

  if (weights.size === 0) return 12;

  let bestSize = 12;
  let bestWeight = -1;
  for (const [size, weight] of weights.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bestSize = size;
    }
  }
  return bestSize;
}

/**
 * Mengelompokkan item teks dari pdf.js menjadi baris visual berurutan dari atas ke bawah.
 */
export function groupTextItemsIntoLines(items = []) {
  const cleaned = [];

  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const str = item.str;
    if (!str.trim() && !item.hasEOL) continue;

    const transform = Array.isArray(item.transform) ? item.transform : [12, 0, 0, 12, 0, 0];
    const x = Number.isFinite(transform[4]) ? transform[4] : 0;
    const y = Number.isFinite(transform[5]) ? transform[5] : 0;
    const scaleX = Math.hypot(transform[0] || 0, transform[1] || 0);
    const scaleY = Math.hypot(transform[2] || 0, transform[3] || 0);
    const fontSize = Math.max(
      Number.isFinite(item.height) && item.height > 0 ? item.height : 0,
      scaleY > 0 ? scaleY : 0,
      scaleX > 0 ? scaleX : 0,
      10
    );
    const width = Number.isFinite(item.width) && item.width >= 0 ? item.width : 0;
    const isBold = /bold|black|heavy|semibold|demi/i.test(item.fontName || '');

    cleaned.push({ str, x, y, width, fontSize, isBold, hasEOL: Boolean(item.hasEOL) });
  }

  if (cleaned.length === 0) return [];

  // Urutkan dari atas ke bawah (koordinat Y PDF naik ke atas), lalu kiri ke kanan
  cleaned.sort((a, b) => {
    const yTol = Math.max(2.5, Math.min(a.fontSize, b.fontSize) * 0.35);
    if (Math.abs(a.y - b.y) > yTol) return b.y - a.y;
    return a.x - b.x;
  });

  const rows = [];
  for (const item of cleaned) {
    let current = rows[rows.length - 1];
    if (!current) {
      current = { y: item.y, maxFont: item.fontSize, items: [item] };
      rows.push(current);
      continue;
    }

    const tol = Math.max(2.5, Math.min(current.maxFont, item.fontSize) * 0.42);
    if (Math.abs(item.y - current.y) <= tol) {
      current.items.push(item);
      current.maxFont = Math.max(current.maxFont, item.fontSize);
      // Rata-rata halus agar baris panjang tetap menyatu
      current.y = (current.y * (current.items.length - 1) + item.y) / current.items.length;
    } else {
      rows.push({ y: item.y, maxFont: item.fontSize, items: [item] });
    }
  }

  return rows
    .map((row) => {
      row.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEndX = null;
      let totalChars = 0;
      let boldChars = 0;
      let maxFont = 0;
      let fontSum = 0;

      for (const seg of row.items) {
        const piece = seg.str;
        if (piece.length > 0) {
          if (text.length > 0 && prevEndX !== null) {
            const gap = seg.x - prevEndX;
            const spaceThreshold = Math.max(1.2, seg.fontSize * 0.16);
            if (gap > spaceThreshold && !text.endsWith(' ') && !piece.startsWith(' ')) {
              text += ' ';
            }
          }
          text += piece;
          const trimmedLen = piece.trim().length;
          totalChars += trimmedLen;
          if (seg.isBold) boldChars += trimmedLen;
          fontSum += seg.fontSize * Math.max(1, trimmedLen);
          maxFont = Math.max(maxFont, seg.fontSize);
        }
        prevEndX = seg.x + seg.width;
      }

      const normalized = text.replace(/\s+/g, ' ').trim();
      const weightedFont = totalChars > 0 ? fontSum / totalChars : maxFont || 12;
      return {
        text: normalized,
        y: row.y,
        x: row.items[0]?.x ?? 0,
        fontSize: weightedFont,
        maxFontSize: maxFont || weightedFont,
        isBold: totalChars > 0 && boldChars / totalChars >= 0.65,
      };
    })
    .filter((line) => line.text.length > 0);
}

/**
 * Menggabungkan baris lanjutan yang terpotong tanda hubung atau jeda baris biasa.
 */
function appendParagraphLine(existingText, nextLine) {
  if (!existingText) return nextLine;
  // Jika baris sebelumnya diakhiri tanda hubung di tengah kata: "meng-" + "ubah" -> "mengubah"
  if (/[a-zA-ZÀ-ÿ]-$/.test(existingText) && /^[a-zà-ÿ]/.test(nextLine)) {
    return `${existingText.slice(0, -1)}${nextLine}`;
  }
  return `${existingText} ${nextLine}`;
}

/**
 * Membangun struktur blok (judul, daftar bullet/bernomor, paragraf, pemisah halaman)
 * dari daftar baris per halaman.
 */
export function buildStructuredBlocks(pagesLines = [], { includePageBreaks = false } = {}) {
  const allLines = pagesLines.flat();
  const bodySize = detectBodyFontSize(allLines);
  const blocks = [];

  pagesLines.forEach((lines, pageIndex) => {
    if (includePageBreaks && pageIndex > 0 && lines.length > 0) {
      blocks.push({ type: 'pageBreak' });
    }

    let prevLine = null;
    let paragraphText = '';

    const flushParagraph = () => {
      if (paragraphText.trim()) {
        blocks.push({ type: 'paragraph', text: paragraphText.trim() });
      }
      paragraphText = '';
    };

    for (const line of lines) {
      const text = (line.text || '').trim();
      if (!text) continue;

      const ratio = line.fontSize / Math.max(1, bodySize);
      const isShort = text.length <= 120;
      const bulletMatch = text.match(BULLET_REGEX);
      const orderedMatch = text.match(ORDERED_REGEX);

      // 1. Deteksi judul dari ukuran huruf (atau baris bold pendek yang lebih besar)
      if (!bulletMatch && !orderedMatch && isShort && (ratio >= 1.15 || (line.isBold && ratio >= 1.07 && !/[.,;:]$/.test(text)))) {
        flushParagraph();
        let level = 3;
        if (ratio >= 1.55) level = 1;
        else if (ratio >= 1.32) level = 2;
        blocks.push({ type: 'heading', level, text });
        prevLine = line;
        continue;
      }

      // 2. Deteksi daftar bullet
      if (bulletMatch) {
        flushParagraph();
        blocks.push({ type: 'bullet', text: bulletMatch[1].trim() });
        prevLine = line;
        continue;
      }

      // 3. Deteksi daftar bernomor
      if (orderedMatch) {
        flushParagraph();
        blocks.push({
          type: 'ordered',
          marker: orderedMatch[1],
          text: orderedMatch[2].trim(),
        });
        prevLine = line;
        continue;
      }

      // 4. Gabungkan paragraf jika jarak antar baris rapat
      const verticalGap = prevLine ? Math.abs(prevLine.y - line.y) : 0;
      const isSameParagraph =
        paragraphText.length > 0 &&
        prevLine &&
        verticalGap > 0 &&
        verticalGap <= Math.max(bodySize * 1.9, line.fontSize * 1.9);

      if (isSameParagraph) {
        paragraphText = appendParagraphLine(paragraphText, text);
      } else {
        flushParagraph();
        paragraphText = text;
      }
      prevLine = line;
    }

    flushParagraph();
  });

  return {
    bodyFontSize: bodySize,
    blocks,
  };
}

/**
 * Menentukan apakah PDF kemungkinan besar hasil scan (hampir tidak ada teks asli).
 */
export function isScannedPdf(blocks = []) {
  const combined = blocks
    .filter((b) => b.type !== 'pageBreak')
    .map((b) => b.text || '')
    .join('')
    .replace(/\s+/g, '');
  return combined.length < 12;
}

/**
 * Mengonversi blok terstruktur menjadi Markdown yang rapi.
 */
export function blocksToMarkdown(blocks = []) {
  const parts = [];
  let prevType = '';

  for (const block of blocks) {
    if (block.type === 'pageBreak') {
      if (parts.length > 0) parts.push('\n---\n');
      prevType = 'pageBreak';
      continue;
    }

    if (block.type === 'heading') {
      const prefix = '#'.repeat(Math.max(1, Math.min(3, block.level || 2)));
      parts.push(`${prevType ? '\n' : ''}${prefix} ${block.text}\n`);
      prevType = 'heading';
      continue;
    }

    if (block.type === 'bullet') {
      const lead = prevType && prevType !== 'bullet' ? '\n' : '';
      parts.push(`${lead}- ${block.text}`);
      prevType = 'bullet';
      continue;
    }

    if (block.type === 'ordered') {
      const lead = prevType && prevType !== 'ordered' ? '\n' : '';
      const marker = block.marker?.endsWith(')')
        ? `${block.marker.slice(0, -1)}.`
        : block.marker || '1.';
      parts.push(`${lead}${marker} ${block.text}`);
      prevType = 'ordered';
      continue;
    }

    if (block.type === 'paragraph') {
      parts.push(`${prevType ? '\n' : ''}${block.text}\n`);
      prevType = 'paragraph';
    }
  }

  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Mengubah matriks sel tabel menjadi format tabel Markdown (GFM).
 */
export function convertTableMatrixToMarkdown(rows = []) {
  const cleanRows = rows
    .map((row) =>
      row.map((cell) =>
        String(cell ?? '')
          .replace(/\r?\n+/g, ' ')
          .replace(/\|/g, '\\|')
          .replace(/\s+/g, ' ')
          .trim()
      )
    )
    .filter((row) => row.length > 0);

  if (cleanRows.length === 0) return '';

  const colCount = Math.max(...cleanRows.map((row) => row.length));
  if (colCount === 0) return '';

  const padRow = (row) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const header = padRow(cleanRows[0]);
  const separator = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = cleanRows.slice(1).map(padRow);

  return [header, separator, ...body].join('\n');
}

/**
 * Menghitung ringkasan struktur dokumen untuk ditampilkan di antarmuka.
 */
export function summarizeBlocks(blocks = []) {
  let headings = 0;
  let paragraphs = 0;
  let listItems = 0;
  let words = 0;

  for (const block of blocks) {
    if (block.type === 'heading') headings += 1;
    else if (block.type === 'paragraph') paragraphs += 1;
    else if (block.type === 'bullet' || block.type === 'ordered') listItems += 1;

    if (block.text) {
      words += block.text.split(/\s+/).filter(Boolean).length;
    }
  }

  return { headings, paragraphs, listItems, words };
}

/**
 * Membuat nama berkas keluaran yang aman dengan ekstensi baru.
 */
export function buildSafeOutputName(inputName, newExtension) {
  const base = String(inputName || 'dokumen-olyka')
    .replace(/\.[^./\\]+$/, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const ext = String(newExtension || 'txt').replace(/^\./, '').toLowerCase();
  return `${base || 'dokumen-olyka'}.${ext}`;
}
