import JSZip from 'jszip';

export interface WindowsPackageFile {
  name: string;
  role: string;
  content: string;
}

function normalizeForWindows(file: WindowsPackageFile): string {
  if (
    file.name.endsWith('.bat') ||
    file.name.endsWith('.ps1') ||
    file.name.endsWith('.iss')
  ) {
    return file.content.replace(/\r?\n/g, '\r\n');
  }
  return file.content;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Keep blob URL alive long enough for Chromium / iframe download managers to flush
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function fetchWindowsPackageFiles(): Promise<WindowsPackageFile[]> {
  const res = await fetch('/api/windows-package', { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { files: WindowsPackageFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

/**
 * Generates a maximally Windows-Explorer-compatible ZIP client-side via Blob.
 * Uses DOS platform metadata, explicit archive attribute (0x20), STORE compression,
 * and avoids an empty explicit root folder record.
 */
export async function downloadWindowsZip(
  existingFiles?: WindowsPackageFile[]
): Promise<{ sizeBytes: number; fileCount: number }> {
  const files = existingFiles && existingFiles.length > 0
    ? existingFiles
    : await fetchWindowsPackageFiles();

  if (files.length === 0) {
    throw new Error('No hay archivos para empaquetar.');
  }

  const zip = new JSZip();
  for (const file of files) {
    const content = normalizeForWindows(file);
    zip.file(`GeminiQuotaWidget-Win11/${file.name}`, content, {
      dosPermissions: 0x20,
      createFolders: false,
      compression: 'STORE',
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    platform: 'DOS',
    compression: 'STORE',
    mimeType: 'application/zip',
  });

  if (blob.size < 1000) {
    throw new Error('El archivo ZIP generado está incompleto.');
  }

  triggerBlobDownload(blob, 'GeminiQuotaWidget-Win11.zip');
  return { sizeBytes: blob.size, fileCount: files.length };
}

/**
 * Generates a single self-extracting PowerShell installer (.ps1) with all source files
 * embedded as UTF-8 Base64. Completely bypasses ZIP extraction issues on Windows 11.
 */
export async function downloadSingleFileInstaller(
  existingFiles?: WindowsPackageFile[]
): Promise<{ sizeBytes: number; fileCount: number }> {
  const files = existingFiles && existingFiles.length > 0
    ? existingFiles
    : await fetchWindowsPackageFiles();

  if (files.length === 0) {
    throw new Error('No hay archivos para empaquetar.');
  }

  const entries = files
    .map((file) => {
      const normalized = normalizeForWindows(file);
      const b64 = utf8ToBase64(normalized);
      return `    "${file.name}" = "${b64}"`;
    })
    .join('\r\n');

  const script = [
    '$ErrorActionPreference = "Stop"',
    '$TargetDir = Join-Path $env:LOCALAPPDATA "GeminiQuotaWidget"',
    'New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null',
    'Write-Host "Extrayendo archivos en $TargetDir..." -ForegroundColor Cyan',
    '',
    '$Files = @{',
    entries,
    '}',
    '',
    'foreach ($name in $Files.Keys) {',
    '    $dest = Join-Path $TargetDir $name',
    '    $bytes = [System.Convert]::FromBase64String($Files[$name])',
    '    [System.IO.File]::WriteAllBytes($dest, $bytes)',
    '}',
    '',
    'Write-Host "Ejecutando instalador de dependencias (PyQt6 + acceso directo)..." -ForegroundColor Green',
    'Set-Location $TargetDir',
    '& "$TargetDir\\instalar.ps1"',
    '',
  ].join('\r\n');

  const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, 'Instalar_GeminiQuotaWidget.ps1');
  return { sizeBytes: blob.size, fileCount: files.length };
}

export async function downloadChromeExtensionZip(): Promise<{
  sizeBytes: number;
  fileCount: number;
}> {
  const res = await fetch('/api/chrome-extension', { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { files: Array<{ name: string; content: string }> };
  const files = Array.isArray(data.files) ? data.files : [];
  if (files.length === 0) throw new Error('No hay archivos de la extensión.');

  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.content, {
      dosPermissions: 0x20,
      createFolders: false,
      compression: 'STORE',
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    platform: 'DOS',
    compression: 'STORE',
    mimeType: 'application/zip',
  });

  triggerBlobDownload(blob, 'GeminiQuotaExtension-Chrome.zip');
  return { sizeBytes: blob.size, fileCount: files.length };
}

function chunkString(str: string, size: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < str.length; i += size) {
    chunks.push(str.slice(i, i + size));
  }
  return chunks;
}

/**
 * Generates a single self-contained double-click .bat installer embedding BOTH
 * the full Windows 11 PyQt6 app AND the Chrome extension (no ZIP, no PowerShell typing).
 */
export async function downloadAllInOneBat(
  existingWinFiles?: WindowsPackageFile[]
): Promise<{ sizeBytes: number; fileCount: number }> {
  const winFiles =
    existingWinFiles && existingWinFiles.length > 0
      ? existingWinFiles
      : await fetchWindowsPackageFiles();

  const extRes = await fetch('/api/chrome-extension', { cache: 'no-store' });
  if (!extRes.ok) throw new Error(`HTTP ${extRes.status}`);
  const extData = (await extRes.json()) as { files: Array<{ name: string; content: string }> };
  const extFiles = Array.isArray(extData.files) ? extData.files : [];

  const fileMapEntries: string[] = [];
  for (const file of winFiles) {
    const content = normalizeForWindows(file);
    fileMapEntries.push(`    @{ p = "app\\${file.name}"; b = "${utf8ToBase64(content)}" }`);
  }
  for (const file of extFiles) {
    fileMapEntries.push(`    @{ p = "extension\\${file.name}"; b = "${utf8ToBase64(file.content)}" }`);
  }

  const psScript = [
    '$ErrorActionPreference = "Stop"',
    '$RootDir = Join-Path $env:LOCALAPPDATA "GeminiQuotaWidget"',
    '$AppDir = Join-Path $RootDir "app"',
    '$ExtDir = Join-Path $RootDir "extension"',
    '$LogFile = Join-Path $RootDir "install.log"',
    'New-Item -ItemType Directory -Force -Path $AppDir | Out-Null',
    'New-Item -ItemType Directory -Force -Path $ExtDir | Out-Null',
    '',
    'function Log($msg) {',
    '    $line = "[$(Get-Date -Format HH:mm:ss)] $msg"',
    '    Write-Host $line',
    '    Add-Content -Path $LogFile -Value $line -Encoding UTF8',
    '}',
    '',
    'Set-Content -Path $LogFile -Value "=== Instalador Todo-en-Uno Gemini Quota Widget ===" -Encoding UTF8',
    'try {',
    '    Log "Extrayendo app y extension en $RootDir..."',
    '    $Items = @(',
    fileMapEntries.join(',\r\n'),
    '    )',
    '    foreach ($item in $Items) {',
    '        $dest = Join-Path $RootDir $item.p',
    '        $bytes = [System.Convert]::FromBase64String($item.b)',
    '        [System.IO.File]::WriteAllBytes($dest, $bytes)',
    '    }',
    '',
    '    function Find-Python {',
    '        $candidates = @(',
    '            (Join-Path $env:LOCALAPPDATA "Programs\\Python\\Python313\\python.exe"),',
    '            (Join-Path $env:LOCALAPPDATA "Programs\\Python\\Python312\\python.exe"),',
    '            (Join-Path $env:LOCALAPPDATA "Programs\\Python\\Python311\\python.exe"),',
    '            (Join-Path $env:ProgramFiles "Python313\\python.exe"),',
    '            (Join-Path $env:ProgramFiles "Python312\\python.exe"),',
    '            (Join-Path $env:ProgramFiles "Python311\\python.exe")',
    '        )',
    '        foreach ($c in $candidates) {',
    '            if (Test-Path $c) { return $c }',
    '        }',
    '        $cmd = Get-Command python -ErrorAction SilentlyContinue',
    '        if ($cmd) {',
    '            $ver = & $cmd.Source --version 2>&1',
    '            if ($LASTEXITCODE -eq 0 -and "$ver" -match "Python 3") { return $cmd.Source }',
    '        }',
    '        return $null',
    '    }',
    '',
    '    $PyExe = Find-Python',
    '    if (-not $PyExe) {',
    '        Log "Python 3 no encontrado. Instalando Python 3.12 con winget..."',
    '        & winget install --id Python.Python.3.12 -e --source winget --accept-package-agreements --accept-source-agreements',
    '        $PyExe = Find-Python',
    '    }',
    '    if (-not $PyExe) { throw "No se pudo encontrar ni instalar Python 3." }',
    '    Log "Usando Python: $PyExe"',
    '',
    '    $VenvPy = Join-Path $AppDir ".venv\\Scripts\\python.exe"',
    '    $VenvPyW = Join-Path $AppDir ".venv\\Scripts\\pythonw.exe"',
    '    if (-not (Test-Path $VenvPy)) {',
    '        Log "Creando entorno virtual .venv..."',
    '        & $PyExe -m venv (Join-Path $AppDir ".venv")',
    '    }',
    '',
    '    Log "Instalando PyQt6..."',
    '    & $VenvPy -m pip install --upgrade pip --quiet',
    '    & $VenvPy -m pip install -r (Join-Path $AppDir "requirements.txt")',
    '    if ($LASTEXITCODE -ne 0) { throw "Fallo la instalacion de PyQt6." }',
    '',
    '    Log "Creando accesos directos (Escritorio y Menu Inicio)..."',
    '    $Wsh = New-Object -ComObject WScript.Shell',
    '    $ScriptPath = Join-Path $AppDir "gemini_quota_widget.pyw"',
    '    foreach ($dir in @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs"))) {',
    '        $lnk = $Wsh.CreateShortcut((Join-Path $dir "Gemini Quota Widget.lnk"))',
    '        $lnk.TargetPath = $VenvPyW',
    '        $lnk.Arguments = "`"$ScriptPath`""',
    '        $lnk.WorkingDirectory = $AppDir',
    '        $lnk.Description = "Gemini Quota Widget para Windows 11"',
    '        $lnk.Save()',
    '    }',
    '',
    '    Log "Iniciando Gemini Quota Widget..."',
    '    Start-Process -FilePath $VenvPyW -ArgumentList "`"$ScriptPath`"" -WorkingDirectory $AppDir',
    '',
    '    Log "Listo! Carpeta de la extension Chrome: $ExtDir"',
    '    Write-Host ""',
    '    Write-Host "INSTALACION COMPLETA!" -ForegroundColor Green',
    '    Write-Host "1) El widget ya se abrio abajo a la derecha (sobre la barra de tareas)." -ForegroundColor Cyan',
    '    Write-Host "2) Carpeta de la extension Chrome lista en: $ExtDir" -ForegroundColor Cyan',
    '    Write-Host "   (Si todavia no la cargaste: en chrome://extensions elegi Cargar descomprimida y pega esa ruta)" -ForegroundColor Gray',
    '    Start-Process "explorer.exe" $ExtDir',
    '    Start-Sleep -Seconds 3',
    '} catch {',
    '    Log "ERROR: $_"',
    '    Start-Process "notepad.exe" $LogFile',
    '    Read-Host "Presiona Enter para cerrar"',
    '    exit 1',
    '}',
  ].join('\r\n');

  const payloadLines = chunkString(utf8ToBase64(psScript), 76);

  const batContent = [
    '@echo off',
    'chcp 65001 >nul',
    'title Instalador Todo-en-Uno · Gemini Quota Widget',
    'echo.',
    'echo Preparando instalador de Gemini Quota Widget...',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$lines = Get-Content -LiteralPath \'%~f0\' -Encoding UTF8; $idx = [Array]::IndexOf($lines, \'#__PAYLOAD__\'); $b64 = ($lines[($idx+1)..($lines.Length-1)] -join \'\'); $ps = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64)); $tmp = Join-Path $env:TEMP \'gq_install_all.ps1\'; [System.IO.File]::WriteAllText($tmp, $ps, [System.Text.Encoding]::UTF8); & $tmp"',
    'if errorlevel 1 pause',
    'goto :EOF',
    '#__PAYLOAD__',
    ...payloadLines,
    '',
  ].join('\r\n');

  const blob = new Blob([batContent], { type: 'application/octet-stream' });
  triggerBlobDownload(blob, 'Instalar_Todo_GeminiQuota.bat');
  return { sizeBytes: blob.size, fileCount: winFiles.length + extFiles.length };
}
