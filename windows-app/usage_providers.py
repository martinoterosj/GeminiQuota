"""Capa desacoplada UsageProvider: Simulación, JSON local y Bridge HTTP localhost."""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable

from usage_engine import UsageSnapshot, clamp_pct, classify_pace, compute_from_logs


class BaseUsageProvider:
    mode: str = "base"

    def get_snapshot(self, account_name: str) -> UsageSnapshot:
        raise NotImplementedError


class SimulationProvider(BaseUsageProvider):
    mode = "simulation"

    def __init__(self) -> None:
        self.preset = "referencia"
        self.five_hour_pct = 94
        self.seven_day_pct = 45
        self.burn_5h = 1.8
        self.burn_7d = 1.9
        self.offline = False
        self.last_success = datetime.now()
        self.initial_offset = 266
        self.use_preset_copy = True

    def apply_preset(self, preset: str) -> None:
        self.preset = preset
        self.use_preset_copy = True
        self.offline = False
        self.last_success = datetime.now()
        if preset == "referencia":
            self.five_hour_pct, self.seven_day_pct = 94, 45
            self.burn_5h, self.burn_7d = 1.8, 1.9
            self.initial_offset = 266
        elif preset == "normal":
            self.five_hour_pct, self.seven_day_pct = 86, 78
            self.burn_5h, self.burn_7d = 4.5, 0.35
            self.initial_offset = 12
        elif preset == "alerta_roja":
            self.five_hour_pct, self.seven_day_pct = 52, 38
            self.burn_5h, self.burn_7d = 28.4, 1.85
            self.initial_offset = 4
        elif preset == "casi_agotado":
            self.five_hour_pct, self.seven_day_pct = 7, 12
            self.burn_5h, self.burn_7d = 34.0, 2.2
            self.initial_offset = 2
        elif preset == "sin_conexion":
            self.five_hour_pct, self.seven_day_pct = 68, 44
            self.burn_5h, self.burn_7d = 12.1, 0.9
            self.offline = True
            self.initial_offset = 614

    def consume_fast(self, delta_5h: int = 10, delta_7d: int = 6) -> None:
        self.five_hour_pct = clamp_pct(self.five_hour_pct - delta_5h)
        self.seven_day_pct = clamp_pct(self.seven_day_pct - delta_7d)
        self.burn_5h = round(self.burn_5h + delta_5h * 1.45, 1)
        self.burn_7d = round(self.burn_7d + delta_7d * 0.45, 2)
        self.use_preset_copy = False
        self.last_success = datetime.now()
        self.initial_offset = 0

    def get_snapshot(self, account_name: str) -> UsageSnapshot:
        reset_5h = datetime(2026, 12, 21, 23, 50)
        reset_7d = datetime(2026, 12, 27, 10, 31)
        expires = datetime(2026, 12, 26, 2, 18)

        pace, diamond, headline = classify_pace(
            self.five_hour_pct, self.seven_day_pct, self.burn_5h, self.burn_7d, 4.5, 120.0
        )

        if self.use_preset_copy:
            if self.preset == "referencia":
                pace, diamond = "Rápido", True
                headline = "Probablemente se agotará antes del reinicio · en aproximadamente 1 día"
            elif self.preset == "normal":
                pace, diamond = "Bajo", False
                headline = "Es poco probable que se agote antes del próximo reinicio"
            elif self.preset == "sin_conexion":
                pace, diamond = "Moderado", False
                headline = "Datos en caché local · reconexión pendiente"

        return UsageSnapshot(
            account_name=account_name,
            five_hour_pct=self.five_hour_pct,
            seven_day_pct=self.seven_day_pct,
            five_hour_reset_at=reset_5h,
            seven_day_reset_at=reset_7d,
            full_reset_count=1,
            full_reset_expires_at=expires,
            pace=pace,
            show_alert_diamond=diamond,
            prediction_headline=headline,
            burn_rate_5h_per_hour=self.burn_5h,
            burn_rate_7d_per_hour=self.burn_7d,
            last_success_at=self.last_success,
            is_offline_cached=self.offline,
            source_label=f"Simulación · {self.preset}",
            initial_offset_seconds=self.initial_offset,
        )


class LocalJsonProvider(BaseUsageProvider):
    mode = "json"

    def __init__(self, file_path: Path | None = None) -> None:
        self.file_path = file_path
        self._payload: dict[str, Any] = {"events": []}

    def load_file(self, path: Path) -> None:
        self.file_path = path
        raw = json.loads(path.read_text(encoding="utf-8"))
        self._payload = {"events": raw} if isinstance(raw, list) else raw

    def get_snapshot(self, account_name: str) -> UsageSnapshot:
        label = f"JSON · {self.file_path.name}" if self.file_path else "JSON local"
        return compute_from_logs(self._payload, default_account=account_name, source_label=label)


