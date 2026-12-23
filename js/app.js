// Olyka — Aplikasi Utama (Router Hash, Tema, Pencarian, dan Shell Fitur)

import { initCatWidget } from './cat.js';
import {
  MAX_IMAGE_MEGAPIXELS,
  OLYKA_TOOLS,
  filterTools,
  formatBytes,
  parseRoute,
  validateFileHeader,
} from './core/validation.js';

const THEME_STORAGE_KEY = 'olyka_theme_v1';

const TOOL_SYMBOLS = {
  'pdf-ke-word': 'W',
  'pdf-ke-markdown': 'M',
  'word-ke-markdown': 'MD',
  'word-ke-pdf': 'P',
  'hapus-bg': 'BG',
  kompres: 'KP',
  scan: 'SC',
};

// =========================================================
// Utilitas Penyimpanan Aman & Tema
// =========================================================
function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Abaikan jika penyimpanan lokal tidak tersedia
  }
}

function getEffectiveTheme() {
  const saved = readStorage(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme, persist = false) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    root.setAttribute('data-theme', theme);
    if (persist) writeStorage(THEME_STORAGE_KEY, theme);
  } else {
    root.removeAttribute('data-theme');
  }

  const toggleBtn = document.getElementById('theme-toggle');
  if (toggleBtn) {
    const active = getEffectiveTheme();
    toggleBtn.textContent = active === 'dark' ? '☀️' : '🌙';
    toggleBtn.setAttribute(
      'aria-label',
      active === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'
    );
    toggleBtn.title = active === 'dark' ? 'Tema terang' : 'Tema gelap';
  }
}

// =========================================================
// Pembaca Magic Bytes & Dimensi Gambar Aman
// =========================================================
async function readHeaderBytes(file, length = 16) {
  const slice = file.slice(0, length);
  const buffer = await slice.arrayBuffer();
  return new Uint8Array(buffer);
}

function readImageDimensions(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);

    img.onload = () => {
      const result = { width: img.naturalWidth, height: img.naturalHeight };
      cleanup();
      resolve(result);
    };
    img.onerror = () => {
      cleanup();
      resolve(null);
    };
    img.src = objectUrl;
  });
}

// =========================================================
// Render Beranda: Pil Melayang + Direktori Dua Kelompok
// =========================================================
function createFeaturePill(tool) {
  const link = document.createElement('a');
  link.href = tool.route;
  link.className = 'feature-pill';
  link.dataset.tool = tool.id;
  link.dataset.group = tool.group;
  link.dataset.tone = tool.pillTone;

  const badge = document.createElement('span');
  badge.className = 'pill-dot';
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = TOOL_SYMBOLS[tool.id] || '•';

  const label = document.createElement('span');
  label.textContent = tool.title;

  link.append(badge, label);
  return link;
}

function createToolCard(tool) {
  const link = document.createElement('a');
  link.href = tool.route;
  link.className = 'tool-card';
  link.dataset.tool = tool.id;

  const top = document.createElement('div');
  top.className = 'tool-card-top';

  const icon = document.createElement('span');
  icon.className = 'tool-card-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = TOOL_SYMBOLS[tool.id] || '•';

  const meta = document.createElement('span');
  meta.className = tool.ready ? 'tool-card-meta is-ready' : 'tool-card-meta';
  meta.textContent = tool.ready ? 'Ready' : `Tahap ${tool.stage}`;

  top.append(icon, meta);

  const title = document.createElement('h3');
  title.className = 'tool-card-title';
  title.textContent = tool.title;

  const desc = document.createElement('p');
  desc.className = 'tool-card-desc';
  desc.textContent = tool.shortDesc;

  link.append(top, title, desc);
  return link;
}

