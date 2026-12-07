# M2 – GNOME-Anbindung

> Abgenommen am 2026-11-29: [M2-Abnahme](m2-acceptance.md). Das 4/2/1-Szenario steht in [m2-integration-shape-results.json](m2-integration-shape-results.json).

Stand: 2026-11-28, Branch `2-feature/m2-workspace-model`. Dieser Stand ist ein Entwicklungsstand und nicht zum Einsatz auf dem eigenen Desktop gedacht. Ausprobieren nur in der [Test-VM](vm-readiness.md).

## Was funktioniert

Solange die Extension aktiv ist, bekommen GNOMEs eigene Workspace-Kürzel die zweidimensionale Bedeutung ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)):

| Kürzel (GNOME-51-Standard) | Wirkung |
| --- | --- |
| Ctrl+Alt+Links/Rechts, Super+Bild↑/↓, Super+Alt+Links/Rechts | vorige/nächste Spalte; rechts der letzten Spalte liegt der Neue-Spalte-Platz (GNOMEs leerer End-Workspace) |
| Ctrl+Alt+Hoch/Runter | im Stapel hoch/runter ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)); über einem belegten obersten Workspace entsteht beim Hineinwechseln ein neuer leerer, runter endet an der Basis |
| dieselben Kürzel mit Shift | Fenster mitnehmen und folgen; „Fenster nach rechts“ aus der letzten Spalte erzeugt eine neue Spalte |
| Super+Ctrl+Alt+Links/Rechts (eigene Kürzel, änderbar) | den aktuellen Stapel samt Workspaces und Fenstern eine Position nach links/rechts verschieben; er bleibt aktiv (M2.3) |
| Super+Ctrl+Shift+Rechts (eigenes Kürzel, änderbar) | Fenster in einen neuen Stapel direkt rechts des eigenen Stapels; die übrigen rücken nach rechts, die Ansicht folgt (E1) |
| Super+Ctrl+Shift+Links (eigenes Kürzel, änderbar; M3, Q8) | Fenster in einen neuen Stapel direkt links des eigenen Stapels, auch links vom ersten Stapel (native Position 0); die übrigen rücken nach rechts, die Ansicht folgt. Erzeugen, Verschieben und Aktivieren in einem synchronen Schritt ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)) |
| Super+Ctrl+Shift+Hoch (eigenes Kürzel, änderbar; M3, D07) | Fenster auf einen neuen Desktop ganz oben im eigenen Stapel, die Ansicht folgt. Ist der oberste Desktop leer, wird er benutzt; liegt das Fenster schon allein oben, bleibt es |

- Leere Workspaces entfernt GNOME selbst, sobald man sie verlässt ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Die Extension ändert keine Desktop-Einstellungen und löscht keine Workspaces.
- Die native Reihenfolge wird spaltenweise gehalten. Die Übersicht zeigt die Workspaces deshalb Spalte für Spalte hintereinander.
- Einstellungen werden live übernommen:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/workspace-extender@local.invalid/schemas \
  set org.gnome.shell.extensions.workspace-extender horizontal-mode sameRowClamped
gsettings --schemadir ~/.local/share/gnome-shell/extensions/workspace-extender@local.invalid/schemas \
  set org.gnome.shell.extensions.workspace-extender edge-mode cycle
