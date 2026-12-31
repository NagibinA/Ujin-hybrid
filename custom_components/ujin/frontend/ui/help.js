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

// Оглавление: пары [якорь, заголовок]
const HELP_TOC = [
  ["tabs", "Вкладки редактора"],
  ["templates", "Шаблоны"],
  ["tpl-fields", "Поля шаблона: какие показывать"],
  ["names", "Имя сущности и переводы"],
  ["categories", "Категории сущностей"],
  ["fields", "Поля шаблона и сущности — что и зачем"],
  ["flags", "Галочки и флаги: что произойдёт при включении"],
  ["data-fields", "Поля данных: что меняют"],
  ["tpl-io", "Экспорт и импорт шаблонов"],
  ["examples", "Примеры из базы устройств"],
  ["sections", "Секции и версии"],
  ["modules", "Модули"],
  ["inbox", "Данные для обработки (импорт инбокса)"],
  ["backups", "Резервные копии"],
  ["signal-hints", "База ключей"],
  ["notifications", "Уведомления о неизвестных устройствах"],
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

function section(id, title, bodyHtml, open = true) {
  return `
    <details class="help-section" id="help-${id}" ${open ? "open" : ""}>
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
  <li><b>Устройства</b> — список устройств базы; у каждого: имя, модель, фото, модули, секции base/versions, кнопки «добавить сущность», «открыть», «удалить».</li>
  <li><b>Шаблоны</b> — общие описания сущностей (сигнал → тип/класс/единица/иконка). Один шаблон можно использовать в нескольких устройствах.</li>
  <li><b>Модули</b> — таблица кодов <code>m</code> (из <code>ext_mod</code>) → модель устройства.</li>
  <li><b>База ключей</b> — справочник известных сигналов: тип, название, описание, device_class, unit и т.п. Используется при импорте и автоподстановке в форме шаблона.</li>
  <li><b>Данные для обработки</b> — файлы инбокса (<code>config/ujin_inbox/*.json</code>): просмотр, предпросмотр импорта, перенос сигналов, загрузка/удаление файлов.</li>
  <li><b>Резервные копии</b> — сохранение базы устройств на диск, загрузка из файла с просмотром, список автоматических копий, восстановление и удаление.</li>
  <li><b>Справка</b> — этот документ.</li>
</ul>
`)}

${section("templates", "Шаблоны", `
<p>Шаблон описывает сущность: <code>type</code>, <code>signal</code>, <code>name</code>/<code>name_key</code>,
<code>category</code>, <code>icon</code>, <code>device_class</code>, <code>unit</code>, <code>state_class</code>.
Шаблон можно использовать в нескольких устройствах — правка шаблона меняет все.</p>
`)}

${section("tpl-fields", "Поля шаблона: какие показывать", `
<ul>
  <li>По умолчанию форма шаблона показывает только поля, релевантные выбранному <code>type</code>
    (из карты «поля по типам»): у <code>sensor</code> нет <code>brightness_max_key</code>,
    у <code>binary_sensor</code> есть <code>reset_after</code>, у <code>light</code> — <code>brightness_max_key</code>,
    у <code>valve</code> — <code>alarm_key</code>, у <code>number</code> — <code>min/max/step</code>,
    у <code>select</code> — <code>options</code>, у <code>climate</code> — <code>features</code>,
    у <code>cover</code> — <code>position_signal/position_max/tilt_signal/tilt_max</code>.</li>
  <li>Чипы со списком полей по умолчанию скрыты. Кнопка <b>«показать все поля»</b> раскрывает полный список
    (все поля) — можно отмечать/снимать любые; кнопка меняется на <b>«скрыть остальные поля»</b>.</li>
  <li>После скрытия чипов, если среди активных остались поля вне набора текущего типа,
    под кнопками появляется предупреждение <b>«Включены нестандартные поля: …»</b> — чтобы они не потерялись.</li>
  <li>Кнопка <b>«сбросить к типу»</b> удаляет индивидуальный набор полей — шаблон снова показывает набор по типу.</li>
</ul>
`)}

${section("names", "Имя сущности и переводы", `
<ul>
  <li>Если задан <code>name</code> — используется он.</li>
  <li>Если <code>name</code> пуст, а <code>name_key</code> задан — берётся перевод из <code>strings.json</code>/<code>ru.json</code>.</li>
  <li>Если оба пусты — HA покажет имя устройства (при <code>has_entity_name = true</code>).</li>
</ul>
<p>В шаблоне два поля перевода по <code>name_key</code>:</p>
<ul>
  <li><b>Перевод (ru)</b> — пишется в <code>translations/ru.json</code>;</li>
  <li><b>English translation</b> — пишется в <code>strings.json</code> (эталонный английский).</li>
</ul>
<p>Оба читаются при открытии шаблона. Редактор никогда не пишет русский текст в <code>strings.json</code> — файлы разделены:
API <code>/api/ujin/translations?lang=ru|en</code> (по умолчанию <code>ru</code>).</p>
`)}

${section("categories", "Категории сущностей", `
<ul>
  <li><code>main</code> — обычная сущность, видна на карточке устройства по умолчанию. Пример: <code>TERM</code>, <code>RELE1</code>.</li>
  <li><code>config</code> — настройка: попадает в раздел «Конфигурация» на карточке устройства в HA.
    Примеры: <code>RELE1_INV</code> (инверсия реле), <code>KID_BL</code> (блокировка), <code>HYST</code> (гистерезис термостата).
    Для сенсоров (<code>type: sensor</code>) недоступна — в списках категорий редактора её нет,
    а у существующих сенсоров с <code>config</code> есть кнопка сброса в <code>main</code>.</li>
  <li><code>diagnostic</code> — диагностика. Для сенсоров разрешена.
    Примеры: <code>RSSI</code> (уровень сигнала), <code>BRD_TERM</code> (температура платы), <code>LD_BRK</code> (число датчиков протечки).</li>
</ul>
`)}

