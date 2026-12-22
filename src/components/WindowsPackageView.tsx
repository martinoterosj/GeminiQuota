import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, Play, Puzzle } from 'lucide-react';
import {
  downloadAllInOneBat,
  downloadChromeExtensionZip,
  downloadWindowsZip,
  fetchWindowsPackageFiles,
  type WindowsPackageFile,
} from '../utils/windowsInstaller';

export function WindowsPackageView() {
  const [files, setFiles] = useState<WindowsPackageFile[]>([]);
  const [selectedName, setSelectedName] = useState<string>('Instalar_y_Ejecutar.bat');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<'all' | 'zip' | 'ext' | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetchWindowsPackageFiles()
      .then((list) => {
        if (!active) return;
        setFiles(list);
        if (list.length > 0) setSelectedName(list[0].name);
      })
      .catch(() => {
        if (!active) return;
        setError('No se pudo cargar el paquete de archivos Windows 11.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selected = files.find((f) => f.name === selectedName) ?? files[0];

  const downloadFile = (file: WindowsPackageFile) => {
    const content =
      file.name.endsWith('.bat') || file.name.endsWith('.ps1')
        ? file.content.replace(/\r?\n/g, '\r\n')
        : file.content;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleDownloadZip = async () => {
    setBusy('zip');
    setDownloadStatus(null);
    setError(null);
    try {
      const result = await downloadWindowsZip(files);
      setDownloadStatus(
        `ZIP generado (${result.fileCount} archivos · ${Math.round(result.sizeBytes / 1024)} KB).`
      );
    } catch {
      setError('No se pudo generar el ZIP en el navegador. Probá el instalador único (.ps1).');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadAllInOne = async () => {
    setBusy('all');
    setDownloadStatus(null);
    setError(null);
    try {
      const result = await downloadAllInOneBat(files);
      setDownloadStatus(
        `Instalador todo-en-uno listo (${result.fileCount} archivos embebidos · ${Math.round(result.sizeBytes / 1024)} KB). Hacé doble clic en Instalar_Todo_GeminiQuota.bat.`
      );
    } catch {
      setError('No se pudo generar el instalador todo-en-uno.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadExtension = async () => {
    setBusy('ext');
    setDownloadStatus(null);
    setError(null);
    try {
      const result = await downloadChromeExtensionZip();
      setDownloadStatus(
        `Extensión Chrome generada (${result.fileCount} archivos · ${Math.round(result.sizeBytes / 1024)} KB). Cargala en chrome://extensions en Modo desarrollador.`
      );
    } catch {
      setError('No se pudo generar el ZIP de la extensión de Chrome.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-3 px-6 py-10">
        <div className="h-6 w-64 rounded bg-[#1d1d1d]" />
        <div className="h-[460px] w-full rounded-[8px] border border-[#242424] bg-[#141414]" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1220px] flex-col gap-5 px-6 py-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f2f2f2]">
            Instalador Windows 11 (todo en un clic)
          </h1>
          <p className="mt-1 text-[13.5px] text-[#9b9b9b]">
            Descargá <span className="font-mono text-[#eaeaea]">Instalar_Todo_GeminiQuota.bat</span> y hacé doble clic: extrae la app y la extensión, instala <span className="font-mono text-[#eaeaea]">PyQt6</span>, crea los accesos directos y abre el widget sobre la barra de tareas.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDownloadExtension}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-[6px] border border-[#303030] bg-[#1a1a1a] px-3.5 py-2 text-[12.5px] font-medium text-[#eaeaea] transition-colors hover:bg-[#242424] disabled:opacity-60"
          >
            <Puzzle className="h-4 w-4 text-[#a0a0a0]" />
            {busy === 'ext' ? 'Generando...' : 'Extensión Chrome (.zip)'}
          </button>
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
            onClick={handleDownloadAllInOne}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-[6px] bg-[#42c867] px-4 py-2 text-[12.5px] font-semibold text-[#0b190f] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {busy === 'all' ? 'Generando...' : 'Instalador todo-en-uno (.bat)'}
          </button>
        </div>
      </div>

      {(error || downloadStatus) && (
        <p
          className={`rounded-[6px] border px-3.5 py-2.5 text-[12.5px] ${
            error
              ? 'border-[#e05a47]/40 bg-[#e05a47]/10 text-[#f3a498]'
              : 'border-[#42c867]/35 bg-[#42c867]/[0.08] text-[#bfecc9]'
          }`}
        >
          {error ?? downloadStatus}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[#1f1f1f] py-3 text-[12.5px] text-[#b0b0b0]">
        <span>1. Bajá <span className="font-mono text-[#eaeaea]">Instalar_Todo_GeminiQuota.bat</span></span>
        <span aria-hidden="true" className="text-[#4a4a4a]">·</span>
        <span>2. Doble clic (instala Python/PyQt6, crea accesos directos, deja la extensión lista y abre el widget)</span>
        <span aria-hidden="true" className="text-[#4a4a4a]">·</span>
        <span>Logs automáticos en <span className="font-mono text-[#eaeaea]">%LOCALAPPDATA%\GeminiQuotaWidget</span></span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
        {/* Lista de módulos */}
        <div className="overflow-hidden rounded-[8px] border border-[#262626] bg-[#141414]">
          <div className="border-b border-[#242424] px-4 py-2.5 text-[12px] font-medium text-[#9f9f9f]">
            Carpeta windows-app/ · {files.length} archivos
          </div>
          <div className="divide-y divide-[#1f1f1f]">
            {files.map((file) => {
              const active = file.name === selected?.name;
              return (
                <button
                  key={file.name}
                  type="button"
                  onClick={() => {
                    setSelectedName(file.name);
                    setCopied(false);
                  }}
                  className={`flex w-full cursor-pointer items-start gap-2.5 px-4 py-2.5 text-left transition-colors ${
                    active ? 'bg-[#222222] text-white' : 'text-[#c2c2c2] hover:bg-[#1a1a1a]'
                  }`}
                >
                  <FileCode2
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-[#42c867]' : 'text-[#7f7f7f]'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[12px]">{file.name}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[#8a8a8a]">
                      {file.role}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visor de código */}
        {selected && (
          <div className="flex min-w-0 flex-col overflow-hidden rounded-[8px] border border-[#262626] bg-[#101010]">
            <div className="flex items-center justify-between gap-3 border-b border-[#242424] bg-[#161616] px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-mono text-[12.5px] font-medium text-[#eaeaea]">
                  windows-app/{selected.name}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-[#303030] bg-[#1f1f1f] px-2.5 py-1 text-[11.5px] text-[#eaeaea] hover:bg-[#2a2a2a]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#42c867]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#a0a0a0]" />
                  )}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadFile(selected)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-[#303030] bg-[#1f1f1f] px-2.5 py-1 text-[11.5px] text-[#eaeaea] hover:bg-[#2a2a2a]"
                >
                  <Download className="h-3.5 w-3.5 text-[#a0a0a0]" />
                  Descargar
                </button>
              </div>
            </div>
            <pre className="max-h-[560px] overflow-auto p-4 font-mono text-[12px] leading-[1.6] text-[#d6d6d6]">
              <code>{selected.content}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
