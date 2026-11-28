"""Shared helpers that depend on model markers."""

from __future__ import annotations

from .const import (
    DIMMER_MODEL_MARKERS,
    MODEL_MOTION_MARKERS,
    MODEL_SENSOR_PROFILES,
    PULSE_MODEL_MARKERS,
)


def is_dimmer(device) -> bool:
    """Return True if the device is a dimmer (single- or multi-channel)."""
    if device is None:
        return False
    if any(marker in device.model.lower() for marker in DIMMER_MODEL_MARKERS):
        return True
    signals = device.signals
    if any(key in signals for key in ("lamp_a1", "lamp_a2", "br1", "br2", "br")):
        return True
    if "max-lg-a1" in signals or "max-lg-a2" in signals:
        return True
    return False


def sensor_keys_for_model(model: str) -> tuple[str, ...]:
    """Resolve the sensor key set for a device model by substring match."""
    lower = model.lower()
    for marker, keys in MODEL_SENSOR_PROFILES.items():
        if marker in lower:
            return keys
    return ()


def has_motion_profile(model: str) -> bool:
    """Return True if the model is known to expose motion/PIR."""
    lower = model.lower()
    return any(marker in lower for marker in MODEL_MOTION_MARKERS)


def is_pulse(device) -> bool:
    """Return True for multi-sensor Pulse-like devices."""
    if device is None:
        return False
    return any(marker in device.model.lower() for marker in PULSE_MODEL_MARKERS)