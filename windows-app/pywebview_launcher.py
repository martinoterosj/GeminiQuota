"""Alternativa híbrida: envuelve la build web (dist/) en WebView2 nativo de Windows 11."""

from __future__ import annotations

import threading
import webview  # pip install pywebview
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DIST_DIR = Path(__file__).resolve().parent.parent / "dist"


def _serve_static(port: int = 47620) -> None:
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(DIST_DIR), **kwargs)

        def log_message(self, format, *args):  # noqa: A002
            return

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.serve_forever()


def main() -> None:
    port = 47620
    threading.Thread(target=_serve_static, args=(port,), daemon=True).start()
    webview.create_window(
        title="Gemini Quota",
        url=f"http://127.0.0.1:{port}",
        width=420,
        height=540,
        frameless=True,
        on_top=True,
        background_color="#1F1F1F",
    )
    webview.start(gui="edgechromium")


if __name__ == "__main__":
    main()
