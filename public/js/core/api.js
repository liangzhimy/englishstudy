export const aiStatus = {
  online: false,
  llmModel: 'gpt-6-sol',
  imageModel: 'gpt-image-2.5',
  busyMsg: '',
  syncing: false,
  lastSyncedAt: null,
  generatingImages: {}
};

export function apiUrl(path, apiBase = '') {
  const base = (apiBase || '').replace(/\/+$/, '');
  return base ? `${base}${path}` : path;
}

export async function apiGet(endpoint, apiBase = '') {
  const res = await fetch(apiUrl(endpoint, apiBase));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function apiPost(endpoint, payload, apiBase = '') {
  const res = await fetch(apiUrl(endpoint, apiBase), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function checkBackendHealth(apiBase = '') {
  try {
    const d = await apiGet('/api/health', apiBase);
    aiStatus.online = Boolean(d.ok && d.llmReady);
    if (d.llmModel) aiStatus.llmModel = d.llmModel;
    if (d.imageModel) aiStatus.imageModel = d.imageModel;
    return d;
  } catch {
    aiStatus.online = false;
    return null;
  }
}

export async function fetchCachedImagesList(apiBase = '') {
  try {
    return await apiGet('/api/images', apiBase);
  } catch {
    return { images: [] };
  }
}

export async function syncStateToServer(statePayload, apiBase = '') {
  aiStatus.syncing = true;
  try {
    const res = await apiPost('/api/sync/state', { state: statePayload }, apiBase);
    aiStatus.lastSyncedAt = Date.now();
    return res;
  } finally {
    aiStatus.syncing = false;
  }
}

export async function loadStateFromServer(apiBase = '') {
  try {
    return await apiGet('/api/sync/state', apiBase);
  } catch {
    return null;
  }
}

export async function translatePassage(payload, apiBase = '') {
  return apiPost('/api/ai/translate-passage', payload, apiBase);
}

export async function roleplayChat(payload, apiBase = '') {
  return apiPost('/api/ai/roleplay-chat', payload, apiBase);
}

export async function generateStoryRadio(payload, apiBase = '') {
  return apiPost('/api/ai/story-radio', payload, apiBase);
}

export async function fetchPreparedFeed(apiBase = '') {
  try {
    return await apiGet('/api/feed/prepared', apiBase);
  } catch {
    return null;
  }
}

export async function requestFeedPrep(payload, apiBase = '') {
  return apiPost('/api/feed/prepare', payload, apiBase);
}

export async function saveDailyPrepPlan(payload, apiBase = '') {
  return apiPost('/api/feed/daily-plan', payload, apiBase);
}

