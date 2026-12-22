import type {
  DirectQuotaOverride,
  ScenarioPresetId,
  UsageLogPayload,
  UsageProvider,
  UsageSnapshot,
  WidgetConfig,
} from '../types/usage';
import { clampPct, classifyPace, computeSnapshotFromLogs } from './usageEngine';

export interface PresetDefinition {
  id: ScenarioPresetId;
  label: string;
  description: string;
  fiveHourPct: number;
  sevenDayPct: number;
  fiveHourResetIso: string;
  sevenDayResetIso: string;
  fullResetCount: number;
  fullResetExpiresIso: string;
  burnRate5h: number;
  burnRate7d: number;
  paceOverride?: 'Bajo' | 'Moderado' | 'Rápido';
  predictionOverride?: string;
  offline?: boolean;
  initialSecondsAgo?: number;
}

// Reference local dates aligned with screenshots (adapted for Gemini)
export const SCENARIO_PRESETS: Record<ScenarioPresetId, PresetDefinition> = {
  referencia: {
    id: 'referencia',
    label: 'Referencia (94% / 45%)',
    description: 'Fidelidad exacta a las capturas: rombo rojo y ritmo rápido.',
    fiveHourPct: 94,
    sevenDayPct: 45,
    fiveHourResetIso: '2026-12-21T23:50:00',
    sevenDayResetIso: '2026-12-27T10:31:00',
    fullResetCount: 1,
    fullResetExpiresIso: '2026-12-26T02:18:00',
    burnRate5h: 1.8,
    burnRate7d: 1.9,
    paceOverride: 'Rápido',
    predictionOverride: 'Probablemente se agotará antes del reinicio · en aproximadamente 1 día',
    offline: false,
    initialSecondsAgo: 266,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description: 'Consumo bajo sin alertas activas en la mini-barra.',
    fiveHourPct: 86,
    sevenDayPct: 78,
    fiveHourResetIso: '2026-12-21T23:50:00',
    sevenDayResetIso: '2026-12-28T09:00:00',
    fullResetCount: 1,
    fullResetExpiresIso: '2026-12-26T02:18:00',
    burnRate5h: 4.5,
    burnRate7d: 0.35,
    paceOverride: 'Bajo',
    predictionOverride: 'Es poco probable que se agote antes del próximo reinicio',
    offline: false,
    initialSecondsAgo: 12,
  },
  alerta_roja: {
    id: 'alerta_roja',
    label: 'Alerta roja',
    description: 'Consumo acelerado en la ventana de 5 horas.',
    fiveHourPct: 52,
    sevenDayPct: 38,
    fiveHourResetIso: '2026-12-21T22:15:00',
    sevenDayResetIso: '2026-12-27T10:31:00',
    fullResetCount: 1,
    fullResetExpiresIso: '2026-12-26T02:18:00',
    burnRate5h: 28.4,
    burnRate7d: 1.85,
    paceOverride: 'Rápido',
    predictionOverride: 'Probablemente se agotará antes del reinicio · en aproximadamente 2 horas',
    offline: false,
    initialSecondsAgo: 4,
  },
  casi_agotado: {
    id: 'casi_agotado',
    label: 'Casi agotado',
    description: 'Cuota crítica por debajo del 15% en ambas ventanas.',
    fiveHourPct: 7,
    sevenDayPct: 12,
    fiveHourResetIso: '2026-12-21T21:40:00',
    sevenDayResetIso: '2026-12-25T08:00:00',
    fullResetCount: 1,
    fullResetExpiresIso: '2026-12-26T02:18:00',
    burnRate5h: 34.0,
    burnRate7d: 2.2,
    paceOverride: 'Rápido',
    predictionOverride: 'Probablemente se agotará antes del reinicio · en aproximadamente 12 min',
    offline: false,
    initialSecondsAgo: 2,
  },
  sin_conexion: {
    id: 'sin_conexion',
    label: 'Sin conexión / caché',
    description: 'Muestra la última lectura guardada en disco local.',
    fiveHourPct: 68,
    sevenDayPct: 44,
    fiveHourResetIso: '2026-12-21T23:50:00',
    sevenDayResetIso: '2026-12-27T10:31:00',
    fullResetCount: 1,
    fullResetExpiresIso: '2026-12-26T02:18:00',
    burnRate5h: 12.1,
    burnRate7d: 0.9,
    paceOverride: 'Moderado',
    predictionOverride: 'Datos en caché local · reconexión pendiente',
    offline: true,
    initialSecondsAgo: 614,
  },
};

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  accountName: 'Cuenta predeterminada de Gemini',
  fullResetCount: 1,
  fullResetExpiresAt: '2026-12-26T02:18:00',
  showTaskbarChrome: true,
  popoverPinned: true,
  widgetVisible: true,
  autoStartWindows: true,
  debugDrawerOpen: true,
  useReferenceBackdrop: true,
  fiveHourBudgetTokens: 250_000,
  sevenDayBudgetTokens: 4_500_000,
};

