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
)

_LOGGER = logging.getLogger(__name__)

_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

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
        timeout = DIMMER_TIMEOUT if is_dimmer(self) else DEVICE_TIMEOUT
        return is_recent(self.last_seen, timeout)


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
                
        # Обновляем сигналы самого контроллера
        device.signals.update(packet.signals)
        device.last_seen = datetime.now(timezone.utc)
        device.last_available = True

        if is_new:
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, serial)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, serial)

        # Обновляем виртуальные датчики (по sn)
        for sn, sn_signals in packet.sensor_updates.items():
            sn_device = self.devices.get(sn)
            if sn_device:
                sn_device.signals.update(sn_signals)
                sn_device.last_seen = datetime.now(timezone.utc)
                async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, sn)
            else:
                _LOGGER.debug("Received update for unknown sensor sn=%s, ignoring", sn)

        for key in IR_RAW_KEYS:
            if key in packet.signals:
                decoded = decode_irraw(packet.signals[key])
                if decoded:
                    async_dispatcher_send(self.hass, SIGNAL_IR_RECEIVED, serial, decoded)

    # ------------- availability -------------

    async def _async_check_availability(self, _now) -> None:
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
                    "signals": {
                        key: value
                        for key, value in device.signals.items()
                        if key in _PERSISTED_SIGNALS
                    },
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
            device.signals = dict(item.get("signals") or {})
            self.devices[serial] = device
        _LOGGER.info("Restored %d UJIN local devices from storage", len(self.devices))
