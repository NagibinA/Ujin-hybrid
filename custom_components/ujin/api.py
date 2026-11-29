"""Ujin API Client."""
from __future__ import annotations

import logging
import time
from typing import Any
import aiohttp
from dataclasses import dataclass

from .const import (
    API_APP_PARAM, API_AUTH_EMAIL_SEND, API_AUTH_EMAIL_VERIFY,
    API_AUTH_USER, API_BASE_URL, API_DEVICES_MAIN,
    API_PLATFORM_PARAM, API_PROFILE_OBJECTS, API_SEND_SIGNAL,
)

_LOGGER = logging.getLogger(__name__)

class TokenExpiredError(Exception):
    pass

@dataclass(slots=True)
class UjinObject:
    area_guid: str
    user_token: str | None
    title: str

class UjinApiClient:
    def __init__(self, email: str, session: aiohttp.ClientSession | None = None):
        self.email = email
        self._session = session
        self._token: str | None = None
        self._user_token: str | None = None
        self._area_guid: str | None = None
        self._base_url = API_BASE_URL
        self._objects: list[UjinObject] = []
        self._area_guids: list[str] = []
        self._user_tokens: dict[str, str] = {}

    async def _get_session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession()
        return self._session

    async def close(self) -> None:
        if self._session and not self._session.closed:
            await self._session.close()

    async def send_auth_code(self) -> dict[str, Any]:
        session = await self._get_session()
        url = f"{self._base_url}{API_AUTH_EMAIL_SEND}"
        payload = {"email": self.email, "app": API_APP_PARAM, "platform": API_PLATFORM_PARAM}
        async with session.post(url, json=payload) as r:
            r.raise_for_status()
            return await r.json()

    async def verify_auth_code(self, code: str) -> bool:
        session = await self._get_session()
        url = f"{self._base_url}{API_AUTH_EMAIL_VERIFY}"
        payload = {"email": self.email, "code": code, "app": API_APP_PARAM, "platform": API_PLATFORM_PARAM}
        async with session.post(url, json=payload) as r:
            r.raise_for_status()
            data = await r.json()
        if data.get("error") == 0:
            self._token = data.get("data", {}).get("token")
            await self._get_user_profile()
            return True
        return False

    async def _get_user_profile(self) -> None:
        if not self._token: return
        session = await self._get_session()
        url = f"{self._base_url}{API_AUTH_USER}"
        params = {"token": self._token, "app": API_APP_PARAM, "platform": API_PLATFORM_PARAM}
        async with session.get(url, params=params) as r:
            r.raise_for_status()
            await r.json()
        await self._get_apartments()

    async def _get_apartments(self) -> None:
        if not self._token: return
        session = await self._get_session()
        url = f"{self._base_url}{API_PROFILE_OBJECTS}"
        params = {"token": self._token, "app": API_APP_PARAM, "platform": API_PLATFORM_PARAM}
        async with session.get(url, params=params) as r:
            r.raise_for_status()
            data = await r.json()
        if data.get("error") not in (None, 0): return
        self._objects = []
        self._area_guids = []
        self._user_tokens = {}
        for container in data.get("data", []):
            for item in container.get("items", []):
                area_guid = item.get("area_guid")
                if not area_guid: continue
                user_token = item.get("user_token") or item.get("dpr_user_token")
                self._objects.append(UjinObject(area_guid, user_token, item.get("title") or area_guid))
                self._area_guids.append(area_guid)
                if user_token: self._user_tokens[area_guid] = user_token
        if self._area_guids:
            self._area_guid = self._area_guids[0]
            self._user_token = self._user_tokens.get(self._area_guid)

    @property
    def apartment_title(self) -> str | None:
        if self._objects:
            return self._objects[0].title
        return None

    def _normalize_device(self, raw: dict) -> dict:
        signals = {}
        device_id = str(raw.get("id", ""))
        for ctrl in raw.get("controls", []):
            key = ctrl.get("signal") or ctrl.get("type")
            if key:
                if key == "graph" and "trm" in raw.get("model", "").lower():
                    signals["term"] = ctrl.get("value")
                else:
                    signals[key] = ctrl.get("value")
        for ctrl in raw.get("dop_controls", []) or []:
            key = ctrl.get("signal") or ctrl.get("type")
            if key: signals[key] = ctrl.get("value")
        dop_values = raw.get("dop_values")
        if isinstance(dop_values, dict) and "value" in dop_values:
            if "trm" in raw.get("model", "").lower(): signals["treg"] = dop_values["value"]
        if "treg" not in signals:
            scenarios = raw.get("scenario", {}).get("block", [])
            for block in scenarios:
                if block.get("main", {}).get("active") == 1:
                    for room in block.get("rooms", []):
                        for dev in room.get("devices", []):
                            if str(dev.get("sn")) == device_id and dev.get("signal_name") == "treg":
                                signals["treg"] = dev.get("value")

        signals["_device_name"] = raw.get("device_name") or raw.get("name")
        signals["_model"] = raw.get("model_title") or raw.get("model")
        signals["_status"] = raw.get("status")
        signals["_status_title"] = raw.get("status_title") or "Неизвестно"

        mgmt = raw.get("management") or {}
        local_avail = (mgmt.get("local") or {}).get("available", False)
        remote_avail = (mgmt.get("remote") or {}).get("available", False)
        raw_status = raw.get("status", "")
        if raw_status in ("disconnect", "offline"):
            signals["_is_online"] = False
        else:
            signals["_is_online"] = bool(local_avail or remote_avail or raw_status == "ok")

        room_data = raw.get("room") or {}
        raw["_room_name"] = room_data.get("title") if isinstance(room_data, dict) else None
        raw["signals"] = signals
        return raw

    async def get_devices(self) -> list[dict[str, Any]]:
        if not self._token: return []
        area_guids = self._area_guids or ([self._area_guid] if self._area_guid else [])
        if not area_guids: return []
        area_names = {o.area_guid: o.title for o in self._objects if o.area_guid}
        results, seen_ids = [], set()
        for area_guid in area_guids:
            raws = await self._get_devices_for(area_guid)
            for raw in raws:
                serial = str(raw.get("id", "")).strip()
                signal = str(raw.get("signal", "")).strip()
                key = f"{serial}_{signal}"
                if serial and key not in seen_ids:
                    seen_ids.add(key)
                    raw["_area_guid"] = area_guid
                    raw["_area_name"] = area_names.get(area_guid, "Ujin")
                    results.append(self._normalize_device(raw))
        return results

    async def _get_devices_for(self, area_guid: str) -> list[dict[str, Any]]:
        session = await self._get_session()
        token = self._user_tokens.get(area_guid) or self._token
        url = f"{self._base_url}{API_DEVICES_MAIN}"
        params = {
            "token": token,
            "app": API_APP_PARAM,
            "platform": API_PLATFORM_PARAM,
            "co2": "1",
            "lang": "ru-RU",
            "area_guid": area_guid,
            # Nonce против кэширования: CDN/прокси ключует ответ по полному URL,
            # и с одним и тем же набором параметров отдаёт устаревший снапшот
            # внутри сессии. Уникальный параметр делает каждый запрос новым URL.
            "uniq_id": f"{time.time_ns()}",
        }
        async with session.get(url, params=params) as r:
            r.raise_for_status()
            data = await r.json()
        if data.get("error") != 0:
            msg = data.get("message", "")
            if "token" in msg.lower() or "auth" in msg.lower(): raise TokenExpiredError(msg)
            return []
        all_devices = []
        for group in data.get("data", {}).get("devices", []):
            if group.get("type") == "total_list": all_devices.extend(group.get("data", []))
        return all_devices

    async def send_device_command(self, device_id: str, signal: str, state: Any, area_guid: str | None = None) -> bool:
        if not self._token: return False
        session = await self._get_session()
        token = self._user_tokens.get(area_guid) if area_guid else self._token
        url = f"{self._base_url}{API_SEND_SIGNAL}"
        params = {"serialnumber": device_id, "signal": signal, "state": str(state), "token": token or self._token, "app": API_APP_PARAM, "platform": API_PLATFORM_PARAM, "uniq_id": ""}
        if area_guid: params["area_guid"] = area_guid
        async with session.get(url, params=params) as r:
            r.raise_for_status()
            data = await r.json()
        return data.get("error") == 0