/**
 * Generates realistic Gemini CLI / AI Studio local JSON usage logs
 * anchored to the current browser timestamp so rolling windows work immediately.
 */
export function buildSampleLocalJsonLogs(nowMs: number = Date.now()): UsageLogPayload {
  const events: UsageLogPayload['events'] = [];
  const models = ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-cli'];

  // Distribute ~55% usage across the last 7 days (~2.47M tokens out of 4.5M)
  for (let i = 0; i < 28; i++) {
    const hoursAgo = 6 + i * 5.2;
    events.push({
      timestamp: new Date(nowMs - hoursAgo * 3_600_000).toISOString(),
      tokens: 72_000 + ((i * 11_300) % 32_000),
      requests: 8 + (i % 7),
      model: models[i % models.length],
      source: i % 3 === 0 ? 'gemini-cli' : 'ai-studio-export',
    });
  }

  // Recent 5h window activity (~15,000 tokens out of 250k -> ~94% remaining)
  events.push(
    {
      timestamp: new Date(nowMs - 42 * 60_000).toISOString(),
      tokens: 6_200,
      requests: 2,
      model: 'gemini-2.5-pro',
      source: 'gemini-cli',
    },
    {
      timestamp: new Date(nowMs - 14 * 60_000).toISOString(),
      tokens: 8_800,
      requests: 3,
      model: 'gemini-2.5-flash',
      source: 'gemini-cli',
    }
  );

  return {
    accountName: 'Cuenta predeterminada de Gemini',
    metric: 'tokens',
    fiveHourBudgetTokens: 250_000,
    sevenDayBudgetTokens: 4_500_000,
    fullResetCount: 1,
    fullResetExpiresAt: '2026-12-26T02:18:00',
    events: events.sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
  };
}

export class SimulationUsageProvider implements UsageProvider {
  readonly mode = 'simulation' as const;
  readonly label = 'Simulación / Preset';

  private presetId: ScenarioPresetId;
  private fiveHourPct: number;
  private sevenDayPct: number;
  private burnRate5h: number;
  private burnRate7d: number;
  private usePresetCopy: boolean;
  private lastSuccessAt: string;
  private initialOffsetSeconds?: number;

  constructor(initialPreset: ScenarioPresetId = 'referencia') {
    const preset = SCENARIO_PRESETS[initialPreset];
    this.presetId = initialPreset;
    this.fiveHourPct = preset.fiveHourPct;
    this.sevenDayPct = preset.sevenDayPct;
    this.burnRate5h = preset.burnRate5h;
    this.burnRate7d = preset.burnRate7d;
    this.usePresetCopy = true;
    this.lastSuccessAt = new Date().toISOString();
    this.initialOffsetSeconds = preset.initialSecondsAgo;
  }

