@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "LOG=%~dp0launch.log"

echo [LAUNCH] %DATE% %TIME% > "%LOG%"

if not exist ".venv\Scripts\pythonw.exe" (
    echo .venv no existe, ejecutando Instalar_y_Ejecutar.bat >> "%LOG%"
    call "%~dp0Instalar_y_Ejecutar.bat"
    exit /b 0
)

start "" "%~dp0.venv\Scripts\pythonw.exe" "%~dp0gemini_quota_widget.pyw" >> "%LOG%" 2>&1
exit /b 0
