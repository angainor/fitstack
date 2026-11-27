// Saved comparisons are server-only; the controls are hidden in file mode.

function apiUrl(path) {
  return new URL(path, document.baseURI).toString();
}

async function request(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Comparison API error (${response.status})`);
  }
  return payload;
}

export async function fetchComparisons() {
  const payload = await request('api/comparisons');
  return Array.isArray(payload.comparisons) ? payload.comparisons : [];
}

export async function fetchComparison(slug) {
  const payload = await request(`api/comparisons/${encodeURIComponent(slug)}`);
  return payload.comparison;
}

export async function saveComparison(name, state) {
  const payload = await request('api/comparisons', {
    method: 'POST',
    body: JSON.stringify({ name, state }),
  });
  return payload.comparison;
}

export async function lookupActivityFiles(files) {
  if (!files.length) return [];
  const payload = await request('api/activity-cache/lookup', {
    method: 'POST',
    body: JSON.stringify({ files }),
  });
  return Array.isArray(payload.files) ? payload.files : [];
}

export async function deleteComparison(slug) {
  await request(`api/comparisons/${encodeURIComponent(slug)}`, { method: 'DELETE' });
}

export async function cacheActivityFile(fileName, buffer) {
  const response = await fetch(apiUrl('api/activity-cache'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(fileName),
    },
    body: buffer,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Activity cache error (${response.status})`);
  }
  return payload.file;
}

export async function fetchActivityFile(fileId) {
  const response = await fetch(apiUrl(`api/activity-cache/${encodeURIComponent(fileId)}`));
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `Activity cache error (${response.status})`);
  }
  return response.arrayBuffer();
}
