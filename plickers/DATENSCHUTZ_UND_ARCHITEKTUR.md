# Offline-Plickers — Technische Architektur & Datenschutzbegründung (DSGVO)

> **Zweck dieses Dokuments:** Vollständige technische und datenschutzrechtliche Dokumentation der Web-App **Offline-Plickers** (`plickers/`) als prüfbare Grundlage für Schulleitung, schulischen Datenschutzbeauftragten (DSB) und IT-Administration.

---

## 1. Kurzfassung (Executive Summary)

**Offline-Plickers** ist eine reine, unminifizierte **Client-Side-Web-App (Progressive Web App, PWA)** für das Dienst-iPad zur anonymen Live-Abfrage im Unterricht (Karten `#1`–`#32` mit den vier Drehrichtungen `A`, `B`, `C`, `D`).

Im Unterschied zu cloudbasierten Abfragediensten (wie dem kommerziellen *Plickers.com*) arbeitet dieses System vollständig ohne Server-Backend, ohne Benutzerkonten, ohne Klassenlisten und ohne Internetverbindung im Unterricht:

| Kriterium | Kommerzielles Cloud-System (z. B. Plickers.com) | **Offline-Plickers (`plickers/`)** |
| :--- | :--- | :--- |
| **Server-Backend / Cloud** | Ja (US-Cloud / Account-Pflicht) | **Nein (Zero-Backend)** |
| **Schülernamen / Klassenlisten** | Werden im Account & in der Cloud gespeichert | **Nicht vorhanden** (nur anonyme Nummern `#1`–`#32`) |
| **Kamerabilder / Video** | Verarbeitung durch Drittanbieter-App | **Ausschließlich flüchtig im RAM des iPads** |
| **Cookies, Tracking, Analytics** | Ja | **Nein (0 Cookies, 0 Tracker, 0 Web-Fonts, 0 CDNs)** |
| **Persistente Gerätespeicherung** | App-Datenbank / Storage | **Keine** (`localStorage`, `sessionStorage`, `IndexedDB` ungenutzt) |
| **WLAN im Klassenzimmer** | Erforderlich | **Nicht erforderlich** (100 % offline / Flugmodus-tauglich) |
| **AVV mit Drittanbieter nötig?** | Ja (Auftragsverarbeitung + Drittlandtransfer) | **Nein** (keine Verarbeitung personenbezogener Daten durch Dritte) |

---

## 2. Systemarchitektur & vollständige Dateiliste

Die gesamte Anwendung besteht aus **lesbarem, unminifiziertem Vanilla-HTML/CSS/JavaScript** ohne Build-Schritt, ohne Bundler und ohne externe Abhängigkeiten (`node_modules` existieren zur Laufzeit nicht; alle Dateien sind eigenständig prüfbar):

