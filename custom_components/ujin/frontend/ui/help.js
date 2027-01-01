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
  ["devices", "Устройства"],
  ["device-preview", "Предпросмотр устройства"],
  ["templates", "Шаблоны"],
  ["tpl-form", "Форма шаблона"],
  ["tpl-fields", "Поля шаблона"],
  ["names", "Имена и переводы"],
  ["categories", "Категории"],
  ["flags", "Флаги и галочки"],
  ["data-fields", "Поля данных"],
  ["cover", "Шторы / крышки (cover)"],
  ["tpl-io", "Экспорт и импорт шаблонов"],
  ["dev-io", "Экспорт и импорт устройств"],
  ["sections", "Секции и версии"],
  ["modules", "Модули"],
  ["inbox", "Данные для обработки"],
  ["backups", "Резервные копии"],
  ["signal-hints", "База ключей"],
  ["examples", "Примеры с разбором"],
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
  <li><b>Устройства</b> — список устройств: создание, выгрузка, загрузка, карточка устройства и предпросмотр.</li>
  <li><b>Шаблоны</b> — общие описания сущностей; один шаблон может использоваться в нескольких устройствах.</li>
  <li><b>Модули</b> — соответствие кодов <code>m</code> моделям дочерних устройств.</li>
  <li><b>База ключей</b> — справочник известных сигналов (тип, класс, единица, название, описание).</li>
  <li><b>Данные для обработки</b> — файлы инбокса: предпросмотр, перенос сигналов, импорт.</li>
  <li><b>Резервные копии</b> — сохранение/загрузка базы и список копий.</li>
  <li><b>Справка</b> — этот документ.</li>
</ul>
`)}

${section("devices", "Устройства", `
<ul>
  <li>В шапке вкладки: <b>создать устройство</b>, <b>выгрузить</b>, <b>загрузить из файла</b>.</li>
  <li>Поиск по ключу / имени / модели.</li>
  <li>В карточке устройства: имя, модель, производитель, фото, модули, предпросмотр.</li>
  <li>Кнопка <b>⋯</b> в карточке: выгрузить это устройство, загрузить из файла, удалить устройство.</li>
  <li>У каждой сущности в списке: <b>→ открыть шаблон</b> (переход на вкладку «Шаблоны»), <b>перенести / копировать</b> в другую версию (если версии есть), <b>✕</b> (убрать из устройства).</li>
  <li>Для дочерних модулей версии не используются — показывается только <code>base</code>.</li>
</ul>
`)}

${section("device-preview", "Предпросмотр устройства", `
<p>В карточке устройства показывается, как сущности будут выглядеть в Home Assistant.</p>
<ul>
  <li>Группы: <b>Управление</b>, <b>Сенсоры</b>, <b>Настройки</b>, <b>Диагностика</b>.</li>
  <li>Имя берётся из шаблона (<code>name</code>), иначе из перевода (<code>name_key</code>), иначе — <code>signal</code>.</li>
  <li>Иконка — из шаблона, иначе подбирается по типу/классу.</li>
  <li>Значения подставляются из инбокса, если для устройства есть данные (с учётом <code>text</code>, <code>timestamp</code>, <code>utc</code>, <code>value_map</code>, <code>unit</code>).</li>
  <li>Учитываются <code>enabled_by</code> (если сигнал-условие отсутствует/0 — сущность скрыта, при наличии данных инбокса) и <code>disabled</code> (скрыта всегда).</li>
  <li>Свет: если диммирование выключено (<code>reg-dmx-a1/a2 = 0</code>) — показывается как переключатель, иначе — ползунок яркости.</li>
  <li>Бинарные сенсоры показывают состояние по <code>device_class</code>: например, «Протечка / Нет протечки», «Обнаружено / Не обнаружено», «Доступно обновление / Нет обновлений».</li>
  <li>Кнопка <b>обновить значения</b> перечитывает инбокс.</li>
</ul>
`)}

${section("templates", "Шаблоны", `
<p>Шаблон описывает сущность: тип, сигнал, имя/перевод, категорию, иконку, класс, единицу и дополнительные поля.</p>
<ul>
  <li>Список шаблонов сгруппирован по типам; есть поиск, фильтр по типу, «неиспользуемые», «несовместимый класс».</li>
  <li>В шапке: <b>создать шаблон</b>, <b>выгрузить</b>, <b>загрузить из файла</b>.</li>
  <li>Шаблон можно открыть, отредактировать, переименовать (поле «Ключ шаблона»), удалить.</li>
  <li>Кнопка <b>«показать все поля»</b> / <b>«сбросить к типу»</b> управляет набором полей в форме.</li>
