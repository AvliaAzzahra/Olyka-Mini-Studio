// Widget Kucing Chibi Olyka (SVG buatan sendiri, satu instance persisten di semua halaman)

import {
  CAT_COATS,
  CAT_STORAGE_KEY,
  applyTimeDecay,
  createDefaultCatState,
  deriveCatMood,
  feedCat,
  getFeedCooldownRemaining,
  getFullnessLabel,
  getNextIdleDelay,
  hydrateCatState,
  normalizeCoat,
  pickNextIdleAction,
  sanitizeCatName,
} from './core/cat-state.js';

const COAT_PALETTES = {
  'hitam-putih': {
    body: '#FFFFFF',
    outline: '#1B1417',
    earInner: '#F9D6DC',
    maskLeft: '#352F33',
    maskRight: '#352F33',
    stripe: '#221D20',
    patchLeft: '#352F33',
    patchRight: '#352F33',
    tailBase: '#FFFFFF',
    tailStripe: '#352F33',
    eye: '#171214',
    blush: '#FAD0D5',
    nose: '#F0B6C0',
    toe: '#7C7074',
    showForeheadStripes: false,
    showMask: true,
    showPatches: true,
    showTailStripes: true,
  },
  oren: {
    body: '#FFFFFF',
    outline: '#161113',
    earInner: '#FBE0DC',
    maskLeft: '#F9CB8D',
    maskRight: '#F9CB8D',
    stripe: '#EEAE63',
    patchLeft: '#F9CB8D',
    patchRight: '#F9CB8D',
    tailBase: '#F9CB8D',
    tailStripe: '#EEAE63',
    eye: '#141012',
    blush: '#FCD6CF',
    nose: '#F3BEC6',
    toe: '#8B7D72',
    showForeheadStripes: true,
    showMask: true,
    showPatches: true,
    showTailStripes: true,
  },
  calico: {
    body: '#FFFFFF',
    outline: '#181315',
    earInner: '#F9D8D8',
    maskLeft: '#F8BE79',
    maskRight: '#3C3437',
    stripe: '#E99F52',
    patchLeft: '#F8BE79',
    patchRight: '#3C3437',
    tailBase: '#F8BE79',
    tailStripe: '#3C3437',
    eye: '#151012',
    blush: '#FBD2CF',
    nose: '#F2BAC4',
    toe: '#867876',
    showForeheadStripes: false,
    showMask: true,
    showPatches: true,
    showTailStripes: true,
  },
  tabby: {
    body: '#F7EFE6',
    outline: '#1E1715',
    earInner: '#F3CDD0',
    maskLeft: '#C8AA8E',
    maskRight: '#C8AA8E',
    stripe: '#8F6E54',
    patchLeft: '#C8AA8E',
    patchRight: '#C8AA8E',
    tailBase: '#C8AA8E',
    tailStripe: '#8F6E54',
    eye: '#1A1311',
    blush: '#F2BEBE',
    nose: '#DA9CA6',
    toe: '#7F6C5D',
    showForeheadStripes: true,
    showMask: true,
    showPatches: true,
    showTailStripes: true,
  },
  putih: {
    body: '#FFFDFB',
    outline: '#1E181A',
    earInner: '#FBD3DC',
    maskLeft: '#F5ECE9',
    maskRight: '#F5ECE9',
    stripe: 'transparent',
    patchLeft: '#F5ECE9',
    patchRight: '#F5ECE9',
    tailBase: '#FFFDFB',
    tailStripe: '#F5ECE9',
    eye: '#181214',
    blush: '#FBC7D2',
    nose: '#F0A4B8',
    toe: '#B29FA4',
    showForeheadStripes: false,
    showMask: false,
    showPatches: false,
    showTailStripes: false,
  },
  hitam: {
    body: '#322B2E',
    outline: '#100C0E',
    earInner: '#C9859B',
    maskLeft: '#3E353A',
    maskRight: '#3E353A',
    stripe: '#221C1F',
    patchLeft: '#262023',
    patchRight: '#262023',
    tailBase: '#322B2E',
    tailStripe: '#221C1F',
    eye: '#FFE08A',
    blush: '#CF7E99',
    nose: '#F09DB8',
    toe: '#665A5F',
    showForeheadStripes: false,
    showMask: false,
    showPatches: true,
    showTailStripes: false,
  },
};