${section("fields", "Поля шаблона и сущности — что и зачем", `
<p><b>Основное</b></p>
<ul>
  <li><code>type</code> — платформа HA: <code>sensor</code>, <code>binary_sensor</code>, <code>switch</code>, <code>light</code>, <code>valve</code>, <code>climate</code>, <code>button</code>, <code>select</code>, <code>number</code>, <code>cover</code>.</li>
  <li><code>signal</code> — ключ сигнала в пакете устройства (<code>term</code>, <code>hum</code>, <code>rele1</code>, <code>push-w1</code>); вложенный ключ пишется через точку: <code>z-data.model</code> в шаблоне <code>Z_MODEL</code>.</li>
  <li><code>name</code> — человекочитаемое имя; если пусто — используется перевод по <code>name_key</code>.</li>
  <li><code>name_key</code> — ключ перевода; подставляется, если <code>name</code> пуст (например, <code>name_key: "term"</code> → «Температура воздуха»).</li>
  <li><code>role: key</code> — служебный ключ (не создаёт отдельную сущность, используется для связки, например, <code>enabled_by</code>/<code>inverted_by</code>).</li>
  <li><code>category</code> — <code>main</code> (обычная), <code>config</code> (настройка), <code>diagnostic</code> (диагностика).</li>
  <li><code>icon</code> — <code>mdi:...</code> или кастомная (<code>phu:button</code> в <code>PUSH_TIME</code>, <code>bianca:extra-water</code> в <code>WET_CLEAN</code>).</li>
</ul>

<p><b>Данные</b></p>
<ul>
  <li><code>device_class</code> — класс устройства HA. В базе пишется капсом (<code>TEMPERATURE</code>, <code>HUMIDITY</code>, <code>SIGNAL_STRENGTH</code>, <code>BATTERY</code>, <code>MOISTURE</code>, <code>MOTION</code>, <code>WINDOW</code>, <code>OPENING</code>, <code>PROBLEM</code>) — приводится к нижнему регистру HA.</li>
  <li><code>unit</code> — единица измерения (<code>°C</code>, <code>%</code>, <code>dBm</code>, <code>ppm</code>, <code>ppb</code>, <code>Pa</code>, <code>lx</code>, <code>dB</code>, <code>W</code>, <code>A</code>, <code>V</code>).</li>
  <li><code>state_class</code> — <code>MEASUREMENT</code> (текущее значение: температура, RSSI, яркость), <code>TOTAL</code>/<code>TOTAL_INCREASING</code> (счётчики: энергия, вода).</li>
  <li><code>value_map</code> — словарь «значение → подпись». Пример <code>SYS_MODE</code>: 0 → «Антизамерзание», 1 → «Автоматический», 2 → «Ручной». Пример <code>BTN_C1</code>: 1 → «1 нажатие», …, 128 → «Более 4 нажатий».</li>
  <li><code>options</code> — варианты для <code>select</code>. Пример <code>TPS1</code>: 0 — «Не использовать», 1 — «Стандартный», 2 — «Проходной», 3 — «Без фиксации замыкающий», 4 — «Без фиксации размыкающий». Пример <code>LEDSTAT_ON</code>: числовые коды цвета (4294967295 → «Белый», 4294901760 → «Красный», 4278190080 → «Выключен»).</li>
  <li><code>features</code> — для <code>climate</code>: target/current/mode/preset, а также лимиты (<code>min_temp</code>, <code>max_temp</code>, <code>temperature_step</code>, <code>*_signal</code>) и обратная связь <code>action_signal</code>/<code>action_on</code>/<code>action_off</code> (см. <code>THERMOSTAT</code> и <code>climate.py</code>).</li>
  <li><code>min</code>/<code>max</code>/<code>step</code> — диапазон для <code>number</code>. Примеры: <code>HYST</code> 0–10 шаг 0.5; <code>LED_BRIGHT</code> 0–50; <code>BR_LCD</code> 0–100; <code>COFF_TERM</code> от −50 до 50 (коррекция температуры может быть отрицательной); <code>PIR_SEN</code> 0–100 (чувствительность PIR).</li>
  <li><code>position_signal</code>, <code>position_max</code>, <code>tilt_signal</code>, <code>tilt_max</code> — для <code>cover</code>: сигнал позиции и её максимум, сигнал наклона и его максимум.</li>
</ul>
`)}

