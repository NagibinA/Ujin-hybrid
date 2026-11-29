"""UDP hub for UJIN Local."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import logging
import socket
import time
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store

from .const import (
    AVAILABILITY_REFRESH_INTERVAL,
    CURATED_SENSOR_KEYS,
    DEFAULT_PORT,
    DEVICE_TIMEOUT,
    DIMMER_TIMEOUT,
    DISCOVERY_INTERVAL,
    HEAT_RELAY_KEYS,
    IR_RAW_KEYS,
    LEAK_KEYS,
    PERSISTENCE_INTERVAL,
    PERSISTED_DEVICES_KEY,
    RELAY_INPUT_KEYS,
    RELAY_KEYS,
    SIGNAL_DEVICE_ADDED,
    SIGNAL_DEVICE_UPDATED,
    SIGNAL_IR_RECEIVED,
    TARGET_TEMPERATURE_KEYS,
    VALVE_KEYS,
)
from .helpers import is_dimmer
from .ir_decoder import decode_irraw
from .protocol import (
    ParsedPacket,
    build_management_command,
    is_recent,
    parse_packet,
    value_is_on,
)

_LOGGER = logging.getLogger(__name__)

_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

# Виртуальные сенсоры (BLE-датчики) сами не шлют UDP: мы видим их только в
# дельтах контроллера. Каденс отчётов не измерен, поэтому таймаут доступности
# для них длинный, чтобы сущность не мигала "недоступен".
VIRTUAL_DEVICE_TIMEOUT = 3600

# Коды модулей из ext_mod: m=112 — датчик протечки (в ss-tbl фигурирует как "cps").
MODULE_MODEL_CODES = {112: "ujin-cps"}

# Ключи, по которым обновление сущностей должно пройти мгновенно, без троттлинга.
_INSTANT_KEYS = frozenset(
    (
        *LEAK_KEYS,
        "alarm",
        "rele-w",
        "en-bz",
        *HEAT_RELAY_KEYS,
        *VALVE_KEYS,
        *RELAY_KEYS,
        *RELAY_INPUT_KEYS,
        *TARGET_TEMPERATURE_KEYS,
    )
)

_DISPATCH_MIN_INTERVAL = 1.0

_CRITICAL_SIGNALS = frozenset(
    (
        *TARGET_TEMPERATURE_KEYS,
        *HEAT_RELAY_KEYS,
        *LEAK_KEYS,
        *VALVE_KEYS,
        *RELAY_KEYS,
        *RELAY_INPUT_KEYS,
        "kid-bl",
        "br-lcd",
        "br",
        "br1",
        "br2",
        "r",
        "g",
        "b",
        "w1",
        "w2",
        "max-lg-a1",
        "max-lg-a2",
        "lamp_a1",
        "lamp_a2",
        "rele-w",
        "alarm",
        "en-bz",
        "int-sen",
    )
)
_PERSISTED_SIGNALS = (
    CURATED_SENSOR_KEYS
    | _CRITICAL_SIGNALS
    | frozenset(("ver", "ip", "udpp"))
)


@dataclass(slots=True)
class UjinDevice:
    """Runtime state of one local UJIN device."""

    serial: int
    model: str
    ip_address: str
    token: str | None = None
    signals: dict[str, Any] = field(default_factory=dict)
    last_seen: datetime = field(default=_EPOCH)
    last_available: bool | None = None
    management_port: int = DEFAULT_PORT
    # Виртуальное устройство: реального UDP-источника нет, живёт на дельтах контроллера.
    is_virtual: bool = False
    # Карты модулей контроллера: id -> код типа (из ext_mod).
    module_models: dict[int, int] = field(default_factory=dict)
    # Ключи, реально приходящие по UDP от этого устройства. Нужны, чтобы
    # облачные-only сигналы (например, kvh-t1) обновлялись при каждом
    # опросе, а локально-подтверждённые не затирались облаком.
    local_keys: set[str] = field(default_factory=set)

    def first_signal(self, keys: tuple[str, ...]) -> tuple[str | None, Any]:
        for key in keys:
            if key in self.signals:
                return key, self.signals[key]
        normalized = {signal.lower(): signal for signal in self.signals}
        for key in keys:
            signal = normalized.get(key.lower())
            if signal is not None:
                return signal, self.signals[signal]
        return None, None

    def signal_by_alias(self, aliases: tuple[str, ...]) -> tuple[str | None, Any]:
        wanted = {alias.lower() for alias in aliases}
        for signal_name, value in self.signals.items():
            if signal_name.lower() in wanted:
                return signal_name, value
        return None, None

    @property
    def available(self) -> bool:
        if self.is_virtual:
            return is_recent(self.last_seen, VIRTUAL_DEVICE_TIMEOUT)
        timeout = DIMMER_TIMEOUT if is_dimmer(self) else DEVICE_TIMEOUT
        return is_recent(self.last_seen, timeout)


def _extract_modules(raw: dict[str, Any]) -> list[dict[str, int]]:
    """Достаёт ext_mod из сырого пакета (без флэттенинга, чтобы не терять слоты)."""
    data = raw.get("data") if isinstance(raw, dict) else None
    if isinstance(data, list):
        mods = None
        for item in data:
            if isinstance(item, dict) and "ext_mod" in item:
                mods = item["ext_mod"]
    else:
        mods = data.get("ext_mod") if isinstance(data, dict) else None
    out: list[dict[str, int]] = []
    if isinstance(mods, list):
        for entry in mods:
            if not isinstance(entry, dict) or not entry.get("id"):
                continue
            try:
                out.append({"id": int(entry["id"]), "m": int(entry.get("m", 0))})
            except (TypeError, ValueError):
                continue
    return out


class _UdpProtocol(asyncio.DatagramProtocol):
    def __init__(self, hub: "UjinHub"):
        self.hub = hub

    def connection_made(self, transport):
        self.hub.transport = transport

    def datagram_received(self, data: bytes, addr):
        self.hub.handle_datagram(data, addr)


class UjinHub:
    """Local UDP hub: fire-and-forget commands, push-only state."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, port: int):
        self.hass = hass
        self.entry = entry
        self.port = port
        self.devices: dict[int, UjinDevice] = {}
        self.transport: asyncio.DatagramTransport | None = None
        self._store = Store(hass, 1, f"{PERSISTED_DEVICES_KEY}_{entry.entry_id}.json")
        self._persist_dirty = False
        self._unsubs: list = []
        # Троттлинг dispatch: не спамим листенеры координатора чаще 1 раза/с,
        # кроме критичных ключей (тревога, кран и т. п.).
        self._last_dispatch: dict[int, float] = {}
        self._pending_dispatch: set[int] = set()

    async def async_start(self) -> None:
        loop = asyncio.get_running_loop()

        def make_sock():
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            sock.setblocking(False)
            sock.bind(("0.0.0.0", self.port))
            return sock

        try:
            transport, _ = await loop.create_datagram_endpoint(
                lambda: _UdpProtocol(self), sock=make_sock()
            )
            self.transport = transport
            _LOGGER.info("UJIN local UDP listener STARTED on port %s", self.port)
        except OSError as err:
            _LOGGER.error("Failed to bind UDP port %s: %s", self.port, err)
            self.transport = None

        await self._async_restore()
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._async_check_availability, timedelta(seconds=AVAILABILITY_REFRESH_INTERVAL)
            )
        )
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._async_flush_persistence, timedelta(seconds=PERSISTENCE_INTERVAL)
            )
        )
        self._unsubs.append(
            async_track_time_interval(self.hass, self._async_periodic_discovery, timedelta(seconds=DISCOVERY_INTERVAL))
        )
        await self.async_discover()

    async def async_stop(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self.transport is not None:
            self.transport.close()
            self.transport = None

    # ------------- registry helpers -------------

    def is_local(self, serial: int) -> bool:
        return serial in self.devices

    def get_device(self, serial: int) -> UjinDevice | None:
        return self.devices.get(serial)

    def seed_credentials(
        self,
        serial: int,
        token: str | None = None,
        ip_address: str | None = None,
        model: str | None = None,
    ) -> None:
        device = self.devices.get(serial)
        if device is None:
            if not ip_address and not token:
                return
            device = UjinDevice(
                serial=serial,
                model=model or "UJIN device",
                ip_address=ip_address or "",
                token=token,
                last_seen=_EPOCH,
            )
            self.devices[serial] = device
            _LOGGER.debug("Seeded UJIN device %s from cloud data", serial)
        if token:
            device.token = token
        if ip_address:
            device.ip_address = ip_address
        if model and device.model in (None, "UJIN device"):
            device.model = model

    # ------------- commands (fire-and-forget) -------------

    async def async_send_changes(self, serial: int, changes: dict[str, Any]) -> None:
        if self.transport is None:
            raise HomeAssistantError("UJIN local transport is not available")
        device = self.devices.get(serial)
        if device is None:
            raise HomeAssistantError(f"UJIN device {serial} is not known locally")
        if not device.token:
            raise HomeAssistantError(f"UJIN device {serial} has no token yet")
        unique_id = int(time.time_ns() // 1_000_000 % 100_000_000)
        payload = build_management_command(serial, device.token, unique_id, changes)
        self.transport.sendto(payload, (device.ip_address, device.management_port))
        _LOGGER.debug(
            "UJIN command sent to %s (%s:%s): %s",
            serial,
            device.ip_address,
            device.management_port,
            changes,
        )

    # ------------- discovery -------------

    async def async_discover(self) -> None:
        if self.transport is None:
            return
        try:
            self.transport.sendto(b"Discovery", ("255.255.255.255", self.port))
            _LOGGER.debug("UDP: sent Discovery broadcast")
        except Exception as err:
            _LOGGER.warning("Failed to send Discovery: %s", err)

    async def _async_periodic_discovery(self, _now) -> None:
        await self.async_discover()

    # ------------- packets -------------

    def handle_datagram(self, data: bytes, addr) -> None:
        packet = parse_packet(data)
        if packet is None:
            return
        _LOGGER.debug(
            "LOCAL PACKET: serial=%s model=%s addr=%s signals=%s sensor_updates=%s",
            packet.serial,
            packet.model,
            addr,
            packet.signals,
            packet.sensor_updates,
        )
        self._update_device(packet, addr)

    def _update_device(self, packet: ParsedPacket, addr) -> None:
        serial = packet.serial
        device = self.devices.get(serial)
        is_new = device is None
        if device is None:
            device = UjinDevice(serial=serial, model=packet.model, ip_address=addr[0])
            self.devices[serial] = device
        else:
            device.ip_address = addr[0]
            if packet.model and packet.model != "UJIN device":
                device.model = packet.model
        if packet.token:
            device.token = packet.token
        if (udpp := packet.signals.get("udpp")) is not None:
            try:
                device.management_port = int(udpp)
            except (TypeError, ValueError):
                pass

        self._refresh_bindings(device, packet)
        device.signals.update(packet.signals)
        device.local_keys.update(packet.signals.keys())
        device.last_seen = datetime.now(timezone.utc)
        device.last_available = True

        if is_new:
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, serial)
        self._dispatch_updated(device, force=self._wants_instant(packet.signals))

        # Полный статус тоже может нести состояние сенсора — зеркалим на датчики.
        if "int-sen" in packet.signals:
            self._mirror_to_sensors(
                device, packet.signals["int-sen"], packet.signals.get("int-evt")
            )

        for sn, sn_signals in packet.sensor_updates.items():
            if sn == 0 or sn == serial:
                # Дельта событий собственного сенсора контроллера (sn:0):
                # int-sen/int-evt/rele-w/alarm относятся к самому контроллеру.
                device.signals.update(sn_signals)
                device.local_keys.update(sn_signals.keys())
                if "int-sen" in sn_signals:
                    self._mirror_to_sensors(
                        device, sn_signals["int-sen"], sn_signals.get("int-evt")
                    )
                self._dispatch_updated(device, force=self._wants_instant(sn_signals))
                continue
            sn_device = self.devices.get(sn)
            if sn_device is None:
                sn_device = self._create_virtual_sensor(sn, device)
            sn_device.signals.update(sn_signals)
            sn_device.local_keys.update(sn_signals.keys())
            sn_device.last_seen = datetime.now(timezone.utc)
            self._dispatch_updated(sn_device, force=self._wants_instant(sn_signals))
            # Событие сенсора (int-sen) зеркалим НА контроллер: его собственный
            # "Датчик протечки" и правила тревоги читают int-sen у себя.
            if "int-sen" in sn_signals:
                self._mirror_to_controller(
                    device, sn_device, sn_signals["int-sen"], sn_signals.get("int-evt")
                )

        for key in IR_RAW_KEYS:
            if key in packet.signals:
                decoded = decode_irraw(packet.signals[key])
                if decoded:
                    async_dispatcher_send(self.hass, SIGNAL_IR_RECEIVED, serial, decoded)

    # ------------- bindings and virtual sensors -------------

    def _refresh_bindings(self, device: UjinDevice, packet: ParsedPacket) -> None:
        modules = _extract_modules(packet.raw)
        if modules:
            device.module_models = {m["id"]: m["m"] for m in modules}

    def _create_virtual_sensor(self, sn: int, controller: UjinDevice) -> UjinDevice:
        code = controller.module_models.get(sn)
        if code is not None:
            model = MODULE_MODEL_CODES.get(code, f"ujin-module-m{code}")
        else:
            model = "UJIN sensor"
        sn_device = UjinDevice(serial=sn, model=model, ip_address="", is_virtual=True)
        self.devices[sn] = sn_device
        _LOGGER.info(
            "UJIN: registered virtual sensor sn=%s (m=%s) from controller %s",
            sn,
            code,
            controller.serial,
        )
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, sn)
        return sn_device

    def _mirror_to_sensors(
        self, controller: UjinDevice, int_sen: Any, int_evt: Any | None
    ) -> None:
        """int-sen из блока контроллера (sn:0 или полный статус) — на все датчики."""
        for sn in list(controller.module_models):
            sn_device = self.devices.get(sn)
            if sn_device is None:
                sn_device = self._create_virtual_sensor(sn, controller)
            sn_device.signals["int-sen"] = int_sen
            if int_evt is not None:
                sn_device.signals["int-evt"] = int_evt
            sn_device.last_seen = datetime.now(timezone.utc)
            self._dispatch_updated(sn_device, force=True)

    def _mirror_to_controller(
        self,
        controller: UjinDevice,
        sensor: UjinDevice,
        int_sen: Any,
        int_evt: Any | None,
    ) -> None:
        """int-sen из дельты сенсора (sn=<id>) — на контроллер.

        Контроллер ретранслирует состояние сенсора, но его собственные сигналы
        без этого зеркала остаются без int-sen, и сущность на карточке
        контроллера не шевелится. Агрегация по нескольким сенсорам: ON, если
        сработал хотя бы один; сброс — когда все сухие.
        """
        new_state = value_is_on(int_sen)
        if new_state:
            controller.signals["int-sen"] = 1
        elif not any(
            value_is_on(self.devices.get(sn).signals.get("int-sen", 0))
            for sn in controller.module_models
            if sn != sensor.serial and sn in self.devices
        ):
            controller.signals["int-sen"] = 0
        if int_evt is not None:
            controller.signals["int-evt"] = int_evt
        self._dispatch_updated(controller, force=True)

    # ------------- dispatch -------------

    def _wants_instant(self, keys: Any) -> bool:
        try:
            return any(key in _INSTANT_KEYS for key in keys)
        except TypeError:
            return False

    def _dispatch_updated(self, device: UjinDevice, force: bool = False) -> None:
        now = time.monotonic()
        if (
            not force
            and now - self._last_dispatch.get(device.serial, 0.0) < _DISPATCH_MIN_INTERVAL
        ):
            self._pending_dispatch.add(device.serial)
            return
        self._last_dispatch[device.serial] = now
        self._pending_dispatch.discard(device.serial)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, device.serial)

    # ------------- availability -------------

    async def _async_check_availability(self, _now) -> None:
        # Сбрасываем отложенные некритичные обновления.
        for serial in list(self._pending_dispatch):
            self._pending_dispatch.discard(serial)
            if (device := self.devices.get(serial)) is not None:
                self._last_dispatch[serial] = time.monotonic()
                async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, serial)
        for device in list(self.devices.values()):
            is_available = device.available
            if is_available != device.last_available:
                device.last_available = is_available
                _LOGGER.debug(
                    "UJIN device %s availability -> %s", device.serial, is_available
                )
                async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, device.serial)

    # ------------- persistence -------------

    def _persist_device(self, device: UjinDevice) -> None:
        self._persist_dirty = True

    async def _async_flush_persistence(self, _now=None) -> None:
        if not self._persist_dirty:
            return
        self._persist_dirty = False
        data = []
        for device in self.devices.values():
            data.append(
                {
                    "serial": device.serial,
                    "model": device.model,
                    "ip": device.ip_address,
                    "token": device.token,
                    "port": device.management_port,
                    "virtual": device.is_virtual,
                    "signals": {
                        key: value
                        for key, value in device.signals.items()
                        if key in _PERSISTED_SIGNALS
                    },
                    "local_keys": sorted(device.local_keys & _PERSISTED_SIGNALS),
                }
            )
        await self._store.async_save(data)

    async def _async_restore(self) -> None:
        data = await self._store.async_load()
        if not data:
            return
        for item in data:
            try:
                serial = int(item["serial"])
            except (KeyError, TypeError, ValueError):
                continue
            device = UjinDevice(
                serial=serial,
                model=item.get("model") or "UJIN device",
                ip_address=item.get("ip") or "",
                token=item.get("token"),
                last_seen=_EPOCH,
            )
            device.management_port = item.get("port") or DEFAULT_PORT
            device.is_virtual = bool(item.get("virtual"))
            device.signals = dict(item.get("signals") or {})
            device.local_keys = set(item.get("local_keys") or [])
            self.devices[serial] = device
        _LOGGER.info("Restored %d UJIN local devices from storage", len(self.devices))
