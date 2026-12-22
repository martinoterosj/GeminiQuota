param(
    [switch]$SkipPip
)

$ErrorActionPreference = "Stop"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $AppDir

Write-Host ""
Write-Host "Gemini Quota Widget · Configuración de Windows 11" -ForegroundColor Green

if (-not $SkipPip) {
    $pyCmd = if (Get-Command py -ErrorAction SilentlyContinue) { "py" } elseif (Get-Command python -ErrorAction SilentlyContinue) { "python" } else { $null }
    if (-not $pyCmd) {
        throw "No se encontró Python 3. Instalalo desde python.org o ejecutá Instalar_y_Ejecutar.bat."
    }

    if (-not (Test-Path "$AppDir\.venv\Scripts\python.exe")) {
        Write-Host "[1/2] Creando entorno virtual .venv..."
        if ($pyCmd -eq "py") {
            & py -3 -m venv "$AppDir\.venv"
        } else {
            & python -m venv "$AppDir\.venv"
        }
    }

    Write-Host "[2/2] Instalando dependencias (PyQt6)..."
    & "$AppDir\.venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
    & "$AppDir\.venv\Scripts\python.exe" -m pip install -r "$AppDir\requirements.txt"
}

$PythonW = Join-Path $AppDir ".venv\Scripts\pythonw.exe"
$ScriptPath = Join-Path $AppDir "gemini_quota_widget.pyw"

if (-not (Test-Path $PythonW)) {
    throw "No se encontró $PythonW. Ejecutá primero Instalar_y_Ejecutar.bat."
}

$DesktopPath = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopPath "Gemini Quota Widget.lnk"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $PythonW
$Shortcut.Arguments = "`"$ScriptPath`""
$Shortcut.WorkingDirectory = $AppDir
$Shortcut.Description = "Indicador de cuota de Gemini en la barra de tareas de Windows 11"
$Shortcut.Save()

Write-Host "[OK] Acceso directo creado en: $ShortcutPath" -ForegroundColor Cyan

if (-not $SkipPip) {
    Start-Process -FilePath $PythonW -ArgumentList "`"$ScriptPath`"" -WorkingDirectory $AppDir
    Write-Host "[OK] Widget iniciado en la barra de tareas." -ForegroundColor Green
}
