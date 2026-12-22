const DEFAULT_CONFIG = {
  endpointUrl: 'http://127.0.0.1:47621/usage',
  accountName: 'Cuenta predeterminada de Gemini',
  metric: 'requests', // 'requests' | 'tokens'
  fiveHourBudgetRequests: 50,
  sevenDayBudgetRequests: 400,
  fiveHourBudgetTokens: 250000,
  sevenDayBudgetTokens: 4500000,
  autoSync: true,
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

async function getState() {
  const stored = await chrome.storage.local.get([
    'config',
    'events',
    'officialUsage',
    'lastSyncAt',
    'lastSyncStatus',
  ]);
  const config = { ...DEFAULT_CONFIG, ...(stored.config || {}) };
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  const events = Array.isArray(stored.events)
    ? stored.events.filter((e) => e && new Date(e.timestamp).getTime() >= cutoff)
    : [];
  return {
    config,
    events,
    officialUsage: stored.officialUsage || null,
    lastSyncAt: stored.lastSyncAt || null,
    lastSyncStatus: stored.lastSyncStatus || 'Sin sincronizar todavía',
  };
}

function buildPayload(config, events, officialUsage) {
  const payload = {
    accountName: config.accountName,
    metric: config.metric,
    fiveHourBudgetRequests: Number(config.fiveHourBudgetRequests) || 50,
    sevenDayBudgetRequests: Number(config.sevenDayBudgetRequests) || 400,
    fiveHourBudgetTokens: Number(config.fiveHourBudgetTokens) || 250000,
    sevenDayBudgetTokens: Number(config.sevenDayBudgetTokens) || 4500000,
    events,
  };

  if (
    officialUsage &&
    (typeof officialUsage.fiveHourPercent === 'number' ||
      typeof officialUsage.sevenDayPercent === 'number')
  ) {
    payload.source = 'gemini-usage-page';
    payload.plan = officialUsage.plan || null;
    if (typeof officialUsage.fiveHourPercent === 'number') {
      payload.fiveHourPercent = officialUsage.fiveHourPercent;
    }
    if (typeof officialUsage.fiveHourUsedPercent === 'number') {
      payload.fiveHourUsedPercent = officialUsage.fiveHourUsedPercent;
    }
    if (typeof officialUsage.sevenDayPercent === 'number') {
      payload.sevenDayPercent = officialUsage.sevenDayPercent;
    }
    if (typeof officialUsage.sevenDayUsedPercent === 'number') {
      payload.sevenDayUsedPercent = officialUsage.sevenDayUsedPercent;
    }
    if (officialUsage.fiveHourResetText) {
      payload.fiveHourResetText = officialUsage.fiveHourResetText;
    }
    if (officialUsage.sevenDayResetText) {
      payload.sevenDayResetText = officialUsage.sevenDayResetText;
    }
    if (officialUsage.fetchedAt) {
      payload.officialFetchedAt = officialUsage.fetchedAt;
    }
  }

  return payload;
}

async function syncToWidget() {
  const { config, events, officialUsage } = await getState();
  const url = String(config.endpointUrl || DEFAULT_CONFIG.endpointUrl).trim();

  // Strictly permit localhost/127.0.0.1 HTTP bridge
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/.test(url)) {
    const status = 'URL bloqueada (solo 127.0.0.1 o localhost)';
    await chrome.storage.local.set({ lastSyncStatus: status });
    return { ok: false, status };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(config, events, officialUsage)),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const lastSyncAt = new Date().toISOString();
    const status = officialUsage
      ? 'Sincronizado (datos oficiales de Gemini)'
      : 'Sincronizado con el widget';
    await chrome.storage.local.set({ lastSyncAt, lastSyncStatus: status });
    return { ok: true, status, lastSyncAt };
  } catch (err) {
    const status = 'Widget apagado o inalcanzable';
    await chrome.storage.local.set({ lastSyncStatus: status });
    return { ok: false, status, error: String(err) };
  }
}

