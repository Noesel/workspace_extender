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

M3-P4-Variante: `python3 experiments/m2-integration/run.py --overview --output overview.json`. Sie lässt in der isolierten Sitzung Animationen zu und prüft alle Einstiege in die zweite Übersichtsstufe zweimal: mit erzwungenen Animationen (`global.force_animations`) und ohne (GNOME schaltet sie bei Software-Rendering ab). Tasten kommen über die virtuelle Tastatur, Gesten über GNOMEs eigene Gestenpunkte `Main.overview._gestureBegin/_gestureUpdate/_gestureEnd`, der App-Knopf wird per Fokus und Leertaste ausgelöst. Nur im animierten Durchgang folgt ein Regressionstest: Aus der Karte ruft der Probe-Helper programmatisch `controls._shiftState(Meta.MotionDirection.DOWN)` und, solange dieser Übergang noch läuft, `_shiftState(UP)` auf (derselbe Pfad wie Super+Alt+Runter/Hoch). GNOME bricht den ersten Übergang ab, ohne den App-Knopf abzuwählen, und setzt ihn am Ende des zweiten erneut auf gewählt, ohne `notify::checked`. Danach führen Super+A zur Fensteransicht und ein zweites Super+A ins App-Raster, nicht in die Karte (`regression: app grid after interrupted programmatic shift down/up from the map`). Danach prüft sie Fokus, Suche, `selectApp`, Strg+Alt+Tab und das Abschalten aus Karte, App-Raster und Suche.

M3-P5-Variante (Kacheln der Stapelkarte): `python3 experiments/m2-integration/run.py --map --output map.json`. Sie baut wie `--stacks` mit den sieben Fenstern P–V das 4/2/1-Szenario auf, lässt Animationen wie im Normallauf ausgeschaltet und bedient die Karte selbst über die virtuelle Tastatur (Super+Alt+Hoch, Pfeiltasten, Return, `z`, Escape); Tastaturfokus kommt wie in `--overview` über `navigate_focus` in die Karte. Programmatisch, also ohne Taste oder Geste, sind: das Öffnen der Fensteransicht über `Main.overview.show()` vor Super+Alt+Hoch, das Schließen der Übersicht über `Main.overview.hide()`, alle Live-Änderungen über die API der Anbindung (`moveWorkspace`, `moveWorkspaceToNewColumn`) und über `Meta.Window.change_workspace()` sowie das Scrollen in Abschnitt (h) über die Adjustment.

Zweimal Super nutzt dieser Lauf nicht. Ob ein zweites Super auf die zweite Stufe schaltet, ist GNOMEs eigene Regel und kein Verhalten der Extension (Overlay-Key-Handler in `overviewControls.js`, GNOME 51.1): Mit eingeschalteten St-Animationen schaltet Super nur, solange der Öffnungsübergang läuft; mit ausgeschalteten nur, wenn die Übersicht sichtbar ist und der zweite Druck innerhalb von `Overview.ANIMATION_TIME` nach dem ersten kommt. Im `--map`-Lauf (Animationen aus, VM, 2026-12-05) erreichte der doppelte Druck des Probe-Helpers die zweite Stufe nicht; die Ursache ist nicht weiter untersucht (vermutlich Timing unter Last). `--overview` prüft diesen Einstieg mit und ohne erzwungene Animationen. Geprüft werden:

