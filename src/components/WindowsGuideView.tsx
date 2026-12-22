import { useState } from 'react';
import { Check, Copy, Download, Play } from 'lucide-react';
import { downloadAllInOneBat, downloadWindowsZip } from '../utils/windowsInstaller';

interface CommandBlockProps {
  id: string;
  title: string;
  description: string;
  command: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}

function CommandBlock({
  id,
  title,
  description,
  command,
  copiedId,
  onCopy,
}: CommandBlockProps) {
  return (
    <div className="border-t border-[#222222] pt-5">
      <div className="mb-2 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-[#f0f0f0]">{title}</h2>
          <p className="mt-0.5 text-[12.5px] text-[#969696]">{description}</p>
        </div>
        <button
          type="button"
          onClick={() => onCopy(id, command)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[5px] border border-[#2f2f2f] bg-[#1a1a1a] px-2.5 py-1 text-[11.5px] text-[#eaeaea] hover:bg-[#242424]"
        >
          {copiedId === id ? (
            <Check className="h-3.5 w-3.5 text-[#42c867]" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-[#a0a0a0]" />
          )}
          {copiedId === id ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-[6px] border border-[#252525] bg-[#101010] p-3.5 font-mono text-[12px] leading-[1.6] text-[#d9d9d9]">
        <code>{command}</code>
      </pre>
    </div>
  );
}

export function WindowsGuideView() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'zip' | 'ps1' | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadZip = async () => {
    setBusy('zip');
    try {
      await downloadWindowsZip();
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadAll = async () => {
    setBusy('ps1');
    try {
      await downloadAllInOneBat();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[900px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f2f2f2]">
            Guía rápida para Windows 11
          </h1>
          <p className="mt-1 text-[13.5px] text-[#9a9a9a]">
            Elegí el <span className="font-mono text-[#eaeaea]">.zip</span> o el instalador único <span className="font-mono text-[#eaeaea]">.ps1</span> (sin descomprimir), o seguí los pasos manuales.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDownloadZip}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-[6px] border border-[#303030] bg-[#1a1a1a] px-3.5 py-2 text-[12.5px] font-medium text-[#eaeaea] transition-colors hover:bg-[#242424] disabled:opacity-60"
          >
            <Download className="h-4 w-4 text-[#a0a0a0]" />
            {busy === 'zip' ? 'Generando...' : 'Paquete (.zip)'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDownloadAll}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-[6px] bg-[#42c867] px-4 py-2 text-[12.5px] font-semibold text-[#0b190f] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {busy === 'ps1' ? 'Generando...' : 'Instalador todo-en-uno (.bat)'}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        <div className="rounded-[8px] border border-[#2a2a2a] bg-[#141414] p-5">
          <h2 className="text-[15px] font-semibold text-[#f2f2f2]">
            Orden exacto de ejecución (carpeta descomprimida)
          </h2>
          <ol className="mt-3 space-y-2 text-[13px] leading-relaxed text-[#cfcfcf]">
            <li>
              <strong className="text-[#eaeaea]">1. Instalar_y_Ejecutar.bat</strong> — detecta/instala Python 3.12, crea <span className="font-mono text-[#eaeaea]">.venv</span>, instala <span className="font-mono text-[#eaeaea]">PyQt6</span>, crea el acceso directo en el Escritorio y abre el widget. <span className="text-[#969696]">(Genera install.log.)</span>
            </li>
            <li>
              <strong className="text-[#eaeaea]">2. Crear_Instalador_Setup.bat</strong> <span className="text-[#969696]">(opcional)</span> — compila el <span className="font-mono text-[#eaeaea]">.exe</span> y arma <span className="font-mono text-[#eaeaea]">installer_output\GeminiQuotaWidget-Setup.exe</span>. <span className="text-[#969696]">(Genera build_setup.log.)</span>
            </li>
            <li>
              <strong className="text-[#eaeaea]">3. GeminiQuotaWidget-Setup.exe</strong> <span className="text-[#969696]">(si hiciste el paso 2)</span> — instalador clásico Siguiente → Instalar → Finalizar.
            </li>
          </ol>
          <p className="mt-3 border-t border-[#242424] pt-3 text-[12px] text-[#9a9a9a]">
            Para abrirlo después sin reinstalar: usá el acceso directo del Escritorio o <span className="font-mono text-[#eaeaea]">Ejecutar.bat</span>. Si algo falla, se genera <span className="font-mono text-[#eaeaea]">install.log</span>, <span className="font-mono text-[#eaeaea]">build_setup.log</span> o <span className="font-mono text-[#eaeaea]">gemini_quota_widget.log</span> (también accesible desde el menú del tray → <em>Abrir archivo de log</em>).
          </p>
        </div>

        <CommandBlock
          id="run-pyw"
          title="01. Alternativa manual por PowerShell (.pyw)"
          description="Ejecutá estos comandos dentro de la carpeta descomprimida GeminiQuotaWidget-Win11."
          command={`cd "$HOME\\Downloads\\GeminiQuotaWidget-Win11"
py -3 -m venv .venv
.\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt
Start-Process .\\.venv\\Scripts\\pythonw.exe -ArgumentList "gemini_quota_widget.pyw"`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />

        <CommandBlock
          id="bridge-test"
          title="02. Probar el bridge HTTP localhost desde PowerShell"
          description="Actualiza en vivo los porcentajes de la mini-barra y el popover desde cualquier script o extensión."
          command={`Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47621/usage" \`
  -ContentType "application/json" \`
  -Body '{"fiveHourPercent": 82, "sevenDayPercent": 41, "paceOverride": "Rápido"}'`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />

        <CommandBlock
          id="exe-pyinstaller"
          title="03. Generar ejecutable .exe nativo (PyInstaller)"
          description="Ejecutalo dentro de GeminiQuotaWidget-Win11 para crear dist\\GeminiQuotaWidget.exe."
          command={`.\\.venv\\Scripts\\python.exe -m pip install pyinstaller
.\\.venv\\Scripts\\python.exe -m PyInstaller --noconsole --onefile --name GeminiQuotaWidget gemini_quota_widget.pyw`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />

        <CommandBlock
          id="exe-pywebview"
          title="04. Alternativa web híbrida con PyWebView2"
          description="Envuelve la interfaz web compilada (dist/) usando WebView2 integrado en Windows 11."
          command={`npm run build
pip install pywebview pyinstaller
pyinstaller --noconsole --onefile --add-data "dist;dist" --name GeminiQuotaWebView windows-app\\pywebview_launcher.py`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />

        <CommandBlock
          id="exe-tauri"
          title="05. Alternativa Tauri (binario liviano)"
          description="Ideal si querés un instalador mínimo con ventana transparente siempre visible."
          command={`npm run build
npm install -D @tauri-apps/cli
npx tauri init
# En tauri.conf.json: frontendDist = "../dist", decorations = false, alwaysOnTop = true
npx tauri build`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />

        <CommandBlock
          id="exe-electron"
          title="06. Alternativa Electron"
          description="Empaqueta la app como ejecutable portable para Windows 11."
          command={`npm install -D electron electron-builder
# BrowserWindow({ frame: false, alwaysOnTop: true, width: 192, height: 48 })
npx electron-builder --win portable`}
          copiedId={copiedId}
          onCopy={handleCopy}
        />
      </div>
    </div>
  );
}
