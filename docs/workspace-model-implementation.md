# Workspace-Modell (M2.1)

Stand: 2026-11-28. [`WorkspaceModel`](../src/workspaceModel.ts) ist das GNOME-unabhängige Modell nach der [Modellspezifikation](m2-model.md) und den Entscheidungen [0002](decisions/0002-m2-native-dynamic-workspaces.md) und [0003](decisions/0003-m2-input-configuration-model.md). Die GNOME-Anbindung beschreibt [M2-GNOME-Anbindung](m2-gnome-binding.md). M2.1 ist weitgehend umgesetzt; offene Punkte stehen unten.

## Zustand und Besitz

Das Modell hält ausschließlich logische IDs:
- geordnete Spalten, jede mit geordneter Workspace-ID-Liste, Reservierung und letzter bestätigter Position (`lastActiveWorkspaceId`, `null` = nie besucht oder entfernt),
- die bestätigte aktive ID (`null`, nachdem sie extern entfernt wurde, bis eine Aktivierung bestätigt ist),
- die ID von GNOMEs leerem End-Workspace als **Neue-Spalte-Platz** (`newColumnSlotId`),
- die Navigationseinstellung (Standard: `lastPosition`/`stop`).

IDs vergibt der Aufrufer; das Modell erzeugt, normalisiert oder archiviert keine. Spalten- und Workspace-IDs sind getrennte Bereiche. `snapshot`, `navigation`, `positionOf()` und `nativeOrder` liefern losgelöste Kopien. Ungültige Eingaben werfen `TypeError` oder `RangeError`, ohne Teiländerung. Das Modell hat keine Laufzeitimporte, GNOME-Objekte, Shell-Globals, Signale, Timer oder Persistenz.

## Operationen

| Methode | Wirkung |
| --- | --- |
| `new WorkspaceModel({columnId, workspaceIds, activeWorkspaceId, reserved})` | Erstübernahme als genau eine Spalte; Reservierung muss explizit angegeben sein. |
| `insertColumn(columnId, firstWorkspaceId, index, reserved)` | bestätigt erzeugte neue Spalte mit erstem Workspace an Spaltenposition `index` einfügen, etwa „neue Spalte direkt rechts“. |
| `insertWorkspace(columnId, workspaceId, index)` | bestätigt erzeugten Workspace in eine Spalte einfügen; `0` erweitert nach oben. |
| `setReserved(columnId, reserved)` | nur den Reservierungswert ändern. |
| `moveColumn(columnId, index)` | ganze Spalte umordnen; IDs, Reservierung und Merker bleiben. |
| `moveWorkspace(id, columnId, index)` | M3/D03: vorhandenen Workspace samt Fenstern an Position `index` eines Stapels verschieben (Index nach dem Herauslösen; `0` = neue Basis, Q1). Ergebnis `moved` mit Zielspalte und `sourceColumnRemoved` oder `unchanged`. Aktiv bleibt aktiv; der Merker der Quellspalte fällt weg, wenn er auf den verschobenen Workspace zeigte und dieser die Spalte verlässt. Eine leer gewordene Quellspalte entfällt wie bei `removeWorkspace`. |
| `moveWorkspaceToNewColumn(id, columnId, gapIndex, reserved)` | M3/Q2: Workspace in eine neue Spalte an Lücke `gapIndex` (0 = links der ersten, `n` = rechts der letzten). Ist er allein in seiner Spalte, wird diese Spalte selbst verschoben und behält ihre ID. |
| `newTopTarget(id, occupancy)` | M3/D07: Ziel für „Fenster auf neuen Desktop oben“ berechnen, ohne etwas zu ändern: leerer oberster Workspace, `createInColumn` oben auf dem Stapel oder `none` (`alreadyAloneOnTop`, `notInColumn`, `occupancyUnknown`). |
| `configureNavigation({horizontalMode, edgeMode})` | `lastPosition` \| `sameRowClamped` \| `sameRowStrict`, `stop` \| `cycle`. |
| `confirmActiveWorkspace(id)` | beobachtete Aktivierung übernehmen; auch der Neue-Spalte-Platz ist zulässig. |
| `setNewColumnSlot(id \| null)` | GNOMEs aktuellen leeren End-Workspace melden. |
| `promoteNewColumnSlot(columnId, reserved)` | ein Fenster liegt auf dem Neue-Spalte-Platz: er wird neue Spalte am rechten Ende. |
| `removeWorkspace(id)` | eine von GNOME gemeldete Entfernung abgleichen. Eine unreservierte, leer gewordene Spalte entfällt; eine reservierte und die letzte verbleibende Spalte bleiben als logische Spalte. Eine unbekannte ID liefert `{kind: 'unknown'}`. |
| `WorkspaceModel.restore(snapshot)` | ein Modell aus einem früheren Snapshot derselben Sitzung wiederherstellen (M2.7); der Snapshot wird wie jede Eingabe validiert. |
| `navigationTarget(direction, occupancy)` | Ziel berechnen, ohne etwas zu ändern (siehe unten). |
| `nativeOrder` | alle IDs spaltenweise plus Neue-Spalte-Platz; nach dieser Reihenfolge sortiert die Anbindung die native Liste. |

Das Modell liefert nie Entfernungsaufträge, denn leere Workspaces entfernt GNOME.

## Navigation