${section("flags", "Галочки и флаги: что произойдёт при включении", `
<p><b>Текст (<code>text</code>)</b></p>
<ul>
  <li>Выключено: значение обрабатывается «умно» — числа остаются числами, время превращается в дату/время, значения по <code>value_map</code> получают подписи.</li>
  <li>Включено: в сенсор кладётся строка ровно как в пакете, без преобразований.</li>
  <li>Пример <code>Z_MODEL</code>: сенсор-строка покажет модель ZigBee-модуля как в пакете. Без <code>text</code> строка бы «сломала» числовую статистику.</li>
  <li>Пример <code>LD_BRK</code>: «Датчиков протечки» — строка как есть.</li>
</ul>

<p><b>Время (<code>timestamp</code>)</b></p>
<ul>
  <li>Выключено: unix-секунды показываются как число.</li>
  <li>Включено (или <code>device_class: timestamp</code>): HA-нативный <code>datetime</code> — время переводится в локальную зону.</li>
  <li>Пример <code>PIR_TIME</code>: время последнего срабатывания датчика движения.</li>
  <li>Пример <code>IN1T</code>/<code>IN2T</code>: когда в последний раз сработал вход 1/2.</li>
</ul>

<p><b>Текст + время</b></p>
<ul>
  <li>Обе галочки: время выводится строкой <code>HH:MM:SS</code> вместо <code>datetime</code>. Удобно, когда важно именно время события.</li>
  <li>Пример <code>PUSH_TIME</code>: строка вида <code>09:09:00</code> с учётом смещения устройства (<code>utc: 180</code>).</li>
</ul>

<p><b>Смещение UTC (<code>utc</code>)</b></p>
<ul>
  <li>Без поля: время из пакета трактуется как UTC и переводится в зону HA (<code>astimezone()</code>).</li>
  <li>С числом: из времени вычитается указанное количество минут — устройство уже добавило смещение к своим часам. <code>180</code> = UTC+3 (как в <code>PUSH_TIME</code>).</li>
  <li>С ключом: смещение берётся из сигнала <code>time-utc</code> — у каждого устройства своё (как в <code>PUSH_TIME1</code>/<code>PUSH_TIME2</code>/<code>PUSH_W2</code>).</li>
  <li>Если сменить часовой пояс контроллера, при <code>"utc": "time-utc"</code> правки шаблона не потребуются.</li>
</ul>

<p><b>Импульс (<code>reset_after</code>)</b> — только для <code>binary_sensor</code>.
Типичное применение: сигнал содержит <b>время сработки</b> (метку последнего события), и вместо
того чтобы выводить это время, мы делаем из него бинарный сенсор-событие.</p>
<ul>
  <li>Выключено: сенсор работает как обычный бинарный — держит <code>on</code>/<code>off</code> по значениям сигнала, пока не придёт закрывающий пакет.</li>
  <li>Включено: <b>любое</b> приходящее значение сигнала (обычно новая метка времени сработки) переводит сенсор в <code>on</code>, и через указанное число миллисекунд он сам возвращается в <code>off</code>. Закрывающего пакета не требуется; новое событие перезапускает таймер. Проще говоря: «была сработка — сенсор горит заданный промежуток — погас».</li>
  <li>Пример <code>PUSH_TIME1</code>: пакет с новой меткой <code>push-w1</code> = «кнопку нажали»: сенсор горит <code>on</code> 0.7 с и гаснет сам.</li>
  <li>Пример <code>PUSH_TIME2</code>: то же для <code>push-w2</code> — «Нажата кнопка 2».</li>
  <li>Один сигнал — две сущности: <code>push-w1</code> обслуживает и сенсор времени <code>PUSH_TIME</code> (когда нажимали), и бинарник-импульс <code>PUSH_TIME1</code> (событие нажатия). Так и задумано: «сенсор времени и бинарник-импульс — разные сущности, один signal двумя шаблонами в разных секциях».</li>
</ul>

<p><b>Облако (<code>cloud</code>)</b></p>
<ul>
  <li>Актуально только в режиме «локально-облачный». Режим зависит от настройки интеграции:
    при первичной настройке пропущена регистрация в облаке — режим локальный,
    облако не используется вовсе и флаг ни на что не влияет;
    переключиться в гибрид можно через меню интеграции → «Перенастроить».</li>
  <li>Выключено (в гибридном режиме): сущность питается только от локального UDP-пакета. Локальный режим недоступен — сущность жива в реестре, но переходит в «недоступна», пока пакеты не возобновятся. Примеры: <code>PIR_NO_CLOUD</code>, <code>IN1_SIMPLE</code>.</li>
  <li>Включено (в гибридном режиме): если локальный режим недоступен, сущность остаётся <b>доступной</b> — состояние приходит из облака. Примеры: <code>TERM</code>, <code>HUM</code>, <code>LUX</code>, <code>CO2</code>, <code>RELE1</code>, <code>LAMP_A1</code>, <code>LEAK_VALVE</code> — показания и управление продолжают работать и без локальной сети.</li>
  <li>Для чисто локальных диагностических сенсоров (<code>RSSI</code>, <code>BRD_TERM</code>, <code>LQI</code>) <code>cloud</code> не нужен: их смысл — именно локальное качество связи.</li>
</ul>

<p><b>Не создавать сущность (<code>disabled</code>)</b></p>
<ul>
  <li>Выключено: сущность создаётся штатно.</li>
  <li>Включено: сигнал описан в базе (тип, device_class, unit, name_key, …), но сущность в HA не создаётся. Удобно, когда сигнал в пакете есть, но показывать его в HA не нужно — при этом он остаётся в базе и его можно включить позже одним чекбоксом.</li>
  <li>Работает и в шаблоне (<code>_templates[KEY].disabled</code>), и в inline-объекте сущности в секции устройства — флаг читается из обоих мест.</li>
  <li>В списке шаблонов и сущностей помечается бейджем <code>disabled</code>.</li>
  <li>Пример: у диммера служебные <code>ip</code>, <code>ver</code>, <code>ble-mac</code> и инженерные настройки можно описать в базе, но пометить <code>disabled</code> — сущности не появятся, а сигналы останутся задокументированы.</li>
  <li>Раньше для этого была отдельная секция <code>unclear</code> — теперь её нет: неподтверждённые сигналы просто не добавляются в базу (остаются в инбоксе), а ненужные сущности помечаются <code>disabled</code>.</li>
</ul>

<p><b>Роль: ключ (<code>role</code>)</b></p>
<ul>
  <li>Выключено (<code>entity</code>): сущность создаётся в HA.</li>
  <li>Включено (<code>key</code>): отдельной сущности в HA нет — сигнал используется как служебный флаг для других сущностей.</li>
  <li>Пример: <code>term-en</code> — флаг «есть датчик температуры», на который ссылаются <code>TERM</code> и <code>HUM</code> через <code>enabled_by</code>. Аналогично <code>sex-en</code>, <code>lux-en</code>, <code>qua-en</code>, <code>pir-en</code>, <code>mic-en</code>.</li>
</ul>

<p><b>Включается по (<code>enabled_by</code>)</b></p>
<ul>
  <li>Пусто: сущность существует всегда.</li>
  <li>Указан ключ: сущность создаётся, только если сигнал-условие не равен нулю. Пример: датчик есть в устройстве только при подключённом зонде/модуле.</li>
  <li>Пример <code>TERM</code>: пока <code>term-en = 0</code>, сенсоров температуры и влажности в HA нет; пришла единица — появились. У <code>TERM_NO_ENABLE</code>/<code>HUM_NO_ENABLE</code> (диммер <code>sdimmer_m32</code>) условия нет — сущности существуют всегда, даже если датчик физически отсутствует.</li>
  <li>Аналогично: <code>TERM_SEX</code> по <code>sex-en</code> (выносной датчик пола), <code>LUX</code> по <code>lux-en</code>, <code>CO2</code>/<code>TVOC</code>/<code>AIR_PRESSURE</code>/<code>AIR_IAQ</code> по <code>qua-en</code>, <code>PIR</code> по <code>pir-en</code>, <code>NOISE_DB_MIC</code> по <code>mic-en</code>.</li>
</ul>

<p><b>Инвертируется по (<code>inverted_by</code>)</b></p>
<ul>
  <li>Пусто: состояние идёт как в пакете. Пример: <code>IN1_SIMPLE</code> у <code>int_switch_m4</code> — без инверсии.</li>
  <li>Указан ключ: <code>on/off</code> переворачивается, когда сигнал-инвертор равен единице. Для входов с нормальнозамкнутым контактом и реле с инверсией.</li>
  <li>Пример <code>IN1</code>: при <code>in1-inv = 1</code> пакетное <code>in1 = 0</code> покажется как <code>on</code>. Сам инвертор — это <code>switch</code> категории <code>config</code> (шаблон <code>IN1_INV</code>), им и переключают режим.</li>
  <li>То же у реле: <code>RELE1</code> + <code>RELE1_INV</code>, <code>RELE2</code> + <code>RELE2_INV</code> (доступны в версии 1.87 <code>dinrelay_m4</code>).</li>
</ul>

<p><b>Ключ макс. яркости (<code>brightness_max_key</code>)</b> — для <code>light</code></p>
<ul>
  <li>Пусто: яркость 0–255 напрямую.</li>
  <li>Указан ключ: реальная яркость масштабируется от максимума, который устройство сообщает отдельным сигналом.</li>
  <li>Пример <code>LAMP_A1</code>: если <code>max-lg-a1 = 128</code>, слайдер 0–255 отобразится в 0–128 устройства. У <code>LAMP_A2</code> — своя граница <code>max-lg-a2</code>.</li>
  <li>RGBWW-вариант: шаблон <code>LAMP_A1_RGBWW</code> на том же <code>lamp_a1</code> добавляет <code>color_mode: "RGBWW"</code> и отдельные каналы <code>r/g/b/w1/w2</code>.</li>
</ul>

<p><b>Ключ тревоги (<code>alarm_key</code>)</b> — для <code>valve</code></p>
<ul>
  <li>Пусто: кран управляется, о тревоге сущность не знает.</li>
  <li>Указан ключ: признак тревоги попадает в атрибуты сущности — видно в HA без дополнительного сенсора.</li>
  <li>Пример <code>LEAK_VALVE</code>: управление краном протечки; инверсия привода и тревога (сигнал <code>alarm</code>, он же шаблон <code>LEAK_ALARM</code> — отдельный бинарник «Тревога протечки») в одной связке.</li>
</ul>
`)}

