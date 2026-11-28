# M2 – GNOME-Anbindung (erster ausprobierbarer Stand)

Stand: 2026-11-28, Branch `2-feature/m2-workspace-model`. Dieser Stand ist ein Entwicklungsstand und nicht zum Einsatz auf dem eigenen Desktop gedacht. Ausprobieren nur in der [Test-VM](vm-readiness.md).

## Was funktioniert

Solange die Extension aktiv ist, bekommen GNOMEs eigene Workspace-Kürzel die zweidimensionale Bedeutung ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)):

| Kürzel (GNOME-51-Standard) | Wirkung |
| --- | --- |
| Ctrl+Alt+Links/Rechts, Super+Bild↑/↓, Super+Alt+Links/Rechts | vorige/nächste Spalte; rechts der letzten Spalte liegt der Neue-Spalte-Platz (GNOMEs leerer End-Workspace) |
| Ctrl+Alt+Hoch/Runter | im Stapel hoch/runter ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)); über einem belegten obersten Workspace entsteht beim Hineinwechseln ein neuer leerer, runter endet an der Basis |
| dieselben Kürzel mit Shift | Fenster mitnehmen und folgen; „Fenster nach rechts“ aus der letzten Spalte erzeugt eine neue Spalte |

- Leere Workspaces entfernt GNOME selbst, sobald man sie verlässt ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Die Extension ändert keine Desktop-Einstellungen und löscht keine Workspaces.
- Die native Reihenfolge wird spaltenweise gehalten. Die Übersicht zeigt die Workspaces deshalb Spalte für Spalte hintereinander.
- Einstellungen werden live übernommen:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/workspace-extender@local.invalid/schemas \
  set org.gnome.shell.extensions.workspace-extender horizontal-mode sameRowClamped
gsettings --schemadir ~/.local/share/gnome-shell/extensions/workspace-extender@local.invalid/schemas \
  set org.gnome.shell.extensions.workspace-extender edge-mode cycle