def _official_cache_path() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / ".local" / "share")))
    target_dir = base / "GeminiQuotaWidget"
    target_dir.mkdir(parents=True, exist_ok=True)
    return target_dir / "last_official_usage.json"


def _is_official_payload(payload: dict[str, Any]) -> bool:
    if not isinstance(payload, dict):
        return False
    if payload.get("source") == "gemini-usage-page":
        return isinstance(payload.get("fiveHourPercent"), (int, float)) or isinstance(
            payload.get("sevenDayPercent"), (int, float)
        )
    return isinstance(payload.get("fiveHourPercent"), (int, float)) and isinstance(
        payload.get("sevenDayPercent"), (int, float)
    )


def _parse_local_naive_dt(raw: Any, fallback: datetime) -> datetime:
    if not raw:
        return fallback
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            return dt.astimezone().replace(tzinfo=None)
        return dt
    except ValueError:
        return fallback


def _snapshot_from_official_payload(
    payload: dict[str, Any],
    default_account: str,
    last_received_at: datetime,
    source_label: str,
    initial_offset: int | None = None,
) -> UsageSnapshot:
    raw_5 = payload.get("fiveHourPercent")
    raw_7 = payload.get("sevenDayPercent")
    five_pct = clamp_pct(float(raw_5)) if isinstance(raw_5, (int, float)) else 100
    seven_pct = clamp_pct(float(raw_7)) if isinstance(raw_7, (int, float)) else 100

    used_5 = payload.get("fiveHourUsedPercent")
    used_7 = payload.get("sevenDayUsedPercent")
    burn_5h = float(payload.get("burnRate5hPerHour", 0.0))
    burn_7d = float(payload.get("burnRate7dPerHour", 0.0))

    if payload.get("paceOverride") in ("Bajo", "Moderado", "Rápido"):
        pace = str(payload["paceOverride"])
        diamond = pace == "Rápido"
        headline = str(
            payload.get("predictionTextOverride")
            or "Datos leídos directamente desde gemini.google.com/usage"
        )
    elif five_pct <= 0 or seven_pct <= 0:
        pace, diamond = "Rápido", True
        headline = "Límite alcanzado · esperando próximo restablecimiento"
    elif five_pct <= 15 or seven_pct <= 15:
        pace, diamond = "Rápido", True
        headline = "Consumo alto · cerca del límite de tu plan"
    elif five_pct <= 40 or seven_pct <= 35:
        pace, diamond = "Moderado", False
        headline = "Ritmo sostenido · revisá el próximo restablecimiento"
    else:
        pace, diamond = "Bajo", False
        headline = "Es poco probable que se agote antes del próximo reinicio"

    if payload.get("predictionTextOverride"):
        headline = str(payload["predictionTextOverride"])

    fetched_dt = _parse_local_naive_dt(payload.get("officialFetchedAt"), last_received_at)
    reset_5_dt = _parse_local_naive_dt(
        payload.get("fiveHourResetAt"), datetime.now() + timedelta(hours=5)
    )
    reset_7_dt = _parse_local_naive_dt(
        payload.get("sevenDayResetAt"), datetime.now() + timedelta(days=7)
    )
    expires_dt = _parse_local_naive_dt(
        payload.get("fullResetExpiresAt"), datetime.now() + timedelta(days=5)
    )

    plan_label = payload.get("plan")
    if isinstance(plan_label, str):
        plan_label = plan_label.strip() or None
    else:
        plan_label = None

    return UsageSnapshot(
        account_name=str(payload.get("accountName") or default_account),
        five_hour_pct=five_pct,
        seven_day_pct=seven_pct,
        five_hour_reset_at=reset_5_dt,
        seven_day_reset_at=reset_7_dt,
        full_reset_count=int(payload.get("fullResetCount", 0)),
        full_reset_expires_at=expires_dt,
        pace=pace,
        show_alert_diamond=diamond,
        prediction_headline=headline,
        burn_rate_5h_per_hour=burn_5h,
        burn_rate_7d_per_hour=burn_7d,
        last_success_at=fetched_dt,
        is_offline_cached=bool(payload.get("offline", False)),
        source_label=source_label,
        initial_offset_seconds=initial_offset,
        five_hour_reset_text=(
            str(payload["fiveHourResetText"]).strip()
            if payload.get("fiveHourResetText")
            else None
        ),
        seven_day_reset_text=(
            str(payload["sevenDayResetText"]).strip()
            if payload.get("sevenDayResetText")
            else None
        ),
        is_official=payload.get("source") == "gemini-usage-page",
        plan_label=plan_label,
        five_hour_used_pct=float(used_5) if isinstance(used_5, (int, float)) else None,
        seven_day_used_pct=float(used_7) if isinstance(used_7, (int, float)) else None,
    )


