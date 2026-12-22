import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Explicit allowlist for downloadable Windows 11 package files (prevents path traversal)
const WINDOWS_PACKAGE_FILES = [
  { name: 'Instalar_y_Ejecutar.bat', role: 'Instalador 1-clic: Python, .venv, PyQt6 y acceso directo' },
  { name: 'Crear_Instalador_Setup.bat', role: 'Genera GeminiQuotaWidget-Setup.exe (asistente comercial)' },
  { name: 'GeminiQuotaWidget_Setup.iss', role: 'Script Inno Setup 6 (Siguiente → Instalar → Desinstalar)' },
  { name: 'Ejecutar.bat', role: 'Lanzador rápido en segundo plano (sin consola)' },
  { name: 'Compilar_EXE.bat', role: 'Genera GeminiQuotaWidget.exe con PyInstaller' },
  { name: 'instalar.ps1', role: 'Script PowerShell auxiliar para dependencias y acceso directo' },
  { name: 'Desinstalar.bat', role: 'Elimina auto-inicio, acceso directo y .venv' },
  { name: 'gemini_quota_widget.pyw', role: 'Archivo principal (.pyw) con tray, auto-inicio y docking' },
  { name: 'taskbar_widget.py', role: 'Mini-barra sin bordes acoplada sobre la barra de tareas' },
  { name: 'usage_popover.py', role: 'Panel flotante al hover (#1F1F1F) y caja de predicción' },
  { name: 'usage_engine.py', role: 'Cálculo de ventanas móviles (5h/7d) y ritmo de uso' },
  { name: 'usage_providers.py', role: 'Simulación, JSON local y servidor HTTP 127.0.0.1:47621' },
  { name: 'debug_drawer.py', role: 'Panel lateral opcional de depuración y configuración' },
  { name: 'pywebview_launcher.py', role: 'Alternativa híbrida WebView2 para empaquetar UI web' },
  { name: 'sample_usage_logs.json', role: 'Ejemplo de logs locales para probar ventana móvil' },
  { name: 'requirements.txt', role: 'Dependencias Python (PyQt6)' },
  { name: 'README_WINDOWS.md', role: 'Guía rápida con comandos para .pyw y .exe' },
] as const;

const CHROME_EXTENSION_FILES = [
  'manifest.json',
  'content.js',
  'background.js',
  'popup.html',
  'popup.js',
  'README_CHROME.md',
] as const;

interface BridgeState {
  hasData: boolean;
  receivedCount: number;
  lastPayloadAt: string | null;
  override: {
    fiveHourPercent?: number;
    sevenDayPercent?: number;
    fiveHourResetAt?: string;
    sevenDayResetAt?: string;
    fullResetCount?: number;
    fullResetExpiresAt?: string;
    paceOverride?: 'Bajo' | 'Moderado' | 'Rápido';
    predictionTextOverride?: string;
    accountName?: string;
    offline?: boolean;
    burnRate5hPerHour?: number;
    burnRate7dPerHour?: number;
  } | null;
  logs: {
    accountName?: string;
    metric?: 'tokens' | 'requests';
    fiveHourBudgetTokens?: number;
    sevenDayBudgetTokens?: number;
    events: Array<{
      timestamp: string;
      tokens?: number;
      requests?: number;
      model?: string;
      source?: string;
    }>;
  } | null;
}

const bridgeState: BridgeState = {
  hasData: false,
  receivedCount: 0,
  lastPayloadAt: null,
  override: {
    fiveHourPercent: 94,
    sevenDayPercent: 45,
    paceOverride: 'Rápido',
    predictionTextOverride:
      'Probablemente se agotará antes del reinicio · en aproximadamente 1 día',
    burnRate5hPerHour: 1.8,
    burnRate7dPerHour: 1.9,
  },
  logs: null,
};