- Kacheln: Spalte und Zeile je Desktop wie im Snapshot, gemeinsamer Boden (Layout, Zuteilung der Kachel-Actors und Bühnenposition), x wächst mit dem Stapel, y fällt mit der Zeile – beim ersten Einstieg, nach den Live-Änderungen und nach der Teilung des hohen Stapels; Nummer und Bezeichnung (`Stack c of n, workspace r of m`, auf der aktiven Kachel mit dem Zusatz `, current`), Klasse `active` und Aktiv-Balken nur auf der aktiven Kachel, ein Symbol je App in der Symbolzeile (erwartete Anzahl über GNOMEs `Shell.WindowTracker` aus den Fenstern von `windowsOf` berechnet).
- Tastatur: Pfeiltasten nach `neighbourTile` auf 4/2/1 einschließlich der Ränder (rechts, links, oben, Basis), nach jedem Schritt vollständig sichtbare Kachel (über die Scroll-Adjustments und zusätzlich über die Bühnenposition gegen die ScrollView); Return wählt den Desktop und schließt die Übersicht.
- Scrollen: Jeder Einstieg beginnt am Boden und zeigt die aktive Kachel, auch beim Wiedereinstieg in einer späteren Übersichtssitzung. Ein Stapel aus sechs Desktops ist höher als der 800×600-Bildschirm; Hochlaufen bis zum Rand, Suche per `z` (die Karte ist währenddessen nicht gemappt, Stufe zwei und Karte als Inhalt bleiben) und zurück per Escape behalten die Scrollposition. Ein Neuzeichnen während des Überlaufs behält den Abstand zum Boden; dass dafür Platz bleibt und der Inhalt nach der Teilung noch überläuft, sind Vorbedingungen, deren Verletzung den Lauf scheitern lässt.
- Live-Aktualisierung bei geöffneter Karte: Verschieben per Anbindung, ein Fensterwechsel, nach dem GNOME den geleerten Desktop entfernt (S zu R), und ein Fensterwechsel zwischen zwei Desktops, die beide belegt bleiben (S von R zu Q). Beim letzten ändert sich der Snapshot nicht; das Neuzeichnen kommt nur über die Fenstermeldungen der Anbindung (`subscribeWindows`). Weil alle Fenster zu einer App gehören, zeigen die Symbolzahlen das nicht; geprüft wird stattdessen, dass Qs Kachel-Button ein neues Objekt ist (nur Identitätsvergleich), nachdem eine Kontrollpause ohne Änderung kein Neuzeichnen ausgelöst hat, sowie `windowsOf` für beide Desktops. Fokus bleibt beim selben Desktop.
- Lebenszyklus: Abschalten aus der Karte mit fokussierter Kachel stellt die native Übersicht wieder her; nach dem Wiedereinschalten wird die Karte für den aktuellen Snapshot neu aufgebaut. Am Ende existieren alle Fenster, und jedes liegt noch auf demselben `Meta.Workspace`-Objekt wie nach dem letzten absichtlichen Fensterwechsel (S liegt absichtlich bei Q); es bleibt keine Eingabesperre.

Nicht abgedeckt: Zeigerklicks und Mausrad (der virtuelle Zeiger erreichte in der Headless-Sitzung keine Actors, siehe P4), echte Hardware, Skalierung und Bildschirmleser; die Bezeichnungen sind nur als `accessible_name` geprüft. Alle Probe-Fenster gehören zu einer App (`org.example.WorkspaceExtenderM2Shape`): Mehrere Apps je Kachel, die Reihenfolge der Symbole und die Beschriftung „+N“ werden nicht geprüft; die erwarteten Symbolzahlen stammen aus `windowsOf`, prüfen diese Funktion also nicht unabhängig. Ob GNOME beim Einstieg selbst schon eine Kachel fokussiert, wird nur aufgezeichnet (`mapFocusAfterFirstEntry`, `mapFocusAfterReentry`), nicht geprüft.

