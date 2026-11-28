# M2 – isolierter Workspace-Kern (Integrationsvorschlag)

Dieses Paket ist eine **Teilimplementierung**, keine installierbare GNOME-Extension und kein Ersatz für den vorhandenen Repository-Stand. Grundlage: bereitgestellter IMPLEMENTATION_PLAN.md (M2, insbesondere Zeilen 92–115) und PROJECT_VISION.md (Abschnitt 2.1). Die referenzierten Detaildokumente `docs/m2-model.md`, `docs/m2-plan.md`, `AGENTS.md`, der aktuelle Source Code und die vorhandene Paket-/Testkonfiguration lagen nicht vor. Die Interfaces hier sind deshalb Vorschläge, die vor der Übernahme gegen die tatsächliche Spezifikation und bestehende Implementierung abzugleichen sind. Keine bestehenden Dateien überschreiben, keine Milestones abhaken, keinen Commit, Push oder Merge ohne Freigabe.

## Inhalt

- `src/workspace/model.ts`: GNOME-unabhängige TypeScript-Funktionen und unveränderliche Zustands-Snapshots.
- `tests/model.test.mjs`: 15 Tests mit Node-Bordmitteln.
- `tsconfig.m2.json`: separate strenge Prüf- und Build-Konfiguration, keine neuen Abhängigkeiten.

## Ausführen

Im separat entpackten Verzeichnis mit vorhandenem TypeScript-Compiler (`tsc`):

```sh
tsc -p tsconfig.m2.json
node --test tests/model.test.mjs
```

Alternativ im bestehenden Projekt mit lokal installiertem TypeScript die dortige Compiler-Version verwenden (z.B. `./node_modules/.bin/tsc`), nachdem die Pfade abgeglichen wurden. `.m2-build/` ist generierte Ausgabe und gehört nicht in die Versionsverwaltung. Das Paket enthält bewusst keine `package.json`, kein Lockfile und keine GNOME-Metadaten.

## Verträge und Implementierungsentscheidungen (Vorschlag)

- Identitäten sind nichtleere Strings; der Aufrufer vergibt sie. Spalten-IDs und Workspace-IDs sind getrennte Namensräume, Workspace-IDs innerhalb des gesamten Modells eindeutig. IDs sind unabhängig von Positionsindizes.
- Spalten und Workspaces sind geordnet; Indizes sind nullbasiert, Reihe 0 ist oben. Einfügen darf auch am Ende erfolgen. Beim Umordnen ist der Zielindex der endgültige Index.
- Der Anfangszustand enthält eine nichtleere Spalte mit expliziter Reservierung und einem tatsächlich vorhandenen aktiven Workspace. Ein neues Spaltenobjekt benötigt mindestens einen Workspace. Dies sind vorgeschlagene Modellinvarianten, keine neue Produktfestlegung.
- Zustandsänderungen geben einen neuen, defensiv kopierten und eingefrorenen Snapshot zurück (bei einer wirkungslosen Spaltenverschiebung unverändert). Ungültige Eingaben werfen Fehler, ohne den Ausgangszustand zu verändern. Es gibt keine GNOME-seitigen Nebenwirkungen.
- Die aktive Position wird nur durch `confirmActive` nach bestätigter Aktivierung geändert. `navigationTarget` ermittelt lediglich ein Ziel. Die letzte bestätigte Position wird pro Spalte anhand der ID gespeichert.
- `lastPosition` implementiert den dokumentierten horizontalen Standardmodus. Für eine noch nie besuchte Spalte ist eine explizite Fallback-Funktion erforderlich. Die beiden anderen Modi werden nicht erfunden; der Zielresolver bildet einen einfachen Extension-Point.
- Die Funktionen erwarten einen zuvor erzeugten gültigen Snapshot; `validate` prüft Modellinvarianten. Die Wahl eines UI-Defaults oder eine persistente Konfiguration erfolgen hier nicht. Die Randregel `stop`/`cycle` wird explizit übergeben; vertikales Zyklisieren ist als vorgeschlagene Semantik zu prüfen, nicht als endgültige Produktentscheidung.
- `orderedWorkspaces` liefert die logische spaltenweise Reihenfolge; es findet keine Synchronisation mit nativen Workspace-Indizes statt.

