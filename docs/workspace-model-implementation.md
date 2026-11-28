# Workspace-Modell: erster M2.1-Schnitt

Stand: 2026-11-27. Der ausdrücklich autorisierte parallele Arbeitsauftrag erlaubt diesen GNOME-unabhängigen Schnitt während der M1-VM-Vorbereitung. M1s Acceptance bleibt offen. M2.1 ist **teilweise umgesetzt**, nicht insgesamt abgeschlossen. Die [Planung](m2-plan.md) und [Modellspezifikation](m2-model.md) bleiben unverändert; deren weitergehende Operationsverträge sind keine bereits vorhandenen Funktionen.

## Vorhandene Interface

[WorkspaceModel](../src/workspaceModel.ts) besitzt ausschließlich logische IDs, ihre Reihenfolge, den expliziten Reservierungswert und bestätigte Positionsmerker. Der Konstruktor übernimmt einen vollständigen Erstbestand als genau eine Spalte:

```ts
import {WorkspaceModel} from './workspaceModel.js';

const model = new WorkspaceModel({
    columnId: 'column-1',
    workspaceIds: ['workspace-8', 'workspace-3', 'workspace-5'],
    activeWorkspaceId: 'workspace-3',
    reserved: false, // bewusste Eingabe dieses Aufrufers, kein Produktdefault
});

model.activePosition; // {columnId: 'column-1', columnIndex: 0, rowIndex: 1}
model.positionOf('workspace-5'); // Zeile 2, keine Aktivierung
model.confirmActiveWorkspace('workspace-5'); // erst nach beobachteter Aktivierung
model.snapshot; // geordnete Spalten, Reservierung, Merker und aktive ID
```

Die IDs werden vom Aufrufer vergeben. Er gewährleistet Frische und Nichtwiederverwendung über ihre Lebensdauer; das Modell generiert keine IDs und führt kein Archiv. Spalten- und Workspace-IDs gehören zu getrennten Identitätsbereichen. Nichtleere Strings werden unverändert und unter Beachtung der Groß-/Kleinschreibung verglichen; reine Leerzeichen sind ungültig. Es gibt keine Normalisierung oder Ableitung einer ID aus einem Listenindex.

Die Erstliste muss mindestens einen Workspace enthalten, ihre IDs müssen eindeutig sein und die aktive ID muss darin vorkommen. Die Reihenfolge bleibt erhalten. Die übernommene Spalte merkt sich die bestätigte aktive ID. Es gibt keinen Reservierungsdefault: `true` und `false` sind zulässig, ein fehlender oder anders typisierter Wert ist ungültig. Die Reservierung wird hier nur gehalten; automatische Bereinigung existiert noch nicht.

`positionOf()` und `activePosition` liefern aus der aktuellen Reihenfolge abgeleitete Koordinaten ab null. `confirmActiveWorkspace()` übernimmt eine vorhandene ID und aktualisiert den Merker ihrer Spalte. Der Aufrufer verantwortet, dass die Aktivierung tatsächlich beobachtet wurde; eine Zielberechnung oder ein fehlgeschlagener Aktivierungsversuch rechtfertigt den Aufruf nicht. Wiederholte Bestätigung derselben ID ist wirkungslos. Reine Positionsabfragen verändern weder aktive ID noch Merker.

Ungültige Typen, leere IDs und eine leere Erstliste führen zu `TypeError`; doppelte Workspace-IDs sowie nicht vorhandene aktive oder abgefragte IDs zu `RangeError`. Die Prüfung erfolgt vor der Zustandsänderung. Eine abgelehnte Bestätigung lässt den bisherigen Zustand vollständig erhalten. Es gibt keine zusätzliche Fehlerklassen- oder Result-Hierarchie.

Eingabelisten werden kopiert. Jeder Snapshot einschließlich seiner Spalten und Workspace-Listen sowie jede Position sind abgetrennte Werte; Änderungen daran können den Modellzustand nicht verändern. Die TypeScript-Interfaces kennzeichnen Leseergebnisse zusätzlich als `readonly`. Ein älterer Snapshot bleibt auch nach einer späteren Bestätigung unverändert.

## Lokale Prüfung

Voraussetzung sind die vorhandenen gesperrten Entwicklungswerkzeuge; keine neue Abhängigkeit ist nötig. Im Repository-Stamm:

```sh
npm run test:model
npm run check
```