function populateHome() {
  const docPills = document.getElementById('pills-dokumen');
  const imgPills = document.getElementById('pills-gambar');
  const docGrid = document.getElementById('grid-dokumen');
  const imgGrid = document.getElementById('grid-gambar');

  docPills.innerHTML = '';
  imgPills.innerHTML = '';
  docGrid.innerHTML = '';
  imgGrid.innerHTML = '';

  OLYKA_TOOLS.forEach((tool) => {
    const pill = createFeaturePill(tool);
    const card = createToolCard(tool);
    if (tool.group === 'dokumen') {
      docPills.appendChild(pill);
      docGrid.appendChild(card);
    } else {
      imgPills.appendChild(pill);
      imgGrid.appendChild(card);
    }
  });
}

// Referensi modul alat yang sedang aktif agar dapat dibersihkan saat pindah rute
let activeToolController = null;

// Peta lazy-load modul fitur yang sudah siap dipakai (dimuat hanya saat dibuka)
const READY_TOOL_LOADERS = {
  'pdf-ke-word': () => import('./tools/pdf-ke-word.js').then((m) => m.mountPdfKeWord),
  'pdf-ke-markdown': () => import('./tools/pdf-ke-markdown.js').then((m) => m.mountPdfKeMarkdown),
  'word-ke-markdown': () => import('./tools/word-ke-markdown.js').then((m) => m.mountWordKeMarkdown),
  'word-ke-pdf': () => import('./tools/word-ke-pdf.js').then((m) => m.mountWordKePdf),
  'hapus-bg': () => import('./tools/hapus-bg.js').then((m) => m.mountHapusBg),
  kompres: () => import('./tools/kompres.js').then((m) => m.mountKompresTool),
  scan: () => import('./tools/scan.js').then((m) => m.mountScanTool),
};