async function appendEvent(event) {
  const { config, events } = await getState();
  const nextEvents = [...events, event].slice(-2000);
  await chrome.storage.local.set({ events: nextEvents });
  if (config.autoSync) {
    await syncToWidget();
  }
  return nextEvents;
}

async function saveOfficialUsage(snapshot) {
  const { officialUsage: prev, config } = await getState();
  const merged = {
    source: 'gemini-usage-page',
    plan: snapshot.plan || (prev && prev.plan) || null,
    fiveHourPercent:
      typeof snapshot.fiveHourPercent === 'number'
        ? snapshot.fiveHourPercent
        : prev && typeof prev.fiveHourPercent === 'number'
          ? prev.fiveHourPercent
          : null,
    fiveHourUsedPercent:
      typeof snapshot.fiveHourUsedPercent === 'number'
        ? snapshot.fiveHourUsedPercent
        : prev && typeof prev.fiveHourUsedPercent === 'number'
          ? prev.fiveHourUsedPercent
          : null,
    fiveHourResetText:
      snapshot.fiveHourResetText || (prev && prev.fiveHourResetText) || null,
    sevenDayPercent:
      typeof snapshot.sevenDayPercent === 'number'
        ? snapshot.sevenDayPercent
        : prev && typeof prev.sevenDayPercent === 'number'
          ? prev.sevenDayPercent
          : null,
    sevenDayUsedPercent:
      typeof snapshot.sevenDayUsedPercent === 'number'
        ? snapshot.sevenDayUsedPercent
        : prev && typeof prev.sevenDayUsedPercent === 'number'
          ? prev.sevenDayUsedPercent
          : null,
    sevenDayResetText:
      snapshot.sevenDayResetText || (prev && prev.sevenDayResetText) || null,
    fetchedAt: snapshot.fetchedAt || new Date().toISOString(),
  };

  await chrome.storage.local.set({ officialUsage: merged });
  if (config.autoSync) {
    return syncToWidget();
  }
  return { ok: true, status: 'Lectura oficial guardada', officialUsage: merged };
}

const AUTO_REFRESH_URL = 'https://gemini.google.com/usage';
let pendingRefreshTabId = null;

async function refreshOfficialUsageInBackground() {
  const { config } = await getState();
  if (!config.autoSync) return;
  if (pendingRefreshTabId !== null) return;

  try {
    const tab = await chrome.tabs.create({ url: AUTO_REFRESH_URL, active: false });
    if (!tab || typeof tab.id !== 'number') return;
    pendingRefreshTabId = tab.id;

    setTimeout(() => {
      if (pendingRefreshTabId === tab.id) {
        pendingRefreshTabId = null;
        chrome.tabs.remove(tab.id).catch(() => {});
      }
    }, 20000);
  } catch {
    pendingRefreshTabId = null;
  }
}

function ensureAlarm() {
  chrome.alarms.create('periodicSync', { periodInMinutes: 1 });
  chrome.alarms.create('autoRefreshOfficialUsage', { periodInMinutes: 10 });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  setTimeout(() => void refreshOfficialUsageInBackground(), 5000);
});
chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  setTimeout(() => void refreshOfficialUsageInBackground(), 5000);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'periodicSync') {
    void syncToWidget();
  } else if (alarm.name === 'autoRefreshOfficialUsage') {
    void refreshOfficialUsageInBackground();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'OFFICIAL_USAGE' && message.snapshot) {
    if (sender && sender.tab && sender.tab.id === pendingRefreshTabId) {
      const tabIdToClose = pendingRefreshTabId;
      pendingRefreshTabId = null;
      setTimeout(() => chrome.tabs.remove(tabIdToClose).catch(() => {}), 800);
    }
    saveOfficialUsage(message.snapshot)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'RECORD_EVENT' && message.event) {
    appendEvent(message.event)
      .then((events) => sendResponse({ ok: true, count: events.length }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'SYNC_NOW') {
    syncToWidget()
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, status: String(err) }));
    return true;
  }

  if (message.type === 'RESET_EVENTS') {
    chrome.storage.local
      .set({ events: [], officialUsage: null, lastSyncStatus: 'Historial limpiado' })
      .then(() => syncToWidget())
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});
