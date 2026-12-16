"""ASIA MAI Bon-Drucker. Run as the signed-in employee, not a system account."""
import getpass
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError

import win32com.client

from windows_adapter import WindowsPrinter, add_network_printer, encrypt, decrypt
from worker import Server, Journal, Worker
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


def startup(enable):
    shell = win32com.client.Dispatch("WScript.Shell")
    link = Path(shell.SpecialFolders("Startup")) / "ASIA MAI Bon-Drucker.lnk"
    if not enable:
        link.unlink(missing_ok=True)
        return
    shortcut = shell.CreateShortcut(str(link))
    shortcut.TargetPath = str(Path(sys.executable).with_name("pythonw.exe"))
    shortcut.Arguments = f'-B "{Path(__file__).resolve()}" run'
    shortcut.WorkingDirectory = str(Path(__file__).resolve().parent)
    shortcut.Save()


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
    server = Server(base, token)
    server.claim(printers, "Einrichtung", ready=False)
    data = {"url": base, "token": token, "printer": printers[index]}
    tmp = CONFIG.with_suffix(".tmp")
    tmp.write_bytes(encrypt(json.dumps(data).encode()))
    tmp.replace(CONFIG)
    startup(input("Mit Windows-Anmeldung starten? [J/n] ").lower() != "n")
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
        print("Bitte zuerst Einrichten.cmd ausführen.")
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
        delay = 0
        STOP.unlink(missing_ok=True)
        while not STOP.exists():
            try:
                state(worker.tick())
                delay = 3
            except HTTPError as exc:
                state(f"Serverfehler {exc.code}. Zugang und Dashboard prüfen.")
                delay = min(max(delay * 2, 5), 60)
            except Exception as exc:
                state(f"Verbindung oder Druckdienst prüfen ({type(exc).__name__}).")
                delay = min(max(delay * 2, 5), 60)
            for _ in range(delay):
                if STOP.exists():
                    break
                time.sleep(1)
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
