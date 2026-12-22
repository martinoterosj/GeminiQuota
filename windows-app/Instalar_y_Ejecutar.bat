@echo off
chcp 65001 >nul
setlocal
title Instalador · Gemini Quota Widget para Windows 11

set "MODE=%~1"
cd /d "%~dp0"
set "LOG=%~dp0install.log"

echo ======================================================== > "%LOG%"
echo [INICIO] %DATE% %TIME% >> "%LOG%"
echo Directorio: %CD% >> "%LOG%"
echo Modo: %MODE% >> "%LOG%"
echo LocalAppData: %LocalAppData% >> "%LOG%"
echo ProgramFiles: %ProgramFiles% >> "%LOG%"
echo PATH: %PATH% >> "%LOG%"
echo ======================================================== >> "%LOG%"

echo.
echo ========================================================
echo   Gemini Quota Widget · Instalador para Windows 11
echo   Log: %LOG%
echo ========================================================
echo.

call :FIND_PYTHON
if "%PY_EXE%"=="" (
    echo [AVISO] No se encontró Python 3. Instalando Python 3.12 con winget...
    echo [AVISO] No se encontro Python 3. Ejecutando winget... >> "%LOG%"
    where winget >> "%LOG%" 2>&1
    if %errorlevel%==0 (
        winget install --id Python.Python.3.12 -e --source winget --accept-package-agreements --accept-source-agreements >> "%LOG%" 2>&1
        echo winget errorlevel: %errorlevel% >> "%LOG%"
        call :FIND_PYTHON
    ) else (
        echo [X] winget no disponible. >> "%LOG%"
    )
)

if "%PY_EXE%"=="" (
    echo [X] No se pudo localizar Python 3 automáticamente. >> "%LOG%"
    echo [X] No se pudo localizar Python 3 automáticamente.
    echo     Revisá el log generado: %LOG%
    if not "%MODE%"=="SILENT" (
        start notepad.exe "%LOG%"
        pause
    )
    exit /b 1
)

echo [1/4] Usando Python: "%PY_EXE%" %PY_ARG%
echo [1/4] Usando Python: "%PY_EXE%" %PY_ARG% >> "%LOG%"
"%PY_EXE%" %PY_ARG% --version >> "%LOG%" 2>&1
echo version errorlevel: %errorlevel% >> "%LOG%"

:: 2. Crear entorno virtual aislado (.venv)
if not exist ".venv\Scripts\python.exe" (
    echo [2/4] Creando entorno virtual local (.venv)...
    echo [2/4] Creando entorno virtual (.venv)... >> "%LOG%"
    "%PY_EXE%" %PY_ARG% -m venv .venv >> "%LOG%" 2>&1
    if errorlevel 1 (
        echo [X] Error al crear el entorno virtual. >> "%LOG%"
        echo [X] Error al crear el entorno virtual. Revisá: %LOG%
        if not "%MODE%"=="SILENT" (
            start notepad.exe "%LOG%"
            pause
        )
        exit /b 1
    )
) else (
    echo [2/4] Entorno virtual (.venv) ya existente.
    echo [2/4] Entorno virtual (.venv) ya existente. >> "%LOG%"
)

:: 3. Instalar dependencias (PyQt6)
echo [3/4] Instalando dependencias desde requirements.txt...
echo [3/4] Instalando pip y requirements.txt... >> "%LOG%"
".venv\Scripts\python.exe" -m pip install --upgrade pip >> "%LOG%" 2>&1
echo pip upgrade errorlevel: %errorlevel% >> "%LOG%"
".venv\Scripts\python.exe" -m pip install -r requirements.txt >> "%LOG%" 2>&1
if errorlevel 1 (
    echo [X] Error al instalar PyQt6. >> "%LOG%"
    echo [X] Error al instalar PyQt6. Revisá: %LOG%
    if not "%MODE%"=="SILENT" (
        start notepad.exe "%LOG%"
        pause
    )
    exit /b 1
)

echo [OK] Instalacion de dependencias completada. >> "%LOG%"
if "%MODE%"=="SILENT" (
    echo [OK] Entorno .venv y PyQt6 listos.
    exit /b 0
)

:: 4. Crear acceso directo en el Escritorio (vía PowerShell)
echo [4/4] Creando acceso directo en el Escritorio...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1" -SkipPip >> "%LOG%" 2>&1
echo acceso directo errorlevel: %errorlevel% >> "%LOG%"

echo.
echo [OK] Instalación completada. Iniciando widget...
echo [FIN] %DATE% %TIME% >> "%LOG%"
start "" "%~dp0.venv\Scripts\pythonw.exe" "%~dp0gemini_quota_widget.pyw"
timeout /t 2 >nul
exit /b 0

:FIND_PYTHON
set "PY_EXE="
set "PY_ARG="
echo [FIND_PYTHON] Buscando... >> "%LOG%"
where py >> "%LOG%" 2>&1
if %errorlevel%==0 (
    py -3 --version >> "%LOG%" 2>&1
    if %errorlevel%==0 (
        set "PY_EXE=py"
        set "PY_ARG=-3"
        echo [FIND_PYTHON] Encontrado py -3 >> "%LOG%"
        exit /b 0
    )
)
where python >> "%LOG%" 2>&1
if %errorlevel%==0 (
    python --version >> "%LOG%" 2>&1
    if %errorlevel%==0 (
        set "PY_EXE=python"
        echo [FIND_PYTHON] Encontrado python en PATH >> "%LOG%"
        exit /b 0
    )
)
for %%V in (Python313 Python312 Python311 Python310) do (
    if "%PY_EXE%"=="" if exist "%LocalAppData%\Programs\Python\%%V\python.exe" (
        set "PY_EXE=%LocalAppData%\Programs\Python\%%V\python.exe"
        echo [FIND_PYTHON] Encontrado en LocalAppData: %%V >> "%LOG%"
    )
    if "%PY_EXE%"=="" if exist "%ProgramFiles%\%%V\python.exe" (
        set "PY_EXE=%ProgramFiles%\%%V\python.exe"
        echo [FIND_PYTHON] Encontrado en ProgramFiles: %%V >> "%LOG%"
    )
)
if not "%PY_EXE%"=="" exit /b 0
if exist "%LocalAppData%\Microsoft\WindowsApps\python3.exe" (
    "%LocalAppData%\Microsoft\WindowsApps\python3.exe" --version >> "%LOG%" 2>&1
    if %errorlevel%==0 (
        set "PY_EXE=%LocalAppData%\Microsoft\WindowsApps\python3.exe"
        echo [FIND_PYTHON] Encontrado WindowsApps python3.exe >> "%LOG%"
        exit /b 0
    )
)
echo [FIND_PYTHON] No encontrado. >> "%LOG%"
exit /b 0
