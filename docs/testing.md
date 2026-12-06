# Entwicklung, Tests und M1-Acceptance

Stand: 2026-11-28. Die lokale TypeScript-Basis einschließlich Tests, Build und Paketprüfung ist implementiert und geprüft. Die M1-VM-Acceptance für Revision `5e73252` ist abgeschlossen; Befehle, Exitcodes, Hashes und Grenzen stehen im [M1-Acceptance-Report](m1-acceptance.md). Der [M0-Nachweis](m0-feasibility.md) gilt für den isolierten PoC, nicht für das M1-Artefakt. [VM-Voraussetzungen und Blocker E1–E6](vm-readiness.md) werden gesondert geführt; hier wurde keine VM gestartet und der aktive Desktop nicht verändert.

## Voraussetzungen und Installation der Entwicklerwerkzeuge

Benötigt werden Node.js ab 22.18 gemäß Paketmanifest, npm, Python 3 mit Standardbibliothek, GJS sowie `gnome-extensions` mit dem Unterbefehl `pack`. Es wird keine laufende Shell für lokale Prüfungen benötigt. Tatsächlich geprüft auf Fedora 45:

| Werkzeug | Erhobene Version |
| --- | --- |
| Node.js / npm | 22.23.1 / 10.9.8 |
| Python | 3.15.2 |
| GJS | 1.90.1 |
| GNOME Shell / Mutter | 51.1 / 51.1 |
| GLib | 2.90.1 |
| TypeScript | 7.0.2, exakt als Entwicklungsabhängigkeit gesperrt |
| GNOME-/GJS-Typdefinitionen | `@girs/gnome-shell` 51.0.1, `@girs/gjs` 5.6.0 |

Versionen und Packaging-Funktion lesend ermitteln:

```sh
node --version
npm --version
python3 --version
gjs --version
gnome-shell --version
rpm -q gnome-shell mutter gjs glib2
gnome-extensions help pack
```

Danach im Repository-Stamm:

```sh
npm ci --ignore-scripts
npm run check
```

`npm ci` nutzt die exakten direkten Versionen und die transitive Auflösung aus [package-lock.json](../package-lock.json). Dafür ist normalerweise Netzwerkzugang zum npm-Registry erforderlich; die Extension selbst verwendet kein Netzwerk. Installationsskripte bleiben deaktiviert. Keine Pakete global installieren, keine neue TypeScript-Initialisierung ausführen und keinen Bundler hinzufügen. Fehlende Systemwerkzeuge zunächst passend zur Entwicklungsumgebung bereitstellen; hier wurden keine Systempakete installiert.

Herkunft, Lizenzangaben, Plattformpakete und Wartungsfolgen sind in der [Architekturentscheidung](decisions/0001-m1-development-baseline.md) dokumentiert. Die private npm-Kennung und `UNLICENSED` legen keine öffentliche Projektlizenz fest.

## Lokale Befehle und ihre Aussage

| Befehl | Prüfung / Ausgabe |
| --- | --- |
| `npm run typecheck` | TypeScript ohne Ausgabe; `strict`, zusätzliche Zustands-/Override-Prüfungen und `skipLibCheck: false` |
| `npm run build` | gültige TypeScript-Quellen aus `src/` als ES2022-Module nach `dist/` übersetzen; keine Ausgabe bei Compilerfehlern |
| `npm test` | 15 Paket-/Fehlerpfadtests mit Python `unittest`, ohne laufende Shell |
| `npm run test:m0` | sieben bestehende Isolations-/Launcher-Tests; startet den realen M0-PoC nicht |
| `npm run package` | frisch bauen, mit `gnome-extensions pack` paketieren und Inhalt/GJS-Syntax prüfen |
| `npm run check:package` | vorhandenes Standard-ZIP erneut prüfen, ohne neu zu bauen oder zu installieren |
| `npm run check` | Type-Checking, beide lokalen Testsuiten, Build und Paketprüfung nacheinander ausführen |

Fehlschläge stoppen die Gesamtkette mit einem Fehlerstatus. `npm run package` ist der reguläre Packaging-Weg: Der vorgeschaltete Build verhindert, dass nach einem Compilerfehler stillschweigend ältere Ausgabe paketiert wird. `check:package` prüft ein vorhandenes Artefakt und ersetzt diesen Build nicht. Kein lokaler Befehl installiert die Extension, aktiviert sie oder schreibt Desktop-Einstellungen.

