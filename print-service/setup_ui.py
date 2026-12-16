"""Per-user setup panel for the bundled x64 runtime. No command-line secrets."""
import ctypes
import ctypes.wintypes
import json
import msvcrt
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError

import win32api
import win32con as c
import win32gui as gui

from service import HOME, CONFIG, LAST, STOP, configure, decrypt, WindowsPrinter, startup_link

APP = Path(__file__).resolve().parent
TITLE = "ASIA MAI  |  Print Service"


def running():
    with (HOME / "run.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return True
        msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
        return False


def launch():
    if not CONFIG.exists() or running():
        return
    subprocess.Popen([str(Path(sys.executable).with_name("pythonw.exe")),
                      "-B", str(APP / "service.py"), "run"], cwd=APP)


class Panel:
    def __init__(self):
        self.de = False
        self.labels = {}
        self.fonts = []
        self.ready = False
        self.old = {}
        if CONFIG.exists():
            try:
                self.old = json.loads(decrypt(CONFIG.read_bytes()))
            except Exception:
                pass
        self.instance = win32api.GetModuleHandle(None)
        wc = gui.WNDCLASS()
        wc.lpszClassName = "AsiaMaiPrintPanel"
        wc.hInstance = self.instance
        wc.lpfnWndProc = self.events
        wc.hCursor = gui.LoadCursor(0, c.IDC_ARROW)
        wc.hbrBackground = c.COLOR_WINDOW + 1
        gui.RegisterClass(wc)
        width, height = 602, 648
        self.hwnd = gui.CreateWindowEx(0, wc.lpszClassName, TITLE,
            c.WS_CAPTION | c.WS_SYSMENU | c.WS_MINIMIZEBOX,
            max(0, (win32api.GetSystemMetrics(0) - width) // 2),
            max(0, (win32api.GetSystemMetrics(1) - height) // 2),
            width, height, 0, 0, self.instance, None)
        self.brand = self.control("STATIC", "ASIA MAI", 24, 15, 290, 38, size=28, bold=True)
        self.control("BUTTON", ("Deutsch", "Tiếng Việt"), 445, 16, 117, 36, 10)
        self.control("STATIC", ("Cài máy in Bon", "Bondrucker einrichten"), 26, 54, 530, 26, bold=True)
        self.control("STATIC", ("1. Chọn máy in Windows", "1. Windows-Drucker auswählen"),
                     26, 95, 490, 26)
        self.printer = self.control("COMBOBOX", "", 26, 123, 407, 260, 20,
                                    c.CBS_DROPDOWNLIST | c.WS_VSCROLL)
        self.control("BUTTON", ("Tải lại", "Aktualisieren"), 443, 120, 119, 36, 11)
        self.control("STATIC", ("2. Địa chỉ website của quán", "2. HTTPS-Adresse des Restaurants"),
                     26, 171, 520, 25)
        self.url = self.control("EDIT", self.old.get("url", "https://"), 26, 197, 536, 35,
                                21, c.ES_AUTOHSCROLL)
        self.control("STATIC", ("3. Khóa kết nối máy in (PRINT_TOKEN)", "3. Druckschlüssel (PRINT_TOKEN)"),
                     26, 246, 530, 25)
        self.token = self.control("EDIT", "", 26, 273, 536, 35, 22, c.ES_PASSWORD | c.ES_AUTOHSCROLL)
        self.control("STATIC", ("Để trống để giữ khóa cũ trên cùng website.", "Leer lassen, um den bisherigen Schlüssel zu behalten.")
                     if self.old else ("Dùng khóa máy in, khác với mật khẩu Admin.", "Separater Schlüssel, kein Admin-Kennwort."),
                     26, 314, 534, 24, size=15)
        self.auto = self.control("BUTTON", ("Tự chạy khi đăng nhập Windows", "Bei Windows-Anmeldung starten"),
                                 26, 344, 530, 30, 23, c.BS_AUTOCHECKBOX)
        gui.SendMessage(self.auto, c.BM_SETCHECK, int(not self.old or startup_link().exists()), 0)
        self.save = self.control("BUTTON", ("Lưu và chạy", "Speichern und starten"),
                                 26, 389, 232, 46, 12, c.BS_DEFPUSHBUTTON, bold=True)
        self.control("BUTTON", ("Chạy", "Starten"), 270, 389, 132, 46, 13)
        self.control("BUTTON", ("Dừng", "Stoppen"), 412, 389, 150, 46, 14)
        self.status = self.control("STATIC", "", 26, 455, 536, 64, bold=True)
        self.control("BUTTON", ("Máy in Windows", "Windows-Drucker"), 26, 531, 180, 39, 15)
        self.control("BUTTON", ("Lịch sử in", "Druckverlauf"), 216, 531, 164, 39, 16)
        self.control("BUTTON", ("Đóng", "Schließen"), 390, 531, 172, 39, 17)
        self.control("STATIC", ("Đóng cửa sổ này vẫn giữ dịch vụ đang chạy.", "Beim Schließen läuft der Druckdienst weiter."),
                     26, 578, 536, 21, size=14)
        self.refresh_printers()
        self.ready = True
        self.status_text()
        ctypes.windll.user32.SetTimer(ctypes.c_void_p(self.hwnd), 1, 2000, None)
        gui.ShowWindow(self.hwnd, c.SW_SHOWNORMAL)
        gui.UpdateWindow(self.hwnd)

    def control(self, kind, texts, x, y, width, height, ident=0, flags=0, size=17, bold=False):
        text = texts[0] if isinstance(texts, tuple) else texts
        style = c.WS_CHILD | c.WS_VISIBLE | flags | (c.WS_TABSTOP if ident else 0)
        ex = c.WS_EX_CLIENTEDGE if kind == "EDIT" else 0
        hwnd = gui.CreateWindowEx(ex, kind, text, style, x, y, width, height,
                                   self.hwnd, ident, self.instance, None)
        font = gui.LOGFONT()
        font.lfFaceName, font.lfHeight, font.lfWeight = "Segoe UI", -size, 700 if bold else 400
        handle = gui.CreateFontIndirect(font)
        self.fonts.append(handle)
        gui.SendMessage(hwnd, c.WM_SETFONT, handle, 1)
        if isinstance(texts, tuple):
            self.labels[hwnd] = texts
        return hwnd

    def say(self, vi, de, error=False):
        gui.MessageBox(self.hwnd, de if self.de else vi, TITLE,
                       c.MB_OK | (c.MB_ICONWARNING if error else c.MB_ICONINFORMATION))

    def refresh_printers(self):
        gui.SendMessage(self.printer, c.CB_RESETCONTENT, 0, 0)
        try:
            self.devices = WindowsPrinter("").printers()
        except Exception:
            self.devices = []
        for name in self.devices:
            gui.SendMessage(self.printer, c.CB_ADDSTRING, 0, name)
        selected = self.old.get("printer")
        index = self.devices.index(selected) if selected in self.devices else -1
        gui.SendMessage(self.printer, c.CB_SETCURSEL, index, 0)

    def status_text(self):
        if running():
            text = "Dienst läuft. Den Status im Dashboard prüfen." if self.de else "Đang chạy. Kiểm tra kết nối trong Admin."
            if LAST.exists():
                try:
                    stamp = time.strftime("%H:%M:%S", time.localtime(LAST.stat().st_mtime))
                    text += ("\nLetzter lokaler Status um " if self.de else "\nCập nhật trên máy lúc ") + stamp
                except OSError:
                    pass
        elif not self.devices:
            text = ("Druckertreiber installieren und aktualisieren." if self.de else
                    "Chưa tìm thấy máy in. Cài driver rồi bấm Tải lại.")
        elif not self.old:
            text = ("Drucker, HTTPS-Adresse und Schlüssel eintragen." if self.de else
                    "Chọn máy in, nhập địa chỉ HTTPS và khóa kết nối.")
        else:
            text = "Druckdienst gestoppt." if self.de else "Dịch vụ đã dừng."
        gui.SetWindowText(self.status, text)
        gui.EnableWindow(self.save, not running())

    def pair(self):
        if running():
            return
        index = gui.SendMessage(self.printer, c.CB_GETCURSEL, 0, 0)
        if not 0 <= index < len(self.devices):
            return self.say("Hãy chọn máy in Bon đã cài driver.", "Bitte den Bondrucker auswählen.", True)
        url = gui.GetWindowText(self.url).strip().rstrip("/")
        token = gui.GetWindowText(self.token).strip()
        if not token and url == self.old.get("url"):
            token = self.old["token"]
        if len(token) < 32 or not token.isascii():
            return self.say("Nhập khóa PRINT_TOKEN của máy chủ.", "Bitte den PRINT_TOKEN eingeben.", True)
        gui.SetWindowText(self.status, "Verbindung wird geprüft …" if self.de else "Đang kiểm tra kết nối…")
        gui.UpdateWindow(self.status)
        gui.EnableWindow(self.save, False)
        try:
            configure(url, token, self.devices[index], bool(gui.SendMessage(self.auto, c.BM_GETCHECK, 0, 0)))
            gui.SetWindowText(self.token, "")
            self.old = {"url": url, "token": token, "printer": self.devices[index]}
            launch()
            self.say("Đã lưu. Vào Admin → Máy in Bon → In thử và kiểm tra giấy.",
                     "Gespeichert. Im Dashboard unter Bon-Drucker einen Testdruck prüfen.")
        except HTTPError as exc:
            self.say(f"Máy chủ trả lỗi {exc.code}. Kiểm tra địa chỉ và khóa.",
                     f"Serverfehler {exc.code}. Adresse und Schlüssel prüfen.", True)
        except (URLError, TimeoutError):
            self.say("Không kết nối được. Kiểm tra Internet, HTTPS và chứng chỉ.",
                     "Keine Verbindung. Internet, HTTPS und Zertifikat prüfen.", True)
        except ValueError:
            self.say("Kiểm tra máy in và địa chỉ https:// của quán, bỏ đuôi /admin.",
                     "Drucker und HTTPS-Adresse ohne /admin prüfen.", True)
        finally:
            self.status_text()

    def command(self, ident):
        if ident == 10:
            self.de = not self.de
            for window, labels in self.labels.items():
                gui.SetWindowText(window, labels[int(self.de)])
        elif ident == 11:
            self.refresh_printers()
        elif ident == 12:
            self.pair()
        elif ident == 13:
            if CONFIG.exists():
                launch()
            else:
                self.say("Vui lòng cài đặt trước.", "Bitte zuerst einrichten.", True)
        elif ident == 14 and running():
            if gui.MessageBox(self.hwnd,
                              "Dienst stoppen?" if self.de else "Dừng dịch vụ in tại quầy?",
                              TITLE, c.MB_YESNO | c.MB_ICONWARNING) == c.IDYES:
                STOP.touch()
        elif ident == 15:
            os.startfile("ms-settings:printers")
        elif ident == 16:
            os.startfile(str(APP / "Status.cmd"))
        elif ident == 17:
            gui.DestroyWindow(self.hwnd)
            return
        self.status_text()

    def events(self, hwnd, message, wp, lp):
        if message == c.WM_DESTROY:
            self.ready = False
            gui.PostQuitMessage(0)
            return 0
        if self.ready:
            if message == c.WM_CTLCOLORSTATIC:
                gui.SetBkMode(wp, c.TRANSPARENT)
                gui.SetTextColor(wp, win32api.RGB(181, 34, 34) if lp == self.brand else win32api.RGB(36, 38, 35))
                return gui.GetSysColorBrush(c.COLOR_WINDOW)
            try:
                if message == c.WM_COMMAND and (wp >> 16) == c.BN_CLICKED:
                    self.command(wp & 0xFFFF)
                    return 0
                if message == c.WM_TIMER:
                    self.status_text()
                    return 0
            except Exception:
                self.say("Không thể thao tác. Kiểm tra cài đặt và quyền Windows.",
                         "Einrichtung und Windows-Berechtigungen prüfen.", True)
                return 0
        return gui.DefWindowProc(hwnd, message, wp, lp)

    def run(self):
        msg = ctypes.wintypes.MSG()
        user = ctypes.windll.user32
        while user.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            if not user.IsDialogMessageW(ctypes.c_void_p(self.hwnd), ctypes.byref(msg)):
                user.TranslateMessage(ctypes.byref(msg))
                user.DispatchMessageW(ctypes.byref(msg))
        for font in self.fonts:
            gui.DeleteObject(font)


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(1 if running() or gui.FindWindow("AsiaMaiPrintPanel", TITLE) else 0)
    try:
        Panel().run()
    except Exception as exc:
        gui.MessageBox(0, "Lỗi khởi động / Startfehler · " + type(exc).__name__, TITLE, c.MB_ICONERROR)
        raise
