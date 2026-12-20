// ui/actions_photos.js

export const photoActions = {
  _photoCandidates(devKey) {
    const dev = this.manifest[devKey] || {};
    const rawModel = (dev.model || devKey).toString();
    const normModel = rawModel.replace(/[^a-z0-9_-]/gi, "_");
    const models = Array.from(new Set([rawModel, normModel].filter(Boolean)));
    const exts = ["png", "jpg", "jpeg", "webp", "gif"];
    const out = [];
    for (const m of models) {
      for (const ext of exts) out.push(`/local/ujin/${m}.${ext}`);
    }
    return out;
  },

  async _photoFiles() {
    try {
      const res = await this._hass.callApi("GET", "ujin/photos");
      return (res && res.files) || [];
    } catch (e) {
      console.warn("Не удалось получить список фото:", e);
      return [];
    }
  },

  async _deletePhotoFile(name) {
    try {
      await this._hass.callApi("DELETE", `ujin/photos?name=${encodeURIComponent(name)}`);
      const path = `/local/ujin/${name}`;
      let changed = false;
      for (const key of Object.keys(this.manifest)) {
        if (key.startsWith("_")) continue;
        const dev = this.manifest[key];
        if (dev && dev.photo === path) { delete dev.photo; changed = true; }
      }
      if (changed) this.markDirty();
      return true;
    } catch (e) {
      alert("Ошибка удаления фото: " + (e.message || e));
      return false;
    }
  },

  clearDevicePhoto(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    delete dev.photo;
    this.markDirty();
    this.renderContent();
  },

  pickDevicePhoto(devKey) {
    this.openChoosePhoto(devKey);
  },
};