function sanitizePct(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(0, Math.min(100, Math.round(n)));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/usage/state', (_req, res) => {
    res.json(bridgeState);
  });

  app.post('/api/usage/webhook', (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ ok: false, error: 'Se esperaba un objeto JSON.' });
      return;
    }

    bridgeState.hasData = true;
    bridgeState.receivedCount += 1;
    bridgeState.lastPayloadAt = new Date().toISOString();

    if (Array.isArray(body.events)) {
      const sanitizedEvents = body.events
        .slice(0, 2000)
        .filter((ev: unknown) => ev && typeof ev === 'object' && 'timestamp' in ev)
        .map((ev: Record<string, unknown>) => ({
          timestamp: String(ev.timestamp),
          tokens: Number.isFinite(Number(ev.tokens)) ? Math.max(0, Number(ev.tokens)) : 0,
          requests: Number.isFinite(Number(ev.requests)) ? Math.max(0, Number(ev.requests)) : 1,
          model: typeof ev.model === 'string' ? ev.model.slice(0, 64) : undefined,
          source: typeof ev.source === 'string' ? ev.source.slice(0, 64) : undefined,
        }));

      bridgeState.logs = {
        accountName: typeof body.accountName === 'string' ? body.accountName.slice(0, 80) : undefined,
        metric: body.metric === 'requests' ? 'requests' : 'tokens',
        fiveHourBudgetTokens: Number.isFinite(Number(body.fiveHourBudgetTokens))
          ? Math.max(1000, Number(body.fiveHourBudgetTokens))
          : undefined,
        sevenDayBudgetTokens: Number.isFinite(Number(body.sevenDayBudgetTokens))
          ? Math.max(5000, Number(body.sevenDayBudgetTokens))
          : undefined,
        events: sanitizedEvents,
      };
      bridgeState.override = null;
    } else {
      const allowedPaces = ['Bajo', 'Moderado', 'Rápido'] as const;
      const pace = allowedPaces.includes(body.paceOverride) ? body.paceOverride : undefined;
      bridgeState.logs = null;
      bridgeState.override = {
        fiveHourPercent: sanitizePct(body.fiveHourPercent) ?? bridgeState.override?.fiveHourPercent ?? 94,
        sevenDayPercent: sanitizePct(body.sevenDayPercent) ?? bridgeState.override?.sevenDayPercent ?? 45,
        fiveHourResetAt:
          typeof body.fiveHourResetAt === 'string' ? body.fiveHourResetAt.slice(0, 40) : undefined,
        sevenDayResetAt:
          typeof body.sevenDayResetAt === 'string' ? body.sevenDayResetAt.slice(0, 40) : undefined,
        fullResetCount: Number.isFinite(Number(body.fullResetCount))
          ? Math.max(0, Math.min(99, Math.round(Number(body.fullResetCount))))
          : undefined,
        fullResetExpiresAt:
          typeof body.fullResetExpiresAt === 'string'
            ? body.fullResetExpiresAt.slice(0, 40)
            : undefined,
        paceOverride: pace,
        predictionTextOverride:
          typeof body.predictionTextOverride === 'string'
            ? body.predictionTextOverride.slice(0, 180)
            : undefined,
        accountName:
          typeof body.accountName === 'string' ? body.accountName.slice(0, 80) : undefined,
        offline: Boolean(body.offline),
        burnRate5hPerHour: Number.isFinite(Number(body.burnRate5hPerHour))
          ? Math.max(0, Number(body.burnRate5hPerHour))
          : undefined,
        burnRate7dPerHour: Number.isFinite(Number(body.burnRate7dPerHour))
          ? Math.max(0, Number(body.burnRate7dPerHour))
          : undefined,
      };
    }

    res.json({ ok: true, state: bridgeState });
  });

  app.post('/api/usage/reset', (_req, res) => {
    bridgeState.hasData = false;
    bridgeState.receivedCount = 0;
    bridgeState.lastPayloadAt = null;
    bridgeState.logs = null;
    bridgeState.override = {
      fiveHourPercent: 94,
      sevenDayPercent: 45,
      paceOverride: 'Rápido',
      predictionTextOverride:
        'Probablemente se agotará antes del reinicio · en aproximadamente 1 día',
      burnRate5hPerHour: 1.8,
      burnRate7dPerHour: 1.9,
    };
    res.json({ ok: true, state: bridgeState });
  });

  app.get('/api/windows-package', (_req, res) => {
    const baseDir = path.resolve(__dirname, 'windows-app');
    const files = WINDOWS_PACKAGE_FILES.map((entry) => {
      const target = path.join(baseDir, entry.name);
      const exists = fs.existsSync(target);
      return {
        name: entry.name,
        role: entry.role,
        content: exists ? fs.readFileSync(target, 'utf-8') : '',
      };
    });
    res.json({ files });
  });

  app.get('/api/windows-package.zip', async (_req, res) => {
    try {
      const baseDir = path.resolve(__dirname, 'windows-app');
      const zip = new JSZip();

      for (const entry of WINDOWS_PACKAGE_FILES) {
        const target = path.join(baseDir, entry.name);
        if (!fs.existsSync(target)) continue;
        let content = fs.readFileSync(target, 'utf-8');
        if (
          entry.name.endsWith('.bat') ||
          entry.name.endsWith('.ps1') ||
          entry.name.endsWith('.iss')
        ) {
          content = content.replace(/\r?\n/g, '\r\n');
        }
        zip.file(`GeminiQuotaWidget-Win11/${entry.name}`, content, {
          dosPermissions: 0x20,
          createFolders: false,
          compression: 'STORE',
        });
      }

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        platform: 'DOS',
        compression: 'STORE',
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="GeminiQuotaWidget-Win11.zip"'
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      console.error('Error generating ZIP package:', err);
      res.status(500).json({ ok: false, error: 'No se pudo generar el instalador ZIP.' });
    }
  });

  app.get('/api/chrome-extension', (_req, res) => {
    const baseDir = path.resolve(__dirname, 'chrome-extension');
    const files = CHROME_EXTENSION_FILES.map((name) => {
      const target = path.join(baseDir, name);
      return {
        name,
        content: fs.existsSync(target) ? fs.readFileSync(target, 'utf-8') : '',
      };
    });
    res.json({ files });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gemini Quota server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
