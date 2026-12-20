// ui/actions_modules.js

export const moduleActions = {
  toggleModulesCollapsed() {
    this.modulesCollapsed = !this.modulesCollapsed;
    this.renderModules();
  },

  updateModule(m, model) {
    if (!this.manifest._modules) this.manifest._modules = {};
    const key = String(m);
    if (!model) {
      delete this.manifest._modules[key];
      this.renderModules();
    } else {
      this.manifest._modules[key] = model;
    }
    this.markDirty();
  },

  deleteModule(m) {
    if (!this.manifest._modules) return;
    if (!confirm(`Удалить модуль m=${m} → ${this.manifest._modules[m]}?`)) return;
    delete this.manifest._modules[m];
    this.markDirty();
    this.renderModules();
  },
};