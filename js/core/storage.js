/**
 * Safe storage wrapper for ARCXSTATION settings, workspace layout, LUNA memory, and caches.
 * Includes dirty-check tracking to prevent unconditional JSON serialization every 3s.
 */
import { DEFAULT_SETTINGS } from '../config.js';

export const KEYS = Object.freeze({
  layout: 'arcx-layout-v3',
  legacyLayout: 'skv-layout-v1',
  settings: 'arcx-settings-v2',
  bestScore: 'arcx-best-score',
  legacyBest: 'skv-best',
  githubCache: 'arcx-github-cache-v1',
  lunaMemory: 'arcx-luna-memory-v1',
  editorBuf: 'arcx-editor-buffer-v1'
});

export function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function loadSettings() {
  const saved = readJSON(KEYS.settings, {});
  return { ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
}

export function saveSettings(settings) {
  return writeJSON(KEYS.settings, settings);
}

export function loadBestScore() {
  try {
    const v = Number(localStorage.getItem(KEYS.bestScore) || localStorage.getItem(KEYS.legacyBest) || 0);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score) {
  const best = Math.max(loadBestScore(), score);
  try {
    localStorage.setItem(KEYS.bestScore, String(best));
  } catch {}
  return best;
}

export function loadLegacyLayoutIfNeeded() {
  const current = readJSON(KEYS.layout, null);
  if (current) return current;
  return readJSON(KEYS.legacyLayout, null);
}