| Datei | Zeilen | Aufgabe im Gesamtsystem |
| :--- | :---: | :--- |
| `index.html` | 294 | Semantische App-Oberfläche, iPadOS-PWA-Metadaten, Dialoge (*Auswertung*, *Fragen*, *Karten drucken*, *Demo / Test*), Druck-Container (`#print-root`). |
| `styles.css` | 1126 | Responsives iPad-Layout (Hoch-/Querformat), System-Schriften (`-apple-system` etc., keine externen Fonts) und `@media print`-Regeln für A4/A5-Karten. |
| `manifest.webmanifest` | 32 | PWA-Manifest (`start_url: "./"`, `scope: "./"`, `display: "standalone"`) für „Zum Home-Bildschirm“ unter iPadOS Safari. |
| `sw.js` | 70 | Offline-Service-Worker (`CACHE_NAME = 'offline-plickers-v3'`): cached exakt 15 lokale App-Ressourcen (Cache-First), blockiert bzw. ignoriert Fremd-Origins (`url.origin !== self.location.origin`). |
| `js/app.js` | — | UI-Steuerung, Protokoll-Check (`file://`-Warnung), Kamera-Lebenszyklus, Retina-Overlay, Web-Audio-Bestätigungston, Auswertungsdiagramm, Fragen-Planer, anonymer Export und RAM-Löschfunktionen. |
| `js/aruco-dict.js` | 134 | Kanonisches 4×4-ArUco-Wörterbuch (`MARKER_CODES`, IDs `1`–`32`), $O(1)$-Lookup-Tabelle (`DECODE_LUT`, 65.536 Einträge) inkl. 1-Bit-Fehlerkorrektur und SVG-Renderer (`markerToSvg`). |
| `js/aruco-detector.js` | 929 | Reine JS-Bilderkennung (`ArucoDetector`) ausschließlich über vorallokierte `TypedArrays` im RAM (kein OpenCV, kein WASM-Download, keine Fremdbibliothek). |
| `js/debouncer.js` | 297 | Zeitliche Stabilisierung (`ScanDebouncer`, 3 konsistente Frames) und rein flüchtige Sitzungs-/Fragenplanung (`SessionHistory`). |
| `js/export-results.js` | — | Reines ES-Modul ohne DOM/Storage für den optionalen Nutzer-Export rein anonymer A/B/C/D-Summen, Prozente und Fragetitel als `.txt` oder `.csv` (UTF-8 BOM). |
| `js/print-sheet.js` | 68 | Erzeugt im Browser die Druckseiten (16 A4-Seiten à 2 A5-Querkarten `#1`–`#32` oder Nachdruck einzelner Karten). |
| `js/demo-scene.js` | 460 | Synthetischer projektiver Karten-Renderer für den kamerafreien Demo-Modus sowie den integrierten Selbsttest (`runSelfTestSuite`). |
| `icons/*` | — | 4 rein lokale App-Icons (`icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`). |
| `tests/verify-detector.mjs` | 293 | Automatisierte Node.js-Testsuite (wird beim GitHub-Pages-Build über `.github/workflows/deploy.yml` **nicht** mit ausgeliefert). |

---

## 3. Datenfluss & Lebenszyklus im Arbeitsspeicher (RAM)

Sämtliche Bilddaten entstehen ausschließlich während des aktiven Scan-Vorgangs auf dem Endgerät und verlassen den Arbeitsspeicher zu keinem Zeitpunkt:

```mermaid
flowchart LR
    CAM["Rückkamera (iPad)\ngetUserMedia (audio: false)"] --> VID["<video> Element\n(nur Live-Stream im RAM)"]
    VID -->|"requestAnimationFrame\n(1 Frame)"| PROC["Offscreen <canvas>\nprocCanvas (max. 1280 px)"]
    PROC -->|"getImageData()"| BUF["TypedArrays in ArucoDetector\n(_gray, _integral, _bin, _labels)"]
    BUF -->|"Überschreibt Puffer\nbeim nächsten Frame"| DET["Erkannte Marker\n[{ id: 1..32, answer: A..D }]"]
    DET --> DEB["ScanDebouncer (RAM)\n32 anonyme Slots"]
    DET --> OVL["Overlay <canvas>\nGrüner Rahmen + #ID: B"]
    DEB --> HIST["SessionHistory (RAM)\nnur Aggregate: A/B/C/D-Summen"]
    HIST -->|"Tab schließen / Reload / Reset"| WIPE["Vollständige Löschung\n(0 Bytes persistent)"]
```

### Explizite Negativ-Abgrenzung (im gesamten Quellcode verifiziert)

Folgende Web-APIs und Mechanismen kommen in `plickers/` **garantiert nicht** vor:

