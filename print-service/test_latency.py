"""Latency and safety regression tests. No connection to a Windows device."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch
from PIL import Image

from worker import Journal, Server, Worker, POLL
from test_print import MockPrinter, MockServer


class PollTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.queue = Journal(Path(temp.name) / "queue.sqlite", bytes, bytes)
        self.addCleanup(self.queue.db.close)

    def test_idle_traffic_and_no_pause_in_burst(self):
        clock = [0.]
        events = []
        server = Server("https://example.invalid", "test")
        printer = MockPrinter()
        offered = []

        def response(path, data):
            events.append(path)
            server.requests.append(clock[0])
            if path == "heartbeat":
                return {"name": "", "width": 80, "protocol": 3}
            if path.endswith("/result"):
                return {"ok": True}
            if not data["ready"]:
                return {"allowed": True}
            return {"job": offered.pop(0) if offered else None}

        server.post = response
        with patch("worker.time.monotonic", side_effect=lambda: clock[0]):
            worker = Worker(self.queue, server, printer)
            while clock[0] < 60:
                worker.tick()
                self.assertAlmostEqual(worker.delay, POLL)
                clock[0] += worker.delay
            self.assertLess(len(events), 270)
            self.assertGreaterEqual(events.count("claim"), 180)
            self.assertGreaterEqual(events.count("heartbeat"), 58)
            offered.extend({"id": i, "printer": {}, "html": ""} for i in range(1, 51))
            for _ in range(3):
                worker.tick()
                self.assertEqual(worker.delay, 0)
            self.assertEqual(printer.output, [1, 2, 3])
            # Stress even a zero-time fake driver. Heartbeats still have headroom.
            for _ in range(90):
                worker.tick()
                if worker.delay:
                    break
            self.assertLess(len(server.requests), 290)
            self.assertTrue(offered)
            clock[0] += 62
            worker.tick()
            self.assertEqual(printer.output, list(range(1, len(printer.output)+1)))

    def test_fast_poll_still_checks_the_printer_and_renews_a_deferred_claim(self):
        server = MockServer()
        job, server.offer = server.offer, None
        printer = MockPrinter()
        worker = Worker(self.queue, server, printer)
        worker.tick()
        printer.offline = True
        server.offer = job
        worker.tick()
        self.assertEqual(self.queue.next()["status"], "waiting")
        self.assertEqual(server.ready, [True, True, False])
        self.assertFalse(printer.output)
        printer.offline = False
        worker.tick()
        self.assertEqual(printer.output, [21])
        self.assertEqual(server.ready[-2:], [False, False])
        self.assertEqual(worker.last_metrics["resumed"], True)

    def test_single_dc_only_after_approval_startdoc_and_always_release(self):
        printer = MagicMock()
        with patch.dict(sys.modules, {"win32print": printer, "win32crypt": MagicMock()}):
            import windows_adapter as adapter
        printer.EnumPrinters.return_value = [{"pPrinterName": "Test"}]
        printer.GetPrinter.return_value = {"Status": 0, "Attributes": 0}
        driver = adapter.WindowsPrinter("Test")
        dc = MagicMock()
        dc.GetDeviceCaps.side_effect = {8:576,10:3000,88:203,90:203,110:640,112:32}.__getitem__
        dc.StartDoc.return_value = 31
        with patch.object(adapter, "win32print", printer), patch.object(adapter, "PrinterDC",return_value=dc) as create, \
             patch.object(adapter,"render",return_value=Image.new("L",(424,655))), patch.object(adapter.ImageWin,"Dib"):
            server = MockServer()
            server.offer["printer"] = {"width":80}
            server.expired = True
            worker = Worker(self.queue, server, driver)
            worker.tick()
            dc.StartDoc.assert_not_called()
            self.assertEqual(self.queue.history()[0]["status"], "unknown")
            self.assertEqual(create.call_count, dc.DeleteDC.call_count)
            server.expired = False
            server.offer = {"id":22, "html":"private", "printer":{"width":80}}
            def begin(title):
                self.assertEqual(self.queue.next()["status"], "printing")
                self.assertEqual(server.ready[-1], False)
                return 31
            dc.StartDoc.side_effect = begin
            worker.tick()
            dc.StartDoc.assert_called_once_with("ASIA MAI #22")
            self.assertEqual(create.call_count, dc.DeleteDC.call_count)
            self.assertEqual(worker.last_metrics["spoolId"], 31)
            for key in ["dcMs","startDocMs","endDocMs","drawMs","statusMs","windowsMs","allowedMs","ackMs"]:
                self.assertGreaterEqual(worker.last_metrics[key],0)
            self.assertNotIn("private", str(worker.last_metrics))
            # Driver accepts bytes but EndDoc fails. Do not retry even on a duplicate offer.
            dc.EndDoc.side_effect = IOError("spool")
            for _ in range(2):
                server.offer = {"id":23,"html":"","printer":{"width":80}}
                worker.tick()
            self.assertEqual(dc.StartDoc.call_count,2)
            self.assertEqual(create.call_count,dc.DeleteDC.call_count)
            self.assertEqual(server.results[-1], (23,"unknown"))

    def test_disconnect_before_start_releases_dc_and_never_resubmits_after_lost_ack(self):
        server = MockServer()
        printer = MockPrinter()
        submit = MagicMock()
        printer.prepare = lambda job: submit
        worker = Worker(self.queue,server,printer)
        with patch.object(server,'allowed',side_effect=ConnectionError()):
            with self.assertRaises(ConnectionError):
                worker.tick()
        submit.close.assert_called_once()
        submit.assert_not_called()
        self.assertEqual(self.queue.next()["status"],"waiting")
        server.fail_once = True
        with self.assertRaises(ConnectionError):
            worker.tick()
        worker.tick()
        submit.assert_called_once()
        self.assertIsNone(self.queue.next())


class BackupTest(unittest.TestCase):
    def test_backup_copies_only_recovery_files_and_aborts_on_verification_error(self):
        from installer import backup_before_update as update
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            home = path / 'AsiaMaiPrint'
            home.mkdir()
            program = path / 'program'
            program.mkdir()
            (program / 'worker.py').write_bytes(b"old")
            (home / 'timing.log').write_bytes(b"skip")
            for name in ('queue-123.sqlite','queue-123.sqlite-wal','config.dat'):
                (home / name).write_bytes(b"encrypted")
            update.snapshot(home, program)
            backups = path / 'AsiaMaiPrint-Backups'
            original, = list(backups.iterdir())
            self.assertEqual((original / 'code' / 'worker.py').read_bytes(), b"old")
            self.assertEqual(len(list((original/'data').iterdir())), 3)
            with patch.object(update, "fingerprint", side_effect=[b"a",b"b"]):
                with self.assertRaises(IOError):
                    update.snapshot(home, program)
            self.assertEqual(list(backups.iterdir()),[original])
            self.assertEqual((home/'queue-123.sqlite').read_bytes(), b"encrypted")


if __name__ == "__main__":
    unittest.main()
