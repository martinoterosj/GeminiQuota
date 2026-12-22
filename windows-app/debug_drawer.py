"""Panel opcional de depuración y configuración (ocultable)."""

from __future__ import annotations

from pathlib import Path

from PyQt6.QtCore import pyqtSignal
from PyQt6.QtWidgets import (
    QComboBox,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)


class DebugDrawer(QWidget):
    mode_changed = pyqtSignal(str)
    preset_selected = pyqtSignal(str)
    consume_fast_clicked = pyqtSignal()
    json_file_selected = pyqtSignal(str)
    account_name_changed = pyqtSignal(str)

    def __init__(self, initial_account: str = "Cuenta predeterminada de Gemini") -> None:
        super().__init__()
        self.setWindowTitle("Gemini Quota · Panel de pruebas")
        self.setFixedWidth(340)
        self.setStyleSheet(
            """
            QWidget { background-color: #161616; color: #EAEAEA; font-family: "Segoe UI"; }
            QPushButton {
                background-color: #242424; border: 1px solid #333333;
                border-radius: 5px; padding: 6px 10px;
            }
            QPushButton:hover { background-color: #2F2F2F; }
            QLineEdit, QComboBox {
                background-color: #1E1E1E; border: 1px solid #333333;
                border-radius: 5px; padding: 5px 8px;
            }
            """
        )

        layout = QVBoxLayout(self)
        layout.setSpacing(10)

        layout.addWidget(QLabel("Proveedor UsageProvider"))
        self.cmb_mode = QComboBox()
        self.cmb_mode.addItems(["auto", "simulation", "json", "webhook"])
        self.cmb_mode.currentTextChanged.connect(self.mode_changed.emit)
        layout.addWidget(self.cmb_mode)

        layout.addWidget(QLabel("Escenarios rápidos (Simulación)"))
        presets = [
            ("referencia", "Referencia (94% / 45%)"),
            ("normal", "Normal"),
            ("alerta_roja", "Alerta roja"),
            ("casi_agotado", "Casi agotado"),
            ("sin_conexion", "Sin conexión / caché"),
        ]
        for key, label in presets:
            btn = QPushButton(label)
            btn.clicked.connect(lambda _checked=False, k=key: self.preset_selected.emit(k))
            layout.addWidget(btn)

        row = QHBoxLayout()
        btn_burn = QPushButton("Consumir rápido (+10%)")
        btn_burn.clicked.connect(self.consume_fast_clicked.emit)
        btn_json = QPushButton("Importar JSON...")
        btn_json.clicked.connect(self._pick_json)
        row.addWidget(btn_burn)
        row.addWidget(btn_json)
        layout.addLayout(row)

        layout.addWidget(QLabel("Nombre de cuenta"))
        self.txt_account = QLineEdit(initial_account)
        self.txt_account.textChanged.connect(self.account_name_changed.emit)
        layout.addWidget(self.txt_account)

        lbl_hook = QLabel("Bridge HTTP activo: POST http://127.0.0.1:47621/usage")
        lbl_hook.setStyleSheet("color: #A0A0A0; font-size: 11px;")
        lbl_hook.setWordWrap(True)
        layout.addWidget(lbl_hook)

    def _pick_json(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self,
            "Seleccionar JSON de uso de Gemini",
            str(Path.home()),
            "Archivos JSON (*.json)",
        )
        if path:
            self.json_file_selected.emit(path)
