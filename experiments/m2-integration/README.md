# M2 – Integrationstest der gebauten Extension

Startet im Test-VM-Gast eine isolierte GNOME-Shell-51-Sitzung mit dem gebauten Paket `build/workspace-extender@local.invalid.shell-extension.zip` und einem Probe-Helper. Ergebnisse und Grenzen: [M2-GNOME-Anbindung](../../docs/m2-gnome-binding.md#integrationstest).

## Ablauf

Der Runner ist von der [Keybindings-Probe](../m2-keybindings/README.md) abgeleitet: M0-Isolation, Fenster-Client der [Native-Dynamics-Probe](../m2-native-dynamics/README.md), unterdrückter Willkommensdialog.

Das Paket wird wie bei `gnome-extensions install` entpackt und sein Schema kompiliert. Die Extension aktiviert GNOME selbst beim Start. Der Probe-Helper wartet auf den Zustand ACTIVE, drückt die Kürzel als Linux-evdev-Codes über ein virtuelles Clutter-Keyboard und vergleicht nach jedem Schritt die native Anordnung mit dem erwarteten Wert. Er deaktiviert und reaktiviert die Extension mehrfach, prüft im deaktivierten Zustand, dass keine zurückgebliebene Verbindung mehr handelt, und ändert `edge-mode` live. Der Lauf scheitert auch, wenn das Sitzungsprotokoll Meldungen der Extension enthält. Der Probe-Helper entfernt keine Workspaces und schließt keine Fenster.

## Ausführen

Nur im dedizierten Test-VM-Gast:

```bash
npm run package
ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1 'mkdir -p m2-probe/experiments m2-probe/build'
scp -P 2222 -i ~/.ssh/id_ed25519 -r experiments/m0 experiments/m2-native-dynamics experiments/m2-integration tester@127.0.0.1:m2-probe/experiments/
scp -P 2222 -i ~/.ssh/id_ed25519 build/workspace-extender@local.invalid.shell-extension.zip tester@127.0.0.1:m2-probe/build/
ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1 'cd m2-probe && python3 experiments/m2-integration/run.py --output result.json'
```

Fehlstart-Variante (M2.7): `python3 experiments/m2-integration/run.py --fail-first-enable --output failure.json`. Sie instrumentiert ausschließlich die entpackte Testkopie, sodass das erste `enable()` nach der Kürzelübernahme `M2_INIT_PROBE` wirft. Erwartet werden ERROR, vollständiges Aufräumen und keine weiteren Meldungen der Extension. Ob GNOMEs Neuladen die Extension zurückholt, wird aufgezeichnet.

M3-P2-Variante: `python3 experiments/m2-integration/run.py --stacks --output stacks.json`. Sie baut mit den sieben Fenstern P–V das 4/2/1-Szenario auf und ruft dann die ID-Aktionen der Anbindung über den Getter `binding` der Extension auf: Desktops innerhalb und zwischen Stapeln sowie unter die Basis verschieben, neuer Stapel per Lücke, leer werdender Stapel, verschwundene IDs (`stale`), Aktivieren per ID und Änderungsmeldungen. Danach prüft sie D07 über Super+Ctrl+Shift+Hoch und einen Aus-/Einschaltzyklus. Seit M3 P3 prüfen die Läufe außerdem die Panel-Anzeige: Punkte je Stapel, aktiver Punkt, Bezeichnung, erstes Kind des Aktivitäten-Knopfs mit gültiger Zuteilung, GNOMEs Punkte im deaktivierten Zustand und nach einem Fehlstart. Der `--stacks`-Lauf legt zusätzlich Aufnahmen des Knopfs als Base64-PNG im Bericht ab; sie sind Anschauung, keine Prüfung. Nach Aktionen mit `global.get_current_time()` wechselt sie per Taste weiter: Außerhalb eines Ereignisses kann dieser Zeitstempel veraltet sein, und Mutters Fokusschutz lehnt dann eine weitere Fensteraktivierung ab.

M3-P4-Variante: `python3 experiments/m2-integration/run.py --overview --output overview.json`. Sie lässt in der isolierten Sitzung Animationen zu und prüft alle Einstiege in die zweite Übersichtsstufe zweimal: mit erzwungenen Animationen (`global.force_animations`) und ohne (GNOME schaltet sie bei Software-Rendering ab). Tasten kommen über die virtuelle Tastatur, Gesten über GNOMEs eigene Gestenpunkte `Main.overview._gestureBegin/_gestureUpdate/_gestureEnd`, der App-Knopf wird per Fokus und Leertaste ausgelöst. Danach prüft sie Fokus, Suche, `selectApp`, Strg+Alt+Tab und das Abschalten aus Karte, App-Raster und Suche.

M3-P5-Variante (Kacheln der Stapelkarte): `python3 experiments/m2-integration/run.py --map --output map.json`. Sie baut wie `--stacks` mit den sieben Fenstern P–V das 4/2/1-Szenario auf, lässt Animationen wie im Normallauf ausgeschaltet und bedient die Karte ausschließlich über die virtuelle Tastatur (Fensteransicht, dann Super+Alt+Hoch, Pfeiltasten, Return, `z`, Escape; zweimal Super erreichte ohne Animationen die zweite Stufe nicht und bleibt `--overview` vorbehalten); Tastaturfokus kommt wie in `--overview` über `navigate_focus` in die Karte. Geprüft werden:

- Kacheln: Spalte und Zeile je Desktop wie im Snapshot, gemeinsamer Boden (Layout, Zuteilung der Kachel-Actors und Bühnenposition), x wächst mit dem Stapel, y fällt mit der Zeile; Nummer und Bezeichnung (`Stack c of n, workspace r of m`), Klasse `active` nur auf der aktiven Kachel, ein Symbol je App in der Symbolzeile (erwartete Anzahl über GNOMEs `Shell.WindowTracker` berechnet).
- Tastatur: Pfeiltasten nach `neighbourTile` auf 4/2/1 einschließlich der Ränder, nach jedem Schritt vollständig sichtbare Kachel (über die Scroll-Adjustments und zusätzlich über die Bühnenposition gegen die ScrollView); Return wählt den Desktop und schließt die Übersicht.
- Scrollen: Jeder Einstieg beginnt am Boden und zeigt die aktive Kachel, auch beim Wiedereinstieg in einer späteren Übersichtssitzung. Ein Stapel aus sechs Desktops ist höher als der 800×600-Bildschirm; Hochlaufen bis zum Rand, Suche per `z` und zurück per Escape behalten die Scrollposition. Ein Neuzeichnen während des Überlaufs behält den Abstand zum Boden; den Ausgangsabstand stellt der Probe-Helper dafür programmatisch über die Adjustment ein (Ersatz für Scrollen von Hand).
- Live-Aktualisierung bei geöffneter Karte: Verschieben per Anbindung (`moveWorkspace`, `moveWorkspaceToNewColumn`) und ein Fensterwechsel, nach dem GNOME den geleerten Desktop entfernt; Fokus bleibt beim selben Desktop.
- Lebenszyklus: Abschalten aus der Karte mit fokussierter Kachel stellt die native Übersicht wieder her; nach dem Wiedereinschalten wird die Karte für den aktuellen Snapshot neu aufgebaut. Am Ende existieren alle Fenster, jedes auf seinem Desktop (S liegt absichtlich bei R), und es bleibt keine Eingabesperre.

Nicht abgedeckt: Zeigerklicks und Mausrad (der virtuelle Zeiger erreichte in der Headless-Sitzung keine Actors, siehe P4), echte Hardware, Skalierung und Bildschirmleser; die Bezeichnungen sind nur als `accessible_name` geprüft. Ob GNOME beim Einstieg selbst schon eine Kachel fokussiert, wird nur aufgezeichnet (`mapFocusAfterFirstEntry`, `mapFocusAfterReentry`), nicht geprüft.

Lokale Launcher-Tests ohne Shell: `npm run test:m2-integration`. Sie prüfen auch die GJS-Modulsyntax des Probe-Helpers und des Fenster-Clients, ohne Imports auszuführen.