```

`horizontal-mode`: `lastPosition` (Standard), `sameRowClamped`, `sameRowStrict`. `edge-mode`: `stop` (Standard), `cycle`. `move-to-new-column-right`, `move-to-new-column-left`, `move-to-new-workspace-top`, `move-column-left`, `move-column-right`: Listen von Tastenkombinationen, Standard `['<Super><Control><Shift>Right']`, `['<Super><Control><Shift>Left']`, `['<Super><Control><Shift>Up']`, `['<Super><Control><Alt>Left']`, `['<Super><Control><Alt>Right']`. Diese sind unter den GNOME-51-Standardkürzeln frei (im Gast über alle Schema-Standardwerte geprüft: am 2026-11-28/29, `move-to-new-workspace-top` am 2026-12-03 auf 51.0 und lokal auf 51.1, `move-to-new-column-left` am 2026-12-07 im `--stacks`-Lauf auf 51.0 über 170 Schemas ohne Treffer).

## Aufbau

| Datei | Verantwortung |
| --- | --- |
| [src/workspaceModel.ts](../src/workspaceModel.ts) | GNOME-unabhängiges Modell ([Beschreibung](workspace-model-implementation.md)) |
| [src/gnome/workspaceBinding.ts](../src/gnome/workspaceBinding.ts) | ordnet `Meta.Workspace`-Objekte Modell-IDs zu, gleicht native Signale ab (`workspace-added/-removed`, `workspaces-reordered`, `active-workspace-changed`, `window-added/-removed`), hält die native Reihenfolge und führt Navigation aus. Seit M3 P2 zusätzlich Aktionen nach ID und Änderungsmeldungen, siehe [unten](#m3-aktionen-nach-id-p2) |
| [src/gnome/keybindings.ts](../src/gnome/keybindings.ts) | Übernahme und Rückgabe der acht Workspace-Aktionen sowie das eigene Kürzel; einzige Stelle mit Shell-internen Aufrufen |
| [src/gnome/panelIndicator.ts](../src/gnome/panelIndicator.ts) | M3 P3: kompakte 2D-Anzeige am Aktivitäten-Knopf statt GNOMEs linearer Punkte; GNOMEs Punkte werden nur ausgeblendet und beim Deaktivieren wieder gezeigt. Inhalt aus [panelIndicatorLayout.ts](../src/panel/panelIndicatorLayout.ts). Fällt die Anzeige aus, bleibt der Kern ohne sie aktiv |
| [src/gnome/overviewIntegration.ts](../src/gnome/overviewIntegration.ts), [src/gnome/stackMapContent.ts](../src/gnome/stackMapContent.ts) | M3 P4: Stapelkarte auf der zweiten Übersichtsstufe. Welche Einstiege zur Karte und welche zum App-Raster führen, steht im Kopfkommentar des Adapters und im [M3-Plan](m3-plan.md). Fällt der Adapter aus, bleibt GNOMEs Übersicht unverändert und der Kern aktiv |
| [src/gnome/stackMapView.ts](../src/gnome/stackMapView.ts), [stylesheet.css](../stylesheet.css) | M3 P5a: Kacheln der Karte (Nummer im Stapel, App-Symbole der Fenster aus `windowsOf`), Auswahl per Klick, Enter oder Leertaste über `activateWorkspace`, Pfeiltasten entlang der Stapel, Scrollen des Ausschnitts und Neuzeichnen bei Snapshot- und Fensteränderungen (zusammengefasst, solange die Karte nicht sichtbar ist, erst beim nächsten Zeigen). Geometrie aus [stackMapLayout.ts](../src/map/stackMapLayout.ts). Fehler beim Zeichnen werden protokolliert und betreffen nur die Karte. M3 P5b: ganze Desktops umsortieren (D03-A, Q1, Q2, Q6). Wann ein Mausdruck zum Ziehen wird, entscheidet GNOMEs eigene Zieherkennung (`St.DndStartGesture` wie in GNOMEs `ui/dnd.js`); ein Klick ohne Bewegung aktiviert weiter. Während des Ziehens hält ein unsichtbarer Ereignis-Actor per `Main.pushModal()` Zeiger, Tasten und Fokus; Tastenkürzel ruhen wie bei GNOMEs Ziehen. Die gezogene Kachel bleibt gedimmt an ihrem Platz (Klasse `dragging`), eine Einfügemarke (`workspace-extender-drop-marker`) zeigt das Ziel; nahe dem Rand scrollt die Karte. Loslassen über der Karte legt ab, Loslassen außerhalb oder Escape bricht ab. Per Tastatur: Strg+Pfeil greift die fokussierte Kachel und bewegt die Marke, Loslassen von Strg legt ab, Escape bricht ab, ohne die Karte zu verlassen; verliert die Kachel den Fokus, wird abgebrochen. Beim Ablegen genau ein Aufruf `moveWorkspace` oder `moveWorkspaceToNewColumn`, sonst keine Änderung; die Übersicht bleibt offen, bei `stale` wird neu gezeichnet. Jede Snapshot- oder Fenstermeldung, jedes Neuzeichnen, das Verlassen der Karte (Übersicht schließt, App-Raster, Suche) sowie Deaktivieren brechen einen laufenden Vorgang ab, bevor neu gezeichnet wird; so wirkt ein Ablegen nie auf veraltete Geometrie, man zieht auf der neu gezeichneten Karte erneut. Für die isolierte VM-Probe (keine stabile Schnittstelle): Getter `reorder` (`null` oder `{kind, workspaceId, target}`) und `marker` sowie `dragBegin`, `dragMotion`, `dragEnd` in Leinwandkoordinaten, über die auch echte Zeigerereignisse laufen |
| [src/extension.ts](../src/extension.ts) | Lebenszyklus: Einstellungen, Anbindung, Kürzel und Sitzungsgedächtnis. Ein fehlgeschlagenes `enable()` räumt sich selbst auf, weil GNOME danach kein `disable()` aufruft (M1-Befund) |
| [schemas/](../schemas/org.gnome.shell.extensions.workspace-extender.gschema.xml) | GSettings-Schema |

Wichtige Abgleichsregeln der Anbindung:
- Eigene native Änderungen (Erzeugen, Umsortieren, Aktivieren) laufen in einem synchronen Schritt und werden nicht als externe Ereignisse fehlgedeutet.
- Ein Fenster auf dem Neue-Spalte-Platz macht ihn zur neuen Spalte. GNOME legt dann selbst einen neuen leeren End-Workspace an.
- GNOME behält am Ende der Liste genau einen leeren Workspace. Ein leerer Platz oben auf der letzten Spalte ersetzt deshalb den Neue-Spalte-Platz, solange er aktiv ist. Danach wird er wieder zum Neue-Spalte-Platz.
- Fenster „auf allen Workspaces“ werden nicht verschoben und zählen nicht als Belegung.
- **E6** ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)): Ein extern entstandener Workspace mitten in der Liste kommt in den Stapel seines nativen Vorgängers. GNOME hängt neue Workspaces zuerst ans Ende und sortiert sie gegebenenfalls direkt danach um, etwa beim Ablegen eines Fensters zwischen zwei Übersichts-Vorschaubildern. Neu hinzugekommene Workspaces ordnet die Anbindung deshalb erst ein, wenn GNOME damit fertig ist (Idle-Zeitpunkt). Diese ausstehende Arbeit wird beim Deaktivieren abgebrochen.
- Ein extern umsortierter, bereits zugeordneter Workspace wird in die Stapelreihenfolge zurückgesetzt.

## M3: Aktionen nach ID (P2)

Grundlage für die Stapelkarte ([Entscheidung 0006](decisions/0006-m3-stack-map-architecture.md)). Die Karte gibt es noch nicht; bis dahin nutzt nur der VM-Integrationstest diese Aktionen.

| Methode | Wirkung |
| --- | --- |
| `activateWorkspace(id, time)` | Desktop per ID aktivieren. |
| `moveWorkspace(id, columnId, index)` | ganzen Desktop samt Fenstern innerhalb eines Stapels oder in einen anderen verschieben (D03); `0` = neue Basis (Q1). Das native Workspace-Objekt bleibt dasselbe, nur Stapel und native Reihenfolge ändern sich. |
| `moveWorkspaceToNewColumn(id, gapIndex)` | Desktop in einen neuen Stapel an Lücke `gapIndex` (Q2). |
| `moveToNewTop(window, time)` | D07 über das Kürzel oben. |
| `subscribe(listener)` | nach jedem Abgleich, der den Snapshot verändert hat, den neuen Snapshot erhalten; liefert eine Abmeldefunktion. Den Ausgangszustand liest der Abonnent beim Anmelden selbst aus `model.snapshot`; jede spätere Änderung, auch die Rückkehr zu einem früheren Zustand, wird gemeldet. Alle Listener erhalten dasselbe, schreibgeschützt typisierte Objekt. Fehler eines Listeners werden protokolliert und unterbrechen den Abgleich nicht. |
| `windowsOf(workspaceId)` | schreibgeschützt: die für diesen Desktop angezeigten Fenster. Das ist die eigene Regel der Anbindung, nicht die der GNOME-Übersichtsminiaturen: Es zählen die Fenster, die für die Belegung zählen; minimierte Fenster sind enthalten, Fenster mit `skip_taskbar` ausgeschlossen. Fenster auf allen Desktops sind absichtlich ausgeschlossen, weil sie auf jeder Kachel erschienen. Die Reihenfolge ist stabil (nach `get_stable_sequence()`, also Erzeugungsreihenfolge). Für unbekannte IDs oder IDs ohne registrierten nativen Workspace wird `[]` geliefert, es wird nie ein Fehler geworfen. Eine Änderung von `skip_taskbar` zur Laufzeit löst keine Benachrichtigung aus. |
| `subscribeWindows(listener)` | schreibgeschützt: wird aufgerufen, nachdem ein Fenster zu einem registrierten Desktop hinzugekommen oder daraus entfernt worden ist, stets nach dem Abgleich und nie mitten in einer eigenen Operation der Anbindung. Eine Änderung kann mehrere Aufrufe auslösen (ein Fenster auf allen Desktops meldet sich für jeden Desktop, ein Verschieben meldet Entfernen und Hinzufügen), Listener sollten daher zusammenfassen; liefert eine Abmeldefunktion (mehrfacher Aufruf ist unschädlich). Ein Listener, der keine Funktion ist, löst einen `TypeError` aus. Fehler eines Listeners werden protokolliert und stören weder andere Listener noch den Abgleich. `destroy()` entfernt alle Listener. |

Jede Aktion gleicht zuerst mit GNOME ab (`windowsOf` liest nur den registrierten Zustand und gleicht nicht ab; ein von GNOME gerade hinzugefügter Workspace liefert daher `[]`, bis er übernommen ist). Ist eine ID inzwischen verschwunden, etwa weil GNOME einen leeren Desktop entfernt hat, liefert sie `{kind: 'stale'}` und tut nichts. Einen alten Index als Ersatz gibt es nicht. Die Extension stellt die Anbindung über den Getter `binding` bereit, damit der isolierte Integrationstest sie erreicht. Das ist keine stabile Schnittstelle für andere Extensions.

## Sitzungsgedächtnis

GNOME deaktiviert Extensions beim Sperren des Bildschirms und aktiviert sie danach wieder. Damit die Spalten dabei erhalten bleiben (M2.7, E7), speichert `disable()` den Zustand der Anbindung (`BindingState`) in einer Variablen des Extension-Moduls. Gespeichert werden Modell-Snapshot, Zuordnung der nativen Workspace-Objekte zu IDs und die ID-Zähler. Fenster, Titel und Programme werden nicht gespeichert, und nichts landet auf der Festplatte.

`enable()` baut das Modell mit `WorkspaceModel.restore()` wieder auf. Danach gleicht es mit dem aktuellen Bestand ab:
- Inzwischen entfernte Workspaces fallen weg; leer gewordene Spalten ebenfalls, außer der letzten.
- Neue Workspaces werden nach E6 eingeordnet.
- Die native Reihenfolge wird wiederhergestellt.

Ist der gespeicherte Zustand ungültig, wird er verworfen und alles neu als eine Spalte übernommen. Nach dem Abmelden oder einem Shell-Neustart gibt es kein Gedächtnis mehr; das ist keine Session-Wiederherstellung (M5).

**Manueller Sperrbildschirm-Test am 2026-11-29** in der grafischen Wayland-Sitzung des Test-VM-Gasts (Paket aus Commit `f60108f`): Der Nutzer hat zwei Stapel angelegt, den Bildschirm gesperrt und wieder entsperrt. Beide Stapel waren danach erhalten, und die Navigation zwischen ihnen funktionierte. Anschließend war die Extension per SSH `ACTIVE`, und das Benutzerjournal enthielt seit der Anmeldung keine Meldung der Extension.

## Paket

`npm run package` erzeugt `build/workspace-extender@local.invalid.shell-extension.zip` mit `metadata.json`, `extension.js`, `workspaceModel.js`, `gnome/workspaceBinding.js`, `gnome/keybindings.js`, `gnome/panelIndicator.js`, `panel/panelIndicatorLayout.js`, `gnome/overviewIntegration.js`, `gnome/stackMapContent.js`, `gnome/stackMapView.js`, `map/stackMapLayout.js`, `changeNotifier.js`, `stylesheet.css` und der Schema-Quelle. Das Paketskript verlangt genau diese Dateien; `stylesheet.css` übernimmt `gnome-extensions pack` aus dem Quellverzeichnis. `gnome-extensions pack` liefert kein kompiliertes Schema mit. Das erzeugt `gnome-extensions install` beim Installieren; ohne `gschemas.compiled` schlägt `getSettings()` in GNOME 51 fehl. Beides wurde im Test-VM-Gast geprüft.

## Integrationstest

[experiments/m2-integration](../experiments/m2-integration/README.md) startet im Test-VM-Gast eine isolierte GNOME-Shell-51-Sitzung mit dem gebauten Paket und einem Probe-Helper. Der Helper drückt die Kürzel über eine virtuelle Tastatur und prüft nach jedem Schritt die native Anordnung.

Ergebnis vom 2026-11-28 ([m2-integration-results.json](m2-integration-results.json), `passed: true`, getestetes ZIP SHA-256 `a88f2fdc73212a09248c806332cc036f280b3a70edec18e51117893380c53c20`, Commit `f049e45`, Quellhashes im Bericht). Die Spalte „Anordnung“ nutzt diese Schreibweise: `|` trennt Workspaces, `*` markiert den aktiven, `_` steht für leer.

| Schritt | Anordnung danach |
| --- | --- |
| Start: eine Spalte mit den Fenstern A–D, GNOMEs End-Workspace | `ABCD*\|_` |
| rechts, links | `ABCD\|_*`, `ABCD*\|_` |
| B fokussieren, Fenster nach rechts | `ACD\|B*\|_` (neue Spalte) |
| hoch (auf B), runter, rechts, links | `ACD\|B\|_*`, `ACD\|B*\|_`, `ACD\|B\|_*`, `ACD\|B*\|_` |
| links, hoch (auf Spalte 1, an Spaltenposition) | `ACD*\|B\|_`, `ACD\|_*\|B\|_` |
| rechts (letzte Position in Spalte 2) | `ACD\|B*\|_` |
| Deaktivieren, dann hoch/rechts/links | unverändert; GNOMEs Originalverhalten |
| Wiederaktivieren (Stapel bleiben, M2.7), hoch, runter, rechts | `ACD\|_*\|B\|_`, `ACD*\|B\|_`, `ACD\|B*\|_` |
| Deaktivieren, B mit GNOMEs eigenem Kürzel nach links | `ABCD*\|_` (Stapel 2 leer, GNOME entfernt ihn) |
| Wiederaktivieren: rechts, links, hoch, runter | `ABCD\|_*`, `ABCD*\|_`, `ABCD\|_*`, `ABCD*\|_` (Änderung abgeglichen) |
| `edge-mode=cycle` live, links | `ABCD\|_*` |
| zurück, B nach rechts, dann 3 weitere Zyklen aus Deaktivieren und Aktivieren, links, rechts | `ACD\|B*\|_`, `ACD*\|B\|_`, `ACD\|B*\|_` |
| deaktiviert: Stapel 2 nativ nach vorn sortieren | bleibt `B*\|ACD\|_`, also handelt keine zurückgebliebene Verbindung |
| Wiederaktivieren | Stapel-Reihenfolge wiederhergestellt: `ACD\|B*\|_` |
| links, A fokussieren, Super+Ctrl+Shift+Rechts | `C\|AD*\|B\|_` (neuer Stapel zwischen den beiden; Dialog D folgt seinem Elternfenster A) |
| links, rechts, rechts, rechts | `C*\|AD\|B\|_`, `C\|AD*\|B\|_`, `C\|AD\|B*\|_`, `C\|AD\|B\|_*` |

Keine Fehlermeldungen der Extension im Sitzungsprotokoll, alle Fenster erhalten (33 Schritte).

**Fehlstart** ([m2-integration-failure-results.json](m2-integration-failure-results.json), `passed: true`, `run.py --fail-first-enable`). Eine wegwerfbare Testkopie des entpackten Pakets wirft beim ersten `enable()` nach der Kürzelübernahme `M2_INIT_PROBE`; das Produktpaket selbst bleibt unverändert. Die instrumentierte `extension.js` ist im Bericht gehasht.
- GNOME meldet den Fehler und setzt den Zustand ERROR.
- Die Extension räumt selbst auf: GNOMEs eigene Kürzel funktionieren wieder (hoch tut nativ nichts, links/rechts schaltet linear), kein Workspace wurde verändert, und es gibt keine weiteren Meldungen der Extension.
- Deaktivieren und erneutes Aktivieren lassen den Zustand in GNOME 51 auf ERROR; GNOME startet eine fehlgeschlagene Extension in derselben Sitzung nicht erneut.
- GNOMEs eigenes Neuladen (`Main.extensionManager.reloadExtension`, intern) führt zu ACTIVE, danach funktioniert die Navigation.
- Nach einer neuen Anmeldung startet GNOME die Extension ohnehin frisch. Grenzen: headless, virtuelle Tastatur, ein Monitor, keine Animationen, keine anderen Extensions.

## Bekannte Lücken dieses Stands

- M2.7 ist technisch nachgewiesen (Zyklen, Abgleich, Fehlstart, Sperrbildschirm). Doppelte Signalhandler sind nur funktional ausgeschlossen: Nach dem Deaktivieren handelt nichts mehr, und jede Anbindung verbindet sich genau einmal. Eine direkte Zählung bietet GJS nicht. Die Abnahme erfolgt mit der M2-Gesamtabnahme, weil E6 noch vorläufig ist.
- Es gibt keine reservierten Stapel; für M2 gestrichen ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)), Wiedervorlage in M4.
- Solange man auf dem leeren Platz oben auf der letzten Spalte steht, gibt es rechts keinen Neue-Spalte-Platz.
- Die Übersicht, die Workspace-Punkte oben links und der Wechsel-Übergang sind linear beziehungsweise seitlich; Stapeldarstellung, vertikale Übergänge und eine 2D-Anzeige sind M3 (M3.3, M3.8, M3.9).
- Nicht geprüft: mehrere Monitore, echte Hardware-Tastatur, Zusammenspiel mit anderen Extensions.

## In der Test-VM ausprobieren

```bash
npm run package
scp -P 2222 -i ~/.ssh/id_ed25519 build/workspace-extender@local.invalid.shell-extension.zip tester@127.0.0.1:
ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1 'gnome-extensions install --force workspace-extender@local.invalid.shell-extension.zip'
```

Dann im Gast per Virt Viewer neu anmelden und die Extension aktivieren:

```bash
gnome-extensions enable workspace-extender@local.invalid
```
