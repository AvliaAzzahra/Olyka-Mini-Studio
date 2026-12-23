// Validasi berkas sisi klien memakai magic bytes dan batas ukuran yang aman

export const MAX_DOCUMENT_BYTES = 30 * 1024 * 1024; // 30 MB
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_IMAGE_MEGAPIXELS = 25; // sekitar 25 megapiksel

/**
 * Daftar fitur Olyka beserta metadata pencarian dan batas berkas.
 */
export const OLYKA_TOOLS = [
  {
    id: 'pdf-ke-word',
    route: '#/pdf-ke-word',
    group: 'dokumen',
    groupLabel: 'Dokumen',
    title: 'PDF ke Word',
    shortDesc: 'Ubah PDF teks jadi file Word (.docx).',
    keywords: ['pdf', 'word', 'docx', 'dokumen', 'teks', 'tulisan'],
    accept: '.pdf,application/pdf',
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
    stage: 2,
    ready: true,
    pillTilt: -8,
    pillTone: 'card',
  },
  {
    id: 'pdf-ke-markdown',
    route: '#/pdf-ke-markdown',
    group: 'dokumen',
    groupLabel: 'Dokumen',
    title: 'PDF ke Markdown',
    shortDesc: 'Ambil teks PDF jadi Markdown (.md).',
    keywords: ['pdf', 'markdown', 'md', 'catatan', 'teks'],
    accept: '.pdf,application/pdf',
    allowedKinds: ['pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
    stage: 2,
    ready: true,
    pillTilt: 4,
    pillTone: 'pk',
  },
  {
    id: 'word-ke-markdown',
    route: '#/word-ke-markdown',
    group: 'dokumen',
    groupLabel: 'Dokumen',
    title: 'Word ke Markdown',
    shortDesc: 'Convert file Word jadi .md.',
    keywords: ['word', 'docx', 'markdown', 'md', 'tabel'],
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedKinds: ['docx'],
    maxBytes: MAX_DOCUMENT_BYTES,
    stage: 2,
    ready: true,
    pillTilt: -5,
    pillTone: 'bt',
  },
  {
    id: 'word-ke-pdf',
    route: '#/word-ke-pdf',
    group: 'dokumen',
    groupLabel: 'Dokumen',
    title: 'Word ke PDF',
    shortDesc: 'Preview file Word, terus simpen deh jadi PDF.',
    keywords: ['word', 'docx', 'pdf', 'cetak', 'print', 'a4'],
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedKinds: ['docx'],
    maxBytes: MAX_DOCUMENT_BYTES,
    stage: 4,
    ready: true,
    pillTilt: 7,
    pillTone: 'card',
  },
  {
    id: 'hapus-bg',
    route: '#/hapus-bg',
    group: 'gambar',
    groupLabel: 'Gambar',
    title: 'Hapus Background',
    shortDesc: 'Hapus latar foto kamu dengan Instan atau pakai AI.',
    keywords: ['hapus', 'background', 'latar', 'bg', 'transparan', 'png', 'foto'],
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    allowedKinds: ['jpeg', 'png', 'webp'],
    maxBytes: MAX_IMAGE_BYTES,
    stage: 5,
    ready: true,
    pillTilt: 9,
    pillTone: 'pk',
  },
  {
    id: 'kompres',
    route: '#/kompres',
    group: 'gambar',
    groupLabel: 'Gambar',
    title: 'Kompres & Konversi',
    shortDesc: 'Kecilin ukuran foto atau PDF kamu biar gampang di-upload.',
    keywords: ['kompres', 'kecilkan', 'konversi', 'resize', 'ukuran', 'jpg', 'jpeg', 'png', 'webp', 'pdf', 'kk', 'ktp', 'scan', 'lampiran', 'gambar', 'foto'],
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    allowedKinds: ['jpeg', 'png', 'webp'],
    maxBytes: MAX_IMAGE_BYTES,
    stage: 6,
    ready: true,
    pillTilt: -7,
    pillTone: 'bt',
  },
  {
    id: 'scan',
    route: '#/scan',
    group: 'gambar',
    groupLabel: 'Gambar',
    title: 'Scan Dokumen',
    shortDesc: 'Bisa lurusin foto dokumen, rapiin, dan di simpen ke PDF.',
    keywords: ['scan', 'pindai', 'kamera', 'foto', 'dokumen', 'pdf', 'kertas'],
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    allowedKinds: ['jpeg', 'png', 'webp'],
    maxBytes: MAX_IMAGE_BYTES,
    stage: 3,
    ready: true,
    pillTilt: 5,
    pillTone: 'card',
  },
];

/**
 * Mengenali tipe berkas dari header byte (magic bytes), bukan sekadar ekstensi.
 */
export function detectFileKind(bytes) {
  if (!bytes || bytes.length < 4) return null;

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  // DOCX (arsip ZIP): "PK\x03\x04" (50 4B 03 04)
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  ) {
    return 'docx';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: "RIFF".... "WEBP"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Mengubah ukuran byte menjadi teks yang mudah dibaca (KB/MB).
 */
export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

/**
 * Menampilkan nama format berkas yang ramah pengguna.
 */
export function getFileKindLabel(kind) {
  const labels = {
    pdf: 'PDF',
    docx: 'Word (.docx)',
    jpeg: 'JPEG',
    png: 'PNG',
    webp: 'WebP',
  };
  return labels[kind] || 'Tidak dikenal';
}

/**
 * Memvalidasi isi berkas (magic bytes, ukuran, dan dimensi opsional untuk gambar).
 */
export function validateFileHeader({
  name = '',
  size = 0,
  bytes,
  allowedKinds = [],
  maxBytes = MAX_DOCUMENT_BYTES,
  dimensions = null,
}) {
  if (size <= 0) {
    return {
      ok: false,
      error: 'Filenya kosong nih. Coba pilih file lain.',
    };
  }

  if (size > maxBytes) {
    return {
      ok: false,
      error: `Kegedean (${formatBytes(size)}). Maksimal ${formatBytes(maxBytes)} ya.`,
    };
  }

  const detected = detectFileKind(bytes);
  if (!detected || !allowedKinds.includes(detected)) {
    const expectedLabels = [...new Set(allowedKinds.map(getFileKindLabel))].join(', ');
    return {
      ok: false,
      error: `Isi file “${name || 'tanpa nama'}” nggak sesuai (${expectedLabels}). Jangan cuma ganti ekstensi ya.`,
    };
  }

  if (dimensions && dimensions.width > 0 && dimensions.height > 0) {
    const megapixels = (dimensions.width * dimensions.height) / 1_000_000;
    if (megapixels > MAX_IMAGE_MEGAPIXELS) {
      return {
        ok: false,
        error: `Resolusi kegedean (${dimensions.width} × ${dimensions.height} px, ${megapixels.toFixed(1).replace('.', ',')} MP). Maksimal ${MAX_IMAGE_MEGAPIXELS} MP biar browser nggak lemot.`,
      };
    }
    return {
      ok: true,
      kind: detected,
      label: getFileKindLabel(detected),
      size,
      dimensions,
      megapixels,
    };
  }

  return {
    ok: true,
    kind: detected,
    label: getFileKindLabel(detected),
    size,
    dimensions: null,
    megapixels: null,
  };
}

/**
 * Mencari fitur berdasarkan kata kunci judul, grup, atau sinonim.
 */
export function filterTools(query, tools = OLYKA_TOOLS) {
  const normalized = (query || '').trim().toLowerCase();
  if (!normalized) return [...tools];

  return tools.filter((tool) => {
    const haystack = [
      tool.title,
      tool.shortDesc,
      tool.groupLabel,
      ...tool.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

/**
 * Membersihkan hash route agar selalu cocok dengan daftar halaman Olyka.
 */
export function parseRoute(hash) {
  const clean = (hash || '').replace(/^#/, '').trim();
  if (!clean || clean === '/') return { view: 'home', tool: null };

  const slug = clean.startsWith('/') ? clean.slice(1) : clean;
  if (slug === 'dokumen' || slug === 'gambar' || slug === 'tentang') {
    return { view: 'home', section: slug, tool: null };
  }

  const matched = OLYKA_TOOLS.find((tool) => tool.id === slug);
  if (matched) {
    return { view: 'tool', tool: matched };
  }

  return { view: 'home', tool: null };
}
