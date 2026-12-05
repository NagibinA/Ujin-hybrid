"""Pure protocol helpers for local UJIN UDP."""
from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
from dataclasses import dataclass, field
from typing import Any

_LOGGER = logging.getLogger(__name__)

_SERVICE_KEYS = {"token", "n", "uniq_id", "sn"}


@dataclass(slots=True)
class ParsedPacket:
    serial: int
    model: str
    token: str | None
    signals: dict[str, Any]
    sensor_updates: dict[int, dict[str, Any]] = field(default_factory=dict)
    unique_id: int | str | None = None
    raw: dict[str, Any] = field(default_factory=dict)


def _flatten(value: Any) -> dict[str, Any]:
    signals: dict[str, Any] = {}
    if isinstance(value, dict):
        for k, v in value.items():
            if k in _SERVICE_KEYS:
                continue
            if isinstance(v, (dict, list)):
                for sub, subval in _flatten(v).items():
                    signals[f"{k}.{sub}"] = subval
            else:
                signals[k] = v
    elif isinstance(value, list):
        for item in value:
            signals.update(_flatten(item))
    return signals


def parse_packet(payload: bytes | str) -> ParsedPacket | None:
    if isinstance(payload, bytes):
        try:
            payload = payload.decode("utf-8", errors="strict")
        except UnicodeDecodeError:
            return None
    payload = payload.strip().strip("\x00")
    if not payload or payload == "Discovery":
        return None
    try:
        decoded = json.loads(payload)
    except (json.JSONDecodeError, TypeError):
        return None
    if not isinstance(decoded, dict):
        return None

    envelope = decoded.get("header", decoded)
    body = envelope.get("body", envelope)
    serial_raw = body.get("id", envelope.get("id", decoded.get("id")))
    if serial_raw is None:
        return None
    try:
        serial = int(serial_raw)
    except (TypeError, ValueError):
        return None

    model = str(body.get("devName") or body.get("model") or "UJIN device")

    raw_data = decoded.get("data") if "data" in decoded else envelope.get("data")
    if raw_data is None and isinstance(body, dict):
        raw_data = body.get("data")

    signals: dict[str, Any] = {}
    sensor_updates: dict[int, dict[str, Any]] = {}

    if isinstance(raw_data, list):
        for item in raw_data:
            if isinstance(item, dict) and "sn" in item:
                # P2: битый sn не должен убивать весь пакет.
                try:
                    sn = int(item["sn"])
                except (TypeError, ValueError):
                    continue
                sn_data = {k: v for k, v in item.items() if k != "sn"}
                sensor_updates[sn] = _flatten(sn_data)
                
                # КОСТЫЛЬ: принудительно вытаскиваем irraw из данных
                if "irraw" in item:
                    signals["irraw"] = item["irraw"]
            else:
                signals.update(_flatten(item))
    else:
        signals = _flatten(raw_data)

    token_raw = body.get("token") or envelope.get("token") or (
        raw_data.get("token") if isinstance(raw_data, dict) else None
    )
    token = str(token_raw) if token_raw else None
    unique_id = body.get("uniq_id") or envelope.get("uniq_id")

    return ParsedPacket(
        serial=serial,
        model=model,
        token=token,
        signals=signals,
        sensor_updates=sensor_updates,
        unique_id=unique_id,
        raw=decoded,
    )


def build_management_command(
    serial: int, token: str, unique_id: int, changes: dict[str, Any]
) -> bytes:
    command = {
        "command": "management",
        "id": serial,
        "uniq_id": unique_id,
        "token": token,
    }
    command.update(changes)
    return json.dumps(command, separators=(",", ":")).encode()


def is_recent(moment: datetime | None, timeout_seconds: float) -> bool:
    if moment is None:
        return False
    return (datetime.now(timezone.utc) - moment).total_seconds() <= timeout_seconds


def value_is_on(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        return value.strip().lower() in ("1", "on", "true", "yes", "open")
    return False


def whole_degree(
    value: Any,
    minimum: float | None = None,
    maximum: float | None = None,
) -> int | None:
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return None
    if minimum is not None:
        number = max(int(minimum), number)
    if maximum is not None:
        number = min(int(maximum), number)
    return number