</ul>
`)}

${section("tpl-form", "Форма шаблона", `
<p>Форма создания и форма редактирования выглядят одинаково.</p>
<ul>
  <li><b>Основное</b>: название, ключ, тип, роль, сигнал, описание, ключ перевода, переводы ru/en, категория, иконка.</li>
  <li><b>Данные</b>: класс, единица, класс состояния, min/max/step, value_map, options, features, ссылки (enabled_by, inverted_by, brightness_max_key, alarm_key, position/tilt) — в зависимости от типа.</li>
  <li><b>Дополнительно</b>: text, timestamp, utc, reset_after, cloud, disabled, reason.</li>
  <li><b>value_map</b> — строки «значение → подпись» с кнопками «+ значение» и «✕».</li>
  <li><b>options</b> — варианты выбора с кнопками «+ вариант» и «✕».</li>
  <li><b>features</b> (для climate) — интерактивные секции: target, mode_signal, preset_signal, лимиты, current/current_names, mode, preset.</li>
  <li><b>utc</b> — выпадающий список известных ключей + ручной ввод (ключ или число минут).</li>
</ul>
`)}

${section("tpl-fields", "Поля шаблона", `
<ul>
  <li>По умолчанию показываются поля, подходящие для выбранного типа.</li>
  <li>Кнопка <b>«показать все поля»</b> раскрывает полный список чипов — можно включать/выключать любые поля.</li>
  <li>Если включены нестандартные для типа поля, появляется предупреждение.</li>
  <li><b>«сбросить к типу»</b> возвращает набор полей по умолчанию.</li>
</ul>
`)}

${section("names", "Имена и переводы", `
<ul>
  <li>Если задано <code>name</code> — используется оно.</li>
  <li>Если <code>name</code> пусто, а <code>name_key</code> задан — берётся перевод.</li>
  <li>Если оба пусты — Home Assistant покажет имя устройства.</li>
</ul>
<p>Поля перевода в шаблоне:</p>
<ul>
  <li><b>Перевод (ru)</b> — пишется в русский файл переводов;</li>
  <li><b>English translation</b> — пишется в английский (эталонный) файл.</li>
</ul>
<p>Оба поля доступны, если задан «Ключ перевода».</p>
`)}

${section("categories", "Категории", `
<ul>
  <li><code>main</code> — обычная сущность.</li>
  <li><code>config</code> — настройка (для сенсоров недоступна).</li>
  <li><code>diagnostic</code> — диагностика.</li>
</ul>
`)}

${section("flags", "Флаги и галочки", `
<ul>
  <li><code>text</code> — показывать значение строкой без преобразований.</li>
  <li><code>timestamp</code> — выводить время как дату/время; вместе с <code>text</code> — строкой <code>HH:MM:SS</code>.</li>
  <li><code>utc</code> — смещение времени: число минут или ключ сигнала.</li>
  <li><code>reset_after</code> — импульс для бинарного сенсора (мс).</li>
  <li><code>cloud</code> — разрешить облачное состояние при недоступности локального.</li>
  <li><code>disabled</code> — не создавать сущность.</li>
  <li><code>enabled_by</code> — создавать только при ненулевом сигнале-условии.</li>
  <li><code>inverted_by</code> — инвертировать состояние по сигналу.</li>
  <li><code>brightness_max_key</code> — ключ максимальной яркости для света.</li>
  <li><code>alarm_key</code> — ключ тревоги для клапана.</li>
  <li><code>position_signal</code> / <code>tilt_signal</code> — сигналы позиции и наклона для штор.</li>
</ul>
`)}

${section("data-fields", "Поля данных", `
<ul>
  <li><code>device_class</code> — класс устройства: иконка, единицы, формат отображения.</li>
  <li><code>unit</code> — единица измерения.</li>
  <li><code>state_class</code> — класс состояния для статистики.</li>
  <li><code>value_map</code> — подписи вместо числовых значений.</li>
  <li><code>options</code> — список значений для выпадающего списка (<code>select</code>).</li>
  <li><code>min/max/step</code> — диапазон для числа (<code>number</code>).</li>
  <li><code>features</code> — параметры климата (<code>climate</code>).</li>
