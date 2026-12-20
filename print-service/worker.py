"""Small durable print consumer. The Windows-specific adapter is injected at startup."""
from collections import deque
import json
import time
import http.client
from urllib.error import HTTPError
import sqlite3
import urllib.parse
import urllib.request


POLL = 0.32
HEARTBEAT = 3 * POLL


def ms(start):
    return round((time.monotonic() - start) * 1000)


class PrinterUnavailable(Exception):
    """Known failure *before* submitting to the spooler. Safe to wait."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("Keine Umleitung des Druckzugangs zulässig.")


class Server:
    def __init__(self, base_url, token, alarm=None):
        self.alarm = alarm
        parsed = urllib.parse.urlsplit(base_url)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
                or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
            raise ValueError("Bitte die HTTPS-Adresse ohne Pfad eingeben.")
        if not token or any(char.isspace() for char in token):
            raise ValueError("Druckschlüssel fehlt oder enthält Leerzeichen.")
        self.url = base_url.rstrip("/") + "/api/print/"
        self.token = token
        self.opener = None
        self.connection = http.client.HTTPSConnection(parsed.hostname, parsed.port, timeout=12)
        self.issue = ""
        self.geometry = None
        # The existing backend shares 360 requests/min across all print routes.
        # Reserve capacity for heartbeats, renewals and acknowledgements even in a burst.
        self.requests = deque(maxlen=360)

    def can_claim(self):
        cutoff = time.monotonic() - 61
        while self.requests and self.requests[0] <= cutoff:
            self.requests.popleft()
        return len(self.requests) < 280

    def post(self, path, data):
        self.requests.append(time.monotonic())
        request = urllib.request.Request(
            self.url + path, json.dumps(data).encode(), method="POST",
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
        )
        # Keep a TLS session across polls. Never replay a POST automatically.
        if self.opener is not None:
            with self.opener.open(request, timeout=12) as res:
                return json.loads(res.read(8 * 1024 * 1024))
        try:
            self.connection.request("POST", request.selector, request.data, request.headers)
            with self.connection.getresponse() as res:
                if res.status != 200:
                    raise HTTPError(self.url + path, res.status, "HTTP error", res.headers, None)
                raw = res.read(8 * 1024 * 1024 + 1)
                if len(raw) > 8 * 1024 * 1024:
                    raise ValueError("Antwort zu groß")
                return json.loads(raw)
        except Exception:
            self.connection.close()
            raise

    def heartbeat(self, printers, selected="", width=None, ready=False):
        state = self.post("heartbeat", {"protocol": 3, "issue": self.issue, "geometry": self.geometry,
                                        "printers": printers, "selected": selected,
                                        "width": width, "ready": ready})
        alarm = state.pop("alarm", None)
        if self.alarm and isinstance(alarm, bool):
            self.alarm.update(alarm)
        return state

    def claim(self, printers, status, ready):
        return self.post("claim", {"protocol": 3, "printers": printers, "status": status, "ready": ready})["job"]

    def allowed(self, number, printers, status):
        response = self.post("claim", {"protocol": 3, "printers": printers, "status": status, "ready": False,
                                       "waitingId": number})
        return response["allowed"] is True

    def result(self, number, status, error):
        response = self.post(f"{number}/result", {"status": status, "error": error})
        if response.get("ok") is not True:
            raise ValueError("Quittung fehlt.")


class Journal:
    # Rows for finished IDs remain as tombstones. Customer data is removed as
    # soon as the job reaches a terminal state, even if the network is down.
    def __init__(self, path, encrypt, decrypt):
        self.encrypt, self.decrypt = encrypt, decrypt
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA secure_delete=ON")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("""
            CREATE TABLE IF NOT EXISTS jobs(
                id INTEGER PRIMARY KEY,
                payload BLOB,
                status TEXT NOT NULL,
                message TEXT NOT NULL DEFAULT '',
                acknowledged INTEGER NOT NULL DEFAULT 0,
                updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )""")

    def resume(self):
        # Called only by the owner of the process lock.
        with self.db:
            self.db.execute("""
                UPDATE jobs SET status='unknown', payload=NULL,
                    message='Während Druck unterbrochen. Ausgabe prüfen.',
                    updated=CURRENT_TIMESTAMP WHERE status='printing'""")

    def receive(self, job):
        number = job["id"]
        if type(number) is not int or number < 1:
            raise ValueError("Ungültige Auftragsnummer.")
        with self.db:
            self.db.execute("""
                INSERT INTO jobs(id, payload, status) VALUES (?, ?, 'waiting')
                ON CONFLICT(id) DO UPDATE SET acknowledged=0""",
                (number, self.encrypt(json.dumps(job).encode())))

    def next(self):
        return self.db.execute("SELECT * FROM jobs WHERE acknowledged=0 ORDER BY id LIMIT 1").fetchone()

    def payload(self, row):
        return json.loads(self.decrypt(row["payload"]))

    def begin(self, number):
        with self.db:
            return self.db.execute("""
                UPDATE jobs SET status='printing', updated=CURRENT_TIMESTAMP
                WHERE id=? AND status='waiting'""", (number,)).rowcount == 1

    def finish(self, number, state, message="", expected="printing"):
        with self.db:
            return self.db.execute("""
                UPDATE jobs SET payload=NULL, status=?, message=?, updated=CURRENT_TIMESTAMP
                WHERE id=? AND status=?""", (state, message, number, expected)).rowcount == 1

    def confirm(self, number):
        with self.db:
            self.db.execute("UPDATE jobs SET acknowledged=1 WHERE id=?", (number,))

    def history(self):
        return self.db.execute("""
            SELECT id,status,message,acknowledged,datetime(updated,'localtime') AS dt
            FROM jobs ORDER BY updated DESC,id DESC LIMIT 25""").fetchall()


class Worker:
    def __init__(self, journal, server, adapter):
        self.journal, self.server, self.adapter = journal, server, adapter
        self.profile = None
        self.last_metrics = None
        self.issue = ""
        self.journal.resume()
        self.next_health = 0
        self.printers = []
        self.delay = HEARTBEAT
        self.last_probe = {}

    def still_held(self, number, status):
        # A disconnected PC may have missed a timeout and a manual reprint.
        # Require a positive server answer before releasing a deferred job.
        if self.server.allowed(number, self.printers, status):
            return True
        if self.journal.finish(number, "unknown", "Freigabe erloschen. Ausgabe prüfen.", "waiting"):
            self.journal.confirm(number)
        return False

    def heartbeat(self, printers):
        # Never interpret a list of installed devices as evidence of readiness.
        if self.profile is None:
            self.profile = self.server.heartbeat(printers)
        selected, ok = self.adapter.health(self.profile)
        ready = bool(ok and selected in printers)
        self.issue = getattr(self.adapter, "issue", "") if selected in printers else "missing"
        self.server.issue = self.issue
        self.server.geometry = getattr(self.adapter, "geometry", None)
        profile = self.server.heartbeat(printers, selected, self.profile["width"], ready)
        if isinstance(self.server, Server) and profile.get("protocol") != 3:
            self.issue = "update"
            return False
        if profile != self.profile:
            self.issue = "profile"
            self.profile = profile
            return False
        return ready

    def tick(self):
        started = time.monotonic()
        self.last_metrics = None
        self.idle = False
        self.delay = HEARTBEAT
        try:
            return self._step(started)
        except Exception:
            self.next_health = 0
            raise

    def _step(self, started):
        # Poll for work between full readiness reports. No cached check is
        # ever sent as a fresh heartbeat or used to submit to Windows.
        row = self.journal.next()
        if row is not None or started >= self.next_health:
            self.next_health = 0
            try:
                self.printers = self.adapter.printers()
            except Exception:
                self.printers = []
            probed = time.monotonic()
            ready = self.heartbeat(self.printers)
            self.last_probe = {"enumMs": round((probed-started)*1000), "healthMs": ms(probed),
                               **getattr(self.adapter, "probe", {})}
            if ready:
                self.next_health = started + HEARTBEAT
        else:
            ready = True
        printers = self.printers
        # Never claim a second job while the first is waiting for its printer.
        deferred = row is not None
        if row is None:
            if not ready:
                return {"format": "Papierformat oder Ränder prüfen.", "offline": "Drucker offline.",
                        "paused": "Drucker angehalten.", "paper": "Papier fehlt oder Papierstau.",
                        "cover": "Abdeckung offen.", "missing": "Drucker nicht gefunden.",
                        "driver": "Druckertreiber prüfen.", "update": "Server aktualisieren.",
                        "profile": "Druckprofil wird aktualisiert."}.get(self.issue, "Drucker oder Papier prüfen.")
            if isinstance(self.server, Server) and not self.server.can_claim():
                return "Bereit"
            claim_start = time.monotonic()
            job = self.server.claim(printers, "Bereit", ready=True)
            if job is None:
                self.idle = True
                self.delay = max(0.0, POLL - (time.monotonic() - started))
                return "Bereit"
            claim_ms = round((time.monotonic()-claim_start)*1000)
            self.journal.receive(job)
            row = self.journal.next()

        number = row["id"]
        if row["status"] == "printing":
            # A local disk error could interrupt the previous final write.
            self.journal.resume()
            row = self.journal.next()
        if row["status"] == "waiting":
            state = f"Auftrag {number} wartet. Drucker oder Papier prüfen."
            expired = f"Auftrag {number} nicht mehr freigegeben. Ausgabe prüfen."
            if deferred and not self.still_held(number, state):
                return expired
            if not ready:
                return state
            try:
                # The adapter must not send anything to the printer here.
                payload = self.journal.payload(row)
                # Revalidate a queued legacy job against today's physical margins.
                if deferred and self.profile.get("protocol") == 3:
                    payload["printer"].update(self.profile)
                submission = self.adapter.prepare(payload)
            except PrinterUnavailable:
                self.next_health = 0
                self.server.heartbeat(printers)
                if not deferred and not self.still_held(number, state):
                    return expired
                return state
            except Exception:
                self.journal.finish(number, "failed", "Bon konnte nicht vorbereitet werden.", "waiting")
            else:
                try:
                    # Even a slow driver open must finish BEFORE the final permission check.
                    check_start = time.monotonic()
                    if not self.still_held(number, state):
                        return expired
                    allowed_ms = ms(check_start)
                    # A durable transition still precedes the first possible StartDoc.
                    if self.journal.begin(number):
                        before_spool = ms(started)
                        from_claim = None if deferred else ms(claim_start)
                        try:
                            submission()
                        except Exception:
                            self.journal.finish(number, "unknown", "Spoolerfehler. Ausgabe prüfen.")
                        else:
                            self.journal.finish(number, "printed")
                        self.last_metrics = {
                            "id": number, "queueMs": payload.get("queueMs"), "composeMs": payload.get("composeMs"),
                            "claimMs": claim_ms if not deferred else None, "resumed": deferred,
                            "allowedMs": allowed_ms, "beforeSpoolMs": before_spool,
                            "claimToSpoolMs": from_claim,
                            **self.last_probe, **getattr(self.adapter, "metrics", {})}
                finally:
                    close = getattr(submission, "close", None)
                    if close:
                        close()
            row = self.journal.next()
        if self.last_metrics is not None:
            self.last_metrics.update(cycleMs=ms(started), result=row["status"])
        result_start = time.monotonic()
        self.server.result(number, row["status"], row["message"])
        self.journal.confirm(number)
        if self.last_metrics is not None:
            self.last_metrics["ackMs"] = ms(result_start)
        # Drain only after a positive acknowledgement. A failed/uncertain
        # submission still takes the conservative path through a fresh probe.
        if row["status"] == "printed":
            self.delay = 0
        else:
            self.next_health = 0
        message = {"printed": "an Windows übergeben", "unknown": "Ausgabe unklar",
                   "failed": "fehlgeschlagen"}[row["status"]]
        return f"Auftrag {number} {message}"