${section("data-fields", "Поля данных: что меняют", `
<ul>
  <li><code>device_class</code> — задаёт иконку, единицы и формат отображения. <code>TEMPERATURE</code> покажет °C, <code>SIGNAL_STRENGTH</code> — dBm, <code>BATTERY</code> — %, <code>CO2</code> — ppm. Пусто — сущность без класса, HA показывает сырое значение (как <code>TREG_ERR</code>, <code>AIR_IAQ</code>).</li>
  <li><code>unit</code> — единица измерения. У <code>LQI</code> пустая — качество связи показывается без единицы.</li>
  <li><code>state_class</code> — без него HA не строит долгосрочную статистику. <code>MEASUREMENT</code> — у всех текущих показаний; <code>TOTAL</code>/<code>TOTAL_INCREASING</code> — у счётчиков (энергия, вода).</li>
  <li><code>value_map</code> — числовые коды превращаются в подписи. Пример <code>SYS_MODE</code> выше; <code>BTN_C1</code> превращает счётчик нажатий в понятное «2 нажатия».</li>
  <li><code>options</code> — только для <code>select</code>: список значений в выпадающем меню. <code>LEDSTAT_ON</code>/<code>LEDSTAT_OFF</code> — цвет индикатора при включении/выключении, <code>RING_SENSE</code> — громкость зуммера (1 — высокая, 2 — средняя, 7 — низкая; в <code>RING_SENSE_ALT</code> низкая = 3 — значения у моделей различаются).</li>
  <li><code>min</code>/<code>max</code>/<code>step</code> — только для <code>number</code>: ползунок ограничен диапазоном. Без них HA берёт значения по умолчанию платформы.</li>
</ul>
`)}

