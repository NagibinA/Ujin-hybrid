// ui/actions_translations.js

export const translationActions = {
  updateTranslation(domain, nameKey, newName) {
    if (!this.translations) this.translations = {};
    if (!this.translations.entity) this.translations.entity = {};
    if (!this.translations.entity[domain]) this.translations.entity[domain] = {};
    if (!this.translations.entity[domain][nameKey]) this.translations.entity[domain][nameKey] = {};
    this.translations.entity[domain][nameKey].name = newName;

    this._hass.callApi("POST", "ujin/translations", this.translations)
      .then(() => { this.markDirty(); this._setStatus("✓", "ok"); })
      .catch(err => { this._setStatus("✕", "err"); console.error("Ошибка сохранения перевода:", err); });
  },
};