// =========================================================
// Render Halaman Fitur (Shell + Lazy Load Modul Nyata)
// =========================================================
async function renderToolShell(tool, cat) {
  if (activeToolController && typeof activeToolController.destroy === 'function') {
    activeToolController.destroy();
    activeToolController = null;
  }

  const container = document.getElementById('tool-view-content');
  container.innerHTML = '';

  const maxLabel = formatBytes(tool.maxBytes);
  const isImageTool = tool.group === 'gambar';
  const formatDesc = isImageTool
    ? `JPG, PNG, atau WebP (maks. ${maxLabel} dan ${MAX_IMAGE_MEGAPIXELS} MP)`
    : tool.allowedKinds.includes('pdf')
      ? `Berkas PDF (maks. ${maxLabel})`
      : `Dokumen Word .docx (maks. ${maxLabel})`;

  const backLink = document.createElement('a');
  backLink.href = '#/';
  backLink.className = 'back-link';
  backLink.textContent = '← Balik ke beranda';

  const layout = document.createElement('div');
  layout.className = 'tool-layout';

  // Menu navigasi cepat hanya untuk kelompok aktif (Dokumen atau Gambar)
  const sidebar = document.createElement('nav');
  sidebar.className = 'tool-sidebar';
  sidebar.setAttribute('aria-label', `Navigasi cepat tool ${tool.groupLabel}`);

  const sidebarTitle = document.createElement('p');
  sidebarTitle.className = 'tool-sidebar-title';
  sidebarTitle.textContent = `Tool ${tool.groupLabel}`;

  const sidebarList = document.createElement('div');
  sidebarList.className = 'tool-sidebar-list';

  OLYKA_TOOLS.filter((item) => item.group === tool.group).forEach((item) => {
    const navItem = document.createElement('a');
    navItem.href = item.route;
    navItem.className = 'tool-sidebar-link';
    if (item.id === tool.id) {
      navItem.classList.add('is-active');
      navItem.setAttribute('aria-current', 'page');
    }

    const icon = document.createElement('span');
    icon.className = 'tool-sidebar-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = TOOL_SYMBOLS[item.id] || '•';

    const label = document.createElement('span');
    label.textContent = item.title;

    navItem.append(icon, label);
    sidebarList.appendChild(navItem);
  });

  sidebar.append(sidebarTitle, sidebarList);

  const shell = document.createElement('section');
  shell.className = 'tool-shell';
  shell.setAttribute('aria-labelledby', 'tool-page-title');

  const metaLine = document.createElement('div');
  metaLine.className = 'tool-meta-line';
  metaLine.textContent = `${tool.groupLabel} · Proses di browser`;

  const heading = document.createElement('h1');
  heading.id = 'tool-page-title';
  heading.className = 'tool-heading';
  heading.textContent = tool.title;

  const lead = document.createElement('p');
  lead.className = 'tool-lead';
  lead.textContent = tool.shortDesc;

  const stageNote = tool.ready
    ? null
    : (() => {
        const note = document.createElement('p');
        note.className = 'stage-notice';
        note.textContent = `Tool “${tool.title}” belum aktif dulu.`;
        return note;
      })();

  // Area seret-dan-lepas berkas
  const dropzone = document.createElement('div');
  dropzone.className = 'dropzone';
  dropzone.setAttribute('role', 'region');
  dropzone.setAttribute('aria-label', `Area upload buat ${tool.title}`);

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.id = 'tool-file-input';
  fileInput.className = 'dropzone-input';
  fileInput.accept = tool.accept;

  const dropLabel = document.createElement('label');
  dropLabel.htmlFor = 'tool-file-input';
  dropLabel.className = 'sr-only';
  dropLabel.textContent = `Pilih file buat ${tool.title}`;

  const dzTitle = document.createElement('p');
  dzTitle.className = 'dropzone-title';
  dzTitle.textContent = 'Drop file di sini, atau klik buat pilih';

  const dzSub = document.createElement('p');
  dzSub.className = 'dropzone-sub';
  dzSub.textContent = `Support: ${formatDesc}`;

  dropzone.append(dropLabel, fileInput, dzTitle, dzSub);

  // Kotak umpan balik validasi (memakai textContent agar aman dari XSS)
  const feedback = document.createElement('div');
  feedback.className = 'file-feedback';
  feedback.hidden = true;
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');

  // Slot opsi spesifik per fitur
  const optionsSlot = document.createElement('div');
  optionsSlot.className = 'tool-options';

  // Area tombol konversi & unduh
  const actionsRow = document.createElement('div');
  actionsRow.className = 'tool-actions-row';

  const convertBtn = document.createElement('button');
  convertBtn.type = 'button';
  convertBtn.className = 'btn-primary';
  convertBtn.disabled = true;
  convertBtn.textContent = 'Mulai';
  if (!tool.ready) {
    convertBtn.title = `Hadir di Tahap ${tool.stage}`;
  }

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn-secondary';
  resetBtn.textContent = 'Ganti file';
  resetBtn.hidden = true;

  actionsRow.append(convertBtn, resetBtn);

  // Indikator progres (dipakai untuk lazy-load & konversi)
  const progressWrap = document.createElement('div');
  progressWrap.className = 'progress-wrap';

  const progressLabel = document.createElement('div');
  progressLabel.className = 'progress-label';

  const progressText = document.createElement('span');
  progressText.textContent = tool.ready
    ? 'Siap nih'
    : 'Menunggu Tahap ' + tool.stage;
  const progressPct = document.createElement('span');
  progressPct.textContent = '0%';
  progressLabel.append(progressText, progressPct);

  const progressTrack = document.createElement('div');
  progressTrack.className = 'progress-track';
  progressTrack.setAttribute('role', 'progressbar');
  progressTrack.setAttribute('aria-label', 'Progres konversi');
  progressTrack.setAttribute('aria-valuemin', '0');
  progressTrack.setAttribute('aria-valuemax', '100');
  progressTrack.setAttribute('aria-valuenow', '0');

  const progressFill = document.createElement('div');
  progressFill.className = 'progress-fill';
  progressTrack.appendChild(progressFill);
  progressWrap.append(progressLabel, progressTrack);

  // Slot hasil & unduh
  const resultsSlot = document.createElement('div');
  resultsSlot.className = 'tool-results-slot';
  if (!tool.ready) {
    const resultBox = document.createElement('div');
    resultBox.className = 'result-box';
    const resultText = document.createElement('span');
    resultText.textContent = 'Hasil konversi akan muncul di sini setelah Tahap ' + tool.stage + ' selesai.';
    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'btn-secondary';
    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Unduh';
    resultBox.append(resultText, downloadBtn);
    resultsSlot.appendChild(resultBox);
  }

  const shellChildren = [metaLine, heading, lead];
  if (stageNote) shellChildren.push(stageNote);
  shellChildren.push(dropzone, feedback, optionsSlot, actionsRow, progressWrap, resultsSlot);
  shell.append(...shellChildren);
  layout.append(sidebar, shell);
  container.append(backLink, layout);

  let currentValidFile = null;
  let isBusy = false;
  let currentUploadSpec = {
    accept: tool.accept,
    allowedKinds: tool.allowedKinds,
    maxBytes: tool.maxBytes,
    isImage: isImageTool,
    formatLabel: formatDesc,
  };

  const applyUploadSpec = (spec, { resetFile = false } = {}) => {
    if (spec) {
      currentUploadSpec = {
        accept: spec.accept ?? tool.accept,
        allowedKinds: spec.allowedKinds ?? tool.allowedKinds,
        maxBytes: spec.maxBytes ?? tool.maxBytes,
        isImage: typeof spec.isImage === 'boolean' ? spec.isImage : isImageTool,
        formatLabel: spec.formatLabel ?? formatDesc,
      };
      fileInput.accept = currentUploadSpec.accept;
      dzSub.textContent = `Support: ${currentUploadSpec.formatLabel}`;
    }
    if (resetFile) {
      currentValidFile = null;
      fileInput.value = '';
      feedback.hidden = true;
      resetBtn.hidden = true;
      convertBtn.disabled = true;
    }
  };

  const updateProgress = (pct, label) => {
    const safePct = Math.max(0, Math.min(100, Math.round(pct)));
    progressFill.style.width = `${safePct}%`;
    progressPct.textContent = `${safePct}%`;
    progressTrack.setAttribute('aria-valuenow', String(safePct));
    if (label) progressText.textContent = label;
  };

  const setBusy = (busy) => {
    isBusy = busy;
    convertBtn.disabled = busy || !currentValidFile || !activeToolController;
    resetBtn.disabled = busy;
    fileInput.disabled = busy;
    convertBtn.textContent = busy ? 'Lagi proses…' : 'Mulai';
  };

  // Lazy-load modul fitur nyata hanya saat fiturnya dibuka pertama kali
  const loader = READY_TOOL_LOADERS[tool.id];
  if (loader) {
    updateProgress(0, 'Bentar ya, lagi siapin…');
    try {
      const mountFn = await loader();
      // Pastikan pengguna belum pindah ke rute lain saat modul selesai diunduh
      if (document.getElementById('tool-page-title')?.textContent !== tool.title) return;
      activeToolController = mountFn({
        optionsSlot,
        resultsSlot,
        getFile: () => currentValidFile,
        onProgress: updateProgress,
        onBusy: setBusy,
        setUploadSpec: applyUploadSpec,
        cat,
      });
      updateProgress(0, activeToolController?.getUploadSpec?.().idlePrompt || 'Siap nih');
    } catch {
      updateProgress(0, 'Gagal muat tool.');
      resultsSlot.textContent = 'Waduh, gagal muat tool-nya. Coba refresh halaman.';
    }
  }

  convertBtn.addEventListener('click', () => {
    if (!currentValidFile || !activeToolController || isBusy) return;
    activeToolController.convert();
  });

  // Logika validasi berkas nyata saat dipilih atau dijatuhkan
  async function handleSelectedFile(file) {
    if (!file || isBusy) return;

    currentValidFile = null;
    convertBtn.disabled = true;
    feedback.hidden = false;
    feedback.className = 'file-feedback';
    feedback.textContent = 'Ngecek file…';
    cat.setActivity('working', 'Ngecek file bentar…');

    try {
      const bytes = await readHeaderBytes(file, 16);
      let dimensions = null;
      if (currentUploadSpec.isImage) {
        dimensions = await readImageDimensions(file);
      }

      const check = validateFileHeader({
        name: file.name,
        size: file.size,
        bytes,
        allowedKinds: currentUploadSpec.allowedKinds,
        maxBytes: currentUploadSpec.maxBytes,
        dimensions,
      });

      feedback.innerHTML = '';

      if (!check.ok) {
        feedback.className = 'file-feedback is-err';
        const strong = document.createElement('strong');
        strong.textContent = 'File nggak cocok';
        const detail = document.createElement('span');
        detail.className = 'file-feedback-meta';
        detail.textContent = check.error;
        feedback.append(strong, detail);
        resetBtn.hidden = false;
        cat.setActivity('error', 'Filenya nggak cocok nih.', 2400);
        return;
      }

      currentValidFile = file;
      feedback.className = 'file-feedback is-ok';
      const strong = document.createElement('strong');
      strong.textContent = `Oke: ${file.name}`;
      const detail = document.createElement('span');
      detail.className = 'file-feedback-meta';
      const dimText = check.dimensions
        ? ` · ${check.dimensions.width} × ${check.dimensions.height} px (${check.megapixels.toFixed(1).replace('.', ',')} MP)`
        : '';
      detail.textContent = tool.ready
        ? `${check.label} · ${formatBytes(check.size)}${dimText}`
        : `${check.label} · ${formatBytes(check.size)}${dimText}`;
      feedback.append(strong, detail);
      resetBtn.hidden = false;

      if (tool.ready && activeToolController) {
        convertBtn.disabled = false;
        updateProgress(0, 'Gas, tinggal klik Mulai');
        if (typeof activeToolController.onFileSelected === 'function') {
          activeToolController.onFileSelected(file);
        }
      } else {
        updateProgress(0, `Menunggu Tahap ${tool.stage}`);
      }
      cat.setActivity('done', 'File aman.', 1800);
    } catch {
      feedback.className = 'file-feedback is-err';
      feedback.textContent = 'Filenya nggak kebaca nih. Coba pilih ulang.';
      cat.setActivity('error', 'Gagal baca file.', 2400);
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    handleSelectedFile(file);
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    dropzone.addEventListener(evt, (event) => {
      event.preventDefault();
      dropzone.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    dropzone.addEventListener(evt, (event) => {
      event.preventDefault();
      dropzone.classList.remove('is-dragover');
    });
  });

  dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    handleSelectedFile(file);
  });

  resetBtn.addEventListener('click', () => {
    if (isBusy) return;
    currentValidFile = null;
    fileInput.value = '';
    feedback.hidden = true;
    resetBtn.hidden = true;
    convertBtn.disabled = true;
    if (activeToolController && typeof activeToolController.reset === 'function') {
      activeToolController.reset();
    } else {
      updateProgress(0, tool.ready ? 'Siap nih' : 'Belum aktif');
    }
    cat.setActivity('idle');
  });
}

