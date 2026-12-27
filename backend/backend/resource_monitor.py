from dataclasses import dataclass
from threading import Event, Lock, Thread

import psutil

from backend.logger import logger


@dataclass(frozen=True)
class ProcessResourceUsage:
    cpu_time_ms: int | None
    peak_rss_bytes: int | None
    peak_rss_delta_bytes: int | None


class ProcessResourceMonitor:
    def __init__(self, sample_interval_seconds: float = 0.1) -> None:
        self._process: psutil.Process | None = None
        self._cpu_start_seconds: float | None = None
        self._baseline_rss_bytes: int | None = None
        self._peak_rss_bytes: int | None = None
        self._sample_interval_seconds = sample_interval_seconds
        self._stop_event = Event()
        self._peak_lock = Lock()
        self._thread: Thread | None = None
        self._usage: ProcessResourceUsage | None = None

        try:
            self._process = psutil.Process()
        except psutil.Error as exc:
            logger.warning("OCR process resource monitoring unavailable: %s", exc)
            return

        self._cpu_start_seconds = self._read_cpu_time()
        self._baseline_rss_bytes = self._read_rss()
        self._peak_rss_bytes = self._baseline_rss_bytes

    def __enter__(self) -> "ProcessResourceMonitor":
        if self._baseline_rss_bytes is not None:
            self._thread = Thread(target=self._sample_memory, daemon=True)
            self._thread.start()
        return self

    def __exit__(self, exc_type, exc_value, traceback) -> bool:
        self.stop()
        return False

    def _read_cpu_time(self) -> float | None:
        if self._process is None:
            return None
        try:
            cpu_times = self._process.cpu_times()
        except psutil.Error as exc:
            logger.warning("Could not read OCR process CPU time: %s", exc)
            return None
        return cpu_times.user + cpu_times.system

    def _read_rss(self) -> int | None:
        if self._process is None:
            return None
        try:
            return self._process.memory_info().rss
        except psutil.Error as exc:
            logger.warning("Could not read OCR process memory usage: %s", exc)
            return None

    def _sample_memory(self) -> None:
        while not self._stop_event.wait(self._sample_interval_seconds):
            current_rss_bytes = self._read_rss()
            if current_rss_bytes is None:
                self._stop_event.set()
                return
            with self._peak_lock:
                self._peak_rss_bytes = max(self._peak_rss_bytes or 0, current_rss_bytes)

    def stop(self) -> ProcessResourceUsage:
        if self._usage is not None:
            return self._usage

        if self._thread is not None:
            final_rss_bytes = self._read_rss()
            if final_rss_bytes is not None:
                with self._peak_lock:
                    self._peak_rss_bytes = max(
                        self._peak_rss_bytes or 0, final_rss_bytes
                    )
            self._stop_event.set()
            self._thread.join()

        cpu_end_seconds = self._read_cpu_time()
        cpu_time_ms = (
            max(0, round((cpu_end_seconds - self._cpu_start_seconds) * 1000))
            if cpu_end_seconds is not None and self._cpu_start_seconds is not None
            else None
        )
        peak_rss_bytes = self._peak_rss_bytes
        peak_rss_delta_bytes = (
            max(0, peak_rss_bytes - self._baseline_rss_bytes)
            if peak_rss_bytes is not None and self._baseline_rss_bytes is not None
            else None
        )
        self._usage = ProcessResourceUsage(
            cpu_time_ms=cpu_time_ms,
            peak_rss_bytes=peak_rss_bytes,
            peak_rss_delta_bytes=peak_rss_delta_bytes,
        )
        return self._usage

    @property
    def usage(self) -> ProcessResourceUsage:
        if self._usage is None:
            raise RuntimeError("Resource usage is available after monitoring stops.")
        return self._usage