${section("tpl-io", "Экспорт и импорт шаблонов", `
<p>В шапке блока «Шаблоны» рядом с «создать шаблон» есть кнопки <b>«экспорт»</b> и <b>«импорт»</b>. Обмен касается только шаблонов (<code>_templates</code>), устройства и их версии не затрагиваются — для них есть резервные копии.</p>
<ul>
  <li><b>Экспорт</b>: диалог с выбором «Все шаблоны» или «Только выбранные» (чекбоксы, «выбрать все» / «снять выделение»). Файл формата
    <code>{"ujin_templates": 1, "exported_at": "...", "templates": {...}}</code>, имя <code>ujin-templates-YYYY-MM-DD.json</code>
    (для подмножества — <code>...-part.json</code>). Экспорт не изменяет базу.</li>
  <li><b>Импорт</b>: выбор JSON-файла (до 5 МБ), проверка формата (<code>ujin_templates</code>), валидация записей (ключ, <code>type</code> в <code>TYPES</code> и <code>TYPE_TO_DOMAIN</code>,
    <code>features</code> — объект или массив, <code>value_map</code> — объект, <code>options</code> — массив объектов), предпросмотр с бейджами
    «новый» / «заменит» / «→ переименование» / «пропуск» / «невалиден».</li>
  <li>Стратегия для конфликтов по ключу: <b>Пропустить</b> (по умолчанию), <b>Заменить</b>, <b>Переименовать</b> (суффикс <code>-import</code>, затем <code>-import-2</code>, …).</li>
  <li>После применения — итог (добавлено/заменено/переименовано/пропущено/невалидных) и кнопка <b>«Отменить импорт»</b> (возвращает <code>_templates</code> к снимку до импорта, пока манифест не сохранён/не перезагружен).</li>
  <li>Неизвестные поля записи не ошибка — сохраняются как есть (совместимость). Сигналы не валидируются: шаблон можно импортировать до появления устройства с таким сигналом.</li>
</ul>
`)}