  setPreset(presetId: ScenarioPresetId): void {
    const preset = SCENARIO_PRESETS[presetId];
    this.presetId = presetId;
    this.fiveHourPct = preset.fiveHourPct;
    this.sevenDayPct = preset.sevenDayPct;
    this.burnRate5h = preset.burnRate5h;
    this.burnRate7d = preset.burnRate7d;
    this.usePresetCopy = true;
    this.lastSuccessAt = new Date().toISOString();
    this.initialOffsetSeconds = preset.initialSecondsAgo;
  }

  getPresetId(): ScenarioPresetId {
    return this.presetId;
  }

  simulateConsumption(delta5hPct: number, delta7dPct: number): void {
    this.fiveHourPct = clampPct(this.fiveHourPct - delta5hPct);
    this.sevenDayPct = clampPct(this.sevenDayPct - delta7dPct);
    this.burnRate5h = Number((this.burnRate5h + delta5hPct * 1.45).toFixed(1));
    this.burnRate7d = Number((this.burnRate7d + delta7dPct * 0.45).toFixed(2));
    this.usePresetCopy = false;
    this.lastSuccessAt = new Date().toISOString();
    this.initialOffsetSeconds = 0;
  }

  setManualPercentages(fiveHourPct: number, sevenDayPct: number): void {
    this.fiveHourPct = clampPct(fiveHourPct);
    this.sevenDayPct = clampPct(sevenDayPct);
    this.usePresetCopy = false;
    this.lastSuccessAt = new Date().toISOString();
    this.initialOffsetSeconds = 0;
  }

  markRefreshed(): void {
    if (!SCENARIO_PRESETS[this.presetId].offline) {
      this.lastSuccessAt = new Date().toISOString();
      this.initialOffsetSeconds = 0;
    }
  }

  getSnapshot(config: WidgetConfig): UsageSnapshot {
    const preset = SCENARIO_PRESETS[this.presetId];
    const now = Date.now();
    const reset5hMs = new Date(preset.fiveHourResetIso).getTime();
    const reset7dMs = new Date(preset.sevenDayResetIso).getTime();
    const hoursLeft5h = Math.max(0.5, (reset5hMs - now) / 3_600_000 || 4.5);
    const hoursLeft7d = Math.max(1, (reset7dMs - now) / 3_600_000 || 120);

    const calc = classifyPace(
      this.fiveHourPct,
      this.sevenDayPct,
      this.burnRate5h,
      this.burnRate7d,
      hoursLeft5h,
      hoursLeft7d
    );

    const pace = this.usePresetCopy && preset.paceOverride ? preset.paceOverride : calc.pace;
    const predictionHeadline =
      this.usePresetCopy && preset.predictionOverride
        ? preset.predictionOverride
        : calc.predictionHeadline;
    const showAlertDiamond = pace === 'Rápido';

    return {
      accountName: config.accountName,
      fiveHourRemainingPct: this.fiveHourPct,
      sevenDayRemainingPct: this.sevenDayPct,
      fiveHourResetAt: preset.fiveHourResetIso,
      sevenDayResetAt: preset.sevenDayResetIso,
      fullResetCount: config.fullResetCount,
      fullResetExpiresAt: config.fullResetExpiresAt,
      pace,
      showAlertDiamond,
      predictionHeadline,
      burnRate5hPctPerHour: this.burnRate5h,
      burnRate7dPctPerHour: this.burnRate7d,
      estimatedExhaustionLabel: calc.estimatedExhaustionLabel,
      lastSuccessAt: this.lastSuccessAt,
      lastSuccessOffsetSeconds: this.initialOffsetSeconds,
      isOfflineCached: Boolean(preset.offline),
      providerMode: 'simulation',
      totalEvents5h: 0,
      totalEvents7d: 0,
      totalTokens5h: Math.round(((100 - this.fiveHourPct) / 100) * config.fiveHourBudgetTokens),
      totalTokens7d: Math.round(((100 - this.sevenDayPct) / 100) * config.sevenDayBudgetTokens),
      sourceLabel: `Preset · ${preset.label}`,
    };
  }
}

