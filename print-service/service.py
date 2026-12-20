"""ASIA MAI Bon-Drucker. Run as the signed-in employee, not a system account."""
import getpass
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import sys
import time
import logging
from logging.handlers import RotatingFileHandler
from render import prime, warm, shutdown
from urllib.error import HTTPError

import pythoncom
from win32com.shell import shell, shellcon

from windows_adapter import WindowsPrinter, add_network_printer, encrypt, decrypt
from worker import Server, Journal, Worker, ms
from alarm import BackupBell

HOME = Path(os.environ["LOCALAPPDATA"]) / "AsiaMaiPrint"
HOME.mkdir(exist_ok=True)
CONFIG = HOME / "config.dat"
LAST = HOME / "status.txt"
STOP = HOME / "stop.flag"


def state(message):
    info = time.strftime("%d.%m.%Y %H:%M:%S") + "  " + message
    LAST.write_text(info, encoding="utf-8")
    print(info, flush=True)


def startup_link():
    folder = shell.SHGetFolderPath(0, shellcon.CSIDL_STARTUP, None, 0)
    return Path(folder) / "ASIA MAI Bon-Drucker.lnk"


def startup(enable):
    link = startup_link()
    if not enable:
        link.unlink(missing_ok=True)
        return
    shortcut = pythoncom.CoCreateInstance(shell.CLSID_ShellLink, None,
                                          pythoncom.CLSCTX_INPROC_SERVER, shell.IID_IShellLink)
    shortcut.SetPath(str(Path(sys.executable).with_name("pythonw.exe")))
    shortcut.SetArguments(f'-B "{Path(__file__).resolve()}" run')
    shortcut.SetWorkingDirectory(str(Path(__file__).resolve().parent))
    shortcut.QueryInterface(pythoncom.IID_IPersistFile).Save(str(link), 1)


def configure(base, token, printer, autostart):
    printers = WindowsPrinter("").printers()
    if not printer or printer not in printers:
        raise ValueError("Drucker nicht gefunden.")
    server = Server(base, token)
    # Probe the authenticated API without claiming an order or reporting ready.
    server.claim(printers, "Einrichtung", ready=False)
    data = {"url": base, "token": token, "printer": printer}
    tmp = CONFIG.with_suffix(".tmp")
    tmp.write_bytes(encrypt(json.dumps(data).encode()))
    tmp.replace(CONFIG)
    startup(autostart)


def setup():
    printers = WindowsPrinter("").printers()
    if not printers:
        print("Zuerst den Bondrucker in Windows installieren.")
        return
    for i, printer in enumerate(printers, 1):
        print(f"{i:2d}. {printer}")
    index = int(input("Nummer des Bondruckers: ")) - 1
    if not 0 <= index < len(printers):
        raise ValueError("Drucker nicht gefunden.")
    base = input("HTTPS-Adresse des Restaurants (ohne /admin): ").strip().rstrip("/")
    token = getpass.getpass("Druckschlüssel (PRINT_TOKEN): ").strip()
    configure(base, token, printers[index],
              input("Mit Windows-Anmeldung starten? [J/n] ").lower() != "n")
    print("Gespeichert. Starten.cmd ausführen und im Dashboard Testdruck wählen.")