M3-P5b-Variante (ganze Desktops umordnen): `python3 experiments/m2-integration/run.py --reorder --output reorder.json`. Ein eigener Modus, damit `--map` nicht weiter wächst; jeder Lauf muss in die Sitzungsgrenze von 90 s (`SESSION_TIMEOUT`) passen. Der Bericht enthält unter `reorderSections` die gemessene Laufzeit je Abschnitt; Zeitangaben in Berichten und Dokumentation stammen aus dieser Ergebnisdatei, nicht aus Schätzungen. Aufbau wie `--map`: 4/2/1 mit den Fenstern P–V, Animationen aus. Die Tastatur läuft über echte Tastenereignisse der virtuellen Tastatur: Strg links gehalten, Pfeiltasten, Return und Escape. Der Zeiger läuft **programmatisch** über die Probe-Einstiege der Kartenansicht, `dragBegin`, `dragMotion` und `dragEnd` in Leinwandkoordinaten. Das ist derselbe Pfad wie bei echten Zeigerereignissen ab der Zieherkennung, einschließlich `Main.pushModal()` eines 0×0-Ereignis-Actors in `uiGroup` und des Randscroll-Timers. Die Punkte berechnet der Probe-Helper aus `view.layout`: Mitte zwischen zwei Kachelmitten, unteres Viertel der Basiskachel, Zeilenabstand über der obersten Kachel und Mitte einer Lücke. Ebenfalls programmatisch: Fokus per `grab_key_focus()` auf die Startkachel und beim Fokusverlust auf eine andere Kachel, Öffnen über `Main.overview.show()` und Super+Alt+Hoch, Schließen über `Main.overview.hide()`, das App-Raster über `Main.overview.selectApp()`, Fensterwechsel über `change_workspace()`, die Anbindungsaufrufe für den hohen Stapel und das Scrollen auf die Mitte vor dem Randscrollen. Erwartete Stapel und native Reihenfolgen sind fest eingetragen. Das Geometriemodul des Produkts (`resolveDrop`, `markerRect`, per `import()` aus dem entpackten Paket) dient nur dazu, das gemeldete Ziel und die Marke zu vergleichen. Die Anbindungsaufrufe zählt der Probe-Helper: Um jedes Umordnen legt er auf dem aktuellen Anbindungsobjekt (nach dem Wiedereinschalten ein neues) eigene Eigenschaften `moveWorkspace` und `moveWorkspaceToNewColumn` an, die jeden Aufruf mit Argumenten aufzeichnen und die Methode des Produkts unverändert aufrufen; sie werden auch nach einer gescheiterten Prüfung wieder entfernt. Geprüft werden:

- Nichts ändert sich im Griff (Q6, D03-A): Nach jedem Pfeil im Tastaturgriff und nach jedem `dragMotion` (auch beim Randscrollen) sind Snapshot (`binding.model.snapshot` als JSON) und native Reihenfolge genau wie unmittelbar vor dem Griff, und die Anbindung wurde nicht aufgerufen. Genau ein Anbindungsaufruf je Ablegen: Bei `moved` genau einer, passend zum Ziel (`workspace` → `moveWorkspace(id, columnId, index)`, `newColumn` → `moveWorkspaceToNewColumn(id, gapIndex)`, Argumente gleich dem beim Loslassen gezeigten Ziel bzw. `resolveDrop` am Loslasspunkt); kein Aufruf bei `unchanged`, Abbruch, Escape, Fokusverlust, App-Raster, `Main.overview.hide()`, Abschalten und externer Änderung.
- Tastatur (Q6) auf 4/2/1: Nach jedem Pfeil mit gehaltener Strg-Taste ist `reorder.kind` `keyboard`, und das Ziel wechselt auf den fest eingetragenen Wert. Die Marke ist sichtbar, liegt auf `markerRect` des Ziels (1 px Toleranz) und innerhalb der Leinwand; beim Ziel `unchanged` ist sie verborgen. Loslassen von Strg legt ab. Danach stimmen Stapel und native Reihenfolge genau, der Desktop behält sein `Meta.Workspace`-Objekt und seine Fenster, der Fokus bleibt auf seiner Kachel, und die Karte bleibt offen (Stufe 2). Fälle: P zwei Plätze hoch im Stapel; die aktive oberste Q unter die Basis (Q1); R in Stapel 2; S in eine Lücke als neuer Stapel (Q2); T in die rechte äußere Lücke; S als einziger Desktop seines Stapels auf V (der Stapel entfällt); hin und zurück auf den eigenen Platz (keine Änderung); Escape bei gehaltener Strg-Taste (Abbruch, Karte bleibt offen); Strg+Return im Griff aktiviert nichts. Stichproben: Pfeile ohne Strg und Strg+Umschalt+Pfeil bewegen nur den Fokus und greifen nicht, Return ohne Strg aktiviert wie in P5a.
- Zeiger (programmatisch): Während des Ziehens gilt `Main.actionMode` NONE (vorher OVERVIEW, wie `Main.pushModal()` in GNOME 51), `Main.modalCount` ist um eins höher, der Tastaturfokus liegt auf einem neuen 0×0-Actor in `uiGroup`, und die Kachel ist gedimmt. Nach jeder Bewegung entspricht das Ziel dem fest eingetragenen Wert und `resolveDrop`, die Marke `markerRect`. Abgedeckt sind: neuer Stapel in einer Lücke, rechte äußere Lücke, im Stapel unter die Basis, einziger Desktop auf einen anderen Stapel (der Stapel entfällt), Lücke neben dem eigenen Einzelstapel (`unchanged`), eigener Platz (`unchanged`, keine Änderung), `dragEnd(null)` und ein Punkt außerhalb der Karte (`cancelled`), dazu eine echte Escape-Taste während des Ziehens. Nach jedem Ablegen oder Abbruch sind `modalCount` und `actionMode` wie vorher, und in `uiGroup` ist kein Actor übrig.
- Externe Änderung im Griff: Mit gehaltener Strg-Taste wechselt Fenster T auf den Desktop von S (GNOME entfernt den geleerten Desktop). Beim Ziehen wechselt Fenster S von seinem Desktop (S, T) zu Q, beide bleiben belegt; der Snapshot ändert sich nicht, nur die Fenstermeldung der Anbindung. In beiden Fällen wird abgebrochen, es gilt nur die externe Änderung, und `modalCount` ist wie vorher. Späteres Loslassen von Strg oder `dragEnd` bewirkt nichts. Beim Ziehen ist der Griff schon beendet, wenn `change_workspace()` zurückkehrt (ohne `await` geprüft); zwischen Fensterwechsel und stabiler Anordnung zählen eigene Zuhörer an `subscribeWindows` mindestens eine und an `subscribe` keine Meldung.
- Karte verlässt den Bildschirm: `Main.overview.hide()` während des Ziehens und während eines Tastaturgriffs bricht ab, ändert nichts und lässt `modalCount` 0 zurück. `Main.overview.selectApp()` während des Ziehens und während eines Tastaturgriffs zeigt das App-Raster statt der Karte (Stufe 2) und bricht ab, ohne Aufruf und ohne Änderung. Beim Ziehen sind danach `modalCount` und `actionMode` wie vor dem Ziehen (nur die Sperre der Übersicht bleibt), in `uiGroup` ist kein Actor übrig, und ein späteres `dragEnd` ergibt `cancelled`; beim Tastaturgriff ist `modalCount` wie vorher. `selectApp()` ist der programmatische Weg aus der Karte ins App-Raster, den `--overview` prüft; `Main.overview.showApps()` ist dort nur vom Desktop aus geprüft und wird hier nicht verwendet.
- Fokusverlust: Wechselt der Tastaturfokus während eines Tastaturgriffs (Strg gehalten) per `grab_key_focus()` auf eine andere Kachel, endet der Griff ohne Marke und ohne Aufruf; der Fokus bleibt auf der neuen Kachel, die Karte bleibt offen, Loslassen von Strg ändert nichts.
- Abschalten während des Ziehens: Die native Übersicht ist wiederhergestellt (`_checkNativeOverview`), es bleibt keine eigene Eingabesperre (nur die der Übersicht) und kein Actor in `uiGroup`. Nach dem Wiedereinschalten sind die Stapel wiederhergestellt, und ein Ablegen funktioniert.
- Wiederholung: Abwechselnd Ablegen und Abbrechen per Zeiger und Tastatur. Nach jedem Ablegen gilt die native Reihenfolge gleich dem Modell: `binding.model.nativeOrder` hat genau einen Eintrag je nativem Workspace, und `windowsOf` liefert für den Eintrag an Index i dieselben Probe-Fenster, die GNOME dort listet.
- Randscrollen (programmatisch): In einem Stapel aus sechs Desktops (Überlauf) scrollt ein Zeiger 4 px innerhalb des oberen Rands nach oben und 4 px innerhalb des unteren Rands nach unten. Drei Randbänder unterhalb der Karte steht der Ausschnitt still und es gibt keine Marke. Nach `dragEnd(null)` bleibt der Wert stehen (Timer beendet).
- Abschluss: keine Eingabesperre, alle Fenster vorhanden, jedes auf seinem `Meta.Workspace`-Objekt seit dem letzten absichtlichen Fensterwechsel.

