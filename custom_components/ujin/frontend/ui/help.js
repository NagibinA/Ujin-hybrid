// ui/help.js
export const HELP_CSS = `
.help-toc {
  border: 1px solid #dfe6ec;
  border-radius: 8px;
  background: #fbfcfe;
  padding: 10px 14px;
  margin-bottom: 14px;
}
.help-toc-title {
  font-weight: 600;
  font-size: 13px;
  color: #1f3b57;
  margin-bottom: 6px;
}
.help-toc ul {
  margin: 0;
  padding-left: 18px;
  columns: 2;
  column-gap: 24px;
}
.help-toc li {
  font-size: 13px;
  line-height: 1.6;
  break-inside: avoid;
}
.help-toc a {
  color: #1a6fd4;
  text-decoration: none;
}
.help-toc a:hover {
  text-decoration: underline;
}
.help-section {
  border: 1px solid #dfe6ec;
  border-radius: 8px;
  background: #fff;
  margin: 10px 0;
  padding: 0 12px 4px;
}
.help-section > summary {
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  color: #1a6fd4;
  padding: 8px 0;
  list-style: none;
  outline: none;
}
.help-section > summary::-webkit-details-marker {
  display: none;
}
.help-section > summary::before {
  content: "▶ ";
  font-size: 11px;
  color: #5c6b7a;
}
.help-section[open] > summary::before {
  content: "▼ ";
}
.help-section > summary:hover {
  color: #155cb0;
}
.help .ex {
  border: 1px solid #dfe6ec;
  border-radius: 8px;
  background: #fbfcfe;
  padding: 10px 14px 12px;
  margin: 12px 0;
}
.help .ex-title {
  font-weight: 600;
  font-size: 14px;
  margin-bottom: 8px;
  color: #1f3b57;
}
.help .ex pre {
  background: #f4f6f8;
  border: 1px solid #e8edf2;
  border-radius: 6px;
  padding: 8px 12px;
  margin: 0 0 8px 0;
  font-size: 12px;
  line-height: 1.45;
  white-space: pre;
  overflow-x: auto;
}
.help .ex-result {
  font-size: 13px;
  color: #2e7d32;
}
.help .ex-result b { color: #2e7d32; }
`;

const HELP_TOC = [
  ["tabs", "Вкладки редактора"],
  ["devices", "Устройства и предпросмотр"],
  ["templates", "Шаблоны"],
  ["tpl-fields", "Поля шаблона"],
  ["names", "Имена и переводы"],
  ["categories", "Категории"],
  ["fields", "Поля сущностей"],
  ["flags", "Флаги и галочки"],
  ["data-fields", "Поля данных"],
  ["tpl-io", "Экспорт и импорт шаблонов"],
  ["dev-io", "Экспорт и импорт устройств"],
  ["sections", "Секции и версии"],
  ["modules", "Модули"],
  ["inbox", "Данные для обработки"],
  ["backups", "Резервные копии"],
  ["signal-hints", "База ключей"],
  ["notifications", "Уведомления"],
];

function tocHtml() {
  const items = HELP_TOC.map(([id, title]) =>
    `<li><a href="#help-${id}" data-help-jump="${id}">${title}</a></li>`
  ).join("");
  return `
    <div class="help-toc">
      <div class="help-toc-title">Оглавление</div>
      <ul>${items}</ul>
    </div>
  `;
}

function section(id, title, bodyHtml) {
  return `
    <details class="help-section" id="help-${id}">
      <summary>${title}</summary>
      <div class="help-section-body">${bodyHtml}</div>
    </details>
  `;
}

export const HELP_HTML = `
<div class="help-scroll">
<h2>Ujin Editor — справка</h2>
${tocHtml()}

${section("tabs", "Вкладки редактора", `
<ul>
  <li><b>Устройства</b> — список устройств, их модели, фото, секции и версии.</li>
  <li><b>Шаблоны</b> — общие описания сущностей: тип, сигнал, класс, единица, иконка и т.д.</li>
  <li><b>Модули</b> — соответствие кодов <code>m</code> (из <code>ext_mod</code>) моделям устройств.</li>
  <li><b>База ключей</b> — справочник известных сигналов для импорта и подсказок.</li>
  <li><b>Данные для обработки</b> — файлы инбокса: просмотр, импорт, перенос сигналов.</li>
  <li><b>Резервные копии</b> — сохранение/загрузка базы и список копий.</li>
  <li><b>Справка</b> — этот документ.</li>