1. **Keine Bild- oder Video-Export-APIs:** Kein `canvas.toDataURL()`, kein `canvas.toBlob()`, kein `MediaRecorder`, kein `ImageCapture.takePhoto()`, kein Download oder Upload von Kamerabildern.
2. **Kein Mikrofonzugriff:** Der Kamera-Aufruf in `js/app.js` fordert explizit `audio: false` an.
3. **Kein persistenter Client-Speicher:** Kein `localStorage`, kein `sessionStorage`, kein `IndexedDB`, kein `document.cookie`, keine Cache-Speicherung von Nutzerdaten (der Service Worker cached ausschließlich die statischen 15 App-Dateien). Ein optional per Klick ausgelöster Datei-Download (`.txt`/`.csv` via lokalem `Blob` bzw. iOS-Share-Sheet) übergibt ausschließlich anonyme Aggregatwerte (Fragetitel, A/B/C/D-Summen, Prozente) lokal an das Lehrergerät — ohne Kartennummern, Bilder oder Hintergrundspeicherung.
4. **Keine Netzwerkkommunikation zur Laufzeit:** Kein `fetch()` an Drittserver, kein `XMLHttpRequest`, kein `WebSocket`, kein `navigator.sendBeacon()`, keine externen `<script>`-, `<link>`-, `<img>`- oder `<iframe>`-Tags.
5. **Keine Biometrie / Personenanalyse:** Der Detektor sucht ausschließlich nach harten quadratischen Schwarz-Weiß-Konturen mit 6×6-ArUco-Rahmenstruktur (`ArucoDetector`). Es findet keinerlei Gesichts-, Körper-, Emotions- oder Stimmenanalyse statt.
6. **Automatische Kamera-Deaktivierung:** Wechselt die Lehrkraft in eine andere App oder sperrt das iPad (`visibilitychange` / `document.hidden`), stoppt `stopActiveSource()` sofort alle Kamera-Tracks (`track.stop()`), leert das Overlay und setzt den Zustand auf `idle`.
7. **Synthetischer Bestätigungston ohne Mediendateien:** Der optionale Scan-Ton wird lokal per Web Audio API (`AudioContext`, Sinuston-Oszillator) erzeugt und ist jederzeit stummschaltbar.

---

## 4. Datenschutzrechtliche Begründung (DSGVO / schulischer Kontext)

### 4.1 Personenbezug, Pseudonymisierung & echte Anonymität (Art. 4 Nr. 1 & Nr. 5 DSGVO)

- **Anonyme Kartenzuordnung:** Die App kennt ausschließlich die Zahlen `1` bis `32` sowie die Buchstaben `A`, `B`, `C`, `D`. Es existieren keine Eingabefelder, Importe oder Datenstrukturen für Schülernamen, Kürzel, Klassenbezeichnungen oder Noten. Optional lassen sich vorab rein im RAM Fragetitel (z. B. *„Frage 1: Metalle & Magnet“*) und vorab gesetzte Lösungsbuchstaben (`A`–`D`) hinterlegen — ebenfalls ohne Personenbezug und ohne Speicherung auf dem Gerät.
- **Beamer-/Tafel-Sicherheit der Kachel-Übersicht:** Das rechte/untere Statusfeld (`Karten 1–32`) färbt eine Kachel lediglich grün, sobald die Nummer stabil erfasst wurde – es zeigt dort bewusst **nicht** den gewählten Buchstaben an. Selbst beim Spiegeln des iPad-Bildschirms über AirPlay/Beamer sieht die Klasse weder, wer welche Antwort gegeben hat, noch gibt es Namen dazu.
- **Auswertung nur als Aggregat:** Das Balkendiagramm und die optionale RAM-Sitzungsliste (`F1: 24× · 75%`) speichern ausschließlich Summenzähler pro Antwortoption (`A`, `B`, `C`, `D`) und Gesamtteilnehmerzahl – keine Zuordnung zwischen Kartennummer und Antwort in der Historie.
- **Praxis-Hinweis (Personenbeziehbarkeit im Klassenraum):** Werden Karten fest zugeordnet, handelt es sich rechtlich um **pseudonymisierte personenbezogene Daten** (Art. 4 Nr. 5 DSGVO, relativer Personenbezug über die Zuordnungsliste der Lehrkraft). Da die Verarbeitung jedoch ausschließlich flüchtig im RAM des Dienstgeräts stattfindet und keine Einzelantworten gespeichert werden, bleibt das Risiko minimal. Für **echte Anonymität** (außerhalb des Anwendungsbereichs der DSGVO) wird die zufällige bzw. wechselnde Ausgabe der Karten empfohlen.