${section("examples", "Примеры из базы устройств", `
<div class="ex">
  <div class="ex-title">Температура воздуха</div>
  <pre>{
  "type": "sensor",
  "signal": "term",
  "name_key": "term",
  "category": "main",
  "device_class": "TEMPERATURE",
  "unit": "°C",
  "state_class": "MEASUREMENT",
  "enabled_by": "term-en",
  "cloud": true
}</pre>
  <div class="ex-result">Результат: сенсор «Температура воздуха» с историей; создаётся только при <code>term-en != 0</code>; при недоступности локального пакета питается из облака.</div>
</div>

<div class="ex">
  <div class="ex-title">Влажность</div>
  <pre>{
  "type": "sensor",
  "signal": "hum",
  "name_key": "hum",
  "category": "main",
  "device_class": "HUMIDITY",
  "unit": "%",
  "state_class": "MEASUREMENT",
  "enabled_by": "term-en",
  "cloud": true
}</pre>
  <div class="ex-result">Результат: сенсор влажности, та же логика включения, что у температуры.</div>
</div>

<div class="ex">
  <div class="ex-title">Уровень сигнала (диагностика)</div>
  <pre>{
  "type": "sensor",
  "signal": "rssi",
  "name_key": "sensor_rssi",
  "category": "diagnostic",
  "device_class": "SIGNAL_STRENGTH",
  "unit": "dBm",
  "state_class": "MEASUREMENT"
}</pre>
  <div class="ex-result">Результат: RSSI в разделе «Диагностика» с историей изменений.</div>
</div>

<div class="ex">
  <div class="ex-title">Качество связи ZigBee</div>
  <pre>{
  "type": "sensor",
  "signal": "lqi",
  "name_key": "lqi",
  "category": "diagnostic",
  "icon": "mdi:signal-variant",
  "unit": "",
  "state_class": "MEASUREMENT"
}</pre>
  <div class="ex-result">Результат: LQI без единицы измерения, в диагностике.</div>
</div>

<div class="ex">
  <div class="ex-title">Батарея (ZigBee-датчики)</div>
  <pre>{
  "type": "sensor",
  "signal": "bat-level",
  "name": "Уровень батареи",
  "category": "diagnostic",
  "device_class": "BATTERY",
  "unit": "%"
}</pre>
  <div class="ex-result">Результат: уровень батареи у <code>zgb_ts0202</code> и термоголовок.</div>
</div>

<div class="ex">
  <div class="ex-title">Текстовый сенсор из вложенного сигнала</div>
  <pre>{
  "type": "sensor",
  "signal": "z-data.model",
  "name": "model",
  "category": "diagnostic",
  "text": true,
  "icon": "mdi:devices"
}</pre>
  <div class="ex-result">Результат: модель ZigBee-модуля строкой (у <code>zgb_unknown</code> вместе с <code>Z_MFR</code> и <code>Z_IEEE</code>).</div>
</div>

<div class="ex">
  <div class="ex-title">Нажатия кнопки (счётчик с подписями)</div>
  <pre>{
  "type": "sensor",
  "signal": "btn-c1",
  "name": "Нажатие кнопки",
  "icon": "mdi:gesture-tap-button",
  "value_map": {
    "1": "1 нажатие",
    "2": "2 нажатия",
    "3": "3 нажатия",
    "4": "4 нажатия",
    "128": "Более 4 нажатий"
  }
}</pre>
  <div class="ex-result">Результат: вместо числа — «2 нажатия»; значение 128 означает серию.</div>
</div>

<div class="ex">
  <div class="ex-title">Режим работы (value_map)</div>
  <pre>{
  "type": "sensor",
  "signal": "sys_mode",
  "name": "Режим работы",
  "icon": "mdi:cog",
  "value_map": {
    "0": "Антизамерзание",
    "1": "Автоматический",
    "2": "Ручной"
  }
}</pre>
  <div class="ex-result">Результат: у термоголовки <code>zgb_gs361a_h04</code> виден текущий режим словом.</div>
</div>

<div class="ex">
  <div class="ex-title">Сенсор времени и бинарник-импульс на одном сигнале</div>
  <pre>{
  "type": "sensor",
  "signal": "push-w1",
  "name": "Последнее нажатие кнопки 1 в",
  "device_class": "timestamp",
  "text": true,
  "timestamp": true,
  "utc": 180,
  "icon": "phu:button"
}

{
  "type": "binary_sensor",
  "signal": "push-w1",
  "name": "Нажата кнопка 1",
  "utc": "time-utc",
  "text": true,
  "reset_after": 700
}</pre>
  <div class="ex-result">Результат: первая сущность — строка <code>HH:MM:SS</code> (когда нажимали), вторая — импульс «нажата кнопка»: <code>on</code> на 0.7 с при каждом новом значении, сброс без закрывающего пакета.</div>
</div>

<div class="ex">
  <div class="ex-title">Движение из метки времени</div>
  <pre>{
  "type": "sensor",
  "signal": "pir-time",
  "name": "Время движения",
  "category": "diagnostic",
  "text": true,
  "timestamp": true
}</pre>
  <div class="ex-result">Результат: время последнего срабатывания датчика движения (шаблон <code>PIR_TIME</code> у <code>sdimmer_m32</code>). Сам факт движения — отдельный бинарник <code>PIR</code> на сигнале <code>pir</code> с <code>device_class: MOTION</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Реле с инверсией (config)</div>
  <pre>{
  "type": "switch",
  "signal": "rele1",
  "name_key": "rele1",
  "category": "main",
  "icon": "mdi:electric-switch",
  "cloud": true
}

{
  "type": "switch",
  "signal": "rele1-inv",
  "name_key": "rele1_inv",
  "category": "config",
  "icon": "mdi:tune-vertical"
}</pre>
  <div class="ex-result">Результат: основное реле в <code>main</code>, переключатель инверсии — в «Конфигурации»; состояние реле переворачивается при <code>rele1-inv = 1</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Диммер</div>
  <pre>{
  "type": "light",
  "signal": "lamp_a1",
  "name_key": "lamp_a1",
  "category": "main",
  "brightness_max_key": "max-lg-a1",
  "cloud": true
}</pre>
  <div class="ex-result">Результат: яркость масштабируется от <code>max-lg-a1</code>; RGBWW-вариант — <code>LAMP_A1_RGBWW</code> с каналами <code>r/g/b/w1/w2</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Кран протечки с тревогой</div>
  <pre>{
  "type": "valve",
  "signal": "rele-w",
  "name_key": "leak_valve",
  "icon": "mdi:water-pump",
  "alarm_key": "alarm",
  "inverted_by": "rele-w-inv",
  "cloud": true
}</pre>
  <div class="ex-result">Результат: управление краном + тревога в атрибутах; отдельно <code>LEAK_ALARM</code> — бинарник «Тревога протечки» на том же <code>alarm</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Настройки (config)</div>
  <pre>{
  "type": "number",
  "signal": "hyst",
  "name": "Гистерезис",
  "category": "config",
  "min": 0,
  "max": 10,
  "step": 0.5
}

{
  "type": "select",
  "signal": "tps1",
  "name_key": "switch_type_1",
  "category": "config",
  "options": [
    { "value": 0, "label": "Не использовать" },
    { "value": 1, "label": "Стандартный" },
    { "value": 2, "label": "Проходной" },
    { "value": 3, "label": "Без фиксации замыкающий" },
    { "value": 4, "label": "Без фиксации размыкающий" }
  ]
}

{
  "type": "button",
  "signal": "reset",
  "icon": "mdi:lock-reset",
  "name": "Перезагрузка",
  "category": "config"
}</pre>
  <div class="ex-result">Результат: гистерезис термостата ползунком с шагом 0.5 °C; тип кнопки — выпадающим меню; перезагрузка — кнопкой.</div>
</div>

<div class="ex">
  <div class="ex-title">Термостат (climate)</div>
  <pre>{
  "type": "climate",
  "signal": "treg",
  "name": "Термостат",
  "category": "main",
  "cloud": true,
  "features": {
    "target": "treg",
    "current": [ "term", "term-sex" ],
    "current_names": [ "Воздух", "Пол" ],
    "mode_signal": "treg-type",
    "mode": [
      { "value": 0,     "hvac": "off",  "name": "Выключено" },
      { "value": [1,2], "hvac": "heat", "name": "Обогрев" }
    ],
    "preset_signal": "treg-type",
    "preset": [
      { "value": 1, "name": "Воздух", "min_temp": 18, "max_temp": 30, "temperature_step": 0.5 },
      { "value": 2, "name": "Пол" }
    ],
    "min_temp": 5,
    "max_temp": 40,
    "temperature_step": 1,
    "min_temp_signal": "tmn2",
    "max_temp_signal": "tmxs2",
    "temperature_step_signal": "tstep",
    "action_signal": "rele-t",
    "action_on": "heating",
    "action_off": "idle"
  }
}</pre>
  <div class="ex-result">Результат: карточка климата: целевая температура по <code>treg</code>, текущая — воздух или пол (выбор датчика через пресеты по <code>treg-type</code>), режимы «Выключено/Обогрев». Лимиты температуры можно задать статически (<code>min_temp</code>/<code>max_temp</code>/<code>temperature_step</code>), по сигналам (<code>*_signal</code>) или для каждого пресета отдельно; <code>action_signal</code> (при наличии) даёт обратную связь для <code>hvac_action</code>, иначе действие оценивается по разнице текущей и целевой температуры.</div>
</div>

<div class="ex">
  <div class="ex-title">Служебный ключ</div>
  <pre>{
  "type": "sensor",
  "signal": "term-en",
  "role": "key"
}</pre>
  <div class="ex-result">Результат: сам по себе <code>term-en</code> в HA не виден; на него ссылаются <code>TERM</code> и <code>HUM</code> через <code>enabled_by</code>.</div>
</div>

<div class="ex">
  <div class="ex-title">Сопряжение ZigBee и сброс</div>
  <pre>{
  "type": "button",
  "signal": "z-join",
  "name": "Включить сопряжение с ZigBee",
  "icon": "mdi:zigbee",
  "category": "config",
  "text": false
}

{
  "type": "button",
  "signal": "show-you",
  "name_key": "show_you",
  "category": "config",
  "icon": "mdi:alarm-light"
}</pre>
  <div class="ex-result">Результат: кнопка сопряжения у диммеров (версия 2.8.2) и кнопка «подать сигнал» (<code>SHOW_YOU</code>).</div>
</div>
`)}

