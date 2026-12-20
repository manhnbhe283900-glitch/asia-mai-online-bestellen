"""Exercise the actual Python client over local HTTPS against Express and SQLite.
Only the hardware adapter and Windows DPAPI are replaced. No external traffic.
"""
import json
import os
from pathlib import Path
import secrets
import shutil
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "print-service"))
from worker import Journal, Worker, PrinterUnavailable, Server, POLL
from render import render, prime

APP = """
import fs from 'node:fs'
import https from 'node:https'
import {open} from './backend/db.js'
import {createApp} from './backend/app.js'
import {hashPassword} from './backend/auth.js'
const db=open(':memory:')
const {CERT,KEY,LOGIN,PRINT_TOKEN}=process.env
const app=createApp({db,adminHash:hashPassword(LOGIN),printToken:PRINT_TOKEN,
  now:()=>new Date(Date.parse('2026-12-16T17:07:00Z')+performance.now()),origin:'https://127.0.0.1'})
const srv=https.createServer({cert:fs.readFileSync(CERT),key:fs.readFileSync(KEY)},app)
srv.listen(0,'127.0.0.1',()=>console.log(srv.address().port))
"""


class TestPrinter:
    def __init__(self):
        self.online = False
        self.printed = []
        self.at = []

    def printers(self):
        return ["Testdrucker"]

    def health(self, profile):
        return "Testdrucker", True  # Loss after successful preflight.

    def prepare(self, job):
        if not self.online:
            raise PrinterUnavailable()
        html = job["html"]
        if "Testdruck" in html:
            assert "ABHOLUNG" in html and "SOFORT" in html
        else:
            assert "VORBESTELLUNG" in html and "20:07" in html and "HEUTE" in html
            assert "&lt;Test&gt;" in html and "LIEFERUNG" in html
        chromium = os.getenv("CHROMIUM_PATH") or shutil.which("chromium")
        self.metrics = {}
        image = render(html, 203, chromium, metrics=self.metrics)
        assert abs(image.width-424) <= 5 and image.getextrema() == (0, 255)
        def submit():
            self.at.append(time.monotonic())
            self.printed.append(job["id"])
        return submit


def check(url, root, env):
    tls = ssl.create_default_context(cafile=env["CERT"])

    def connection():
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=tls))

    client = Server(url, env["PRINT_TOKEN"])
    # Use the generated CA exclusively and a direct connection for this loopback test.
    import http.client
    client.connection = http.client.HTTPSConnection("127.0.0.1", int(url.split(":")[-1]),context=tls,timeout=10)
    headers = {"Content-Type": "application/json"}

    def request(path, data=None):
        body = json.dumps(data).encode() if data is not None else None
        req = urllib.request.Request(url + "/api/" + path, body, headers)
        with connection().open(req, timeout=8) as response:
            if "Set-Cookie" in response.headers:
                assert "Secure" in response.headers["Set-Cookie"]
                headers["Cookie"] = response.headers["Set-Cookie"].split(";")[0]
            return json.load(response)

    request("admin/login", {"password": env["LOGIN"]})
    challenge = request("admin/heartbeat", {"sound": True})["challenge"]
    assert request("admin/heartbeat", {"sound": True, "ack": challenge})["confirmed"]
    client.heartbeat(["Testdrucker"], "Testdrucker", 80, True)
    order = {"version": 1, "idempotencyKey": secrets.token_hex(20), "mode": "delivery",
             "customer": {"name": "Test", "phone": "040 0000", "email": "test@example.invalid",
                          "street": "Testweg", "house": "1", "zip": "21217", "area": "Meckelfeld"},
             "timing": {"type": "relative", "minutes": 120}, "total": 1650,
             "items": [{"id": "1", "quantity": 3, "note": "<Test>"}]}
    assert request("orders", order)["status"] == "accepted"
    printer = TestPrinter()
    path = root / "client.sqlite"
    for online in [False, True, True]:
        printer.online = online
        journal = Journal(path, bytes, bytes)
        try:
            worker = Worker(journal, client, printer)
            worker.tick()
            jobs = request("admin/orders")["jobs"]
            assert len(jobs) == 1
            assert jobs[0]["status"] == ("printed" if online else "claimed")
            assert printer.printed == ([jobs[0]["id"]] if online else [])
            if online:
                assert not journal.next() and journal.history()[0]["status"] == "printed"
            else:
                assert journal.next()["status"] == "waiting"
        finally:
            journal.db.close()
    # Burst of three test tickets through the real loopback TLS connection.
    journal = Journal(path, bytes, bytes)
    try:
        worker = Worker(journal, client, printer)
        # Idle preparation happens before the next receipt and is never reused.
        worker.tick()
        assert worker.idle and worker.delay <= POLL
        prime(203, os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        queued = time.monotonic()
        for _ in range(3):
            start = time.monotonic()
            assert request("admin/testprint", {})["ok"]
            print("Local testprint HTTP ms",round(1000*(time.monotonic()-start)))
        for n in range(3):
            if n:
                assert worker.delay == 0
            time.sleep(worker.delay)
            worker.tick()
            print("Local simulated job",worker.last_metrics, "burstToAdapterMs",
                  round(1000*(printer.at[-1]-queued)))
            assert worker.last_metrics["primed"] == (n == 0)
            assert worker.last_metrics["edgeMs"]==0 and worker.last_metrics["id"]==n+2
        worker.tick()
        assert printer.printed==[1,2,3,4]
        prime(203, os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        start = time.monotonic()
        assert request("admin/orders/1/reprint", {"jobId": 1})["ok"]
        time.sleep(worker.delay)
        worker.tick()
        print("Manual reprint to simulated adapter ms",round(1000*(printer.at[-1]-start)))
        assert printer.printed == [1,2,3,4,5]
        for _ in range(3):
            worker.tick()
        assert printer.printed == [1,2,3,4,5] and journal.next() is None
        assert all(j["status"]=="printed" for j in request("admin/orders")["jobs"])
    finally:
        journal.db.close()
    print("PASS  Local TLS, secure admin, real order and print API, client offline/restart, Chromium, one submission per job including three consecutive tickets, no replay")


def main():
    if not __debug__:
        raise RuntimeError("Enable assertions")
    with tempfile.TemporaryDirectory(prefix="asia-print-", dir=ROOT.parent) as tmp:
        root = Path(tmp)
        env = {k: os.environ[k] for k in ("PATH","SystemRoot","TEMP","TMP") if k in os.environ}
        env.update(KEY=str(root / "test.key"), CERT=str(root / "test.crt"),
                   LOGIN=secrets.token_urlsafe(24), PRINT_TOKEN=secrets.token_hex(32))
        subprocess.run(["openssl", "req", "-x509", "-nodes", "-newkey", "rsa:2048",
                        "-keyout", env["KEY"], "-out", env["CERT"], "-days", "1",
                        "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1"],
                       check=True, stderr=subprocess.PIPE)
        proc = subprocess.Popen(["node","--input-type=module","-e",APP], cwd=ROOT, env=env,
                                stdout=subprocess.PIPE, text=True)
        try:
            check("https://127.0.0.1:" + str(int(proc.stdout.readline())), root, env)
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    main()
