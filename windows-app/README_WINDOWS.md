# Gemini Quota · Instalador para Windows 11

Aplicación de escritorio nativa (`PyQt6`) que replica el indicador compacto de cuota en la barra de tareas de Windows 11 (`5 horas` / `7 días`), el rombo de alerta (`#E05A47`) y el panel flotante al hover (`#1F1F1F`).

## Instalación rápida (1 clic)

1. Descomprimí `GeminiQuotaWidget-Win11.zip`.
2. Hacé doble clic en **`Instalar_y_Ejecutar.bat`**:
   - Detecta Python 3 (si no está instalado, intenta instalarlo con `winget`).
   - Crea un entorno virtual aislado (`.venv`).
   - Instala automáticamente `PyQt6` desde `requirements.txt`.
   - Crea un acceso directo en el Escritorio (**Gemini Quota Widget**).
   - Inicia el widget en segundo plano sobre la barra de tareas.
3. Para abrirlo más adelante podés usar el acceso directo del Escritorio o **`Ejecutar.bat`**.
4. Para generar un **`GeminiQuotaWidget.exe`** independiente, ejecutá **`Compilar_EXE.bat`**.
5. Para limpiar acceso directo, auto-inicio y `.venv`, ejecutá **`Desinstalar.bat`**.

## Alternativa manual por PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
start "" pythonw gemini_quota_widget.pyw
```

## Probar el bridge HTTP localhost

```powershell
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47621/usage" `
  -ContentType "application/json" `
  -Body '{"fiveHourPercent": 82, "sevenDayPercent": 41, "paceOverride": "Rápido"}'
```
