// Logika murni state kucing Olyka (tanpa ketergantungan DOM agar mudah diuji)

export const CAT_STORAGE_KEY = 'olyka_cat_state_v1';
export const FEED_COOLDOWN_MS = 4000;
export const FEED_BOOST_AMOUNT = 28;
export const MAX_NAME_LENGTH = 18;
// Tingkat kenyang turun 1 poin setiap 15 detik (~4% per menit; 100% ke 0% sekitar 25 menit)
export const DECAY_INTERVAL_MS = 15 * 1000;
export const IDLE_MIN_MS = 5000;
export const IDLE_MAX_MS = 7000;
export const IDLE_ACTIONS = ['blink', 'tail', 'ear', 'tilt'];

export const CAT_COATS = [
  {
    id: 'hitam-putih',
    label: 'Hitam-Putih',
    swatch: 'linear-gradient(135deg, #2D262B 50%, #FFFFFF 50%)',
  },
  {
    id: 'oren',
    label: 'Oren',
    swatch: '#F7C280',
  },
  {
    id: 'calico',
    label: 'Calico',
    swatch: 'linear-gradient(120deg, #FFFFFF 0% 38%, #F7C280 38% 70%, #332B2E 70% 100%)',
  },
  {
    id: 'tabby',
    label: 'Tabby',
    swatch: 'linear-gradient(135deg, #B5957A 0%, #7C6049 100%)',
  },
  {
    id: 'putih',
    label: 'Putih',
    swatch: '#FFFDF9',
  },
  {
    id: 'hitam',
    label: 'Hitam',
    swatch: '#2C2629',
  },
];

const VALID_COAT_IDS = new Set(CAT_COATS.map((coat) => coat.id));

/**
 * Mengembalikan state awal kucing saat belum pernah disimpan.
 */
export function createDefaultCatState(now = Date.now()) {
  return {
    name: 'Mochi',
    coat: 'oren',
    fullness: 88,
    lastUpdated: now,
    lastFedAt: 0,
    hidden: false,
    petCount: 0,
  };
}

/**
 * Membersihkan nama kucing agar aman, pendek, dan tidak kosong.
 */
export function sanitizeCatName(rawName) {
  if (typeof rawName !== 'string') return 'Mochi';
  const cleaned = rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return cleaned || 'Mochi';
}

/**
 * Memvalidasi ID warna bulu kucing.
 */
export function normalizeCoat(coatId) {
  return VALID_COAT_IDS.has(coatId) ? coatId : 'oren';
}

/**
 * Menghitung penurunan tingkat kenyang berdasarkan waktu yang berlalu.
 * Kucing tidak pernah dihukum atau “mati”, nilainya cukup berhenti di 0.
 */
export function applyTimeDecay(state, now = Date.now()) {
  const safeNow = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const last = typeof state.lastUpdated === 'number' && Number.isFinite(state.lastUpdated)
    ? state.lastUpdated
    : safeNow;
  const elapsed = Math.max(0, safeNow - last);
  const steps = Math.floor(elapsed / DECAY_INTERVAL_MS);

  if (steps <= 0) {
    return {
      ...state,
      fullness: clampFullness(state.fullness),
      lastUpdated: last,
    };
  }

  return {
    ...state,
    fullness: clampFullness(state.fullness - steps),
    lastUpdated: last + steps * DECAY_INTERVAL_MS,
  };
}

/**
 * Membatasi nilai kenyang di rentang 0 sampai 100.
 */
export function clampFullness(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 88;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Menormalkan objek state yang dibaca dari localStorage.
 */
export function hydrateCatState(raw, now = Date.now()) {
  const fallback = createDefaultCatState(now);
  if (!raw || typeof raw !== 'object') return fallback;

  const base = {
    name: sanitizeCatName(raw.name),
    coat: normalizeCoat(raw.coat),
    fullness: clampFullness(raw.fullness),
    lastUpdated: typeof raw.lastUpdated === 'number' && Number.isFinite(raw.lastUpdated)
      ? raw.lastUpdated
      : now,
    lastFedAt: typeof raw.lastFedAt === 'number' && Number.isFinite(raw.lastFedAt)
      ? raw.lastFedAt
      : 0,
    hidden: Boolean(raw.hidden),
    petCount: typeof raw.petCount === 'number' && raw.petCount >= 0
      ? Math.floor(raw.petCount)
      : 0,
  };

  return applyTimeDecay(base, now);
}

/**
 * Mengecek apakah kucing sedang dalam jeda setelah diberi makan.
 */
export function getFeedCooldownRemaining(state, now = Date.now()) {
  const lastFed = typeof state.lastFedAt === 'number' ? state.lastFedAt : 0;
  if (lastFed <= 0) return 0;
  return Math.max(0, FEED_COOLDOWN_MS - (now - lastFed));
}

/**
 * Memberi makan kucing hingga kenyang penuh (100%) jika masa jeda selesai.
 */
export function feedCat(state, now = Date.now()) {
  const decayed = applyTimeDecay(state, now);
  const remaining = getFeedCooldownRemaining(decayed, now);
  if (remaining > 0) {
    return {
      fed: false,
      remainingMs: remaining,
      state: decayed,
    };
  }

  return {
    fed: true,
    remainingMs: FEED_COOLDOWN_MS,
    state: {
      ...decayed,
      fullness: 100,
      lastFedAt: now,
      lastUpdated: now,
    },
  };
}

/**
 * Memilih gerakan idle acak yang berbeda dari gerakan sebelumnya.
 */
export function pickNextIdleAction(previous = '', randomValue = Math.random()) {
  const pool = IDLE_ACTIONS.filter((item) => item !== previous);
  const safeRand = Math.max(0, Math.min(0.999999, Number.isFinite(randomValue) ? randomValue : 0));
  return pool[Math.floor(safeRand * pool.length)] || IDLE_ACTIONS[0];
}

/**
 * Menentukan jeda waktu acak antara 5 hingga 7 detik untuk gerakan idle.
 */
export function getNextIdleDelay(randomValue = Math.random()) {
  const safeRand = Math.max(0, Math.min(1, Number.isFinite(randomValue) ? randomValue : 0.5));
  return Math.round(IDLE_MIN_MS + safeRand * (IDLE_MAX_MS - IDLE_MIN_MS));
}

/**
 * Menentukan ekspresi kucing berdasarkan tingkat kenyang dan aktivitas saat ini.
 */
export function deriveCatMood(state, activity = 'idle') {
  if (activity === 'eating') return 'eating';
  if (activity === 'petting' || activity === 'happy') return 'happy';
  if (activity === 'working') return 'working';
  if (activity === 'done') return 'cheering';
  if (activity === 'error') return 'surprised';
  if (state.fullness < 30) return 'sad';
  if (state.fullness >= 75) return 'content';
  return 'normal';
}

/**
 * Menyusun label status kenyang yang ramah dan mudah dipahami.
 */
export function getFullnessLabel(fullness) {
  const value = clampFullness(fullness);
  if (value >= 75) return 'Kenyang';
  if (value >= 50) return 'Aman';
  if (value >= 30) return 'Mulai laper';
  return 'Laper nih';
}
