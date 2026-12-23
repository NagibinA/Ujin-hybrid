# config_flow.py
"""Config flow for Ujin Smart Home integration."""
from __future__ import annotations

import logging
from typing import Any, Mapping

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.const import CONF_EMAIL
from homeassistant.data_entry_flow import FlowResult
import homeassistant.helpers.config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .api import UjinApiClient
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STEP_USER_DATA_SCHEMA = vol.Schema({vol.Optional(CONF_EMAIL, default=""): cv.string})
STEP_CODE_DATA_SCHEMA = vol.Schema({vol.Required("code"): cv.string})


class UjinConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self):
        self._email: str | None = None
        self._api_client: UjinApiClient | None = None

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            email = user_input.get(CONF_EMAIL, "").strip()

            if not email:
                return self.async_create_entry(
                    title="Ujin (Local Only)",
                    data={"connection_mode": "local"},
                )

            try:
                self._email = email
                self._api_client = UjinApiClient(email=self._email, session=None)
                result = await self._api_client.send_auth_code()
                if result.get("error") == 0:
                    return await self.async_step_code()
                errors["base"] = "cannot_send_code"
            except Exception as err:
                _LOGGER.error("Failed to send auth code: %s", err)
                errors["base"] = "cannot_connect"

        return self.async_show_form(
            step_id="user",
            data_schema=STEP_USER_DATA_SCHEMA,
            errors=errors,
        )

    async def async_step_code(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                if await self._api_client.verify_auth_code(user_input["code"]):
                    return self.async_create_entry(
                        title=f"Ujin ({self._email})",
                        data={
                            "connection_mode": "cloud",
                            CONF_EMAIL: self._email,
                            "token": self._api_client._token,
                        },
                    )
                errors["base"] = "invalid_code"
            except Exception as err:
                _LOGGER.error("Failed to verify code: %s", err)
                errors["base"] = "cannot_connect"
            finally:
                if self._api_client:
                    await self._api_client.close()
        return self.async_show_form(
            step_id="code",
            data_schema=STEP_CODE_DATA_SCHEMA,
            errors=errors,
            description_placeholders={"email": self._email or ""},
        )

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Переключение между local-only и cloud."""
        errors: dict[str, str] = {}
        if user_input is not None:
            email = user_input.get(CONF_EMAIL, "").strip()

            if not email:
                entry = self._get_reconfigure_entry()
                self._hide_cloud_only_devices(entry)
                return self.async_update_reload_and_abort(
                    entry,
                    data={**entry.data, "connection_mode": "local"},
                    title="Ujin (Local Only)",
                )

            try:
                self._email = email
                self._api_client = UjinApiClient(email=self._email, session=None)
                result = await self._api_client.send_auth_code()
                if result.get("error") == 0:
                    return await self.async_step_reconfigure_code()
                errors["base"] = "cannot_send_code"
            except Exception as err:
                _LOGGER.error("Failed to send auth code: %s", err)
                errors["base"] = "cannot_connect"

        return self.async_show_form(
            step_id="reconfigure",
            data_schema=STEP_USER_DATA_SCHEMA,
            errors=errors,
        )

    async def async_step_reconfigure_code(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                if await self._api_client.verify_auth_code(user_input["code"]):
                    entry = self._get_reconfigure_entry()
                    self._unhide_cloud_only_devices(entry)
                    await self._api_client.close()
                    return self.async_update_reload_and_abort(
                        entry,
                        data={
                            **entry.data,
                            "connection_mode": "cloud",
                            CONF_EMAIL: self._email,
                            "token": self._api_client._token,
                        },
                        title=f"Ujin ({self._email})",
                    )
                errors["base"] = "invalid_code"
            except Exception as err:
                _LOGGER.error("Failed to verify code: %s", err)
                errors["base"] = "cannot_connect"
            finally:
                if self._api_client:
                    await self._api_client.close()
        return self.async_show_form(
            step_id="reconfigure_code",
            data_schema=STEP_CODE_DATA_SCHEMA,
            errors=errors,
            description_placeholders={"email": self._email or ""},
        )

    def _hide_cloud_only_devices(self, entry: config_entries.ConfigEntry) -> None:
        data = self.hass.data.get(DOMAIN, {}).get(entry.entry_id)
        if not data:
            return
        hub = data.get("hub")
        dev_by_serial = data.get("dev_by_serial", {})

        cloud_only: list[str] = []
        for serial, _dev in dev_by_serial.items():
            if hub is None or hub.devices.get(serial) is None:
                cloud_only.append(str(serial))
        if not cloud_only:
            return

        hidden = list(entry.options.get("hidden_devices", []))
        names = dict(entry.options.get("hidden_names", {}))
        auto = list(entry.options.get("cloud_only_hidden", []))
        dev_reg = dr.async_get(self.hass)

        for dev_id in cloud_only:
            if dev_id in hidden:
                continue
            hidden.append(dev_id)
            auto.append(dev_id)
            name = dev_by_serial[int(dev_id)].get("name")
            names[dev_id] = f"{name} ({dev_id})" if name else f"Устройство {dev_id}"
            for device_entry in dr.async_entries_for_config_entry(dev_reg, entry.entry_id):
                if (DOMAIN, dev_id) in device_entry.identifiers:
                    dev_reg.async_remove_device(device_entry.id)
                    break

        self.hass.config_entries.async_update_entry(
            entry,
            options={
                **entry.options,
                "hidden_devices": hidden,
                "hidden_names": names,
                "cloud_only_hidden": auto,
            },
        )

    def _unhide_cloud_only_devices(self, entry: config_entries.ConfigEntry) -> None:
        auto = list(entry.options.get("cloud_only_hidden", []))
        if not auto:
            return
        hidden = [d for d in entry.options.get("hidden_devices", []) if d not in auto]
        names = dict(entry.options.get("hidden_names", {}))
        for dev_id in auto:
            names.pop(dev_id, None)
        self.hass.config_entries.async_update_entry(
            entry,
            options={
                **entry.options,
                "hidden_devices": hidden,
                "hidden_names": names,
                "cloud_only_hidden": [],
            },
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> FlowResult:
        self._email = entry_data.get(CONF_EMAIL)
        self._api_client = UjinApiClient(email=self._email)
        try:
            await self._api_client.send_auth_code()
        except Exception as err:
            _LOGGER.error("Failed to send reauth code: %s", err)
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                if await self._api_client.verify_auth_code(user_input["code"]):
                    token = self._api_client._token
                    await self._api_client.close()
                    return self.async_update_reload_and_abort(
                        self._get_reauth_entry(),
                        data_updates={CONF_EMAIL: self._email, "token": token},
                    )
                errors["base"] = "invalid_code"
            except Exception as err:
                _LOGGER.error("Reauth failed: %s", err)
                errors["base"] = "cannot_connect"
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=STEP_CODE_DATA_SCHEMA,
            errors=errors,
            description_placeholders={"email": self._email or ""},
        )

    @staticmethod
    def async_get_options_flow(config_entry: config_entries.ConfigEntry) -> config_entries.OptionsFlow:
        return UjinOptionsFlow()


class UjinOptionsFlow(config_entries.OptionsFlow):
    """Настройки интеграции: меню действий (устройства / имена / редактор / дочерние)."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        unknown_count = 0
        data = self.hass.data.get(DOMAIN, {}).get(self.config_entry.entry_id)
        if data is not None:
            hub = data.get("hub")
            if hub is not None:
                unknown_count = sum(
                    len(device.unknown_modules)
                    for device in hub.devices.values()
                )
        return self.async_show_menu(
            step_id="init",
            menu_options=[
                "restore_devices",
                "update_names",
                "editor_panel",
                "child_devices",
            ],
            description_placeholders={"unknown_count": str(unknown_count)},
        )

    async def async_step_restore_devices(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        hidden_devices = self.config_entry.options.get("hidden_devices", [])
        hidden_names = self.config_entry.options.get("hidden_names", {})

        if user_input is not None:
            to_restore = user_input.get("devices_to_restore", [])
            new_hidden = [d for d in hidden_devices if d not in to_restore]
            new_names = dict(hidden_names)
            for d in to_restore:
                new_names.pop(d, None)
            return self.async_create_entry(
                title="",
                data={
                    **self.config_entry.options,
                    "hidden_devices": new_hidden,
                    "hidden_names": new_names,
                },
            )

        if not hidden_devices:
            return self.async_show_form(
                step_id="restore_devices",
                data_schema=vol.Schema({}),
                description_placeholders={"info": "Нет скрытых устройств."},
            )

        options_list = [
            {"value": d, "label": hidden_names.get(d, f"Устройство {d}")}
            for d in hidden_devices
        ]
        return self.async_show_form(
            step_id="restore_devices",
            data_schema=vol.Schema({
                vol.Optional("devices_to_restore", default=[]): SelectSelector(
                    SelectSelectorConfig(
                        options=options_list,
                        multiple=True,
                        mode=SelectSelectorMode.LIST,
                    )
                )
            }),
        )

    async def async_step_update_names(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        if user_input is not None:
            data = self.hass.data.get(DOMAIN, {}).get(self.config_entry.entry_id)
            updated = 0
            custom_names = dict(self.config_entry.options.get("custom_names", {}))

            if data:
                cloud_names = {
                    item["id"]: item["name"]
                    for item in data.get("all_known_devices", [])
                }
                for serial, dev in data.get("dev_by_serial", {}).items():
                    cloud_name = cloud_names.get(str(serial))
                    if not cloud_name or cloud_name == f"UJIN {serial}":
                        continue
                    desired = f"{cloud_name} ({serial})"
                    custom_names[str(serial)] = desired
                    updated += 1

            _LOGGER.info("UJIN: обновлено имён из облака: %s", updated)
            return self.async_create_entry(
                title="",
                data={
                    **self.config_entry.options,
                    "custom_names": custom_names
                }
            )

        return self.async_show_form(
            step_id="update_names",
            data_schema=vol.Schema({}),
            description_placeholders={
                "info": (
                    "Это действие заменит текущие имена устройств на те, что "
                    "приходят из облака Ujin. Автоматически имена не обновляются."
                )
            },
        )

    async def async_step_editor_panel(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        current = bool(self.config_entry.options.get("show_editor_panel", False))

        if user_input is not None:
            show = bool(user_input.get("show_editor_panel", False))
            return self.async_create_entry(
                title="",
                data={
                    **self.config_entry.options,
                    "show_editor_panel": show,
                },
            )

        return self.async_show_form(
            step_id="editor_panel",
            data_schema=vol.Schema({
                vol.Optional("show_editor_panel", default=current): cv.boolean,
            }),
            description_placeholders={"current": "включена" if current else "выключена"},
        )

    async def async_step_child_devices(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Экспериментальная опция: локальные команды дочерним ZigBee-модулям.

        ВНИМАНИЕ: локальная отправка через контроллера может менять short address
        дочернего модуля и приводить к потере телеметрии по нему до перепривязки.
        По умолчанию выключено; основной путь для дочерних — облако.
        """
        current = bool(self.config_entry.options.get("child_local_commands", False))

        if user_input is not None:
            enabled = bool(user_input.get("child_local_commands", False))
            return self.async_create_entry(
                title="",
                data={
                    **self.config_entry.options,
                    "child_local_commands": enabled,
                },
            )

        return self.async_show_form(
            step_id="child_devices",
            data_schema=vol.Schema({
                vol.Optional("child_local_commands", default=current): cv.boolean,
            }),
            description_placeholders={"current": "включено" if current else "выключено"},
        )