class LocalhostWebhookProvider(BaseUsageProvider):
    """Servidor HTTP local en 127.0.0.1:47621 para scripts locales o extensiones de Chrome."""

    mode = "webhook"

    def __init__(
        self,
        host: str = "127.0.0.1",
        port: int = 47621,
        on_update: Callable[[], None] | None = None,
    ) -> None:
        self.host = host
        self.port = port
        self.on_update = on_update
        self._lock = threading.Lock()
        self._payload: dict[str, Any] = {}
        self._received_count = 0
        self._last_at = datetime.now()
        self._server: ThreadingHTTPServer | None = None
        self._load_cached_official()

    def _load_cached_official(self) -> None:
        try:
            cache_file = _official_cache_path()
            if not cache_file.exists():
                return
            data = json.loads(cache_file.read_text(encoding="utf-8"))
            if isinstance(data, dict) and _is_official_payload(data):
                self._payload = data
                self._received_count = 1
                self._last_at = _parse_local_naive_dt(data.get("officialFetchedAt"), datetime.now())
        except Exception:
            pass

    def _save_cached_official(self, payload: dict[str, Any]) -> None:
        try:
            cache_file = _official_cache_path()
            if _is_official_payload(payload):
                cache_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            elif payload.get("events") == [] and cache_file.exists():
                cache_file.unlink()
        except Exception:
            pass

    def has_official_snapshot(self) -> bool:
        with self._lock:
            return self._received_count > 0 and _is_official_payload(self._payload)

    def start(self) -> None:
        if self._server is not None:
            return
        provider = self

        class Handler(BaseHTTPRequestHandler):
            def _send_cors_headers(self) -> None:
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")

            def do_OPTIONS(self) -> None:  # noqa: N802
                self.send_response(204)
                self._send_cors_headers()
                self.end_headers()

            def do_POST(self) -> None:  # noqa: N802
                if self.path != "/usage":
                    self.send_response(404)
                    self._send_cors_headers()
                    self.end_headers()
                    return
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > 1_000_000:
                    self.send_response(400)
                    self._send_cors_headers()
                    self.end_headers()
                    return
                try:
                    data = json.loads(self.rfile.read(length).decode("utf-8"))
                    if not isinstance(data, dict):
                        raise ValueError("Payload must be a JSON object")
                except (ValueError, UnicodeDecodeError):
                    self.send_response(400)
                    self._send_cors_headers()
                    self.end_headers()
                    return

                with provider._lock:
                    provider._payload = data
                    provider._received_count += 1
                    provider._last_at = datetime.now()
                provider._save_cached_official(data)

                if provider.on_update:
                    provider.on_update()

                body = json.dumps({"ok": True}).encode("utf-8")
                self.send_response(200)
                self._send_cors_headers()
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

        self._server = ThreadingHTTPServer((self.host, self.port), Handler)
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    def get_snapshot(self, account_name: str) -> UsageSnapshot:
        with self._lock:
            payload = dict(self._payload)
            count = self._received_count
            last_at = self._last_at

        if _is_official_payload(payload):
            label = (
                "gemini.google.com/usage (oficial)"
                if payload.get("source") == "gemini-usage-page"
                else f"Webhook 127.0.0.1:{self.port} · {count} POST"
            )
            return _snapshot_from_official_payload(
                payload=payload,
                default_account=account_name,
                last_received_at=last_at,
                source_label=label,
                initial_offset=None if count > 0 else 266,
            )

        if isinstance(payload.get("events"), list):
            return compute_from_logs(
                payload,
                default_account=account_name,
                source_label=f"Webhook localhost · {count} POST",
            )

        return UsageSnapshot(
            account_name=str(payload.get("accountName") or account_name),
            five_hour_pct=100,
            seven_day_pct=100,
            five_hour_reset_at=datetime.now() + timedelta(hours=5),
            seven_day_reset_at=datetime.now() + timedelta(days=7),
            full_reset_count=0,
            full_reset_expires_at=datetime.now() + timedelta(days=5),
            pace="Bajo",
            show_alert_diamond=False,
            prediction_headline="Esperando datos de la extensión o de gemini.google.com/usage",
            burn_rate_5h_per_hour=0.0,
            burn_rate_7d_per_hour=0.0,
            last_success_at=last_at,
            is_offline_cached=False,
            source_label=f"Webhook 127.0.0.1:{self.port} · sin datos aún",
        )


def _extract_tokens_from_record(rec: dict[str, Any]) -> int:
    """Safely extracts token count from documented Gemini CLI / local JSON log records."""
    if isinstance(rec.get("tokens"), (int, float)):
        return max(0, int(rec["tokens"]))
    toks = rec.get("tokens")
    if isinstance(toks, dict):
        total = toks.get("total")
        if isinstance(total, (int, float)):
            return max(0, int(total))
        in_t = int(toks.get("input", 0) or 0)
        out_t = int(toks.get("output", 0) or 0)
        if in_t + out_t > 0:
            return in_t + out_t
    meta = rec.get("usageMetadata")
    if isinstance(meta, dict):
        total = meta.get("totalTokenCount")
        if isinstance(total, (int, float)):
            return max(0, int(total))
    return 0


