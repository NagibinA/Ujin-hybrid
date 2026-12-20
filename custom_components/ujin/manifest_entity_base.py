"""Базовый класс для манифестных сущностей UJIN."""
from __future__ import annotations

from typing import Any

from homeassistant.helpers.entity import EntityCategory

from .entity import UjinEntity


class UjinManifestEntity(UjinEntity):
    """Общая инициализация полей из ManifestSpec."""

    def _init_manifest(self, spec: Any, fallback_name: str | None = None) -> None:
        self._spec = spec
        self._signal = spec.signal
        self._signal_key = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud

        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        elif fallback_name:
            self._attr_name = fallback_name

        if spec.icon:
            self._attr_icon = spec.icon

        if spec.category == "config":
            self._attr_entity_category = EntityCategory.CONFIG
        elif spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    def _live_signal(self, key: str) -> Any:
        if self._hub is not None:
            local = self._hub.devices.get(self._serial)
            if local is not None and key in local.signals:
                return local.signals[key]
        return self._signals.get(key)