### 4.2 Flüchtige Kamerabildverarbeitung ohne Aufzeichnung

- Bei der Erfassung liest die App einzelne Videoframes der Rückkamera (`facingMode: { ideal: "environment" }`) über `procCtx.getImageData()` in einen vorallokierten Graustufen-Puffer (`Uint8Array`) im Arbeitsspeicher ein.
- Jeder nachfolgende Frame überschreibt denselben Speicherbereich (`this._gray`, `this._bin`, `this._labels`, `this._integral`).
- Es werden **weder** Einzelbilder noch Videosequenzen im Gerätespeicher (Fotos-App, Dateisystem) abgelegt **noch** über ein Netzwerk übertragen.
- Da die App nach dem erstmaligen Laden vollständig im **Flugmodus** läuft, ist das Ausbleiben jeder Bild- oder Datenübertragung auch technisch-physikalisch jederzeit nachweisbar.

### 4.3 Datenminimierung & Privacy by Design (Art. 5 Abs. 1 lit. c, Art. 25 DSGVO)

- **Speicherbegrenzung & freiwilliger Aggregat-Export:** Mit einem Klick auf *Nächste Frage / Reset* werden alle Einzelantworten der 32 Karten verworfen (`debouncer.reset()`). Über die Export-Schaltflächen (`.txt` / `.csv`) lassen sich die bis dahin gesammelten rein anonymen Aggregatzahlen (Fragetitel, A/B/C/D-Anzahlen, Prozente, Trefferquote — ausdrücklich ohne Kartennummern) optional lokal als Datei für die Lehrkraft sichern. Nach dem Export lassen sich einzelne Ergebnisse direkt in der Auswertung oder alle erfassten Ergebnisse per 2-Tap-Bestätigung (*Löschen* bzw. *Alles zurücksetzen*) sofort aus dem Arbeitsspeicher entfernen. Beim Schließen oder Neuladen der App geht die gesamte RAM-Sitzung (`SessionHistory`) vollständig verloren.
- **Schutz vor versehentlicher Lokaldatei-Nutzung:** iPadOS Safari sperrt die Kamera-API bei `file://`-Dateien aus Sicherheitsgründen. Die App erkennt dies automatisch (`checkProtocolSafety()`) und informiert transparent über den HTTPS-Zwang, während Druck- und Demo-Funktionen weiterhin nutzbar bleiben.

### 4.4 Einmaliger statischer Abruf (GitHub Pages) vs. schuleigenes Self-Hosting

- **Warum überhaupt HTTPS?** iPadOS Safari gibt `navigator.mediaDevices.getUserMedia` aus Plattformsicherheitsgründen ausschließlich in einem *Secure Context* (HTTPS oder `localhost`) frei.
- **Was geschieht beim initialen Laden über GitHub Pages?** Beim erstmaligen Aufruf der URL (`https://fabian-crypto-sudo.github.io/physik-sims/plickers/`) liefert GitHub Pages wie jeder statische Webserver lediglich die 14 unveränderlichen HTML/CSS/JS/Icon-Dateien aus (technisch bedingte Übermittlung von IP-Adresse/User-Agent beim reinen HTTP-Abruf durch das Lehrer-Dienstgerät, **ohne** Schülerdaten, **ohne** Cookies und **ohne** Login).
- **Danach 100 % offline:** Sobald der Service Worker (`sw.js`) aktiv ist (Anzeige *„Offline bereit“*) und die App auf dem Home-Bildschirm liegt, werden beim Start im Klassenzimmer alle Dateien direkt aus dem lokalen Cache des iPads geladen – auch komplett ohne WLAN oder im Flugmodus.
- **Optionale Schulserver-Bereitstellung:** Da alle Pfade in `index.html`, `manifest.webmanifest` und `sw.js` rein relativ (`./`) gehalten sind, lässt sich der Ordner `plickers/` bei Bedarf ohne eine einzige Code-Änderung auch direkt auf einen schul- oder trägereigenen Webserver (z. B. IServ, Logineo-Webspace oder Schul-NAS mit HTTPS) kopieren.

