# Sicherung und Wiederherstellung

**Ab Schema 004** werden bei einer Wiederherstellung Sitzungen und die Registrierung des Hauptgeräts verworfen. Offene Abholzeitvorschläge werden ungültig. Offene E-Mails und Druckaufträge werden zur Kontrolle zurückgehalten. Vor der Freigabe den tatsächlichen Stand prüfen, das Hauptgerät erneut registrieren und offene Vorbestellungen abgleichen. Ein normaler Neustart ist keine Wiederherstellung.

Die Befehle im Projektverzeichnis mit Node.js 24 unter dem lokalen Dienstkonto ausführen. `npm run` liest die Datei `.env`. `DB_PATH` bestimmt die Datenbank (Standard `data/orders.sqlite`). `MEDIA_DIR` bestimmt den Upload-Ordner (Standard `media` neben der Datenbank). Die folgenden Beispiele verwenden eine Linux-Shell.

## Laufende Sicherung

```sh
npm run backup -- "/mnt/backup/asia-mai/$(date -u +%Y%m%dT%H%M%SZ)"
```

Ein neues Verzeichnis außerhalb des Webroots, des Repositories und der produktiven Datenordner verwenden. Der Zielordner darf noch nicht existieren. Die Arbeit kann im laufenden Betrieb erfolgen. Die SQLite-Backup-API erfasst auch bestätigte Änderungen aus dem WAL. Danach kopiert das Skript die unveränderlichen WebP-Dateien samt Vorschaubildern. Die Datenbank enthält unter anderem Bestellungen, ältere V1-Tabellen, Einstellungen, Medienverweise und Druckaufträge.

Das Skript prüft die SQLite-Integrität und die Verfügbarkeit der referenzierten Bilder. Es schreibt zuletzt `manifest.json` mit SHA-256-Prüfsummen für `database.sqlite` und die hochgeladenen Dateien unter `media/`. Erst bei Exitcode 0 ist die Sicherung abgeschlossen. Die ausgegebene SHA-256-Prüfsumme von `manifest.json` getrennt und vertrauenswürdig aufbewahren. Bei Abbruch die Ursache prüfen und einen neuen Zielordner verwenden.

Zusätzlich die eingesetzte Softwareversion einschließlich `seed/photos/` und `seed/media.json` aufbewahren. Diese Dateien werden mit der Anwendung ausgeliefert. Geheimnisse wie `.env` separat in einem geschützten Passwortspeicher verwahren. Das lokale Druckjournal auf dem Windows-Rechner bleibt eigenständig.

**Datenschutz** Die Sicherung enthält personenbezogene Daten und ist für sich genommen unverschlüsselt. Ein zugriffsgeschütztes, verschlüsseltes Speichermedium verwenden. Eine zweite verschlüsselte Kopie getrennt vom Server verwahren. Im Betrieb ein Sicherungsintervall passend zum tolerierbaren Verlust neuer Bestellungen festlegen, Fehler überwachen und eine Wiederherstellung regelmäßig in einem isolierten Verzeichnis testen. Die Fristen für Sicherungen und das V1-Archiv in das Löschkonzept aufnehmen. Die Bereinigung der laufenden Anwendung erfasst historische Sicherungen und das alte Archiv nicht.

## Wiederherstellung auf einem neuen Pfad

1. Bestellannahme, Webdienst und Windows-Druckdienst anhalten. Die bisherigen Daten mit allen SQLite-Begleitdateien und das Druckjournal unverändert aufbewahren. Software und zugehörige Bilder in der zum Backup passenden Version bereitstellen.
2. Einen freien Dateipfad auf einem lokalen Dateisystem mit Hardlinks und einen neuen oder leeren Bilderordner wählen. Keine zweite Instanz darf auf diese Ziele zugreifen. Im folgenden Beispiel den Sicherungsverzeichnisnamen und die getrennt aufbewahrte 64-stellige Prüfsumme einsetzen.

```sh
export DB_PATH=/srv/asia-mai/recovery/orders.sqlite
export MEDIA_DIR=/srv/asia-mai/recovery/media
BACKUP_SHA256='HIER_DIE_GESICHERTE_PRUEFSUMME_EINSETZEN' \
  npm run restore -- /mnt/backup/asia-mai/20261216T210000Z
```

3. Das Skript kontrolliert immer die Dateiprüfsummen. Mit `BACKUP_SHA256` prüft es zusätzlich die Herkunft anhand des separat aufbewahrten Hashs. Ein beschädigter Datensatz, fehlende Bilder oder vorhandene Zieldaten führen zum Abbruch. Die Datenbank wird erst nach der Prüfung und dem Kopieren der Bilder veröffentlicht. Die ursprüngliche Sicherung bleibt unverändert.
4. Bei einer Testwiederherstellung die Produktion unverändert lassen. Für eine echte Wiederinbetriebnahme beide neuen Pfade in der Dienstkonfiguration eintragen. Den Webdienst zunächst nur intern und mit gesperrtem SMTP- und Druckzugang starten. Admin neu anmelden. Die Wiederherstellung entfernt alte Sitzungen, setzt ausstehende Bestätigungsmails auf `failed` und kennzeichnet wartende oder abgeholte Druckaufträge mit `unknown`. Neue Druck-IDs beginnen oberhalb des bisherigen Zählers und des Zeitstempels in Millisekunden. So sinkt die Gefahr einer Kollision mit bereits verarbeiteten Jobs auf Windows.
5. Bestellungen, Beträge, Bilder, Einstellungen und gegebenenfalls seit der Sicherung erfolgte Löschungen prüfen. Bestellungen nach dem Sicherungszeitpunkt manuell mit den Küchenbons und dem Windows-Druckjournal abgleichen. Auch den lokalen Druckpuffer prüfen, da dort ein wartender Auftrag noch ausgegeben werden kann. Nachdruck oder erneuten Kundenkontakt erst nach diesem Abgleich veranlassen. Danach Testdruck durchführen und die Dienste sowie die Bestellannahme wieder freigeben.

Die automatisierten Tests zum Backup laufen mit `node --test test/backup.test.js`.