def scan_gemini_cli_logs(gemini_tmp_dir: Path | None = None) -> list[dict[str, Any]]:
    """Reads local Gemini CLI session logs from ~/.gemini/tmp/*/chats/*.json(l)."""
    base = gemini_tmp_dir or (Path.home() / ".gemini" / "tmp")
    if not base.exists():
        return []

    events: list[dict[str, Any]] = []
    for path in base.glob("*/chats/*"):
        if path.suffix.lower() not in (".json", ".jsonl"):
            continue
        try:
            raw_text = path.read_text(encoding="utf-8", errors="ignore").strip()
        except OSError:
            continue
        if not raw_text:
            continue

        records: list[dict[str, Any]] = []
        if path.suffix.lower() == ".jsonl":
            for line in raw_text.splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                    if isinstance(item, dict):
                        records.append(item)
                except ValueError:
                    continue
        else:
            try:
                parsed = json.loads(raw_text)
                if isinstance(parsed, dict):
                    msgs = parsed.get("messages")
                    if isinstance(msgs, list):
                        records.extend(m for m in msgs if isinstance(m, dict))
                    else:
                        records.append(parsed)
                elif isinstance(parsed, list):
                    records.extend(m for m in parsed if isinstance(m, dict))
            except ValueError:
                continue

        file_fallback_ts = datetime.fromtimestamp(path.stat().st_mtime).astimezone().isoformat()
        for rec in records:
            ts = rec.get("timestamp") or rec.get("createdAt") or rec.get("time") or file_fallback_ts
            tokens = _extract_tokens_from_record(rec)
            # Only count user/model turns or entries with token counts to avoid double counting noise
            role = str(rec.get("type") or rec.get("role") or "").lower()
            if tokens == 0 and role not in ("user", "gemini", "model", ""):
                continue
            events.append(
                {
                    "timestamp": str(ts),
                    "tokens": tokens,
                    "requests": 1 if role in ("user", "") else 0,
                    "source": "gemini-cli-local",
                }
            )
    return events


class AutoLocalGeminiProvider(BaseUsageProvider):
    """Combina automáticamente logs locales de Gemini CLI con eventos del bridge de Chrome."""

    mode = "auto"

    def __init__(self, webhook_provider: LocalhostWebhookProvider) -> None:
        self.webhook_provider = webhook_provider
        self._last_scan_ts = 0.0
        self._cached_cli_events: list[dict[str, Any]] = []

    def has_local_logs(self) -> bool:
        self._refresh_cli_cache(force=True)
        return len(self._cached_cli_events) > 0

    def _refresh_cli_cache(self, force: bool = False) -> None:
        import time

        now = time.monotonic()
        if not force and (now - self._last_scan_ts) < 15.0:
            return
        self._cached_cli_events = scan_gemini_cli_logs()
        self._last_scan_ts = now

    def get_snapshot(self, account_name: str) -> UsageSnapshot:
        self._refresh_cli_cache()
        webhook_events: list[dict[str, Any]] = []
        with self.webhook_provider._lock:
            raw_hook = dict(self.webhook_provider._payload)
            hook_count = self.webhook_provider._received_count
            hook_last_at = self.webhook_provider._last_at
            if isinstance(raw_hook.get("events"), list):
                webhook_events = list(raw_hook["events"])

        # Priorizar lectura oficial de gemini.google.com/usage enviada por la extensión
        if hook_count > 0 and _is_official_payload(raw_hook):
            return _snapshot_from_official_payload(
                payload=raw_hook,
                default_account=account_name,
                last_received_at=hook_last_at,
                source_label="Auto · gemini.google.com/usage (oficial)",
                initial_offset=None,
            )

        combined = self._cached_cli_events + webhook_events
        source_parts = []
        if self._cached_cli_events:
            source_parts.append(f"Gemini CLI ({len(self._cached_cli_events)})")
        if hook_count > 0:
            source_parts.append(f"Chrome ({hook_count})")
        label = "Auto · " + (" + ".join(source_parts) if source_parts else "sin datos locales aún")

        payload: dict[str, Any] = {
            "accountName": account_name,
            "metric": "tokens" if any(e.get("tokens", 0) > 0 for e in combined) else "requests",
            "fiveHourBudgetTokens": 250_000,
            "sevenDayBudgetTokens": 4_500_000,
            "fiveHourBudgetRequests": 50,
            "sevenDayBudgetRequests": 400,
            "events": combined,
        }
        return compute_from_logs(payload, default_account=account_name, source_label=label)