// =========================================================
// Pencarian Cepat di Navbar (Dropdown + Sorot Pil Beranda)
// =========================================================
function setupSearch() {
  const input = document.getElementById('feature-search');
  const clearBtn = document.getElementById('search-clear');
  const resultsEl = document.getElementById('search-results');

  function updatePillFilter(query) {
    const matches = new Set(filterTools(query).map((t) => t.id));
    const hasQuery = query.trim().length > 0;
    document.querySelectorAll('.feature-pill').forEach((pill) => {
      const id = pill.dataset.tool;
      pill.classList.toggle('is-dimmed', hasQuery && !matches.has(id));
      pill.classList.toggle('is-highlighted', hasQuery && matches.has(id));
    });
  }

  function renderDropdown(query) {
    const trimmed = query.trim();
    clearBtn.classList.toggle('is-visible', trimmed.length > 0);
    updatePillFilter(trimmed);

    if (!trimmed) {
      resultsEl.classList.remove('is-open');
      resultsEl.innerHTML = '';
      return;
    }

    const matches = filterTools(trimmed);
    resultsEl.innerHTML = '';

    if (matches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = `Nggak ketemu buat “${trimmed}”.`;
      resultsEl.appendChild(empty);
    } else {
      matches.forEach((tool) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-result-item';

        const left = document.createElement('span');
        const title = document.createElement('span');
        title.className = 'search-result-title';
        title.textContent = tool.title;
        left.appendChild(title);

        const group = document.createElement('span');
        group.className = 'search-result-group';
        group.textContent = tool.groupLabel;

        btn.append(left, group);
        btn.addEventListener('click', () => {
          resultsEl.classList.remove('is-open');
          window.location.hash = tool.route;
        });
        resultsEl.appendChild(btn);
      });
    }

    resultsEl.classList.add('is-open');
  }

  input.addEventListener('input', () => renderDropdown(input.value));

  input.addEventListener('focus', () => {
    if (input.value.trim()) renderDropdown(input.value);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      renderDropdown('');
      input.blur();
      return;
    }
    if (event.key === 'Enter') {
      const matches = filterTools(input.value);
      if (matches.length > 0) {
        event.preventDefault();
        resultsEl.classList.remove('is-open');
        window.location.hash = matches[0].route;
      }
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    renderDropdown('');
    input.focus();
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.search-wrap')) {
      resultsEl.classList.remove('is-open');
    }
  });
}

