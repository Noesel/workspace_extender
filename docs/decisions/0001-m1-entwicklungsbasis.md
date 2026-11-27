# 0001 – Entwicklungsbasis für M1

Status: **TypeScript ausdrücklich angenommen; lokale Entwicklungsbasis implementiert und geprüft; VM-Abnahme offen**

Datum: 2026-11-27

Tasks: M1.1, M1.2, M1.3, M1.5

Grundlage: dokumentierte M0.5/M0.6-Nachweise; Nutzerentscheidung vom 2026-11-27: „auf jeden fall typescript“, begründet mit statischer Typprüfung als Qualitätsanforderung.

## Kontext und gesicherter Stand

Der [minimale Erweiterungseinstieg](../../src/extension.ts) und die lokale Build-/Test-/Paketierungsbasis sind implementiert. Der [M0-PoC](../../experiments/m0/README.md) hat native Workspace-Operationen, reale Fensterverschiebung und die nicht rechteckige Abbildung auf GNOME Shell/Mutter 51.1 unter Wayland nachgewiesen. Der [Machbarkeitsbericht](../m0-feasibility.md) beschreibt Ergebnisse, Quellen und Grenzen. Er ersetzt keine produktive Kompatibilitätsfreigabe oder M1-VM-Abnahme.

Die GNOME-Anleitung beschreibt ES-Module seit GNOME 45 und eine Erweiterung mit Metadaten sowie einer von `Extension` abgeleiteten Klasse mit `enable()` und `disable()`. TypeScript muss vor dem Laden in JavaScript übersetzt werden. Die allgemeinen Beispiele belegen keine konkreten Workspace-Operationen unter GNOME 51.

## Sprach- und Werkzeugvergleich

| Kriterium | JavaScript direkt in GJS | TypeScript mit Build-Schritt |
| --- | --- | --- |
| Ausführung in GNOME Shell | JavaScript-ES-Module direkt laden | erzeugte JavaScript-ES-Module laden |
| Vorabprüfung | Syntaxprüfung; zusätzliche statische Analyse gesondert wählen | statische Typprüfung und Compilerdiagnosen |
| Entwicklungsabhängigkeiten | GJS und native GNOME-Paketierung; Testwerkzeuge noch festzulegen | zusätzlich Compiler, Paketverwaltung und passende Typdefinitionen |
| Wartung | geringerer Build-Aufwand; Verträge durch Tests und Dokumentation absichern | Compiler-/Typversionen pflegen; Quellcode, Ausgabe und Paketierung synchron halten |
| GNOME-Versionswechsel | verwendete APIs gegen Quellen und VM prüfen | zusätzlich Vollständigkeit und Passung der Typdefinitionen prüfen |

**Angenommene Sprachentscheidung:** TypeScript mit strenger Typprüfung, Übersetzung in JavaScript-ES-Module und GJS als Laufzeit. Der Nutzer hat TypeScript gegenüber dem zuvor vorgeschlagenen direkten JavaScript ausdrücklich gewählt. Beide Ansätze verwenden dieselben GNOME-APIs und führen JavaScript in GJS aus; aus der Sprachwahl folgt kein grundsätzlicher Laufzeitnachteil. Der zusätzliche Compiler-/Typdefinitionsaufwand wird für die Typprüfung bewusst akzeptiert. Reale Integrationstests bleiben erforderlich, weil Typdefinitionen die vorhandene Laufzeit nur beschreiben.

Der reale JavaScript-M0-PoC bleibt als isoliertes Experiment unverändert. Für M1 sind TypeScript 7.0.2, `@girs/gnome-shell` 51.0.1 und `@girs/gjs` 5.6.0 direkt exakt festgeschrieben; [package-lock.json](../../package-lock.json) sperrt die transitive Auflösung einschließlich Integritätswerten. Ein Bundler ist nicht erforderlich. GJS führt die übersetzten ES-Module aus, Node.js/npm dienen der Compilerinstallation und dem Aufruf der lokalen Prüfkette.

Python mit `unittest` und `zipfile` aus der Standardbibliothek prüft die tatsächlich eingeführte Paketierung. Python war bereits für M0 vorhanden; damit ist kein zusätzliches Test- oder ZIP-Framework erforderlich. Ein eigener JavaScript-Kern aus M2 wird nicht als Testbeispiel vorgezogen. Seine künftigen Tests müssen entsprechend dem dann eingeführten Verhalten gewählt werden; ein Node-Testergebnis wäre dabei kein GJS-Kompatibilitätsbeleg. Es gibt keinen Coverage-Grenzwert.

Die [Paketierung](../../scripts/package_extension.py) verwendet das vorhandene `gnome-extensions pack` in einem temporären Staging-Verzeichnis. Das Ergebnis wird vor dem Kopieren nach `build/` auf die beiden erwarteten Dateien, Metadaten, ZIP-Integrität und GJS-Syntax geprüft. Die Syntaxprüfung führt weder Imports noch Erweiterungscode aus. Kein Build-/Testbefehl installiert eine Erweiterung oder schreibt Desktop-Einstellungen.

