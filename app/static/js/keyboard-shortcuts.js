const STORAGE_KEY = 'audiosplit-keyboard-shortcuts';
const VOLUME_TARGETS_STORAGE_KEY = 'audiosplit-keyboard-shortcut-targets';
const RESERVED_CODES = new Set(['Escape', 'Tab', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'Fn']);

export const SHORTCUT_DEFAULTS = Object.freeze({
  playPause: 'Space',
  seekBack10: 'ArrowLeft',
  seekForward10: 'ArrowRight',
  seekBack30: 'Shift+ArrowLeft',
  seekForward30: 'Shift+ArrowRight',
  goToStart: 'Home',
  goToEnd: 'End',
  vocalCut: 'KeyR',
  vocalRestore: 'KeyV',
});

const VOLUME_TARGET_RANGES = Object.freeze({
  vocalCut: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  vocalRestore: Object.freeze({ min: 100, max: 200, defaultValue: 200 }),
});

const isValidBinding = value => typeof value === 'string' && /^(Shift\+)?[A-Za-z][A-Za-z0-9]*$/.test(value);
function readBindings() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { /* Use defaults if browser storage is unavailable or corrupt. */ }
  const bindings = Object.fromEntries(Object.entries(SHORTCUT_DEFAULTS).map(([action, fallback]) => [
    action,
    isValidBinding(stored?.[action]) ? stored[action] : fallback,
  ]));
  const usedBindings = Object.entries(bindings)
    .filter(([action]) => action !== 'vocalRestore')
    .map(([, binding]) => binding);
  if (!isValidBinding(stored?.vocalRestore) && usedBindings.includes('KeyV')) {
    bindings.vocalRestore = ['Shift+KeyV', 'Shift+KeyB', 'Shift+KeyN', 'Shift+KeyM']
      .find(binding => !usedBindings.includes(binding)) || SHORTCUT_DEFAULTS.vocalRestore;
  }
  return new Set(Object.values(bindings)).size === Object.keys(SHORTCUT_DEFAULTS).length
    ? bindings
    : { ...SHORTCUT_DEFAULTS };
}

let bindings = readBindings();

function readVolumeTargets() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(VOLUME_TARGETS_STORAGE_KEY) || '{}'); } catch { /* Use defaults if browser storage is unavailable or corrupt. */ }
  return Object.fromEntries(Object.entries(VOLUME_TARGET_RANGES).map(([action, range]) => {
    const value = typeof stored?.[action] === 'number' ? stored[action] : Number.NaN;
    return [action, Number.isFinite(value) ? Math.max(range.min, Math.min(range.max, Math.round(value))) : range.defaultValue];
  }));
}

let volumeTargets = readVolumeTargets();

function persistBindings() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings)); } catch { /* Keep bindings for this page session if storage is unavailable. */ }
  window.dispatchEvent(new CustomEvent('audiosplit:shortcuts-updated', { detail: getShortcutBindings() }));
}

function persistVolumeTargets() {
  try { localStorage.setItem(VOLUME_TARGETS_STORAGE_KEY, JSON.stringify(volumeTargets)); } catch { /* Keep targets for this page session if storage is unavailable. */ }
}

export function getShortcutBindings() { return { ...bindings }; }
export function getShortcutVolumeTargets() { return { ...volumeTargets }; }

export function setShortcutVolumeTarget(action, value) {
  const range = Object.hasOwn(VOLUME_TARGET_RANGES, action) ? VOLUME_TARGET_RANGES[action] : null;
  const numericValue = Number(value);
  if (!range || !Number.isFinite(numericValue)) return false;
  volumeTargets = {
    ...volumeTargets,
    [action]: Math.max(range.min, Math.min(range.max, Math.round(numericValue))),
  };
  persistVolumeTargets();
  return true;
}

export function shortcutFromEvent(event) {
  if (!event.code || RESERVED_CODES.has(event.code) || event.ctrlKey || event.altKey || event.metaKey) return null;
  return `${event.shiftKey ? 'Shift+' : ''}${event.code}`;
}

export function getShortcutAction(event) {
  const binding = shortcutFromEvent(event);
  if (!binding) return null;
  return Object.keys(bindings).find(action => bindings[action] === binding) || null;
}

export function assignShortcut(action, binding) {
  if (!Object.hasOwn(SHORTCUT_DEFAULTS, action) || !isValidBinding(binding)) return { ok: false, reason: 'invalid' };
  const conflict = Object.keys(bindings).find(other => other !== action && bindings[other] === binding);
  if (conflict) return { ok: false, reason: 'duplicate', conflict };
  bindings = { ...bindings, [action]: binding };
  persistBindings();
  return { ok: true };
}

export function resetShortcuts() {
  bindings = { ...SHORTCUT_DEFAULTS };
  volumeTargets = Object.fromEntries(Object.entries(VOLUME_TARGET_RANGES).map(([action, range]) => [action, range.defaultValue]));
  persistBindings();
  persistVolumeTargets();
  return getShortcutBindings();
}

export function formatShortcut(binding, language = 'fr') {
  if (!binding) return '';
  const [modifier, code] = binding.startsWith('Shift+') ? ['Shift', binding.slice(6)] : ['', binding];
  const names = {
    Space: language === 'en' ? 'Space' : 'Espace',
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Home: language === 'en' ? 'Home' : 'Début',
    End: language === 'en' ? 'End' : 'Fin',
    Enter: language === 'en' ? 'Enter' : 'Entrée',
    Escape: 'Esc', Tab: 'Tab', Backspace: language === 'en' ? 'Backspace' : 'Retour',
    Delete: language === 'en' ? 'Delete' : 'Suppr',
  };
  let label = names[code];
  if (!label && /^Key[A-Z]$/.test(code)) label = code.slice(3);
  if (!label && /^Digit\d$/.test(code)) label = code.slice(5);
  if (!label && /^Numpad\d$/.test(code)) label = `Num ${code.slice(6)}`;
  if (!label) label = code;
  return modifier ? `${language === 'en' ? 'Shift' : 'Maj'} + ${label}` : label;
}
