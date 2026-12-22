import type {
  PaceLevel,
  UsageLogPayload,
  UsageProviderMode,
  UsageSnapshot,
  WidgetConfig,
} from '../types/usage';

const HOUR_MS = 3_600_000;
const FIVE_HOURS_MS = 5 * HOUR_MS;
const SEVEN_DAYS_MS = 7 * 24 * HOUR_MS;

const SHORT_WEEKDAYS_ES = ['dom.', 'lun.', 'mar.', 'mié.', 'jue.', 'vie.', 'sáb.'];

export function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

/**
 * Formats an ISO timestamp strictly like the reference screenshot:
 * e.g. "21/12/2026 (lun.) 23:50"
 */
export function formatResetDateEs(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Fecha no disponible';
  const day = pad2(d.getDate());
  const month = pad2(d.getMonth() + 1);
  const year = d.getFullYear();
  const weekday = SHORT_WEEKDAYS_ES[d.getDay()];
  const hours = pad2(d.getHours());
  const minutes = pad2(d.getMinutes());
  return `${day}/${month}/${year} (${weekday}) ${hours}:${minutes}`;
}

/**
 * Formats the Windows 11 taskbar clock in Spanish style:
 * Line 1: "07:14:17 p. m."
 * Line 2: "21/12/2026"
 */
