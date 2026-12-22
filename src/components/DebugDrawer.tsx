import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Send,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { SCENARIO_PRESETS, buildSampleLocalJsonLogs } from '../engine/usageProviders';
import type {
  ScenarioPresetId,
  UsageLogPayload,
  UsageProviderMode,
  UsageSnapshot,
  WebhookBridgeStatus,
  WidgetConfig,
} from '../types/usage';

interface DebugDrawerProps {
  open: boolean;
  onClose: () => void;
  providerMode: UsageProviderMode;
  onProviderModeChange: (mode: UsageProviderMode) => void;
  activePreset: ScenarioPresetId;
  onSelectPreset: (preset: ScenarioPresetId) => void;
  snapshot: UsageSnapshot;
  config: WidgetConfig;
  onUpdateConfig: (patch: Partial<WidgetConfig>) => void;
  onSimulateConsumption: (delta5h: number, delta7d: number) => void;
  onManualPercentages: (fiveHour: number, sevenDay: number) => void;
  onForceRefresh: () => void;
  onResetReference: () => void;
  jsonFileName: string;
  onUploadJsonPayload: (payload: UsageLogPayload, fileName: string) => void;
  webhookStatus: WebhookBridgeStatus;
  onSendTestWebhook: (payload: {
    fiveHourPercent: number;
    sevenDayPercent: number;
    paceOverride?: 'Bajo' | 'Moderado' | 'Rápido';
  }) => Promise<void>;
}

