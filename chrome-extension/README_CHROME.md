# Gemini Quota Bridge (Extensión de Chrome)

Extensión liviana (Manifest V3) que lee tus límites reales desde **gemini.google.com/usage** (y como respaldo cuenta los prompts enviados en Gemini y AI Studio) y los envía automáticamente al widget de barra de tareas de Windows 11 (`http://127.0.0.1:47621/usage`).

## Cómo instalarla o actualizarla en Chrome / Edge

1. Descomprimí la carpeta de la extensión (adentro debe estar `manifest.json` directamente).
2. Abrí `chrome://extensions` (o `edge://extensions`).
3. Activá **Modo de desarrollador** (arriba a la derecha).
4. Hacé clic en **Cargar descomprimida** (o en el ícono de recargar si ya la tenías instalada).
5. Abrí **https://gemini.google.com/usage** en tu sesión normal de Chrome (o usá el botón **Abrir gemini.google.com/usage** desde el ícono de la extensión).
6. En el widget de Windows 11 dejá el proveedor en **`auto`** (o **`webhook`**). El widget va a mostrar los porcentajes reales y las horas de restablecimiento automáticamente.
