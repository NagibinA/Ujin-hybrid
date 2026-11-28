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

# Делаем email необязательным для поддержки локального режима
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

            # Если email пустой — создаем запись "Только локально"
            if not email:
                return self.async_create_entry(
                    title="Ujin (Local Only)",
                    data={"connection_mode": "local"},
                )

            # Если email заполнен — идем по облачному пути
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
        """Switch an existing entry between local-only and cloud."""
        errors: dict[str, str] = {}
        if user_input is not None:
            email = user_input.get(CONF_EMAIL, "").strip()

            if not email:
                # Возвращаемся в локальный режим: облако-only устройства
                # прячем, email/token сохраняем для обратного переключения.
                entry = self._get_reconfigure_entry()
                self._hide_cloud_only_devices(entry)
                return self.async_update_reload_and_abort(
                    entry,
                    data={
                        **entry.data,
                        "connection_mode": "local",
                    },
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
        """Облако-only устройства: в скрытые + убрать из реестра устройств."""
        data = self.hass.data.get(DOMAIN, {}).get(entry.entry_id)
        if not data:
            return
        hub = data.get("hub")
        dev_by_serial = data.get("dev_by_serial", {})

        cloud_only: list[str] = []
        for serial, dev in dev_by_serial.items():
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
            # Убираем карточку устройства из реестра, как при ручном удалении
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
        """При возврате в облако возвращаем то, что спрятали автоматически."""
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
    """Настройки интеграции (возврат скрытых устройств)."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        """Управление скрытыми устройствами."""

        hidden_devices = self.config_entry.options.get("hidden_devices", [])
        hidden_names = self.config_entry.options.get("hidden_names", {})

        if user_input is not None:
            to_restore = user_input.get("devices_to_restore", [])
            new_hidden = [dev_id for dev_id in hidden_devices if dev_id not in to_restore]

            # Очищаем имена для тех, кого вернули
            new_hidden_names = dict(hidden_names)
            for dev_id in to_restore:
                new_hidden_names.pop(dev_id, None)

            return self.async_create_entry(
                title="",
                data={"hidden_devices": new_hidden, "hidden_names": new_hidden_names}
            )

        if not hidden_devices:
            return self.async_show_form(
                step_id="init",
                data_schema=vol.Schema({}),
                description_placeholders={"info": "Нет скрытых устройств."},
            )

        options_list = []
        for dev_id in hidden_devices:
            # Берем сохраненное имя, если его нет — фоллбэк
            label = hidden_names.get(dev_id, f"Устройство {dev_id}")
            options_list.append({"value": dev_id, "label": label})

        return self.async_show_form(
            step_id="init",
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