`navigationTarget()` liefert:
- `{kind: 'workspace', workspaceId}`: ein vorhandener Workspace.
- `{kind: 'newColumnSlot', workspaceId}`: GNOMEs leerer End-Workspace rechts der letzten Spalte.
- `{kind: 'createInColumn', columnId, index}`: der virtuelle leere Platz oben auf einem Stapel mit belegtem obersten Workspace, oder eine reservierte leere Spalte. Die Anbindung erzeugt, sortiert und aktiviert dann im selben synchronen Schritt und bestätigt danach mit `insertWorkspace()` und `confirmActiveWorkspace()`.
- `{kind: 'none', reason}` mit `edge`, `noSameRow`, `alreadyActive` oder `activeUnknown`.

`occupancy(id)` liefert `'empty'`, `'occupied'` oder `'unknown'` nach GNOMEs Regel. Unbekannte Belegung erzeugt nie einen Workspace. Der Neue-Spalte-Platz zählt horizontal als leere rechteste Spalte mit Zeile 0; hoch und runter haben dort kein Ziel.

**E4 (entschieden 2026-11-28):** Ein entfernter Merker wird wie „nie besucht“ behandelt, also Basis. Spalten sind Stapel mit Schwerkraft ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)): Index 0 ist die Basis unten, „hoch“ geht nach oben, Zeilen zählen vom Boden. Im strikten Zeilenmodus ergibt eine zu kurze Nachbarspalte `noSameRow`; weitere Spalten werden nicht durchsucht.

## Lokale Prüfung

```bash
npm run test:model
npm run check
```

`test:model` kompiliert mit [tsconfig.model.json](../tsconfig.model.json) (strenge Optionen, ohne [Shell-Ambient-Typen](../src/ambient.d.ts)) und führt mit `node:test` aus:
- [Grundtests](../tests/workspaceModel.test.js): 8 Fälle zu Erstübernahme, Validierung, Bestätigung und losgelösten Kopien.
- [Struktur- und Navigationstests](../tests/workspaceModelStructure.test.js): 29 Fälle nach der Testmatrix der Spezifikation, T02–T16, N01–N13, der E4-Folgefall und drei Fälle zur Wiederherstellung (M2.7).
- [M3-Verschiebetests](../tests/workspaceModelMoves.test.js): 18 Fälle zu `moveWorkspace`, `moveWorkspaceToNewColumn` und `newTopTarget` mit 4/2/1, leer werdender und reservierter Quellspalte, Merkern, wiederholten Drops und ungültigen Eingaben.
- [Kartengeometrie](../tests/stackMapLayout.test.js): 37 Fälle zu [`stackMapLayout.ts`](../src/map/stackMapLayout.ts) (gemeinsamer Boden, Scrollen, Ablageziele, Tastaturnachbarn, Kachelmaße `tileMetricsFor` und Kachelbeschriftung `tileLabel`; für P5b Tastatur-Ablageorte `initialDropPlace`, `stepDropPlace` und `dropTargetForPlace` mit denselben Zielen und Markern wie `resolveDrop`, Tastendrücke `nextDropPlace`, die aufeinanderfolgende „Bleiben“-Orte überspringen, sodass jeder Druck außer am Kartenrand die Anzeige ändert, Randscrollen `edgeScrollStep` (nur innerhalb der Karte oder höchstens eine Randbreite außerhalb), sichtbare Markendicke `markerRect` und Einblenden der Marke `revealRect`).
- [Panel-Anzeige](../tests/panelIndicatorLayout.test.js): 5 Fälle zu [`panelIndicatorLayout.ts`](../src/panel/panelIndicatorLayout.ts).
- [Änderungsbenachrichtigung](../tests/changeNotifier.test.js): 7 Fälle zu [`changeNotifier.ts`](../src/changeNotifier.ts), darunter der Regressionsfall „Rückkehr zum zuletzt gemeldeten Zustand nach einer Lücke ohne Abonnenten“.

Am 2026-12-05 geprüft: Mit der alten Vergleichslogik (Zustand nur mit Abonnenten merken) schlagen zwei der sieben Benachrichtigungstests fehl, mit der neuen keiner.

Am 2026-12-03 geprüft: Je ein absichtlich eingebauter Fehler im kompilierten Modell (Merker beim Umordnen im selben Stapel) und in der Geometrie (Index beim Ablegen im eigenen Stapel) wurde von einem Test erkannt; danach neu gebaut.

Am 2026-11-28 geprüft: `npm run typecheck` und alle 33 Modelltests bestanden (inzwischen 34). Zwei absichtlich eingebaute Fehler im kompilierten Modell wurden jeweils von einem Test erkannt (Exitstatus 1): virtueller Platz bei unbekannter Belegung (N09) und Entfernen der letzten Spalte (T13). Danach wurde neu gebaut.

Diese Prüfungen belegen keine Ausführung unter GJS und keine GNOME-Kompatibilität.

## Offen

- Der Schutzwert `reserved` ist die Grundlage für programmgebundene Spalten (M4); Nutzerreservierungen sind für M2 gestrichen ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)), und die Anbindung setzt ihn immer auf `false`. Ein eigener Prüffall für programmgebundene Spalten folgt mit M4.
- E6 ist entschieden und in der GNOME-Anbindung umgesetzt; eine eigene Modelloperation „bestätigte Bestandsänderung übernehmen“ gibt es nicht, die Anbindung nutzt `insertWorkspace`, `removeWorkspace` und `nativeOrder`.

## Integrationsgrenze

Die GNOME-Anbindung in `src/gnome/` nutzt das Modell; Aufbau, Abgleichsregeln und Integrationstest stehen in [M2-GNOME-Anbindung](m2-gnome-binding.md).
