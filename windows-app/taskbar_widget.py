"""Mini-barra sin bordes acoplada sobre la barra de tareas de Windows 11 (PyQt6)."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from PyQt6.QtCore import QPoint, Qt, pyqtSignal
from PyQt6.QtGui import QColor, QFont, QGuiApplication, QPainter, QPolygon
from PyQt6.QtWidgets import QWidget

from usage_engine import UsageSnapshot, progress_bar_color


def _position_file() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "GeminiQuotaWidget"
    base.mkdir(parents=True, exist_ok=True)
    return base / "position.json"


class TaskbarWidget(QWidget):
    hover_changed = pyqtSignal(bool)
    clicked = pyqtSignal()
    moved = pyqtSignal()
    drag_finished = pyqtSignal()
    context_menu_requested = pyqtSignal(QPoint)

    def __init__(self, snapshot: UsageSnapshot) -> None:
        super().__init__()
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self._snapshot = snapshot
        self._hovered = False
        self._drag_origin: QPoint | None = None
        self._dragged = False

        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        self.setFixedSize(192, 48)
        self.setCursor(Qt.CursorShape.OpenHandCursor)
        self.setStyleSheet("background-color: #1E1E1E;")
        if not self.load_saved_position():
            self.dock_to_taskbar()

    def update_snapshot(self, snapshot: UsageSnapshot) -> None:
        self._snapshot = snapshot
        self.update()

    def clamp_to_screen(self, x: int, y: int) -> tuple[int, int]:
        screen = QGuiApplication.screenAt(QPoint(x + self.width() // 2, y + self.height() // 2))
        screen = screen or QGuiApplication.primaryScreen()
        if not screen:
            return x, y
        full = screen.geometry()
        min_x = full.x() + 4
        max_x = full.x() + full.width() - self.width() - 4
        min_y = full.y() + 4
        max_y = full.y() + full.height() - self.height() - 2
        return max(min_x, min(x, max_x)), max(min_y, min(y, max_y))

    def move_clamped(self, x: int, y: int) -> None:
        cx, cy = self.clamp_to_screen(x, y)
        self.move(cx, cy)
        self.moved.emit()

    def dock_to_taskbar(self, right_margin_px: int = 210, bottom_margin_px: int = 4) -> None:
        """Posiciona la mini-barra sobre la barra de tareas (siempre visible)."""
        screen = QGuiApplication.primaryScreen()
        if not screen:
            return
        full = screen.geometry()
        x = full.x() + full.width() - self.width() - right_margin_px
        y = full.y() + full.height() - self.height() - bottom_margin_px
        self.move_clamped(x, y)

    def save_position(self) -> None:
        try:
            _position_file().write_text(
                json.dumps({"x": self.x(), "y": self.y()}), encoding="utf-8"
            )
        except OSError:
            pass

    def load_saved_position(self) -> bool:
        pos_file = _position_file()
        if not pos_file.exists():
            return False
        try:
            data = json.loads(pos_file.read_text(encoding="utf-8"))
            x, y = int(data["x"]), int(data["y"])
            self.move_clamped(x, y)
            return True
        except (OSError, ValueError, KeyError, TypeError):
            return False

    def enterEvent(self, event) -> None:  # noqa: N802
        self._hovered = True
        self.hover_changed.emit(True)
        self.update()
        super().enterEvent(event)

    def leaveEvent(self, event) -> None:  # noqa: N802
        self._hovered = False
        self.hover_changed.emit(False)
        self.update()
        super().leaveEvent(event)

    def mousePressEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_origin = event.globalPosition().toPoint() - self.pos()
            self._dragged = False
            self.setCursor(Qt.CursorShape.ClosedHandCursor)
        elif event.button() == Qt.MouseButton.RightButton:
            self.context_menu_requested.emit(event.globalPosition().toPoint())
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event) -> None:  # noqa: N802
        if self._drag_origin is not None and event.buttons() & Qt.MouseButton.LeftButton:
            target = event.globalPosition().toPoint() - self._drag_origin
            self.move_clamped(target.x(), target.y())
            self._dragged = True
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton:
            self.setCursor(Qt.CursorShape.OpenHandCursor)
            if self._dragged:
                self.save_position()
                self.drag_finished.emit()
            else:
                self.clicked.emit()
            self._drag_origin = None
            self._dragged = False
        super().mouseReleaseEvent(event)

    def bring_to_front_topmost(self) -> None:
        """Refuerza Z-order TOPMOST en Windows 11 para que no quede detrás de la barra de tareas."""
        if not self.isVisible():
            return
        self.raise_()
        if sys.platform == "win32":
            try:
                import ctypes  # noqa: PLC0415

                hwnd = int(self.winId())
                # HWND_TOPMOST = -1, SWP_NOMOVE = 0x0002, SWP_NOSIZE = 0x0001, SWP_NOACTIVATE = 0x0010
                ctypes.windll.user32.SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010)
            except Exception:
                pass

    def paintEvent(self, event) -> None:  # noqa: N802
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)

        bg = QColor(255, 255, 255, 22) if self._hovered else QColor(0, 0, 0, 0)
        painter.fillRect(self.rect(), bg)

        font = QFont("Segoe UI", 9)
        painter.setFont(font)

        left_pad = 10
        right_pad = 10
        bar_width = self.width() - left_pad - right_pad
        text_indent = left_pad + 13

        rows = [
            ("5 horas", self._snapshot.five_hour_pct, 15, 20, self._snapshot.show_alert_diamond),
            ("7 días", self._snapshot.seven_day_pct, 37, 42, False),
        ]

        for label, pct, text_y, bar_y, show_diamond in rows:
            if show_diamond:
                cx, cy, r = left_pad + 3, text_y - 4, 3
                diamond = QPolygon(
                    [QPoint(cx, cy - r), QPoint(cx + r, cy), QPoint(cx, cy + r), QPoint(cx - r, cy)]
                )
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QColor("#E05A47"))
                painter.drawPolygon(diamond)

            painter.setPen(QColor("#EAEAEA"))
            painter.drawText(text_indent, text_y, label)
            painter.drawText(
                left_pad,
                text_y - 11,
                bar_width,
                13,
                Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter,
                f"{pct}%",
            )

            # Riel oscuro (#3A3A3A) y barra delgada de 3px (#42C867)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QColor("#3A3A3A"))
            painter.drawRect(left_pad, bar_y, bar_width, 3)

            fill_w = max(0, int(round(bar_width * (max(0, min(100, pct)) / 100.0))))
            if fill_w > 0:
                painter.setBrush(QColor(progress_bar_color(pct)))
                painter.drawRect(left_pad, bar_y, fill_w, 3)

        painter.end()
