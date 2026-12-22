@echo off
chcp 65001 >nul
setlocal
title Generar Instalador Comercial · GeminiQuotaWidget-Setup.exe

cd /d "%~dp0"
set "LOG=%~dp0build_setup.log"

echo ============================================================ > "%LOG%"
echo [INICIO BUILD] %DATE% %TIME% >> "%LOG%"
echo Directorio: %CD% >> "%LOG%"
echo OS: %OS% | Processor: %PROCESSOR_ARCHITECTURE% >> "%LOG%"
echo LocalAppData: %LocalAppData% >> "%LOG%"
echo ============================================================ >> "%LOG%"

echo.
echo ============================================================
echo   Generador de Instalador Comercial (GeminiQuotaWidget-Setup.exe)
echo   Log: %LOG%
echo ============================================================
echo.

:: 1. Asegurar .venv y PyQt6
if not exist ".venv\Scripts\python.exe" (
    echo [1/4] Preparando Python y dependencias...
    echo [1/4] Llamando Instalar_y_Ejecutar.bat SILENT... >> "%LOG%"
    call "%~dp0Instalar_y_Ejecutar.bat" SILENT
    echo [1/4] Retorno Instalar_y_Ejecutar.bat errorlevel=%errorlevel% >> "%LOG%"
    if exist "%~dp0install.log" (
        echo --- CONTENIDO DE install.log --- >> "%LOG%"
        type "%~dp0install.log" >> "%LOG%"
        echo --- FIN DE install.log --- >> "%LOG%"
    )
    if errorlevel 1 (
        echo [X] No se pudo preparar el entorno Python. Revisá: %LOG%
        start notepad.exe "%LOG%"
        pause
        exit /b 1
    )
) else (
    echo [1/4] Entorno .venv listo.
    echo [1/4] Entorno .venv ya existe. >> "%LOG%"
)

if not exist ".venv\Scripts\python.exe" (
    echo [X] .venv\Scripts\python.exe no existe tras paso 1. >> "%LOG%"
    echo [X] No se encontró .venv\Scripts\python.exe. Revisá: %LOG%
    start notepad.exe "%LOG%"
    pause
    exit /b 1
)

echo [DEBUG] Versiones dentro de .venv: >> "%LOG%"
".venv\Scripts\python.exe" --version >> "%LOG%" 2>&1
dir /b "%CD%" >> "%LOG%" 2>&1

:: 2. Compilar EXE con PyInstaller
echo [2/4] Instalando PyInstaller y compilando GeminiQuotaWidget.exe...
echo [2/4] Instalando PyInstaller... >> "%LOG%"
".venv\Scripts\python.exe" -m pip install --upgrade pyinstaller >> "%LOG%" 2>&1
if errorlevel 1 (
    echo [X] Error instalando PyInstaller. >> "%LOG%"
    echo [X] Error instalando PyInstaller. Revisá: %LOG%
    start notepad.exe "%LOG%"
    pause
    exit /b 1
)

echo [2/4] Ejecutando PyInstaller... >> "%LOG%"
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean --noconsole --onefile --name GeminiQuotaWidget gemini_quota_widget.pyw >> "%LOG%" 2>&1
if errorlevel 1 (
    echo [X] Error compilando GeminiQuotaWidget.exe. >> "%LOG%"
    echo [X] Error compilando GeminiQuotaWidget.exe. Revisá: %LOG%
    start notepad.exe "%LOG%"
    pause
    exit /b 1
)

:: 3. Verificar o instalar Inno Setup 6
call :FIND_ISCC
if "%ISCC%"=="" (
    echo [3/4] Instalando Inno Setup 6 vía winget...
    echo [3/4] Instalando Inno Setup 6 con winget... >> "%LOG%"
    winget install --id JRSoftware.InnoSetup -e --source winget --accept-package-agreements --accept-source-agreements >> "%LOG%" 2>&1
    echo winget InnoSetup errorlevel: %errorlevel% >> "%LOG%"
    call :FIND_ISCC
)

if "%ISCC%"=="" (
    echo [AVISO] No se encontro ISCC.exe tras winget. >> "%LOG%"
    echo [AVISO] No se encontró Inno Setup automáticamente.
    echo         Revisá el log: %LOG%
    echo         Tu ejecutable ya quedó listo en: %~dp0dist\GeminiQuotaWidget.exe
    start notepad.exe "%LOG%"
    if exist "%~dp0dist" explorer "%~dp0dist"
    pause
    exit /b 1
)

:: 4. Compilar instalador comercial Setup.exe
echo [4/4] Generando GeminiQuotaWidget-Setup.exe con "%ISCC%"...
echo [4/4] ISCC: "%ISCC%" >> "%LOG%"
"%ISCC%" "GeminiQuotaWidget_Setup.iss" >> "%LOG%" 2>&1
if errorlevel 1 (
    echo [X] Error generando GeminiQuotaWidget-Setup.exe. >> "%LOG%"
    echo [X] Error generando GeminiQuotaWidget-Setup.exe. Revisá: %LOG%
    start notepad.exe "%LOG%"
    pause
    exit /b 1
)

echo [OK] Build completado %DATE% %TIME% >> "%LOG%"
echo.
echo ============================================================
echo   [OK] Instalador comercial listo en:
echo   %~dp0installer_output\GeminiQuotaWidget-Setup.exe
echo   Log guardado en: %LOG%
echo ============================================================
explorer "%~dp0installer_output"
pause
exit /b 0

:FIND_ISCC
set "ISCC="
if exist "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" set "ISCC=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
if "%ISCC%"=="" if exist "C:\Program Files\Inno Setup 6\ISCC.exe" set "ISCC=C:\Program Files\Inno Setup 6\ISCC.exe"
if "%ISCC%"=="" if exist "%LocalAppData%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LocalAppData%\Programs\Inno Setup 6\ISCC.exe"
exit /b 0
