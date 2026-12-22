@echo off
chcp 65001 >nul
title Desinstalar · Gemini Quota Widget

cd /d "%~dp0"

echo Eliminando entrada de inicio automático (si existe)...
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "GeminiQuotaWidget" /f >nul 2>nul

echo Eliminando acceso directo del Escritorio...
powershell -NoProfile -Command "$p = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Gemini Quota Widget.lnk'; if (Test-Path $p) { Remove-Item $p -Force }"

if exist ".venv" (
    echo Eliminando entorno virtual (.venv)...
    rmdir /s /q ".venv"
)

echo.
echo [OK] Limpieza completada. Podés borrar esta carpeta si no la necesitás.
pause