```

`horizontal-mode`: `lastPosition` (Standard), `sameRowClamped`, `sameRowStrict`. `edge-mode`: `stop` (Standard), `cycle`.

## Aufbau

| Datei | Verantwortung |
| --- | --- |
| [src/workspaceModel.ts](../src/workspaceModel.ts) | GNOME-unabhängiges Modell ([Beschreibung](workspace-model-implementation.md)) |
| [src/gnome/workspaceBinding.ts](../src/gnome/workspaceBinding.ts) | ordnet `Meta.Workspace`-Objekte Modell-IDs zu, gleicht native Signale ab (`workspace-added/-removed`, `workspaces-reordered`, `active-workspace-changed`, `window-added/-removed`), hält die native Reihenfolge und führt Navigation aus |
| [src/gnome/keybindings.ts](../src/gnome/keybindings.ts) | Übernahme und Rückgabe der acht Workspace-Aktionen; einzige Stelle mit Shell-internen Aufrufen |
| [src/extension.ts](../src/extension.ts) | Lebenszyklus: Einstellungen, Anbindung, Kürzel und Sitzungsgedächtnis. Ein fehlgeschlagenes `enable()` räumt sich selbst auf, weil GNOME danach kein `disable()` aufruft (M1-Befund) |
| [schemas/](../schemas/org.gnome.shell.extensions.workspace-extender.gschema.xml) | GSettings-Schema |

Wichtige Abgleichsregeln der Anbindung:
- Eigene native Änderungen (Erzeugen, Umsortieren, Aktivieren) laufen in einem synchronen Schritt und werden nicht als externe Ereignisse fehlgedeutet.
- Ein Fenster auf dem Neue-Spalte-Platz macht ihn zur neuen Spalte. GNOME legt dann selbst einen neuen leeren End-Workspace an.
- GNOME behält am Ende der Liste genau einen leeren Workspace. Ein leerer Platz oben auf der letzten Spalte ersetzt deshalb den Neue-Spalte-Platz, solange er aktiv ist. Danach wird er wieder zum Neue-Spalte-Platz.
- Fenster „auf allen Workspaces“ werden nicht verschoben und zählen nicht als Belegung.
- **Vorläufige E6-Regel:** Ein extern entstandener Workspace mitten in der Liste wird der Spalte seines nativen Vorgängers zugeordnet.

## Sitzungsgedächtnis

GNOME deaktiviert Extensions beim Sperren des Bildschirms und aktiviert sie danach wieder. Damit die Spalten dabei erhalten bleiben (M2.7, E7), speichert `disable()` den Zustand der Anbindung (`BindingState`) in einer Variablen des Extension-Moduls. Gespeichert werden Modell-Snapshot, Zuordnung der nativen Workspace-Objekte zu IDs und die ID-Zähler. Fenster, Titel und Programme werden nicht gespeichert, und nichts landet auf der Festplatte.

`enable()` baut das Modell mit `WorkspaceModel.restore()` wieder auf. Danach gleicht es mit dem aktuellen Bestand ab:
- Inzwischen entfernte Workspaces fallen weg; leer gewordene unreservierte Spalten ebenfalls.
- Neue Workspaces werden nach der vorläufigen E6-Regel eingeordnet.
- Die native Reihenfolge wird wiederhergestellt.

Ist der gespeicherte Zustand ungültig, wird er verworfen und alles neu als eine Spalte übernommen. Nach dem Abmelden oder einem Shell-Neustart gibt es kein Gedächtnis mehr; das ist keine Session-Wiederherstellung (M5).

**Manueller Sperrbildschirm-Test am 2026-11-29** in der grafischen Wayland-Sitzung des Test-VM-Gasts (Paket aus Commit `f60108f`): Der Nutzer hat zwei Stapel angelegt, den Bildschirm gesperrt und wieder entsperrt. Beide Stapel waren danach erhalten, und die Navigation zwischen ihnen funktionierte. Anschließend war die Extension per SSH `ACTIVE`, und das Benutzerjournal enthielt seit der Anmeldung keine Meldung der Extension.

## Paket

`npm run package` erzeugt `build/workspace-extender@local.invalid.shell-extension.zip` mit `metadata.json`, `extension.js`, `workspaceModel.js`, `gnome/workspaceBinding.js`, `gnome/keybindings.js` und der Schema-Quelle. `gnome-extensions pack` liefert kein kompiliertes Schema mit. Das erzeugt `gnome-extensions install` beim Installieren; ohne `gschemas.compiled` schlägt `getSettings()` in GNOME 51 fehl. Beides wurde im Test-VM-Gast geprüft.

## Integrationstest

[experiments/m2-integration](../experiments/m2-integration/README.md) startet im Test-VM-Gast eine isolierte GNOME-Shell-51-Sitzung mit dem gebauten Paket und einem Probe-Helper. Der Helper drückt die Kürzel über eine virtuelle Tastatur und prüft nach jedem Schritt die native Anordnung.

Ergebnis vom 2026-11-28 ([m2-integration-results.json](m2-integration-results.json), `passed: true`, getestetes ZIP SHA-256 `ec67ee248817af219cdab63c800583c463650d76492f314a95ca92e2e4b656db`, Quellhashes im Bericht). Die Spalte „Anordnung“ nutzt diese Schreibweise: `|` trennt Workspaces, `*` markiert den aktiven, `_` steht für leer.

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

Keine Fehlermeldungen der Extension im Sitzungsprotokoll, alle Fenster erhalten (28 Schritte).

**Fehlstart** ([m2-integration-failure-results.json](m2-integration-failure-results.json), `passed: true`, `run.py --fail-first-enable`). Eine wegwerfbare Testkopie des entpackten Pakets wirft beim ersten `enable()` nach der Kürzelübernahme `M2_INIT_PROBE`; das Produktpaket selbst bleibt unverändert. Die instrumentierte `extension.js` ist im Bericht gehasht.
- GNOME meldet den Fehler und setzt den Zustand ERROR.
- Die Extension räumt selbst auf: GNOMEs eigene Kürzel funktionieren wieder (hoch tut nativ nichts, links/rechts schaltet linear), kein Workspace wurde verändert, und es gibt keine weiteren Meldungen der Extension.
- Deaktivieren und erneutes Aktivieren lassen den Zustand in GNOME 51 auf ERROR; GNOME startet eine fehlgeschlagene Extension in derselben Sitzung nicht erneut.
- GNOMEs eigenes Neuladen (`Main.extensionManager.reloadExtension`, intern) führt zu ACTIVE, danach funktioniert die Navigation.
- Nach einer neuen Anmeldung startet GNOME die Extension ohnehin frisch. Grenzen: headless, virtuelle Tastatur, ein Monitor, keine Animationen, keine anderen Extensions.

## Bekannte Lücken dieses Stands

- M2.7 ist technisch nachgewiesen (Zyklen, Abgleich, Fehlstart, Sperrbildschirm). Doppelte Signalhandler sind nur funktional ausgeschlossen: Nach dem Deaktivieren handelt nichts mehr, und jede Anbindung verbindet sich genau einmal. Eine direkte Zählung bietet GJS nicht. Die Abnahme erfolgt mit der M2-Gesamtabnahme, weil E6 noch vorläufig ist.
- Das Kürzel „Fenster in neue Spalte direkt rechts“ (E1) fehlt; seine Standardbelegung ist offen.
- Reservierte Spalten sind noch nicht einstellbar, weil ihre Identifikation im Schema offen ist. Die erste übernommene Spalte ist unreserviert; die letzte verbleibende Spalte bleibt immer erhalten.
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