Die Paketprüfung fordert genau `metadata.json` und `extension.js`, prüft Metadaten gegen die Revision, lehnt unerwartete oder doppelte ZIP-Einträge und Symlinks ab und prüft ZIP-Integrität, Textkodierung und einen nicht leeren Einstieg. GJS parst anschließend das ES-Modul, ohne seine Imports oder seinen Code auszuführen. Die CLI-Tests zeigen sowohl den erfolgreichen Parserlauf mit einem Shell-Import als auch Exitstatus 1 bei beschädigtem Archiv und ungültiger JavaScript-Syntax.

Beschädigte DEFLATE-Daten werden ebenfalls als Paketfehler mit Exitstatus 1 gemeldet. Die beiden Regressionstests verwenden ein echtes komprimiertes ZIP mit ungültigem DEFLATE-Blocktyp: Der direkte Validator muss `PackageError` melden, die CLI `Package check failed` ohne Python-Traceback. Vor der Korrektur scheiterten beide Tests am unbehandelten `zlib.error`.

Der [M1-Einstieg](../src/extension.ts) besitzt keine eigenen Signale, Timer, UI-Objekte, Einstellungen oder Workspace-Operationen. Deshalb werden keine Ressourcen nur für ein Testbeispiel eingeführt und keine leeren Lifecycle-Methoden über künstliche Shell-Mocks als GNOME-Nachweis getestet. Sobald eigene Ressourcen oder Logik hinzukommen, sind ihre Verantwortlichkeiten, Teilfehler und Freigabe mit geeigneten Tests abzusichern. Laden und realer Lifecycle bleiben Teil der VM-Acceptance.

Es gibt keinen Coverage-Grenzwert, kein zusätzliches Testframework und keine CI-Konfiguration. Die lokalen Befehle können später unverändert in CI aufgerufen werden. Die TypeScript-Prüfung und GJS-Syntaxprüfung sind kein umfassender Linter oder Kompatibilitätsbeweis.

## Paket und Deployment in der Test-VM

Das geprüfte Artefakt ist `build/workspace-extender@local.invalid.shell-extension.zip`. `workspace-extender@local.invalid` ist die technische Entwicklungs-UUID. Das ZIP enthält keine npm-Pakete, Typdefinitionen, TypeScript-Quellen, Tests oder Compiler. Änderungen an der Zahl der Laufzeitdateien erfordern eine entsprechende bewusste Aktualisierung des Packagings und ihrer Tests.

