# Gemini Quota Widget para Windows

Widget liviano para la barra de tareas de Windows 11 que muestra en tiempo real **cuánta cuota te queda** en Gemini (ventana de **5 horas** y límite semanal de **7 días**) y cuándo se reinicia.

![Widget en la barra de tareas](docs/images/widget-barra-tareas.png)

---

## Compatibilidad

- **Windows 10** y **Windows 11** (64 bits / x64).
- Requiere **Google Chrome** (o navegador basado en Chromium) para la extensión de sincronización automática.

---

## Descarga

Descargá el instalador desde la última release:

- **[Descargar GeminiQuotaWidget-Setup.exe](https://github.com/martinoterosj/GeminiQuota/releases/latest/download/GeminiQuotaWidget-Setup.exe)**

---

## Instalación (3 pasos)

1. **Ejecutá `GeminiQuotaWidget-Setup.exe`** y seguí el asistente (*Siguiente → Instalar → Finalizar*).
   - Podés elegir si querés acceso directo en el Escritorio y si querés que inicie automáticamente con Windows.
2. Al finalizar, se abrirá una página de instrucciones con un botón para **abrir la carpeta `chrome-extension`**.
3. En Google Chrome:
   - Entrá a `chrome://extensions`.
   - Activá **Modo de desarrollador** (arriba a la derecha).
   - Hacé clic en **Cargar descomprimida** y seleccioná la carpeta `chrome-extension`.

---

## ¿Cómo funciona?

- La extensión de Chrome consulta automáticamente `https://gemini.google.com/usage` en segundo plano cada **10 minutos** usando tu sesión iniciada y envía los porcentajes oficiales al widget.
- Si también usás **Gemini CLI** en tu PC, el widget combina esos logs locales automáticamente (modo `auto`).

![Página oficial de uso en Gemini](docs/images/gemini-usage.png)

Por ejemplo: si en Gemini ves `1% usado` (5 h) y `0% usado` (7 días), el widget te muestra **`99%`** y **`100%`** disponible respectivamente.

---

## Opciones del widget

Haciendo **clic derecho** sobre el widget o sobre el ícono de la bandeja del sistema podés:

- **Forzar actualización:** refresca los datos al instante.
- **Ver log de actualizaciones:** abre el historial con cada porcentaje obtenido y la hora.
- **Inicio automático con Windows:** activa o desactiva el arranque con el sistema.
- **Fijar / Desfijar panel:** mantiene abierto el detalle con las fechas exactas de reinicio.
