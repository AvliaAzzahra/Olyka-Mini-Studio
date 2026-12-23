// Pemuat pustaka malas (lazy load) dengan versi terpin pasti dan hash SRI SHA-384 asli.
// Setiap hash dihitung langsung dari respons CDN jsDelivr pada saat pembuatan Tahap 2.

export const CDN_LIBS = {
  pdfjs: {
    version: '4.10.38',
    url: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs',
    integrity: 'sha384-+0ti2moQlmLN7WZHE2RHIf5lV8hHxhxEalN0il3YZceG26fUPyOkR0hp9daxk1i7',
    workerUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs',
    workerIntegrity: 'sha384-ToeVvShCxKc6CEvhHeMt0Q8A06pSPDbAlngO9nokrDmh914gk/pYd0N7D0a4Lz2o',
  },
  docx: {
    version: '9.5.0',
    url: 'https://cdn.jsdelivr.net/npm/docx@9.5.0/dist/index.iife.js',
    integrity: 'sha384-eqBkW6C7/RJJ22hIyIntLLf8x/EssJ46rhZbL4ZjWVG+IjlzO/S71x/+rFWhT1fy',
  },
  mammoth: {
    version: '1.9.0',
    url: 'https://cdn.jsdelivr.net/npm/mammoth@1.9.0/mammoth.browser.min.js',
    integrity: 'sha384-F9c4WGfCRfzaY1ngABA8Z7qHFDuWabKbcwCb2Tk3Qf4njoUVhOChtw0UrXJmSp1y',
  },
  turndown: {
    version: '7.2.0',
    url: 'https://cdn.jsdelivr.net/npm/turndown@7.2.0/dist/turndown.js',
    integrity: 'sha384-OGauEFaI5hnS8jXK4qdSGShAUAObMBKoLXgcL1ORhRh7ulx5jPZH35qVpacIEA4Z',
  },
  jspdf: {
    version: '4.2.1',
    url: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
    integrity: 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3',
  },
  dompurify: {
    version: '3.5.2',
    url: 'https://cdn.jsdelivr.net/npm/dompurify@3.5.2/dist/purify.min.js',
    integrity: 'sha384-Zde7GXYEqivtf6MDEdlJYlSvFw8HvMuFNe97MxA/ZaALvsMNSB/+vUheqcIZyTlL',
  },
};

// Pustaka AI dimuat sebagai ES module dinamis lewat esm.sh + bobot model dari staticimgly.com.
// Hash SRI tidak dipasang di sini karena esm.sh memecah modul menjadi banyak chunk dinamis
// dan model AI terdiri dari beberapa shard terpisah (tidak ada satu hash tunggal statis).
export const BG_REMOVAL_AI = {
  version: '1.7.0',
  moduleUrl: 'https://esm.sh/@imgly/background-removal@1.7.0',
  publicPath: 'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/',
};

const scriptPromises = new Map();
let pdfjsPromise = null;
let pdfWorkerBlobUrl = null;

/**
 * Memuat skrip klasik/IIFE sekali saja dengan verifikasi integrity (SRI).
 */
export function loadScriptWithSri(url, integrity, label = 'pustaka') {
  if (scriptPromises.has(url)) return scriptPromises.get(url);

  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.crossOrigin = 'anonymous';
    if (integrity) script.integrity = integrity;

    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromises.delete(url);
      reject(
        new Error(
          `Gagal load ${label}. Cek koneksi internet atau adblocker buat cdn.jsdelivr.net.`
        )
      );
    };
    document.head.appendChild(script);
  });

  scriptPromises.set(url, promise);
  return promise;
}

/**
 * Mengambil skrip ES module dengan verifikasi hash SRI melalui fetch,
 * lalu mengembalikan Blob URL agar modul dan worker terverifikasi sebelum dieksekusi.
 */
async function fetchVerifiedModuleUrl(url, integrity, label) {
  const res = await fetch(url, {
    mode: 'cors',
    integrity,
    cache: 'force-cache',
  });
  if (!res.ok) {
    throw new Error(`Gagal download ${label} (HTTP ${res.status}).`);
  }
  const source = await res.text();
  const blob = new Blob([source], { type: 'text/javascript' });
  return URL.createObjectURL(blob);
}

/**
 * Memuat pdf.js (versi 4.10.38, sudah memperbaiki CVE-2024-4367) + worker terverifikasi SRI.
 */
