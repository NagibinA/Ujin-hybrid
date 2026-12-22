"""File logging for UJIN integration: config/ujin.log.

Создан 2026-11-30. WARNING и ERROR пишутся в файл всегда; DEBUG — только
когда для интеграции включён debug-лог в configuration.yaml.

[2026-12-22] Схема переведена на один файл без ротации: ujin.log
перезаписывается при каждом старте интеграции (mode="w"), при достижении
лимита 5 МБ запись останавливается — второй файл (ujin.log.1) больше не
создаётся.

[FIX 2026-11-30] Схема переведена на QueueHandler + QueueListener: HA ловил
blocking call to open при первой записи (delay=True лишь откладывал открытие
файла до первого сообщения, а оно происходило в event loop при старте).
Теперь файл открывается в executor, а записи ставятся в очередь мгновенно;
на диск пишет фоновый поток — event loop не блокируется ни при старте, ни далее.
"""
from __future__ import annotations

import logging
import queue
from logging.handlers import QueueHandler, QueueListener

from homeassistant.core import HomeAssistant

_LOGGER_NAME = "custom_components.ujin"
_MAX_BYTES = 5 * 1024 * 1024
_FORMAT = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"

# Слушатель хранится на уровне модуля: при перезагрузке интеграции старый
# нужно остановить, иначе останется висеть фоновый поток с лишним хендлером.
_listener: QueueListener | None = None


class _CappedFileHandler(logging.FileHandler):
    """Файловый хендлер с потолком размера, без ротации.

    Перезаписывает файл при создании (mode="w") — лог начинается заново при
    каждом старте интеграции. После превышения _max_bytes записи в файл
    прекращаются, в конец дописывается маркер: второго файла нет.
    """

    def __init__(self, path: str, max_bytes: int, encoding: str = "utf-8") -> None:
        super().__init__(path, mode="w", encoding=encoding, delay=False)
        self._max_bytes = max_bytes
        self._capped = False

    def emit(self, record: logging.LogRecord) -> None:
        if self._capped:
            return
        super().emit(record)
        stream = self.stream
        if stream is None:
            return
        try:
            if stream.tell() >= self._max_bytes:
                self._capped = True
                stream.write(
                    "--- лог достиг лимита %d байт, запись остановлена "
                    "(файл перезаписывается при каждом старте интеграции) ---\n"
                    % self._max_bytes
                )
                stream.flush()
                stream.close()
                self.stream = None
        except Exception:  # noqa: BLE001
            self.handleError(record)


def _create_handler(path: str) -> _CappedFileHandler:
    """Создаёт и открывает файловый хендлер (перезапись). Вызывается из executor."""
    handler = _CappedFileHandler(path, _MAX_BYTES, encoding="utf-8")
    handler.setFormatter(logging.Formatter(_FORMAT))
    handler.setLevel(logging.DEBUG)
    return handler


async def setup_file_logging(hass: HomeAssistant) -> None:
    """Подключает файловый журнал. Вызывается с await из async_setup_entry."""
    global _listener
    logger = logging.getLogger(_LOGGER_NAME)

    # При перезагрузке интеграции убираем хендлер и слушатель прошлой сессии.
    stale = [h for h in logger.handlers if getattr(h, "_ujin_file_handler", False)]
    if stale:
        for handler in stale:
            logger.removeHandler(handler)
        if _listener is not None:
            _listener.stop()
            _listener = None

    path = hass.config.path("ujin.log")
    # Открытие файла — блокирующая операция, выполняется в executor.
    file_handler = await hass.async_add_executor_job(_create_handler, path)
    record_queue: queue.SimpleQueue = queue.SimpleQueue()
    queue_handler = QueueHandler(record_queue)
    queue_handler._ujin_file_handler = True  # type: ignore[attr-defined]
    _listener = QueueListener(record_queue, file_handler, respect_handler_level=True)
    _listener.start()
    logger.addHandler(queue_handler)
    logger.info("UJIN file logging active (single file, rewrite on start): %s", path)