export class LocalJsonUsageProvider implements UsageProvider {
  readonly mode = 'json' as const;
  readonly label = 'JSON local / Importar';

  private payload: UsageLogPayload;
  private fileName: string;

  constructor(initialPayload?: UsageLogPayload, fileName = 'sample_usage_logs.json') {
    this.payload = initialPayload ?? buildSampleLocalJsonLogs();
    this.fileName = fileName;
  }

  setPayload(payload: UsageLogPayload, fileName: string): void {
    this.payload = payload;
    this.fileName = fileName;
  }

  getPayload(): UsageLogPayload {
    return this.payload;
  }

  getFileName(): string {
    return this.fileName;
  }

  getSnapshot(config: WidgetConfig): UsageSnapshot {
    return computeSnapshotFromLogs(
      this.payload,
      config,
      'json',
      `Archivo JSON · ${this.fileName}`
    );
  }
}

export class WebhookBridgeUsageProvider implements UsageProvider {
  readonly mode = 'webhook' as const;
  readonly label = 'Webhook / Localhost bridge';

  async getSnapshot(config: WidgetConfig): Promise<UsageSnapshot> {
    const response = await fetch('/api/usage/state', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      hasData: boolean;
      receivedCount: number;
      lastPayloadAt: string | null;
      override?: DirectQuotaOverride | null;
      logs?: UsageLogPayload | null;
    };

    if (data.logs && Array.isArray(data.logs.events) && data.logs.events.length > 0) {
      const snap = computeSnapshotFromLogs(
        data.logs,
        config,
        'webhook',
        `Bridge POST · ${data.receivedCount} eventos recibidos`
      );
      if (data.lastPayloadAt) snap.lastSuccessAt = data.lastPayloadAt;
      return snap;
    }

    const ov = data.override ?? {};
    const fivePct = clampPct(ov.fiveHourPercent ?? 94);
    const sevenPct = clampPct(ov.sevenDayPercent ?? 45);
    const rate5h = ov.burnRate5hPerHour ?? 1.8;
    const rate7d = ov.burnRate7dPerHour ?? 1.9;
    const calc = classifyPace(fivePct, sevenPct, rate5h, rate7d, 4.5, 120);
    const pace = ov.paceOverride ?? calc.pace;

    return {
      accountName: ov.accountName?.trim() || config.accountName,
      fiveHourRemainingPct: fivePct,
      sevenDayRemainingPct: sevenPct,
      fiveHourResetAt: ov.fiveHourResetAt ?? '2026-12-21T23:50:00',
      sevenDayResetAt: ov.sevenDayResetAt ?? '2026-12-27T10:31:00',
      fullResetCount: ov.fullResetCount ?? config.fullResetCount,
      fullResetExpiresAt: ov.fullResetExpiresAt ?? config.fullResetExpiresAt,
      pace,
      showAlertDiamond: pace === 'Rápido',
      predictionHeadline: ov.predictionTextOverride ?? calc.predictionHeadline,
      burnRate5hPctPerHour: rate5h,
      burnRate7dPctPerHour: rate7d,
      estimatedExhaustionLabel: calc.estimatedExhaustionLabel,
      lastSuccessAt: data.lastPayloadAt ?? new Date().toISOString(),
      lastSuccessOffsetSeconds: data.hasData ? 0 : 266,
      isOfflineCached: Boolean(ov.offline),
      providerMode: 'webhook',
      totalEvents5h: 0,
      totalEvents7d: 0,
      totalTokens5h: Math.round(((100 - fivePct) / 100) * config.fiveHourBudgetTokens),
      totalTokens7d: Math.round(((100 - sevenPct) / 100) * config.sevenDayBudgetTokens),
      sourceLabel: data.hasData
        ? `Bridge localhost · ${data.receivedCount} POST`
        : 'Bridge localhost · esperando POST',
    };
  }
}
