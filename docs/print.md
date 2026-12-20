# ASIA MAI Bon-Drucker für Windows

**Vorbestellung** · Print Service 2.3.0 ist mit dem bisherigen Server kompatibel. Bereits bestätigte Vorbestellungen werden bei betriebsbereitem Drucker sofort abgeholt, auch bei geschlossenem Dashboard. Datum, Uhrzeit und Abholung oder Lieferung prüfen. Überfällige Aufträge und unklare Druckergebnisse einzeln kontrollieren.

[Hướng dẫn tiếng Việt](print-vi.md)

Die Anwendung in `print-service/` läuft unter dem angemeldeten Windows-Benutzer. Sie benötigt keine offene Bestellseite und keinen Druckdialog. Ein im Hintergrund gestarteter Microsoft Edge setzt die Bonvorlage in eine Schwarz-Weiß-Grafik um. Die Ausgabe erfolgt über die Windows-Druckwarteschlange. Testen Sie das konkrete Gerät und den Treiber vor dem ersten Einsatz.

## Update 2.3.0 · Epson TM-m30III an Bluetooth COM5

Kein VPS-Update erforderlich. Druckprotokoll 3, Papierformat, Ränder, Druckschlüssel und Druckwarteschlange bleiben erhalten. Einen ruhigen Zeitpunkt wählen. Die automatische Druckerüberwachung bleibt aktiv.

1. Aktive Druckaufträge beenden lassen und unklare Bons am Gerät kontrollieren. **ASIA MAI Print → Stoppen** wählen, auf Stillstand warten und das Fenster schließen. Nicht deinstallieren.
2. Die EXE im bisherigen Windows-Konto ausführen. Beim Update einer konfigurierten EXE-Installation sichert das Setup die geschützte Konfiguration, das Druckjournal samt Begleitdateien und den bisherigen Python-Code unter `%LOCALAPPDATA%\AsiaMaiPrint-Backups`. Bei einem Sicherungsfehler bricht das Setup vor dem Überschreiben ab. Sicherung vertraulich behandeln. Bei einer manuellen Quellinstallation den Datenordner vorher separat sichern.
3. **Starten** wählen. Weder Zugangsdaten noch COM5 ändern. Einen **Testdruck** auslösen und bis zur ersten Papierbewegung messen. Nach Abschluss einen weiteren Test und nach fünf Minuten Pause noch einen Test durchführen. Nicht auf Verdacht nachdrucken.
4. Bei Bedarf nach dem Stoppen und Schließen die bisherige Version 2.2.0 über die Installation installieren. Niemals das aktuelle Druckjournal durch eine ältere Kopie ersetzen.

Automatische Bons, Nachdruck und Testdruck nutzen den Dienst. **Bonvorschau → Manuell drucken** öffnet den Druckdialog des Browsers. Bei Verzögerungen die Windows-Testseite auf der gleichen Epson-Warteschlange vergleichen. Bei Bedarf unter **Druckereigenschaften → Erweitert** die bisherige Einstellung notieren und **Drucken sofort beginnen** mit aktivem Spooler testen. Den Spooler und die Statusüberwachung nicht umgehen. Keine Aufträge löschen.

`%LOCALAPPDATA%\AsiaMaiPrint\timing.log` enthält Messungen in Millisekunden. queueMs erfasst die Wartezeit am Server. claimToSpoolMs misst vom Abruf bis vor StartDoc. rasterTotalMs misst das Rendern, statusMs und dcMs den Treiberzugriff. windowsMs enthält startDocMs, drawMs und endDocMs. Werte überschneiden sich. Die Übergabe an Windows bestätigt keine Papierausgabe. Bei kurzer Softwarezeit und langer Pause am Gerät Bluetooth, insbesondere nach längerer Ruhepause, und die Epson-Treiberversion prüfen. Keine echten Kundendaten oder Schlüssel zur Diagnose senden.

## Installation per USB für Windows 10 oder 11 x64