</ul>
`)}

${section("cover", "Шторы / крышки (cover)", `
<p>Для типа <code>cover</code> доступны поля:</p>
<ul>
  <li><code>device_class</code> — тип: <code>awning</code>, <code>blind</code>, <code>curtain</code>, <code>damper</code>, <code>door</code>, <code>garage</code>, <code>gate</code>, <code>shade</code>, <code>shutter</code>, <code>window</code>.</li>
  <li><code>inverted_by</code> — инвертировать направление по сигналу.</li>
  <li><code>position_signal</code>, <code>position_max</code> — сигнал позиции и её максимум (для позиции в %).</li>
  <li><code>tilt_signal</code>, <code>tilt_max</code> — сигнал наклона и его максимум.</li>
  <li><code>cloud</code> — облако.</li>
</ul>
`)}

${section("tpl-io", "Экспорт и импорт шаблонов", `
<ul>
  <li><b>Выгрузить</b> — все шаблоны или только выбранные. Файл: <code>ujin-templates-YYYY-MM-DD.json</code> (для подмножества — <code>...-part.json</code>).</li>
  <li><b>Загрузить из файла</b> — выбор JSON-файла, проверка формата, предпросмотр, применение.</li>
  <li>Для каждого конфликта (ключ уже есть) можно выбрать действие: <b>пропустить</b>, <b>заменить</b>, <b>переименовать</b>.</li>
  <li>Вверху — действие по умолчанию для всех конфликтов (его можно переопределить по каждому).</li>
  <li>В предпросмотре видно сравнение существующего и загружаемого шаблона.</li>
  <li>После импорта — итог и кнопка <b>«Отменить загрузку»</b> (до сохранения базы).</li>
</ul>
`)}

${section("dev-io", "Экспорт и импорт устройств", `
<ul>
  <li><b>Выгрузить</b> — все устройства или выбранные. Файл: <code>ujin-devices-YYYY-MM-DD.json</code> (для подмножества — <code>...-part.json</code>). Шаблоны и модули в файл не входят.</li>
  <li><b>Загрузить из файла</b> — проверка формата, предпросмотр, применение.</li>
  <li>Для каждого конфликта (ключ уже есть) — своё действие: <b>пропустить</b>, <b>заменить</b>, <b>переименовать</b>.</li>
  <li>В сравнении видны отличия: поля устройства, а также по секциям и версиям — какие сущности добавлены, удалены, изменены.</li>
  <li>Если в файле есть ссылки на отсутствующие шаблоны — выводится предупреждение, импорт не блокируется.</li>
  <li>После импорта — итог и кнопка <b>«Отменить загрузку»</b> (до сохранения базы).</li>
</ul>
`)}

${section("sections", "Секции и версии", `
<ul>
  <li><code>base</code> — общая часть устройства.</li>
  <li><code>versions[ver]</code> — дельта для конкретной версии.</li>
  <li>Сущности совпадают по <code>signal</code>; поля переопределяются.</li>
  <li>Пустая секция в версии наследуется из <code>base</code>.</li>
  <li>У дочерних модулей версии не используются.</li>
</ul>
`)}

${section("modules", "Модули", `
<p>Модули сопоставляют код <code>m</code> (из пакета устройства) с моделью. Если модель не найдена — сущности не создаются, данные попадают в инбокс, появляется уведомление.</p>
`)}

${section("inbox", "Данные для обработки", `
<ul>
  <li>Файлы инбокса: предпросмотр, перенос сигналов, импорт.</li>
  <li>Вверху — устройство-цель (показывается текстом; кнопка «изменить» раскрывает список всех устройств).</li>
  <li>Для нового устройства — форма имени и модели, а также вариант «выбрать существующее».</li>
  <li>Сигналы делятся на: известные, новые (создать шаблон) и неописанные.</li>
  <li>Для неописанных можно выбрать тип, секцию, версию, описание и отметить «не создавать сущность», затем нажать «перенести».</li>
  <li>Если сигнал доступен из облака — рядом бейдж <code>cloud</code>, а создаваемому шаблону ставится <code>cloud: true</code>.</li>
  <li>Кнопка <b>«Применить»</b> обрабатывает известные и новые сигналы и помечает файл как обработанный.</li>
