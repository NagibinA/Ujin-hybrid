# hub.py
"""UDP hub for UJIN Local."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import json
import logging
from pathlib import Path
import socket
import time
from typing import Any

from homeassistant.components import persistent_notification
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later, async_track_time_interval
from homeassistant.helpers.storage import Store

from .const import (
    AVAILABILITY_REFRESH_INTERVAL,
    CURATED_SENSOR_KEYS,
    DEFAULT_PORT,
    DISCOVERY_INTERVAL,
    DOMAIN,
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
from .ir_decoder import decode_irraw
from .manifest_entities import get_module_model, is_known_model
from .protocol import (
    ParsedPacket,
    build_management_command,
    is_recent,
    parse_packet,
    value_is_on,
)

_LOGGER = logging.getLogger(__name__)

_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

DEVICE_TIMEOUT = 300
VIRTUAL_DEVICE_TIMEOUT = 3600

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
        "br", "br1", "br2",
        "r", "g", "b", "w1", "w2",
        "max-lg-a1", "max-lg-a2",
        "lamp_a1", "lamp_a2",
        "rele-w", "alarm", "en-bz", "int-sen",
    )
)
_PERSISTED_SIGNALS = (
    CURATED_SENSOR_KEYS
    | _CRITICAL_SIGNALS
    | frozenset(("ver", "ip", "udpp"))
)


@dataclass(slots=True)
class UjinDevice:
    serial: int
    model: str
    ip_address: str
    token: str | None = None
    signals: dict[str, Any] = field(default_factory=dict)
    last_seen: datetime = field(default=_EPOCH)
    last_available: bool | None = None
    management_port: int = DEFAULT_PORT
    is_virtual: bool = False
    module_models: dict[int, int] = field(default_factory=dict)
    local_keys: set[str] = field(default_factory=set)
    last_raw: dict[str, Any] = field(default_factory=dict)
    last_raw_packet: dict[str, Any] = field(default_factory=dict)
    unknown_modules: dict[int, dict[str, Any]] = field(default_factory=dict)

    @property
    def available(self) -> bool:
        if self.is_virtual:
            return is_recent(self.last_seen, VIRTUAL_DEVICE_TIMEOUT)
        return is_recent(self.last_seen, DEVICE_TIMEOUT)


def _extract_modules(raw: dict[str, Any]) -> list[dict[str, int]]:
    if not isinstance(raw, dict):
        return []
    header = raw.get("header")
    data = header.get("data") if isinstance(header, dict) else raw.get("data")
    out: list[dict[str, int]] = []
    items = [data] if isinstance(data, dict) else (data if isinstance(data, list) else [])
    for item in items:
        if not isinstance(item, dict):
            continue
        mods = item.get("ext_mod")
        if not isinstance(mods, list):
            continue
        for entry in mods:
            if not isinstance(entry, dict):
                continue
            try:
                mod_id = int(entry.get("id", 0))
                mod_m = int(entry.get("m", 0))
            except (TypeError, ValueError):
                continue
            if not mod_id or not mod_m:
                continue
            out.append({"id": mod_id, "m": mod_m})
    return out


class _UdpProtocol(asyncio.DatagramProtocol):
    def __init__(self, hub: "UjinHub"):
        self.hub = hub

    def connection_made(self, transport):
        self.hub.transport = transport

    def datagram_received(self, data: bytes, addr):
        self.hub.handle_datagram(data, addr)


class UjinHub:
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, port: int):
        self.hass = hass
        self.entry = entry
        self.port = port
        self.devices: dict[int, UjinDevice] = {}
        self.transport: asyncio.DatagramTransport | None = None
        self._store = Store(hass, 1, f"{PERSISTED_DEVICES_KEY}_{entry.entry_id}.json")
        self._persist_dirty = False
        self._unsubs: list = []
        self._last_dispatch: dict[int, float] = {}
        self._pending_dispatch: set[int] = set()
        self._pending_timers: dict[int, Any] = {}
        self._inbox_queue: asyncio.Queue | None = None
        self._inbox_worker_task: asyncio.Task | None = None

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
        self._inbox_queue = asyncio.Queue()
        self._inbox_worker_task = None
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._async_check_availability,
                timedelta(seconds=AVAILABILITY_REFRESH_INTERVAL),
            )
        )
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._async_flush_persistence,
                timedelta(seconds=PERSISTENCE_INTERVAL),
            )
        )
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._async_periodic_discovery,
                timedelta(seconds=DISCOVERY_INTERVAL),
            )
        )
        await self.async_discover()

    async def async_stop(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        for cancel in self._pending_timers.values():
            cancel()
        self._pending_timers.clear()
        if self._inbox_worker_task is not None:
            if not self._inbox_worker_task.done():
                self._inbox_worker_task.cancel()
            try:
                await self._inbox_worker_task
            except (asyncio.CancelledError, Exception):
                pass
            self._inbox_worker_task = None
        self._inbox_queue = None
        try:
            await self._async_flush_persistence()
        except Exception as err:
            _LOGGER.debug("UJIN: flush persistence on stop failed: %s", err)
        if self.transport is not None:
            self.transport.close()
            self.transport = None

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

        device.signals.update(changes)
        device.local_keys.update(changes.keys())
        self._persist_device()
        self._dispatch_updated(device, force=True)

        self.transport.sendto(payload, (device.ip_address, device.management_port))
        _LOGGER.debug(
            "UJIN command sent to %s (%s:%s): %s",
            serial, device.ip_address, device.management_port, changes,
        )

    async def async_send_virtual_changes(
        self, serial: int, changes: dict[str, Any]
    ) -> None:
        if self.transport is None:
            raise HomeAssistantError("UJIN local transport is not available")

        ctrl_serial, _m, _model = self._find_controller_for(serial)
        if ctrl_serial is None:
            raise HomeAssistantError(f"UJIN: no controller found for child {serial}")

        controller = self.devices.get(ctrl_serial)
        if controller is None:
            raise HomeAssistantError(f"UJIN: controller {ctrl_serial} is not known")
        if not controller.available:
            raise HomeAssistantError(f"UJIN: controller {ctrl_serial} is unavailable")
        if not controller.token:
            raise HomeAssistantError(f"UJIN: controller {ctrl_serial} has no token yet")

        unique_id = int(time.time_ns() // 1_000_000 % 100_000_000)
        payload = build_management_command(serial, controller.token, unique_id, changes)

        child = self.devices.get(serial)
        if child is not None:
            child.signals.update(changes)
            child.local_keys.update(changes.keys())
            self._persist_device()
            self._dispatch_updated(child, force=True)

        self.transport.sendto(
            payload, (controller.ip_address, controller.management_port)
        )
        _LOGGER.debug(
            "UJIN experimental command to child %s via controller %s (%s:%s): %s",
            serial, ctrl_serial, controller.ip_address,
            controller.management_port, changes,
        )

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

    def handle_datagram(self, data: bytes, addr) -> None:
        packet = parse_packet(data)
        if packet is None:
            return
        _LOGGER.debug(
            "LOCAL PACKET: serial=%s model=%s addr=%s signals=%s sensor_updates=%s",
            packet.serial, packet.model, addr, packet.signals, packet.sensor_updates,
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

        if is_known_model(device.model):
            persistent_notification.dismiss(
                self.hass, notification_id=f"ujin_unknown_device_{serial}"
            )
        else:
            self._notify_unknown_device(device)

        device.last_raw_packet = packet.raw

        for k, v in packet.signals.items():
            if k.startswith("ble.") or k.startswith("ext_mod."):
                continue
            device.last_raw[k] = v
        raw_data = packet.raw.get("header", {}).get("data")
        if isinstance(raw_data, dict):
            if isinstance(raw_data.get("ble"), list):
                device.last_raw["ble"] = raw_data["ble"]
            if isinstance(raw_data.get("ext_mod"), list):
                device.last_raw["ext_mod"] = raw_data["ext_mod"]

        if packet.token:
            device.token = packet.token
        if (udpp := packet.signals.get("udpp")) is not None:
            try:
                device.management_port = int(udpp)
            except (TypeError, ValueError):
                pass

        try:
            self._refresh_bindings(device, packet)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("UJIN: refresh_bindings failed for %s: %s", serial, err)

        device.signals.update(packet.signals)
        device.local_keys.update(packet.signals.keys())
        device.last_seen = datetime.now(timezone.utc)
        device.last_available = True
        self._persist_device()

        inbox_data = {
            k: v
            for k, v in packet.signals.items()
            if not k.startswith("ble.") and not k.startswith("ext_mod.")
        }
        if isinstance(raw_data, dict):
            if isinstance(raw_data.get("ble"), list) and raw_data["ble"]:
                inbox_data["ble"] = raw_data["ble"]
            if isinstance(raw_data.get("ext_mod"), list) and raw_data["ext_mod"]:
                inbox_data["ext_mod"] = raw_data["ext_mod"]
        try:
            self._inbox_for_serial(serial, inbox_data)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("UJIN: inbox_for_serial failed for %s: %s", serial, err)

        if is_new:
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, serial)
        self._dispatch_updated(device, force=self._wants_instant(packet.signals))

        if "int-sen" in packet.signals:
            self._mirror_to_sensors(
                device, packet.signals["int-sen"], packet.signals.get("int-evt")
            )

        for sn, sn_signals in packet.sensor_updates.items():
            if sn == 0 or sn == serial:
                device.signals.update(sn_signals)
                device.local_keys.update(sn_signals.keys())
                for k, v in sn_signals.items():
                    device.last_raw[k] = v
                try:
                    self._inbox_for_serial(serial, sn_signals)
                except Exception as err:  # noqa: BLE001
                    _LOGGER.debug("UJIN: inbox_for_serial failed for %s: %s", serial, err)
                if "int-sen" in sn_signals:
                    self._mirror_to_sensors(
                        device, sn_signals["int-sen"], sn_signals.get("int-evt")
                    )

                if "irraw" in sn_signals:
                    decoded = decode_irraw(sn_signals["irraw"])
                    if decoded:
                        self.hass.bus.async_fire(
                            "ujin_ir_received",
                            {
                                "serial": serial,
                                "protocol": decoded.protocol,
                                "address": decoded.address,
                                "command": decoded.command,
                                "data": decoded.data,
                                "bits": decoded.bits,
                                "raw": decoded.raw,
                            },
                        )

                self._dispatch_updated(device, force=self._wants_instant(sn_signals))
                continue
            sn_device = self.devices.get(sn)
            if sn_device is None:
                sn_device = self._create_virtual_sensor(sn, device)
                if sn_device is None:
                    try:
                        self._inbox_for_serial(sn, sn_signals)
                    except Exception as err:  # noqa: BLE001
                        _LOGGER.debug("UJIN: inbox_for_serial failed for %s: %s", sn, err)
                    continue
            sn_device.signals.update(sn_signals)
            sn_device.local_keys.update(sn_signals.keys())

            sn_device.last_raw_packet = packet.raw
            for k, v in sn_signals.items():
                if k.startswith("ble."):
                    continue
                sn_device.last_raw[k] = v
            sn_device.last_raw.setdefault("_model", sn_device.model)

            try:
                self._inbox_for_serial(sn, sn_signals)
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("UJIN: inbox_for_serial failed for %s: %s", sn, err)

            sn_device.last_seen = datetime.now(timezone.utc)
            self._dispatch_updated(sn_device, force=self._wants_instant(sn_signals))
            if "int-sen" in sn_signals:
                self._mirror_to_controller(
                    device, sn_device, sn_signals["int-sen"], sn_signals.get("int-evt")
                )

        for key in IR_RAW_KEYS:
            if key in packet.signals:
                decoded = decode_irraw(packet.signals[key])
                if decoded:
                    self.hass.bus.async_fire(
                        "ujin_ir_received",
                        {
                            "serial": serial,
                            "protocol": decoded.protocol,
                            "address": decoded.address,
                            "command": decoded.command,
                            "data": decoded.data,
                            "bits": decoded.bits,
                            "raw": decoded.raw,
                        },
                    )

    def _refresh_bindings(self, device: UjinDevice, packet: ParsedPacket) -> None:
        modules = _extract_modules(packet.raw)
        if not modules:
            return
        for m in modules:
            mod_id = m.get("id")
            mod_m = m.get("m")
            try:
                self._refresh_one_module(device, mod_id, mod_m)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning(
                    "UJIN: refresh_bindings module failed (controller=%s, module=%s, m=%s): %s",
                    device.serial, mod_id, mod_m, err,
                )

    def _refresh_one_module(self, device: UjinDevice, mod_id: int, mod_m: int) -> None:
        try:
            model = get_module_model(mod_m)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning(
                "UJIN: get_module_model(%s) failed (controller=%s, module=%s): %s",
                mod_m, device.serial, mod_id, err,
            )
            model = None

        if not model:
            self._remember_unknown_module(device, mod_id, mod_m)
            _LOGGER.debug(
                "UJIN: module sn=%s (m=%s) unknown to manifest, skipped",
                mod_id, mod_m,
            )
            return

        device.module_models[mod_id] = mod_m
        self._resolve_unknown_module(device, mod_id)

        existing = self.devices.get(mod_id)
        if existing is None:
            self.devices[mod_id] = UjinDevice(
                serial=mod_id, model=model, ip_address="", is_virtual=True,
            )
            _LOGGER.info(
                "UJIN: created virtual sensor sn=%s (m=%s, model=%s) from controller %s",
                mod_id, mod_m, model, device.serial,
            )
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, mod_id)
        elif existing.is_virtual and (
            existing.model in (None, "", "UJIN sensor")
            or str(existing.model).startswith("ujin-module-m")
        ):
            existing.model = model
            _LOGGER.info(
                "UJIN: updated model for sn=%s to %s (from ext_mod)",
                mod_id, model,
            )
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, mod_id)

    def _create_virtual_sensor(self, sn: int, controller: UjinDevice) -> UjinDevice | None:
        code = controller.module_models.get(sn)
        try:
            model = get_module_model(code) if code is not None else None
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("UJIN: get_module_model(%s) failed: %s", code, err)
            model = None

        if not model:
            self._remember_unknown_module(controller, sn, code)
            _LOGGER.debug(
                "UJIN: telemetry for unknown module sn=%s (m=%s) skipped, "
                "waiting for Discovery",
                sn, code,
            )
            return None

        sn_device = UjinDevice(serial=sn, model=model, ip_address="", is_virtual=True)
        self.devices[sn] = sn_device
        _LOGGER.info(
            "UJIN: registered virtual sensor sn=%s (m=%s, model=%s) from controller %s",
            sn, code, model, controller.serial,
        )
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_ADDED, sn)
        return sn_device

    # ---------- Инбокс (config/ujin_inbox) ----------

    def _inbox_dir(self) -> Path:
        return Path(self.hass.config.config_dir) / "ujin_inbox"

    def _inbox_path(self, name: str) -> Path:
        return self._inbox_dir() / name

    def _inbox_read(self, path: Path) -> dict[str, Any]:
        if not path.is_file():
            return {}
        try:
            doc = json.loads(path.read_text("utf-8"))
        except (OSError, ValueError):
            return {}
        return doc if isinstance(doc, dict) else {}

    def _inbox_update(
        self,
        path: Path,
        meta: dict[str, Any],
        data: dict[str, Any],
        overwrite: bool = False,
    ) -> None:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            doc = self._inbox_read(path)
            existing = doc.get("data")
            if not isinstance(existing, dict):
                existing = {}
            if overwrite:
                for k, v in data.items():
                    existing[k] = v
            else:
                for k, v in data.items():
                    if k not in existing:
                        existing[k] = v
            for k, v in meta.items():
                if v is not None and k not in ("first_seen", "last_seen", "imported"):
                    doc[k] = v
            doc["data"] = existing
            now = datetime.now(timezone.utc).isoformat()
            doc["last_seen"] = now
            doc.setdefault("first_seen", now)
            doc.setdefault("imported", False)
            path.write_text(
                json.dumps(doc, ensure_ascii=False, indent=2, default=str),
                "utf-8",
            )
        except OSError as err:
            _LOGGER.warning("UJIN: failed to write inbox %s: %s", path.name, err)

    async def _async_inbox_worker(self) -> None:
        queue = self._inbox_queue
        if queue is None:
            return
        try:
            while True:
                item = await queue.get()
                try:
                    if len(item) == 4:
                        path, meta, data, overwrite = item
                    else:
                        path, meta, data = item
                        overwrite = False
                    await self.hass.async_add_executor_job(
                        self._inbox_update, path, meta, data, overwrite
                    )
                except Exception as err:  # noqa: BLE001
                    _LOGGER.debug("UJIN: async inbox update failed: %s", err)
                finally:
                    queue.task_done()
                if queue.empty():
                    return
        except asyncio.CancelledError:
            return

    def _ensure_inbox_worker(self) -> None:
        if self._inbox_queue is None:
            return
        if self._inbox_worker_task is not None and not self._inbox_worker_task.done():
            return
        self._inbox_worker_task = self.hass.async_create_task(self._async_inbox_worker())

    def _enqueue_inbox_update(
        self,
        path: Path,
        meta: dict[str, Any],
        data: dict[str, Any],
        overwrite: bool = False,
    ) -> None:
        if self._inbox_queue is not None:
            self._inbox_queue.put_nowait((path, meta, data, overwrite))
            self._ensure_inbox_worker()
        else:
            self._inbox_update(path, meta, data, overwrite)

    def _inbox_write_raw(self, serial: int, payload: dict[str, Any]) -> None:
        try:
            path = self._inbox_path(f"raw_{serial}.json")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(
                json.dumps(payload, ensure_ascii=False, indent=2, default=str),
                "utf-8",
            )
        except OSError as err:
            _LOGGER.warning("UJIN: failed to write raw inbox: %s", err)

    def _find_controller_for(self, serial: int) -> tuple[int | None, int | None, str | None]:
        for ctrl in self.devices.values():
            if serial in ctrl.module_models:
                return ctrl.serial, ctrl.module_models[serial], ctrl.model
            if serial in ctrl.unknown_modules:
                entry = ctrl.unknown_modules[serial]
                m = entry.get("m") if isinstance(entry, dict) else None
                return ctrl.serial, m, ctrl.model
        return None, None, None

    def _inbox_for_serial(self, serial: int, data: dict[str, Any]) -> None:
        device = self.devices.get(serial)
        model = device.model if device is not None else None
        if model in ("UJIN device", "UJIN sensor"):
            model = None

        meta: dict[str, Any] = {"serial": serial}
        if model:
            meta["model"] = model

        if device is not None and device.is_virtual:
            ctrl_serial, mod_m, ctrl_model = self._find_controller_for(serial)
            if ctrl_serial is not None:
                meta["controller"] = ctrl_serial
            if mod_m is not None:
                meta["m"] = mod_m
            if ctrl_model:
                meta["controller_model"] = ctrl_model

        self._enqueue_inbox_update(self._inbox_path(f"{serial}.json"), meta, data, False)

    async def async_inbox_from_cloud(
        self,
        serial: int,
        meta: dict[str, Any],
        data: dict[str, Any],
        cloud_signals: list[str] | None = None,
    ) -> None:
        meta2 = dict(meta)
        meta2["source"] = "cloud"
        if cloud_signals is not None:
            meta2["cloud_signals"] = cloud_signals
        await self.hass.async_add_executor_job(
            self._inbox_update,
            self._inbox_path(f"{serial}.json"),
            meta2,
            data,
            True,
        )

    # ---------- Неизвестные модули ----------

    def _remember_unknown_module(
        self, controller: UjinDevice, sn: int, m: int | None
    ) -> None:
        now_iso = datetime.now(timezone.utc).isoformat()
        entry = controller.unknown_modules.get(sn)
        if entry is None:
            entry = {"m": m, "first_seen": now_iso, "last_seen": now_iso, "count": 0}
            controller.unknown_modules[sn] = entry
        entry["last_seen"] = now_iso
        entry["count"] += 1
        if m is not None:
            entry["m"] = m
        self._notify_unknown_module(controller, sn, m)

        meta = {
            "serial": sn,
            "m": m,
            "controller": controller.serial,
            "controller_model": controller.model,
            "first_seen": entry["first_seen"],
            "last_seen": entry["last_seen"],
            "count": entry["count"],
        }
        try:
            self._enqueue_inbox_update(self._inbox_path(f"{sn}.json"), meta, {}, False)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("UJIN: inbox update failed for %s: %s", sn, err)

    def _notify_unknown_module(
        self, controller: UjinDevice, sn: int, m: int | None
    ) -> None:
        persistent_notification.create(
            self.hass,
            message=(
                f"Обнаружено устройство sn {sn} (модель {controller.model}), "
                f"которого нет в базе устройств. Контроллер: {controller.model} "
                f"(sn {controller.serial}), код модуля m={m if m is not None else '—'}."
            ),
            title="Неизвестный модуль UJIN",
            notification_id=f"ujin_unknown_module_{controller.serial}_{sn}",
        )

    def _notify_unknown_device(self, device: UjinDevice) -> None:
        persistent_notification.create(
            self.hass,
            message=(
                f"Обнаружено устройство sn {device.serial} (модель {device.model}), "
                f"которого нет в базе устройств. Контроллер: — (sn —), код модуля m=—."
            ),
            title="Неизвестный модуль UJIN",
            notification_id=f"ujin_unknown_device_{device.serial}",
        )

    def _resolve_unknown_module(self, controller: UjinDevice, sn: int) -> None:
        controller.unknown_modules.pop(sn, None)
        persistent_notification.dismiss(
            self.hass, notification_id=f"ujin_unknown_module_{controller.serial}_{sn}"
        )

    def save_raw_packet(self, serial: int) -> str | None:
        device = self.devices.get(serial)
        if device is None or not device.last_raw_packet:
            _LOGGER.warning("UJIN: no raw packet for device %s", serial)
            return None
        self._inbox_write_raw(serial, device.last_raw_packet)
        return str(self._inbox_path(f"raw_{serial}.json"))

    # ---------- Зеркалирование и диспетчеризация ----------

    def _mirror_to_sensors(
        self, controller: UjinDevice, int_sen: Any, int_evt: Any | None
    ) -> None:
        for sn in list(controller.module_models):
            sn_device = self.devices.get(sn)
            if sn_device is None:
                sn_device = self._create_virtual_sensor(sn, controller)
                if sn_device is None:
                    continue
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
            self._schedule_pending_dispatch(device.serial)
            return
        self._last_dispatch[device.serial] = now
        self._pending_dispatch.discard(device.serial)
        self._cancel_pending_timer(device.serial)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, device.serial)

    def _schedule_pending_dispatch(self, serial: int) -> None:
        if serial in self._pending_timers:
            return

        @callback
        def _fire(_now):
            self._pending_timers.pop(serial, None)
            if serial not in self._pending_dispatch:
                return
            self._pending_dispatch.discard(serial)
            self._last_dispatch[serial] = time.monotonic()
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATED, serial)

        self._pending_timers[serial] = async_call_later(
            self.hass, _DISPATCH_MIN_INTERVAL, _fire
        )

    def _cancel_pending_timer(self, serial: int) -> None:
        cancel = self._pending_timers.pop(serial, None)
        if cancel is not None:
            cancel()

    async def _async_check_availability(self, _now) -> None:
        for serial in list(self._pending_dispatch):
            self._pending_dispatch.discard(serial)
            self._cancel_pending_timer(serial)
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

    def _persist_device(self, device: UjinDevice | None = None) -> None:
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