</ul>
`)}

${section("devices", "Устройства и предпросмотр", `
<ul>
  <li>В списке устройств можно создавать, выгружать, загружать и удалять устройства.</li>
  <li>В карточке устройства показывается предпросмотр сущностей так, как они будут выглядеть в Home Assistant.</li>
  <li>Предпросмотр учитывает имена, переводы, иконки, категории, <code>enabled_by</code>, <code>disabled</code>, а также значения из инбокса (если для устройства есть данные).</li>
  <li>Для дочерних ZigBee/Bluetooth-модулей версии не используются — только <code>base</code>.</li>
  <li>В списке сущностей можно открыть шаблон, перенести или скопировать сущность в другую версию (если версии есть).</li>
</ul>
`)}

${section("templates", "Шаблоны", `
<p>Шаблон описывает сущность: <code>type</code>, <code>signal</code>, имя/перевод, категорию, иконку, <code>device_class</code>, <code>unit</code>, <code>state_class</code> и дополнительные поля.</p>
<p>Один шаблон может использоваться в нескольких устройствах — правка шаблона меняет все.</p>
`)}

${section("tpl-fields", "Поля шаблона", `
<ul>
  <li>Форма показывает только поля, подходящие для выбранного типа.</li>
  <li>Кнопка <b>«показать все поля»</b> раскрывает полный список полей.</li>
  <li><b>«сбросить к типу»</b> возвращает набор полей по умолчанию.</li>
  <li>Нестандартные включённые поля подсвечиваются предупреждением.</li>
</ul>
`)}

${section("names", "Имена и переводы", `
<ul>
  <li>Если задано <code>name</code>, используется оно.</li>
  <li>Если <code>name</code> пусто, а <code>name_key</code> задан — берётся перевод.</li>
  <li>Если оба пусты — Home Assistant покажет имя устройства.</li>
</ul>
<p>Переводы редактируются отдельно: русский — в <code>ru.json</code>, английский — в <code>strings.json</code>.</p>
`)}

${section("categories", "Категории", `
<ul>
  <li><code>main</code> — обычная сущность.</li>
  <li><code>config</code> — настройка (для сенсоров недоступна).</li>
  <li><code>diagnostic</code> — диагностика.</li>
</ul>
`)}

${section("fields", "Поля сущностей", `
<ul>
  <li><code>type</code> — платформа Home Assistant.</li>
  <li><code>signal</code> — ключ сигнала (вложенный пишется через точку).</li>
  <li><code>name</code> / <code>name_key</code> — имя или ключ перевода.</li>
  <li><code>role: key</code> — служебный ключ, не создаёт отдельную сущность.</li>
  <li><code>category</code> — <code>main</code>, <code>config</code>, <code>diagnostic</code>.</li>
  <li><code>icon</code> — иконка <code>mdi:...</code> или кастомная.</li>
  <li><code>device_class</code>, <code>unit</code>, <code>state_class</code> — стандартные атрибуты HA.</li>
  <li><code>value_map</code> — подписи для значений.</li>
  <li><code>options</code> — варианты для <code>select</code>.</li>
  <li><code>features</code> — настройки для <code>climate</code>.</li>
  <li><code>min/max/step</code> — диапазон для <code>number</code>.</li>
  <li><code>position_signal/position_max</code>, <code>tilt_signal/tilt_max</code> — для <code>cover</code>.</li>
</ul>
`)}

${section("flags", "Флаги и галочки", `
<ul>
  <li><code>text</code> — показывать значение строкой без преобразований.</li>
  <li><code>timestamp</code> — выводить время как datetime или строку (вместе с <code>text</code>).</li>
  <li><code>utc</code> — смещение времени: число минут или ключ сигнала.</li>
  <li><code>reset_after</code> — импульс для <code>binary_sensor</code> (мс).</li>
  <li><code>cloud</code> — разрешить облачное состояние при недоступности локального.</li>
  <li><code>disabled</code> — не создавать сущность в HA.</li>
  <li><code>enabled_by</code> — создавать только при ненулевом сигнале-условии.</li>
  <li><code>inverted_by</code> — инвертировать состояние по сигналу.</li>
  <li><code>brightness_max_key</code> — ключ максимальной яркости для света.</li>
  <li><code>alarm_key</code> — ключ тревоги для клапана.</li>
