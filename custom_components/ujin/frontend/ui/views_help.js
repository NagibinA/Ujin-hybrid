// ui/views_help.js
import { HELP_HTML } from "./help.js";

export const helpViews = {
  openHelp() {
    this.currentTab = "help";
    this.currentView = "help";
    this.renderContent();
  },

  renderHelpPage() {
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Справка</span>
        </div>
        <div class="help-body">${HELP_HTML}</div>
      </div>
    `;
  },
};