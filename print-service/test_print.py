"""Simulate the queue and, when available, render real Chromium receipt bitmaps."""
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch
from pathlib import Path

from worker import Journal, Worker, PrinterUnavailable, Server

ROOT = Path(__file__).resolve().parent.parent


class MockServer:
    def __init__(self):
        self.offer = {"id": 21, "html": "sensitive", "printer": {}}
        self.fail_once = False
        self.expired = False
        self.results = []
        self.ready = []

    def heartbeat(self, printers, *args):
        return {"name": "", "width": 80}

    def claim(self, printers, status, ready):
        self.ready.append(ready)
        if ready:
            job, self.offer = self.offer, None
            return job

    def allowed(self, number, printers, status):
        self.ready.append(False)
        return not self.expired

    def result(self, number, status, error):
        self.results.append((number, status))
        if self.fail_once:
            self.fail_once = False
            raise ConnectionError()


class MockPrinter:
    def __init__(self):
        self.offline = False
        self.crash = False
        self.output = []

    def printers(self):
        return ["Test"]

    def health(self, profile):
        return "Test", True  # Simulate the printer failing AFTER a good check.

    def prepare(self, job):
        if self.offline:
            raise PrinterUnavailable()

        def submit():
            self.output.append(job["id"])
            if self.crash:
                raise IOError("Interrupted")
        return submit


class QueueTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "test.sqlite"
        self.server = MockServer()
        self.printer = MockPrinter()
        self.start()

    def start(self):
        self.queue = Journal(self.db, bytes, bytes)
        self.addCleanup(self.queue.db.close)
        self.worker = Worker(self.queue, self.server, self.printer)

    def test_wait_offline_reconnect_after_restart(self):
        self.printer.offline = True
        self.worker.tick()
        self.worker.tick()
        self.assertEqual(self.server.ready, [True, False, False])
        self.assertFalse(self.printer.output)
        self.assertEqual(self.queue.next()["status"], "waiting")
        self.queue.db.close()
        self.printer.offline = False
        self.start()
        self.worker.tick()
        self.assertEqual(self.printer.output, [21])
        self.assertIsNone(self.queue.next())
        self.assertNotIn(b"sensitive", self.db.read_bytes())

    def test_lost_ack_and_duplicate_offer(self):
        duplicate = self.server.offer
        self.server.fail_once = True
        with self.assertRaises(ConnectionError):
            self.worker.tick()
        self.queue.db.close()
        self.start()
        self.worker.tick()
        self.server.offer = duplicate
        self.worker.tick()
        self.assertEqual(self.printer.output, [21])
        self.assertEqual(self.server.results, [(21, "printed")] * 3)

    def test_spooler_failure_and_repeat_offer(self):
        duplicate = self.server.offer
        self.printer.crash = True
        self.worker.tick()
        self.server.offer = duplicate
        self.worker.tick()
        self.assertEqual(self.printer.output, [21])
        self.assertEqual(self.server.results, [(21, "unknown")] * 2)

    def test_crash_in_the_middle(self):
        self.queue.receive(self.server.offer)
        self.queue.begin(21)
        self.queue.db.close()
        self.start()
        self.worker.tick()
        self.assertEqual(self.server.results, [(21, "unknown")])
        self.assertFalse(self.printer.output)

    def test_manual_cancel_while_offline(self):
        self.printer.offline = True
        self.worker.tick()
        self.assertTrue(self.queue.finish(21, "failed", "Abbruch", "waiting"))
        self.printer.offline = False
        self.worker.tick()
        self.assertEqual(self.server.results, [(21, "failed")])
        self.assertFalse(self.printer.output)

    def test_expired_after_outage(self):
        self.printer.offline = True
        self.worker.tick()
        self.server.expired = True
        self.printer.offline = False
        self.worker.tick()
        self.assertFalse(self.printer.output)
        self.assertFalse(self.server.results)
        self.assertIsNone(self.queue.next())
        self.assertEqual(self.queue.history()[0]["status"], "unknown")

    def test_require_secure_server(self):
        for url in ["http://localhost", "https://foo@bar", "https://host/path", "//host"]:
            with self.assertRaises(ValueError):
                Server(url, "example")
        self.assertEqual(Server("https://test.example/", "example").url, "https://test.example/api/print/")


