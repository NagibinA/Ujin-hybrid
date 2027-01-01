# __init__.py
"""The Ujin Smart Home integration: local UDP + cloud, merged."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import re
import shutil
from datetime import timedelta
from pathlib import Path
from typing import Any

from aiohttp import web

from homeassistant.components import panel_custom
from homeassistant.components.frontend import async_remove_panel
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_EMAIL
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
)
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import TokenExpiredError, UjinApiClient
from .const import (
    CONNECTION_MODE_LOCAL,
    DEFAULT_PORT,
    DOMAIN,
    PLATFORMS,
    SIGNAL_DEVICE_ADDED,
    SIGNAL_DEVICE_UPDATED,
)
from .debug_log import setup_file_logging
from .hub import UjinHub
from . import manifest_entities
from .manifest_entities import (
    async_get_manifest,
    manifest_device_name,
    manifest_manufacturer,
    strip_empty_sections,
)
from .manifest_registry import async_reconcile_manifest_entities

_LOGGER = logging.getLogger(__name__)

INTEGRATION_BUILD = "4.10.8-editor (2027-01-01)"
SCAN_INTERVAL = timedelta(seconds=60)

_MANIFEST_PATH = Path(__file__).parent / "ujin_device_manifest.json"
_SIGNAL_HINTS_PATH = Path(__file__).parent / "signal_hints.json"
_TYPE_FIELDS_PATH = Path(__file__).parent / "type_fields.json"
_FRONTEND_DIR = Path(__file__).parent / "frontend"
_TRANSLATIONS_RU = Path(__file__).parent / "translations" / "ru.json"
_STRINGS_JSON = Path(__file__).parent / "strings.json"
_DEVICE_PHOTOS_SRC_DIR = Path(__file__).parent / "brand" / "devices"

_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")
_ALLOWED_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


# ---------- HTTP API для манифеста ----------

class UjinManifestView(HomeAssistantView):
    url = "/api/ujin/manifest"
    name = "api:ujin:manifest"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            content = await hass.async_add_executor_job(
                _MANIFEST_PATH.read_text, "utf-8"
            )
            return web.json_response(json.loads(content))
        except FileNotFoundError:
            return web.json_response({"error": "manifest not found"}, status=404)
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to read manifest: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)
        if not isinstance(data, dict):
            return web.json_response({"error": "manifest must be an object"}, status=400)
        if "_meta" not in data or "_integration" not in data:
            return web.json_response(
                {"error": "manifest must contain _meta and _integration"},
                status=400,
            )

        strip_empty_sections(data)

        old_text = None
        if _MANIFEST_PATH.exists():
            try:
                old_text = await hass.async_add_executor_job(
                    _MANIFEST_PATH.read_text, "utf-8"
                )
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("UJIN: failed to read old manifest: %s", err)

        new_text = json.dumps(data, indent=2, ensure_ascii=False)
        if old_text == new_text:
            return web.json_response({"ok": True, "unchanged": True})

        if old_text is not None:
            try:
                bac_path = _MANIFEST_PATH.with_suffix(".json.bac")
                await hass.async_add_executor_job(bac_path.write_text, old_text, "utf-8")
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("UJIN: failed to create .bac: %s", err)

        try:
            await hass.async_add_executor_job(
                _MANIFEST_PATH.write_text, new_text, "utf-8"
            )
            manifest_entities._manifest = None
            manifest_entities._manifest_mtime = None
            _LOGGER.info("UJIN: manifest saved via editor")
            return web.json_response({"ok": True})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save manifest: %s", err)
            return web.json_response({"error": str(err)}, status=500)


# ---------- HTTP API для резервных копий базы устройств ----------

_MANIFEST_BACKUP_LIMIT = 20


class UjinManifestBackupView(HomeAssistantView):
    url = "/api/ujin/manifest_backup"
    name = "api:ujin:manifest_backup"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)

        name = str(data.get("name") or "")
        content = data.get("content")
        if not name or not name.endswith(".json") or "/" in name or "\\" in name or ".." in name:
            return web.json_response({"error": "invalid backup name"}, status=400)
        if not isinstance(content, dict):
            return web.json_response({"error": "content must be an object"}, status=400)

        backup_dir = _MANIFEST_PATH.parent / "backups"

        def _write() -> list[str]:
            backup_dir.mkdir(parents=True, exist_ok=True)
            (backup_dir / name).write_text(
                json.dumps(content, indent=2, ensure_ascii=False), "utf-8"
            )
            files = sorted(
                p.name for p in backup_dir.iterdir()
                if p.is_file()
                and p.name.startswith("ujin_device_manifest_backup_")
                and p.name.endswith(".json")
            )
            removed: list[str] = []
            excess = len(files) - _MANIFEST_BACKUP_LIMIT
            if excess > 0:
                for stale in files[:excess]:
                    try:
                        (backup_dir / stale).unlink()
                        removed.append(stale)
                    except OSError:
                        pass
            return removed

        try:
            removed = await hass.async_add_executor_job(_write)
            _LOGGER.info(
                "UJIN: manifest backup saved: %s (removed %d old)", name, len(removed)
            )
            return web.json_response({
                "ok": True,
                "file": f"backups/{name}",
                "removed": removed,
            })
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save manifest backup: %s", err)
            return web.json_response({"error": str(err)}, status=500)


class UjinManifestBackupsView(HomeAssistantView):
    url = "/api/ujin/manifest_backups"
    name = "api:ujin:manifest_backups"
    requires_auth = True

    def _backup_dir(self) -> Path:
        return _MANIFEST_PATH.parent / "backups"

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        backup_dir = self._backup_dir()
        name = (request.query.get("name") or "").strip()

        if name:
            safe = _SAFE_NAME_RE.sub("_", name)
            if not safe.endswith(".json") or not safe.startswith("ujin_device_manifest_backup_"):
                return web.json_response({"error": "invalid backup name"}, status=400)
            path = backup_dir / safe
            if not path.is_file():
                return web.json_response({"error": "not found"}, status=404)
            try:
                content = await hass.async_add_executor_job(path.read_text, "utf-8")
                return web.json_response({"name": safe, "content": json.loads(content)})
            except Exception as err:  # noqa: BLE001
                _LOGGER.error("UJIN: failed to read backup %s: %s", safe, err)
                return web.json_response({"error": str(err)}, status=500)

        def _list() -> list[dict[str, Any]]:
            if not backup_dir.is_dir():
                return []
            out = []
            for p in sorted(backup_dir.iterdir(), reverse=True):
                if p.is_file() and p.name.endswith(".json"):
                    st = p.stat()
                    out.append({
                        "name": p.name,
                        "size": st.st_size,
                        "mtime": st.st_mtime,
                    })
            return out

        try:
            files = await hass.async_add_executor_job(_list)
            return web.json_response({"files": files})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to list manifest backups: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def delete(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        raw_name = (request.query.get("name") or "").strip()
        if not raw_name:
            return web.json_response({"error": "name required"}, status=400)
        safe = _SAFE_NAME_RE.sub("_", raw_name)
        if not safe.endswith(".json") or not safe.startswith("ujin_device_manifest_backup_"):
            return web.json_response({"error": "invalid backup name"}, status=400)

        path = self._backup_dir() / safe

        def _delete() -> bool:
            if path.is_file():
                path.unlink()
                return True
            return False

        try:
            removed = await hass.async_add_executor_job(_delete)
            if not removed:
                return web.json_response({"error": "not found"}, status=404)
            _LOGGER.info("UJIN: manifest backup deleted: %s", safe)
            return web.json_response({"ok": True, "name": safe})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to delete manifest backup: %s", err)
            return web.json_response({"error": str(err)}, status=500)


async def _async_register_manifest_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_manifest_view_registered"):
        return
    hass.http.register_view(UjinManifestView())
    hass.data["ujin_manifest_view_registered"] = True
    _LOGGER.info("UJIN: manifest API registered at /api/ujin/manifest")


async def _async_register_manifest_backup_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_manifest_backup_view_registered"):
        return
    hass.http.register_view(UjinManifestBackupView())
    hass.data["ujin_manifest_backup_view_registered"] = True
    _LOGGER.info("UJIN: manifest backup API registered at /api/ujin/manifest_backup")


async def _async_register_manifest_backups_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_manifest_backups_view_registered"):
        return
    hass.http.register_view(UjinManifestBackupsView())
    hass.data["ujin_manifest_backups_view_registered"] = True
    _LOGGER.info("UJIN: manifest backups API registered at /api/ujin/manifest_backups")


# ---------- HTTP API для переводов ----------

class UjinTranslationsView(HomeAssistantView):
    url = "/api/ujin/translations"
    name = "api:ujin:translations"
    requires_auth = True

    @staticmethod
    def _path_for(lang: str) -> Path:
        return _STRINGS_JSON if lang == "en" else _TRANSLATIONS_RU

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        lang = (request.query.get("lang") or "ru").lower()
        path = self._path_for(lang)
        if not path.exists():
            return web.json_response({}, status=404)
        try:
            content = await hass.async_add_executor_job(path.read_text, "utf-8")
            return web.json_response(json.loads(content))
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to read translations %s: %s", path.name, err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)
        if not isinstance(data, dict):
            return web.json_response({"error": "translations must be an object"}, status=400)

        lang = (request.query.get("lang") or "ru").lower()
        path = self._path_for(lang)
        try:
            old_text = await hass.async_add_executor_job(path.read_text, "utf-8")
            old_data = json.loads(old_text) if old_text.strip() else {}
            _deep_update(old_data, data)
            new_text = json.dumps(old_data, indent=2, ensure_ascii=False)
            await hass.async_add_executor_job(path.write_text, new_text, "utf-8")
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to write %s: %s", path.name, err)
            return web.json_response({"error": str(err)}, status=500)

        _LOGGER.info("UJIN: translations saved via editor (%s)", path.name)
        return web.json_response({"ok": True})


def _deep_update(dst: dict, src: dict) -> None:
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            _deep_update(dst[k], v)
        else:
            dst[k] = v


async def _async_register_translations_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_translations_view_registered"):
        return
    hass.http.register_view(UjinTranslationsView())
    hass.data["ujin_translations_view_registered"] = True
    _LOGGER.info("UJIN: translations API registered at /api/ujin/translations")


# ---------- HTTP API для базы сигналов ----------

class UjinSignalHintsView(HomeAssistantView):
    url = "/api/ujin/signal_hints"
    name = "api:ujin:signal_hints"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        if not _SIGNAL_HINTS_PATH.exists():
            return web.json_response({})
        try:
            content = await hass.async_add_executor_job(
                _SIGNAL_HINTS_PATH.read_text, "utf-8"
            )
            return web.json_response(json.loads(content))
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to read signal_hints: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)
        if not isinstance(data, dict):
            return web.json_response({"error": "signal_hints must be an object"}, status=400)
        try:
            text = json.dumps(data, indent=2, ensure_ascii=False)
            await hass.async_add_executor_job(
                _SIGNAL_HINTS_PATH.write_text, text, "utf-8"
            )
            _LOGGER.info("UJIN: signal_hints saved via editor")
            return web.json_response({"ok": True})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save signal_hints: %s", err)
            return web.json_response({"error": str(err)}, status=500)


async def _async_register_signal_hints_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_signal_hints_view_registered"):
        return
    hass.http.register_view(UjinSignalHintsView())
    hass.data["ujin_signal_hints_view_registered"] = True
    _LOGGER.info("UJIN: signal_hints API registered at /api/ujin/signal_hints")


# ---------- HTTP API для полей по типам ----------

class UjinTypeFieldsView(HomeAssistantView):
    url = "/api/ujin/type_fields"
    name = "api:ujin:type_fields"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        if not _TYPE_FIELDS_PATH.exists():
            return web.json_response({})
        try:
            content = await hass.async_add_executor_job(
                _TYPE_FIELDS_PATH.read_text, "utf-8"
            )
            return web.json_response(json.loads(content))
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to read type_fields: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)
        if not isinstance(data, dict):
            return web.json_response({"error": "type_fields must be an object"}, status=400)
        try:
            text = json.dumps(data, indent=2, ensure_ascii=False)
            await hass.async_add_executor_job(
                _TYPE_FIELDS_PATH.write_text, text, "utf-8"
            )
            _LOGGER.info("UJIN: type_fields saved via editor")
            return web.json_response({"ok": True})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save type_fields: %s", err)
            return web.json_response({"error": str(err)}, status=500)


async def _async_register_type_fields_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_type_fields_view_registered"):
        return
    hass.http.register_view(UjinTypeFieldsView())
    hass.data["ujin_type_fields_view_registered"] = True
    _LOGGER.info("UJIN: type_fields API registered at /api/ujin/type_fields")


# ---------- HTTP API для фото устройств ----------

def _photos_dir(hass: HomeAssistant) -> Path:
    return Path(hass.config.path("www", "ujin"))


class UjinPhotosView(HomeAssistantView):
    url = "/api/ujin/photos"
    name = "api:ujin:photos"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        dst_dir = _photos_dir(hass)

        def _list() -> list[dict[str, str]]:
            if not dst_dir.is_dir():
                return []
            out = []
            for p in sorted(dst_dir.iterdir()):
                if p.is_file():
                    out.append({"name": p.name, "path": f"/local/ujin/{p.name}"})
            return out

        try:
            files = await hass.async_add_executor_job(_list)
            return web.json_response({"files": files})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to list photos: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)

        name = str(data.get("name") or "").strip()
        content_b64 = data.get("content")
        if not name or not isinstance(content_b64, str):
            return web.json_response({"error": "name and content required"}, status=400)

        safe = _SAFE_NAME_RE.sub("_", name)
        ext = Path(safe).suffix.lower()
        if ext not in _ALLOWED_EXTS:
            return web.json_response({"error": f"unsupported ext: {ext}"}, status=400)

        try:
            raw = base64.b64decode(content_b64)
        except Exception:
            return web.json_response({"error": "invalid base64"}, status=400)

        dst_dir = _photos_dir(hass)

        def _write() -> str:
            dst_dir.mkdir(parents=True, exist_ok=True)
            dst = dst_dir / safe
            dst.write_bytes(raw)
            return dst.name

        try:
            final_name = await hass.async_add_executor_job(_write)
            _LOGGER.info("UJIN: photo uploaded: %s", final_name)
            return web.json_response({
                "ok": True,
                "name": final_name,
                "path": f"/local/ujin/{final_name}",
            })
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save photo: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def delete(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        raw_name = (request.query.get("name") or "").strip()
        if not raw_name:
            return web.json_response({"error": "name required"}, status=400)

        safe = _SAFE_NAME_RE.sub("_", raw_name)
        ext = Path(safe).suffix.lower()
        if ext not in _ALLOWED_EXTS:
            return web.json_response({"error": f"unsupported ext: {ext}"}, status=400)

        dst_dir = _photos_dir(hass)

        def _delete() -> bool:
            dst = dst_dir / safe
            if dst.is_file():
                dst.unlink()
                return True
            return False

        try:
            removed = await hass.async_add_executor_job(_delete)
            if not removed:
                return web.json_response({"error": "not found"}, status=404)
            _LOGGER.info("UJIN: photo deleted: %s", safe)
            return web.json_response({"ok": True, "name": safe})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to delete photo: %s", err)
            return web.json_response({"error": str(err)}, status=500)


async def _async_register_photos_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_photos_view_registered"):
        return
    hass.http.register_view(UjinPhotosView())
    hass.data["ujin_photos_view_registered"] = True
    _LOGGER.info("UJIN: photos API registered at /api/ujin/photos")


async def _async_copy_device_photos(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_photos_copied"):
        return

    if not _DEVICE_PHOTOS_SRC_DIR.is_dir():
        _LOGGER.debug("UJIN: папка с фото не найдена: %s", _DEVICE_PHOTOS_SRC_DIR)
        hass.data["ujin_photos_copied"] = True
        return

    dst_dir = _photos_dir(hass)

    def _copy_sync() -> int:
        dst_dir.mkdir(parents=True, exist_ok=True)
        copied = 0
        for src in _DEVICE_PHOTOS_SRC_DIR.iterdir():
            if not src.is_file():
                continue
            dst = dst_dir / src.name
            need_copy = True
            if dst.exists():
                try:
                    if (dst.stat().st_size == src.stat().st_size
                            and dst.stat().st_mtime >= src.stat().st_mtime):
                        need_copy = False
                except OSError:
                    need_copy = True
            if need_copy:
                shutil.copy2(src, dst)
                copied += 1
        return copied

    try:
        copied = await hass.async_add_executor_job(_copy_sync)
        if copied:
            _LOGGER.info("UJIN: скопировано %d фото устройств в %s", copied, dst_dir)
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("UJIN: не удалось скопировать фото устройств: %s", err)

    hass.data["ujin_photos_copied"] = True


# ---------- HTTP API для инбокса ----------

def _inbox_dir(hass: HomeAssistant) -> Path:
    return Path(hass.config.config_dir) / "ujin_inbox"


class UjinInboxView(HomeAssistantView):
    url = "/api/ujin/inbox"
    name = "api:ujin:inbox"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        inbox = _inbox_dir(hass)
        name = (request.query.get("name") or "").strip()

        if name:
            safe = _SAFE_NAME_RE.sub("_", name)
            path = inbox / safe
            if not path.is_file():
                return web.json_response({"error": "not found"}, status=404)
            try:
                text = await hass.async_add_executor_job(path.read_text, "utf-8")
                try:
                    content = json.loads(text)
                except ValueError:
                    content = text
                return web.json_response({"name": safe, "content": content})
            except Exception as err:  # noqa: BLE001
                _LOGGER.error("UJIN: failed to read inbox %s: %s", safe, err)
                return web.json_response({"error": str(err)}, status=500)

        def _list() -> list[dict[str, Any]]:
            if not inbox.is_dir():
                return []
            out = []
            for p in sorted(inbox.iterdir()):
                if p.is_file():
                    st = p.stat()
                    out.append({
                        "name": p.name,
                        "size": st.st_size,
                        "mtime": st.st_mtime,
                        "path": f"/api/ujin/inbox?name={p.name}",
                    })
            return out

        try:
            files = await hass.async_add_executor_job(_list)
            return web.json_response({"files": files})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to list inbox: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid json"}, status=400)

        name = str(data.get("name") or "").strip()
        content = data.get("content")
        if not name or content is None:
            return web.json_response({"error": "name and content required"}, status=400)

        safe = _SAFE_NAME_RE.sub("_", name)
        if not safe.endswith(".json"):
            safe += ".json"

        inbox = _inbox_dir(hass)

        def _write() -> str:
            inbox.mkdir(parents=True, exist_ok=True)
            dst = inbox / safe
            if isinstance(content, (dict, list)):
                dst.write_text(json.dumps(content, ensure_ascii=False, indent=2), "utf-8")
            else:
                dst.write_text(str(content), "utf-8")
            return dst.name

        try:
            final_name = await hass.async_add_executor_job(_write)
            _LOGGER.info("UJIN: inbox file saved: %s", final_name)
            return web.json_response({"ok": True, "name": final_name})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to save inbox file: %s", err)
            return web.json_response({"error": str(err)}, status=500)

    async def delete(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        raw_name = (request.query.get("name") or "").strip()
        if not raw_name:
            return web.json_response({"error": "name required"}, status=400)
        safe = _SAFE_NAME_RE.sub("_", raw_name)
        inbox = _inbox_dir(hass)

        def _delete() -> bool:
            dst = inbox / safe
            if dst.is_file():
                dst.unlink()
                return True
            return False

        try:
            removed = await hass.async_add_executor_job(_delete)
            if not removed:
                return web.json_response({"error": "not found"}, status=404)
            _LOGGER.info("UJIN: inbox file deleted: %s", safe)
            return web.json_response({"ok": True, "name": safe})
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("UJIN: failed to delete inbox file: %s", err)
            return web.json_response({"error": str(err)}, status=500)


async def _async_register_inbox_view(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_inbox_view_registered"):
        return
    hass.http.register_view(UjinInboxView())
    hass.data["ujin_inbox_view_registered"] = True
    _LOGGER.info("UJIN: inbox API registered at /api/ujin/inbox")


# ---------- Панель редактора ----------

async def _async_register_editor_static(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_editor_static_registered"):
        return
    if not _FRONTEND_DIR.is_dir():
        _LOGGER.warning("UJIN: frontend dir not found: %s", _FRONTEND_DIR)
        return
    await hass.http.async_register_static_paths([
        StaticPathConfig(
            "/ujin_editor_static",
            str(_FRONTEND_DIR),
            cache_headers=False,
        )
    ])
    hass.data["ujin_editor_static_registered"] = True
    _LOGGER.info("UJIN: editor static registered at /ujin_editor_static")


async def _async_register_editor_panel(hass: HomeAssistant) -> None:
    if hass.data.get("ujin_editor_panel_registered"):
        return

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="ujin-editor-panel",
        frontend_url_path="ujin_editor",
        sidebar_title="Ujin Editor",
        sidebar_icon="mdi:pencil-ruler",
        module_url="/ujin_editor_static/ujin_editor.js",
        require_admin=True,
        embed_iframe=False,
    )
    hass.data["ujin_editor_panel_registered"] = True
    _LOGGER.info("UJIN: editor panel registered at /ujin_editor")


async def _async_unregister_editor_panel(hass: HomeAssistant) -> None:
    if not hass.data.get("ujin_editor_panel_registered"):
        return
    try:
        async_remove_panel(hass, "ujin_editor")
        _LOGGER.info("UJIN: editor panel removed from sidebar")
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("UJIN: failed to remove editor panel: %s", err)
    hass.data["ujin_editor_panel_registered"] = False


# ---------- Основная логика интеграции ----------

async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hass.data.setdefault(DOMAIN, {})
    _log_result = setup_file_logging(hass)
    if asyncio.iscoroutine(_log_result):
        await _log_result
    _LOGGER.info("Ujin integration build %s starting", INTEGRATION_BUILD)

    await _async_register_manifest_view(hass)
    await _async_register_manifest_backup_view(hass)
    await _async_register_manifest_backups_view(hass)
    await _async_register_translations_view(hass)
    await _async_register_signal_hints_view(hass)
    await _async_register_type_fields_view(hass)
    await _async_register_photos_view(hass)
    await _async_register_inbox_view(hass)
    await _async_copy_device_photos(hass)
    await _async_register_editor_static(hass)

    if entry.options.get("show_editor_panel"):
        await _async_register_editor_panel(hass)
    else:
        await _async_unregister_editor_panel(hass)

    is_local_only = entry.data.get("connection_mode") == CONNECTION_MODE_LOCAL

    api_client = None
    if not is_local_only:
        api_client = UjinApiClient(email=entry.data.get(CONF_EMAIL))
        if token := entry.data.get("token"):
            api_client._token = token
        try:
            await api_client._get_apartments()
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Failed to refresh Ujin objects: %s", err)

    data = hass.data[DOMAIN][entry.entry_id] = {
        "api": api_client,
        "hub": None,
        "coordinator": None,
        "dev_by_serial": {},
        "all_known_devices": [],
        "cloud_inbox_hashes": {},
    }

    hub = UjinHub(hass, entry, entry.data.get("port", DEFAULT_PORT))
    await hub.async_start()
    data["hub"] = hub

    dev_by_serial: dict[int, dict[str, Any]] = data["dev_by_serial"]
    hidden_ids = set(entry.options.get("hidden_devices", []))

    _hidden_names = entry.options.get("hidden_names", {})
    _migrated_names = {}
    _names_changed = False

    for dev_id, name in _hidden_names.items():
        new_name = name if dev_id in name else f"{name} ({dev_id})"

        model = None
        if str(dev_id) in [str(d["id"]) for d in data["all_known_devices"]]:
            for item in data["all_known_devices"]:
                if item["id"] == str(dev_id):
                    model = item.get("model")
                    break
        elif int(dev_id) in hub.devices:
            model = hub.devices[int(dev_id)].model

        manifest_name = manifest_device_name(model)

        if manifest_name and (
            new_name.startswith(f"UJIN {dev_id}") or
            new_name.startswith(f"Ujin {dev_id}") or
            new_name.startswith(f"Устройство {dev_id}")
        ):
            new_name = f"{manifest_name} ({dev_id})"

        _migrated_names[dev_id] = new_name
        if new_name != name:
            _names_changed = True

    if _names_changed:
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, "hidden_names": _migrated_names}
        )

    def _known_name(serial: int) -> str | None:
        serial_str = str(serial)
        for item in data["all_known_devices"]:
            if item["id"] == serial_str:
                return item["name"]
        return None

    def _local_transport(serial: int) -> str:
        device = hub.devices.get(serial)
        if device is None or not device.available:
            if api_client is not None:
                return "cloud"
            return "local"
        return "local"

    def _signals_from_entries(entries: list[dict[str, Any]]) -> list[tuple[str, Any]]:
        out: list[tuple[str, Any]] = []
        for item in entries:
            controls = item.get("controls") or []
            value = controls[0].get("value") if controls else None
            if value is not None:
                out.append((item["signal"], value))
        return out

    def _merge_cloud_group(records: list[dict[str, Any]]) -> dict[str, Any] | None:
        head = records[0]
        dev_id = str(head["id"])
        serial = int(dev_id)
        if dev_id in hidden_ids:
            dev_by_serial.pop(serial, None)
            return None
        management = head.get("management") or {}
        local = management.get("local") or {}
        room = head.get("room") or {}
        dev = dev_by_serial.get(serial)
        if dev is None:
            dev = dev_by_serial[serial] = {"id": dev_id, "signals": {}, "entries": []}
        entries = []
        for record in records:
            signal = record.get("signal")
            if not signal:
                continue
            entries.append(
                {
                    "signal": signal,
                    "name": record.get("name"),
                    "controls": record.get("controls") or [],
                }
            )
        dev["entries"] = entries
        dev["name"] = head.get("device_name") or dev.get("name") or f"UJIN {dev_id}"
        dev["_model"] = head.get("model") or dev.get("_model") or ""
        dev["_room_name"] = room.get("title") or dev.get("_room_name")
        dev["_area_name"] = head.get("_area_name") or dev.get("_area_name") or "Ujin"
        dev["_is_online"] = head.get("status") == "ok"
        dev["_status_title"] = head.get("status_title") or ""
        dev["_area_guid"] = head.get("_area_guid") or dev.get("_area_guid")
        dev["_management_local"] = local

        local_device = hub.devices.get(serial)
        for signal, value in _signals_from_entries(entries):
            if local_device is not None:
                if signal not in local_device.local_keys:
                    local_device.signals[signal] = value
            else:
                dev["signals"][signal] = value
        if local_device is not None:
            dev["signals"] = dict(local_device.signals)
        dev["_transport"] = _local_transport(serial)
        if local.get("ip") and local.get("token"):
            hub.seed_credentials(serial, local["token"], local["ip"], dev["_model"])
        return dev

    def _sync_local_into_dev(serial: int) -> dict[str, Any] | None:
        if str(serial) in hidden_ids:
            return None
        device = hub.devices.get(serial)
        if device is None:
            return None
        dev = dev_by_serial.get(serial)
        if dev is None:
            dev = dev_by_serial[serial] = {
                "id": str(serial),
                "signals": {},
                "entries": [],
                "name": _known_name(serial) or f"UJIN {serial}",
                "_model": device.model,
                "_area_name": "Ujin",
            }
        else:
            if not dev.get("_model"):
                dev["_model"] = device.model
        dev["signals"] = dict(device.signals)
        dev["_transport"] = _local_transport(serial)
        return dev

    async def _write_cloud_inbox_for(dev: dict[str, Any]) -> None:
        try:
            serial = int(dev["id"])
        except (KeyError, TypeError, ValueError):
            return
        signals = dev.get("signals") or {}
        if not isinstance(signals, dict) or not signals:
            return
        try:
            h = hashlib.sha256(
                json.dumps(signals, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
            ).hexdigest()
        except Exception:
            h = None
        hashes = data.setdefault("cloud_inbox_hashes", {})
        if h is not None and hashes.get(serial) == h:
            return
        meta: dict[str, Any] = {
            "serial": serial,
            "model": dev.get("_model") or "",
        }
        cloud_signals = [k for k in signals.keys()]
        try:
            await hub.async_inbox_from_cloud(serial, meta, dict(signals), cloud_signals)
            if h is not None:
                hashes[serial] = h
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("UJIN: cloud inbox write failed for %s: %s", serial, err)

    async def async_update_data() -> list[dict[str, Any]]:
        await async_get_manifest(hass)
        cloud_devices = []

        if api_client is not None:
            try:
                await api_client._get_apartments()
                cloud_devices = await api_client.get_devices()
            except TokenExpiredError:
                entry.async_start_reauth(hass)
                raise UpdateFailed("Ujin token expired; reauthentication requested") from None
            except Exception as err:  # noqa: BLE001
                raise UpdateFailed(f"Error communicating with Ujin API: {err}") from err

            data["all_known_devices"] = [
                {
                    "id": str(record["id"]),
                    "name": record.get("device_name") or f"UJIN {record['id']}",
                }
                for record in cloud_devices
            ]

        groups: dict[str, list[dict[str, Any]]] = {}
        for record in cloud_devices:
            groups.setdefault(str(record["id"]), []).append(record)

        present: set[str] = set()
        for dev_id, records in groups.items():
            dev = _merge_cloud_group(records)
            if dev is not None:
                present.add(dev_id)

        for serial, _device in list(hub.devices.items()):
            dev_id = str(serial)
            if dev_id in present or dev_id in hidden_ids:
                continue
            dev = _sync_local_into_dev(serial)
            if dev is not None:
                present.add(dev_id)

        for serial in list(dev_by_serial):
            if str(dev_by_serial[serial]["id"]) not in present:
                dev_by_serial.pop(serial, None)

        for serial, dev in dev_by_serial.items():
            local_device = hub.devices.get(serial)
            if local_device is not None:
                dev["signals"] = dict(local_device.signals)
                dev["_transport"] = _local_transport(serial)
            else:
                dev["_transport"] = "cloud"

        result = list(dev_by_serial.values())

        # Облачный инбокс: пишем/обновляем для всех устройств (с дедупликацией по хэшу)
        if api_client is not None:
            for dev in result:
                await _write_cloud_inbox_for(dev)

        _sync_registry(hass, entry, result)
        return result

    coordinator = DataUpdateCoordinator(
        hass,
        _LOGGER,
        name="ujin",
        update_interval=SCAN_INTERVAL,
        update_method=async_update_data,
        config_entry=entry,
    )
    data["coordinator"] = coordinator

    @callback
    def _on_local_device_added(serial: int) -> None:
        dev = _sync_local_into_dev(int(serial))
        if dev is None:
            return
        _sync_registry(hass, entry, list(dev_by_serial.values()))
        coordinator.async_set_updated_data(list(dev_by_serial.values()))
        hass.async_create_task(async_reconcile_manifest_entities(hass))

    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_DEVICE_ADDED, _on_local_device_added)
    )

    @callback
    def _on_local_device_updated(serial: int) -> None:
        dev = _sync_local_into_dev(int(serial))
        if dev is None:
            return
        _sync_registry(hass, entry, list(dev_by_serial.values()))
        coordinator.async_set_updated_data(list(dev_by_serial.values()))
        hass.async_create_task(async_reconcile_manifest_entities(hass))

    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_DEVICE_UPDATED, _on_local_device_updated)
    )

    await coordinator.async_refresh()
    if coordinator.last_exception is not None:
        _LOGGER.warning(
            "Initial Ujin cloud refresh failed: %s", coordinator.last_exception
        )

    for serial in list(hub.devices):
        _sync_local_into_dev(serial)
    if dev_by_serial:
        _sync_registry(hass, entry, list(dev_by_serial.values()))
        coordinator.async_set_updated_data(list(dev_by_serial.values()))

    await async_reconcile_manifest_entities(hass)

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_update_listener))
    return True


def _desired_device_name(dev: dict[str, Any], serial: int) -> str:
    manifest_name = manifest_device_name(dev.get("_model"))
    cloud_name = (dev.get("name") or "").strip()
    if cloud_name == f"UJIN {serial}" or not cloud_name:
        cloud_name = ""
    base = manifest_name or cloud_name or "UJIN"
    return f"{base} ({serial})"


def _sync_registry(
    hass: HomeAssistant, entry: ConfigEntry, devices: list[dict[str, Any]]
) -> None:
    area_reg = ar.async_get(hass)
    dev_reg = dr.async_get(hass)

    for dev in devices:
        room = dev.get("_room_name")
        area_name = dev.get("_area_name") or "Ujin"
        full = f"{area_name} - {room}" if room else area_name
        area = area_reg.async_get_or_create(full)

        serial = int(dev["id"])

        custom_names = entry.options.get("custom_names", {})
        if str(serial) in custom_names:
            desired_name = custom_names[str(serial)]
        else:
            desired_name = _desired_device_name(dev, serial)

        model = dev.get("_model") or ""
        ver = (dev.get("signals") or {}).get("ver")
        sw_version = str(ver) if ver not in (None, "") else None
        manufacturer = manifest_manufacturer(model) or "Ujin"

        device_entry = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, str(dev["id"]))},
            suggested_area=area.name,
            name=desired_name,
            manufacturer=manufacturer,
            model=model or None,
            sw_version=sw_version,
        )

        if model and device_entry.model != model:
            dev_reg.async_update_device(device_entry.id, model=model)
        if sw_version and device_entry.sw_version != sw_version:
            dev_reg.async_update_device(device_entry.id, sw_version=sw_version)
        if device_entry.manufacturer != manufacturer:
            dev_reg.async_update_device(device_entry.id, manufacturer=manufacturer)

        if device_entry.name != desired_name:
            dev_reg.async_update_device(device_entry.id, name=desired_name)

        current_area = (
            area_reg.async_get_area(device_entry.area_id)
            if device_entry.area_id
            else None
        )
        if (
            current_area is None
            or current_area.name == "Ujin"
            or current_area.name.startswith("Ujin - ")
        ):
            if device_entry.area_id != area.id:
                dev_reg.async_update_device(device_entry.id, area_id=area.id)


async def async_send_device_changes(
    hass: HomeAssistant,
    entry_id: str,
    serial: int,
    changes: dict[str, Any],
) -> None:
    data = hass.data[DOMAIN][entry_id]
    hub = data.get("hub")
    device = hub.devices.get(serial) if hub else None

    is_virtual = bool(device is not None and device.is_virtual)

    if is_virtual:
        options = {}
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry is not None:
            options = entry.options or {}
        if options.get("child_local_commands", False):
            try:
                await hub.async_send_virtual_changes(serial, changes)
                return
            except HomeAssistantError as err:
                _LOGGER.debug(
                    "UJIN: local command to child %s via controller failed: %s",
                    serial, err,
                )
    else:
        if device is not None and device.available and device.token:
            try:
                await hub.async_send_changes(serial, changes)
                return
            except HomeAssistantError as err:
                _LOGGER.debug(
                    "Local send to %s failed, falling back to cloud: %s", serial, err
                )

    api = data.get("api")
    if api is None:
        _LOGGER.warning(
            "Cannot send command to %s: Local transport failed and Cloud is disabled",
            serial,
        )
        return

    dev = data["dev_by_serial"].get(serial)
    area_guid = dev.get("_area_guid") if dev else None
    for signal, state in changes.items():
        await api.send_device_command(serial, signal, state, area_guid=area_guid)


async def _update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        data = hass.data[DOMAIN].pop(entry.entry_id)
        hub = data.get("hub")
        if hub is not None:
            await hub.async_stop()
        api = data.get("api")
        if api is not None:
            await api.close()
    return unloaded


async def async_remove_config_entry_device(
    hass: HomeAssistant, config_entry: ConfigEntry, device_entry: dr.DeviceEntry
) -> bool:
    serial: int | None = None
    for domain, value in device_entry.identifiers:
        if domain == DOMAIN:
            try:
                serial = int(value)
            except (TypeError, ValueError):
                serial = None
            break
    if serial is None:
        return True

    data = hass.data.get(DOMAIN, {}).get(config_entry.entry_id)

    device_name: str | None = None
    if data is not None:
        dev = data.get("dev_by_serial", {}).pop(serial, None)
        if dev is not None:
            device_name = dev.get("name")
    if device_name is None and data is not None:
        for item in data.get("all_known_devices", []):
            if item["id"] == str(serial):
                device_name = item["name"]
                break
    if device_name is None:
        device_name = device_entry.name_by_user or device_entry.name

    manifest_name = manifest_device_name(device_entry.model)
    if manifest_name:
        device_name = manifest_name

    hidden = list(config_entry.options.get("hidden_devices", []))
    if str(serial) not in hidden:
        hidden.append(str(serial))
        names = dict(config_entry.options.get("hidden_names", {}))
        names[str(serial)] = (
            f"{device_name} ({serial})" if device_name else f"Устройство {serial}"
        )

        custom_names = dict(config_entry.options.get("custom_names", {}))
        custom_names.pop(str(serial), None)

        hass.config_entries.async_update_entry(
            config_entry,
            options={
                **config_entry.options,
                "hidden_devices": hidden,
                "hidden_names": names,
                "custom_names": custom_names,
            },
        )

    dr.async_get(hass).async_remove_device(device_entry.id)
    return True