Nicht abgedeckt in `--reorder`: ein echter Zeiger, also Klick gegen Ziehen, GNOMEs Zieherkennung (`St.DndStartGesture`), `fake_release`, der Gerätefilter und die Umrechnung der Ereigniskoordinaten. Der virtuelle Zeiger blieb in der Headless-Sitzung bei y=0 (P4), deshalb wird nichts davon nachgebildet. Ebenso nicht abgedeckt: Touch, Zeigerformen (`set_cursor_type`), Einrastfunktion (Sticky Keys), zwei gehaltene Strg-Tasten und die rechte Strg-Taste (bekannte Grenzen siehe [M3-Plan, P5b](../../docs/m3-plan.md)), echte Hardware, Skalierung und Bildschirmleser. Ob die Marke beim Umordnen per Tastatur im sichtbaren Ausschnitt liegt, wird nicht geprüft, nur ihre Lage auf der Leinwand. Ein Ziel, das zwischen Ablegen und Anbindung verschwindet (`stale`), ist nur über die Anbindung in `--stacks` geprüft. Weiter nicht abgedeckt: das App-Raster über `Main.overview.showApps()`, den App-Knopf oder Super+A und die Suche während eines Griffs (geprüft sind nur `Main.overview.hide()` und `selectApp()`); Fokusverlust an etwas anderes als eine Kachel der Karte; das Ablegen, wenn das Loslassen von Strg die Karte nie erreichte (die nächste Taste legt dann ab); das Ergebnis `failed`, wenn ein Anbindungsaufruf wirft; ein Strg+Pfeil am Kartenrand, der das Ziel nicht ändert. Beim Randscrollen prüft die VM nur einen Punkt drei Randbänder außerhalb der Karte (kein Scrollen); die Grenze „innerhalb eines Randbands außerhalb scrollt noch“ ist nur in den Unit-Tests der Geometrie geprüft.

Bekannte Instabilität beim Aufbau von 4/2/1 (alle Modi mit den Fenstern P–V): In einem von drei `--map`-Läufen (2026-12-05) scheiterte `V still focused`. Nachdem im Gast eine grafische Sitzung benutzt worden war, scheiterte der Aufbau fünf Läufe in Folge an `V still focused` (P oder T hatte 300 ms nach Vs Aktivierung den Fokus), auch nach einem Neustart des Gastes. Seitdem wartet `_focusSettled` vor der ersten Aktivierung, bis der Fokus 1 s lang unverändert ist (höchstens 10 s). Danach bestanden alle Modi, die 4/2/1 aufbauen. `_focusAndStep` prüft den Fokus weiterhin unverändert 300 ms nach jeder Aktivierung. Scheitert diese Prüfung erneut, den Lauf wiederholen und den Fehlschlag notieren; die Prüfung wird dafür nicht gelockert.

Lokale Launcher-Tests ohne Shell: `npm run test:m2-integration`. Sie prüfen auch die GJS-Modulsyntax des Probe-Helpers und des Fenster-Clients, ohne Imports auszuführen.

### Regressionen aus dem Handtest vom 2026-12-06

