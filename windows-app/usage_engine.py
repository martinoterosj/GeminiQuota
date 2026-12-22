"""Motor de cálculo de cuota móvil (5 horas / 7 días) y predicción de ritmo."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

HOUR_SECONDS = 3600
FIVE_HOURS_SECONDS = 5 * HOUR_SECONDS
SEVEN_DAYS_SECONDS = 7 * 24 * HOUR_SECONDS

WEEKDAYS_ES = ("lun.", "mar.", "mié.", "jue.", "vie.", "sáb.", "dom.")


@dataclass
class UsageSnapshot:
    account_name: str
    five_hour_pct: int
    seven_day_pct: int
    five_hour_reset_at: datetime
    seven_day_reset_at: datetime
    full_reset_count: int
    full_reset_expires_at: datetime
    pace: str  # "Bajo" | "Moderado" | "Rápido"
    show_alert_diamond: bool
    prediction_headline: str
    burn_rate_5h_per_hour: float
    burn_rate_7d_per_hour: float
    last_success_at: datetime
    is_offline_cached: bool = False
    source_label: str = "Simulación"
    initial_offset_seconds: int | None = None
    five_hour_reset_text: str | None = None
    seven_day_reset_text: str | None = None
    is_official: bool = False
    plan_label: str | None = None
    five_hour_used_pct: float | None = None
    seven_day_used_pct: float | None = None


def format_reset_date_es(dt: datetime) -> str:
    local = dt.astimezone() if dt.tzinfo else dt
    weekday = WEEKDAYS_ES[local.weekday()]
    return f"{local:%d/%m/%Y} ({weekday}) {local:%H:%M}"


def clamp_pct(value: float) -> int:
    return max(0, min(100, int(round(value))))


def format_duration_es(hours: float) -> str:
    if hours <= 0:
        return "menos de 1 min"
    total_minutes = round(hours * 60)
    if total_minutes < 60:
        return f"{max(1, total_minutes)} min"
    if hours < 20:
        h = round(hours)
        return "1 hora" if h == 1 else f"{h} horas"
    days = round(hours / 24)
    return "1 día" if days <= 1 else f"{days} días"


def progress_bar_color(remaining_pct: int) -> str:
    if remaining_pct <= 8:
        return "#E05A47"
    if remaining_pct <= 15:
        return "#E5A83B"
    return "#42C867"


def classify_pace(
    remaining_5h: int,
    remaining_7d: int,
    burn_5h: float,
    burn_7d: float,
    hours_left_5h: float,
    hours_left_7d: float,
) -> tuple[str, bool, str]:
    eta_5h = (remaining_5h / burn_5h) if burn_5h > 0.01 else float("inf")
    eta_7d = (remaining_7d / burn_7d) if burn_7d > 0.01 else float("inf")

    exhaust_5h = eta_5h < hours_left_5h
    exhaust_7d = eta_7d < hours_left_7d
    peak_ratio = max(burn_5h / 20.0, burn_7d / (100.0 / 168.0))

    if remaining_5h <= 0 or remaining_7d <= 0:
        return (
            "Rápido",
            True,
            "Límite alcanzado · esperando próximo restablecimiento de ventana",
        )

    soonest = None
    if exhaust_5h and exhaust_7d:
        soonest = min(eta_5h, eta_7d)
    elif exhaust_5h:
        soonest = eta_5h
    elif exhaust_7d:
        soonest = eta_7d

    if soonest is not None:
        return (
            "Rápido",
            True,
            f"Probablemente se agotará antes del reinicio · en aproximadamente {format_duration_es(soonest)}",
        )

    if peak_ratio >= 1.25 or remaining_5h <= 18 or remaining_7d <= 15:
        return (
            "Rápido",
            True,
            "Consumo acelerado · revisá el margen de las ventanas activas",
        )

    if peak_ratio >= 0.72 or remaining_5h <= 45 or remaining_7d <= 35:
        safe_eta = min(eta_5h, eta_7d)
        msg = (
            f"Ritmo sostenido · margen estimado de aproximadamente {format_duration_es(safe_eta)}"
            if safe_eta < float("inf")
            else "Consumo equilibrado respecto a las ventanas activas"
        )
        return ("Moderado", False, msg)

    return ("Bajo", False, "Es poco probable que se agote antes del próximo reinicio")


def compute_from_logs(
    payload: dict[str, Any],
    default_account: str = "Cuenta predeterminada de Gemini",
    source_label: str = "JSON local",
) -> UsageSnapshot:
    now = datetime.now(timezone.utc)
    metric = payload.get("metric", "tokens")
    budget_5h = float(
        payload.get("fiveHourBudgetRequests", 120)
        if metric == "requests"
        else payload.get("fiveHourBudgetTokens", 250_000)
    )
    budget_7d = float(
        payload.get("sevenDayBudgetRequests", 1800)
        if metric == "requests"
        else payload.get("sevenDayBudgetTokens", 4_500_000)
    )

    events = payload.get("events", [])
    start_5h = now - timedelta(seconds=FIVE_HOURS_SECONDS)
    start_7d = now - timedelta(seconds=SEVEN_DAYS_SECONDS)

    used_5h = 0.0
    used_7d = 0.0
    oldest_5h = now
    oldest_7d = now

    for ev in events:
        raw_ts = ev.get("timestamp")
        if not raw_ts:
            continue
        try:
            dt = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if dt > now + timedelta(minutes=1):
            continue

        weight = float(ev.get("requests", 1) if metric == "requests" else ev.get("tokens", 0))
        if dt >= start_7d:
            used_7d += max(0.0, weight)
            if dt < oldest_7d:
                oldest_7d = dt
        if dt >= start_5h:
            used_5h += max(0.0, weight)
            if dt < oldest_5h:
                oldest_5h = dt

    pct_used_5h = (used_5h / max(1.0, budget_5h)) * 100.0
    pct_used_7d = (used_7d / max(1.0, budget_7d)) * 100.0
    rem_5h = clamp_pct(100.0 - pct_used_5h)
    rem_7d = clamp_pct(100.0 - pct_used_7d)

    reset_5h = oldest_5h + timedelta(seconds=FIVE_HOURS_SECONDS)
    reset_7d = oldest_7d + timedelta(seconds=SEVEN_DAYS_SECONDS)
    elapsed_5h = max(0.25, min(5.0, (now - oldest_5h).total_seconds() / HOUR_SECONDS))
    elapsed_7d = max(1.0, min(168.0, (now - oldest_7d).total_seconds() / HOUR_SECONDS))
    burn_5h = round(pct_used_5h / elapsed_5h, 2)
    burn_7d = round(pct_used_7d / elapsed_7d, 2)

    pace, diamond, headline = classify_pace(
        rem_5h,
        rem_7d,
        burn_5h,
        burn_7d,
        max(0.1, (reset_5h - now).total_seconds() / HOUR_SECONDS),
        max(0.1, (reset_7d - now).total_seconds() / HOUR_SECONDS),
    )

    expires_raw = payload.get("fullResetExpiresAt", "2026-12-26T02:18:00")
    try:
        expires_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
    except ValueError:
        expires_dt = now + timedelta(days=5)

    return UsageSnapshot(
        account_name=str(payload.get("accountName") or default_account),
        five_hour_pct=rem_5h,
        seven_day_pct=rem_7d,
        five_hour_reset_at=reset_5h.astimezone(),
        seven_day_reset_at=reset_7d.astimezone(),
        full_reset_count=int(payload.get("fullResetCount", 1)),
        full_reset_expires_at=expires_dt,
        pace=pace,
        show_alert_diamond=diamond,
        prediction_headline=headline,
        burn_rate_5h_per_hour=burn_5h,
        burn_rate_7d_per_hour=burn_7d,
        last_success_at=datetime.now(),
        is_offline_cached=False,
        source_label=source_label,
    )
