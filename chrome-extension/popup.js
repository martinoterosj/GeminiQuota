const DEFAULT_CONFIG = {
  endpointUrl: 'http://127.0.0.1:47621/usage',
  accountName: 'Cuenta predeterminada de Gemini',
  metric: 'requests',
  fiveHourBudgetRequests: 50,
  sevenDayBudgetRequests: 400,
  fiveHourBudgetTokens: 250000,
  sevenDayBudgetTokens: 4500000,
  autoSync: true,
};

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const elSourceLine = document.getElementById('source-line');
const elStat5h = document.getElementById('stat-5h');
const elStat7d = document.getElementById('stat-7d');
const elBar5h = document.getElementById('bar-5h');
const elBar7d = document.getElementById('bar-7d');
const elReset5h = document.getElementById('reset-5h');
const elReset7d = document.getElementById('reset-7d');
const elMetric = document.getElementById('metric');
const elBudget5h = document.getElementById('budget-5h');
const elBudget7d = document.getElementById('budget-7d');
const elEndpoint = document.getElementById('endpoint');
const elStatus = document.getElementById('status');

let currentConfig = { ...DEFAULT_CONFIG };

async function refreshUI() {
  const stored = await chrome.storage.local.get([
    'config',
    'events',
    'officialUsage',
    'lastSyncStatus',
  ]);
  currentConfig = { ...DEFAULT_CONFIG, ...(stored.config || {}) };
  const events = Array.isArray(stored.events) ? stored.events : [];
  const official = stored.officialUsage || null;

  const isTokens = currentConfig.metric === 'tokens';
  const budget5h = isTokens
    ? Number(currentConfig.fiveHourBudgetTokens || 250000)
    : Number(currentConfig.fiveHourBudgetRequests || 50);
  const budget7d = isTokens
    ? Number(currentConfig.sevenDayBudgetTokens || 4500000)
    : Number(currentConfig.sevenDayBudgetRequests || 400);

  if (
    official &&
    (typeof official.fiveHourPercent === 'number' ||
      typeof official.sevenDayPercent === 'number')
  ) {
    const rem5h =
      typeof official.fiveHourPercent === 'number' ? official.fiveHourPercent : 100;
    const rem7d =
      typeof official.sevenDayPercent === 'number' ? official.sevenDayPercent : 100;
    const used5h =
      typeof official.fiveHourUsedPercent === 'number'
        ? official.fiveHourUsedPercent
        : 100 - rem5h;
    const used7d =
      typeof official.sevenDayUsedPercent === 'number'
        ? official.sevenDayUsedPercent
        : 100 - rem7d;

    const planTag = official.plan ? ` · ${official.plan}` : '';
    elSourceLine.textContent = `Oficial: gemini.google.com/usage${planTag}`;
    elSourceLine.className = 'source-line';

    elStat5h.textContent = `${rem5h}% (${used5h}% usado)`;
    elStat7d.textContent = `${rem7d}% (${used7d}% usado)`;
    elBar5h.style.width = `${rem5h}%`;
    elBar7d.style.width = `${rem7d}%`;
    elBar5h.style.backgroundColor = rem5h <= 15 ? '#e05a47' : '#42c867';
    elBar7d.style.backgroundColor = rem7d <= 15 ? '#e05a47' : '#42c867';
    elReset5h.textContent = official.fiveHourResetText
      ? `Se restablece ${official.fiveHourResetText}`
      : '';
    elReset7d.textContent = official.sevenDayResetText
      ? `Se restablece ${official.sevenDayResetText}`
      : '';
  } else {
    const now = Date.now();
    let used5h = 0;
    let used7d = 0;

    for (const ev of events) {
      const ts = new Date(ev.timestamp).getTime();
      if (Number.isNaN(ts)) continue;
      const weight = isTokens ? Number(ev.tokens || 0) : Number(ev.requests || 1);
      if (ts >= now - SEVEN_DAYS_MS) used7d += weight;
      if (ts >= now - FIVE_HOURS_MS) used5h += weight;
    }

    const rem5hPct = Math.max(
      0,
      Math.min(100, Math.round(100 - (used5h / Math.max(1, budget5h)) * 100))
    );
    const rem7dPct = Math.max(
      0,
      Math.min(100, Math.round(100 - (used7d / Math.max(1, budget7d)) * 100))
    );

    elSourceLine.textContent = 'Modo conteo local (abrí Límites de uso)';
    elSourceLine.className = 'source-line fallback';

    elStat5h.textContent = isTokens
      ? `${rem5hPct}% (${used5h.toLocaleString('es-AR')} tok)`
      : `${rem5hPct}% (${used5h}/${budget5h})`;
    elStat7d.textContent = isTokens
      ? `${rem7dPct}% (${used7d.toLocaleString('es-AR')} tok)`
      : `${rem7dPct}% (${used7d}/${budget7d})`;
    elBar5h.style.width = `${rem5hPct}%`;
    elBar7d.style.width = `${rem7dPct}%`;
    elBar5h.style.backgroundColor = rem5hPct <= 15 ? '#e05a47' : '#42c867';
    elBar7d.style.backgroundColor = rem7dPct <= 15 ? '#e05a47' : '#42c867';
    elReset5h.textContent = '';
    elReset7d.textContent = '';
  }

  elMetric.value = currentConfig.metric;
  elBudget5h.value = String(budget5h);
  elBudget7d.value = String(budget7d);
  elEndpoint.value = currentConfig.endpointUrl;
  elStatus.textContent = stored.lastSyncStatus || 'Listo para sincronizar';
}

async function saveConfig() {
  const isTokens = elMetric.value === 'tokens';
  const next = {
    ...currentConfig,
    metric: elMetric.value,
    endpointUrl: elEndpoint.value.trim() || DEFAULT_CONFIG.endpointUrl,
  };
  if (isTokens) {
    next.fiveHourBudgetTokens = Math.max(1000, Number(elBudget5h.value) || 250000);
    next.sevenDayBudgetTokens = Math.max(5000, Number(elBudget7d.value) || 4500000);
  } else {
    next.fiveHourBudgetRequests = Math.max(1, Number(elBudget5h.value) || 50);
    next.sevenDayBudgetRequests = Math.max(1, Number(elBudget7d.value) || 400);
  }
  currentConfig = next;
  await chrome.storage.local.set({ config: currentConfig });
  await refreshUI();
}

elMetric.addEventListener('change', async () => {
  currentConfig.metric = elMetric.value;
  await chrome.storage.local.set({ config: currentConfig });
  await refreshUI();
});
elBudget5h.addEventListener('change', saveConfig);
elBudget7d.addEventListener('change', saveConfig);
elEndpoint.addEventListener('change', saveConfig);

document.getElementById('btn-open-usage').addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://gemini.google.com/usage' });
});

document.getElementById('btn-sync').addEventListener('click', () => {
  elStatus.textContent = 'Sincronizando...';
  chrome.runtime.sendMessage({ type: 'SYNC_NOW' }, (res) => {
    elStatus.textContent = res && res.status ? res.status : 'Listo';
    void refreshUI();
  });
});

document.getElementById('btn-add').addEventListener('click', () => {
  chrome.runtime.sendMessage(
    {
      type: 'RECORD_EVENT',
      event: {
        timestamp: new Date().toISOString(),
        requests: 1,
        tokens: 1200,
        source: 'manual',
      },
    },
    () => {
      void refreshUI();
    }
  );
});

document.getElementById('btn-reset').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'RESET_EVENTS' }, () => {
    void refreshUI();
  });
});

void refreshUI();
