@echo off
chcp 65001 >nul
title Compilar EXE · Gemini Quota Widget

cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [!] Primero ejecutá Instalar_y_Ejecutar.bat para crear el entorno virtual e instalar PyQt6.
    pause
    exit /b 1
)

echo [1/2] Instalando PyInstaller en .venv...
".venv\Scripts\python.exe" -m pip install --upgrade pyinstaller

echo.
echo [2/2] Compilando GeminiQuotaWidget.exe (sin consola)...
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean --noconsole --onefile --name GeminiQuotaWidget gemini_quota_widget.pyw

if errorlevel 1 (
    echo [X] Ocurrió un error durante la compilación.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   [OK] Ejecutable generado en:
echo   %~dp0dist\GeminiQuotaWidget.exe
echo ========================================================
explorer "%~dp0dist"
pause