`test:model` kompiliert mit [tsconfig.model.json](../tsconfig.model.json) und führt die [Modelltests](../tests/workspaceModel.test.js) gegen das erzeugte JavaScript mit Nodes eingebautem `node:test` aus. Der direkte Aufruf der Testdatei gibt alle acht Fälle aus und liefert bei fehlgeschlagenen Assertions einen Fehlerstatus. `node --test` meldete in der verwendeten Umgebung nur einen Dateieintrag; deshalb verwendet der verifizierte npm-Befehl den direkten Aufruf. Die JavaScript-Testdatei benötigt keine zusätzlichen Node-Typdefinitionen im Produktcompiler.

Die Modellkonfiguration erbt die strengen Optionen einschließlich `skipLibCheck: false`, erfasst aber ausschließlich das Modell, ohne [Shell-Ambient-Importe](../src/ambient.d.ts). `npm run typecheck` prüft sowohl das Gesamtprojekt als auch separat diese Grenze. `npm run check` führt zusätzlich zu den bisherigen Paket-/CLI- und M0-Launcher-Tests nun die Modelltests vor Build und Paketprüfung aus. Die Ausgabe des Modellbuilds liegt wie die übrige generierte Ausgabe unter `dist/`.

Am 2026-11-27 tatsächlich geprüft:

| Prüfung | Ergebnis und Aussagegrenze |
| --- | --- |
| Acht Modelltests unter Node.js 22.23.1 | Erstübernahme, unsortierte ID-Reihenfolge, Einzelworkspace, beide Reservierungswerte, Positionsableitung, bestätigte aktive/gemerkte ID, ungültige Eingaben ohne Teiländerung, eingefrorene Eingaben und Schutz vor externer Mutation bestanden. |
| Absichtlich falsche Modellerwartung in temporärer Testkopie | Alle acht Fälle ausgeführt, genau ein Fehler, Exitstatus 1; Testkopie anschließend entfernt. |
| Separate Modelltypprüfung in temporärer ES-Modul-Quellkopie ohne Ambient-Datei und Abhängigkeiten | Bestanden mit dem vorhandenen Compiler. Negative Probe mit `global.workspace_manager` und `process.cwd()` lieferte einen Fehlerstatus und die jeweiligen Diagnosen für unbekannte Namen; Kopie anschließend entfernt. |
| `npm run check` im Working Tree | Strenge Gesamt-/Modelltypprüfung, 15 Paket-/CLI-Tests, sieben M0-Launcher-Tests, acht Modelltests, Build und ZIP-/GJS-Syntaxprüfung bestanden. |

Diese Prüfungen sind weder ein frischer Git-Checkout-Nachweis noch ein Nachweis der Modellausführung unter GJS oder der GNOME-Kompatibilität. Es wurde keine GNOME-Sitzung gestartet, keine Extension installiert und keine Desktop-Einstellung verändert.

## Gewählte Modellbasis

Am 2026-11-28 wurde dieses Modell als alleinige Basis gewählt; der parallele funktionale Ansatz `src/workspace/model.ts` wurde entfernt ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)). Seine Operationen werden nach Spezifikation hier ergänzt.

## Integrationsgrenze und nächster Schnitt

Der [Extension-Einstieg](../src/extension.ts) importiert das Modell noch nicht. Die [Packaging](../scripts/package_extension.py) bleibt unverändert und liefert genau `metadata.json` und `extension.js`; das separat kompilierte Modell wird noch nicht ausgeliefert. Das Modell hat keine Laufzeitimporte, GNOME-Objekte, Shell-Globals, Signale, Timer, Persistenz oder Anwendungserkennung.

Weitere Spalten, ungleiche Spaltenlängen, Einfügen/Entfernen, nachträgliche Reservierungsänderungen, Spaltenumordnung, Navigation, Bereinigung, native Synchronisierung und Fensterbewegung gehören nicht zu diesem Schnitt. Für neu angelegte, noch nie besuchte Spalten und entfernte Merker wird hier noch keine Zustandsdarstellung vorweggenommen. Offene Produktentscheidungen, native Dynamik und Befehls-/Konfigurationszugang bleiben unberührt.

Als nächster kleiner Schnitt bieten sich explizite Strukturänderungen mit Tests für ungleiche Spalten und identitätserhaltende Positionsverschiebung an, begrenzt auf die dafür bestätigten Operationsverträge. Native Integration bleibt bis zur M1-VM-Acceptance zurückgestellt. Für eine spätere, gesondert autorisierte Übergabe lassen sich Modell samt Verhaltenstests und die Anbindung der Check-Pipeline samt Nutzungsdokumentation als kleine Commit-Aspekte betrachten. In diesem Auftrag erfolgen keine Git-Schreiboperationen; Planungsdateien dürfen nicht mitcommittet werden.