export function DebugDrawer({
  open,
  onClose,
  providerMode,
  onProviderModeChange,
  activePreset,
  onSelectPreset,
  snapshot,
  config,
  onUpdateConfig,
  onSimulateConsumption,
  onManualPercentages,
  onForceRefresh,
  onResetReference,
  jsonFileName,
  onUploadJsonPayload,
  webhookStatus,
  onSendTestWebhook,
}: DebugDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sendingWebhook, setSendingWebhook] = useState(false);

  if (!open) return null;

  const presetOrder: ScenarioPresetId[] = [
    'referencia',
    'normal',
    'alerta_roja',
    'casi_agotado',
    'sin_conexion',
  ];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setJsonError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) {
        onUploadJsonPayload({ events: parsed }, file.name);
      } else if (parsed && typeof parsed === 'object' && 'events' in parsed) {
        onUploadJsonPayload(parsed as UsageLogPayload, file.name);
      } else {
        setJsonError('Formato inválido: se espera un JSON con el arreglo "events".');
      }
    } catch {
      setJsonError('No se pudo leer el archivo JSON. Verificá la sintaxis.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadSampleJson = () => {
    const sample = buildSampleLocalJsonLogs();
    const blob = new Blob([JSON.stringify(sample, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_usage_logs.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const curlExample = `curl -X POST "${webhookStatus.endpointUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{"fiveHourPercent": 78, "sevenDayPercent": 41, "paceOverride": "Rápido"}'`;

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleTestPost = async () => {
    setSendingWebhook(true);
    try {
      const next5h = Math.max(5, snapshot.fiveHourRemainingPct - 9);
      const next7d = Math.max(5, snapshot.sevenDayRemainingPct - 4);
      await onSendTestWebhook({
        fiveHourPercent: next5h,
        sevenDayPercent: next7d,
        paceOverride: next5h <= 60 ? 'Rápido' : 'Moderado',
      });
    } finally {
      setSendingWebhook(false);
    }
  };

  // Convert ISO string to local datetime-local input value
  const toDatetimeLocalValue = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '2026-12-26T02:18';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  return (
    <aside
      aria-label="Panel lateral de pruebas y configuración"
      className="flex h-full w-full shrink-0 flex-col border-l border-[#242424] bg-[#141414] lg:w-[368px]"
    >
      {/* Cabecera del panel */}
      <div className="flex items-center justify-between border-b border-[#242424] px-5 py-3.5">
        <div>
          <h2 className="text-[14px] font-semibold text-[#f2f2f2]">Panel de pruebas</h2>
          <p className="text-[11.5px] text-[#8d8d8d]">
            Fuente de datos · estados · apariencia
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Ocultar panel para ver solo el widget"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] text-[#a0a0a0] transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Contenido scrollable */}
      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
        {/* Selector de proveedor UsageProvider */}
        <section>
          <p className="mb-2 text-[12px] font-medium text-[#b5b5b5]">Proveedor de datos</p>
          <div className="grid grid-cols-3 gap-1 rounded-[7px] bg-[#1e1e1e] p-1">
            {(
              [
                { id: 'simulation', label: 'Simulación' },
                { id: 'json', label: 'JSON local' },
                { id: 'webhook', label: 'Webhook' },
              ] as const
            ).map((tab) => {
              const active = providerMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onProviderModeChange(tab.id)}
                  className={`cursor-pointer whitespace-nowrap rounded-[5px] px-2 py-1.5 text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[#2e2e2e] text-white'
                      : 'text-[#9a9a9a] hover:text-[#eaeaea]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11.5px] text-[#858585]">
            Activo: {snapshot.sourceLabel}
          </p>
        </section>

        {/* Controles del modo activo */}
        {providerMode === 'simulation' && (
          <section className="space-y-4 border-t border-[#222222] pt-4">
            <div>
              <p className="mb-2 text-[12px] font-medium text-[#b5b5b5]">Escenarios rápidos</p>
              <div className="space-y-1.5">
                {presetOrder.map((id) => {
                  const preset = SCENARIO_PRESETS[id];
                  const selected = activePreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectPreset(id)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-[6px] border px-3 py-2 text-left transition-colors ${
                        selected
                          ? 'border-[#42c867]/50 bg-[#42c867]/[0.08] text-white'
                          : 'border-[#252525] bg-[#191919] text-[#c8c8c8] hover:border-[#343434] hover:bg-[#1e1e1e]'
                      }`}
                    >
                      <span className="min-w-0 pr-2">
                        <span className="block text-[12.5px] font-medium">
                          {preset.label}
                        </span>
                        <span className="block truncate text-[11px] text-[#8a8a8a]">
                          {preset.description}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#9e9e9e] tabular-nums">
                        {preset.fiveHourPct}/{preset.sevenDayPct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="slider-5h"
                  className="text-[12px] font-medium text-[#c0c0c0]"
                >
                  Restante 5 horas
                </label>
                <span className="font-mono text-[12px] text-[#eaeaea] tabular-nums">
                  {snapshot.fiveHourRemainingPct}%
                </span>
              </div>
              <input
                id="slider-5h"
                type="range"
                min={0}
                max={100}
                value={snapshot.fiveHourRemainingPct}
                onChange={(e) =>
                  onManualPercentages(Number(e.target.value), snapshot.sevenDayRemainingPct)
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#303030] accent-[#42c867]"
              />

              <div className="flex items-center justify-between pt-1">
                <label
                  htmlFor="slider-7d"
                  className="text-[12px] font-medium text-[#c0c0c0]"
                >
                  Restante 7 días
                </label>
                <span className="font-mono text-[12px] text-[#eaeaea] tabular-nums">
                  {snapshot.sevenDayRemainingPct}%
                </span>
              </div>
              <input
                id="slider-7d"
                type="range"
                min={0}
                max={100}
                value={snapshot.sevenDayRemainingPct}
                onChange={(e) =>
                  onManualPercentages(snapshot.fiveHourRemainingPct, Number(e.target.value))
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#303030] accent-[#42c867]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onSimulateConsumption(10, 6)}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-[#343434] bg-[#1e1e1e] px-3 py-2 text-[12px] font-medium text-[#eaeaea] transition-colors hover:bg-[#272727]"
              >
                <Zap className="h-3.5 w-3.5 text-[#e05a47]" />
                Consumir rápido
              </button>
              <button
                type="button"
                onClick={onResetReference}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-[#343434] bg-[#1e1e1e] px-3 py-2 text-[12px] font-medium text-[#eaeaea] transition-colors hover:bg-[#272727]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#a0a0a0]" />
                Reset 94/45
              </button>
            </div>
          </section>
        )}

        {providerMode === 'json' && (
          <section className="space-y-3.5 border-t border-[#222222] pt-4">
            <p className="text-[12px] leading-relaxed text-[#a0a0a0]">
              Importá un JSON local con historial de timestamps y tokens o requests de Gemini CLI, AI Studio o tus propios logs.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] bg-[#42c867] px-3 py-2 text-[12px] font-semibold text-[#0b190f] transition-opacity hover:opacity-90"
              >
                <Upload className="h-3.5 w-3.5" />
                Importar JSON
              </button>
              <button
                type="button"
                onClick={handleDownloadSampleJson}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-[#333333] bg-[#1d1d1d] px-3 py-2 text-[12px] font-medium text-[#eaeaea] transition-colors hover:bg-[#262626]"
              >
                <Download className="h-3.5 w-3.5 text-[#a0a0a0]" />
                JSON ejemplo
              </button>
            </div>

            {jsonError && (
              <p className="rounded-[5px] border border-[#e05a47]/40 bg-[#e05a47]/10 px-3 py-2 text-[11.5px] text-[#f4a498]">
                {jsonError}
              </p>
            )}

            <div className="space-y-1.5 border-t border-[#222222] pt-3 text-[12px]">
              <div className="flex justify-between gap-2">
                <span className="text-[#8e8e8e]">Archivo</span>
                <span className="truncate font-mono text-[11.5px] text-[#eaeaea]">
                  {jsonFileName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#8e8e8e]">Ventana 5h</span>
                <span className="font-mono text-[11.5px] text-[#eaeaea] tabular-nums">
                  {snapshot.totalEvents5h} ev · {snapshot.totalTokens5h.toLocaleString('es-AR')} tok
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#8e8e8e]">Ventana 7d</span>
                <span className="font-mono text-[11.5px] text-[#eaeaea] tabular-nums">
                  {snapshot.totalEvents7d} ev · {snapshot.totalTokens7d.toLocaleString('es-AR')} tok
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#8e8e8e]">Consumo estimado</span>
                <span className="font-mono text-[11.5px] text-[#eaeaea] tabular-nums">
                  {snapshot.burnRate5hPctPerHour}%/h (5h) · {snapshot.burnRate7dPctPerHour}%/h (7d)
                </span>
              </div>
            </div>
          </section>
        )}

        {providerMode === 'webhook' && (
          <section className="space-y-3.5 border-t border-[#222222] pt-4">
            <p className="text-[12px] leading-relaxed text-[#a0a0a0]">
              Enviá un POST desde un script local o extensión de Chrome hacia el bridge localhost para actualizar el widget en tiempo real.
            </p>

            <div className="rounded-[6px] border border-[#2a2a2a] bg-[#181818] p-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] text-[#8d8d8d]">Endpoint POST activo</span>
                <button
                  type="button"
                  onClick={() => handleCopy('url', webhookStatus.endpointUrl)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#b5b5b5] hover:text-white"
                >
                  {copiedKey === 'url' ? (
                    <Check className="h-3 w-3 text-[#42c867]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === 'url' ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="break-all font-mono text-[11px] text-[#eaeaea]">
                {webhookStatus.endpointUrl}
              </p>
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[#9a9a9a] tabular-nums">
              <span>POST recibidos: {webhookStatus.receivedCount}</span>
              <span>
                {webhookStatus.lastError ? 'Error de bridge' : webhookStatus.online ? 'Escuchando' : 'En espera'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleTestPost}
              disabled={sendingWebhook}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-[6px] bg-[#42c867] px-3 py-2 text-[12px] font-semibold text-[#0b190f] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {sendingWebhook ? 'Enviando POST...' : 'Enviar POST de prueba'}
            </button>

            <div className="rounded-[6px] border border-[#262626] bg-[#101010] p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] text-[#8d8d8d]">Ejemplo curl</span>
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlExample)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#b5b5b5] hover:text-white"
                >
                  {copiedKey === 'curl' ? (
                    <Check className="h-3 w-3 text-[#42c867]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === 'curl' ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <pre className="overflow-x-auto font-mono text-[10.5px] leading-relaxed text-[#cfcfcf]">
                {curlExample}
              </pre>
            </div>
          </section>
        )}

        {/* Métricas calculadas del motor */}
        <section className="space-y-2 border-t border-[#222222] pt-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-medium text-[#b5b5b5]">Cálculo en tiempo real</p>
            <button
              type="button"
              onClick={onForceRefresh}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#9e9e9e] hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
              Actualizar
            </button>
          </div>
          <div className="space-y-1.5 text-[12px]">
            <div className="flex justify-between">
              <span className="text-[#8d8d8d]">Ritmo clasificado</span>
              <span className="text-[#eaeaea]">
                {snapshot.pace}
                {snapshot.showAlertDiamond ? ' · rombo activo' : ''}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8d8d8d]">Tasa 5 horas</span>
              <span className="font-mono text-[11.5px] text-[#eaeaea] tabular-nums">
                {snapshot.burnRate5hPctPerHour}% / h
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8d8d8d]">Tasa 7 días</span>
              <span className="font-mono text-[11.5px] text-[#eaeaea] tabular-nums">
                {snapshot.burnRate7dPctPerHour}% / h
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8d8d8d]">Tiempo estimado</span>
              <span className="text-[#eaeaea]">
                {snapshot.estimatedExhaustionLabel ?? 'Sin riesgo de agotamiento'}
              </span>
            </div>
          </div>
        </section>

        {/* Configuración editable del widget */}
        <section className="space-y-3 border-t border-[#222222] pt-4">
          <p className="text-[12px] font-medium text-[#b5b5b5]">Configuración visible</p>

          <div>
            <label
              htmlFor="account-name-input"
              className="mb-1 block text-[11.5px] text-[#909090]"
            >
              Título de cuenta
            </label>
            <input
              id="account-name-input"
              type="text"
              value={config.accountName}
              onChange={(e) => onUpdateConfig({ accountName: e.target.value })}
              className="w-full rounded-[6px] border border-[#2f2f2f] bg-[#1a1a1a] px-2.5 py-1.5 text-[12.5px] text-[#eaeaea] outline-none focus:border-[#42c867]"
            />
          </div>

          <div className="grid grid-cols-[76px_1fr] gap-2">
            <div>
              <label
                htmlFor="full-reset-count"
                className="mb-1 block text-[11.5px] text-[#909090]"
              >
                Reinicios
              </label>
              <input
                id="full-reset-count"
                type="number"
                min={0}
                max={99}
                value={config.fullResetCount}
                onChange={(e) =>
                  onUpdateConfig({ fullResetCount: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full rounded-[6px] border border-[#2f2f2f] bg-[#1a1a1a] px-2.5 py-1.5 font-mono text-[12px] text-[#eaeaea] outline-none focus:border-[#42c867] tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="full-reset-date"
                className="mb-1 block text-[11.5px] text-[#909090]"
              >
                Vencimiento completo
              </label>
              <input
                id="full-reset-date"
                type="datetime-local"
                value={toDatetimeLocalValue(config.fullResetExpiresAt)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) onUpdateConfig({ fullResetExpiresAt: `${val}:00` });
                }}
                className="w-full rounded-[6px] border border-[#2f2f2f] bg-[#1a1a1a] px-2.5 py-1.5 font-mono text-[11.5px] text-[#eaeaea] outline-none focus:border-[#42c867] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-[12px]">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#d0d0d0]">
              <span>Panel flotante fijado</span>
              <input
                type="checkbox"
                checked={config.popoverPinned}
                onChange={(e) => onUpdateConfig({ popoverPinned: e.target.checked })}
                className="h-4 w-4 cursor-pointer accent-[#42c867]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#d0d0d0]">
              <span>Marco taskbar (reloj / íconos)</span>
              <input
                type="checkbox"
                checked={config.showTaskbarChrome}
                onChange={(e) => onUpdateConfig({ showTaskbarChrome: e.target.checked })}
                className="h-4 w-4 cursor-pointer accent-[#42c867]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#d0d0d0]">
              <span>Inicio automático con Windows</span>
              <input
                type="checkbox"
                checked={config.autoStartWindows}
                onChange={(e) => onUpdateConfig({ autoStartWindows: e.target.checked })}
                className="h-4 w-4 cursor-pointer accent-[#42c867]"
              />
            </label>
          </div>
        </section>
      </div>
    </aside>
  );
}
