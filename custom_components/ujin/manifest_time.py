"""Конвертация времени для манифестных сенсоров."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

_EPOCH_MS_LIMIT = 4102444800.0


def _parse_timestamp(value: Any) -> datetime | None:
    if value is None:
        return None

    if isinstance(value, str):
        s = value.strip()
        if not s:
            return None
        try:
            value = float(s)
        except ValueError:
            try:
                dt = datetime.fromisoformat(s)
            except ValueError:
                return None
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)

    if isinstance(value, bool):
        return None

    try:
        ts = float(value)
    except (TypeError, ValueError):
        return None
    if ts != ts or ts in (float("inf"), float("-inf")):
        return None
    if ts <= 0:
        return None
    if ts > _EPOCH_MS_LIMIT:
        ts /= 1000.0
    try:
        return datetime.fromtimestamp(ts, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def timestamp_to_iso(value: Any) -> str | None:
    dt = _parse_timestamp(value)
    return dt.isoformat() if dt is not None else None


def _format_hhmmss(value: Any, offset_minutes: Any = None) -> str | None:
    dt = _parse_timestamp(value)
    if dt is None:
        return None
    if offset_minutes is not None:
        try:
            dt = dt - timedelta(minutes=int(float(offset_minutes)))
        except (TypeError, ValueError):
            pass
    return dt.astimezone().strftime("%H:%M:%S")


def resolve_utc_offset(spec: Any, signals: dict[str, Any] | None) -> Any:
    """Минуты смещения: число из шаблона или значение сигнала по ключу."""
    if spec is None:
        return None
    raw = getattr(spec, "utc", None)
    if raw is None:
        return None
    if isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        return raw
    if isinstance(raw, str):
        if not signals:
            return None
        return signals.get(raw)
    return None


def sensor_native_value(
    spec: Any,
    raw: Any,
    offset_minutes: Any = None,
) -> Any:
    if spec is None:
        return raw

    is_ts = (
        getattr(spec, "timestamp", False)
        or (getattr(spec, "device_class", None) or "").lower() == "timestamp"
    )

    if is_ts and getattr(spec, "text", False):
        return _format_hhmmss(raw, offset_minutes)

    if is_ts:
        return _parse_timestamp(raw)

    return raw