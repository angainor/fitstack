import { collectImportPayload } from './workout-store.js';
import {
  deleteWorkoutTemplate,
  exportWorkoutData,
  fetchWorkoutTemplates,
  getWorkoutStoreKind,
  importWorkoutData,
  saveWorkoutTemplate,
} from './workout-api.js';

const TYPE_OPTIONS = [
  ['warmup', 'Warmup'],
  ['work', 'Work'],
  ['recovery', 'Recovery'],
  ['cooldown', 'Cooldown'],
  ['rest', 'Rest'],
];

const DEFAULT_REPEAT = 8;
const DEFAULT_REPEAT_INTERVALS = [
  { type: 'work', duration: 300 },
  { type: 'recovery', duration: 120 },
];

const FACADE_STORE = {
  kind: 'auto',
  listTemplates: fetchWorkoutTemplates,
  saveTemplate: saveWorkoutTemplate,
  deleteTemplate: deleteWorkoutTemplate,
  exportData: exportWorkoutData,
  importData: importWorkoutData,
};

const mounted = new WeakMap();

function pad(value) {
  return String(Math.floor(Math.abs(value))).padStart(2, '0');
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${minutes}:${pad(secs)}`;
}

function parseDuration(value) {
  const text = String(value).trim();
  if (!text) return NaN;
  const parts = text.split(':');
  const numbers = parts.map(Number);
  if (numbers.some((number) => !Number.isFinite(number) || number < 0)) return NaN;
  let seconds = NaN;
  if (parts.length === 1) seconds = numbers[0];
  else if (parts.length === 2) seconds = numbers[0] * 60 + numbers[1];
  else if (parts.length === 3) seconds = numbers[0] * 3600 + numbers[1] * 60 + numbers[2];
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : NaN;
}

function formatDistanceValue(meters) {
  const total = Math.round(Number(meters) || 0);
  if (total >= 1000) {
    return `${Number((total / 1000).toFixed(2))} km`;
  }
  return `${total} m`;
}

function parseDistanceValue(value) {
  const text = String(value).trim().toLowerCase();
  if (!text) return NaN;
  const kmMatch = text.match(/^([0-9]+(?:\.[0-9]+)?)\s*km$/);
  if (kmMatch) return Math.round(Number(kmMatch[1]) * 1000);
  const mMatch = text.match(/^([0-9]+(?:\.[0-9]+)?)\s*m$/);
  if (mMatch) return Math.round(Number(mMatch[1]));
  const number = Number(text);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : NaN;
}

function downloadJson(payload, filename) {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('File downloads are not available in this browser');
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function initWorkoutEditor({ root = document, store = FACADE_STORE } = {}) {
  const scope = root || document;
  if (mounted.has(scope)) return mounted.get(scope);

  const els = {
    list: scope.querySelector('#template-list'),
    apiNote: scope.querySelector('#api-note'),
    storageNote: scope.querySelector('#workout-storage-note'),
    form: scope.querySelector('#template-form'),
    name: scope.querySelector('#template-name'),
    rows: scope.querySelector('#interval-rows'),
    add: scope.querySelector('#add-interval'),
    addRepeat: scope.querySelector('#add-repeat'),
    remove: scope.querySelector('#delete-template'),
    newTemplate: scope.querySelector('#new-template'),
    exportBtn: scope.querySelector('#export-workouts'),
    importBtn: scope.querySelector('#import-workouts'),
    importFile: scope.querySelector('#import-workouts-file'),
    status: scope.querySelector('#editor-status'),
  };
  if (!els.list || !els.form || !els.rows) return null;

  const state = {
    templates: [],
    current: null,
    backendKind: store.kind || 'auto',
  };

  function setStatus(message, kind = '') {
    els.status.textContent = message;
    els.status.classList.toggle('is-error', kind === 'error');
    els.status.classList.toggle('is-ok', kind === 'ok');
  }

  function setStorageNote(message, kind = '') {
    const note = els.storageNote || els.apiNote;
    if (!note) return;
    note.textContent = message;
    note.classList.toggle('is-error', kind === 'error');
  }

  async function refreshStorageNote() {
    try {
      state.backendKind = store.kind && store.kind !== 'auto'
        ? store.kind
        : await getWorkoutStoreKind();
    } catch {
      state.backendKind = 'local';
    }
    setStorageNote(state.backendKind === 'server'
      ? 'Saved under workouts/ on the local server.'
      : 'Saved in this browser profile — export to back up or share.');
  }

  function directChildren(container, className) {
    return [...container.children].filter((child) => child.classList.contains(className));
  }

  function refreshRemoveButtons(container = els.rows) {
    const entries = [...container.children].filter((child) => (
      child.classList.contains('interval-row') || child.classList.contains('repeat-group')
    ));
    directChildren(container, 'interval-row').forEach((row) => {
      const button = row.querySelector('.interval-remove');
      if (button) button.disabled = entries.length <= 1;
    });
  }

  function measureOf(entry) {
    return Number.isFinite(Number(entry?.distance)) && Number(entry.distance) > 0
      ? 'distance'
      : 'time';
  }

  function addIntervalRow(entry = { type: 'work', duration: 300 }, target = els.rows) {
    const row = document.createElement('div');
    row.className = 'interval-row';

    const type = entry?.type || 'work';
    const measure = measureOf(entry);
    const initialValue = measure === 'distance' ? entry.distance : entry.duration;

    const typeSelect = document.createElement('select');
    typeSelect.className = 'interval-type';
    typeSelect.setAttribute('aria-label', 'Interval type');
    TYPE_OPTIONS.forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = value === type;
      typeSelect.append(option);
    });

    const measureSelect = document.createElement('select');
    measureSelect.className = 'interval-measure';
    measureSelect.setAttribute('aria-label', 'Interval measure');
    [['time', 'Time'], ['distance', 'Distance']].forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = value === measure;
      measureSelect.append(option);
    });

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'interval-value';
    if (measure === 'distance') {
      input.value = formatDistanceValue(initialValue || 1000);
      input.placeholder = '1.00 km';
      input.setAttribute('aria-label', 'Interval distance');
    } else {
      input.value = formatDuration(initialValue || 300);
      input.placeholder = '10:00';
      input.setAttribute('aria-label', 'Interval duration');
    }
    measureSelect.addEventListener('change', () => {
      const next = measureSelect.value;
      input.value = next === 'distance' ? '1.00 km' : '5:00';
      input.placeholder = next === 'distance' ? '1.00 km' : '10:00';
      input.setAttribute('aria-label', next === 'distance' ? 'Interval distance' : 'Interval duration');
      input.focus();
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'interval-remove';
    remove.textContent = '×';
    remove.title = 'Remove interval';
    remove.setAttribute('aria-label', 'Remove interval');
    remove.addEventListener('click', () => {
      const siblings = [...target.children].filter((child) => (
        child.classList.contains('interval-row') || child.classList.contains('repeat-group')
      ));
      if (siblings.length <= 1) return;
      row.remove();
      refreshRemoveButtons(target);
      if (target === els.rows && !els.rows.children.length) {
        addIntervalRow({ type: 'work', duration: 300 });
      }
    });

    row.append(typeSelect, measureSelect, input, remove);
    target.append(row);
    refreshRemoveButtons(target);
    return row;
  }

  function addRepeatGroup(repeat = DEFAULT_REPEAT, intervals = DEFAULT_REPEAT_INTERVALS) {
    const group = document.createElement('div');
    group.className = 'repeat-group';

    const head = document.createElement('div');
    head.className = 'repeat-head';

    const label = document.createElement('span');
    label.textContent = 'Repeat';
    const count = document.createElement('input');
    count.type = 'number';
    count.className = 'repeat-count';
    count.min = '1';
    count.max = '99';
    count.step = '1';
    count.value = String(Number.isFinite(Number(repeat)) && Number(repeat) > 0 ? repeat : DEFAULT_REPEAT);
    count.setAttribute('aria-label', 'Repeat count');
    const times = document.createElement('span');
    times.textContent = 'times';

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-sm repeat-add';
    add.textContent = 'Add interval';
    add.addEventListener('click', () => {
      const row = addIntervalRow({ type: 'work', duration: 300 }, rows);
      row.querySelector('.interval-value')?.focus();
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'repeat-remove';
    remove.textContent = 'Remove group';
    remove.addEventListener('click', () => {
      group.remove();
      refreshRemoveButtons(els.rows);
      if (!els.rows.children.length) addIntervalRow({ type: 'work', duration: 300 });
    });

    const rows = document.createElement('div');
    rows.className = 'repeat-rows';
    const entries = Array.isArray(intervals) && intervals.length
      ? intervals
      : DEFAULT_REPEAT_INTERVALS;
    entries.forEach((entry) => addIntervalRow(entry, rows));

    head.append(label, count, times, add, remove);
    group.append(head, rows);
    els.rows.append(group);
    refreshRemoveButtons(els.rows);
    return group;
  }

  function renderIntervals(intervals) {
    els.rows.replaceChildren();
    const entries = Array.isArray(intervals) && intervals.length
      ? intervals
      : [{ type: 'work', duration: 300 }];
    entries.forEach((entry) => {
      if (entry?.type === 'repeat') {
        addRepeatGroup(entry.repeat, entry.intervals);
      } else {
        addIntervalRow(entry || { type: 'work', duration: 300 });
      }
    });
    if (!els.rows.children.length) addIntervalRow({ type: 'work', duration: 300 });
    refreshRemoveButtons(els.rows);
  }

  function templateStats(entries) {
    let count = 0;
    let duration = 0;
    let distance = 0;
    for (const entry of entries || []) {
      if (entry?.type === 'repeat') {
        const repeat = Math.max(0, Number(entry.repeat) || 0);
        const nested = templateStats(entry.intervals);
        count += repeat * nested.count;
        duration += repeat * nested.duration;
        distance += repeat * nested.distance;
      } else {
        count += 1;
        if (Number.isFinite(Number(entry?.distance)) && Number(entry.distance) > 0) {
          distance += Number(entry.distance);
        } else {
          duration += Math.max(0, Number(entry?.duration) || 0);
        }
      }
    }
    return { count, duration, distance };
  }

  function renderList() {
    els.list.replaceChildren();
    if (!state.templates.length) {
      const empty = document.createElement('li');
      empty.className = 'muted small';
      empty.textContent = 'No workouts saved yet.';
      els.list.append(empty);
      return;
    }
    state.templates.forEach((template) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'template-button';
      if (state.current?.slug === template.slug) button.classList.add('is-active');
      const name = document.createElement('div');
      name.textContent = template.name;
      const meta = document.createElement('small');
      const stats = templateStats(template.intervals);
      const parts = [];
      if (stats.duration > 0) parts.push(formatDuration(stats.duration));
      if (stats.distance > 0) parts.push(formatDistanceValue(stats.distance));
      meta.textContent = `${stats.count} intervals${parts.length ? ` · ${parts.join(' + ')}` : ''}`;
      button.append(name, meta);
      button.addEventListener('click', () => selectTemplate(template));
      item.append(button);
      els.list.append(item);
    });
  }

  function selectTemplate(template) {
    state.current = template;
    els.name.value = template.name;
    renderIntervals(template.intervals);
    els.remove.disabled = false;
    renderList();
    setStatus('');
  }

  function newTemplate() {
    state.current = null;
    els.name.value = '';
    renderIntervals([{ type: 'work', duration: 300 }]);
    els.remove.disabled = true;
    renderList();
    setStatus('');
    els.name.focus();
  }

  function readEntries(container) {
    const entries = [];
    for (const child of [...container.children]) {
      if (child.classList.contains('interval-row')) {
        const type = child.querySelector('.interval-type')?.value;
        const measure = child.querySelector('.interval-measure')?.value || 'time';
        const raw = child.querySelector('.interval-value')?.value;
        if (measure === 'distance') {
          const distance = parseDistanceValue(raw);
          if (!Number.isFinite(distance)) {
            throw new Error('Every distance interval needs a distance like 1.0 km or 400 m');
          }
          entries.push({ type, distance });
        } else {
          const duration = parseDuration(raw);
          if (!Number.isFinite(duration)) {
            throw new Error('Every time interval needs a duration like 10:00 or seconds');
          }
          entries.push({ type, duration });
        }
      } else if (child.classList.contains('repeat-group')) {
        const repeat = Number(child.querySelector('.repeat-count')?.value);
        if (!Number.isInteger(repeat) || repeat < 1 || repeat > 99) {
          throw new Error('Repeat count must be between 1 and 99');
        }
        const nested = readEntries(child.querySelector('.repeat-rows'));
        if (!nested.length) throw new Error('A repeat group needs at least one interval');
        entries.push({ type: 'repeat', repeat, intervals: nested });
      }
    }
    return entries;
  }

  function readForm() {
    const name = els.name.value.trim();
    if (!name) throw new Error('Workout name is required');
    const intervals = readEntries(els.rows);
    if (!intervals.length) throw new Error('Add at least one interval');
    return { name, intervals };
  }

  async function loadTemplates(preferredSlug = null) {
    try {
      state.templates = await store.listTemplates();
      await refreshStorageNote();
      renderList();
      const selected = state.templates.find((entry) => entry.slug === preferredSlug)
        || state.templates.find((entry) => entry.slug === state.current?.slug)
        || state.templates[0];
      if (selected) selectTemplate(selected);
      else newTemplate();
    } catch (error) {
      state.templates = [];
      renderList();
      setStorageNote(`Workout storage unavailable: ${error.message}`, 'error');
      if (!state.current) newTemplate();
      setStatus(error.message, 'error');
    }
  }

  els.add.addEventListener('click', () => {
    const row = addIntervalRow({ type: 'work', duration: 300 });
    row.querySelector('.interval-value')?.focus();
  });

  els.addRepeat.addEventListener('click', () => {
    const group = addRepeatGroup(DEFAULT_REPEAT, DEFAULT_REPEAT_INTERVALS);
    group.querySelector('.repeat-count')?.focus();
    group.scrollIntoView({ block: 'nearest' });
  });

  els.newTemplate.addEventListener('click', newTemplate);

  els.exportBtn?.addEventListener('click', async () => {
    try {
      const data = await store.exportData();
      downloadJson(data, 'overlay-workouts.json');
      setStatus(`Exported ${data.workouts.length} workouts.`, 'ok');
    } catch (error) {
      setStatus(error.message, 'error');
    }
  });

  els.importBtn?.addEventListener('click', () => els.importFile?.click());

  els.importFile?.addEventListener('change', async () => {
    const files = [...(els.importFile.files || [])];
    els.importFile.value = '';
    if (!files.length) return;
    try {
      const workouts = [];
      const attachments = {};
      for (const file of files) {
        const parsed = JSON.parse(await file.text());
        const collected = collectImportPayload(parsed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          && !Array.isArray(parsed.workouts) && typeof parsed.name === 'string'
          && Array.isArray(parsed.intervals) && !parsed.slug) {
          collected.workouts[0].slug = file.name.replace(/\.json$/i, '');
        }
        workouts.push(...collected.workouts);
        Object.assign(attachments, collected.attachments);
      }
      const result = await store.importData({ workouts, attachments });
      await loadTemplates();
      setStatus(`Imported ${result.imported} workouts; ${result.workouts} saved.`, 'ok');
    } catch (error) {
      setStatus(error.message, 'error');
    }
  });

  els.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const payload = readForm();
      const saved = await store.saveTemplate({
        ...(state.current ? { slug: state.current.slug } : {}),
        ...payload,
      });
      state.current = saved;
      await loadTemplates(saved.slug);
      setStatus(state.backendKind === 'server'
        ? `Saved “${saved.name}” to workouts/.`
        : `Saved “${saved.name}” in this browser.`, 'ok');
    } catch (error) {
      setStatus(error.message, 'error');
    }
  });

  els.remove.addEventListener('click', async () => {
    if (!state.current) return;
    if (!window.confirm(`Delete “${state.current.name}”?`)) return;
    try {
      await store.deleteTemplate(state.current.slug);
      const name = state.current.name;
      state.current = null;
      await loadTemplates();
      setStatus(`Deleted “${name}”.`, 'ok');
    } catch (error) {
      setStatus(error.message, 'error');
    }
  });

  if (scope === document) document.body.dataset.editorReady = '1';
  loadTemplates();

  const handle = { reload: loadTemplates, els, state };
  mounted.set(scope, handle);
  return handle;
}