1. Nur `windows\ASIA-MAI-Print-Setup-x64.exe` auf den USB-Stick kopieren. Der Installer enthält Python und die Bibliotheken. Microsoft Edge, der Hersteller-Treiber und eine Internetverbindung zum Restaurant bleiben erforderlich. Die EXE ist nicht digital signiert. Vor dem Start die SHA-256-Prüfsumme mit `Get-FileHash .\ASIA-MAI-Print-Setup-x64.exe -Algorithm SHA256` in PowerShell mit der Übergabe vergleichen. Windows-Schutz eingeschaltet lassen.
2. Als Restaurant-Benutzer anmelden. Grafiktreiber installieren, 58 oder 80 mm, Hochformat und eine Kopie einstellen. Windows-Testseite drucken. Setup doppelt anklicken. Am Ende **Drucker einrichten** geöffnet lassen. Alternativ **ASIA MAI Print** über Desktop oder Start aufrufen. Oben rechts auf **Deutsch** klicken.
3. Drucker auswählen, HTTPS-Adresse ohne Pfad und den eigenen `PRINT_TOKEN` eingeben. Den Schlüssel getrennt vom Admin-Kennwort verwahren. **Bei Windows-Anmeldung starten** markieren und **Speichern und starten** wählen. Das Fenster darf geschlossen werden. Der Dienst läuft nach der Benutzeranmeldung im Hintergrund.
4. Im Dashboard unter **Bon-Drucker** den Namen leer lassen oder denselben Drucker wählen. Papierbreite und eine Kopie speichern. **Testdruck** wählen. Schrift, Ränder, Zeilenumbrüche, Schnitt und schwarzen Kopf am Papier prüfen. Dashboard und Ton zur Bestellannahme aktiv lassen.

Für Änderungen die Bestellannahme pausieren, offene Aufträge prüfen und **Stoppen** wählen. Nach dem Stillstand die Konfiguration speichern oder vor einem Update das Fenster schließen und die neue EXE installieren. Unter Start → ASIA MAI liegen **Status**, **Beenden** und **Abbrechen**. Über die Windows-Apps kann der Dienst deinstalliert werden. Konfiguration und Druckjournal unter `%LOCALAPPDATA%\AsiaMaiPrint` bleiben zum Schutz vor Doppeldruck erhalten. Bei einem Gerätewechsel den Schlüssel am Server wechseln.

## Alternative Einrichtung aus dem Quellcode

Diesen Abschnitt bei einer Installation per EXE überspringen.

1. Windows 10 oder 11, Microsoft Edge und Python 3.12 oder 3.13 (64 Bit, mit `py`-Launcher und pip) bereitstellen. Den Ordner `print-service` vollständig in einen festen, nur für berechtigte Benutzer beschreibbaren Ordner kopieren. Für die Ersteinrichtung wird eine Internetverbindung benötigt.
2. Den Hersteller-Treiber installieren. USB, LAN und WLAN sind nutzbar, wenn der Drucker in Windows als Grafikdrucker erkannt wird. Für eine feste IPv4-Adresse unter **Drucker & Scanner → Gerät hinzufügen → Manuell hinzufügen** den TCP/IP-Drucker auswählen. Alternativ nach der Python-Einrichtung `Netzwerk.cmd` mit geeigneten Windows-Rechten ausführen, die lokale IP eingeben und den bereits installierten Treiber wählen. Das Hilfsprogramm legt nach Bestätigung einen Windows-TCP/IP-Port und einen Drucker an. Es führt keine Suche im Netzwerk durch.
3. Im Restaurant im Treiber 80 mm, Hochformat, möglichst lange Bonrolle, Leerraumkürzung und ggf. Schnitt am Dokumentende auswählen. Windows-Testseite drucken. Keine PDF-, Fax- oder reinen Texttreiber wählen. Den Druckbereich im Dashboard kontrollieren.
4. Auf dem Server ein eigenes langes zufälliges `PRINT_TOKEN` setzen und den Server neu starten. Den Schlüssel getrennt vom Admin-Kennwort verwahren. Je Restaurant genau einen aktiven Druckdienst betreiben.
5. Als normaler Restaurant-Benutzer `Einrichten.cmd` öffnen. Das Skript installiert die Abhängigkeiten aus `requirements.txt` in einer eigenen Python-Umgebung. Drucker anhand seiner Nummer auswählen, die HTTPS-Basisadresse ohne `/admin` eingeben, den Schlüssel verdeckt einfügen. Die Einrichtung prüft die Verbindung, ohne einen Auftrag abzuholen. Bei Auswahl des Autostarts wird eine Verknüpfung im persönlichen Windows-Autostart angelegt.
6. Einmal `Starten.cmd` ausführen und das Fenster offen lassen. Bei der nächsten Windows-Anmeldung startet der Dienst bei aktiviertem Autostart unsichtbar. Er läuft erst nach der Anmeldung. `Status.cmd` zeigt die letzte Meldung und bis zu 25 Vorgänge. `Beenden.cmd` beendet den Hintergrundprozess nach der laufenden Anfrage. Vor Änderungen den Stopp mit `Status.cmd` prüfen. Zum Abschalten des Autostarts Einrichtung erneut mit **n** abschließen.
7. Unter **Admin → Bon-Drucker** den Verbindungsstatus kontrollieren. Für die lokale Druckerauswahl den Namen leer lassen oder einen gemeldeten Windows-Drucker auswählen. Papierbreite und Layout einstellen, zunächst eine Kopie speichern und **Testdruck** wählen. Schrift, Ränder, Zeilenumbrüche, Schnitt und schwarzen Kopf direkt am Papier prüfen. Ein zu langes Druckbild wird bei Bedarf möglichst zwischen Textzeilen auf die im Treiber eingestellten Seiten verteilt.

