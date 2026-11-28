// App-level settings. The VO2max correction settings are the first group;
// the same module is used by the modal and by the import/focus paths.

const STORAGE_KEY = 'overlay-settings-v1';

export const DEFAULT_SETTINGS = Object.freeze({
  vo2max: Object.freeze({
    model: 'daniels-gilbert',
    useElevationCorrection: true,
    positiveElevation: 2,
    negativeElevation: -1,
    correctionFactor: 1,
  }),
});

function finiteNumber(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    return fallback;
  }
  return number;
}

export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const vo2max = source.vo2max && typeof source.vo2max === 'object'
    ? source.vo2max : {};
  return {
    vo2max: {
      model: 'daniels-gilbert',
      useElevationCorrection: vo2max.useElevationCorrection !== false,
      positiveElevation: finiteNumber(
        vo2max.positiveElevation,
        DEFAULT_SETTINGS.vo2max.positiveElevation,
        -20,
        20,
      ),
      negativeElevation: finiteNumber(
        vo2max.negativeElevation,
        DEFAULT_SETTINGS.vo2max.negativeElevation,
        -20,
        20,
      ),
      correctionFactor: finiteNumber(
        vo2max.correctionFactor,
        DEFAULT_SETTINGS.vo2max.correctionFactor,
        0.5,
        2,
      ),
    },
  };
}

export function vo2maxOptions(settings) {
  const vo2max = normalizeSettings(settings).vo2max;
  return {
    useElevationCorrection: vo2max.useElevationCorrection,
    positiveCorrection: vo2max.positiveElevation,
    negativeCorrection: vo2max.negativeElevation,
    correctionFactor: vo2max.correctionFactor,
  };
}

function readLocalSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

async function readServerSettings() {
  if (typeof location === 'undefined'
    || (location.protocol !== 'http:' && location.protocol !== 'https:')) {
    return null;
  }
  try {
    const response = await fetch('api/settings', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.settings ? normalizeSettings(payload.settings) : null;
  } catch {
    return null;
  }
}

export async function loadSettings() {
  const server = await readServerSettings();
  if (server) return { settings: server, server: true };
  return {
    settings: readLocalSettings() || normalizeSettings(DEFAULT_SETTINGS),
    server: false,
  };
}

export async function persistSettings(settings, { server = false } = {}) {
  const normalized = normalizeSettings(settings);
  if (server) {
    const response = await fetch('api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: normalized }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || `Settings API error (${response.status})`);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // The server copy is authoritative in served mode.
    }
    return { settings: normalized, server: true };
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return { settings: normalized, server: false };
}