Die folgenden VM-Schritte wurden am 2026-11-28 in der separaten GNOME-51-Wayland-VM tatsächlich ausgeführt ([Acceptance-Report](m1-acceptance.md)); für Wiederholungen dienen sie weiter als Anleitung. Zugang, Snapshot und Reset stehen in der [VM-Bereitschaft](vm-readiness.md), die automatisierte Fensterprüfung in den [M1-Test-Helper](../experiments/m1/README.md). Der [VM-Ablauf](vm-readiness.md#m1-lifecycle-und-deinstallation-im-gast) beschreibt Ausgangszustand, Installation, Enable/Disable/Enable, Fenstererhalt, Neustart, Deinstallation, Wiederinstallation und Reset.

Vor der Übertragung auf der freigegebenen Revision ausführen und Ergebnis samt Artefaktidentität notieren:

```sh
npm run check
npm run check:package
sha256sum build/workspace-extender@local.invalid.shell-extension.zip
```

Das Übertragungsverfahren wird mit dem VM-Aufbau festgelegt. Nur das geprüfte ZIP und gegebenenfalls eine bereinigte Test-Quellkopie übertragen, keine privaten Hostdateien oder impliziten Home-Freigaben. Im Gast die Prüfsumme vergleichen und Shell/Mutter/GJS sowie die echte grafische Wayland-Sitzung prüfen. Die Versionsliste in den Metadaten ist lediglich das Testziel.

Ausschließlich im Gast und nach dessen sauberer Baseline mit dem übertragenen ZIP beginnen:

```sh
gnome-extensions install ./workspace-extender@local.invalid.shell-extension.zip
```

Bei erforderlicher neuer Anmeldung ausschließlich den Gast ab-/anmelden; anschließend synthetische Testfenster neu öffnen. Den vollständigen Aktivierungs- und Deinstallationsablauf aus der VM-Anleitung ausführen. Keine bestehende Installation mit `--force` übergehen und niemals den aktiven Hostdesktop für diesen Test verwenden. CLI-Erfolg allein beweist keine erfolgreiche Aktivierung.

### Kontrollierter Initialisierungsfehler – vorbereitet, noch nicht ausgeführt

Für E6 ist im aktuellen ressourcenfreien Einstieg die folgende genaue Änderung vorgesehen: **nur in einer separaten wegwerfbaren Gast-Quellkopie** den Inhalt von `enable()` ersetzen durch:

```ts
override enable(): void {
    throw new Error('M1_INIT_PROBE');
}
```

Keinen Schalter und keine Fehleroption in den normalen Produktcode aufnehmen. Original- und geänderten Quell-/Paket-Hash festhalten, die Testvariante dort mit `npm run package` bauen und ausschließlich auf einem zurückgesetzten Gaststand ohne vorhandene UUID installieren. Durch eine neue Gastanmeldung das geänderte ES-Modul laden; bloßes Disable/Enable lädt einen bereits importierten Modulstand nicht neu.

Aktivierung muss den absichtlichen Fehler sichtbar melden. Danach Desktop-Nutzbarkeit, Testfenster und Zustand nach Deaktivierung prüfen. Der aktuelle Einstieg hat keine zuvor angelegten eigenen Ressourcen; dieser Fehlerfall belegt daher Fehlerdiagnose und Wiederanlauf, keinen noch nicht vorhandenen Teilinitialisierungs-Cleanup. Wenn Ressourcen hinzukommen, Fehler zusätzlich nach ihrer Anlage auslösen und deren Freigabe wirklich beobachten.

Anschließend zum sauberen Gast-Baseline-Stand zurückkehren, unverändertes geprüftes Original installieren, erneut anmelden und Enable/Disable/Enable nachweisen. Fenstererhalt wird innerhalb der laufenden Sitzung bei Deaktivierung/Deinstallation geprüft; reguläre Gastabmeldung und Neustart sind davon getrennte Installationsprüfungen und keine Session-Wiederherstellung.

Diagnosen auf die Test-UUID und den betreffenden Zeitraum im Gast beschränken. Keine privaten Fenstertitel, Tokens oder vollständigen Journale ins Repository übernehmen. Nachweise für Fehler, Erfolg, Deinstallation und Reset liegen seit 2026-11-28 im [Acceptance-Report](m1-acceptance.md) vor.

### Messpunkte für den VM-Lifecycle – nur in der Gast-Testkopie

Vor dem Lauf Original-ZIP und beide Quell-/Paketvarianten per Hash identifizieren. Eine erfolgreiche Aktivierung, den absichtlichen Fehler und die Wiederherstellung jeweils auf einem definierten Gaststand prüfen. Zwei synthetische Testfenster mit bekannter Zuordnung vorbereiten; relevante Einstellungen und Beginn/Ende des Messzeitraums notieren. Nach jeder angeforderten Zustandsänderung Exitstatus, Ausgabe von `gnome-extensions info workspace-extender@local.invalid`, tatsächlich sichtbaren Shell-Zustand und Fensterzustand festhalten.

Für einen beobachtbaren erfolgreichen Durchlauf darf ausschließlich die wegwerfbare Gast-Quellkopie vorübergehend diese Marker enthalten:

```ts
override enable(): void {
    log('M1_PROBE_ENABLE_ENTER');
    log('M1_PROBE_ENABLE_RETURN');
}

override disable(): void {
    log('M1_PROBE_DISABLE_ENTER');
    log('M1_PROBE_DISABLE_RETURN');
}
```

Die GJS-Funktion `log()` ist in den vorhandenen Typdefinitionen deklariert; dafür keine Browser-DOM-Typen, zusätzlichen Abhängigkeiten oder Änderungen an der normalen Typkonfiguration einführen. Diese Variante im Gast bauen und nach neuer Gastanmeldung untersuchen. Die Marker dienen nur dazu, tatsächliche Methodenaufrufe und ihr normales Ende im zeitlich begrenzten Gastprotokoll zu erkennen; sie messen keine Ressourcenfreigabe. Bereits aktive beziehungsweise bereits inaktive Zustände können einen erneuten CLI-Aufruf ohne neuen Lifecycle-Aufruf beantworten. Deshalb Beobachtungen an tatsächlichen Statuswechseln ausrichten und automatisch beim Anmelden erfolgte Aktivierungen gesondert erfassen.

In einer getrennten Fehlerkopie `M1_PROBE_ENABLE_RETURN` durch `throw new Error('M1_INIT_PROBE')` ersetzen. Erwartet werden ein Eintrittsmarker, der absichtliche Fehler und kein normaler Rückkehrmarker für diesen Aktivierungsversuch. **Nicht voraussetzen, dass GNOME nach einem fehlgeschlagenen `enable()` automatisch `disable()` aufruft.** Tatsächliches Verhalten protokollieren. Sobald eine spätere Extension selbst Ressourcen anlegt, muss ihr Aktivierungspfad Teilfehler selbst bereinigen; der ressourcenfreie M1-Einstieg hat solche Ressourcen noch nicht.

| Messpunkt | Erforderliche Beobachtung / Aussagegrenze |
| --- | --- |
| Enable/Disable/Enable mit Erfolgsvariante | passende Eintritts-/Rückkehrmarker und übereinstimmender tatsächlicher Shell-Status; keine Änderung der Testfenster, Zuordnung oder relevanten Einstellungen |
| Fehleraktivierung | `M1_INIT_PROBE` sichtbar, fehlende normale Rückkehr, Fehlerzustand erfasst; Desktop und Testfenster bleiben nutzbar |
| Eigene Ressourcen | aktuellen Code gegenprüfen: keine Signalverbindungen, GLib-Quellen, UI-Objekte oder Einstellungsänderungen; keine erfundenen Null-Zähler als Messung verwenden |
| Wiederanlauf | saubere Baseline und unverändertes Original-ZIP wiederherstellen, Hash vergleichen, neue Gastanmeldung und erneuten fehlerfreien Lifecycle nachweisen |
| Deaktivierung/Deinstallation | bestehende synthetische Fenster erhalten; Paketdateien und tatsächlich eigene Ressourcen entsprechend VM-Anleitung prüfen |

Zum Abschluss das unveränderte Originalartefakt ohne Marker installieren und dessen Lifecycle ebenfalls prüfen. Die instrumentierten Kopien und ihre Pakete anschließend aus der Test-Environment entfernen beziehungsweise auf die Baseline zurücksetzen. Kein Marker, Testschalter, Zähler oder Fehlerzweig wird dafür in den normalen Produktcode übernommen. Bei geänderten Ressourcen im finalen Artefakt diese Messanleitung vor dem Lauf konkret erweitern; die aktuelle Anleitung belegt keine zukünftigen Cleanup-Pfade.

## Tatsächlich ausgeführte lokale Prüfungen am 2026-11-27

| Prüfung | Ergebnis |
| --- | --- |
| `npm run check` im Working Tree | bestanden: strenges Type-Checking, 13 Pakettests, sieben M0-Launcher-Tests, Build und Paketprüfung |
| `npm ci --ignore-scripts --no-audit --no-fund` in temporärer sauberer Quellkopie mit eigenem npm-Cache | bestanden; 44 Pakete auf dieser Plattform installiert, keine Installationsskripte ausgeführt |
| `npm run check` in derselben Quellkopie | bestanden; dieselben 20 lokalen Tests, Build und Paketprüfung |
| `npm run check:package` in derselben Quellkopie | bestanden; vorhandenes Artefakt erneut geprüft |
| Negative Compilerprobe mit falscher Typzuweisung und projektgleichen Compileroptionen | Fehlerstatus; kein JavaScript erzeugt |
| Dokumentierte Fehler-/Marker-Varianten für den VM-Lifecycle | drei temporäre TypeScript-Varianten mit der vorhandenen strengen Konfiguration und `noEmit` geprüft; GJS-Verfügbarkeit von `log()` lesend bestätigt; keine Variante ausgeführt oder installiert |
| ZIP-/CLI-Fehlerpfade | erwartete Ablehnung unter anderem bei falschem Archiv, unpassenden Metadaten, doppelten/unerwarteten Einträgen und ungültiger JavaScript-Syntax; Tests bestanden |
| Herkunft/Lizenzen | direkte Metadaten, installierte Manifeste, Lizenztexte und Lockfile geprüft; 63 gesperrte Paket-/Plattformvarianten, ausschließlich npm-Registry-Adressen mit Integritätswerten, MIT-/Apache-2.0-Deklarationen, keine `hasInstallScript`-Einträge |

Die saubere Quellkopie wurde aus den erforderlichen Dateien für Compiler, Packaging, Tests und M0-Launcher angelegt. Sie enthielt anfangs weder `node_modules/` noch `dist/`, `build/` oder `.git/`. In ihr wurden Installation und Prüfungen ausgeführt, danach wurde sie entfernt. **Dies war kein frischer Git-Checkout.** Im Repository existierte zum Prüfzeitpunkt noch kein Commit (`git rev-parse --verify HEAD` schlug fehl). Es wurde deshalb kein Commit, Branch oder Checkout für diesen Nachweis erzeugt.

Der M0-PoC wurde in diesem M1-Arbeitsstrang nicht erneut auf GNOME ausgeführt; seine vorhandenen sieben Launcher-Tests wurden als lokale Regressionen ausgeführt. Kein M0-Ergebnis und kein Parser-/Pakettest wird zur M1-VM-Acceptance umgedeutet. Es wurden keine M2-Funktionen implementiert.

## Paketfehler-Korrektur am 2026-11-27

Nach Sicherung der unveränderten M1-Basis wurden zwei Regressionstests ergänzt. Vor der Korrektur: ein Testfehler durch `zlib.error`, ein fehlgeschlagener CLI-Test wegen des Tracebacks; die übrigen 13 Tests bestanden. Nach spezifischer Übersetzung von `zlib.error` in `PackageError` bestand `npm run check` im Working Tree mit 15 Paket-/CLI-Tests, sieben M0-Launcher-Tests, strengem Type-Checking, Build und ZIP-/GJS-Syntaxprüfung. Dieser lokale Nachweis umfasst weder Laden noch Lifecycle in GNOME.

## Frischer lokaler Clone nach dem Paketfehlerfix

Am 2026-11-27 wurde nach den getrennten Basis- und Fehlerfix-Commits ein echter lokaler Git-Clone mit `git clone --no-local` aus diesem Repository erstellt. Geprüfte Revision: `0f28943f27d00c9d7600156968c5f27c603f680e`. Der Clone enthielt anfangs weder `node_modules/` noch `dist/` oder `build/`; Quelltexte wurden nicht aus dem Working Tree kopiert. Ein eigener anfangs leerer npm-Cache lag außerhalb des Clone-Verzeichnisses. Der Cache enthält heruntergeladene Entwicklungsabhängigkeiten und ist keine Quellkopie.

Ausgeführt wurden `npm ci --ignore-scripts --no-audit --no-fund` mit diesem Cache sowie `--fetch-retries=0 --fetch-timeout=15000`, danach im Clone `npm run check`, `npm run check:package`, `git status --short` und die SHA-256-Prüfung des erzeugten ZIPs. Der erste Installationsversuch in der Netzwerksandbox schlug fehl: npm meldete „Exit handler never called“, das Protokoll enthielt DNS-Fehler `EAI_AGAIN` beim npm-Registry. Derselbe Installationsbefehl mit freigegebenem Netzwerkzugriff bestand und installierte 44 Pakete. Keine Installationsskripte wurden ausgeführt.

| Prüfung im frischen Clone | Tatsächliches Ergebnis |
| --- | --- |
| `git rev-parse HEAD` | `0f28943f27d00c9d7600156968c5f27c603f680e` |
| Installation mit eigenem Cache | bestanden nach Netzwerkfreigabe; 44 Pakete |
| `npm run check` | bestanden: strenges Type-Checking, 15 Paket-/CLI-Tests, sieben M0-Launcher-Tests, Build und ZIP-/GJS-Syntaxprüfung |
| `npm run check:package` | bestanden |
| `git status --short` nach den Prüfungen | leer; keine versionierten Quellen verändert |
| SHA-256 des ZIPs | `5bd268787c5635ea9c4302947ab9829558c815f73d81c7707f3a742a5053419f` |

Der ZIP-Hash identifiziert dieses konkrete Testartefakt; bytegleiche ZIPs über mehrere Builds wurden nicht zugesichert oder geprüft. Der Clone lag unter einem temporären Verzeichnis und wurde anschließend einschließlich Abhängigkeiten und eigenem Cache entfernt. Es wurde keine GNOME-Sitzung gestartet und keine Extension installiert. Die damaligen noch unversionierten Plan-/VM-Dokumente waren nicht Bestandteil dieser Clone-Revision; ihre spätere Dokumentationsprüfung ist ein eigener Aspekt. Dieser Nachweis bestätigt den lokalen Build-/Test-Einstieg, kein vollständiges Deployment, Lifecycle-Prüfung oder GNOME-Kompatibilität. M1.3/M1.4/M1.7 bleiben bis zur erforderlichen weiteren Acceptance offen.

## M1-Acceptance und Testprotokoll

Die M1-VM-Acceptance vom 2026-11-28 ist im [Acceptance-Report](m1-acceptance.md) nach dem folgenden Schema protokolliert: frischer Checkout `5e73252`, Original-ZIP `6699f9f1…d6cb`, Fedora 45 / Shell und Mutter 51.0 / GJS 1.90.0 / Wayland, KVM-VM mit internem Baseline-Snapshot. Enable/Disable/Enable, Initialisierungsfehler, Fenstererhalt, Gastneustart, Deinstallation, Wiederinstallation und abschließendes Reset bestanden. Er gilt nicht für spätere Quellstände.

Für künftige VM-Nachweise mindestens erfassen:

```text
Datum / Prüfer / Task-IDs:
Revision und Artefakt-Hash:
Gast-OS / Medium / authentifizierte Prüfsumme:
Virtualisierung / CPU / RAM / Disk / Reset-Baseline:
Shell / Mutter / GJS / tatsächlicher Sitzungstyp:
Weitere aktive Extensions:
Installations-/Prüfbefehle und Exitstatus:
Aktivieren / Deaktivieren / Wiederaktivieren:
Fault-Injection: genaue Änderung, Hash, beobachteter Fehler:
Cleanup entsprechend tatsächlich eigener Ressourcen:
Testfenster während Deaktivierung und Deinstallation:
Gast-Neustart / erneutes Laden:
Deinstallation / Neuanmeldung / Wiederinstallation:
Reset und überprüftes Ergebnis:
Frischer Git-Checkout: tatsächliche Befehle und Ergebnisse:
Offene Prüfungen / Fehler / Grenzen:
```

Initial GNOME 51 unter Wayland untersuchen. Weitere Hauptversionen erst nach Quellenprüfung, lokalen Prüfungen und echter wiederholter VM-Acceptance als unterstützt ausweisen. Multi-Monitor-Betrieb, Custom Hot Corners, optionale zweiachsige Gesten, Anwendungskonfiguration und Session-Wiederherstellung gehören nicht zu dieser minimalen M1-Acceptance.

## M3 Übersichtsintegration am 2026-11-30

Der ausdrücklich freigegebene [isolierte Versuch](../experiments/m3-overview/README.md) prüft eine eigene Inhaltskomponente anstelle des App-Rasters. Er ist getrennt von den Produktquellen und wird nicht ins Produkt-ZIP gepackt. `npm run test:m3-overview` prüft lokal neun Sicherheits-/Diagnostikfälle einschließlich GJS-Modulsyntax, ohne Imports auszuführen oder eine Shell zu starten. Diese Prüfungen gehören auch zu `npm run check`; die vollständige lokale Gesamtkette bestand nach den Probeänderungen.

Der reale Runner verweigert Ausführung außerhalb einer erkannten KVM-/QEMU-VM beziehungsweise GNOME 51. Innerhalb der dedizierten Test-VM wurden zwei neue private Headless-Wayland-Sitzungen mit eigenen temporären XDG-Verzeichnissen, Keyfile-Einstellungen und einem D-Bus ohne Dienstaktivierung gestartet. Tatsächlicher Stand: Shell/Mutter 51.0, GJS 1.90.0, Software-Rendering, ein virtueller Monitor mit 1366 × 768. Wirksame Animationen werden für diesen funktionalen Test mit GNOMEs privatem `force_animations`-Schalter ermöglicht und anschließend zurückgegeben.

- [Normallauf](m3-overview-results.json): 49/49 Prüfungen, Exitstatus 0. Native Übersichtsstufen, Suche, Dash, Tab-/Pfeilnavigation, Ctrl+Alt+Tab-Popup-Weg, nativer App-Auswahlpfad, synthetischer Gestenübergang/-abbruch und drei Aktivierungs-/Deaktivierungszyklen bestanden.
- [Fehlstartlauf](m3-overview-failure-results.json): 6/6 Prüfungen, Exitstatus 0. Absichtlicher Fehler nach Austausch der Referenzen und Methoden; GNOME meldet ERROR, die ursprüngliche UI funktioniert wieder, Fenster und Workspaces bleiben erhalten.
- Alle acht Quellhashes je Bericht wurden mit den lokalen verwendeten Quellen verglichen. Ursprüngliche Referenzen, Actor-Reihenfolge, Methodenidentitäten und Fokuszuordnung wurden im Lauf geprüft. Keine neuen unerwarteten Shell-Fehler.

Der Runner hält die bereits vor Einschalten der Probe entstandenen Meldungen über den fehlenden CalendarServer separat im Bericht fest. Spätere neue Meldungen führen weiterhin zum Fehlerstatus; der absichtliche Fehlstart ist ausschließlich über seinen exakten Ziel-Extension- und Fehlertext zugelassen. Details zu einem frühen Tab-Fehler, der Korrektur der Diagnostikerkennung und dem VM-Startproblem stehen im [Machbarkeitsbericht](m3-overview-feasibility.md).

Die vier synthetischen Testfenster behielten ihre Identität und Workspace-Zuordnung; die Probe fordert keine Workspace- oder Fensterbewegung an. Nach Sicherung der Ergebnisse wurde die zuvor ausgeschaltete Test-VM regulär über ihren Guest Agent heruntergefahren. Es wurde keine Extension auf dem aktiven Hostdesktop installiert.

Grenzen: Das ist ein funktionaler Headless-Nachweis innerhalb einer VM. Physisches Touchpad, Rendering-Leistung, Live-Stapelvorschauen, Drag-and-drop, Walzen, mehrere Monitore, Skalierungswechsel, Sperrbildschirm, vollständige Barrierefreiheit und GNOME 51.1 sind damit nicht abgenommen. M3.1/M3.3 und die vor produktiver Umsetzung verlangte Gesamteinschätzung bleiben offen.


## M3 G2 – Hardwaretest vorbereiten

Status: Vorbereitung nach erfolgreichem manuellen VM-Nachtest; **G2 nicht
abgenommen**. Maßgeblich sind [M3-Plan und Gates](m3-plan.md). Der Test muss auf
echter Grafik in einem separaten GNOME-Testbenutzerkonto stattfinden, nicht in
der Arbeitssitzung und nicht in der VM. Das Anlegen eines Kontos, zusätzliche
Systempakete und Eingriffe in die laufende Arbeitssitzung erfolgen nicht allein
aufgrund dieser Anleitung. Das separat angelegte Konto heißt `workspace-test`;
der Nutzer hat den funktionalen Hardware-Vorlauf darin bestätigt. Die
Leistungsmessung selbst ist noch offen.

### Vor dem Test

1. Eigenes Testkonto verwenden, ohne private Projekte, Browserprofile oder
   Arbeitsdaten zu übernehmen. Arbeitskonto nicht abmelden oder neu starten.
   Für vergleichbare Messungen keine zweite aktive grafische Sitzung parallel
   belasten; ein reiner funktionaler Vorlauf ist von der Messung zu trennen.
2. Tatsächliches GNOME 51, Wayland und Hardware-Rendering im Testkonto
   nachweisen. GNOME-Version allein belegt keinen Hardware-Renderer; Renderer
   und Treiberversion anhand der dort verfügbaren Grafikdiagnose festhalten.
   Ein Software-Renderer ist kein Ersatz für G2.
3. Monitor, Auflösung, Bildwiederholrate, Skalierung, Grafikgerät, Treiber,
   Energieprofil und wirksame Animationseinstellung protokollieren. Für den
   ersten Vergleich bei einem Monitor und unveränderter Skalierung bleiben;
   weitere Konfigurationen gehören zur späteren Härtung.
4. Geprüftes Entwicklungs-ZIP mit SHA-256 und zugehörigem Quellstand sichern;
   bei uncommittierten Änderungen auch den Diff bzw. die geänderten
   Quellinhalte sichern. Einen Commitnamen allein nicht als Paketidentität
   behandeln. Installation ausschließlich im Testkonto gemäß der vorhandenen
   Installationsanleitung, Registrierung nötigenfalls nach neuer Anmeldung.
5. Vorherigen Zustand von dynamischen Workspaces und aktiven Extensions
   notieren. Für diesen Test sind native dynamische Workspaces erforderlich.
   Nur das Testkonto konfigurieren; keine globalen Einstellungen ändern.
6. Für G2 ein geeignetes Messwerkzeug zur Erfassung von Bildzeiten und
   Eingabereaktion auswählen und dessen Aufzeichnung an GNOMEs Normalübersicht
   erproben. Keine neue Systeminstallation ist hiermit ausgeführt oder
   vorausgesetzt. Stoppuhr, subjektiver Eindruck und RSS allein reichen nicht
   als vollständiger Leistungsnachweis.

### Vergleich und Abläufe

Mit synthetischen Testfenstern zuerst die native Übersicht bei deaktivierter
Extension messen, danach die Karte mit aktivierter Extension in derselben
Sitzung. Gleiche Fensterzahl, Apps, Auflösung und Einstellungen verwenden.
Die native Übersicht ist linear, die Karte zweidimensional: vergleichbare
Abläufe und unvermeidbare Unterschiede ausdrücklich festhalten. Beide
Varianten aufwärmen; beim Wiederholungsvergleich dieselbe Reihenfolge und
Anzahl von Öffnen/Schließen sowie dieselben Ruhezeiten verwenden.

- Kleines Szenario: sieben belegte Desktops als 4/2/1-Stapel in der Karte.
- Überlauf: einen Stapel über die Bildschirmhöhe hinaus erweitern; außerdem
  mehrere seitliche Stapel erzeugen. Tatsächliche Anzahl der Desktops und
  Fenster pro Desktop notieren, mehrere Apps verwenden.
- Übersicht öffnen/schließen; Kacheln wählen; mit Pfeilen navigieren und
  scrollen; ganze Desktops im Stapel, zwischen Stapeln und in Lücken ablegen.
- Mausziehen an den Rand, Randscrollen und Abbruch per Escape/außerhalb testen.
  Strg+Pfeile und Loslassen von Strg sowie Abbruch testen.
- Suche öffnen, App starten, Karte erneut öffnen, wieder suchen, abbrechen und
  sofort per Tastatur umordnen; auf verlorenen Fenster- und Kachelfokus achten.
- „Neuer Desktop oben“ und „neue Spalte rechts“ mehrfach mit demselben Fenster
  auslösen; dokumentierte No-ops von einem fehlenden Aufruf unterscheiden.
- Nach wiederholten Zyklen auf verbleibende Eingabesperren, Fensterverlust,
  ungewollte Verschiebungen und eine weiter wachsende Speichernutzung achten.
  Speicher jeweils nach gleicher Ruhezeit erfassen, nicht verschiedene Phasen
  miteinander vergleichen. Native und Kartenmessungen wiederholen, um
  einmalige Aufwärmkosten von fortgesetztem Wachstum zu unterscheiden.

Keine beliebige FPS- oder Speicherschwelle erfinden. Bildzeit-Ausreißer,
verzögerte Eingaben, Fokusverlust oder nicht abklingendes Wachstum samt
vergleichbarer Baseline festhalten. Bei Auffälligkeiten G2 offen lassen,
Ursache eingrenzen und die betroffene Prüfung wiederholen; vor P6 keine
Live-Vorschauen hinzufügen.

### Abschluss und Nachweis

Ergebnis mit Paket-/Quellidentität, Messwerkzeug und Aufzeichnungsparametern,
Systemdaten, Fensteraufbau, Wiederholungen, nativen Vergleichswerten,
Kartenwerten, Auffälligkeiten und Grenzen dokumentieren. Profilaufzeichnungen
können Fenster-/Prozessdaten enthalten: nur synthetische Daten verwenden und
Rohaufzeichnungen lokal behalten. Noch nicht ausgeführte Messungen bleiben
ausdrücklich offen.

Nach dem Test die Extension im Testkonto deaktivieren und prüfen, dass GNOMEs
Übersicht und Bedienung wieder nativ sind und Testfenster erhalten bleiben.
Nur eigens für den Test geänderte Einstellungen auf die notierten Werte
zurückstellen, ohne zwischenzeitliche fremde Änderungen zu überschreiben.
Das Arbeitskonto und die VM werden für diesen Rückbau nicht verändert.