</ul>
`)}

${section("backups", "Резервные копии", `
<ul>
  <li><b>«Сохранить базу на диск»</b> — скачать текущую базу устройств.</li>
  <li><b>«Загрузить базу из файла»</b> — заменить базу после просмотра файла.</li>
  <li><b>«Создать копию сейчас»</b> — сохранить текущую базу в список копий.</li>
  <li>Перед загрузкой автоматически создаётся копия; хранятся последние 20.</li>
  <li>Копии можно просматривать, восстанавливать и удалять.</li>
</ul>
`)}

${section("signal-hints", "База ключей", `
<ul>
  <li>Справочник известных сигналов: тип, название, описание, класс, единица, класс состояния, категория.</li>
  <li>Используется при импорте инбокса и подстановке полей в шаблоне.</li>
  <li>Есть поиск и фильтры по типу и категории, счётчик «показано N из M».</li>
  <li>Поле <b>«Доступно из облака»</b> (<code>cloud</code>) — подсказка для шаблона.</li>
  <li>Кнопки: <b>добавить ключ</b>, <b>выгрузить</b>, <b>загрузить из файла</b>, <b>сохранить базу</b>.</li>
  <li>Импорт — с предпросмотром, выбором действия по каждому конфликту и откатом.</li>
</ul>
`)}

${section("examples", "Примеры с разбором", `
<div class="ex">
  <div class="ex-title">Пример 1. Датчик температуры (sensor)</div>
  <p>Что заполняем в шаблоне:</p>
  <pre>type: sensor
signal: term
name_key: term
category: main
device_class: TEMPERATURE
unit: °C
state_class: MEASUREMENT
enabled_by: term-en
cloud: true</pre>
  <div class="ex-result"><b>Результат:</b> сенсор «Температура воздуха». Появится только при <code>term-en ≠ 0</code>. В предпросмотре устройства: иконка термометра, имя из перевода, значение из инбокса с «°C». Если данных нет — «— °C». Если <code>term-en</code> = 0 — скрыт.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 2. Движение (binary_sensor)</div>
  <p>Что заполняем:</p>
  <pre>type: binary_sensor
signal: pir
name_key: pir
category: main
device_class: MOTION
enabled_by: pir-en
cloud: true</pre>
  <div class="ex-result"><b>Результат:</b> строка «Движение» в группе «Сенсоры». Состояние показывается как «Обнаружено / Не обнаружено». При отсутствии <code>pir-en</code> (или 0) — скрыт.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 3. Нажатие кнопки (sensor + импульс binary_sensor)</div>
  <p>Два шаблона на одном сигнале:</p>
  <pre># шаблон 1 — время нажатия
type: sensor
signal: push-w1
name: Последнее нажатие кнопки 1 в
device_class: timestamp
text: true
timestamp: true
utc: 180

# шаблон 2 — импульс
type: binary_sensor
signal: push-w1
name: Нажата кнопка 1
text: true
reset_after: 700</pre>
  <div class="ex-result"><b>Результат:</b> первая сущность показывает время строкой <code>HH:MM:SS</code> с учётом смещения; вторая — «Выключено/Включено» (импульс на 0.7 с при новом значении).</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 4. Реле с инверсией (switch + config)</div>
  <pre># основной шаблон
type: switch
signal: rele1
name_key: rele1
category: main
cloud: true

# шаблон инверсии
type: switch
signal: rele1-inv
name_key: rele1_inv
category: config</pre>
  <p>В основном шаблоне указываем <code>inverted_by: rele1-inv</code>.</p>
  <div class="ex-result"><b>Результат:</b> реле в «Управлении» (переключатель), инверсия — в «Настройках». При <code>rele1-inv = 1</code> состояние переворачивается.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 5. Свет: диммер и режим без диммирования</div>
  <pre>type: light
signal: lamp_a1
name_key: lamp_a1
category: main
brightness_max_key: max-lg-a1
cloud: true</pre>
  <div class="ex-result"><b>Результат:</b> если диммирование включено (<code>reg-dmx-a1 &gt; 0</code>) — ползунок яркости и проценты; если выключено (<code>0</code>) — показывается как переключатель.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 6. Число (number) с диапазоном</div>
  <pre>type: number
signal: hyst
name: Гистерезис
category: config
min: 0
max: 10
step: 0.5</pre>
  <div class="ex-result"><b>Результат:</b> ползунок в «Настройках» с диапазоном 0–10 и шагом 0.5; значение из инбокса подставляется в ползунок.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 7. Выпадающий список (select)</div>
  <pre>type: select