// =========================================================
// Router Hash & Inisialisasi Aplikasi
// =========================================================
function initApp() {
  // 1. Terapkan tema awal (ikut sistem atau pilihan tersimpan)
  const savedTheme = readStorage(THEME_STORAGE_KEY);
  applyTheme(savedTheme, false);

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQuery.addEventListener('change', () => {
    if (!readStorage(THEME_STORAGE_KEY)) {
      applyTheme(null, false);
    }
  });

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
  });

  // 2. Efek latar lembut saat navbar digulir
  const header = document.getElementById('site-header');
  const syncHeaderScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  window.addEventListener('scroll', syncHeaderScroll, { passive: true });
  syncHeaderScroll();

  // 3. Isi pil melayang & direktori beranda
  populateHome();

  // 4. Inisialisasi satu widget kucing persisten
  const cat = initCatWidget({
    heroSlot: document.getElementById('hero-cat-slot'),
    heroRestoreWrap: document.getElementById('hero-restore-wrap'),
  });

  // 5. Aktifkan pencarian kapsul di header
  setupSearch();

  // 6. Router hash agar kucing tidak pernah ter-reset saat pindah fitur
  const homeView = document.getElementById('home-view');
  const toolView = document.getElementById('tool-view');
  const navLinks = document.querySelectorAll('.nav-link');

  function updateActiveNav(routeInfo) {
    navLinks.forEach((link) => {
      const target = link.getAttribute('href');
      let active = false;
      if (routeInfo.view === 'home') {
        if (routeInfo.section === 'dokumen' && target === '#/dokumen') active = true;
        else if (routeInfo.section === 'gambar' && target === '#/gambar') active = true;
        else if (routeInfo.section === 'tentang' && target === '#/tentang') active = true;
        else if (!routeInfo.section && target === '#/') active = true;
      } else if (routeInfo.tool) {
        if (routeInfo.tool.group === 'dokumen' && target === '#/dokumen') active = true;
        if (routeInfo.tool.group === 'gambar' && target === '#/gambar') active = true;
      }
      link.classList.toggle('is-active', active);
    });
  }

  function handleRoute() {
    const info = parseRoute(window.location.hash);
    updateActiveNav(info);

    if (info.view === 'tool' && info.tool) {
      homeView.hidden = true;
      toolView.hidden = false;
      document.body.dataset.view = 'tool';
      document.title = `${info.tool.title} — Olyka`;
      renderToolShell(info.tool, cat);
      cat.setMode('corner');
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    homeView.hidden = false;
    toolView.hidden = true;
    document.body.dataset.view = 'home';
    document.title = 'Olyka Mini Studio';
    cat.setMode('hero');

    if (info.section) {
      const targetEl = document.getElementById(`section-${info.section}`);
      if (targetEl) {
        window.requestAnimationFrame(() => {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }
  }

  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}

initApp();