export async function loadPdfJs(onProgress = () => {}) {
  if (pdfjsPromise) return pdfjsPromise;

  pdfjsPromise = (async () => {
    try {
      onProgress(10, 'Load PDF.js…');
      const moduleBlobUrl = await fetchVerifiedModuleUrl(
        CDN_LIBS.pdfjs.url,
        CDN_LIBS.pdfjs.integrity,
        'PDF.js'
      );

      onProgress(24, 'Load worker PDF.js…');
      if (!pdfWorkerBlobUrl) {
        pdfWorkerBlobUrl = await fetchVerifiedModuleUrl(
          CDN_LIBS.pdfjs.workerUrl,
          CDN_LIBS.pdfjs.workerIntegrity,
          'worker PDF.js'
        );
      }

      const pdfjsLib = await import(/* @vite-ignore */ moduleBlobUrl);
      URL.revokeObjectURL(moduleBlobUrl);
      pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerBlobUrl;
      return pdfjsLib;
    } catch (err) {
      pdfjsPromise = null;
      throw new Error(
        err?.message || 'Gagal load PDF.js. Cek internet terus coba lagi.'
      );
    }
  })();

  return pdfjsPromise;
}

/**
 * Memuat pustaka docx (9.5.0) untuk membuat berkas Word (.docx) di browser.
 */
export async function loadDocx(onProgress = () => {}) {
  if (window.docx) return window.docx;
  onProgress(15, 'Load docx…');
  await loadScriptWithSri(CDN_LIBS.docx.url, CDN_LIBS.docx.integrity, 'docx');
  if (!window.docx) {
    throw new Error('docx ke-load tapi nggak jalan.');
  }
  return window.docx;
}

/**
 * Memuat pustaka mammoth (1.9.0) untuk membaca dokumen Word (.docx).
 */
export async function loadMammoth(onProgress = () => {}) {
  if (window.mammoth) return window.mammoth;
  onProgress(15, 'Load mammoth…');
  await loadScriptWithSri(CDN_LIBS.mammoth.url, CDN_LIBS.mammoth.integrity, 'mammoth');
  if (!window.mammoth) {
    throw new Error('mammoth ke-load tapi nggak jalan.');
  }
  return window.mammoth;
}

/**
 * Memuat pustaka Turndown (7.2.0) untuk mengubah HTML ke Markdown.
 */
export async function loadTurndown(onProgress = () => {}) {
  if (window.TurndownService) return window.TurndownService;
  onProgress(35, 'Load turndown…');
  await loadScriptWithSri(CDN_LIBS.turndown.url, CDN_LIBS.turndown.integrity, 'turndown');
  if (!window.TurndownService) {
    throw new Error('turndown ke-load tapi nggak jalan.');
  }
  return window.TurndownService;
}

/**
 * Memuat pustaka jsPDF (4.2.1) hanya saat pengguna mengekspor hasil scan ke PDF.
 */
export async function loadJsPdf(onProgress = () => {}) {
  if (window.jspdf?.jsPDF) return window.jspdf.jsPDF;
  onProgress(55, 'Load jsPDF…');
  await loadScriptWithSri(CDN_LIBS.jspdf.url, CDN_LIBS.jspdf.integrity, 'jsPDF');
  if (!window.jspdf?.jsPDF) {
    throw new Error('jsPDF ke-load tapi nggak jalan.');
  }
  return window.jspdf.jsPDF;
}

/**
 * Memuat pustaka DOMPurify (3.5.2) untuk menyaring HTML dokumen Word sebelum dipratinjau/dicetak.
 */
export async function loadDomPurify(onProgress = () => {}) {
  if (window.DOMPurify?.sanitize) return window.DOMPurify;
  onProgress(38, 'Load DOMPurify…');
  await loadScriptWithSri(CDN_LIBS.dompurify.url, CDN_LIBS.dompurify.integrity, 'DOMPurify');
  if (!window.DOMPurify?.sanitize) {
    throw new Error('DOMPurify ke-load tapi nggak jalan.');
  }
  return window.DOMPurify;
}

let bgRemovalAiPromise = null;

/**
 * Memuat @imgly/background-removal (1.7.0) hanya ketika pengguna memilih Mode AI.
 */
export async function loadBgRemovalAi(onProgress = () => {}) {
  if (bgRemovalAiPromise) return bgRemovalAiPromise;

  bgRemovalAiPromise = (async () => {
    try {
      onProgress(8, 'Load AI background removal…');
      const mod = await import(/* @vite-ignore */ BG_REMOVAL_AI.moduleUrl);
      const removeFn = mod.removeBackground || mod.default;
      if (typeof removeFn !== 'function') {
        throw new Error('Fungsi AI nggak ketemu di modul.');
      }
      return removeFn;
    } catch (err) {
      bgRemovalAiPromise = null;
      throw new Error(
        err?.message ||
          'Gagal load AI dari esm.sh. Cek internet dan izin WebAssembly browser.'
      );
    }
  })();

  return bgRemovalAiPromise;
}