## Bereitschaft und Schichtbetrieb

Server und Druckdienst gemeinsam aktualisieren. Vorher die Bestellannahme pausieren und die alte Instanz über `Beenden.cmd` stoppen. Den Ordner im Windows-Profil mit dem Druckjournal behalten. Das Programm startet nach der Windows-Anmeldung. Der Browser bleibt für den Druck entbehrlich. Im Produktivbetrieb sind ein angemeldetes Dashboard mit aktivem Ton, der Druckdienst und ein betriebsbereiter Drucker für neue Bestellungen erforderlich.

Der Dienst prüft im Leerlauf etwa alle drei Sekunden Druckerstatus, Auswahl und Papierbreite. Nach 120 Sekunden ohne positives Signal pausiert die Annahme. Der Wert lässt sich in den Bestelleinstellungen ändern. Ein erkannter Druckerfehler kann die Annahme sofort stoppen. Eine manuelle Pause bleibt bestehen. Für offene Bestellungen kann Windows einen zusätzlichen Alarm ausgeben, falls der Browser keinen aktiven Klingelton mehr meldet.

In Windows unter **System → Netzbetrieb und Energiesparen** den Energiesparmodus am Netz auf **Nie** setzen. In den erweiterten Energieoptionen auch den Ruhezustand am Netz auf **Nie** setzen. Der Bildschirm darf sich ausschalten. Windows angemeldet lassen und die Restaurantseite in Edge oder Chrome von inaktiven Tabs ausnehmen. Ton, Gerätestatus und echten Ausdruck bei gesperrtem Bildschirm testen.

## Störungen und Nachdruck

- Bei überfälligen Bestellungen und nach zwei Minuten Wartezeit werden alte Aufträge angehalten. Datum, Wunschzeit, Küche, Papierbon und Windows-Warteschlange kontrollieren. Erst dann die Prüfung bestätigen und bei Bedarf **Diesen Bon freigeben** wählen. Bereits erledigte Aufträge lassen sich nach Prüfung einzeln überspringen. Ein Auftrag ohne eindeutiges Druckergebnis wird nicht automatisch wiederholt.

