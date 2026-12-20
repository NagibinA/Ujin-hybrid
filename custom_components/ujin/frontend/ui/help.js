/// ui/help.js
export const HELP_HTML = `
<h2>Ujin Editor — справка</h2>

<h3>Вкладки редактора</h3>
<ul>
  <li><b>Устройства</b> — список устройств манифеста; у каждого: имя, модель, фото, модули, секции base/versions, кнопки «добавить сущность», «открыть», «удалить».</li>
  <li><b>Шаблоны</b> — общие описания сущностей (сигнал → тип/класс/единица/иконка). Один шаблон можно использовать в нескольких устройствах.</li>
  <li><b>Модули</b> — таблица кодов <code>m</code> (из <code>ext_mod</code>) → модель устройства.</li>
  <li><b>База ключей</b> — справочник известных сигналов: тип, название, описание, device_class, unit и т.п. Используется при импорте и автоподстановке в форме шаблона.</li>
  <li><b>Данные для обработки</b> — файлы инбокса (<code>config/ujin_inbox/*.json</code>): просмотр, предпросмотр импорта, перенос сигналов, загрузка/удаление.</li>
  <li><b>Справка</b> — этот документ.</li>
</ul>

<h3>Шаблоны</h3>
<p>Шаблон описывает сущность: <code>type</code>, <code>signal</code>, <code>name</code>/<code>name_key</code>,
<code>category</code>, <code>icon</code>, <code>device_class</code>, <code>unit</code>, <code>state_class</code>.
Шаблон можно использовать в нескольких устройствах — правка шаблона меняет все.</p>

<h3>Имя сущности</h3>
<ul>
  <li>Если задан <code>name</code> — используется он.</li>
  <li>Если <code>name</code> пуст, а <code>name_key</code> задан — берётся перевод из <code>strings.json</code>/<code>ru.json</code>.</li>
  <li>Если оба пусты — HA покажет имя устройства (при <code>has_entity_name = true</code>).</li>
</ul>

<h3>Поля шаблона и сущности — что и зачем</h3>

<p><b>Основное</b></p>
<ul>
  <li><code>type</code> — платформа HA: <code>sensor</code>, <code>binary_sensor</code>, <code>switch</code>, <code>light</code>, <code>valve</code>, <code>climate</code>, <code>button</code>, <code>select</code>, <code>number</code>, <code>text</code>, <code>cover</code>.</li>
  <li><code>signal</code> — ключ сигнала в пакете устройства (например, <code>term</code>, <code>hum</code>, <code>rele1</code>, <code>lamp_a1</code>).</li>
  <li><code>name</code> — человекочитаемое имя; если пусто — используется перевод по <code>name_key</code>.</li>
  <li><code>name_key</code> — ключ перевода (<code>entity.&lt;domain&gt;.&lt;name_key&gt;.name</code>); подставляется, если <code>name</code> пуст.</li>
  <li><code>role: key</code> — служебный ключ (не создаёт отдельную сущность, используется для связки, например, <code>enabled_by</code>/<code>inverted_by</code>).</li>
  <li><code>category</code> — <code>main</code> (обычная), <code>config</code> (настройка), <code>diagnostic</code> (диагностика).</li>
  <li><code>icon</code> — <code>mdi:...</code>.</li>
</ul>

<p><b>Данные</b></p>
<ul>
  <li><code>device_class</code> — класс устройства HA (<code>temperature</code>, <code>humidity</code>, <code>battery</code>, <code>timestamp</code> и т.п.). Влияет на отображение и единицы.</li>
  <li><code>unit</code> — единица измерения (<code>°C</code>, <code>%</code>, <code>dBm</code>, <code>W</code>, <code>lx</code>, …).</li>
  <li><code>state_class</code> — <code>MEASUREMENT</code>, <code>TOTAL</code>, <code>TOTAL_INCREASING</code> (для статистики/энергии).</li>
  <li><code>value_map</code> — словарь «значение → подпись» (например, <code>1 → «Включено»</code>, <code>0 → «Выключено»</code>).</li>
  <li><code>options</code> — варианты для <code>select</code>: <code>{ value, label }</code>.</li>
  <li><code>features</code> — для <code>climate</code>: target/current/mode/preset и т.п.</li>
  <li><code>min</code>/<code>max</code>/<code>step</code> — диапазон для <code>number</code>.</li>
</ul>

<p><b>Дополнительно (чекбоксы и флаги)</b></p>
<ul>
  <li><code>text: true</code> — значение возвращается строкой как есть. Полезно для текстовых сигналов (<code>ble-type</code>, <code>model</code>, <code>mfr</code>, <code>ieee</code>) и для «своего» форматирования времени (см. ниже).</li>
  <li><code>timestamp: true</code> (или <code>device_class: timestamp</code>) — HA-нативный <code>datetime</code> (сенсор времени); HA сам форматирует в локальную зону.
    <br>Пример: <code>{ "type": "sensor", "signal": "time", "device_class": "timestamp" }</code>.</li>
  <li><code>text: true</code> + <code>device_class: timestamp</code> — своё преобразование в строку <code>HH:MM:SS</code> (вместо <code>datetime</code>). Удобно, если нужен именно текст.
    <br>Пример: <code>{ "type": "sensor", "signal": "push-w1", "name": "нажата кнопка 1", "text": true, "device_class": "timestamp", "utc": 180 }</code>.</li>
  <li><code>utc</code> — смещение устройства в минутах (<code>180</code> = UTC+3) или ключ сигнала (<code>"time-utc"</code>). Вычитается из <code>signal</code> перед переводом в зону HA.
    <br>Пример: <code>"utc": 180</code> или <code>"utc": "time-utc"</code>.</li>
  <li><code>reset_after</code> (мс) — для <code>binary_sensor</code>: импульс. Сенсор становится <code>on</code> при изменении <code>signal</code> и сбрасывается через указанное время; повторное событие перезапускает таймер.
    <br>Пример: <code>{ "type": "binary_sensor", "signal": "pir-time", "device_class": "motion", "reset_after": 500 }</code>.</li>
  <li><code>enabled_by</code> — сущность создаётся, только если указанный сигнал != 0 (например, <code>term-en</code>).</li>
  <li><code>inverted_by</code> — инвертирует бинарное состояние по указанному сигналу (например, <code>in1-inv</code>, <code>rele1-inv</code>).</li>
  <li><code>brightness_max_key</code> — для <code>light</code>: ключ максимальной яркости (<code>max-lg-a1</code>).</li>
  <li><code>alarm_key</code> — для <code>valve</code>: ключ тревоги (<code>alarm</code>).</li>
  <li><code>cloud: true</code> — сигнал может приходить из облака (используется как запасной источник).</li>
  <li><code>unclear: true</code> — сигнал не подтверждён; сущность не создаётся, лежит в секции <code>unclear</code>.</li>
  <li><code>reason</code> — пояснение для <code>unclear</code>.</li>
</ul>

<h3>Примеры использования флагов</h3>
<ul>
  <li><b>Текстовый сенсор:</b>
    <pre>{ "type": "sensor", "signal": "ble-type", "name_key": "ble_type", "category": "diagnostic", "text": true }</pre>
    Результат: строка как в пакете (например, <code>apple</code>).</li>
  <li><b>Сенсор времени (HA-нативный):</b>
    <pre>{ "type": "sensor", "signal": "time", "name": "Время устройства", "device_class": "timestamp" }</pre>
    Результат: HA показывает локальное время.</li>
  <li><b>Сенсор времени строкой с учётом смещения:</b>
    <pre>{ "type": "sensor", "signal": "push-w1", "name": "нажата кнопка 1", "text": true, "device_class": "timestamp", "utc": "time-utc" }</pre>
    Результат: строка <code>HH:MM:SS</code>; смещение берётся из <code>time-utc</code> (или <code>"utc": 180</code>).</li>
  <li><b>Импульс движения:</b>
    <pre>{ "type": "binary_sensor", "signal": "pir-time", "name": "Импульс движения", "device_class": "motion", "reset_after": 500 }</pre>
    Результат: <code>on</code> на 0.5 с после каждого нового <code>pir-time</code>.</li>
  <li><b>Реле с инверсией:</b>
    <pre>{ "type": "switch", "signal": "rele1", "name_key": "rele1", "inverted_by": "rele1-inv" }</pre>
    Результат: <code>on/off</code> инвертируется, если <code>rele1-inv</code> = 1.</li>
  <li><b>Лампа с ограничением яркости:</b>
    <pre>{ "type": "light", "signal": "lamp_a1", "name_key": "lamp_a1", "brightness_max_key": "max-lg-a1" }</pre>
    Результат: яркость масштабируется от <code>max-lg-a1</code>.</li>
  <li><b>Кран с тревогой:</b>
    <pre>{ "type": "valve", "signal": "rele-w", "name_key": "leak_valve", "alarm_key": "alarm", "inverted_by": "rele-w-inv" }</pre>
    Результат: управление краном + признак тревоги в атрибутах.</li>
  <li><b>Служебный ключ:</b>
    <pre>{ "type": "sensor", "signal": "term-en", "role": "key", "text": true }</pre>
    Результат: сущность не создаётся как «обычная»; используется, например, в <code>enabled_by</code>.</li>
</ul>

<h3>Секции и версии</h3>
<ul>
  <li><code>base</code> — общая часть; <code>versions[ver]</code> — дельта над base.</li>
  <li>Сущность совпадает по <code>signal</code>; поля переопределяются; новая сущность добавляется.</li>
  <li>Пустой список в версии = секция наследуется из base.</li>
  <li><code>unclear</code> — не подтверждённые сигналы; сущности не создаются.</li>
</ul>

<h3>Модули</h3>
<p><code>_modules</code> сопоставляет код <code>m</code> из <code>ext_mod</code> с моделью устройства.</p>

<h3>Данные для обработки (импорт инбокса)</h3>
<ul>
  <li>Файлы лежат в <code>config/ujin_inbox/{serial}.json</code>; внутри <code>serial</code>, <code>model</code>, <code>m</code>, <code>controller</code>, <code>controller_model</code>, <code>data</code>, <code>first_seen</code>/<code>last_seen</code>, <code>imported</code>.</li>
  <li>«Импортировать» — разбор файла и предпросмотр: известные сигналы, новые шаблоны, неописанные (<code>unclear</code>).</li>
  <li>В предпросмотре можно выбрать устройство (существующее или «создать новое»), секцию/версию для новых сигналов, описание для базы.</li>
  <li>Для <code>unclear</code>: выбрать тип/секцию/версию/описание и нажать <b>«перенести»</b> — сигнал сразу добавляется в выбранное устройство (шаблон создаётся, манифест сохраняется), остальные <code>unclear</code> не трогаются.</li>
  <li>«Применить» обрабатывает известные/новые сигналы; неперенесённые <code>unclear</code> не добавляются.</li>
  <li>Новые ключи автоматически попадают в базу ключей (если их там не было).</li>
</ul>

<h3>База ключей</h3>
<ul>
  <li>Шапка «База ключей»: счётчик, «добавить ключ», «сохранить базу»; сворачивается как остальные списки.</li>
  <li>Поиск по ключу/названию/описанию.</li>
  <li>Клик по ключу раскрывает поля: тип, название, описание, device_class, unit, state_class, category; изменения сохраняются в <code>signal_hints.json</code> (POST <code>ujin/signal_hints</code>) и используются при импорте/подстановке.</li>
  <li>«удалить из базы» — удаляет ключ (с подтверждением).</li>
</ul>

<h3>Технические нюансы интеграции</h3>

<p><b>Транспорт.</b> Интеграция работает в двух режимах: локальный UDP и облако.
Локальный пакет имеет приоритет; облако используется как запасной источник и для команд,
если локально отправить не удалось. UDP-слушатель открывается на порту <code>30300</code>
(<code>0.0.0.0</code>), discovery рассылается broadcast-ом на <code>255.255.255.255:30300</code>.</p>

<p><b>Формат локального пакета.</b> Устройство шлёт JSON с заголовком <code>header</code>
(внутри <code>id</code>, <code>devName</code>, <code>token</code>, <code>data</code>).
Поля <code>data</code> могут быть как плоскими (<code>term</code>, <code>hum</code>, <code>rele1</code>),
так и вложенными (точка в ключе, например <code>ss-tbl.name</code>).
Битые/неполные пакеты не роняют обработку: <code>parse_packet</code> возвращает <code>None</code>,
а ошибки обработки логируются и не прерывают поток.</p>

<p><b>Дельта-обновление.</b> Событийный пакет — это дельта: <code>signals.update(packet.signals)</code>
вливает новые значения в накопленное состояние, ничего не стирая. Пакет может содержать только
<code>time</code> или пустой <code>signals</code> — это нормально, состояние сохраняется.
Для дочерних устройств (<code>sensor_updates</code>) обновления приходят по <code>sn</code> и
применяются к соответствующему устройству (или создаётся виртуальное, если оно известно по <code>ext_mod</code>).</p>

<p><b>Модули (<code>ext_mod</code>).</b> Контроллер в <code>ext_mod</code> перечисляет дочерние модули
парами <code>id</code>/<code>m</code>. По <code>m</code> через <code>_modules</code> манифеста
находится модель. Если модели нет — модуль помечается как <code>unknown</code>, пишется issue и
накапливается в инбоксе; сущности для него не создаются.</p>

<p><b>Время устройства.</b> Сигнал <code>time</code> — unix-секунды, <code>time-utc</code> — смещение
в минутах (например, <code>180</code> = UTC+3). Устройство отдаёт <code>time</code> уже с учётом
этого смещения. В шаблоне можно указать <code>utc</code> (число или ключ <code>time-utc</code>):
тогда перед переводом в зону HA смещение вычитается. Без <code>utc</code> время трактуется
как UTC и переводится в зону HA через <code>astimezone()</code>.</p>

<p><b>Оптимистичное обновление.</b> При отправке команды (<code>rele1</code>, <code>lamp_a1</code>,
<code>treg</code> и т.п.) изменения сразу пишутся в <code>device.signals</code> и рассылаются
слушателям (<code>SIGNAL_DEVICE_UPDATED</code>), не дожидаясь ответа устройства. Следующий
реальный пакет подтверждает или исправляет состояние.</p>

<p><b>Неизвестные модули и <code>unclear</code>.</b> Сигналы, не подтверждённые манифестом,
не создают сущностей. Они попадают в <code>unclear</code> устройства и в инбокс; в редакторе
их можно «повысить» в рабочую секцию или «понизить» обратно.</p>

<p><b>Реконсиляция.</b> При смене манифеста/версии интеграция сверяет сущности с реестром HA:
ранее отключённые интеграцией сущности возвращаются, если они снова есть в манифесте;
служебные (<code>connectivity</code>, <code>diagnostics</code>, <code>ip</code>, <code>transport</code>)
не трогаются.</p>

<p><b>Порядок обработки пакета.</b> <code>datagram_received</code> → <code>parse_packet</code> →
<code>_update_device</code> → обновление <code>signals</code>/<code>last_seen</code> →
<code>_dispatch_updated</code> → <code>async_dispatcher_send(SIGNAL_DEVICE_UPDATED)</code>.
Инбокс пишется в этом же обработчике (синхронно) с <code>try/except</code>, чтобы ошибка записи
не прерывала обновление состояния. <code>_refresh_bindings</code> также обёрнут в
<code>try/except</code>: ошибка резолва модуля не мешает пакету обновиться.</p>

<p><b>Доступность.</b> Локальное устройство считается доступным, если пакет от него приходил
менее 300 секунд назад; виртуальный модуль — менее 3600 секунд. При изменении доступности
рассылается <code>SIGNAL_DEVICE_UPDATED</code>.</p>
`;