---

## 5. Technische Funktionsweise des Erkennungs-, Druck- & Testsystems

### 5.1 Benutzerdefiniertes 4×4-ArUco-Wörterbuch (6×6-Raster, IDs `#1`–`#32`)

Statt feingliedriger QR-Codes nutzt das System grobe **4×4-Matrix-Marker mit 1 Zelle breitem Schwarzrahmen** (insgesamt 6×6 Zellen):

- **Maximale Distanz-Robustheit:** Bei einer 104 mm großen gedruckten Karte beträgt eine einzelne Zelle ca. **17,3 mm**, was auf 6–8 m Entfernung zuverlässig auflösbar bleibt.
- **Mathematisch verifizierte Trennschärfe:** Alle 32 Muster in `js/aruco-dict.js` besitzen jeweils 5–11 weiße Innenzellen und eine globale **Mindest-Hamming-Distanz von 5** über alle $32 \times 4 = 128$ möglichen Drehungen (strenger als Standard-`DICT_4X4_50` mit Distanz 4).
- **Fehlerkorrektur in $O(1)$:** Beim Laden baut `aruco-dict.js` einmalig eine 65.536-Einträge-Tabelle (`DECODE_LUT`) im RAM auf. Dadurch werden sowohl exakte Treffer (`hamming = 0`) als auch einzelne gekippte Zellen durch Reflexion/Unschärfe (`hamming = 1`) eindeutig und verzögerungsfrei korrigiert, ohne Verwechslungsgefahr zwischen Karten oder Drehrichtungen.

### 5.2 Bildverarbeitungspipeline in `js/aruco-detector.js`

Jeder Frame durchläuft deterministisch 8 Stufen:

1. **Luminanz-Konvertierung:** Gewichtung `(77·R + 150·G + 29·B) >> 8` in `Uint8Array`.
2. **Adaptive Schwellenwertbildung per Integralbild:** Dynamischer Fenster-Radius (`clamp(9..32, round(w / 68))`) gleicht ungleichmäßige Klassenzimmerbeleuchtung, Gegenlicht am Fenster oder Schattenwürfe aus.
3. **Scanline-Connected-Components (Union-Find):** Findet 4-zusammenhängende dunkle Regionen und filtert unplausible Kleinst- oder Extremformen vorab aus.
4. **Moore-Neighbor-Konturverfolgung:** Verfolgt exakt den Außenrand der jeweiligen Komponente.
5. **Durchmesser-geteilte RDP-Viereckextraktion & Subpixel-Kantenanpassung:** Vereinfacht die Kontur auf 4 Ecken, prüft Konvexität, Seitenverhältnis und Innenwinkel, und schneidet zur Erhöhung der Genauigkeit bei kleinen Fernmarkern PCA-Ausgleichsgeraden entlang der 4 Kanten.
6. **Projektive 3×3-Homographie & Subzell-Abtastung:** Entzerrt das Perspektiv-Viereck über ein 8×8-Gleichungssystem (Gauß-Elimination mit Pivotisierung) und mittelt je $3 \times 3$ bilineare Abtastpunkte pro Zelle.
7. **Otsu-Schwelle & strenge Validierung:** Berechnet den optimalen Kontrast-Schwellwert lokal pro Kandidat, verlangt mindestens 19 von 20 schwarzen Randzellen sowie eine helle weiße Ruhezone außerhalb des Markers (verhindert Fehlalarme auf Kleidung, Heften oder Möbeln).
8. **Kanonische Orientierung (`A`/`B`/`C`/`D`):** Ermittelt aus der erkannten Rotation `rot` den kanonischen Oben-Vektor der Karte. Ein ±5°-Sicherheitsbereich rund um exakte 45°-Diagonalen verhindert unentschlossenes Hin- und Herspringen beim Halten.

### 5.3 Zeitliche Stabilisierung & Druckbogen