</ul>
`)}

${section("data-fields", "Поля данных", `
<ul>
  <li><code>device_class</code> — иконка, единицы и формат отображения.</li>
  <li><code>unit</code> — единица измерения.</li>
  <li><code>state_class</code> — статистика HA.</li>
  <li><code>value_map</code> — текстовые подписи вместо чисел.</li>
  <li><code>options</code> — список значений для <code>select</code>.</li>
  <li><code>min/max/step</code> — ограничения для <code>number</code>.</li>
</ul>
`)}

${section("tpl-io", "Экспорт и импорт шаблонов", `
<ul>
  <li><b>Выгрузить</b> — сохранить все или выбранные шаблоны в JSON-файл.</li>
  <li><b>Загрузить из файла</b> — выбрать файл, проверить, посмотреть предпросмотр и применить.</li>
  <li>Конфликты по ключу: пропустить, заменить или переименовать.</li>
  <li>После импорта можно отменить изменения до сохранения базы.</li>
</ul>
`)}

${section("dev-io", "Экспорт и импорт устройств", `
<ul>
  <li><b>Выгрузить</b> — сохранить все или выбранные устройства в JSON-файл (без шаблонов и модулей).</li>
  <li><b>Загрузить из файла</b> — проверить файл, посмотреть предпросмотр и применить.</li>
  <li>Конфликты по ключу: пропустить, заменить или переименовать.</li>
  <li>Неизвестные шаблоны не блокируют импорт — выводится предупреждение.</li>
  <li>После импорта можно отменить загрузку до сохранения базы.</li>
</ul>
`)}

${section("sections", "Секции и версии", `
<ul>
  <li><code>base</code> — общая часть устройства.</li>
  <li><code>versions[ver]</code> — дельта для конкретной версии прошивки.</li>
  <li>Сущности совпадают по <code>signal</code>; поля переопределяются.</li>
  <li>Пустая секция в версии наследуется из <code>base</code>.</li>
  <li>У дочерних ZigBee/Bluetooth-модулей версии не используются.</li>
</ul>
`)}

${section("modules", "Модули", `
<p><code>_modules</code> сопоставляет код <code>m</code> из <code>ext_mod</code> с моделью устройства.</p>
<p>Если модель модуля неизвестна — сущности не создаются, сигналы попадают в инбокс, а в HA появляется уведомление.</p>
`)}

${section("inbox", "Данные для обработки", `
<ul>
  <li>Файлы лежат в <code>config/ujin_inbox/</code>.</li>
  <li>«Импортировать» — разобрать файл и показать предпросмотр.</li>
  <li>Можно выбрать существующее устройство или создать новое.</li>
  <li>Неописанные сигналы можно перенести в устройство вручную.</li>
  <li>После применения файл помечается как обработанный.</li>
</ul>
`)}

${section("backups", "Резервные копии", `
<ul>
  <li>«Сохранить базу на диск» — скачать текущую базу устройств.</li>
  <li>«Загрузить базу из файла» — заменить базу после просмотра файла.</li>
  <li>Перед загрузкой автоматически создаётся резервная копия.</li>
  <li>Хранятся последние 20 копий.</li>
  <li>Копии можно просматривать, восстанавливать и удалять.</li>
</ul>
`)}

${section("signal-hints", "База ключей", `
<ul>
  <li>Справочник известных сигналов: тип, название, описание, класс, единица, категория.</li>
  <li>Используется при импорте инбокса и подстановке полей.</li>
  <li>Базу можно выгрузить в файл, загрузить из файла и сохранить.</li>
  <li>Есть поиск и фильтры по типу и категории.</li>
</ul>
`)}

${section("notifications", "Уведомления", `
<ul>
  <li>При появлении неизвестного устройства или модуля создаётся уведомление в HA.</li>
  <li>После добавления модуля/модели в базу уведомление закрывается автоматически.</li>
  <li>Сигналы неизвестных устройств продолжают копиться в инбоксе.</li>
</ul>
`)}
</div>
`;