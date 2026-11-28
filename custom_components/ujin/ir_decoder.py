"""Raw IR decoder for UJIN irraw arrays (NEC / Samsung / Samsung36)."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

_LOGGER = logging.getLogger(__name__)


@dataclass(slots=True)
class DecodedIr:
    """Decoded IR command."""

    protocol: str          # "NEC", "Samsung", "Samsung36", "Unknown"
    address: int | None    # 8-bit (NEC) or 16-bit (Samsung36)
    command: int | None    # 8-bit (NEC) or 16-bit (Samsung36)
    data: int | None       # полное 32-bit (Samsung) или None
    bits: int              # реальное число бит
    raw: list[int]         # исходный массив

    def as_text(self) -> str:
        if self.protocol == "Samsung":
            return f"Samsung: Data=0x{self.data:08X} ({self.bits} bits)"
        if self.protocol == "Samsung36":
            return f"Samsung36: Addr=0x{self.address:04X} Cmd=0x{self.command:04X}"
        if self.protocol == "NEC":
            return f"NEC: Addr=0x{self.address:02X} Cmd=0x{self.command:02X}"
        return f"Unknown ({self.bits} bits)"

    def as_dict(self) -> dict[str, Any]:
        return {
            "protocol": self.protocol,
            "address": self.address,
            "command": self.command,
            "data": self.data,
            "bits": self.bits,
            "raw": self.raw,
        }


def _normalize(raw: list[int]) -> list[int]:
    """Приводим массив к списку положительных int, отбрасываем мусор."""
    out: list[int] = []
    for value in raw:
        if not isinstance(value, (int, float)):
            continue
        ivalue = int(value)
        if ivalue <= 0:
            continue
        out.append(ivalue)
    return out


def _split_pulses(raw: list[int]) -> tuple[list[int], list[int]]:
    """Разделяем на несущие (odd) и паузы (even).

    UJIN irraw — чередование: [carrier, space, carrier, space, ...].
    Первый элемент (36000) — маркер, его пропускаем.
    """
    body = raw[1:] if len(raw) > 1 else raw
    carriers = body[0::2]
    spaces = body[1::2]
    return carriers, spaces


def _median(values: list[int]) -> float:
    if not values:
        return 0.0
    sorted_vals = sorted(values)
    n = len(sorted_vals)
    mid = n // 2
    if n % 2:
        return float(sorted_vals[mid])
    return (sorted_vals[mid - 1] + sorted_vals[mid]) / 2.0


def _decode_bits(spaces: list[int]) -> list[int]:
    """Классифицируем паузы как 0 (короткая) или 1 (длинная).

    Порог — середина между медианой коротких и медианой длинных.
    Устойчиво к тикам и мкс.
    """
    if len(spaces) < 4:
        return []
    med = _median(spaces)
    short = [s for s in spaces if s < med]
    long_ = [s for s in spaces if s >= med]
    if not short or not long_:
        return []
    threshold = (max(short) + min(long_)) / 2.0
    return [1 if s >= threshold else 0 for s in spaces]


def _bits_to_bytes(bits: list[int]) -> bytes:
    """NEC/Samsung передают LSB first. Собираем байты."""
    if len(bits) % 8 != 0:
        return b""
    out = bytearray()
    for i in range(0, len(bits), 8):
        byte = 0
        for j, bit in enumerate(bits[i : i + 8]):
            byte |= (bit & 1) << j
        out.append(byte)
    return bytes(out)


def _check_nec(data: bytes) -> tuple[int, int] | None:
    """NEC: addr, ~addr, cmd, ~cmd (все 8-битные, LSB first)."""
    if len(data) != 4:
        return None
    addr, addr_inv, cmd, cmd_inv = data
    if (addr ^ addr_inv) != 0xFF:
        return None
    if (cmd ^ cmd_inv) != 0xFF:
        return None
    return addr, cmd


def _check_samsung(data: bytes) -> tuple[int, int] | None:
    """Samsung: addr_low, addr_high, cmd, ~cmd."""
    if len(data) != 4:
        return None
    addr_low, addr_high, cmd, cmd_inv = data
    if (cmd ^ cmd_inv) != 0xFF:
        return None
    address = (addr_high << 8) | addr_low
    return address, cmd


def _check_samsung36(data: bytes) -> tuple[int, int] | None:
    """Samsung36: 16-bit address + 16-bit command, без инверсии."""
    if len(data) != 4:
        return None
    addr_low, addr_high, cmd_low, cmd_high = data
    return (addr_high << 8) | addr_low, (cmd_high << 8) | cmd_low


def decode_irraw(raw: Any) -> DecodedIr | None:
    """Главная точка входа: принимает irraw, возвращает DecodedIr или None."""
    if not isinstance(raw, list) or len(raw) < 8:
        return None
    normalized = _normalize(raw)
    if len(normalized) < 8:
        return None

    _, spaces = _split_pulses(normalized)
    bits = _decode_bits(spaces)
    if not bits:
        return None

    if len(bits) > 32 and len(bits) % 8 != 0:
        bits = bits[: (len(bits) // 8) * 8]
    if len(bits) < 32:
        return None
    bits = bits[:32]

    data = _bits_to_bytes(bits)
    if not data or len(data) != 4:
        return None

    nec = _check_nec(data)
    if nec is not None:
        addr, cmd = nec
        _LOGGER.debug("Decoded NEC: addr=0x%02X cmd=0x%02X", addr, cmd)
        return DecodedIr(
            protocol="NEC",
            address=addr,
            command=cmd,
            data=None,
            bits=32,
            raw=list(raw),
        )

    samsung = _check_samsung(data)
    if samsung is not None:
        addr, cmd = samsung
        _LOGGER.debug("Decoded Samsung: addr=0x%04X cmd=0x%02X", addr, cmd)
        return DecodedIr(
            protocol="Samsung",
            address=addr,
            command=cmd,
            data=int.from_bytes(data, "little"),
            bits=32,
            raw=list(raw),
        )

    samsung36 = _check_samsung36(data)
    if samsung36 is not None:
        addr, cmd = samsung36
        _LOGGER.debug("Decoded Samsung36: addr=0x%04X cmd=0x%04X", addr, cmd)
        return DecodedIr(
            protocol="Samsung36",
            address=addr,
            command=cmd,
            data=int.from_bytes(data, "little"),
            bits=32,
            raw=list(raw),
        )

    _LOGGER.debug("Unknown IR protocol, raw bits: %s", bits)
    return DecodedIr(
        protocol="Unknown",
        address=None,
        command=None,
        data=None,
        bits=len(bits),
        raw=list(raw),
    )