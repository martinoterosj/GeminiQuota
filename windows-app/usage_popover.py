"""Panel flotante al hover (Popover) estilo Windows 11 oscuro (#1F1F1F)."""

from __future__ import annotations

from PyQt6.QtCore import QPoint, Qt, pyqtSignal
from PyQt6.QtGui import QColor, QGuiApplication
from PyQt6.QtWidgets import (
    QFrame,
    QGraphicsDropShadowEffect,
    QHBoxLayout,
    QLabel,
    QVBoxLayout,
    QWidget,
)

from usage_engine import UsageSnapshot, format_reset_date_es, progress_bar_color


class ThinProgressBar(QWidget):
    def __init__(self, height: int = 4) -> None:
        super().__init__()
        self._pct = 0
        self.setFixedHeight(height)

    def set_percentage(self, pct: int) -> None:
        self._pct = max(0, min(100, pct))
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        from PyQt6.QtGui import QPainter

        p = QPainter(self)
        p.fillRect(self.rect(), QColor("#3A3A3A"))
        fill_w = int(round(self.width() * (self._pct / 100.0)))
        if fill_w > 0:
            p.fillRect(0, 0, fill_w, self.height(), QColor(progress_bar_color(self._pct)))
        p.end()


class UsagePopover(QWidget):
    hover_changed = pyqtSignal(bool)
    dragged_by = pyqtSignal(QPoint)
    drag_finished = pyqtSignal()

    def __init__(self) -> None:
        super().__init__()
        self._last_drag_pos: QPoint | None = None
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setFixedWidth(368)
        self.setCursor(Qt.CursorShape.OpenHandCursor)

        outer = QVBoxLayout(self)
        outer.setContentsMargins(10, 10, 10, 10)

        card = QFrame()
        card.setObjectName("PopoverCard")
        card.setStyleSheet(
            """
            #PopoverCard {
                background-color: #1F1F1F;
                border: 1px solid #333333;
                border-radius: 8px;
            }
            QLabel {
                color: #EAEAEA;
                font-family: "Segoe UI";
                background: transparent;
                border: none;
            }
            """
        )

        shadow = QGraphicsDropShadowEffect(self)
        shadow.setBlurRadius(22)
        shadow.setOffset(0, 6)
        shadow.setColor(QColor(0, 0, 0, 165))
        card.setGraphicsEffect(shadow)

        layout = QVBoxLayout(card)
        layout.setContentsMargins(19, 17, 19, 14)
        layout.setSpacing(0)

        # 1. Título y subtítulo
        self.lbl_title = QLabel("Cuenta predeterminada de Gemini")
        self.lbl_title.setStyleSheet("font-size: 16px; font-weight: 600; color: #F2F2F2;")
        self.lbl_subtitle = QLabel("Restante")
        self.lbl_subtitle.setStyleSheet("font-size: 12px; color: #A0A0A0; margin-top: 2px;")
        layout.addWidget(self.lbl_title)
        layout.addWidget(self.lbl_subtitle)
        layout.addSpacing(18)

        # 2. Bloque "5 horas"
        row5 = QHBoxLayout()
        lbl_5 = QLabel("5 horas")
        lbl_5.setStyleSheet("font-size: 13px; font-weight: 600;")
        self.lbl_5_pct = QLabel("94%")
        self.lbl_5_pct.setStyleSheet("font-size: 24px; font-weight: 600; color: #F2F2F2;")
        row5.addWidget(lbl_5)
        row5.addStretch()
        row5.addWidget(self.lbl_5_pct)
        layout.addLayout(row5)
        layout.addSpacing(6)
        self.bar_5 = ThinProgressBar(4)
        layout.addWidget(self.bar_5)
        layout.addSpacing(6)
        self.lbl_5_reset = QLabel("Se restablece: --")
        self.lbl_5_reset.setStyleSheet("font-size: 11.5px; color: #A0A0A0;")
        layout.addWidget(self.lbl_5_reset)
        layout.addSpacing(18)

        # 3. Bloque "7 días"
        row7 = QHBoxLayout()
        lbl_7 = QLabel("7 días")
        lbl_7.setStyleSheet("font-size: 13px; font-weight: 600;")
        self.lbl_7_pct = QLabel("45%")
        self.lbl_7_pct.setStyleSheet("font-size: 24px; font-weight: 600; color: #F2F2F2;")
        row7.addWidget(lbl_7)
        row7.addStretch()
        row7.addWidget(self.lbl_7_pct)
        layout.addLayout(row7)
        layout.addSpacing(6)
        self.bar_7 = ThinProgressBar(4)
        layout.addWidget(self.bar_7)
        layout.addSpacing(6)
        self.lbl_7_reset = QLabel("Se restablece: --")
        self.lbl_7_reset.setStyleSheet("font-size: 11.5px; color: #A0A0A0;")
        layout.addWidget(self.lbl_7_reset)
        layout.addSpacing(15)

        # 4. Restablecimiento completo
        self.lbl_full_reset = QLabel("Restablecimiento completo: 1 (vence --)")
        self.lbl_full_reset.setStyleSheet("font-size: 11.5px; color: #B2B2B2;")
        layout.addWidget(self.lbl_full_reset)
        layout.addSpacing(14)

        # 5. Caja interna más oscura (#161616)
        inner_box = QFrame()
        inner_box.setStyleSheet(
            "background-color: #161616; border-radius: 4px; border: none;"
        )
        inner_layout = QVBoxLayout(inner_box)
        inner_layout.setContentsMargins(14, 13, 14, 13)
        inner_layout.setSpacing(0)

        self.lbl_pace = QLabel("Ritmo de uso: Rápido")
        self.lbl_pace.setStyleSheet("font-size: 13.5px; font-weight: 600; color: #F0F0F0;")
        lbl_pred_sub = QLabel("Predicción de uso")
        lbl_pred_sub.setStyleSheet("font-size: 11.5px; color: #969696; margin-top: 10px;")
        self.lbl_pred_text = QLabel(
            "Probablemente se agotará antes del reinicio · en aproximadamente 1 día"
        )
        self.lbl_pred_text.setWordWrap(True)
        self.lbl_pred_text.setStyleSheet("font-size: 12.5px; color: #E6E6E6; margin-top: 3px;")

        inner_layout.addWidget(self.lbl_pace)
        inner_layout.addWidget(lbl_pred_sub)
        inner_layout.addWidget(self.lbl_pred_text)
        layout.addWidget(inner_box)
        layout.addSpacing(16)

        # 6. Separador fino y pie
        divider = QFrame()
        divider.setFixedHeight(1)
        divider.setStyleSheet("background-color: #2D2D2D;")
        layout.addWidget(divider)
        layout.addSpacing(10)

        self.lbl_footer = QLabel("Último éxito hace 0 s")
        self.lbl_footer.setStyleSheet("font-size: 11.5px; color: #A0A0A0;")
        layout.addWidget(self.lbl_footer)

        outer.addWidget(card)
        self.adjustSize()

    def update_view(self, snapshot: UsageSnapshot, seconds_ago: int) -> None:
        self.lbl_title.setText(snapshot.account_name)
        self.lbl_5_pct.setText(f"{snapshot.five_hour_pct}%")
        self.lbl_7_pct.setText(f"{snapshot.seven_day_pct}%")
        self.bar_5.set_percentage(snapshot.five_hour_pct)
        self.bar_7.set_percentage(snapshot.seven_day_pct)
        if snapshot.five_hour_reset_text:
            self.lbl_5_reset.setText(f"Se restablece {snapshot.five_hour_reset_text}")
        else:
            self.lbl_5_reset.setText(f"Se restablece: {format_reset_date_es(snapshot.five_hour_reset_at)}")

        if snapshot.seven_day_reset_text:
            self.lbl_7_reset.setText(f"Se restablece {snapshot.seven_day_reset_text}")
        else:
            self.lbl_7_reset.setText(f"Se restablece: {format_reset_date_es(snapshot.seven_day_reset_at)}")

        if snapshot.is_official and snapshot.full_reset_count == 0:
            plan_suffix = f" ({snapshot.plan_label})" if snapshot.plan_label else ""
            self.lbl_full_reset.setText(f"Origen: gemini.google.com/usage{plan_suffix}")
        elif snapshot.full_reset_count == 0:
            self.lbl_full_reset.setText(f"Origen: {snapshot.source_label}")
        else:
            self.lbl_full_reset.setText(
                f"Restablecimiento completo: {snapshot.full_reset_count} "
                f"(vence {format_reset_date_es(snapshot.full_reset_expires_at)})"
            )
        self.lbl_pace.setText(f"Ritmo de uso: {snapshot.pace}")
        self.lbl_pred_text.setText(snapshot.prediction_headline)
        if snapshot.is_offline_cached:
            self.lbl_footer.setText(f"Sin conexión · caché hace {seconds_ago} s")
        else:
            self.lbl_footer.setText(f"Último éxito hace {seconds_ago} s")
        self.adjustSize()

    def reposition_above_widget(self, widget: QWidget) -> None:
        """Alinea el panel arriba del widget y lo mantiene 100% dentro de la pantalla."""
        self.adjustSize()
        screen = QGuiApplication.screenAt(widget.geometry().center()) or QGuiApplication.primaryScreen()
        pos = widget.pos()
        if screen:
            avail = screen.availableGeometry()
            # Alinear borde derecho del panel con el borde derecho de la mini-barra (nunca se corta)
            desired_x = pos.x() + widget.width() - self.width() + 10
            min_x = avail.x() + 4
            max_x = avail.x() + avail.width() - self.width() - 4
            x = max(min_x, min(desired_x, max_x))

            desired_y = pos.y() - self.height() + 4
            min_y = avail.y() + 4
            max_y = avail.y() + avail.height() - self.height() - 4
            # Si no entra arriba, lo muestra debajo del widget
            if desired_y < min_y and (pos.y() + widget.height() + self.height()) <= avail.y() + avail.height():
                y = pos.y() + widget.height() - 4
            else:
                y = max(min_y, min(desired_y, max_y))
        else:
            x = max(8, pos.x() + widget.width() - self.width() + 10)
            y = max(8, pos.y() - self.height() + 4)

        self.move(x, y)

    def show_above_widget(self, widget: QWidget) -> None:
        self.reposition_above_widget(widget)
        self.show()
        self.raise_()

    def mousePressEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton:
            self._last_drag_pos = event.globalPosition().toPoint()
            self.setCursor(Qt.CursorShape.ClosedHandCursor)
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event) -> None:  # noqa: N802
        if self._last_drag_pos is not None and event.buttons() & Qt.MouseButton.LeftButton:
            current = event.globalPosition().toPoint()
            delta = current - self._last_drag_pos
            self._last_drag_pos = current
            self.dragged_by.emit(delta)
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton and self._last_drag_pos is not None:
            self._last_drag_pos = None
            self.setCursor(Qt.CursorShape.OpenHandCursor)
            self.drag_finished.emit()
        super().mouseReleaseEvent(event)

    def enterEvent(self, event) -> None:  # noqa: N802
        self.hover_changed.emit(True)
        super().enterEvent(event)

    def leaveEvent(self, event) -> None:  # noqa: N802
        self.hover_changed.emit(False)
        super().leaveEvent(event)