// Bentuk tubuh chubby duduk satu siluet (dipakai untuk outline & clipPath)
const CHIBI_BODY_PATH = `
  M 80 112
  C 72 64, 78 36, 98 34
  C 113 33, 128 49, 138 59
  C 151 54, 169 54, 182 59
  C 192 49, 207 33, 222 34
  C 242 36, 248 64, 240 112
  C 256 124, 264 143, 256 160
  C 249 175, 236 177, 232 178
  C 248 190, 254 214, 246 232
  C 238 248, 220 251, 204 248
  C 199 258, 173 258, 168 248
  L 152 248
  C 147 258, 121 258, 116 248
  C 100 251, 82 248, 74 232
  C 66 214, 72 190, 88 178
  C 84 177, 71 175, 64 160
  C 56 143, 64 124, 80 112 Z
`;

function loadState() {
  try {
    const raw = window.localStorage.getItem(CAT_STORAGE_KEY);
    if (!raw) return createDefaultCatState();
    return hydrateCatState(JSON.parse(raw));
  } catch {
    return createDefaultCatState();
  }
}

function saveState(state) {
  try {
    window.localStorage.setItem(CAT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika localStorage diblokir atau penuh
  }
}

function buildChibiSvg(coatId, mood) {
  const p = COAT_PALETTES[coatId] || COAT_PALETTES.oren;
  const isPetHappy = mood === 'happy' || mood === 'cheering' || mood === 'eating';
  const isContent = mood === 'content';
  const isSad = mood === 'sad';
  const isWorking = mood === 'working';

  // Pola bercak dahi melengkung khas referensi kucing chibi
  const headMaskMarkup = p.showMask
    ? `
      <path d="M 56 26 L 264 26 L 264 152 C 234 150, 208 134, 160 80 C 112 134, 86 150, 56 152 Z"
        fill="${coatId === 'calico' ? p.maskLeft : p.maskLeft}"/>
      ${coatId === 'calico'
        ? `<path d="M 160 26 L 264 26 L 264 152 C 234 150, 208 134, 160 80 Z" fill="${p.maskRight}"/>`
        : ''}
      ${p.showForeheadStripes
        ? `
          <rect x="138" y="48" width="12" height="34" rx="6" fill="${p.stripe}" transform="rotate(-7 144 65)"/>
          <rect x="170" y="48" width="12" height="34" rx="6" fill="${p.stripe}" transform="rotate(7 176 65)"/>
        `
        : ''}
    `
    : '';

  const sidePatchesMarkup = p.showPatches
    ? `
      <ellipse cx="74" cy="212" rx="22" ry="20" fill="${p.patchLeft}"/>
      <ellipse cx="246" cy="212" rx="22" ry="20" fill="${p.patchRight}"/>
    `
    : '';

  const tailStripesMarkup = p.showTailStripes
    ? `
      <path d="M 244 185 Q 266 175 282 183" fill="none" stroke="${p.tailStripe}" stroke-width="11" stroke-linecap="round"/>
      <path d="M 242 206 Q 264 198 280 207" fill="none" stroke="${p.tailStripe}" stroke-width="11" stroke-linecap="round"/>
    `
    : '';

  // Ekspresi mata: beda jelas saat dielus, kenyang, normal, dan lapar
  const eyesMarkup = isPetHappy
    ? `
      <g class="cat-eyes-happy">
        <path d="M 103 142 Q 118 126 133 142" fill="none" stroke="${p.eye}" stroke-width="7" stroke-linecap="round"/>
        <path d="M 187 142 Q 202 126 217 142" fill="none" stroke="${p.eye}" stroke-width="7" stroke-linecap="round"/>
      </g>
    `
    : isSad
      ? `
        <g class="cat-eyes-sad">
          <circle cx="118" cy="144" r="11.5" fill="${p.eye}"/>
          <circle cx="114" cy="140" r="3" fill="#FFFFFF" opacity="0.85"/>
          <path d="M 101 128 L 128 122" fill="none" stroke="${p.outline}" stroke-width="5.5" stroke-linecap="round"/>
          <circle cx="202" cy="144" r="11.5" fill="${p.eye}"/>
          <circle cx="198" cy="140" r="3" fill="#FFFFFF" opacity="0.85"/>
          <path d="M 219 128 L 192 122" fill="none" stroke="${p.outline}" stroke-width="5.5" stroke-linecap="round"/>
        </g>
      `
      : `
        <g class="cat-eyes-open">
          <circle cx="${isWorking ? 122 : 118}" cy="140" r="13.5" fill="${p.eye}"/>
          <circle cx="${isWorking ? 198 : 202}" cy="140" r="13.5" fill="${p.eye}"/>
          ${isContent || coatId === 'hitam'
            ? `
              <circle cx="${isWorking ? 117 : 113}" cy="135" r="4.2" fill="#FFFFFF"/>
              <circle cx="${isWorking ? 125 : 121}" cy="144" r="2" fill="#FFFFFF" opacity="0.9"/>
              <circle cx="${isWorking ? 193 : 197}" cy="135" r="4.2" fill="#FFFFFF"/>
              <circle cx="${isWorking ? 201 : 205}" cy="144" r="2" fill="#FFFFFF" opacity="0.9"/>
            `
            : ''}
        </g>
      `;

  // Ekspresi mulut “w” tebal ala chibi
  const mouthMarkup = isSad
    ? `<path d="M 146 156 Q 160 145 174 156" fill="none" stroke="${coatId === 'hitam' ? '#F3DCE4' : p.outline}" stroke-width="6.5" stroke-linecap="round"/>`
    : mood === 'eating'
      ? `
        <path d="M 143 149 Q 151 158 160 149 Q 169 158 177 149" fill="none" stroke="${coatId === 'hitam' ? '#F3DCE4' : p.outline}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="160" cy="159" rx="7.5" ry="6.5" fill="#F086A8"/>
      `
      : isContent
        ? `<path d="M 141 148 Q 150 160 160 149 Q 170 160 179 148" fill="none" stroke="${coatId === 'hitam' ? '#F3DCE4' : p.outline}" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M 143 149 Q 151 158 160 149 Q 169 158 177 149" fill="none" stroke="${coatId === 'hitam' ? '#F3DCE4' : p.outline}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Mangkuk kosong kecil hanya muncul saat kucing sedang lapar
  const emptyBowlMarkup = isSad
    ? `
      <g class="cat-empty-bowl" aria-hidden="true">
        <path d="M 16 238 L 62 238 L 56 258 L 22 258 Z" fill="#E8D8DE" stroke="${p.outline}" stroke-width="4.5" stroke-linejoin="round"/>
        <ellipse cx="39" cy="238" rx="23" ry="6" fill="#C9B7BE" stroke="${p.outline}" stroke-width="4"/>
      </g>
    `
    : '';

  return `
    <svg class="cat-svg" viewBox="0 0 320 272" width="320" height="272" role="img" aria-hidden="true">
      <defs>
        <clipPath id="chibi-cat-clip">
          <path d="${CHIBI_BODY_PATH}"/>
        </clipPath>
        <clipPath id="chibi-tail-clip">
          <path d="M 232 222 C 266 226, 286 196, 280 168 C 276 151, 250 154, 246 174 C 243 190, 236 198, 224 202 Z"/>
        </clipPath>
      </defs>

      ${emptyBowlMarkup}

      <g class="cat-body-group">
        <!-- Ekor bulat di sisi kanan -->
        <g class="cat-tail-group">
          <path d="M 232 222 C 266 226, 286 196, 280 168 C 276 151, 250 154, 246 174 C 243 190, 236 198, 224 202 Z"
            fill="${p.tailBase}" stroke="${p.outline}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>
          <g clip-path="url(#chibi-tail-clip)">
            ${tailStripesMarkup}
          </g>
          <path d="M 232 222 C 266 226, 286 196, 280 168 C 276 151, 250 154, 246 174 C 243 190, 236 198, 224 202 Z"
            fill="none" stroke="${p.outline}" stroke-width="10.5" stroke-linejoin="round" stroke-linecap="round"/>
        </g>

        <!-- Badan & kepala chubby satu siluet -->
        <g class="cat-torso-clip" clip-path="url(#chibi-cat-clip)">
          <rect x="0" y="0" width="320" height="272" fill="${p.body}"/>
          ${headMaskMarkup}
          ${sidePatchesMarkup}
        </g>

        <!-- Telinga bagian dalam (grup terpisah agar bisa bergerak saat idle/lapar) -->
        <g class="cat-ear-left">
          <path d="M 90 100 C 86 72, 92 52, 102 52 C 112 52, 122 65, 128 79 Z" fill="${p.earInner}"/>
        </g>
        <g class="cat-ear-right">
          <path d="M 230 100 C 234 72, 228 52, 218 52 C 208 52, 198 65, 192 79 Z" fill="${p.earInner}"/>
        </g>

        <!-- Garis luar hitam tebal membulat khas chibi -->
        <path d="${CHIBI_BODY_PATH}" fill="none" stroke="${p.outline}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>

        <!-- Grup wajah -->
        <g class="cat-head-group">
          <!-- Pipi merona oval -->
          <ellipse cx="92" cy="158" rx="${isPetHappy ? 22 : 18}" ry="${isPetHappy ? 13 : 11}" fill="${p.blush}" opacity="${isPetHappy ? '0.95' : isSad ? '0.35' : '0.82'}"/>
          <ellipse cx="228" cy="158" rx="${isPetHappy ? 22 : 18}" ry="${isPetHappy ? 13 : 11}" fill="${p.blush}" opacity="${isPetHappy ? '0.95' : isSad ? '0.35' : '0.82'}"/>

          <!-- Mata -->
          ${eyesMarkup}

          <!-- Hidung mungil lembut -->
          <ellipse cx="160" cy="142" rx="4.5" ry="3" fill="${p.nose}"/>

          <!-- Mulut “w” tebal -->
          ${mouthMarkup}

          <!-- Dua kumis tebal membulat di tiap sisi -->
          <g class="cat-whiskers" stroke="${p.outline}" stroke-width="6.5" stroke-linecap="round">
            <line x1="38" y1="142" x2="72" y2="146"/>
            <line x1="42" y1="164" x2="74" y2="158"/>
            <line x1="282" y1="142" x2="248" y2="146"/>
            <line x1="278" y1="164" x2="246" y2="158"/>
          </g>
        </g>

        <!-- Kaki depan mungil & bintik telapak -->
        <g class="cat-paws">
          <path d="M 114 222 C 114 249, 121 255, 134 255 C 147 255, 152 248, 152 224"
            fill="${p.body}" stroke="${p.outline}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 168 224 C 168 248, 173 255, 186 255 C 199 255, 206 249, 206 222"
            fill="${p.body}" stroke="${p.outline}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="134" cy="249" r="3.4" fill="${p.toe}"/>
          <circle cx="186" cy="249" r="3.4" fill="${p.toe}"/>
        </g>
      </g>
    </svg>
  `;
}

export function initCatWidget({ heroSlot, heroRestoreWrap }) {
  let state = loadState();
  let activity = 'idle'; // 'idle' | 'petting' | 'happy' | 'eating' | 'working' | 'done' | 'error'
  let currentMode = 'hero'; // 'hero' | 'corner'
  let panelOpen = false;
  let paletteOpen = false;
  let bubbleTimer = null;
  let activityTimer = null;
  let cooldownTimer = null;
  let decayInterval = null;
  let idleTimer = null;
  let idleResetTimer = null;
  let lastIdleAction = '';
  let lastPetMoveAt = 0;

  // Buat satu node persisten untuk kucing di seluruh halaman
  const widget = document.createElement('aside');
  widget.id = 'olyka-cat-widget';
  widget.className = 'cat-widget is-hero';
  widget.setAttribute('aria-label', 'Teman kucing Olyka');

  widget.innerHTML = `
    <div class="cat-bubble" id="cat-bubble" role="status" aria-live="polite"></div>

    <button type="button" class="cat-stage-btn" id="cat-pet-btn" aria-label="Usap atau elus kucing Olyka">
      <span class="cat-svg-slot" id="cat-svg-slot"></span>
      <span class="cat-hearts" id="cat-hearts" aria-hidden="true"></span>
      <svg class="cat-treat" viewBox="0 0 40 40" aria-hidden="true">
        <ellipse cx="20" cy="21" rx="14" ry="9" fill="#F49AB9" stroke="#181214" stroke-width="2.8"/>
        <path d="M6 21 L1 14 L1 28 Z" fill="#F49AB9" stroke="#181214" stroke-width="2.8" stroke-linejoin="round"/>
        <circle cx="27" cy="19" r="1.8" fill="#181214"/>
      </svg>
    </button>

    <div class="cat-corner-toolbar">
      <button type="button" class="cat-mini-btn" id="cat-corner-toggle" aria-expanded="false" aria-controls="cat-controls-panel">
        Atur
      </button>
    </div>

    <div class="cat-controls" id="cat-controls-panel">
      <div class="cat-row-top">
        <button type="button" class="cat-name-btn" id="cat-name-btn" title="Klik untuk ganti nama kucing">
          <span id="cat-name-label"></span>
          <span aria-hidden="true" style="font-size:0.78rem;opacity:0.7;">✎</span>
        </button>
        <form class="cat-name-form" id="cat-name-form">
          <label class="sr-only" for="cat-name-input">Nama kucing</label>
          <input type="text" id="cat-name-input" class="cat-name-input" maxlength="18" autocomplete="off" />
          <button type="submit" class="cat-save-name">Simpan</button>
        </form>
        <span class="cat-fullness-text" id="cat-fullness-text"></span>
      </div>

      <div class="cat-meter" role="progressbar" id="cat-meter" aria-label="Tingkat kenyang kucing" aria-valuemin="0" aria-valuemax="100" aria-valuenow="88">
        <div class="cat-meter-fill" id="cat-meter-fill"></div>
      </div>

      <div class="cat-actions">
        <button type="button" class="cat-feed-btn" id="cat-feed-btn">Kasih makan</button>

        <div class="cat-palette-wrap">
          <button
            type="button"
            class="cat-palette-btn"
            id="cat-palette-btn"
            aria-expanded="false"
            aria-controls="cat-coat-popover"
            aria-label="Pilih warna bulu kucing"
            title="Ganti warna"
          >
            <span class="cat-active-dot" id="cat-active-dot" aria-hidden="true"></span>
            <span aria-hidden="true">🎨</span>
          </button>
          <div class="cat-coat-popover" id="cat-coat-popover" role="group" aria-label="Pilihan 6 warna bulu kucing" hidden></div>
        </div>

        <button type="button" class="cat-hide-btn" id="cat-hide-btn">Sembunyiin</button>
      </div>
    </div>
  `;

  // Tombol mengambang untuk menampilkan lagi kucing saat disembunyikan di halaman fitur
  const restoreFab = document.createElement('button');
  restoreFab.type = 'button';
  restoreFab.className = 'cat-restore-fab';
  restoreFab.textContent = 'Munculin kucing';
  restoreFab.hidden = true;
  document.body.appendChild(restoreFab);

  // Pasang tombol pulihkan di beranda saat kucing disembunyikan
  const heroRestoreBtn = document.createElement('button');
  heroRestoreBtn.type = 'button';
  heroRestoreBtn.className = 'hero-restore-cat';
  heroRestoreBtn.textContent = 'Munculin kucing lagi';
  heroRestoreBtn.hidden = true;
  heroRestoreWrap?.appendChild(heroRestoreBtn);

  // Referensi elemen internal
  const bubbleEl = widget.querySelector('#cat-bubble');
  const petBtn = widget.querySelector('#cat-pet-btn');
  const svgSlot = widget.querySelector('#cat-svg-slot');
  const heartsLayer = widget.querySelector('#cat-hearts');
  const cornerToggleBtn = widget.querySelector('#cat-corner-toggle');
  const nameBtn = widget.querySelector('#cat-name-btn');
  const nameLabel = widget.querySelector('#cat-name-label');
  const nameForm = widget.querySelector('#cat-name-form');
  const nameInput = widget.querySelector('#cat-name-input');
  const fullnessText = widget.querySelector('#cat-fullness-text');
  const meterEl = widget.querySelector('#cat-meter');
  const meterFill = widget.querySelector('#cat-meter-fill');
  const paletteBtn = widget.querySelector('#cat-palette-btn');
  const activeDot = widget.querySelector('#cat-active-dot');
  const coatPopover = widget.querySelector('#cat-coat-popover');
  const feedBtn = widget.querySelector('#cat-feed-btn');
  const hideBtn = widget.querySelector('#cat-hide-btn');

  // Isi popover 6 pilihan warna (tersembunyi sampai tombol palet diklik)
  CAT_COATS.forEach((coat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-coat-option';
    btn.dataset.coat = coat.id;
    btn.setAttribute('aria-pressed', 'false');

    const dot = document.createElement('span');
    dot.className = 'cat-coat-swatch';
    dot.style.background = coat.swatch;
    dot.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.textContent = coat.label;

    btn.append(dot, text);
    btn.addEventListener('click', () => {
      state = { ...state, coat: normalizeCoat(coat.id), lastUpdated: Date.now() };
      saveState(state);
      closePalette();
      render();
      say(`Ganti ke ${coat.label}.`);
    });
    coatPopover.appendChild(btn);
  });

  function openPalette() {
    paletteOpen = true;
    coatPopover.hidden = false;
    paletteBtn.setAttribute('aria-expanded', 'true');
  }

  function closePalette() {
    paletteOpen = false;
    coatPopover.hidden = true;
    paletteBtn.setAttribute('aria-expanded', 'false');
  }

  paletteBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (paletteOpen) closePalette();
    else openPalette();
  });

  document.addEventListener('click', (event) => {
    if (paletteOpen && !event.target.closest('.cat-palette-wrap')) {
      closePalette();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && paletteOpen) {
      closePalette();
      paletteBtn.focus();
    }
  });

  function say(message, durationMs = 2400) {
    if (!message) return;
    bubbleEl.textContent = message;
    bubbleEl.classList.add('is-visible');
    window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => {
      bubbleEl.classList.remove('is-visible');
    }, durationMs);
  }

  function spawnHeart(offsetX = null) {
    const dx = offsetX ?? Math.round((Math.random() - 0.5) * 60);
    const heart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    heart.setAttribute('viewBox', '0 0 24 24');
    heart.setAttribute('class', 'floating-heart');
    heart.style.setProperty('--hx', `${dx}px`);
    heart.innerHTML =
      '<path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>';
    heartsLayer.appendChild(heart);
    window.setTimeout(() => heart.remove(), 1250);
  }

  function clearIdleClasses() {
    widget.classList.remove('is-idle-blink', 'is-idle-tail', 'is-idle-ear', 'is-idle-tilt');
  }

  function triggerIdleMove() {
    if (state.hidden || activity !== 'idle') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const action = pickNextIdleAction(lastIdleAction);
    lastIdleAction = action;
    clearIdleClasses();
    // Paksa reflow singkat agar animasi selalu berulang mulus
    void widget.offsetWidth;
    widget.classList.add(`is-idle-${action}`);
    window.clearTimeout(idleResetTimer);
    idleResetTimer = window.setTimeout(clearIdleClasses, 1150);
  }

  function scheduleNextIdle() {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      triggerIdleMove();
      scheduleNextIdle();
    }, getNextIdleDelay());
  }

  function setActivity(nextActivity, message = '', resetAfterMs = 0) {
    activity = nextActivity;
    if (nextActivity !== 'idle') {
      clearIdleClasses();
    }
    window.clearTimeout(activityTimer);
    render();
    if (message) say(message, resetAfterMs || 2400);
    if (resetAfterMs > 0) {
      activityTimer = window.setTimeout(() => {
        activity = 'idle';
        render();
      }, resetAfterMs);
    }
  }

  function triggerPetting(isSwipe = false) {
    state = { ...state, petCount: state.petCount + 1 };
    saveState(state);
    if (isSwipe) {
      spawnHeart();
    } else {
      [-26, 0, 26].forEach((dx, idx) => {
        window.setTimeout(() => spawnHeart(dx), idx * 90);
      });
    }
    const quips = ['yayyy', 'rawr', 'prrr prrr', 'meow', 'Udah ah.', 'kok nyaman'];
    const phrase = quips[state.petCount % quips.length];
    if (activity !== 'petting') {
      setActivity('petting', phrase, 1750);
    } else {
      say(phrase, 1750);
      window.clearTimeout(activityTimer);
      activityTimer = window.setTimeout(() => {
        activity = 'idle';
        render();
      }, 1750);
    }
  }

  function updateFeedButtonCooldown() {
    const remaining = getFeedCooldownRemaining(state, Date.now());
    if (remaining > 0) {
      const secs = Math.ceil(remaining / 1000);
      feedBtn.disabled = true;
      feedBtn.textContent = `Lagi makan (${secs}s)`;
      window.clearTimeout(cooldownTimer);
      cooldownTimer = window.setTimeout(updateFeedButtonCooldown, 300);
    } else {
      feedBtn.disabled = false;
      feedBtn.textContent = 'Kasih makan';
    }
  }

  function syncPlacement() {
    if (currentMode === 'hero') {
      widget.classList.add('is-hero');
      widget.classList.remove('is-corner', 'is-panel-open');
      panelOpen = false;
      cornerToggleBtn.setAttribute('aria-expanded', 'false');
      if (heroSlot && widget.parentElement !== heroSlot) {
        heroSlot.appendChild(widget);
      }
      widget.classList.toggle('is-hidden', state.hidden);
      heroRestoreBtn.hidden = !state.hidden;
      restoreFab.hidden = true;
    } else {
      widget.classList.remove('is-hero');
      widget.classList.add('is-corner');
      if (widget.parentElement !== document.body) {
        document.body.appendChild(widget);
      }
      widget.classList.toggle('is-hidden', state.hidden);
      heroRestoreBtn.hidden = true;
      restoreFab.hidden = !state.hidden;
    }
  }

  function render() {
    const mood = deriveCatMood(state, activity);
    const activeCoatObj = CAT_COATS.find((c) => c.id === state.coat) || CAT_COATS[1];

    widget.dataset.mood = mood;
    widget.dataset.coat = state.coat;

    svgSlot.innerHTML = buildChibiSvg(state.coat, mood);
    petBtn.setAttribute('aria-label', `Elus ${state.name}, ${getFullnessLabel(state.fullness)}`);
    nameLabel.textContent = state.name;
    fullnessText.textContent = `${state.fullness}% · ${getFullnessLabel(state.fullness)}`;
    meterEl.setAttribute('aria-valuenow', String(state.fullness));
    meterFill.style.width = `${state.fullness}%`;
    activeDot.style.background = activeCoatObj.swatch;

    coatPopover.querySelectorAll('.cat-coat-option').forEach((btn) => {
      const active = btn.dataset.coat === state.coat;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    updateFeedButtonCooldown();
    syncPlacement();

    // Tampilkan pengingat lembut kalau lapar
    if (mood === 'sad' && !state.hidden && !bubbleEl.classList.contains('is-visible')) {
      bubbleEl.textContent = 'Aku laper miaww';
      bubbleEl.classList.add('is-visible');
    }
  }

  // Interaksi klik / tap
  petBtn.addEventListener('click', () => triggerPetting(false));

  // Interaksi elus dengan menggeser kursor atau jari (pointermove)
  petBtn.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && event.movementX === 0 && event.movementY === 0) return;
    const now = Date.now();
    if (now - lastPetMoveAt < 460) return;
    lastPetMoveAt = now;
    triggerPetting(true);
  });

  // Interaksi beri makan (langsung mengisi penuh 100%)
  feedBtn.addEventListener('click', () => {
    const result = feedCat(state, Date.now());
    if (!result.fed) {
      updateFeedButtonCooldown();
      return;
    }
    state = result.state;
    saveState(state);
    setActivity('eating', 'maaciww', 2000);
  });

  // Edit nama kucing langsung di tempat
  nameBtn.addEventListener('click', () => {
    nameBtn.hidden = true;
    nameForm.classList.add('is-open');
    nameInput.value = state.name;
    nameInput.focus();
    nameInput.select();
  });

  nameForm.addEventListener('submit', (event) => {
    event.preventDefault();
    state = { ...state, name: sanitizeCatName(nameInput.value) };
    saveState(state);
    nameForm.classList.remove('is-open');
    nameBtn.hidden = false;
    render();
    say(`Sip, panggil aja ${state.name}.`);
  });

  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      nameForm.classList.remove('is-open');
      nameBtn.hidden = false;
    }
  });

  // Sembunyikan / tampilkan kucing
  hideBtn.addEventListener('click', () => {
    closePalette();
    state = { ...state, hidden: true };
    saveState(state);
    syncPlacement();
  });

  const showCatAgain = () => {
    state = { ...state, hidden: false };
    saveState(state);
    syncPlacement();
    say(`${state.name} balik.`);
  };

  restoreFab.addEventListener('click', showCatAgain);
  heroRestoreBtn.addEventListener('click', showCatAgain);

  // Tombol buka/tutup panel pengaturan di mode sudut
  cornerToggleBtn.addEventListener('click', () => {
    panelOpen = !panelOpen;
    if (!panelOpen) closePalette();
    widget.classList.toggle('is-panel-open', panelOpen);
    cornerToggleBtn.setAttribute('aria-expanded', panelOpen ? 'true' : 'false');
  });

  // Periksa penurunan kenyang setiap 15 detik (selaras ~4% per menit)
  decayInterval = window.setInterval(() => {
    const next = applyTimeDecay(state, Date.now());
    if (next.fullness !== state.fullness) {
      state = next;
      saveState(state);
      render();
    }
  }, 15 * 1000);

  render();
  scheduleNextIdle();

  const api = {
    setMode(mode) {
      currentMode = mode === 'corner' ? 'corner' : 'hero';
      closePalette();
      syncPlacement();
    },
    setActivity,
    say,
    triggerIdleMove,
    getState() {
      return { ...state };
    },
    destroy() {
      window.clearInterval(decayInterval);
      window.clearTimeout(idleTimer);
      window.clearTimeout(idleResetTimer);
      window.clearTimeout(bubbleTimer);
      window.clearTimeout(activityTimer);
      window.clearTimeout(cooldownTimer);
    },
  };

  window.OlykaCat = api;
  return api;
}
