import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DECAY_INTERVAL_MS,
  FEED_COOLDOWN_MS,
  IDLE_MAX_MS,
  IDLE_MIN_MS,
  applyTimeDecay,
  createDefaultCatState,
  deriveCatMood,
  feedCat,
  getFeedCooldownRemaining,
  getNextIdleDelay,
  hydrateCatState,
  normalizeCoat,
  pickNextIdleAction,
  sanitizeCatName,
} from './cat-state.js';

test('createDefaultCatState menghasilkan state kucing awal yang valid', () => {
  const now = 1_700_000_000_000;
  const state = createDefaultCatState(now);
  assert.equal(state.name, 'Mochi');
  assert.equal(state.coat, 'oren');
  assert.equal(state.fullness, 88);
  assert.equal(state.hidden, false);
  assert.equal(state.lastUpdated, now);
});

test('sanitizeCatName membersihkan spasi berlebih dan memotong panjang', () => {
  assert.equal(sanitizeCatName('   Kopi   Susu  '), 'Kopi Susu');
  assert.equal(sanitizeCatName(''), 'Mochi');
  assert.equal(sanitizeCatName('   '), 'Mochi');
  assert.equal(sanitizeCatName('NamaKucingYangSangatPanjangSekali'), 'NamaKucingYangSang');
});

test('normalizeCoat menolak id bulu asing dan kembali ke default', () => {
  assert.equal(normalizeCoat('hitam-putih'), 'hitam-putih');
  assert.equal(normalizeCoat('calico'), 'calico');
  assert.equal(normalizeCoat('pelangi'), 'oren');
});

test('applyTimeDecay menurunkan kenyang ~4% per menit dan berhenti di 0', () => {
  const start = 1_700_000_000_000;
  assert.equal(DECAY_INTERVAL_MS, 15_000);
  const initial = { ...createDefaultCatState(start), fullness: 100 };

  // Setelah 1 menit (60 detik) berkurang 4%
  const afterOneMin = applyTimeDecay(initial, start + 60_000);
  assert.equal(afterOneMin.fullness, 96);

  // Setelah 25 menit penuh menjadi 0%
  const after25Min = applyTimeDecay(initial, start + 25 * 60_000);
  assert.equal(after25Min.fullness, 0);

  // Tidak pernah minus
  const afterHuge = applyTimeDecay(initial, start + 500 * DECAY_INTERVAL_MS);
  assert.equal(afterHuge.fullness, 0);
});

test('feedCat langsung mengisi penuh ke 100% dan memberlakukan jeda beberapa detik', () => {
  const now = 1_700_000_000_000;
  const hungry = { ...createDefaultCatState(now), fullness: 18, lastFedAt: 0 };

  const first = feedCat(hungry, now);
  assert.equal(first.fed, true);
  assert.equal(first.state.fullness, 100);

  const tooSoon = feedCat(first.state, now + 1000);
  assert.equal(tooSoon.fed, false);
  assert.equal(getFeedCooldownRemaining(first.state, now + 1000), FEED_COOLDOWN_MS - 1000);

  const afterCooldown = feedCat(first.state, now + FEED_COOLDOWN_MS + 10);
  assert.equal(afterCooldown.fed, true);
  assert.equal(afterCooldown.state.fullness, 100);
});

test('pickNextIdleAction dan getNextIdleDelay menghasilkan variasi acak valid', () => {
  const next = pickNextIdleAction('blink', 0);
  assert.notEqual(next, 'blink');
  const dMin = getNextIdleDelay(0);
  const dMax = getNextIdleDelay(1);
  assert.equal(dMin, IDLE_MIN_MS);
  assert.equal(dMax, IDLE_MAX_MS);
});

test('deriveCatMood menampilkan sedih saat lapar dan mengutamakan petting/aktivitas', () => {
  assert.equal(deriveCatMood({ fullness: 20 }, 'idle'), 'sad');
  assert.equal(deriveCatMood({ fullness: 85 }, 'idle'), 'content');
  assert.equal(deriveCatMood({ fullness: 10 }, 'petting'), 'happy');
  assert.equal(deriveCatMood({ fullness: 10 }, 'eating'), 'eating');
  assert.equal(deriveCatMood({ fullness: 10 }, 'working'), 'working');
  assert.equal(deriveCatMood({ fullness: 50 }, 'done'), 'cheering');
});

test('hydrateCatState menangani data rusak dari localStorage dengan aman', () => {
  const now = 1_700_000_000_000;
  const fallback = hydrateCatState(null, now);
  assert.equal(fallback.name, 'Mochi');
  const recovered = hydrateCatState({ name: '  Oyen ', coat: 'tabby', fullness: 150, lastUpdated: now }, now);
  assert.equal(recovered.name, 'Oyen');
  assert.equal(recovered.coat, 'tabby');
  assert.equal(recovered.fullness, 100);
});
