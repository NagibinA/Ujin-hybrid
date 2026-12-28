// ui/views_import.js
//
// Совместимость: реэкспорт модулей импорта/экспорта.
// Реализация разнесена по файлам:
//   views_import_inbox.js  — импорт инбокса устройств
//   views_templates_io.js  — выгрузка/загрузка шаблонов
//   views_devices_io.js    — выгрузка/загрузка устройств
//   io_common.js           — общие хелперы

import { importInboxViews } from "./views_import_inbox.js";
import { templateIoViews } from "./views_templates_io.js";
import { deviceIoViews } from "./views_devices_io.js";

export const importViews = {
  ...importInboxViews,
  ...templateIoViews,
  ...deviceIoViews,
};