## Status pro Work Package

| Paket | Stand dieser isolierten Lieferung |
| --- | --- |
| M2.1 | Modell, IDs, Invarianten, Erstübernahme, bestätigte Position, Tests vorhanden; Abgleich mit bestehender Modellspezifikation offen |
| M2.2 | Offen: native GNOME-Abbildung, Signale, Synchronisation, Fehlerpfade |
| M2.3 | Logisches Einfügen, Reservieren und Umordnen vorhanden; native Operationen und Fensterverschiebung offen |
| M2.4 | Logisches Einfügen oben, mittig und unten vorhanden; Entfernen, Belegung und dynamische Bereinigung offen |
| M2.5 | Logische Navigation, Stoppen/Zyklus und letzte Position implementiert; weitere Modi, Fallback-Regeln, native Ausführung und Konfiguration offen |
| M2.6 | Offen: tatsächliche Fensterverschiebung und Folgen eines Fensters |
| M2.7 | Offen: GNOME-Lifecycle, Wiederaktivierung, native Konflikte/Fehler |
| M2.8 | 15 isolierte Tests und Dokumentation vorhanden; Repository-Check-Pipeline und reale GNOME-Integration offen |

## Testnachweis

Ausgeführt mit Node.js v22.16.0 und TypeScript 5.8.3 in der Arbeitsumgebung dieser Lieferung, ohne GNOME. Beide obigen Befehle lieferten Exit-Code 0, 15 Tests bestanden, 0 fehlgeschlagen. Geprüft wurden u.a. die ungleichen Spaltenlängen 4/2/1, Einfügen an beliebigen Positionen, alle sechs Permutationen von drei Spalten, stabile IDs und aktive Position, Reservation, Grenzverhalten, Fehlerpfade sowie unveränderliche Snapshots. Die dokumentierte Repository-Version (TypeScript 7.0.2, Node.js mindestens 22.18) wurde hier nicht getestet; diese isolierten Tests ersetzen weder die Repository-Check-Pipeline noch eine GNOME-VM-Acceptance.

## Übernahme in das tatsächliche Repository

1. Aktuellen Working Tree, vorhandene Dateien und `AGENTS.md`, `docs/m2-model.md`, `docs/m2-plan.md` prüfen. Vorhandenen M2-Code bevorzugen und nur fehlende Funktionen bzw. Tests übernehmen; nicht parallel zwei Kernmodelle anlegen.
2. Die vorgeschlagenen Modellinvarianten, API-Verträge und Navigationsregeln mit den vereinbarten Spezifikationen abgleichen; offene Produktentscheidungen ausdrücklich offen lassen.
3. Tests in die vorhandene Teststruktur überführen, Build und Paketprüfung auf neue Module abstimmen (das ursprüngliche M1-ZIP enthielt nur den Einstieg). Keine GNOME-Integration vor M1-Acceptance. Keine neue Testabhängigkeit nötig.
4. Mit der gepinnten Toolchain `npm run check` und `npm run check:package` ausführen. Nachweise dokumentieren, offene Aufgaben nicht abhaken.

### Vorgeschlagene Änderung des Implementierungsplans

Die aktuelle Anfrage erlaubt die isolierte Bearbeitung des Workspace-Kerns. Die historische M1-Abhängigkeit im Implementierungsplan soll entsprechend der besprochenen Parallelisierung präzisiert werden: GNOME-unabhängige Modelloperationen und Tests dürfen vor der M1-VM-Acceptance entwickelt werden; native Integration und GNOME-Integrationsnachweise bleiben von der M1-Acceptance abhängig. Die M1-Pflichtprüfungen und die M2-Acceptance-Criteria bleiben bestehen. Diesen Vorschlag im tatsächlichen Repository mit dem aktuellen Planstand abgleichen; in dieser Lieferung wurde kein Originaldokument geändert.
