import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { DebugDrawer } from './components/DebugDrawer';
import { TaskbarWidget } from './components/TaskbarWidget';
import { TrayContextMenu } from './components/TrayContextMenu';
import { UsagePopover } from './components/UsagePopover';
import { WindowsGuideView } from './components/WindowsGuideView';
import { WindowsPackageView } from './components/WindowsPackageView';
import { formatResetDateEs } from './engine/usageEngine';
import {
  DEFAULT_WIDGET_CONFIG,
  LocalJsonUsageProvider,
  SimulationUsageProvider,
  WebhookBridgeUsageProvider,
  buildSampleLocalJsonLogs,
} from './engine/usageProviders';
import type {
  ScenarioPresetId,
  UsageLogPayload,
  UsageProviderMode,
  UsageSnapshot,
  WebhookBridgeStatus,
  WidgetConfig,
} from './types/usage';

type AppTab = 'preview' | 'package' | 'guide';

const CONFIG_STORAGE_KEY = 'gemini_quota_win11_config_v1';

function loadSavedConfig(): WidgetConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_WIDGET_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WidgetConfig>;
    return { ...DEFAULT_WIDGET_CONFIG, ...parsed };
  } catch {
    return DEFAULT_WIDGET_CONFIG;
  }
}

export default function App() {
  const simProviderRef = useRef(new SimulationUsageProvider('referencia'));
  const jsonProviderRef = useRef(
    new LocalJsonUsageProvider(buildSampleLocalJsonLogs(), 'sample_usage_logs.json')
  );
  const webhookProviderRef = useRef(new WebhookBridgeUsageProvider());
  const hideTimerRef = useRef<number | null>(null);
  const snapshotBaseEpochRef = useRef<number>(Date.now());

  const [activeTab, setActiveTab] = useState<AppTab>('preview');
  const [config, setConfig] = useState<WidgetConfig>(loadSavedConfig);
  const [providerMode, setProviderMode] = useState<UsageProviderMode>('simulation');
  const [activePreset, setActivePreset] = useState<ScenarioPresetId>('referencia');
  const [snapshot, setSnapshot] = useState<UsageSnapshot>(() =>
    simProviderRef.current.getSnapshot(loadSavedConfig())
  );
  const [jsonFileName, setJsonFileName] = useState('sample_usage_logs.json');
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  const [elapsedTick, setElapsedTick] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [appClosed, setAppClosed] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ open: boolean; x: number; y: number }>({
    open: false,
    x: 0,
    y: 0,
  });
  const [webhookStatus, setWebhookStatus] = useState<WebhookBridgeStatus>(() => ({
    online: true,
    endpointUrl:
      typeof window !== 'undefined'
        ? `${window.location.origin}/api/usage/webhook`
        : 'http://localhost:3000/api/usage/webhook',
    receivedCount: 0,
    lastPayloadAt: null,
    lastError: null,
  }));

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota issues
    }
  }, [config]);

  const updateConfig = useCallback((patch: Partial<WidgetConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const refreshSnapshot = useCallback(
    async (nextMode: UsageProviderMode = providerMode, nextConfig: WidgetConfig = config) => {
      if (nextMode === 'simulation') {
        const snap = simProviderRef.current.getSnapshot(nextConfig);
        setSnapshot(snap);
        return;
      }
      if (nextMode === 'json') {
        const snap = jsonProviderRef.current.getSnapshot(nextConfig);
        setSnapshot(snap);
        return;
      }
      try {
        const stateRes = await fetch('/api/usage/state', { cache: 'no-store' });
        if (!stateRes.ok) throw new Error(`HTTP ${stateRes.status}`);
        const stateData = (await stateRes.json()) as {
          receivedCount: number;
          lastPayloadAt: string | null;
        };
        const snap = await webhookProviderRef.current.getSnapshot(nextConfig);
        setSnapshot(snap);
        setWebhookStatus((prev) => ({
          ...prev,
          online: true,
          receivedCount: stateData.receivedCount,
          lastPayloadAt: stateData.lastPayloadAt,
          lastError: null,
        }));
      } catch {
        setWebhookStatus((prev) => ({
          ...prev,
          online: false,
          lastError: 'Bridge no disponible',
        }));
      }
    },
    [providerMode, config]
  );

  // Sync snapshot whenever config text/reset values change
  useEffect(() => {
    void refreshSnapshot(providerMode, config);
  }, [config.accountName, config.fullResetCount, config.fullResetExpiresAt, providerMode, refreshSnapshot]);

  // Live 1-second clock & "Último éxito hace X s" ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      setCurrentTime(new Date());
      setElapsedTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Poll webhook bridge while active so external curl/extension POSTs update live
  useEffect(() => {
    if (providerMode !== 'webhook') return;
    const id = window.setInterval(() => {
      void refreshSnapshot('webhook', config);
    }, 2000);
    return () => window.clearInterval(id);
  }, [providerMode, config, refreshSnapshot]);

  const secondsSinceSuccess = useMemo(() => {
    if (snapshot.lastSuccessOffsetSeconds !== undefined) {
      const delta = Math.max(0, Math.floor((Date.now() - snapshotBaseEpochRef.current) / 1000));
      return snapshot.lastSuccessOffsetSeconds + delta;
    }
    const lastMs = new Date(snapshot.lastSuccessAt).getTime();
    if (Number.isNaN(lastMs)) return elapsedTick;
    return Math.max(0, Math.floor((Date.now() - lastMs) / 1000));
  }, [snapshot.lastSuccessAt, snapshot.lastSuccessOffsetSeconds, elapsedTick]);

  const handleProviderModeChange = (mode: UsageProviderMode) => {
    setProviderMode(mode);
    snapshotBaseEpochRef.current = Date.now();
    void refreshSnapshot(mode, config);
  };

  const handleSelectPreset = (presetId: ScenarioPresetId) => {
    simProviderRef.current.setPreset(presetId);
    setActivePreset(presetId);
    setProviderMode('simulation');
    snapshotBaseEpochRef.current = Date.now();
    setSnapshot(simProviderRef.current.getSnapshot(config));
  };

  const handleSimulateConsumption = (delta5h: number, delta7d: number) => {
    simProviderRef.current.simulateConsumption(delta5h, delta7d);
    snapshotBaseEpochRef.current = Date.now();
    setSnapshot(simProviderRef.current.getSnapshot(config));
  };

  const handleManualPercentages = (fiveHour: number, sevenDay: number) => {
    simProviderRef.current.setManualPercentages(fiveHour, sevenDay);
    snapshotBaseEpochRef.current = Date.now();
    setSnapshot(simProviderRef.current.getSnapshot(config));
  };

  const handleForceRefresh = () => {
    if (providerMode === 'simulation') {
      simProviderRef.current.markRefreshed();
    }
    snapshotBaseEpochRef.current = Date.now();
    void refreshSnapshot(providerMode, config);
  };

  const handleResetReference = () => {
    simProviderRef.current.setPreset('referencia');
    setActivePreset('referencia');
    setProviderMode('simulation');
    snapshotBaseEpochRef.current = Date.now();
    const nextConfig: WidgetConfig = {
      ...config,
      accountName: DEFAULT_WIDGET_CONFIG.accountName,
      fullResetCount: DEFAULT_WIDGET_CONFIG.fullResetCount,
      fullResetExpiresAt: DEFAULT_WIDGET_CONFIG.fullResetExpiresAt,
      widgetVisible: true,
    };
    setConfig(nextConfig);
    setAppClosed(false);
    setSnapshot(simProviderRef.current.getSnapshot(nextConfig));
  };

  const handleUploadJsonPayload = (payload: UsageLogPayload, fileName: string) => {
    jsonProviderRef.current.setPayload(payload, fileName);
    setJsonFileName(fileName);
    setProviderMode('json');
    snapshotBaseEpochRef.current = Date.now();
    setSnapshot(jsonProviderRef.current.getSnapshot(config));
  };

  const handleSendTestWebhook = async (payload: {
    fiveHourPercent: number;
    sevenDayPercent: number;
    paceOverride?: 'Bajo' | 'Moderado' | 'Rápido';
  }) => {
    const res = await fetch('/api/usage/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      snapshotBaseEpochRef.current = Date.now();
      await refreshSnapshot('webhook', config);
    }
  };

  const scheduleHidePopover = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setIsHovered(false);
    }, 180);
  };

  const cancelHidePopover = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setIsHovered(true);
  };

  const popoverOpen = config.widgetVisible && (config.popoverPinned || isHovered);

  const openContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ open: true, x: e.clientX, y: e.clientY });
  };

  const reset5hFormatted = useMemo(
    () => formatResetDateEs(snapshot.fiveHourResetAt),
    [snapshot.fiveHourResetAt]
  );
  const reset7dFormatted = useMemo(
    () => formatResetDateEs(snapshot.sevenDayResetAt),
    [snapshot.sevenDayResetAt]
  );
  const fullResetExpiresFormatted = useMemo(
    () => formatResetDateEs(snapshot.fullResetExpiresAt),
    [snapshot.fullResetExpiresAt]
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0a0a0a] text-[#eaeaea]">
      {/* Barra superior minimalista de 3 zonas */}
      <header className="flex h-[54px] shrink-0 items-center justify-between gap-8 border-b border-[#1f1f1f] bg-[#111111] px-6">
        <a
          href="#preview"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('preview');
          }}
          className="shrink-0 whitespace-nowrap text-[15px] font-semibold tracking-[-0.015em] text-[#f3f3f3]"
        >
          Gemini Quota
        </a>

        <nav className="flex items-center gap-6 text-[13px] font-medium">
          {(
            [
              { id: 'preview', label: 'Vista previa' },
              { id: 'package', label: 'Paquete Windows' },
              { id: 'guide', label: 'Guía' },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap py-1 transition-colors ${
                  active
                    ? 'border-b border-[#eaeaea] text-white'
                    : 'text-[#969696] hover:text-[#e5e5e5]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => updateConfig({ debugDrawerOpen: !config.debugDrawerOpen })}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#2f2f2f] bg-[#1a1a1a] px-3 py-1.5 text-[12px] font-medium text-[#eaeaea] transition-colors hover:bg-[#242424]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#a0a0a0]" />
            {config.debugDrawerOpen ? 'Ocultar panel' : 'Panel de pruebas'}
          </button>
        </div>
      </header>

      {/* Área principal */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {activeTab === 'preview' && (
          <main className="relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden bg-[#060606]">
            {/* Lienzo de escritorio oscuro de Windows 11 */}
            <div className="flex flex-1 flex-col items-start justify-between p-6 sm:p-8">
              <div className="max-w-[460px]">
                <h1 className="text-[18px] font-semibold tracking-[-0.015em] text-[#d8d8d8]">
                  Indicador de cuota en barra de tareas
                </h1>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#7c7c7c]">
                  Pasá el mouse sobre la mini-barra abajo a la derecha para abrir el panel flotante, hacé clic para fijarlo o clic derecho para el menú de bandeja.
                </p>
              </div>

              {appClosed && (
                <div className="self-center rounded-[8px] border border-[#2c2c2c] bg-[#161616] px-5 py-4 text-center">
                  <p className="text-[13px] text-[#d8d8d8]">
                    Vista previa cerrada desde el menú contextual.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAppClosed(false);
                      updateConfig({ widgetVisible: true });
                    }}
                    className="mt-3 cursor-pointer rounded-[6px] bg-[#42c867] px-4 py-1.5 text-[12px] font-semibold text-[#0b190f] hover:opacity-90"
                  >
                    Reabrir widget
                  </button>
                </div>
              )}

              <div aria-hidden="true" />
            </div>

            {/* Zona inferior anclada: popover + barra de tareas simulada */}
            {!appClosed && (
              <div
                className={`relative shrink-0 ${
                  config.showTaskbarChrome
                    ? 'w-full'
                    : 'mb-6 mr-6 flex flex-col items-end self-end'
                }`}
              >
                {/* Popover flotante alineado exactamente sobre la mini-barra */}
                {popoverOpen && (
                  <div
                    className={`z-30 ${
                      config.showTaskbarChrome
                        ? 'absolute right-[12px] bottom-[56px]'
                        : 'mb-[8px]'
                    }`}
                  >
                    <UsagePopover
                      snapshot={snapshot}
                      secondsSinceSuccess={secondsSinceSuccess}
                      reset5hFormatted={reset5hFormatted}
                      reset7dFormatted={reset7dFormatted}
                      fullResetExpiresFormatted={fullResetExpiresFormatted}
                      isPinned={config.popoverPinned}
                      onMouseEnter={cancelHidePopover}
                      onMouseLeave={scheduleHidePopover}
                    />
                  </div>
                )}

                <TaskbarWidget
                  snapshot={snapshot}
                  showTaskbarChrome={config.showTaskbarChrome}
                  widgetVisible={config.widgetVisible}
                  popoverOpen={popoverOpen}
                  currentTime={currentTime}
                  onMouseEnter={cancelHidePopover}
                  onMouseLeave={scheduleHidePopover}
                  onTogglePin={() => updateConfig({ popoverPinned: !config.popoverPinned })}
                  onContextMenu={openContextMenu}
                  onTrayChevronClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setContextMenu({
                      open: true,
                      x: rect.right,
                      y: rect.top - 8,
                    });
                  }}
                />
              </div>
            )}
          </main>
        )}

        {activeTab === 'package' && (
          <main className="min-w-0 flex-1 overflow-y-auto bg-[#0c0c0c]">
            <WindowsPackageView />
          </main>
        )}

        {activeTab === 'guide' && (
          <main className="min-w-0 flex-1 overflow-y-auto bg-[#0c0c0c]">
            <WindowsGuideView />
          </main>
        )}

        {/* Panel lateral de depuración (ocultable) */}
        <DebugDrawer
          open={config.debugDrawerOpen && activeTab === 'preview'}
          onClose={() => updateConfig({ debugDrawerOpen: false })}
          providerMode={providerMode}
          onProviderModeChange={handleProviderModeChange}
          activePreset={activePreset}
          onSelectPreset={handleSelectPreset}
          snapshot={snapshot}
          config={config}
          onUpdateConfig={updateConfig}
          onSimulateConsumption={handleSimulateConsumption}
          onManualPercentages={handleManualPercentages}
          onForceRefresh={handleForceRefresh}
          onResetReference={handleResetReference}
          jsonFileName={jsonFileName}
          onUploadJsonPayload={handleUploadJsonPayload}
          webhookStatus={webhookStatus}
          onSendTestWebhook={handleSendTestWebhook}
        />
      </div>

      {/* Menú contextual estilo Windows 11 */}
      <TrayContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        popoverPinned={config.popoverPinned}
        widgetVisible={config.widgetVisible}
        debugDrawerOpen={config.debugDrawerOpen}
        autoStartWindows={config.autoStartWindows}
        onClose={() => setContextMenu((prev) => ({ ...prev, open: false }))}
        onForceRefresh={handleForceRefresh}
        onTogglePin={() => updateConfig({ popoverPinned: !config.popoverPinned })}
        onToggleDebugDrawer={() =>
          updateConfig({ debugDrawerOpen: !config.debugDrawerOpen })
        }
        onToggleWidgetVisible={() =>
          updateConfig({ widgetVisible: !config.widgetVisible })
        }
        onToggleAutoStart={() =>
          updateConfig({ autoStartWindows: !config.autoStartWindows })
        }
        onResetReference={handleResetReference}
        onQuitPreview={() => setAppClosed(true)}
      />
    </div>
  );
}