- **Entprellung (`ScanDebouncer`):** Eine Karte wird erst bestätigt, wenn derselbe Buchstabe in **3 konsistenten Frames** in Folge erkannt wurde. Dreht ein Schüler die Karte zu einer anderen Antwort, wird das Ergebnis nach 3 konsistenten Frames der neuen Richtung sauber aktualisiert. Während der Stabilisierung zeigt das Kamera-Overlay einen gestrichelten bernsteinfarbenen Rahmen (`#14: B?`), danach einen grünen Rahmen (`#14: B`).
- **A4-Druckgenerator (`print-sheet.js`):** Erzeugt über `@media print` 16 A4-Hochformatseiten mit je 2 A5-Querkarten (210 mm × 148 mm) und gestrichelter Schnittlinie. Der 104 mm große Marker wird von einem großzügigen weißen Rand sowie dezenten, grauen `11 pt`-Buchstaben `A`/`B`/`C`/`D` (ausgerichtet zur jeweiligen Leserichtung des Schülers) und einer kleinen Kartennummer (`#1`–`#32`) umgeben. Einzelne verlorene Karten lassen sich gezielt nachdrucken.

---

## 6. Eigenständige Nachprüfbarkeit (Audit-Leitfaden für DSB / IT-Admin)

Die Einhaltung aller genannten Zusagen lässt sich in wenigen Minuten unabhängig prüfen:

1. **Automatisierte Test- und Hygiene-Suite ausführen (Node.js):**
   ```bash
   node plickers/tests/verify-detector.mjs
   ```
   Die Suite prüft neben der Erkennungsgenauigkeit (`128/128` IDs × Orientierungen, `8/8` Karten gleichzeitig im 1280×720-Bild inkl. 28 px Fernabstand, `0` Fehlalarme) automatisiert alle produktiven Dateien unter `plickers/` darauf, dass **kein** `localStorage`, **kein** `sessionStorage`, **kein** `document.cookie` und **keine** externen `http(s)://`-URLs existieren sowie dass `manifest.webmanifest` und `sw.js` vollständig konsistent sind.
2. **Browser-Entwicklertools prüfen (Safari Web-Inspektor / Chrome DevTools):**
   - Tab **Netzwerk:** Nach dem ersten Laden und Aktivieren des Service Workers erscheinen beim Scannen, Auswerten und Zurücksetzen **0 Netzwerk-Anfragen**.
   - Tab **Speicher / Application:** *Cookies*, *Local Storage*, *Session Storage* und *IndexedDB* bleiben durchgehend leer. Im *Cache Storage* liegt ausschließlich der statische App-Cache `offline-plickers-v3`.
3. **Flugmodus-Test auf dem Dienst-iPad:**
   - App einmal über HTTPS öffnen, warten bis oben **„Offline bereit“** steht (und optional *Zum Home-Bildschirm* hinzufügen), danach WLAN & Mobilfunk deaktivieren (Flugmodus). Die komplette App inklusive Kamera-Erkennung, Auswertung und Druck funktioniert unverändert weiter.

---

## 7. Empfohlene Praxis-Leitlinien für den Unterrichtseinsatz

- **Dienstgerät nutzen:** Ausschließlich auf dem dienstlich verwalteten iPad der Schule einsetzen.
- **Offline-Modus vor der Stunde aktivieren:** Nach der einmaligen Installation vom Home-Bildschirm lässt sich die App im Klassenzimmer problemlos ohne WLAN bzw. im Flugmodus betreiben.
- **Karten anonym ausgeben:** Die nummerierten Karten (`#1`–`#32`) zu Stundenbeginn ohne Namenszuordnung austeilen – so bleiben selbst zufällige Antworten ohne jeden Personenbezug.
- **Transparenz gegenüber der Klasse:** Kurz erklären, dass die App weder Namen kennt noch Fotos/Videos speichert, sondern nur geometrische Schwarz-Weiß-Kartenmuster im Arbeitsspeicher zählt (auf Wunsch direkt über das rote/grüne Overlay am Beamer oder im Demo-Modus demonstrierbar).