## Herkunft, Lizenzen und Pflege

Die npm-Paketmetadaten, die installierten Paketmanifeste und das Lockfile wurden geprüft. Es wurden keine fremden Erweiterungsimplementierungen kopiert. Stand der direkten Werkzeuge und Abhängigkeiten am 2026-11-27:

| Werkzeug / Paket | Herkunft und Version | Lizenzangabe / Verwendung |
| --- | --- | --- |
| `typescript` | npm 7.0.2; Microsoft/TypeScript; Paketmanifest verweist auf Commit `2bd066d87f5bafd315be9f40889d0a60b9e58e0b` | Apache-2.0; Compiler als Entwicklungswerkzeug |
| `@girs/gnome-shell` | npm 51.0.1; gjsify/gnome-shell; passend zu Shell-/Meta-/Clutter-51-Typen | MIT laut Paketdeklaration und gelesenem Upstream-Lizenztext; nur Typprüfung |
| `@girs/gjs` | npm 5.6.0; gjsify/types | MIT laut versionsgebundenem Paketmanifest; nur Typprüfung |
| Plattformpaket des TypeScript-Compilers | `@typescript/typescript-linux-x64` 7.0.2 auf diesem Host | Apache-2.0; Entwicklerplattform-Binärdatei, nicht im Erweiterungs-ZIP |
| Node.js / npm | Fedora-RPM; geprüft mit 22.23.1 / 10.9.8 | lokale Werkzeuglaufzeit; nicht im Erweiterungs-ZIP |
| Python 3 | Fedora-RPM; geprüft mit 3.15.2 | Standardbibliothek für Paketierung und Tests; nicht im Erweiterungs-ZIP |
| GJS / GLib | Fedora-RPM; geprüft mit 1.90.1 / 2.90.1 | vorhandene GNOME-Laufzeit; RPM-Angaben enthalten MIT/BSD/MPL/GPL/LGPL beziehungsweise LGPL-2.1-or-later |
| GNOME Shell und Erweiterungswerkzeug | Fedora-RPM 51.1 | GPL-2.0-or-later; vorhandene Laufzeit/Paketierung |

Das Lockfile enthält 63 Paket-/Plattformvarianten: 42 deklarieren MIT, 21 Apache-2.0. Die Anzahl umfasst optionale Compiler-Binärpakete für andere Plattformen; auf diesem Host wurden 44 Pakete installiert. Alle gesperrten Downloadadressen verwenden `registry.npmjs.org`, alle besitzen Integritätswerte, kein Lockfile-Eintrag verlangt ein Installationsskript. Installation erfolgt zusätzlich mit `--ignore-scripts`.

Die Apache-Lizenzdateien des Compilers und des installierten Plattformpakets sowie die mitgelieferte MIT-Lizenz von `vscode-jsonrpc` wurden gelesen. Die `@girs`-Pakete deklarieren MIT in ihren Manifesten; sie liefern keine eigene LICENSE-Datei mit. Für `@girs/gnome-shell` wurde zusätzlich die MIT-Datei im Upstream-Repository gelesen. Das Repository `gjsify/types` besitzt auf der untersuchten Hauptebene keine zusätzliche LICENSE-Datei; hier stützt sich die Lizenzzuordnung auf die Paketdeklarationen. Keine dieser Entwicklungsbibliotheken oder Typdefinitionen wird in das ZIP kopiert.

Die Auswahl ist auf Build-/Typprüfwerkzeuge begrenzt. Die Projektlizenz bleibt offen. `private: true` und `license: UNLICENSED` sind Entwicklungsmetadaten und wählen keine öffentliche Open-Source-Lizenz. Vor öffentlicher Bereitstellung oder Übernahme fremden Laufzeitcodes bleibt die konkrete Veröffentlichungs-/Lizenzprüfung erforderlich. Bei Werkzeugupdates Herkunft, Integritätswerte, Lizenzen und typisierte API-Version gemeinsam prüfen; keine automatische Aktualisierung auf die nächste GNOME-Hauptversion.

## Implementierte Verantwortungsgrenzen

Die M1-Struktur ist bewusst auf den vorhandenen Bedarf begrenzt:

| Bereich | Eingaben / Ausgaben | Zustands- und Ressourcenverantwortung |
| --- | --- | --- |
| `src/extension.ts` | GNOME ruft `enable(): void` / `disable(): void` auf | ressourcenfreier Einstieg; keine Einstellungen, Signale, UI-Elemente, Timer oder Workspace-Änderungen |
| `src/ambient.d.ts` | Entwicklungs-Typdefinitionen importieren | ausschließlich Typprüfung; keine Laufzeitdatei im ZIP |
| `tsconfig.json` / npm-Skripte | TypeScript-Quellen prüfen und nach `dist/` übersetzen | `strict`, zusätzliche Zustands-/Override-Prüfungen, `skipLibCheck: false`, keine Ausgabe bei Fehlern |
| `scripts/package_extension.py` | Compiler-Ausgabe und Metadaten paketieren oder vorhandenes ZIP prüfen | temporäres Staging, Archivvalidierung, Fehlerstatus; keine Installation |
| `tests/` | Paket- und CLI-Fehlerfälle mit temporären Fixtures prüfen | eigene temporäre Dateien; GJS-Parser ohne laufende Shell |

Importieren darf keine Ressourcen anlegen. Nach erfolgreichem Deaktivieren dürfen keine eigenen Signalverbindungen oder ausstehenden Arbeiten übrig bleiben. Nach teilweisem Initialisierungsfehler bereits angelegte Ressourcen freigeben und den Fehler sichtbar erhalten. Auch bei einem Cleanup-Fehler die Freigabe weiterer eigener Ressourcen versuchen und Fehler berichten. Erneutes Aktivieren darf keine Ressourcen verdoppeln. Die konkrete Implementierung soll nur Abstraktionen enthalten, die tatsächlich benötigt werden; keine generische Ressourcenverwaltung ohne entsprechenden Bedarf vorab bauen.

Eine GNOME-unabhängige Workspace-Modellschicht gehört zu M2. Für sie jetzt weder leere Verzeichnisse noch Platzhalterklassen oder Produktregeln anlegen. Anwendungszuordnung und Wiederherstellung bleiben getrennte spätere Aufgaben.

Der Einstieg verwendet ausschließlich den dokumentierten Import `resource:///org/gnome/shell/extensions/extension.js` und die zugehörige Basisklasse. Dieser Import bleibt im erzeugten JavaScript erhalten. Weitere Shell-/Mutter-APIs, private Schnittstellen und Monkey-Patches werden von M1 nicht verwendet. Die Ergebnisse zu Workspace-APIs und Konflikten stehen im M0-Bericht; sie werden erst bei M2 benötigt.

Quellcode, Entwicklerwerkzeuge, Tests und Dokumentation liegen in getrennten Bereichen. Die technische Entwicklungs-UUID ist `workspace-extender@local.invalid`. Das installierbare ZIP enthält genau `extension.js` und `metadata.json`; `node_modules/`, Quellen, Tests, Compiler und temporäre Daten werden nicht ausgeliefert. Projektname und Veröffentlichungsidentität sind damit nicht festgelegt.

## Annahme und Nachweis

Der M0-Integrationsnachweis liegt vor und die technische Grundlage TypeScript/GJS wurde ausdrücklich abgestimmt. Die lokalen M1-Prüfungen, Paketierung und Installation der Entwicklerwerkzeuge in einer sauberen temporären Quellkopie sind erfolgreich; Befehle und Ergebnisse stehen in der [Testanleitung](../testing.md). Diese frühere Kopie ist kein Git-Checkout. Zusätzlich wurden Installation und lokale Prüfkette nach dem Paketfehlerfix aus einem echten frischen lokalen Clone von `0f28943f27d00c9d7600156968c5f27c603f680e` nachgewiesen. Laden, Lifecycle, Fehlerbereinigung und Deinstallation in der separaten VM bleiben offen. Die Strategie für native dynamische Workspace-Einstellungen bleibt außerhalb dieser M1-Änderung.

## Eingesehene Quellen

Am 2026-11-27 gelesen:

- [GNOME: Getting Started](https://gjs.guide/extensions/development/creating.html) – ES-Module, minimale Erweiterung, Metadaten und Laden.
- [GNOME: TypeScript and LSP](https://gjs.guide/extensions/development/typescript.html) – Übersetzungsschritt, Compiler und Typdefinitionen.
- [GNOME: Porting to GNOME Shell 51](https://gjs.guide/extensions/upgrading/gnome-shell-51.html) – versionsabhängige Änderungen; bei konkreten APIs erneut heranziehen.
- Lokale Befehle `gnome-extensions help pack` sowie RPM-Abfragen für Herkunft/Lizenzen; siehe [Prüfstand](../testing.md).
- Versionsgebundene npm-Paketmetadaten und installierte Paketmanifeste; Downloadadressen und Integritätswerte in [package-lock.json](../../package-lock.json).
- [Microsoft/TypeScript](https://github.com/microsoft/TypeScript), [gjsify/gnome-shell](https://github.com/gjsify/gnome-shell), dessen [MIT-Lizenz](https://github.com/gjsify/gnome-shell/blob/main/LICENSE) sowie [gjsify/types](https://github.com/gjsify/types). Veränderliche Upstream-Branch-Verweise ersetzen nicht die gesperrten npm-Artefakte.