- Bei Verbindungsverlust bleiben neue Aufträge auf dem Server. Der Dienst verbindet sich mit einer Wartezeit von bis zu 60 Sekunden erneut. Ein erkannter Druckerfehler vor Druckbeginn hält den übernommenen Auftrag lokal zurück. Weitere Aufträge warten auf dem Server. Drucker einschalten, Papier prüfen und wieder verbinden. Einige Treiber melden einen Ausfall erst in der Windows-Warteschlange.
- Der erfolgreiche Druckstatus im Dashboard und **An Windows übergeben** in der lokalen Historie bestätigen die Übergabe an Windows. Prüfen Sie bei fehlendem Bon zuerst, ob Windows noch auf die Ausgabe wartet. Wurde ein Auftrag durch den Drucker bereits angenommen, lässt er sich über den Dienst nicht zurückholen.
- Ein lokaler Auftrag mit Status **Wartet** kann über `Abbrechen.cmd` mit seiner **Druckauftragsnummer** und der Eingabe **JA** abgebrochen werden. Damit wird die Bestellung selbst nicht storniert. Nützlich bei falscher Druckerauswahl. Erst nach erfolgter Bestätigung die Einstellungen ändern und den Bon neu anfordern.
- Bei Stromausfall während der Ausgabe wird der Vorgang beim Neustart als **Ausgabe unklar** markiert. Geht die Serverantwort beim Übernehmen eines Auftrags verloren, kann ein Auftrag auf dem Server in Bearbeitung bleiben, ohne den PC erreicht zu haben. Vor der Ausgabe eines wartenden Auftrags wird die Freigabe am Server erneut geprüft. Bei abgelaufener Freigabe muss das Team über einen Nachdruck entscheiden. Eine verlorene Bestätigung nach der Übergabe wird erneut gesendet. Die Ausgabe selbst wird bei unklarem Ausgang nicht automatisch wiederholt.
- Vor **Nachdrucken** den physischen Bon, die Küche, die Windows-Warteschlange und `Status.cmd` prüfen. Ein bestätigter Nachdruck erhält eine neue Druckauftragsnummer. Auch geplante Bestellungen werden unmittelbar nach Annahme ausgedruckt.
- **Manuelle Reserve** im Admin-Bereich die Bestellung öffnen, die Bonansicht aufrufen und über den Browser drucken. Der manuelle Druck wird bei aktiven automatischen Druckaufträgen gesperrt. Für den schwarzen Kopf Hintergrundgrafiken aktivieren, Ränder und Kopf-/Fußzeilen ausschalten und 100 % Skalierung wählen. Anstehende automatische Ausdrucke im Blick behalten.
- Wenn ein Gerät nur rohe ESC/POS-Befehle versteht und kein Windows-Grafiktreiber verfügbar ist, wird ein separater Adapter benötigt. Der Adaptervertrag in `worker.py` trennt Vorbereitung ohne Ausgabe von der einmaligen Übergabe an den Spooler.

## Schutz und Betrieb

Die HTTPS-Verbindung prüft Zertifikate, folgt keinen Weiterleitungen und sendet den separaten Schlüssel im Authorization-Header. Der Dienst verwendet die Endpunkte `POST /api/print/heartbeat`, `POST /api/print/claim` und `POST /api/print/:id/result`. Der Benutzer benötigt Zugriff auf den Drucker sowie auf `%LOCALAPPDATA%\AsiaMaiPrint`. Das Windows-Profil schützt Schlüssel und lokale, wartende Boninhalte über DPAPI. Nach Abschluss oder Abbruch entfernt das SQLite-Journal die Boninhalte. Druckauftragsnummern und technische Ergebnisse bleiben zum Schutz vor Doppeldrucken erhalten. Die Windows-Option „Druckaufträge nach dem Drucken nicht löschen“ deaktiviert lassen und Zugriff auf den Drucker beschränken.

Eine Installation ist an eine Serveradresse und ein Benutzerprofil gebunden. Vor Serverumzug, Rücksicherung oder Profilwechsel alle Warteschlangen und zuletzt verwendeten Druckauftragsnummern abgleichen. Bereits verwendete IDs dürfen nicht wiederverwendet werden. Vor Schlüsselwechsel den Dienst beenden, Server-Schlüssel wechseln, **ASIA MAI Print** oder `Einrichten.cmd` erneut ausführen und mit einem Testdruck prüfen.

## Abnahme vor Ort

- Im Projektordner `node --test test/receipt.test.js` und `python -B -m unittest discover -s print-service -p "test_*.py" -v` ausführen. Für den Rastertest werden zusätzlich Node, Pillow, Playwright und Chromium bzw. Edge benötigt.
- Simuliert sind unter anderem Offlinebetrieb, Wiederanlauf, verlorene Bestätigung, doppelte Auftragsnummer, Absturz, manueller Abbruch sowie die Rasterung für beide Rollenbreiten. Dabei werden keine echten Bestellungen erzeugt.
- Offen bleiben der konkrete Windows-Treiber, der physische Ausdruck, Papier- und Schnittverhalten, das Erkennen von Offlinezuständen, DPAPI, Windows-Autostart und der echte Serverzugang am Standort. Mit Testdaten SOFORT, HEUTE, NICHT HEUTE!, Umlaute, lange Namen, lange Positionen und mehrere Kopien prüfen. Strom- und Netzwerkunterbrechung sowie den manuellen Ersatzweg vor dem Livebetrieb erproben.
