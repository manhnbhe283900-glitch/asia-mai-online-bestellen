# ASIA MAI · Bestellbestätigungen per E-Mail

Der Shop speichert eine Bestellung vor dem Versand in SQLite. Der Hintergrunddienst arbeitet die Warteschlange unabhängig vom Checkout ab. Ein Fehler beim Versand verändert weder die Bestellung noch den Druckauftrag. Bei einem Versandfehler die Bestellung deshalb **kein zweites Mal erfassen**.

## SMTP einrichten

1. Beim E-Mail-Anbieter einen Absender für das Restaurant freigeben. Ein eigenes App-Passwort mit möglichst geringen Rechten verwenden. Die vom Anbieter verlangten DNS-Einträge für SPF und DKIM sowie die DMARC-Richtlinie der eigenen Domain prüfen.
2. Die folgenden Werte direkt beim Hoster als geschützte Umgebungsvariablen oder lokal in einer nur für das Dienstkonto lesbaren `.env` hinterlegen. Zugangsdaten aus Git, Browser und Screenshots heraushalten.
3. Den Node-Dienst neu starten. In der Verwaltung unter „E-Mail“ die Anzeige prüfen, „Bestätigung per E-Mail senden“ einschalten und speichern. „SMTP auf dem Server eingerichtet“ bedeutet, dass die Konfigurationsfelder vorhanden sind. Erst eine erfolgreiche Testzustellung bestätigt die Verbindung zum Anbieter.

| Variable | Wert |
| --- | --- |
| `SMTP_HOST` | Servername aus den Angaben des Anbieters, ohne Protokoll und Port |
| `SMTP_PORT` | `465` für TLS ab Verbindungsbeginn oder üblicherweise `587` für verpflichtendes STARTTLS |
| `SMTP_USER` | Anmeldename des Versandkontos |
| `SMTP_PASSWORD` | App-Passwort oder vom Anbieter ausgestellter SMTP-Schlüssel |
| `SMTP_FROM` | Einzelne freigegebene Absenderadresse ohne Anzeigenamen, etwa `bestellung@example.invalid` als Platzhalter |

Alle fünf Variablen werden benötigt. Außer auf Port 465 verlangt der Dienst STARTTLS. TLS 1.2 oder neuer und ein gültiges Zertifikat sind erforderlich. Bei Zertifikatsfehlern den Hostnamen und das Zertifikat prüfen. Im Dashboard lässt sich der Versand pausieren. Beim erneuten Aktivieren werden zuvor wartende Nachrichten weiterverarbeitet.

## Versand vor der Freigabe prüfen

`node --test test/email.test.js` testet die Zustände und das Nachrichtenformat lokal mit einer eigenen SQLite-Datenbank im Arbeitsspeicher und simuliertem Mailversand. Dabei gelangen keine Nachrichten an ein externes Postfach.

Vor dem Livebetrieb mit einer isolierten Testdatenbank, abgetrenntem Produktionsdrucker und einem autorisierten Testpostfach beide Abläufe prüfen.

- Bei automatischer Annahme lautet der Betreff „ASIA MAI – Bestellung bestätigt“.
- Bei ausstehender Prüfung lautet der Betreff „ASIA MAI – Bestellanfrage eingegangen“. Die Nachricht bestätigt ausschließlich den Eingang. Eine spätere Entscheidung in der Verwaltung löst keine weitere E-Mail aus.

Beide Nachrichten verwenden den beim Absenden gespeicherten Stand. Gericht, Auswahl, Menge, Gesamtbetrag und Zahlungsart prüfen. Interne Bestellnummer, Tracking, Zeitangaben, persönliche Anmerkungen und Adresse gehören nicht in die Nachricht. Auch den Spamordner und die Zustellberichte des Anbieters kontrollieren. Vor Freigabe die Auftragsverarbeitung und die Speicherung von E-Mail-Adressen mit dem Anbieter klären.

## Fehler und Wiederholungen

Der Dienst verarbeitet pro Durchlauf bis zu fünf Nachrichten. Nach dem ersten Fehlschlag ist der nächste Versuch nach einer Minute möglich, nach dem zweiten nach fünf Minuten. Nach insgesamt drei Fehlversuchen bleibt der Status `failed`. Ein unterbrochener Versuch bleibt höchstens 15 Minuten reserviert, bevor ein weiterer Durchlauf ihn erneut prüfen kann. `sent` bezeichnet die Annahme durch den SMTP-Server. Eine spätere Zurückweisung am Empfängerpostfach bleibt möglich.

Bei einem Verbindungsabbruch unmittelbar nach Annahme durch den Mailserver kann eine Wiederholung zu einer zweiten E-Mail führen. Bei fehlender Bestätigung zuerst den Bestellstatus im Dashboard und dann die Zustellberichte beim Anbieter prüfen. Vor einer manuellen Nachricht die Empfängeradresse kontrollieren. Für die technische Diagnose zeigt diese schreibgeschützte Abfrage ausschließlich die Anzahl pro Versandstatus.

```sql
SELECT mail, COUNT(*) AS anzahl FROM sales GROUP BY mail;
```
