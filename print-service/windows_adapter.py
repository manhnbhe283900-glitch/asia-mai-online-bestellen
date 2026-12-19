"""Windows-only dependencies. Supports installed GDI printer drivers."""
import ipaddress
import math
import time
import os
import subprocess
from contextlib import contextmanager

import win32crypt
import win32print
from win_gdi import PrinterDC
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
    dc = PrinterDC(name)
    try:
        yield dc
    finally:
        dc.DeleteDC()


def capabilities(dc):
    # HORZRES, VERTRES, LOGPIXELSX/Y, PHYSICALWIDTH and PHYSICALOFFSETX.
    return tuple(dc.GetDeviceCaps(cap) for cap in (8, 10, 88, 90, 110, 112))


def preflight(name):
    handle = win32print.OpenPrinter(name)
    try:
        info = win32print.GetPrinter(handle, 2)
        flags = info["Status"]
        if info["Attributes"] & 0x400:
            raise PrinterUnavailable("offline")
        # Do not treat printing, warming up, I/O, busy or power save as faults.
        for mask, reason in ((0x78, "paper"), (0x400000, "cover"), (1, "paused"),
                             (0x1080, "offline"), (0xb40046, "error")):
            if flags & mask:
                raise PrinterUnavailable(reason)
    finally:
        win32print.ClosePrinter(handle)
    with printer_dc(name) as dc:
        return capabilities(dc)


def geometry(profile, caps):
    available, height, dx, dy, physical, offset = caps
    roll = profile["width"]
    unit = dx / 25.4
    if (roll not in (58, 80) or height < dy or offset < 0 or available <= 0
            or not roll - 12 <= physical / unit <= roll + 2
            or offset + available > physical + 1):
        raise ValueError("format")
    margin = 5 if roll == 58 else 4
    left, right = profile.get("left", margin), profile.get("right", margin)
    if min(left, right) < 0 or roll-left-right < 32:
        raise ValueError("format")
    # Never assume that the DC origin is the edge, never scale back to HORZRES.
    # Some drivers advertise only a virtual printable roll. Keep the requested
    # clearance on both edges even in that narrower coordinate system.
    start = max(offset, math.ceil(left * unit))
    end = min(offset+available, physical-math.ceil(right*unit), math.floor((roll-right)*unit))
    if end-start < math.floor(32*unit)-1:
        raise ValueError("format")
    return start-offset, end-start


class WindowsPrinter:
    def __init__(self, fallback):
        self.fallback = fallback
        self.issue = ""
        self.geometry = None
        self.metrics = {}

    def printers(self):
        flags = win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS
        return sorted(row["pPrinterName"] for row in win32print.EnumPrinters(flags, None, 4))

    def health(self, profile):
        name = profile.get("name") or self.fallback
        self.issue, self.geometry = "", None
        try:
            caps = preflight(name)
            x, width = geometry(profile, caps)
            self.geometry = [round(v*25.4/caps[2], 2) for v in (caps[4], caps[5]+x, width)]
            return name, True
        except PrinterUnavailable as exc:
            self.issue = str(exc)
        except ValueError:
            self.issue = "format"
        except Exception:
            self.issue = "driver"
        return name, False

    def prepare(self, job):
        config = job["printer"]
        name = config.get("name") or self.fallback
        if not name or name not in self.printers():
            raise PrinterUnavailable("missing")
        try:
            caps = preflight(name)
        except PrinterUnavailable:
            raise
        except Exception as exc:
            raise PrinterUnavailable("driver") from exc
        left, width = geometry(config, caps)
        _, height, dpi_x, dpi_y, _, _ = caps
        copies = int(config.get("copies", 1))
        if not 1 <= copies <= 3:
            raise ValueError("Ungültiges Druckprofil.")
        self.metrics = {}
        image = render(job["html"], dpi_x, width_mm=width*25.4/dpi_x, metrics=self.metrics)
        pages = list(sheets(image, width, height, dpi_x, dpi_y))

        def submit():
            with printer_dc(name) as dc:
                if capabilities(dc) != caps:
                    raise PrinterUnavailable("format")
                started = time.monotonic()
                try:
                    dc.StartDoc(f'ASIA MAI #{job["id"]}')
                    for _ in range(copies):
                        for page in pages:
                            dc.StartPage()
                            ImageWin.Dib(page).draw(dc.GetHandleOutput(),
                                                    (left, 0, left + width, page.height))
                            dc.EndPage()
                    dc.EndDoc()
                    self.metrics["windowsMs"] = round((time.monotonic()-started)*1000)
                except Exception:
                    try:
                        dc.AbortDoc()
                    except Exception:
                        pass
                    raise
        return submit
