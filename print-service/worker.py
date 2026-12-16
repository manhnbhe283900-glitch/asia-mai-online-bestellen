"""Small durable print consumer. The Windows-specific adapter is injected at startup."""
import json
import sqlite3
import urllib.parse
import urllib.request


class PrinterUnavailable(Exception):
    """Known failure *before* submitting to the spooler. Safe to wait."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("Keine Umleitung des Druckzugangs zulässig.")


class Server:
    def __init__(self, base_url, token):
        parsed = urllib.parse.urlsplit(base_url)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
                or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
            raise ValueError("Bitte die HTTPS-Adresse ohne Pfad eingeben.")
        if not token or any(char.isspace() for char in token):
            raise ValueError("Druckschlüssel fehlt oder enthält Leerzeichen.")
        self.url = base_url.rstrip("/") + "/api/print/"
        self.token = token
        self.opener = urllib.request.build_opener(NoRedirect)

    def post(self, path, data):
        request = urllib.request.Request(
            self.url + path, json.dumps(data).encode(), method="POST",
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
        )
        with self.opener.open(request, timeout=12) as res:
            return json.loads(res.read(8 * 1024 * 1024))

    def claim(self, printers, status, ready):
        return self.post("claim", {"printers": printers, "status": status, "ready": ready})["job"]

    def allowed(self, number, printers, status):
        response = self.post("claim", {"printers": printers, "status": status, "ready": False,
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
        self.journal.resume()

    def still_held(self, number, status):
        # A disconnected PC may have missed a timeout and a manual reprint.
        # Require a positive server answer before releasing a deferred job.
        if self.server.allowed(number, self.adapter.printers(), status):
            return True
        if self.journal.finish(number, "unknown", "Freigabe erloschen. Ausgabe prüfen.", "waiting"):
            self.journal.confirm(number)
        return False

    def tick(self):
        # Never claim a second job while the first is waiting for its printer.
        row = self.journal.next()
        deferred = row is not None
        if row is None:
            printers = self.adapter.printers()
            job = self.server.claim(printers, "Bereit" if printers else "Kein Drucker installiert",
                                    ready=bool(printers))
            if job is None:
                return "Bereit" if printers else "Kein Drucker installiert"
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
            try:
                # The adapter must not send anything to the printer here.
                submission = self.adapter.prepare(self.journal.payload(row))
            except PrinterUnavailable:
                if not deferred and not self.still_held(number, state):
                    return expired
                return state
            except Exception:
                self.journal.finish(number, "failed", "Bon konnte nicht vorbereitet werden.", "waiting")
            else:
                # Commit *before* the first possible side effect. A crash from
                # this point on is ambiguous and requires a human decision.
                if self.journal.begin(number):
                    try:
                        submission()
                    except Exception:
                        self.journal.finish(number, "unknown", "Spoolerfehler. Ausgabe prüfen.")
                    else:
                        self.journal.finish(number, "printed")
            row = self.journal.next()
        self.server.result(number, row["status"], row["message"])
        self.journal.confirm(number)
        message = {"printed": "an Windows übergeben", "unknown": "Ausgabe unklar",
                   "failed": "fehlgeschlagen"}[row["status"]]
        return f"Auftrag {number} {message}"