@unittest.skipUnless(importlib.util.find_spec("playwright") and importlib.util.find_spec("PIL"),
                     "Playwright und Pillow erforderlich")
class SafetyTest(unittest.TestCase):
    def test_native_fallback_until_server_reports_clear(self):
        from alarm import BackupBell
        from threading import Event
        import secrets
        twice = Event()
        calls = []

        def play():
            calls.append(1)
            if len(calls) >= 2:
                twice.set()

        bell = BackupBell(play, 0.02)
        client = Server("https://example.invalid", secrets.token_hex(32), bell)
        client.post = lambda *a: {"name": "", "width": 80, "alarm": True}
        self.assertEqual(client.heartbeat([]), {"name": "", "width": 80})
        stop = bell.stop
        client.heartbeat([])
        self.assertIs(stop, bell.stop)
        self.assertTrue(twice.wait(2))
        client.post = lambda *a: {"alarm": False}
        client.heartbeat([])
        self.assertTrue(stop.is_set())

    def test_expiry_during_slow_render_prevents_submission(self):
        with tempfile.TemporaryDirectory() as temp:
            journal = Journal(Path(temp) / "test.sqlite", bytes, bytes)
            self.addCleanup(journal.db.close)
            server = MockServer()
            printer = MockPrinter()
            original = printer.prepare

            def slow(job):
                server.expired = True
                return original(job)

            printer.prepare = slow
            Worker(journal, server, printer).tick()
            self.assertEqual(printer.output, [])
            self.assertEqual(journal.history()[0]["status"], "unknown")


class WindowsAdapterTest(unittest.TestCase):
    def test_edges_are_absolute_and_driver_status_recovers(self):
        printer = MagicMock()
        with patch.dict(sys.modules, {"win32print": printer, "win32crypt": MagicMock()}):
            import windows_adapter as adapter
        profile = dict(width=80, left=23, right=4)
        for offset, available in ((0, 640), (32, 576), (41, 545), (56, 530)):
            caps = (available, 2000, 203, 203, 640, offset)
            x, width = adapter.geometry(profile, caps)
            self.assertEqual(x+offset, 184)
            self.assertLessEqual((x+width+offset)*25.4/203, 76)
            self.assertLessEqual(x+width, available)
            if available >= 576:
                self.assertEqual(width,423)
        with self.assertRaises(ValueError):
            adapter.geometry(profile,(384,2000,203,203,464,40))
        dc = MagicMock()
        dc.GetDeviceCaps.side_effect = {8:576,10:3000,88:203,90:203,110:640,112:32}.__getitem__
        with patch.object(adapter, "win32print",printer), patch.object(adapter,"PrinterDC",return_value=dc):
            driver = adapter.WindowsPrinter("Test")
            for flags, problem in [(0x80,"offline"), (0x10,"paper"), (0x400000,"cover"),
                                   (1,"paused"),(0x200,""),(0x400,""),(0,"")]:
                printer.GetPrinter.return_value = {"Status":flags, "Attributes":0}
                self.assertEqual(driver.health(profile)[1],not problem)
                self.assertEqual(driver.issue,problem)
            self.assertEqual(driver.geometry,[80.08,23.02,52.93])

    def test_driver_preflight_and_copies(self):
        # Use the actual GDI submission path with an in-memory printer DC.
        from PIL import Image
        printer = MagicMock()
        printer.EnumPrinters.return_value = [{"pPrinterName": "Test"}]
        printer.GetPrinter.return_value = {"Status": 0x80, "Attributes": 0}
        dc = MagicMock()
        dc.GetDeviceCaps.side_effect = {8: 384, 10: 2000, 88: 203, 90: 203, 110:464, 112:40}.__getitem__
        with patch.dict(sys.modules, {"win32print": printer, "win32crypt": MagicMock()}):
            import windows_adapter as adapter
            context = patch.object(adapter, "PrinterDC", return_value=dc)
            self.addCleanup(context.stop)
            context.start()
            driver = adapter.WindowsPrinter("Test")
            job = {"id": 13, "html": "test", "printer": {"width": 58, "copies": 2}}
            self.assertEqual(driver.health(job["printer"]), ("Test", False))
            with self.assertRaises(PrinterUnavailable):
                driver.prepare(job)
            printer.GetPrinter.return_value["Status"] = 0
            self.assertEqual(driver.health(job["printer"]), ("Test", True))
            with patch.object(adapter, "render", return_value=Image.new("L", (384, 1024))), \
                    patch.object(adapter.ImageWin, "Dib") as dib:
                submit = driver.prepare(job)
                dc.StartDoc.assert_not_called()
                submit()
                dc.StartDoc.assert_called_once_with("ASIA MAI #13")
                self.assertEqual(dc.StartPage.call_count, 2)
                self.assertEqual(dib.return_value.draw.call_count, 2)
                self.assertEqual(dc.EndPage.call_count, 2)
                dc.EndDoc.assert_called_once()
                job["printer"]["width"] = 80
                with self.assertRaises(ValueError):
                    driver.prepare(job)