${section("sections", "Секции и версии", `
<ul>
  <li><code>base</code> — общая часть; <code>versions[ver]</code> — дельта над base.</li>
  <li>Сущность совпадает по <code>signal</code>; поля переопределяются; новая сущность добавляется.</li>
  <li>Пустой список в версии = секция наследуется из base.</li>
  <li>Пример: у <code>dinrelay_m4</code> в base — <code>RELE1</code>/<code>RELE2</code> и входы <code>IN1</code>/<code>IN2</code>, а в версии <code>1.87</code> добавляются инверсии, <code>LKW_FLAG</code> (память при потере питания), диагностические сенсоры <code>IN1T</code>/<code>IN2T</code>/<code>IMP1</code> и кнопка <code>RESET</code>. У <code>ujin_zdm_m1</code> версия <code>2.8.2</code> добавляет <code>BPS</code>, <code>KID_BL</code> и <code>SHOW_YOU</code>.</li>
  <li>Пустые секции (пустые списки) автоматически удаляются при каждом сохранении базы — для сборки
    «секция есть и пуста» и «секции нет» равнозначны, поэтому чистка на работу не влияет.
    Чистятся все секции, включая <code>covers</code> и устаревшую <code>unclear</code>.</li>
</ul>
`)}

${section("modules", "Модули", `
<p><code>_modules</code> сопоставляет код <code>m</code> из <code>ext_mod</code> с моделью устройства:
в базе — <code>112 → sensor_rf</code> (датчик протечки), <code>1593 → zgb_wxkg01lm</code> (беспроводная кнопка),
<code>1627 → zgb_gs361a_h04</code> и <code>1810 → zgb_thermostat_h368</code> (термоголовки), <code>1630 → zgb_ts0202</code> (датчик движения),
<code>10018 → zgb_rr400zb</code> (ZigBee-реле). Модель не найдена — модуль помечается <code>unknown</code>,
сущности для него не создаются, сигнал накапливается в инбоксе, а в HA создаётся уведомление.</p>
`)}

