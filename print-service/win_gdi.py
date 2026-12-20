"""Small, typed Windows GDI binding. Does not require the separate MFC runtime."""
import ctypes as ct
from ctypes import wintypes as w


class DocInfo(ct.Structure):
    _fields_ = [("cbSize", w.INT), ("lpszDocName", w.LPCWSTR), ("lpszOutput", w.LPCWSTR),
                ("lpszDatatype", w.LPCWSTR), ("fwType", w.DWORD)]


class PrinterDC:
    def __init__(self, name):
        dll = ct.WinDLL("gdi32.dll", use_last_error=True)

        def bind(name, result, *args):
            fn = getattr(dll, name)
            fn.argtypes = args
            fn.restype = result
            return fn

        self._create = bind("CreateDCW", w.HDC, w.LPCWSTR, w.LPCWSTR, w.LPCWSTR, ct.c_void_p)
        self._start = bind("StartDocW", w.INT, w.HDC, ct.POINTER(DocInfo))
        self._caps = bind("GetDeviceCaps", w.INT, w.HDC, w.INT)
        self._ops = {key: bind(key, w.INT, w.HDC)
                     for key in ("DeleteDC", "StartPage", "EndPage", "EndDoc", "AbortDoc")}
        self.handle = self._create("WINSPOOL", name, None, None)
        if not self.handle:
            raise ct.WinError(ct.get_last_error())

    @staticmethod
    def _check(status):
        if status <= 0:
            raise ct.WinError(ct.get_last_error())

    def GetHandleOutput(self):
        return self.handle

    def GetDeviceCaps(self, index):
        result = self._caps(self.handle, index)
        if index != 112:  # PHYSICALOFFSETX may legitimately be zero
            self._check(result)
        return result

    def StartDoc(self, title):
        info = DocInfo(ct.sizeof(DocInfo), title, None, None, 0)
        job = self._start(self.handle, ct.byref(info))
        self._check(job)
        return job

    def StartPage(self):
        self._check(self._ops["StartPage"](self.handle))

    def EndPage(self):
        self._check(self._ops["EndPage"](self.handle))

    def EndDoc(self):
        self._check(self._ops["EndDoc"](self.handle))

    def AbortDoc(self):
        self._check(self._ops["AbortDoc"](self.handle))

    def DeleteDC(self):
        self._ops["DeleteDC"](self.handle)
        self.handle = None