def run():
    if len(sys.argv) != 2:
        print("Aufruf: service.py setup | run | status | cancel | stop | ip")
        return
    command = sys.argv[1]
    if command == "stop":
        STOP.touch()
        print("Dienst beendet sich nach der laufenden Anfrage. Status.cmd prüfen.")
        return
    if command == "ip":
        return add_network_printer()
    if command == "setup":
        return setup()
    if not CONFIG.exists():
        print("Bitte zuerst ASIA MAI Print oder Einrichten.cmd öffnen.")
        return
    config = json.loads(decrypt(CONFIG.read_bytes()))
    fingerprint = hashlib.sha256(config["url"].encode()).hexdigest()[:16]
    journal = Journal(HOME / f"queue-{fingerprint}.sqlite", encrypt, decrypt)
    if command == "status":
        if LAST.exists():
            print("Letzte Meldung:", LAST.read_text(encoding="utf-8"))
        labels = {"printed": "An Windows übergeben", "waiting": "Wartet", "printing": "Im Druck",
                  "failed": "Fehlgeschlagen", "unknown": "Ausgabe unklar"}
        for row in journal.history():
            print(row["dt"], "#", row["id"], labels[row["status"]], row["message"],
                  "" if row["acknowledged"] else "(noch nicht bestätigt)")
        return
    if command == "cancel":
        number = int(input("Wartenden Druckauftrag abbrechen. Druckauftrag-Nr.: "))
        if input("Abbruch mit JA bestätigen: ") == "JA":
            ok = journal.finish(number, "failed", "Lokal abgebrochen.", "waiting")
            print("Abgebrochen." if ok else "Nicht in Warteschlange. Ausdruck kontrollieren.")
        return
    if command != "run":
        raise ValueError("Unbekannter Befehl.")
    # File locking is released by Windows even after a power failure.
    with (HOME / "run.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print("Druckdienst läuft bereits.")
            return
        server = Server(config["url"], config["token"], BackupBell())
        worker = Worker(journal, server, WindowsPrinter(config["printer"]))
        STOP.unlink(missing_ok=True)
        log = logging.getLogger("timing")
        log.setLevel(logging.INFO)
        log.addHandler(RotatingFileHandler(HOME / "timing.log", maxBytes=256*1024, backupCount=2))
        try:
            log.info("Edge startupMs=%d", warm())
        except Exception:
            state("Edge-Start fehlgeschlagen. Neuer Versuch vor dem Druck.")
        last_status, last_write, last_tick = None, 0, time.monotonic()
        failures = 0
        while not STOP.exists():
            tick = time.monotonic()
            poll = round((tick-last_tick)*1000)
            last_tick = tick
            try:
                message = worker.tick()
                failures = 0
                deadline = time.monotonic() + worker.delay
                if message != last_status or tick-last_write >= 15:
                    state(message)
                    last_status, last_write = message, tick
                if worker.idle:
                    # Make the next blank context during the idle poll budget.
                    # Never pause between two queued jobs to prewarm Edge.
                    try:
                        prime(worker.adapter.dpi)
                    except Exception:
                        log.warning("Blank context unavailable; normal rendering on demand.")
            except Exception as exc:
                failures = min(failures+1, 7)
                if isinstance(exc, HTTPError):
                    state(f"Serverfehler {exc.code}. Zugang und Dashboard prüfen.")
                    delay = min(5 * 2**(failures-1), 60)
                    retry = exc.headers.get("Retry-After", "") if exc.headers else ""
                    if exc.code == 429 and retry.isdigit():
                        delay = max(delay, min(120, int(retry)))
                else:
                    state(f"Verbindung oder Druckdienst prüfen ({type(exc).__name__}).")
                    delay = min(2**(failures-1), 60)
                log.warning("%s error=%s elapsedMs=%d retrySec=%d",
                            time.strftime("%Y-%m-%dT%H:%M:%S"), type(exc).__name__, ms(tick), delay)
                deadline = time.monotonic() + delay
            if worker.last_metrics:
                log.info("%s %s", time.strftime("%Y-%m-%dT%H:%M:%S"),
                         json.dumps(dict(worker.last_metrics, pollMs=poll)))
            elif ms(tick) >= 1500:
                log.info("%s %s", time.strftime("%Y-%m-%dT%H:%M:%S"),
                         json.dumps(dict(worker.last_probe, slowCycleMs=ms(tick), pollMs=poll)))
            while not STOP.exists():
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                time.sleep(min(remaining, 0.1))
        shutdown()
        state("Beendet.")


if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        print("Beendet.")
    except Exception as error:
        # Keep server data, file contents and tokens out of logs.
        state(f"Fehler ({type(error).__name__}). Einrichtung und Verbindung prüfen.")
        sys.exit(1)