${section("inbox", "Данные для обработки (импорт инбокса)", `
<ul>
  <li>Файлы лежат в <code>config/ujin_inbox/{serial}.json</code>; внутри <code>serial</code>, <code>model</code>, <code>m</code>, <code>controller</code>, <code>controller_model</code>, <code>data</code>, <code>first_seen</code>/<code>last_seen</code>, <code>imported</code>.</li>
  <li>«Импортировать» — разбор файла и предпросмотр: известные сигналы, новые шаблоны, неописанные сигналы.</li>
  <li>Если устройство не найдено ни по ключу, ни по модели, ни по коду <code>m</code> — в предпросмотре появляется форма нового устройства: поля <code>device_name</code> и <code>model</code> (заполнены из файла, можно править). Устройство создаётся только при явном действии — «перенести» или «Применить».</li>
  <li>Если у файла есть код <code>m</code> (дочернее устройство контроллера), модель подставляется автоматически (<code>ujin-module-m&lt;m&gt;</code>), имя — «Дочерний модуль m&lt;m&gt;»; код регистрируется в <code>_modules</code> при сохранении.</li>
  <li>Если код <code>m</code> уже привязан к другому устройству, при перепривязке будет подтверждение — молча привязка не меняется.</li>
  <li>В предпросмотре можно выбрать существующее устройство вместо создания нового (перенаправить импорт), секцию/версию для новых сигналов, описание для базы.</li>
  <li>Для неописанных сигналов: выбрать тип/секцию/версию, при необходимости отметить «не создавать сущность» (тогда шаблон создаётся с <code>disabled: true</code>) и нажать <b>«перенести»</b> — сигнал сразу добавляется в выбранное устройство (шаблон создаётся, база сохраняется), остальные неописанные не трогаются. Повторное «перенести» того же сигнала дубль шаблона не создаёт — подхватывается уже существующий.</li>
  <li>«Применить» обрабатывает известные/новые сигналы и помечает файл <code>imported: true</code>; неперенесённые неописанные не добавляются.</li>
  <li>Новые ключи автоматически попадают в базу ключей (если их там не было).</li>
</ul>
`)}

${section("backups", "Резервные копии", `
<ul>
  <li>В шапке вкладки — две кнопки: <b>«Сохранить базу на диск»</b> скачивает текущую базу под исходным
    именем <code>ujin_device_manifest.json</code> (её можно хранить, править руками и подложить обратно),
    <b>«Загрузить базу из файла»</b> заменяет текущую базу из файла.</li>
  <li>Перед каждой загрузкой автоматически создаётся копия текущей базы с датой и временем в
    подпапке <code>custom_components/ujin/backups/</code>; хранятся последние 20 копий, старые удаляются
    при создании новой. Если копию создать не удалось, загрузка отменяется — прежняя база не теряется.</li>
  <li><b>«Создать копию сейчас»</b> — сохранить текущую базу в <code>backups/</code> вручную (без загрузки).</li>
  <li>«Загрузить базу из файла» и «Просмотр» у копий сначала открывают окно просмотра: предупреждения
    (нет секций <code>_meta</code>/<code>_integration</code> — сервер такой файл отклонит; нет
    <code>_templates</code>/<code>_modules</code> — будут созданы пустыми, текущие данные пропадут),
    сводка (число устройств, шаблонов, модулей, ссылок на сигналы), полный список устройств
    с числом сигналов и весь JSON файла. Загрузка подтверждается кнопкой «Загрузить» в окне;
    «Отмена» или клик по фону закрывают окно без изменений.</li>
  <li>Загрузка работает по правилу «сначала POST, потом замена в редакторе»: если сервер отклонил файл,
    база в редакторе остаётся прежней и с алертом об этом сообщается.</li>
  <li>Ниже — список автоматических копий: дата и время в имени файла, размер, кнопки «Просмотр»
    (окно просмотра копии, восстановление подтверждается в нём) и удаление (с подтверждением,
    назад не вернуть). При восстановлении текущая база перед заменой сама уходит в новую копию.</li>
  <li>Также на вкладке видна сводка текущей базы: файл, число устройств, шаблонов, модулей и ссылок на сигналы;
    кнопка «Обновить» перечитывает список копий.</li>
  <li>После загрузки или восстановления интеграция пересобирает сущности по новой базе.</li>
  <li>Внутренний защитный файл <code>ujin_device_manifest.json.bac</code> — предыдущая версия базы перед
    каждой записью; живёт отдельно, кнопками не управляется.</li>
</ul>
`)}

${section("signal-hints", "База ключей", `
<ul>
  <li>Шапка «База ключей»: счётчик записей, кнопка «добавить ключ», кнопка «сохранить базу ключей».</li>
  <li>Строка ключа: сигнал, тип, название, описание, device_class, unit, state_class, category.
    Поля редактируются по месту; сохранение — кнопкой в шапке.</li>
  <li>База хранится в файле <code>custom_components/ujin/signal_hints.json</code> и используется
    при импорте инбокса: по ней определяются тип и секция сигнала, подставляются название
    и описание, а «известные» сигналы не попадают в список неописанных.</li>
  <li>Ключ, добавленный через предпросмотр импорта («в базу ключей»), попадает сюда же
    автоматически — отдельное сохранение не требуется.</li>
  <li>В шапке списка — фильтры по типу и категории и счётчик «показано N из M».</li>
</ul>
`)}

${section("notifications", "Уведомления о неизвестных устройствах", `
<ul>
  <li>Если пришёл пакет от модуля с кодом <code>m</code>, которого нет в <code>_modules</code>, или от устройства с моделью, которой нет в базе, интеграция создаёт persistent-уведомление в HA (раздел «Уведомления»).</li>
  <li>Текст: «Обнаружено устройство sn {sn} (модель {model}), которого нет в базе устройств. Контроллер: {controller_model} (sn {controller}), код модуля m={m}.» Для родительского устройства поля контроллера и кода модуля выводятся как «—».</li>
  <li>Как только модуль/модель появляются в базе (через редактор, импорт или добавление модуля), уведомление закрывается автоматически при следующем пакете от устройства.</li>
  <li>Уведомление не является «проблемой» (Repair) и не требует обязательного исправления — это информационное событие. Его можно закрыть вручную, не трогая базу.</li>
  <li>Данные по неизвестному устройству продолжают копиться в <code>config/ujin_inbox/{serial}.json</code> — их можно потом импортировать.</li>
</ul>
`)}
</div>
`;

// конец файла