"""Raw IR decoder for UJIN irraw arrays (NEC / Samsung / Samsung36)."""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

_LOGGER = logging.getLogger(__name__)

@dataclass(slots=True)
class DecodedIr:
    """Decoded IR command."""
    protocol: str
    address: int | None
    command: int | None
    data: int | None
    bits: int
    raw: list[int]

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
    if len(data) != 4:
        return None
    addr, addr_inv, cmd, cmd_inv = data
    if (addr ^ addr_inv) != 0xFF:
        return None
    if (cmd ^ cmd_inv) != 0xFF:
        return None
    return addr, cmd


def _check_samsung(data: bytes) -> tuple[int, int] | None:
    if len(data) != 4:
        return None
    addr_low, addr_high, cmd, cmd_inv = data
    if (cmd ^ cmd_inv) != 0xFF:
        return None
    address = (addr_high << 8) | addr_low
    return address, cmd


def _check_samsung36(data: bytes) -> tuple[int, int] | None:
    if len(data) != 4:
        return None
    addr_low, addr_high, cmd_low, cmd_high = data
    return (addr_high << 8) | addr_low, (cmd_high << 8) | cmd_low


def decode_irraw(raw: Any) -> DecodedIr | None:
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
        return DecodedIr(
            protocol="Samsung36",
            address=addr,
            command=cmd,
            data=int.from_bytes(data, "little"),
            bits=32,
            raw=list(raw),
        )

    # Если протокол не распознан, всё равно возвращаем Unknown,
    # чтобы событие сработало (с сырым массивом).
    return DecodedIr(
        protocol="Unknown",
        address=None,
        command=None,
        data=None,
        bits=len(bits),
        raw=list(raw),
    )