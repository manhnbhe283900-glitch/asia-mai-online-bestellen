"""Windows-only dependencies. Supports installed GDI printer drivers."""
import ipaddress
import os
import subprocess
from contextlib import contextmanager

import win32crypt
import win32print
import win32ui
from PIL import ImageWin

from render import render, sheets
from worker import PrinterUnavailable


def encrypt(data):
    return win32crypt.CryptProtectData(data, "ASIA MAI", None, None, None, 1)


def decrypt(data):
    return win32crypt.CryptUnprotectData(data, None, None, None, 1)[1]


def add_network_printer():
    # User-selected, already installed drivers only. No raw socket protocol.
    address = ipaddress.IPv4Address(input("IPv4-Adresse des Bondruckers: ").strip())
    if (address.is_multicast or address.is_loopback or address.is_unspecified
            or not address.is_private or address.is_reserved):
        raise ValueError("Bitte eine lokale Druckeradresse eingeben.")
    script = """
        $ErrorActionPreference = 'Stop'
        $ip = $env:ASIA_MAI_PRINTER_IP
        $port = 'ASIA_MAI_' + $ip
        $drivers = @(Get-PrinterDriver | Sort-Object Name)
        for ($i=0; $i -lt $drivers.Count; $i++) {
            Write-Host ($i+1) $drivers[$i].Name
        }
        $choice = [int](Read-Host 'Nummer des bereits installierten Druckertreibers')
        if ($choice -lt 1 -or $choice -gt $drivers.Count) { throw 'Treiber fehlt' }
        $driver = $drivers[$choice-1].Name
        if ((Read-Host "Drucker $ip mit $driver einrichten? JA eingeben") -ne 'JA') { exit 1 }
        $existing = Get-PrinterPort -Name $port -ErrorAction SilentlyContinue
        if ($null -eq $existing) {
            Add-PrinterPort -Name $port -PrinterHostAddress $ip
        } elseif ($existing.PrinterHostAddress -ne $ip) { throw 'Port belegt' }
        Add-Printer -Name "ASIA MAI $ip" -DriverName $driver -PortName $port
    """
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", script],
                   env={**os.environ, "ASIA_MAI_PRINTER_IP": str(address)}, check=True)


@contextmanager
def printer_dc(name):
    dc = win32ui.CreateDC()
    try:
        dc.CreatePrinterDC(name)
        yield dc
    finally:
        dc.DeleteDC()


def preflight(name):
    handle = win32print.OpenPrinter(name)
    try:
        info = win32print.GetPrinter(handle, 2)
        # Winspool.h: pause, error, deletion, paper, offline, unavailable,
        # no toner, user intervention, out of memory, door open, server unknown.
        blocked = 0xff | 0x1000 | 0x40000 | 0xf00000
        if info["Status"] & blocked or info["Attributes"] & 0x400:  # WORK_OFFLINE
            raise PrinterUnavailable()
    finally:
        win32print.ClosePrinter(handle)
    with printer_dc(name) as dc:
        # HORZRES, VERTRES, LOGPIXELSX, LOGPIXELSY
        return tuple(dc.GetDeviceCaps(cap) for cap in (8, 10, 88, 90))


class WindowsPrinter:
    def __init__(self, fallback):
        self.fallback = fallback

    def printers(self):
        flags = win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS
        return sorted(row["pPrinterName"] for row in win32print.EnumPrinters(flags, None, 4))

    def health(self, profile):
        name = profile.get("name") or self.fallback
        try:
            available, height, dpi_x, dpi_y = preflight(name)
            width = profile["width"]
            nominal = 48 if width == 58 else 72
            ready = nominal - 5 <= available * 25.4 / dpi_x <= width + 2 and height >= dpi_y
            return name, ready
        except Exception:
            return name, False

    def prepare(self, job):
        config = job["printer"]
        name = config.get("name") or self.fallback
        if not name or name not in self.printers():
            raise PrinterUnavailable()
        try:
            available, height, dpi_x, dpi_y = preflight(name)
        except Exception as exc:
            raise PrinterUnavailable() from exc
        mm = int(config["width"])
        copies = int(config.get("copies", 1))
        if mm not in (58, 80) or not 1 <= copies <= 3:
            raise ValueError("Ungültiges Druckprofil.")
        # Refuse mismatched paper or PDF drivers before entering the spooler.
        nominal = 48 if mm == 58 else 72
        if not nominal - 5 <= available * 25.4 / dpi_x <= mm + 2 or height < dpi_y:
            raise ValueError("Papierformat im Windows-Treiber prüfen.")
        width = min(round(nominal * dpi_x / 25.4), available)
        left = (available - width) // 2
        image = render(job["html"], dpi_x)
        pages = list(sheets(image, width, height, dpi_x, dpi_y))

        def submit():
            with printer_dc(name) as dc:
                try:
                    dc.StartDoc(f'ASIA MAI #{job["id"]}')
                    for _ in range(copies):
                        for page in pages:
                            dc.StartPage()
                            ImageWin.Dib(page).draw(dc.GetHandleOutput(),
                                                    (left, 0, left + width, page.height))
                            dc.EndPage()
                    dc.EndDoc()
                except Exception:
                    try:
                        dc.AbortDoc()
                    except Exception:
                        pass
                    raise
        return submit
