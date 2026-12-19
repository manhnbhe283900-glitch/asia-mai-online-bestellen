# ASIA MAI · Bestellbestätigungen per E-Mail

**Benachrichtigungen an das Restaurant** · Unter E-Mail die Empfangsadresse prüfen. Bei der Aktualisierung wird die Absenderadresse als Vorgabe verwendet. Nur das registrierte Hauptgerät kann den Empfang einer neuen Vorbestellung bestätigen. Ohne Empfangsbestätigung erfolgt der Versand spätestens nach Ablauf des 15-Sekunden-Fensters, sofern SMTP verfügbar und die Benachrichtigung aktiviert ist. Die Erinnerung für offene Entscheidungen ist separat einstellbar. Der Standard beträgt 30 Minuten. Bei unklarem Versandstatus zuerst das Postfach prüfen.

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

Die vorhandene SMTP-Konfiguration bleibt beim Update unverändert. „ASIA MAI“ verwendet die konfigurierte Absenderadresse auch für Antworten. Die Kontaktadresse im Impressum ändert das SMTP-Konto nicht. Die Bestellung, der Druckauftrag bei Annahme und die jeweilige Mailaufgabe werden in einer Transaktion gespeichert. Druck und Versand laufen danach unabhängig voneinander.

| Vorgang | Betreff | Bon |
|---|---|---|
| Eingang zur Prüfung | Ihre Bestellung ist eingegangen – ASIA MAI | Nein |
| Automatische oder manuelle Annahme | Ihre Bestellung wurde bestätigt – ASIA MAI | Sofort nach der Annahme, auch bei Vorbestellung |
| Ablehnung | Ihre Bestellung konnte leider nicht angenommen werden – ASIA MAI | Nein |

Für eine Bestellung mit Prüfung gibt es erst eine Eingangsbestätigung, dann die Entscheidung. Automatische Annahme erzeugt nur die Bestätigung. Jede Nachricht enthält eine Text- und HTML-Version mit eingebettetem Logo im HTML-Teil. Bei Eingang und Annahme Namen, Gerichte, Varianten, Anmerkungen, Mengen, Preise, Zahlung, Kontakt und die passende Adresse prüfen. Bei Vorbestellungen das gewählte Datum und die Uhrzeit in Berlin prüfen. „Sofort“ enthält keine geschätzte Uhrzeit.

`node --test test/email.test.js` und `python -B test/smtp_e2e.py` verwenden ausschließlich Testdaten. Für die spätere Abnahme eine isolierte Installation, eine getrennte Druckwarteschlange und ein autorisiertes Postfach verwenden. Posteingang, Spam, Antworten und Zustellberichte prüfen. Keine echten Kundendaten benutzen. Die Verarbeitung und Speicherung der Kundendaten mit dem Betreiber klären.

## Fehler und Wiederholungen

Der Dienst prüft die Warteschlange jede Sekunde und verarbeitet bis zu zehn Nachrichten pro Durchlauf. Jeder Auftrag ist pro Bestellung und Ereignis eindeutig. Bei einer eindeutig vorübergehenden Ablehnung oder einem bekannten Verbindungsfehler vor der Übergabe folgen höchstens zwei Wiederholungen nach einer bzw. fünf Minuten. Eine bereits fehlgeschlagene Eingangsmeldung wird nach der Entscheidung nicht erneut verschickt. Dauerhafte Fehler wie 5xx führen zu `failed`. Bei einem Abbruch nach DATA ohne Antwort oder bei einem Neustart während des Versands bleibt der Status `unknown`. In diesem Fall gibt es keine automatische Wiederholung.

`sent` bestätigt die Annahme durch den SMTP-Server. Die Zustellung im Posteingang muss separat geprüft werden. Bei unklarem Status zuerst die Bestellung, den Zustellbericht und gegebenenfalls das Empfängerpostfach prüfen. Keine neue Bestellung anlegen. Diese Abfrage zeigt nur die Anzahl der Mailaufträge pro Status.

```sql
SELECT event, state, COUNT(*) AS anzahl FROM mail_jobs GROUP BY event, state;
```