def sample_html(width):
    js = """
        import { receiptHTML } from './src/receipt.js';
        const item = {id:'M5', name:'Gebratene Nudeln', quantity:2, options:['mit Gemüse und Huhn'],
            total:2160, note:'Ohne Zwiebeln, bitte.'};
        const now = new Date();
        console.log(receiptHTML({id:42, mode:'delivery', timing:{type:'fixed'},
           createdAt:now, dueAt:new Date(+now+86400000),
           customer:{name:'Beispiel Test',phone:'040 000000',street:'Teststraße',house:'1',
                     zip:'21217',area:'Meckelfeld'},
           items:[item,item],total:4320
        }, { width:Number(process.argv[1]),size:10,font:'Arial' }, now))
    """
    return subprocess.check_output(["node", "--input-type=module", "-e", js, str(width)],
                                   cwd=ROOT, encoding="utf-8")


@unittest.skipUnless((os.getenv("CHROMIUM_PATH") or shutil.which("chromium") or sys.platform == "win32") and
                     importlib.util.find_spec("playwright") and importlib.util.find_spec("PIL")
                     and shutil.which("node"), "Chromium, Playwright, Pillow und Node erforderlich")
class RasterTest(unittest.TestCase):
    def test_warm_renderer_and_long_lines(self):
        from render import render, shutdown
        html = sample_html(80).replace("Beispiel Test", "ExtremLangerName"*7).replace(
            "Ohne Zwiebeln, bitte.", "Viel Gemüse! " * 22).replace("Gebratene Nudeln", "LangeNudeln"*12)
        chromium = os.getenv("CHROMIUM_PATH") or shutil.which("chromium")
        shutdown()
        elapsed = []
        for n in range(4):
            metrics = {}
            bitmap = render(html,203,chromium,53,metrics)
            self.assertLessEqual(abs(bitmap.width - 424), 5)
            self.assertGreater(bitmap.height, 1600)
            if n:
                self.assertEqual(metrics["edgeMs"],0)
            elapsed.append(metrics)
        print("Chromium ms",elapsed)
        shutdown()

    def test_render_rolls_and_split_without_loss(self):
        from render import render, sheets
        for width, requested in [(58, 384), (80, 576)]:
            with self.subTest(width=width):
                image = render(sample_html(width), 203, os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
                self.assertLessEqual(abs(image.width - requested), 5)
                bitmap = list(sheets(image, requested, 500, 203, 203))
                self.assertGreater(len(bitmap), 1)
                self.assertEqual(sum(p.height for p in bitmap), round(image.height * requested / image.width))
                self.assertTrue(all(p.height <= 500 and p.width == requested for p in bitmap))
                header = bitmap[0].crop((0, 0, requested, 56)).convert("L")
                self.assertEqual(header.getextrema(), (0, 255))
                self.assertGreater(header.histogram()[0], requested * 28)


if __name__ == "__main__":
    unittest.main()
