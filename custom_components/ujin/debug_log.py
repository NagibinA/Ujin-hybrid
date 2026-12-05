"""File logging for UJIN integration: config/ujin.log.

Создан 2026-11-30. WARNING и ERROR пишутся в файл всегда; DEBUG — только
когда для интеграции включён debug-лог в configuration.yaml. Файл ротируется:
5 МБ, одна резервная копия (ujin.log.1).

[FIX 2026-11-30] Схема переведена на QueueHandler + QueueListener: HA ловил
blocking call to open при первой записи (delay=True лишь откладывал открытие
файла до первого сообщения, а оно происходило в event loop при старте).
Теперь файл открывается в executor, а записи ставятся в очередь мгновенно;
на диск пишет фоновый поток — event loop не блокируется ни при старте, ни далее.
"""
from __future__ import annotations

import logging
import logging.handlers
import queue
from logging.handlers import QueueHandler, QueueListener, RotatingFileHandler

from homeassistant.core import HomeAssistant

_LOGGER_NAME = "custom_components.ujin"
_MAX_BYTES = 5 * 1024 * 1024
_BACKUP_COUNT = 1
_FORMAT = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"

# Слушатель хранится на уровне модуля: при перезагрузке интеграции старый
# нужно остановить, иначе останется висеть фоновый поток с лишним хендлером.
_listener: QueueListener | None = None


def _create_handler(path: str) -> RotatingFileHandler:
    """Создаёт и открывает файловый хендлер. Вызывается из executor."""
    handler = RotatingFileHandler(
        path,
        maxBytes=_MAX_BYTES,
        backupCount=_BACKUP_COUNT,
        encoding="utf-8",
    )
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
    logger.info("UJIN file logging active: %s", path)