`--map` prüft zusätzlich nach Escape aus der Suche den vorherigen Kachelfokus
und sofortige Pfeilbedienung ohne Tab. Die Scrollposition bleibt dabei erhalten.
`--stacks` drückt „neu oben“ und „neue Spalte rechts“ jeweils dreimal ohne
programmatisches Nachfokussieren und zählt die Anbindungsaufrufe samt
Fensterreferenz und echtem Fensterfokus. Die vorübergehenden Methoden-Hüllen
werden im `finally` entfernt. Dies ersetzt nicht den manuellen Test nach einem
App-Start aus der Suche.

Ergänzung nach dem Hardware-Funktionsvorlauf: `--overview` prüft mit erzwungenen
Animationen den Kachelfokus auch nach vollständigem Unmapping der Suchansicht
und weiterer Wartezeit. Das reproduziert den späten Fokus-Reset aus
`SearchController.vfunc_unmap()`, den der animationslose `--map`-Lauf nicht
nachweist. Vor der Korrektur: Fokus und Bühnenfokus `null`, Prüfung fehlgeschlagen.

### Nacharbeit Q7 und Q8 (2026-12-07)

Entscheidungen Q7 und Q8 im [M3-Plan](../../docs/m3-plan.md#entscheidungen-und-offene-punkte). Erwartungen
berechnet der Probe-Helper aus dem Snapshot (aktive ID) oder trägt sie fest ein, nicht
aus dem Produkt.

`--map` (Q7, aktiver Desktop gegen Tastaturfokus):

- Bezeichnung: Nur die aktive Kachel endet auf `, current`; die übrigen Bezeichnungen
  bleiben `Stack c of n, workspace r of m`. Das gilt in jeder Prüfung, die Kacheln
  mit dem Snapshot vergleicht, auch in `--reorder`.
- Aktiv-Balken: Genau die aktive Kachel hat im Kindbaum ihres Buttons genau ein
  `St.Widget` mit der Klasse `workspace-extender-tile-active-bar`, keine andere Kachel
  hat eines. Als eigener Aspekt (`activeBar`) in jedem Kachelvergleich, also auch nach
  der Aktivierung von P, nach jedem Neuzeichnen und nach dem Wiedereinschalten.
- Keine Verschiebung: Die Symbolzeile (`workspace-extender-tile-icons`) liegt in
  aktiven und inaktiven Kacheln gleicher Größe auf derselben Höhe (Summe der
  Zuteilungen bis zum Button, ±1 px). Geprüft beim ersten Einstieg (Q aktiv), beim
  Wiedereinstieg (P aktiv), nach dem Neuzeichnen durch das Verschieben von V und nach
  dem Wiedereinschalten.
- Fokusring: Am aufgelösten Theme-Knoten (`get_theme_node()`) des inneren Kastens
  (`workspace-extender-tile-content`) der fokussierten Kachel ist die
  Hintergrundfarbe nicht voll transparent (`get_background_color().alpha > 0`) und
  `get_box_shadow()` ein Schatten mit `inset`, Breite (`spread`) und Deckkraft größer
  null; die inneren Kästen der übrigen Kacheln haben keinen Schatten. St zeichnet einen
  inneren Schatten nur über einem Hintergrund, der nicht voll transparent ist. Geprüft
  mit Fokus auf der aktiven Kachel Q, mit Fokus auf T bei aktivem Q (dann zusätzlich
  Bezeichnung, Klasse und Balken weiter auf Q) und nach dem Neuzeichnen mit Fokus auf P.
- Aufnahmen: `screenshots.mapActiveFocused` (aktive Kachel fokussiert) und
  `screenshots.mapActiveAndFocusDiffer` (Q aktiv, T fokussiert) zeigen den sichtbaren
  Teil der Karte als Base64-PNG. Sie sind Anschauung, keine Prüfung.

`--stacks` (Q8, neuer Stapel links per Super+Ctrl+Shift+Links): Dieser Modus drückt
schon „neue Spalte rechts“ und baut 4/2/1 mit sieben Fenstern auf, sodass mittlere und
erste Stapel ohne eigenen Aufbau zur Verfügung stehen; `--map` bleibt so kürzer. Der
Abschnitt beginnt nach den wiederholten Tastendrücken bei `R / P / U,Q / S,T,V` (P aktiv).

- Kürzel frei: Der Probe-Helper liest die Standardwerte aller installierten,
  nicht verschiebbaren Schemas (Schlüssel vom Typ `as` oder `s`), ausgenommen das des
  Produkts, und vergleicht sie nach Normalisierung (Modifikator-Aliasse wie
  `<Primary>`/`<Control>`/`<Ctrl>` und `<Mod4>`/`<Super>`, beliebige Reihenfolge,
  Groß-/Kleinschreibung) mit `<Super><Control><Shift>Left`. Die Schemas von Mutter und
  Shell (`org.gnome.desktop.wm.keybindings`, `org.gnome.mutter.keybindings`,
  `org.gnome.mutter.wayland.keybindings`, `org.gnome.shell.keybindings`) müssen
  vorhanden sein; ob `org.gnome.settings-daemon.plugins.media-keys` vorhanden ist,
  steht im Bericht (`q8Shortcut`). Gegenproben: Der Normalisierer setzt verschiedene
  Schreibweisen gleich, und derselbe Suchlauf findet im Produktschema genau
  `move-to-new-column-left`. Geprüft werden nur Standardwerte, keine Benutzerwerte.
- Aufbau: T wechselt per `change_workspace()` zu Q, V zu R; GNOME entfernt die
  geleerten Desktops (`RV / P / U,QT / S`).
- Mittlerer Stapel: Aus Q (oben in `U,QT`) entsteht direkt links ein neuer Stapel;
  Fenster und Fokus folgen, der Quelldesktop behält T als dasselbe `Meta.Workspace`-Objekt.
- Navigation mit dem Standardmodus (letzte Position): links, rechts zurück in den
  neuen Stapel, rechts nach `U,T` (dort T, der zuletzt aktive Desktop), links zurück.
- Erster Stapel: Aus V in `RV` liegt der neue Desktop an nativer Position 0
  (`get_active_workspace_index() === 0`), die Neue-Stapel-Lücke bleibt letzter Eintrag
  von `nativeOrder`; R behält seinen Desktop.
- Einziger Desktop: V allein in einem Stapel aus einem Desktop. Der neue Desktop
  entsteht an Position 0, GNOME entfernt den geleerten (erwartet, wie bei „rechts“);
  Stapelzahl und Desktopzahl bleiben gleich. Weil die native Anordnung gleich aussieht,
  ist das neue `Meta.Workspace`-Objekt von V der Nachweis.
- Nach jedem Schritt: native Reihenfolge gleich dem Modell nach GNOMEs Aufräumen und dem
  Abgleich (`_checkModel`, fest eingetragene Stapel und Anordnung, kein zusätzlicher Desktop).
- Fenster auf allen Desktops: V wird per `Meta.Window.stick()` auf alle Desktops gelegt.
  Das Kürzel erreicht die Anbindung mit V (vorübergehende Methoden-Hülle, im `finally`
  entfernt) und ändert nichts. Danach `unstick()`; V liegt wieder auf seinem Desktop.

Der Bericht enthält `q8Seconds` (Dauer dieses Abschnitts) und in allen Modi
`elapsedSeconds` (Laufzeit des Probe-Helpers), um den Abstand zur Sitzungsgrenze von
90 s zu sehen.

Nicht abgedeckt: das Aussehen über die beiden Aufnahmen hinaus (Farben, Abstände,
Kontrast, Lage von Ring und Balken), das Design mit hohem Kontrast, Bildschirmleser
(der Zusatz `, current` ist nur als `accessible_name` geprüft), echte Hardware und
Skalierung, Hover- und Druckzustände mit Fokus (kein Zeiger, siehe P4) sowie vom
Benutzer geänderte Kürzel anderer Programme oder Erweiterungen.
