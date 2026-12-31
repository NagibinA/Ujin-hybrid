// ui/actions_translations.js

export const translationActions = {
  updateTranslation(domain, nameKey, newName, lang = "ru") {
    const isEn = lang === "en";
    const source = isEn ? this.translationsEn : this.translations;

    if (!source) {
      if (isEn) this.translationsEn = {};
      else this.translations = {};
    }
    const dict = isEn ? this.translationsEn : this.translations;

    if (!dict.entity) dict.entity = {};
    if (!dict.entity[domain]) dict.entity[domain] = {};
    if (!dict.entity[domain][nameKey]) dict.entity[domain][nameKey] = {};
    dict.entity[domain][nameKey].name = newName;

    const url = isEn ? "ujin/translations?lang=en" : "ujin/translations";
    this._hass.callApi("POST", url, dict)
      .then(() => { this.markDirty(); this._setStatus("✓", "ok"); })
      .catch(err => { this._setStatus("✕", "err"); console.error("Ошибка сохранения перевода:", err); });
  },
};