export function formatTaskbarClockEs(date: Date): { time: string; date: string } {
  const hours24 = date.getHours();
  const suffix = hours24 >= 12 ? 'p. m.' : 'a. m.';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return {
    time: `${pad2(hours12)}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())} ${suffix}`,
    date: `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`,
  };
}

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatDurationEs(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return 'menos de 1 min';
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} min`;
  if (hours < 20) {
    const h = Math.round(hours);
    return h === 1 ? '1 hora' : `${h} horas`;
  }
  const days = Math.round(hours / 24);
  return days <= 1 ? '1 día' : `${days} días`;
}

export function classifyPace(
  remaining5h: number,
  remaining7d: number,
  burnRate5hPctPerHr: number,
  burnRate7dPctPerHr: number,
  hoursUntilReset5h: number,
  hoursUntilReset7d: number
): {
  pace: PaceLevel;
  showAlertDiamond: boolean;
  estimatedExhaustionLabel: string | null;
  predictionHeadline: string;
} {
  // Check projected exhaustion before reset on either rolling window
  const eta5h = burnRate5hPctPerHr > 0.01 ? remaining5h / burnRate5hPctPerHr : Infinity;
  const eta7d = burnRate7dPctPerHr > 0.01 ? remaining7d / burnRate7dPctPerHr : Infinity;

  const willExhaust5h = eta5h < hoursUntilReset5h;
  const willExhaust7d = eta7d < hoursUntilReset7d;

  const nominal5hRate = 100 / 5; // 20% / hr sustainable over 5h
  const nominal7dRate = 100 / (7 * 24); // ~0.595% / hr sustainable over 7d

  const ratio5h = burnRate5hPctPerHr / nominal5hRate;
  const ratio7d = burnRate7dPctPerHr / nominal7dRate;
  const peakRatio = Math.max(ratio5h, ratio7d);

  // Pick the most urgent window that will exhaust before reset
  let soonestEta: number | null = null;
  if (willExhaust5h && willExhaust7d) {
    soonestEta = Math.min(eta5h, eta7d);
  } else if (willExhaust5h) {
    soonestEta = eta5h;
  } else if (willExhaust7d) {
    soonestEta = eta7d;
  }

  let pace: PaceLevel = 'Bajo';
  if (willExhaust5h || willExhaust7d || peakRatio >= 1.25 || remaining5h <= 18 || remaining7d <= 15) {
    pace = 'Rápido';
  } else if (peakRatio >= 0.72 || remaining5h <= 45 || remaining7d <= 35) {
    pace = 'Moderado';
  }

  const showAlertDiamond = pace === 'Rápido';

  if (remaining5h <= 0 || remaining7d <= 0) {
    return {
      pace: 'Rápido',
      showAlertDiamond: true,
      estimatedExhaustionLabel: 'agotado',
      predictionHeadline: 'Límite alcanzado · esperando próximo restablecimiento de ventana',
    };
  }

  if (soonestEta !== null) {
    const etaText = formatDurationEs(soonestEta);
    return {
      pace: 'Rápido',
      showAlertDiamond: true,
      estimatedExhaustionLabel: etaText,
      predictionHeadline: `Probablemente se agotará antes del reinicio · en aproximadamente ${etaText}`,
    };
  }

  if (pace === 'Moderado') {
    const etaSafe = Math.min(eta5h, eta7d);
    const label = Number.isFinite(etaSafe) ? formatDurationEs(etaSafe) : null;
    return {
      pace,
      showAlertDiamond: false,
      estimatedExhaustionLabel: label,
      predictionHeadline: label
        ? `Ritmo sostenido · margen estimado de aproximadamente ${label}`
        : 'Consumo equilibrado respecto a las ventanas activas',
    };
  }

  return {
    pace: 'Bajo',
    showAlertDiamond: false,
    estimatedExhaustionLabel: null,
    predictionHeadline: 'Es poco probable que se agote antes del próximo reinicio',
  };
}

/**
 * Pure rolling-window calculation from local JSON logs (Gemini CLI / AI Studio / custom).
 * Never calls private endpoints.
 */
export function computeSnapshotFromLogs(
  payload: UsageLogPayload,
  config: WidgetConfig,
  providerMode: UsageProviderMode,
  sourceLabel: string,
  nowMs: number = Date.now()
): UsageSnapshot {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const metric = payload.metric ?? 'tokens';

  const budget5h =
    metric === 'requests'
      ? Math.max(1, payload.fiveHourBudgetRequests ?? 120)
      : Math.max(1000, payload.fiveHourBudgetTokens ?? config.fiveHourBudgetTokens);
  const budget7d =
    metric === 'requests'
      ? Math.max(1, payload.sevenDayBudgetRequests ?? 1800)
      : Math.max(5000, payload.sevenDayBudgetTokens ?? config.sevenDayBudgetTokens);

  const window5hStart = nowMs - FIVE_HOURS_MS;
  const window7dStart = nowMs - SEVEN_DAYS_MS;

  let used5h = 0;
  let used7d = 0;
  let totalEvents5h = 0;
  let totalEvents7d = 0;
  let totalTokens5h = 0;
  let totalTokens7d = 0;
  let oldest5hTs = nowMs;
  let oldest7dTs = nowMs;

  for (const ev of events) {
    const ts = new Date(ev.timestamp).getTime();
    if (Number.isNaN(ts) || ts > nowMs + 60_000) continue;

    const tokens = Math.max(0, Number(ev.tokens ?? 0));
    const reqs = Math.max(0, Number(ev.requests ?? 1));
    const weight = metric === 'requests' ? reqs : tokens;

    if (ts >= window7dStart) {
      used7d += weight;
      totalEvents7d += 1;
      totalTokens7d += tokens;
      if (ts < oldest7dTs) oldest7dTs = ts;
    }
    if (ts >= window5hStart) {
      used5h += weight;
      totalEvents5h += 1;
      totalTokens5h += tokens;
      if (ts < oldest5hTs) oldest5hTs = ts;
    }
  }

  const pctUsed5h = (used5h / budget5h) * 100;
  const pctUsed7d = (used7d / budget7d) * 100;

  const remaining5h = clampPct(100 - pctUsed5h);
  const remaining7d = clampPct(100 - pctUsed7d);

  // Rolling reset timestamps occur when the oldest active event falls out of window
  const reset5hMs = totalEvents5h > 0 ? oldest5hTs + FIVE_HOURS_MS : nowMs + FIVE_HOURS_MS;
  const reset7dMs = totalEvents7d > 0 ? oldest7dTs + SEVEN_DAYS_MS : nowMs + SEVEN_DAYS_MS;

  const elapsed5hHours = Math.max(0.25, Math.min(5, (nowMs - oldest5hTs) / HOUR_MS));
  const elapsed7dHours = Math.max(1, Math.min(7 * 24, (nowMs - oldest7dTs) / HOUR_MS));

  const burnRate5h = Number((pctUsed5h / elapsed5hHours).toFixed(2));
  const burnRate7d = Number((pctUsed7d / elapsed7dHours).toFixed(2));

  const hoursUntilReset5h = Math.max(0.1, (reset5hMs - nowMs) / HOUR_MS);
  const hoursUntilReset7d = Math.max(0.1, (reset7dMs - nowMs) / HOUR_MS);

  const prediction = classifyPace(
    remaining5h,
    remaining7d,
    burnRate5h,
    burnRate7d,
    hoursUntilReset5h,
    hoursUntilReset7d
  );

  return {
    accountName: payload.accountName?.trim() || config.accountName,
    fiveHourRemainingPct: remaining5h,
    sevenDayRemainingPct: remaining7d,
    fiveHourResetAt: new Date(reset5hMs).toISOString(),
    sevenDayResetAt: new Date(reset7dMs).toISOString(),
    fullResetCount: payload.fullResetCount ?? config.fullResetCount,
    fullResetExpiresAt: payload.fullResetExpiresAt ?? config.fullResetExpiresAt,
    pace: prediction.pace,
    showAlertDiamond: prediction.showAlertDiamond,
    predictionHeadline: prediction.predictionHeadline,
    burnRate5hPctPerHour: burnRate5h,
    burnRate7dPctPerHour: burnRate7d,
    estimatedExhaustionLabel: prediction.estimatedExhaustionLabel,
    lastSuccessAt: new Date(nowMs).toISOString(),
    isOfflineCached: false,
    providerMode,
    totalEvents5h,
    totalEvents7d,
    totalTokens5h,
    totalTokens7d,
    sourceLabel,
  };
}

/**
 * Computes bar fill color: faithfully keeps Windows 11 crisp green (#42C867)
 * for normal and fast-pace alert states (matching both reference screenshots),
 * shifting to amber/red only when remaining quota is critically depleted (< 15%).
 */
export function getProgressBarColor(remainingPct: number): string {
  if (remainingPct <= 8) return '#E05A47';
  if (remainingPct <= 15) return '#E5A83B';
  return '#42C867';
}
