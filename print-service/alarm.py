"""A backup for a suspended browser. Audio must never block the spooler."""
import threading


def windows_chime():
    import winsound
    for hz in (784, 988, 1319):
        try:
            winsound.Beep(hz, 190)
        except RuntimeError:
            winsound.MessageBeep()
            break


class BackupBell:
    def __init__(self, play=windows_chime, interval=2):
        self.play = play
        self.interval = interval
        self.stop = None

    def update(self, needed):
        if needed and self.stop is None:
            self.stop = threading.Event()
            threading.Thread(target=self._repeat, args=(self.stop,), daemon=True).start()
        elif not needed and self.stop is not None:
            self.stop.set()
            self.stop = None

    def _repeat(self, stop):
        while not stop.is_set():
            try:
                self.play()
            except (OSError, RuntimeError):
                pass
            if stop.wait(self.interval):
                return
