export type PaceLevel = 'Bajo' | 'Moderado' | 'Rápido';

export type UsageProviderMode = 'simulation' | 'json' | 'webhook';

export type ScenarioPresetId =
  | 'referencia'
  | 'normal'
  | 'alerta_roja'
  | 'casi_agotado'
  | 'sin_conexion';

export interface UsageLogEntry {
  timestamp: string; // ISO 8601
  tokens?: number;
  requests?: number;
  model?: string;
  source?: string;
}

export interface UsageLogPayload {
  accountName?: string;
  fiveHourBudgetTokens?: number;
  sevenDayBudgetTokens?: number;
  fiveHourBudgetRequests?: number;
  sevenDayBudgetRequests?: number;
  metric?: 'tokens' | 'requests';
  fullResetCount?: number;
  fullResetExpiresAt?: string;
  events: UsageLogEntry[];
}

export interface DirectQuotaOverride {
  fiveHourPercent?: number;
  sevenDayPercent?: number;
  fiveHourResetAt?: string;
  sevenDayResetAt?: string;
  fullResetCount?: number;
  fullResetExpiresAt?: string;
  paceOverride?: PaceLevel;
  predictionTextOverride?: string;
  accountName?: string;
  offline?: boolean;
  cachedSecondsAgo?: number;
  burnRate5hPerHour?: number;
  burnRate7dPerHour?: number;
}

export interface UsageSnapshot {
  accountName: string;
  fiveHourRemainingPct: number;
  sevenDayRemainingPct: number;
  fiveHourResetAt: string; // ISO
  sevenDayResetAt: string; // ISO
  fullResetCount: number;
  fullResetExpiresAt: string; // ISO
  pace: PaceLevel;
  showAlertDiamond: boolean;
  predictionHeadline: string;
  burnRate5hPctPerHour: number;
  burnRate7dPctPerHour: number;
  estimatedExhaustionLabel: string | null;
  lastSuccessAt: string; // ISO
  lastSuccessOffsetSeconds?: number;
  isOfflineCached: boolean;
  providerMode: UsageProviderMode;
  totalEvents5h: number;
  totalEvents7d: number;
  totalTokens5h: number;
  totalTokens7d: number;
  sourceLabel: string;
}

export interface WidgetConfig {
  accountName: string;
  fullResetCount: number;
  fullResetExpiresAt: string;
  showTaskbarChrome: boolean;
  popoverPinned: boolean;
  widgetVisible: boolean;
  autoStartWindows: boolean;
  debugDrawerOpen: boolean;
  useReferenceBackdrop: boolean;
  fiveHourBudgetTokens: number;
  sevenDayBudgetTokens: number;
}

export interface WebhookBridgeStatus {
  online: boolean;
  endpointUrl: string;
  receivedCount: number;
  lastPayloadAt: string | null;
  lastError: string | null;
}

export interface UsageProvider {
  readonly mode: UsageProviderMode;
  readonly label: string;
  getSnapshot(config: WidgetConfig): Promise<UsageSnapshot> | UsageSnapshot;
}