signal: tps1
name_key: switch_type_1
category: config
options:
  - value: 0
    label: Не использовать
  - value: 1
    label: Стандартный
  - value: 2
    label: Проходной</pre>
  <div class="ex-result"><b>Результат:</b> в «Настройках» — выпадающий список; показывается подпись, соответствующая значению из инбокса (или первая, если значения нет).</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 8. Счётчик с value_map</div>
  <pre>type: sensor
signal: btn-c1
name: Нажатие кнопки
value_map:
  "1": 1 нажатие
  "2": 2 нажатия
  "128": Более 4 нажатий</pre>
  <div class="ex-result"><b>Результат:</b> вместо числа показывается подпись («2 нажатия»); если значения нет в карте — число.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 9. Термостат (climate)</div>
  <p>В шаблоне типа climate в блоке <code>features</code> заполняем:</p>
  <pre>target: treg
current: [term, term-sex]
current_names: [Воздух, Пол]
mode_signal: treg-type
mode:
  - { value: 0, hvac: "off", name: Выключено }
  - { value: [1,2], hvac: heat, name: Обогрев }
preset_signal: treg-type
preset:
  - { value: 1, name: Воздух, min_temp: 18, max_temp: 30, temperature_step: 0.5 }
  - { value: 2, name: Пол }
min_temp: 5
max_temp: 40
temperature_step: 1</pre>
  <div class="ex-result"><b>Результат:</b> в предпросмотре — «— °C / — °C» (целевая / текущая), режимы и пресеты; при наличии сигналов значения подставляются.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 10. Штора (cover)</div>
  <pre>type: cover
signal: curtain_ctrl
name: Штора
category: main
device_class: curtain
position_signal: curtain_pos
position_max: 100
tilt_signal: curtain_tilt
tilt_max: 100</pre>
  <div class="ex-result"><b>Результат:</b> в «Управлении» — позиция в процентах (если есть сигнал позиции), наклон в процентах (если есть сигнал наклона).</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 11. Служебный ключ (role: key)</div>
  <pre>type: sensor
signal: term-en
role: key</pre>
  <div class="ex-result"><b>Результат:</b> отдельной сущности нет; на этот сигнал ссылаются другие шаблоны через <code>enabled_by</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 12. Не создавать сущность (disabled)</div>
  <pre>type: sensor
signal: ip
name: IP-адрес
category: diagnostic
disabled: true</pre>
  <div class="ex-result"><b>Результат:</b> сигнал описан в базе, но сущность в HA не создаётся; в предпросмотре устройства строка скрыта.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 13. Импорт устройства с конфликтом</div>
  <p>В файле устройство <code>dinrelay_m4</code>, в базе оно уже есть. В предпросмотре:</p>
  <ul>
    <li>видно, какие сущности добавлены / удалены / изменены по секциям и версиям;</li>
    <li>рядом с устройством — выбор действия: пропустить / заменить / переименовать;</li>
    <li>при «переименовать» ключ станет <code>dinrelay_m4-import</code> (или <code>-import-2</code>).</li>
  </ul>
  <div class="ex-result"><b>Результат:</b> после «Загрузить» — итог (добавлено/заменено/переименовано/пропущено), кнопка «Отменить загрузку» до сохранения базы.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 14. Импорт инбокса: облачный сигнал</div>
  <p>Сигнал <code>rele1</code> пришёл из облака (в файле есть <code>cloud_signals</code>). В предпросмотре:</p>
  <ul>
    <li>рядом с сигналом — бейдж <code>cloud</code>;</li>
    <li>при создании шаблона из инбокса ему ставится <code>cloud: true</code>.</li>
  </ul>
  <div class="ex-result"><b>Результат:</b> новая сущность сразу помечена как доступная из облака; в предпросмотре устройства она не пропадёт при недоступности локального пакета.</div>
</div>

<div class="ex">
  <div class="ex-title">Пример 15. Перенос/копирование сущности в другую версию</div>
  <p>У устройства есть версии <code>base</code> и <code>1.87</code>. У сущности в <code>base</code> в строке выбираем:</p>
  <ul>
    <li>«перенести → версия 1.87» — сущность уйдёт из base в версию;</li>
    <li>«копировать → версия 1.87» — останется в base и появится в версии.</li>
  </ul>
  <div class="ex-result"><b>Результат:</b> при переносе base очищается от этой сущности; при копировании — сущность есть в обеих версиях. Если в целевой версии уже есть сущность с тем же сигналом — появится предупреждение.</div>
</div>
`)}
</div>
`;