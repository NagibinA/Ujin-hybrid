// ui/views_help.js
import { HELP_HTML, HELP_CSS } from "./help.js";

export const helpViews = {
  openHelp() {
    this.currentTab = "help";
    this.currentView = "help";
    this.renderContent();
  },

  renderHelpPage() {
    return `
      <style>${HELP_CSS}</style>
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Справка</span>
        </div>
        <div class="help-body">${HELP_HTML}</div>
      </div>
    `;
  },

  _bindHelpPage() {
    const root = this.shadowRoot;
    if (!root) return;
    const body = root.querySelector(".help-body");
    if (!body) return;

    body.querySelectorAll("[data-help-jump]").forEach((link) => {
      if (link._ujinBound) return;
      link._ujinBound = true;
      link.addEventListener("click", (e) => {
        e.preventDefault();
        const id = link.getAttribute("data-help-jump");
        const section = body.querySelector(`#help-${CSS.escape(id)}`);
        if (!section) return;
        if (section.tagName === "DETAILS") section.open = true;
        section.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  },
};