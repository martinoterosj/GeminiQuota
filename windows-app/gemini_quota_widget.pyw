"""Gemini Quota Widget para Windows 11 (archivo principal .pyw)."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import time
import traceback
from pathlib import Path


def _show_native_error(title: str, message: str) -> None:
    """Muestra un cuadro de diálogo nativo de Windows para que la app nunca se cierre en silencio."""
    if sys.platform == "win32":
        try:
            import ctypes  # noqa: PLC0415

            ctypes.windll.user32.MessageBoxW(0, str(message), str(title), 0x10)
        except Exception:
            pass
    else:
        print(f"{title}: {message}", file=sys.stderr)


def _relaunch_in_local_venv_if_needed() -> None:
    """Si se abrió con el Python global (sin PyQt6) y existe .venv al lado, relanza dentro de .venv."""
    if getattr(sys, "frozen", False):
        return
    if os.environ.get("GEMINI_QUOTA_RELAUNCHED") == "1":
        return
    try:
        import PyQt6  # noqa: F401, PLC0415

        return
    except ImportError:
        pass

    base = Path(__file__).resolve().parent
    venv_pythonw = base / ".venv" / "Scripts" / "pythonw.exe"
    venv_python = base / ".venv" / "Scripts" / "python.exe"
    target = venv_pythonw if venv_pythonw.exists() else venv_python
    if target.exists() and target.resolve() != Path(sys.executable).resolve():
        env = dict(os.environ)
        env["GEMINI_QUOTA_RELAUNCHED"] = "1"
        subprocess.Popen([str(target), str(Path(__file__).resolve())], cwd=str(base), env=env)
        sys.exit(0)


_relaunch_in_local_venv_if_needed()


def _ensure_single_instance() -> None:
    """Evita que se abran múltiples instancias simultáneas en Windows."""
    if sys.platform != "win32":
        return
    try:
        import ctypes  # noqa: PLC0415

        kernel32 = ctypes.windll.kernel32
        _mutex = kernel32.CreateMutexW(None, False, "Global\\GeminiQuotaWidget_SingleInstance_Mutex")
        if kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
            sys.exit(0)
        # Mantener referencia viva durante toda la ejecución
        globals()["_SINGLE_INSTANCE_MUTEX"] = _mutex
    except Exception:
        pass


_ensure_single_instance()


def _resolve_log_file() -> Path:
    base = (
        Path(sys.executable).resolve().parent
        if getattr(sys, "frozen", False)
        else Path(__file__).resolve().parent
    )
    candidate = base / "gemini_quota_widget.log"
    try:
        candidate.parent.mkdir(parents=True, exist_ok=True)
        with candidate.open("a", encoding="utf-8"):
            pass
        return candidate
    except OSError:
        fallback_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "GeminiQuotaWidget"
        fallback_dir.mkdir(parents=True, exist_ok=True)
        return fallback_dir / "gemini_quota_widget.log"


LOG_FILE = _resolve_log_file()

file_handler = logging.FileHandler(LOG_FILE, encoding="utf-8")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[file_handler],
    force=True,
)
logger = logging.getLogger("GeminiQuotaWidget")


def _excepthook(exc_type, exc_value, exc_tb) -> None:
    text = "".join(traceback.format_exception(exc_type, exc_value, exc_tb))
    logger.critical("Excepción no controlada:\n%s", text)
    for h in logger.handlers:
        h.flush()
    _show_native_error(
        "Gemini Quota Widget · Error",
        f"Ocurrió un error inesperado:\n\n{exc_value}\n\nLog guardado en:\n{LOG_FILE}",
    )


sys.excepthook = _excepthook

logger.info("=== Iniciando GeminiQuotaWidget ===")
logger.info(
    "Python: %s | Executable: %s | Frozen: %s",
    sys.version.replace("\n", " "),
    sys.executable,
    getattr(sys, "frozen", False),
)
logger.info("Log file: %s", LOG_FILE)

try:
    from PyQt6.QtCore import (
        QObject,
        QPoint,
        QT_VERSION_STR,
        QTimer,
        QUrl,
        pyqtSignal,
        qInstallMessageHandler,
    )
    from PyQt6.QtGui import QAction, QColor, QDesktopServices, QGuiApplication, QIcon, QPainter, QPixmap
    from PyQt6.QtWidgets import QApplication, QMenu, QMessageBox, QSystemTrayIcon

    from taskbar_widget import TaskbarWidget
    from usage_providers import (
        AutoLocalGeminiProvider,
        LocalJsonProvider,
        LocalhostWebhookProvider,
        SimulationProvider,
    )
    from usage_popover import UsagePopover
except Exception as exc:
    logger.exception("Error importando módulos o PyQt6")
    for h in logging.getLogger().handlers:
        h.flush()
    _show_native_error(
        "Gemini Quota Widget · Faltan dependencias",
        f"No se pudo iniciar la app:\n\n{exc}\n\n"
        f"Ejecutá Instalar_Todo_GeminiQuota.bat para instalar PyQt6 automáticamente.\n\nLog:\n{LOG_FILE}",
    )
    sys.exit(1)

logger.info("PyQt6/Qt version: %s", QT_VERSION_STR)


def _qt_message_handler(_mode, _context, message: str) -> None:
    logger.info("[Qt] %s", message)


qInstallMessageHandler(_qt_message_handler)

APP_NAME = "GeminiQuotaWidget"
APP_VERSION = "1.0.1"
RELEASES_API_URL = "https://api.github.com/repos/martinoterosj/GeminiQuota/releases/latest"
RELEASES_PAGE_URL = "https://github.com/martinoterosj/GeminiQuota/releases/latest"


def _set_windows_autostart(enabled: bool) -> None:
    if sys.platform != "win32":
        return
    import winreg  # noqa: PLC0415

    key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as key:
        if enabled:
            if getattr(sys, "frozen", False):
                cmd = f'"{sys.executable}"'
            else:
                script = str(Path(__file__).resolve())
                pythonw = sys.executable.replace("python.exe", "pythonw.exe")
                cmd = f'"{pythonw}" "{script}"'
            winreg.SetValueEx(key, APP_NAME, 0, winreg.REG_SZ, cmd)
            logger.info("Inicio automático activado: %s", cmd)
        else:
            try:
                winreg.DeleteValue(key, APP_NAME)
                logger.info("Inicio automático desactivado")
            except FileNotFoundError:
                pass


def _is_windows_autostart_enabled() -> bool:
    if sys.platform != "win32":
        return False
    import winreg  # noqa: PLC0415

    key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_READ) as key:
            winreg.QueryValueEx(key, APP_NAME)
            return True
    except FileNotFoundError:
        return False


def _create_tray_icon() -> QIcon:
    pix = QPixmap(32, 32)
    pix.fill(QColor(0, 0, 0, 0))
    painter = QPainter(pix)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setBrush(QColor("#1E1E1E"))
    painter.setPen(QColor("#333333"))
    painter.drawRoundedRect(2, 2, 28, 28, 6, 6)
    painter.setPen(QColor("#42C867"))
    painter.setBrush(QColor("#42C867"))
    painter.drawRect(7, 13, 18, 3)
    painter.drawRect(7, 20, 10, 3)
    painter.end()
    return QIcon(pix)


class SignalBridge(QObject):
    refresh_requested = pyqtSignal()


class GeminiQuotaApp:
    def __init__(self, app: QApplication) -> None:
        self.app = app
        self.account_name = "Cuenta predeterminada de Gemini"
        self.mode = "auto"
        self._last_logged_usage: tuple[int, int, str] | None = None
        self.always_visible = self._load_always_visible()
        self.popover_pinned = False
        self.widget_hovered = False
        self.popover_hovered = False
        self.started_epoch = time.monotonic()

        self.bridge = SignalBridge()
        self.bridge.refresh_requested.connect(self.refresh)

        self.sim_provider = SimulationProvider()
        self.json_provider = LocalJsonProvider()
        self.webhook_provider = LocalhostWebhookProvider(
            on_update=lambda: self.bridge.refresh_requested.emit()
        )
        self.auto_provider = AutoLocalGeminiProvider(self.webhook_provider)
        try:
            self.webhook_provider.start()
            logger.info("Bridge HTTP escuchando en http://127.0.0.1:%s/usage", self.webhook_provider.port)
        except OSError:
            logger.exception("No se pudo iniciar el bridge HTTP en el puerto %s (posiblemente otra instancia abierta)", self.webhook_provider.port)

        logger.info("Iniciando en modo 'auto'.")

        snapshot = self._current_snapshot()
        self.taskbar = TaskbarWidget(snapshot)
        if not self.always_visible:
            self.taskbar.hide()
        self.popover = UsagePopover()

        screen = QGuiApplication.primaryScreen()
        if screen:
            logger.info(
                "Pantalla principal: geometry=%s | availableGeometry=%s | DPR=%s",
                screen.geometry(),
                screen.availableGeometry(),
                screen.devicePixelRatio(),
            )
        logger.info("TaskbarWidget posicionado en pos=%s size=%s", self.taskbar.pos(), self.taskbar.size())

        self.taskbar.hover_changed.connect(self._on_widget_hover)
        self.taskbar.clicked.connect(self._toggle_pin)
        self.taskbar.moved.connect(self._sync_popover_position)
        self.taskbar.context_menu_requested.connect(self._show_context_menu)
        self.popover.hover_changed.connect(self._on_popover_hover)
        self.popover.dragged_by.connect(self._on_popover_dragged)
        self.popover.drag_finished.connect(self.taskbar.save_position)

        self.tray = QSystemTrayIcon(_create_tray_icon(), self.app)
        self.tray.setToolTip("Gemini Quota Widget · Clic para mostrar/ocultar")
        self.tray_menu = self._build_menu()
        self.tray.setContextMenu(self.tray_menu)
        self.tray.activated.connect(self._on_tray_activated)
        self.tray.show()
        logger.info(
            "SystemTrayIcon visible: %s (available=%s)",
            self.tray.isVisible(),
            QSystemTrayIcon.isSystemTrayAvailable(),
        )

        self.hide_timer = QTimer()
        self.hide_timer.setSingleShot(True)
        self.hide_timer.timeout.connect(self._maybe_hide_popover)

        self.tick_timer = QTimer()
        self.tick_timer.timeout.connect(self.refresh)
        self.tick_timer.start(1000)

        self.topmost_timer = QTimer()
        self.topmost_timer.timeout.connect(self._keep_topmost)
        self.topmost_timer.start(2000)

        self.app.applicationStateChanged.connect(self._on_app_state_changed)

        self.refresh()
        if self.always_visible:
            self.taskbar.show()
            self.taskbar.bring_to_front_topmost()
            # Muestra el panel unos segundos al iniciar para confirmar visualmente que está activo
            self.popover.show_above_widget(self.taskbar)
            QTimer.singleShot(3500, self._maybe_hide_popover)
        logger.info("Widget y popover mostrados correctamente.")

    def _keep_topmost(self) -> None:
        if self.always_visible and self.taskbar.isVisible():
            self.taskbar.bring_to_front_topmost()

    def _on_app_state_changed(self, state) -> None:
        from PyQt6.QtCore import Qt as _Qt  # noqa: PLC0415

        if state != _Qt.ApplicationState.ApplicationActive:
            self.popover_pinned = False
            self.popover.hide()

    def _on_tray_activated(self, reason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self.taskbar.dock_to_taskbar()
            self.taskbar.show()
            self.taskbar.raise_()
            self._toggle_pin()

    def _current_snapshot(self):
        if self.mode == "auto":
            return self.auto_provider.get_snapshot(self.account_name)
        if self.mode == "json":
            return self.json_provider.get_snapshot(self.account_name)
        if self.mode == "webhook":
            return self.webhook_provider.get_snapshot(self.account_name)
        return self.sim_provider.get_snapshot(self.account_name)

    def _seconds_since_success(self, snapshot) -> int:
        if snapshot.initial_offset_seconds is not None:
            return snapshot.initial_offset_seconds + int(time.monotonic() - self.started_epoch)
        from datetime import datetime

        return max(0, int((datetime.now() - snapshot.last_success_at).total_seconds()))

    def refresh(self) -> None:
        snap = self._current_snapshot()
        usage_key = (snap.five_hour_pct, snap.seven_day_pct, snap.source_label)
        if usage_key != self._last_logged_usage:
            self._last_logged_usage = usage_key
            logger.info(
                "Actualización de cuota | 5h: %s%% | 7d: %s%% | fuente: %s",
                snap.five_hour_pct,
                snap.seven_day_pct,
                snap.source_label,
            )
        self.taskbar.update_snapshot(snap)
        self.popover.update_view(snap, self._seconds_since_success(snap))

    def _on_widget_hover(self, hovering: bool) -> None:
        self.widget_hovered = hovering
        if hovering:
            self.hide_timer.stop()
            self.refresh()
            self.popover.show_above_widget(self.taskbar)
        else:
            self.hide_timer.start(180)

    def _on_popover_hover(self, hovering: bool) -> None:
        self.popover_hovered = hovering
        if hovering:
            self.hide_timer.stop()
        else:
            self.hide_timer.start(180)

    def _maybe_hide_popover(self) -> None:
        if not self.popover_pinned and not self.widget_hovered and not self.popover_hovered:
            self.popover.hide()

    def _toggle_pin(self) -> None:
        self.popover_pinned = not self.popover_pinned
        if self.popover_pinned:
            self.refresh()
            self.popover.show_above_widget(self.taskbar)
        else:
            self._maybe_hide_popover()

    def _set_mode(self, mode: str) -> None:
        self.mode = mode
        self.started_epoch = time.monotonic()
        logger.info("Modo cambiado a: %s", mode)
        self.refresh()

    def _select_preset(self, preset: str) -> None:
        self.mode = "auto"
        self._last_logged_usage: tuple[int, int, str] | None = None
        self.always_visible = self._load_always_visible()
        self.drawer.cmb_mode.setCurrentText("simulation")
        self.sim_provider.apply_preset(preset)
        self.started_epoch = time.monotonic()
        logger.info("Preset seleccionado: %s", preset)
        self.refresh()

    def _consume_fast(self) -> None:
        self.sim_provider.consume_fast(10, 6)
        self.started_epoch = time.monotonic()
        self.refresh()

    def _load_json(self, path: str) -> None:
        self.json_provider.load_file(Path(path))
        self.mode = "json"
        self.drawer.cmb_mode.setCurrentText("json")
        self.started_epoch = time.monotonic()
        logger.info("JSON cargado: %s", path)
        self.refresh()

    def _set_account_name(self, name: str) -> None:
        self.account_name = name.strip() or "Cuenta predeterminada de Gemini"
        self.refresh()

    def _toggle_drawer(self) -> None:
        if self.drawer.isVisible():
            self.drawer.hide()
        else:
            self.drawer.show()
            self.drawer.raise_()

    def _toggle_widget_visibility(self) -> None:
        if self.taskbar.isVisible():
            self.taskbar.hide()
            self.popover.hide()
        else:
            self.taskbar.dock_to_taskbar()
            self.taskbar.show()
            self.taskbar.raise_()

    def _sync_popover_position(self) -> None:
        if self.popover.isVisible():
            self.popover.reposition_above_widget(self.taskbar)

    def _on_popover_dragged(self, delta: QPoint) -> None:
        self.taskbar.move_clamped(self.taskbar.x() + delta.x(), self.taskbar.y() + delta.y())
        self.popover.reposition_above_widget(self.taskbar)

    def _reset_position(self) -> None:
        self.taskbar.dock_to_taskbar()
        self.taskbar.save_position()
        self.taskbar.show()
        self.taskbar.raise_()
        if self.popover.isVisible():
            self.popover.show_above_widget(self.taskbar)

    def _settings_file(self) -> Path:
        base = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "GeminiQuotaWidget"
        base.mkdir(parents=True, exist_ok=True)
        return base / "settings.json"

    def _load_always_visible(self) -> bool:
        import json as _json  # noqa: PLC0415

        try:
            data = _json.loads(self._settings_file().read_text(encoding="utf-8"))
            return bool(data.get("always_visible", True))
        except Exception:
            return True

    def _set_always_visible(self, enabled: bool) -> None:
        import json as _json  # noqa: PLC0415

        self.always_visible = bool(enabled)
        try:
            self._settings_file().write_text(
                _json.dumps({"always_visible": self.always_visible}), encoding="utf-8"
            )
        except Exception:
            pass
        if self.always_visible:
            self.taskbar.show()
            self.taskbar.bring_to_front_topmost()
        else:
            self.popover.hide()
            self.taskbar.hide()

    def _open_log_file(self) -> None:
        QDesktopServices.openUrl(QUrl.fromLocalFile(str(LOG_FILE)))

    def _check_for_updates(self, manual: bool = False) -> None:
        import json as _json  # noqa: PLC0415
        import ssl as _ssl  # noqa: PLC0415
        import threading as _threading  # noqa: PLC0415
        import urllib.request as _urllib_req  # noqa: PLC0415

        def _worker() -> None:
            try:
                ctx = _ssl._create_unverified_context()
                req = _urllib_req.Request(
                    RELEASES_API_URL,
                    headers={"Accept": "application/vnd.github+json", "User-Agent": APP_NAME},
                )
                with _urllib_req.urlopen(req, timeout=8, context=ctx) as resp:
                    data = _json.loads(resp.read().decode("utf-8"))
                latest_tag = str(data.get("tag_name", "")).lstrip("v").strip()
                if not latest_tag:
                    return
                if tuple(int(x) for x in latest_tag.split(".")[:3]) > tuple(
                    int(x) for x in APP_VERSION.split(".")[:3]
                ):
                    logger.info("Nueva versión disponible: %s (actual: %s)", latest_tag, APP_VERSION)
                    QTimer.singleShot(
                        0,
                        lambda: self.tray.showMessage(
                            "Gemini Quota Widget · Actualización disponible",
                            f"Hay una nueva versión ({latest_tag}) disponible en GitHub.",
                            QSystemTrayIcon.MessageIcon.Information,
                            6000,
                        ),
                    )
                    if manual:
                        QTimer.singleShot(
                            0,
                            lambda: (
                                QMessageBox.information(
                                    None,
                                    "Actualización disponible",
                                    f"Nueva versión disponible: v{latest_tag} (actual: v{APP_VERSION}).\n\nSe abrirá la página de descarga.",
                                ),
                                QDesktopServices.openUrl(QUrl(RELEASES_PAGE_URL)),
                            ),
                        )
                elif manual:
                    QTimer.singleShot(
                        0,
                        lambda: QMessageBox.information(
                            None,
                            "Gemini Quota Widget",
                            f"Ya tenés la última versión (v{APP_VERSION}).",
                        ),
                    )
            except Exception as exc:
                logger.warning("No se pudo verificar actualizaciones: %s", exc)
                if manual:
                    QTimer.singleShot(
                        0,
                        lambda: QMessageBox.warning(
                            None,
                            "Error al buscar actualizaciones",
                            f"No se pudo conectar con GitHub:\n{exc}",
                        ),
                    )

        _threading.Thread(target=_worker, daemon=True).start()

    def _build_menu(self) -> QMenu:
        menu = QMenu()
        menu.setStyleSheet(
            """
            QMenu { background-color: #242424; color: #EAEAEA; border: 1px solid #3A3A3A; padding: 4px; }
            QMenu::item { padding: 6px 14px; border-radius: 4px; }
            QMenu::item:selected { background-color: #363636; }
            """
        )

        act_refresh = QAction("Forzar actualización", menu)
        act_refresh.triggered.connect(self.refresh)
        menu.addAction(act_refresh)

        act_pin = QAction("Fijar / Desfijar panel", menu)
        act_pin.triggered.connect(self._toggle_pin)
        menu.addAction(act_pin)

        act_reset_pos = QAction("Restablecer posición", menu)
        act_reset_pos.triggered.connect(self._reset_position)
        menu.addAction(act_reset_pos)

        act_vis = QAction("Siempre a la vista (sobre la barra)", menu)
        act_vis.setCheckable(True)
        act_vis.setChecked(self.always_visible)
        act_vis.toggled.connect(self._set_always_visible)
        menu.addAction(act_vis)

        act_log = QAction("Ver log de actualizaciones", menu)
        act_log.triggered.connect(self._open_log_file)
        menu.addAction(act_log)

        act_check_update = QAction("Buscar actualizaciones", menu)
        act_check_update.triggered.connect(lambda: self._check_for_updates(manual=True))
        menu.addAction(act_check_update)

        menu.addSeparator()

        act_auto = QAction("Inicio automático con Windows", menu)
        act_auto.setCheckable(True)
        act_auto.setChecked(_is_windows_autostart_enabled())
        act_auto.toggled.connect(_set_windows_autostart)
        menu.addAction(act_auto)

        menu.addSeparator()

        act_quit = QAction("Salir", menu)
        act_quit.triggered.connect(self.quit)
        menu.addAction(act_quit)
        return menu

    def _show_context_menu(self, global_pos: QPoint) -> None:
        self.tray_menu.exec(global_pos)

    def quit(self) -> None:
        logger.info("Cerrando GeminiQuotaWidget.")
        self.webhook_provider.stop()
        self.tray.hide()
        self.app.quit()


def main() -> None:
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    _controller = GeminiQuotaApp(app)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
