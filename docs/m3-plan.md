# M3 – Bedienung und Stapelkarte

Status: **in Umsetzung auf `3-feature/m3-stack-map`; P1–P4 und P5 (P5a, P5b) umgesetzt, P6–P9 offen; G2 steht aus.** Planungsrichtung D01–D08 jeweils Option A, bestätigt am 2026-12-03 ([Planentscheidungen](planentscheidungen.md)). Die Umsetzung erfolgt paketweise auf ausdrücklichen Auftrag.

Grundlage: [Implementierungsplan](../IMPLEMENTATION_PLAN.md#milestone-m3--bedienung-und-alltagstauglichkeit), [M2-Abnahme](m2-acceptance.md), [Machbarkeit der eigenen Übersicht](m3-overview-feasibility.md), Entscheidungen [0002](decisions/0002-m2-native-dynamic-workspaces.md)–[0005](decisions/0005-m2-no-reserved-stacks-e6.md).

## Umfang

**Im ersten M3-Lieferumfang:**

| Bereich | Inhalt | Entscheidung |
|---|---|---|
| Stapelkarte | Zweite Übersichtsstufe zeigt die 2D-Karte; Suche und Dash bleiben nativ; App-Knopf und Super+A öffnen das originale App-Raster. | D01-A |
| Desktop wählen | Klick oder Enter auf eine Kachel aktiviert den Desktop und schließt die Übersicht. | bestätigte Bedienregel |
| Desktop umsortieren | Ganzen nativen Workspace samt Fenstern an einer Einfügemarke ablegen, innerhalb eines Stapels und zwischen Stapeln; Übersicht bleibt offen. | D03-A |
| Überlauf | Lesbare Kacheln; die Karte scrollt als Ganzes; Randscrollen beim Ziehen; Tastaturbedienung. | D06-A |
| Erste Stufe | Unverändert GNOMEs Fensteransicht des aktiven Desktops (nur Regressionstest). | D05-A |
| Neuer Desktop oben | Eigene belegbare Aktion: fokussiertes Fenster auf einen neuen Desktop ganz oben im aktuellen Stapel, folgen. | D07-A |
| Panel | Kompakte 2D-Anzeige statt der linearen Punkte. | D08-A, M3.9 |
| Umfang Monitore | GNOME 51/Wayland, Karte auf dem Primärmonitor; zweiter Monitor bleibt nativ und wird geprüft. | D04-A |

**Getrennt abgenommen, kein Blocker für den ersten Lieferumfang:** gerichtete Tastaturanimation (M3.8, D08-A) und der optionale 2D-Gestenmodus (M3.7, D02-A, standardmäßig aus).

**Nicht in M3:** „+“-Ziele und Fenster-Drops in der Karte (zurückgestellt), Walzen je Spalte (D06-B), Karte auf Zweitmonitoren (D04-B), App-Regeln (M4), Wiederherstellung (M5).

## Architektur (Vorschlag, als Entscheidung 0006 festzuhalten)

Vier Schichten mit einer Abhängigkeitsrichtung von oben nach unten. Die beiden oberen sind ohne GNOME Shell testbar.

| Schicht | Datei (Vorschlag) | Verantwortung | Test |
|---|---|---|---|
| Modell | `src/workspaceModel.ts` (erweitert) | IDs, Stapel, Reihenfolge; neue Operationen `moveWorkspace` und Zielberechnung „neu oben“. | Node, Shell-frei |
| Kartengeometrie | `src/map/stackMapLayout.ts` (neu) | Reine Funktionen: Kachelpositionen auf gemeinsamem Boden, Ausschnitt und Scroll-Grenzen, Einfügemarke aus Zeigerposition, Tastaturnachbarn. Keine St-/Clutter-Objekte. | Node, Shell-frei |
| GNOME-Anbindung | `src/gnome/workspaceBinding.ts` (erweitert) | Ausführung nach ID mit Neuvalidierung unmittelbar vor der Aktion; Änderungsbenachrichtigung an Abonnenten. Einziger Besitzer nativer Workspace-Operationen. | VM-Integration |
| Shell-UI | `src/gnome/overviewIntegration.ts`, `src/ui/stackMap.ts`, `src/ui/panelIndicator.ts` (neu) | Übersichtsadapter nach dem Muster des [Versuchs](../experiments/m3-overview/README.md); St-Kartenansicht; Panel-Anzeige. Die Ansicht führt keine eigene Workspace-Liste und sendet nur Aktionen. | VM-Integration, später Hardware |

Regeln über alle Schichten:

- Die Karte liest ausschließlich Snapshots und erhält bei jeder Modelländerung einen neuen. Sie hält während eines Ziehvorgangs nur IDs, nie native Indizes.
- Jede Aktion aus der UI wird in der Anbindung gegen den aktuellen Abgleich geprüft. Ist eine ID verschwunden, wird die Aktion verworfen und die Karte neu gezeichnet; keine Ersatzaktion über einen alten Index.
- Fehler in Übersichtsadapter, Karte oder Panel bauen nur die betroffene UI zurück. Der M2-Kern und seine Kürzel bleiben nutzbar (D04 Grenze).
- Private Shell-Zugriffe nur im jeweiligen Adapter, je Zugriff kommentiert mit GNOME-Version und Begründung. Keine Änderung globaler Prototypen.

## Neue Modellverträge

### `moveWorkspace(workspaceId, targetColumnId, index)` – D03

- Verschiebt eine bestehende ID; `index` ist die Position im Zielstapel nach dem Entfernen aus der Quelle.
- Quelle gleich Ziel: Umordnen im Stapel. Ergebnis gleich Ausgangslage: No-op, keine native Reorder-Kette.
- Wird der Quellstapel leer, entfällt er wie bei `removeWorkspace` (außer er ist der einzige).
- Aktiver Desktop bleibt aktiv und wird gemerkte Position seines neuen Stapels. Verlässt ein gemerkter Desktop seinen Stapel, wird der Merker dort `null` (Fallback Basis, E4); beim Umordnen im selben Stapel bleibt er.
- Neuer-Spalte-Platz ist weder Quelle noch Ziel.
- `index = 0` ist erlaubt: Der verschobene Desktop wird neue Basis (Q1, entschieden 2026-12-03).
- Ergänzend `moveWorkspaceToNewColumn(workspaceId, columnIndex)`: Ablegen in einer Lücke zwischen Stapeln oder rechts außen erzeugt einen neuen logischen Stapel mit genau diesem Desktop (Q2, entschieden 2026-12-03). Es entsteht kein zusätzlicher nativer Workspace. Wird dadurch der Quellstapel leer, entfällt er wie oben.

### Ziel für „neuer Desktop oben“ – D07

- Ergebnis `NewTopTarget`: `createInColumn` mit `index = Stapelhöhe` des Fensterstapels, `workspace`, falls der oberste Desktop leer ist (kein zusätzlicher, sofort wieder entfernter Desktop), oder `none` mit Grund.
- `none` (am Ort bleiben), wenn das Fenster bereits auf dem obersten Desktop des Stapels liegt und dort das einzige zählende Fenster ist (Gravitationsregel).
- Fenster auf allen Workspaces und Fenster auf dem Neuer-Spalte-Platz: `none`.
- Die Anbindung führt wie bisher „erzeugen, einsortieren, Fenster verschieben, aktivieren“ in einem synchronen Schritt aus ([0002](decisions/0002-m2-native-dynamic-workspaces.md)).

### Änderungsbenachrichtigung

Die Anbindung meldet nach jedem abgeschlossenen Abgleich, ob sich Snapshot oder aktive ID geändert haben. Einfacher Callback-Satz ohne GObject-Signal, damit Modell und Geometrie Shell-frei bleiben. Keine Benachrichtigung während `#busy`. Umsetzung in P2, weil sie zur Anbindung gehört.

Der Vergleich steckt im Shell-freien [`ChangeNotifier`](../src/changeNotifier.ts) mit Node-Tests. Er merkt sich den zuletzt veröffentlichten Snapshot auch dann, wenn niemand angemeldet ist. Die erste Fassung tat das nur mit Abonnenten: Meldete sich die Karte ab und kehrte der Zustand später zum zuletzt gemeldeten zurück, hätte eine neu angemeldete Karte diese Änderung nie erhalten (gefunden bei der Nachprüfung am 2026-12-05; damals ohne Auswirkung, weil nur die dauerhaft angemeldete Panel-Anzeige zuhörte).

## Work Packages

Reihenfolge nach Risiko und Nutzen: zuerst der kleine, sicher testbare Kern, dann die riskante Übersichtsintegration mit frühen Abbruchpunkten. Jedes Paket bringt seine Tests und Doku mit.

### P1 – Modellverträge (M3.2/M3.3)

Status: **umgesetzt am 2026-12-03, lokal getestet** (18 Modell- und 10 Geometrietests; [Entscheidung 0006](decisions/0006-m3-stack-map-architecture.md)). Kein GNOME-Lauf; die native Ausführung folgt in P2.

Umfang: `moveWorkspace`, `moveWorkspaceToNewColumn`, `newTopTarget` (D07) und die Kartengeometrie [`stackMapLayout.ts`](../src/map/stackMapLayout.ts) als reine Funktionen. Die Änderungsbenachrichtigung folgte mit P2.

Akzeptanz (Node-Tests): 4/2/1 mit Verschieben innerhalb und zwischen Stapeln, unter die Basis und in eine Lücke als neuer Stapel; letzter Desktop eines Stapels (Stapel entfällt); einziger Stapel; aktive Kachel; gemerkte Position; No-op-Drop; unbekannte oder verschwundene IDs; wiederholter Drop. Geometrie: gemeinsamer Boden bei ungleichen Höhen, Scroll-Grenzen, Einfügemarke an Stapelrändern, Tastaturnachbarn bei Lücken.

### P2 – Anbindung und D07-Kürzel (M3.2)

Status: **umgesetzt am 2026-12-03, in der Test-VM bestanden.** Lauf `--stacks` mit 76/76 Prüfungen auf GNOME Shell/Mutter 51.0, GJS 1.90.0 (Quellhashes stimmten; [m3-stacks-results.json](m3-stacks-results.json) enthält inzwischen den jeweils letzten Lauf, siehe [Nachprüfung](#nachprüfung-p1p4-vom-2026-12-05)). Die M2-Läufe bestanden mit demselben Paket erneut: normal 39/39, 4/2/1 57/57, Fehlstart 8/8. Q5 entschieden: Super+Ctrl+Shift+Hoch ist auf 51.0 (Gast) und 51.1 (lokal) unter allen Schema-Standardwerten frei. Ein leerer oberster Desktop für D07 ist nur im Modelltest abgedeckt; im Gast lässt er sich nicht stabil herstellen, weil GNOME ihn sofort entfernt, sobald er nicht aktiv ist. Headless, Software-Rendering, virtuelle Tastatur; keine echte Hardware.

Umfang: `activateWorkspace(id)`, `moveWorkspace(...)` mit Neuvalidierung, Befehl „Fenster auf neuen Desktop oben“, GSettings-Schlüssel und Kürzel.

Akzeptanz: Erweiterung des [M2-Integrationstests](../experiments/m2-integration/README.md) in der VM: Verschieben ohne Fensterverlust, Fenster bleiben auf demselben nativen Workspace-Objekt, native Reihenfolge stimmt mit dem Modell, Ziel verschwindet zwischen Planung und Ausführung, D07 vom Basis-, Mittel- und Spitzendesktop, Lifecycle-Zyklen. Freies Standardkürzel auf GNOME 51 wie in [0003](decisions/0003-m2-input-configuration-model.md) prüfen.

### P3 – Panel-Anzeige (M3.9, D08)

Status: **umgesetzt am 2026-12-03, in der Test-VM bestanden; Abnahmepunkt Bildschirmleser offen** (siehe Grenzen). Der Aktivitäten-Knopf zeigt je Stapel eine Spalte kleiner Punkte auf gemeinsamem Boden, den aktiven Desktop voll deckend. Höher als vier Desktops: Ausschnitt um den aktiven Desktop, abgeschnittene Enden blasser ([Layout](../src/panel/panelIndicatorLayout.ts), [Widget](../src/gnome/panelIndicator.ts)). VM-Läufe auf GNOME 51.0 mit demselben Paket: `--stacks` 81/81, normal 43/43, 4/2/1 57/57, Fehlstart 9/9 ([Ergebnis](m3-stacks-results.json), Quellhashes stimmen). Aufnahmen aus dem Lauf: [4/2/1](images/m3-panel-indicator-421.png), [2/2/3 nach Aus-/Einschalten](images/m3-panel-indicator-223.png). Die verlinkten Berichte enthalten inzwischen die P5a-Läufe (ZIP `cb57c3cb…`); die Berichte dieses Laufs stehen in Commit `9080946`.

Befund: GNOMEs `PanelMenu.ButtonBox` misst und platziert nur sein erstes Kind. Ein dahinter angefügtes Widget wurde nie gezeichnet, obwohl alle Strukturprüfungen bestanden; erst eine Bildschirmaufnahme zeigte das. Die Anzeige wird deshalb als erstes Kind eingesetzt, und der Test prüft jetzt auch Position und Zuteilung.

Grenzen: Klick, Fokus und Scrollen bleiben GNOMEs; Scrollen auf dem Knopf schaltet weiter linear durch die native Reihenfolge. Die Bezeichnung für Hilfstechnologien (`accessible_name`) ist gesetzt, aber nicht mit einem Bildschirmleser geprüft und noch nicht übersetzt. Die Punkte sind mit 0,3 em kleiner als GNOMEs 0,55 em, damit vier Reihen ins Panel passen. Hoher Kontrast, Skalierung und echte Hardware sind nicht geprüft.

Umfang: 2D-Punkte am Aktivitäten-Knopf; Klick und Fokus wie nativ; Originalanzeige beim Deaktivieren zurück.

Akzeptanz: VM: Anzeige folgt Navigation, Umsortieren und externer Änderung; Rückbau stellt den ursprünglichen Actor wieder her; Bildschirmleser liefert sinnvolle Bezeichnung; mit ausgeschalteten Animationen voll bedienbar. Früh lieferbarer Nutzen, unabhängig von der Karte.

### P4 – Übersichtsadapter und getrennte Einstiege (M3.3, D01) · **Gate G1**

Status: **umgesetzt am 2026-12-04, in der Test-VM bestanden; G1 bestanden mit Variante A (Nutzerentscheidung vom 2026-12-04).** [Adapter](../src/gnome/overviewIntegration.ts) und [Inhaltskomponente](../src/gnome/stackMapContent.ts) sind Produktcode. Die Karte selbst war hier noch ein Platzhalter; Kacheln folgten in P5a. Ein in P5a gefundener Fehler dieses Pakets (Schalter „Karte ausstehend“ blieb nach Super+Alt+Runter/Hoch während des Übergangs gesetzt) ist dort beschrieben und behoben ([P5a-Befunde](#p5a--kacheln-der-stapelkarte)).

| Einstieg | Ergebnis in der VM |
|---|---|
| Zweiter Hoch-Wisch (eingespeist über GNOMEs Gestenpunkte), zweimal Super, Super+Alt+Hoch | Karte |
| App-Knopf (per Tastatur ausgelöst), Super+A, `Main.overview.showApps()`, Strg+Alt+Tab „Apps“ – vom Desktop oder aus der Fensteransicht | App-Raster |
| App-Knopf, Super+A oder Escape in der Karte | Fensteransicht wie bei GNOMEs App-Raster; ein zweiter Druck auf App-Knopf oder Super+A öffnet das App-Raster |
| `selectApp()` aus der Karte | App-Raster |
| Wisch nach unten in der Karte | Fensteransicht; native Workspace-Leiste und ihr Gestenerkenner wieder aktiv |

**Variante A (G1):** Der App-Knopf behält GNOMEs Bedeutung „zweite Stufe ist sichtbar“, auch hinter der Karte, und wird nie zurückgesetzt. Ein erster Entwurf hatte ihn hinter der Karte still zurückgesetzt, damit App-Knopf und Super+A aus der Karte in einem Schritt ins App-Raster führen. Das gelang nur verzögert nach GNOMEs Signalausgabe und hing damit von der Signalreihenfolge ab. Diese Korrektur, GNOMEs privater Schalter `_ignoreShowAppsButtonToggle` und ein eigener Escape-Handler sind entfallen. Der Preis: Aus der Karte ins App-Raster sind es zwei Tastendrücke.

Lauf `--overview` mit 64/64 Prüfungen auf GNOME 51.0, einmal mit erzwungenen und einmal ohne Animationen. Er umfasst Tastaturfokus in der Karte, Suche aus der Karte und zurück, Abschalten aus Karte, App-Raster und Suche mit vollständigem Rückbau sowie unveränderte Fenster und Workspaces ([Ergebnis](m3-overview-product-results.json)). Mit demselben Paket bestanden außerdem `--stacks` 81/81, normal 43/43, 4/2/1 57/57 und Fehlstart 10/10; der Fehlstart prüft jetzt auch, dass die Übersicht nativ bleibt. Quellhashes stimmen. Die Berichte dieser drei M2-Varianten wurden damals nicht abgelegt; seit der Nachprüfung liegen sie vor (unten). Die verlinkten Berichte enthalten inzwischen die P5a-Läufe (ZIP `cb57c3cb…`); die Berichte dieses Laufs stehen in Commit `9ef98d0`.

Eingriffe: fünf Instanzmethoden umhüllt (zwei aus dem Versuch, dazu `gestureBegin`, `gestureEnd` und `_shiftState`) und zwei Inhaltsreferenzen. Die Hüllen entscheiden nur, welcher Inhalt sichtbar ist, und ändern keinen Zustand von GNOMEs Übersicht. Keine Kopie der Übersichtssteuerung, kein Prototyp geändert, keine Tastenbelegung übernommen.

Grenzen: Strg+Alt+Tab „Apps“ aus der Karte lässt die Karte stehen, weil der App-Knopf dort schon gedrückt ist (im Test als bekannte Grenze geprüft). Ein echter Mausklick auf den App-Knopf ist nicht geprüft; der virtuelle Zeiger blieb in der Headless-Sitzung bei y=0. Ausgelöst wurde der Knopf per Tastatur, über denselben Umschaltweg. Echte Touchpad-Gesten, Barrierefreiheit insgesamt, Skalierung und mehrere Monitore sind offen.

Umfang: Adapter aus dem Versuch in Produktcode überführen (TypeScript, eigene Datei, Rückbau mit Originalobjekten). Zusätzlich neu: Einstieg unterscheiden – zweite Hoch-Stufe und zweimal Super (Q4) zeigen die Karte, App-Knopf und Super+A zeigen das originale App-Raster; `selectApp(id)` bleibt funktionsfähig.

Akzeptanz: Die 49 Prüfungen des Versuchs gelten als Regressionsliste, ergänzt um: jeder Einstiegspfad landet in der erwarteten Ansicht; Wechsel zwischen Karte und App-Raster ohne zweite aktive Eingabefläche; Suche aus beiden Ansichten; Deaktivieren aus beiden Ansichten.

**G1 – Abbruchpunkt:** Lassen sich die Einstiege nur durch Kopie oder Ersatz der nativen Übersichtssteuerung trennen, oder korrigieren sich Signalhandler gegenseitig, wird gestoppt und D01-B (separat aufrufbare Karte) mit dem Nutzer besprochen. Der M2-Kern ist davon nicht betroffen.

### Nachprüfung P1–P4 vom 2026-12-05

Vor P5 wurden die Pakete erneut geprüft. Lokal `npm run check` grün. In der Test-VM (GNOME Shell 51.0, GJS 1.90.0) bestanden zuerst mit dem Paket aus `9ef98d0` alle fünf Läufe mit den oben genannten Zahlen.

Befunde und Korrekturen:

- **Änderungsbenachrichtigung:** Der gemerkte Snapshot wurde ohne Abonnenten nicht aktualisiert; behoben mit [`ChangeNotifier`](../src/changeNotifier.ts) und Regressionstest (siehe [Änderungsbenachrichtigung](#änderungsbenachrichtigung)).
- **Paketprüfung:** Der erste VM-Lauf mit dieser Korrektur scheiterte in allen fünf Varianten, weil das neue Modul nicht im Paket lag (ImportError beim Laden); die lokale ZIP-Prüfung hatte nur die Syntax geprüft. Das Paketskript prüft jetzt zusätzlich, dass jeder relative Import auf eine gepackte Datei zeigt; dieselbe kaputte ZIP wird damit lokal abgelehnt.
- **Doku:** Statuszeilen im Implementierungsplan und der P3-Status (Bildschirmleser offen) nachgezogen.

Mit dem korrigierten Paket (ZIP SHA-256 `c1e229d5…`) bestanden in der VM: normal 43/43, 4/2/1 57/57, Fehlstart 10/10 ([normal](m3-regression-normal-results.json), [4/2/1](m3-regression-shape-results.json), [Fehlstart](m3-regression-failure-results.json)), `--stacks` 81/81 ([Ergebnis](m3-stacks-results.json)) und `--overview` 64/64 ([Ergebnis](m3-overview-product-results.json)). Die M2-Abnahmeberichte vom 2026-11-28 bleiben unverändert. Die verlinkten Berichte enthalten inzwischen die P5a-Läufe (ZIP `cb57c3cb…`); die Berichte dieses Laufs stehen in Commit `f1a802d`.

Grenze der Rückverfolgbarkeit: Der ZIP-Hash ist nicht reproduzierbar, weil `gnome-extensions pack` Verzeichniseinträge mit der aktuellen Zeit anlegt; die Dateiinhalte sind bei jedem Build gleich. Ein gespeicherter ZIP-Hash belegt deshalb nur den Lauf, nicht den Commit. Offen: feste Zeitstempel oder Inhaltshashes je Datei im Bericht.

### P5 – Karte mit einfachen Kacheln (M3.3, D03/D06) · **Gate G2**

Aufgeteilt in P5a (Kacheln, Auswahl, Tastatur, Scrollen, Live-Aktualisierung) und P5b (Ziehen und Umordnen); beide umgesetzt und in der Test-VM bestanden. Gate G2 (Hardwaremessung) steht aus.

#### P5a – Kacheln der Stapelkarte

Status: **umgesetzt am 2026-12-05, in der Test-VM bestanden.** Die zweite Übersichtsstufe zeigt statt des Platzhalters echte Kacheln:

- Eine Kachel je Desktop auf gemeinsamem Boden (`layoutStackMap`); Nummer = Position im Stapel (1 = Basis); App-Symbole der Fenster (ein Symbol je App, höchstens 4, sonst 3 plus „+N“); aktiver Desktop hervorgehoben (Klasse `active`, Akzentrahmen); sichtbarer Fokusring (`stylesheet.css`).
- Klick, Enter oder Leertaste auf eine Kachel aktiviert den Desktop über die Anbindung und schließt die Übersicht; ist die ID verschwunden, wird neu gezeichnet. Pfeiltasten folgen `neighbourTile` (an den Rändern bleibt der Fokus), der Einstieg fokussiert die aktive Kachel, Tab wie bisher.
- Die Karte scrollt als Ganzes (`St.ScrollView`), beginnt bei jedem Einstieg am Boden und zeigt die aktive Kachel, zeigt die fokussierte Kachel, behält die Position bei der Rückkehr aus der Suche und den Abstand zum Boden bei Neuzeichnen während des Öffnens.
- Live-Neuzeichnen bei Strukturänderungen (`subscribe`) und Fensteränderungen (`subscribeWindows`, neues schreibgeschütztes `windowsOf` der Anbindung), zusammengefasst; der Fokus bleibt über die Desktop-ID erhalten.
- Dateien: [`stackMapView.ts`](../src/gnome/stackMapView.ts) (neu), [`stackMapContent.ts`](../src/gnome/stackMapContent.ts), [`overviewIntegration.ts`](../src/gnome/overviewIntegration.ts), [`stackMapLayout.ts`](../src/map/stackMapLayout.ts) (`tileMetricsFor`, `tileLabel`), [`workspaceBinding.ts`](../src/gnome/workspaceBinding.ts), [`stylesheet.css`](../stylesheet.css). Das Paket enthält jetzt auch `map/stackMapLayout.js` (Laufzeit-Import, wie in [0006](decisions/0006-m3-stack-map-architecture.md) vorgesehen) und `stylesheet.css`.

Nachweis: Lokal `npm run check` grün, darunter 7 neue Layout-Tests (jetzt 17 Geometrietests). In der Test-VM (GNOME Shell 51.0, GJS 1.90.0, headless, 800×600, Software-Rendering, virtuelle Tastatur) mit einem Paket (ZIP SHA-256 `cb57c3cb…`), abgeschlossen am 2026-12-05: neuer Modus `--map` 156/156 ([Ergebnis](m3-map-results.json)); `--overview` 69/69 mit einer neuen Regressionsprüfung ([Ergebnis](m3-overview-product-results.json)); `--stacks` 81/81 ([Ergebnis](m3-stacks-results.json)); normal 43/43, 4/2/1 57/57, Fehlstart 10/10 ([normal](m3-regression-normal-results.json), [4/2/1](m3-regression-shape-results.json), [Fehlstart](m3-regression-failure-results.json)). Der Kartenausschnitt war in der VM 400 px hoch; 4/2/1 lief bereits über (Layout 520 px), für den Überlauf diente ein Stapel aus sechs Desktops (754 px). Gemessene Scrollwerte: erster Einstieg 32 statt Boden 120, um die aktive oberste Kachel Q zu zeigen, Wiedereinstieg am Boden, Rückkehr aus der Suche unverändert, Neuzeichnen behielt 60 px Abstand zum Boden. Die verlinkten Berichte enthalten inzwischen spätere Läufe; die Berichte dieses Laufs stehen in Commit `494363f`.

Befunde während P5a (alle behoben):

- **Review:** Fenstermeldungen konnten während eigener Operationen der Anbindung laufen; sie werden jetzt erst nach einem nicht beschäftigten Abgleich zugestellt. Nur durch Code-Review und die bestandenen Läufe indirekt abgesichert, keine gezielte Prüfung.
- **Review:** Ein Wiedereinstieg in einer späteren Übersichtssitzung behielt eine veraltete Scrollposition; jeder Einstieg beginnt jetzt am Boden.
- **Fehler aus P4** (Review, in der VM reproduziert): Auf der Karte ließ Super+Alt+Runter und danach Super+Alt+Hoch während des Übergangs einen internen Schalter „Karte ausstehend“ gesetzt; der nächste App-Raster-Einstieg zeigte dann die Karte statt des App-Rasters. Reproduziert mit einer programmatischen Regressionsprüfung (direkte `_shiftState`-Aufrufe; der Tastenweg selbst wurde nicht in der VM ausgelöst) im animierten `--overview`-Durchgang (vorher: Stufe 2, Karte sichtbar, App-Knopf gewählt), behoben in `overviewIntegration.ts` (Schalter wird zurückgesetzt, sobald der Übergang endet), danach bestanden.
- **Probe:** Der VM-Lauf betritt die Karte über die Fensteransicht und Super+Alt+Hoch; zweimal Super erreichte in diesem Lauf die zweite Stufe nicht. Ob ein zweites Super auf die zweite Stufe schaltet, entscheidet GNOMEs Overlay-Key-Handler (`overviewControls.js`, gelesen in 51.1; die VM läuft 51.0). Warum es in diesem Lauf scheiterte, ist nicht untersucht (vermutlich Timing); `--overview` deckt zweimal Super mit und ohne erzwungene Animationen ab.

Bekannte Instabilität: Ein `--map`-Lauf scheiterte bei Prüfung 3 `V still focused` im bestehenden 4/2/1-Aufbau (`_focusAndStep`, vor jeder Kartenbedienung); zwei Wiederholungen bestanden mit 156/156. Die Prüfung wurde nicht gelockert (siehe [Versuchs-README](../experiments/m2-integration/README.md)).

Grenzen: Kein echter Mausklick und kein Mausrad in der VM (nur Tastatur; ein manueller Test des Nutzers in der VM-Oberfläche zeigte eine funktionierende Karte, ohne strukturiertes Protokoll). Leertaste auf einer Kachel und die Auswahl einer verschwundenen Kachel sind nur im Code, nicht in der VM geprüft. Die Probe nutzt nur eine App; mehrere Apps je Kachel, Symbolreihenfolge und „+N“ sind nicht geprüft. Keine Hardware, Skalierung, hoher Kontrast; Bildschirmleser nicht geprüft (Bezeichnungen sind gesetzt). Keine Live-Vorschauen (P6), keine Übersetzungen.

Offen aus P5a (nicht erledigt): (a) Zwei Aufwärtsverschiebungen während des Übergangs (dreimal schnell Super oder zweimal Super+Alt+Hoch während des Übergangs) könnten laut Code-Review im App-Raster statt auf der Karte landen (nicht reproduziert; bereits vor P5a vorhanden); (b) den 4/2/1-Aufbau gegen die Fokus-Instabilität robust machen; (c) der ZIP-Hash ist nicht reproduzierbar (siehe Nachprüfung oben).

#### P5b – Ziehen und Umordnen

Status: **umgesetzt am 2026-12-06, in der Test-VM bestanden (Maus nur programmatisch).** Ganze Desktops lassen sich in der Karte umsortieren; Fenster und natives Workspace-Objekt bleiben erhalten, Modell und native Reihenfolge ändern sich erst beim Ablegen mit genau einem Aufruf der Anbindung (D03-A).

- **Maus:** Kachel greifen und ziehen (`St.DndStartGesture`, Grab über `Main.pushModal` wie GNOMEs `ui/dnd.js`); eine Einfügemarke zeigt das Ziel aus `resolveDrop`: im Stapel, unter der Basis (Q1), in einen anderen Stapel oder in eine Lücke als neuer Stapel (Q2). Loslassen über der Karte legt ab, außerhalb oder Escape bricht ab; Randscrollen beim Ziehen (nur innerhalb der Karte und bis zu einer Randbreite außerhalb). Die gezogene Kachel bleibt gedimmt an ihrem Platz.
- **Tastatur (Q6):** Strg halten und Pfeile bewegen die Marke (`nextDropPlace`, jeder Druck ändert die Anzeige außer am Kartenrand), Loslassen von Strg legt ab, Escape bricht ab und lässt die Karte offen. Strg zusammen mit Shift, Alt oder Super startet kein Greifen.
- **Abbruchregeln:** Jede Struktur- oder Fensteränderung, Neuzeichnen, Ausblenden der Karte (Übersicht schließt, App-Raster, Suche), Fokusverlust der gegriffenen Kachel und Deaktivieren brechen sicher ab; es wird nichts verschoben.
- Dateien: [`stackMapView.ts`](../src/gnome/stackMapView.ts), [`stackMapContent.ts`](../src/gnome/stackMapContent.ts), [`stackMapLayout.ts`](../src/map/stackMapLayout.ts) (`initialDropPlace`, `stepDropPlace`, `nextDropPlace`, `dropTargetForPlace`, `edgeScrollStep`, `markerRect`, `revealRect`), [`stylesheet.css`](../stylesheet.css).

Nachweis: Lokal `npm run check` grün (37 Geometrietests, darunter eine erschöpfende Eigenschaftsprüfung für `nextDropPlace`). In der Test-VM (GNOME Shell 51.0, headless 800×600, ein Paket, ZIP SHA-256 `07b916a0…`, 2026-12-06): neuer Modus `--reorder` 405/405 ([Ergebnis](m3-reorder-results.json)), `--map` 156/156, `--overview` 69/69, `--stacks` 81/81, normal 43/43, 4/2/1 57/57, Fehlstart 10/10 (Ergebnisdateien wie bei P5a verlinkt). `--reorder` prüft mit echten Tastenereignissen alle Zielarten per Strg+Pfeil, Abbruch per Escape, Strg+Return ohne Aktivierung, Strg+Shift ohne Greifen; nach jedem Schritt unveränderten Snapshot und native Reihenfolge, nach jedem Ablegen genau einen Aufruf von `moveWorkspace` bzw. `moveWorkspaceToNewColumn` mit dem angezeigten Ziel und null Aufrufe bei Abbruch; Ziehen über die Programmschnittstelle der Ansicht (`dragBegin/dragMotion/dragEnd`, derselbe Pfad wie echte Zeigerereignisse) mit Marke, Aktionsmodus, Modal-Zähler und Aufräumen; externe Fensteränderung, Ausblenden, App-Raster, Fokusverlust und Deaktivieren während des Greifens; Randscrollen. Die verlinkten Berichte enthalten inzwischen die Läufe der P5-Nacharbeit (ZIP `0129bbf5…`); die P5b-Berichte stehen in Commit `9f36865`.

Befunde während P5b:

- **Review:** Tastendrücke auf einem zweiten „bleibt“-Platz zeigten nichts; behoben mit `nextDropPlace`.
- **VM:** Direkt nach einem Neuzeichnen meldete die Karte über `width`/`height` ihre Wunschgröße (720 px) statt der zugeteilten Fläche (800 px); Treffer- und Randscrollprüfung nutzen jetzt `get_allocation_box()`.
- **Testumgebung:** Nach einer grafischen Gastsitzung scheiterte der 4/2/1-Aufbau fünfmal in Folge an `V still focused`, auch nach einem Gast-Neustart; der Aufbau wartet seitdem, bis der Fokus eine Sekunde stabil ist (`_focusSettled`), die Fokusprüfungen selbst sind unverändert. Im abschließenden Durchgang scheiterten trotzdem normal (Schritt `moveRight`) und `--stacks` (`V still focused`) einmal an Fokus-Timing beim Aufbau; beide bestanden in je zwei Wiederholungen, abgelegt sind die Wiederholungen. Ursache nicht weiter untersucht.

Grenzen: Ziehen mit einem echten Zeiger (Klick gegenüber Ziehen, Gestenerkennung, Zeigerform), Touch und echte Hardware sind in der VM nicht geprüft; ein unstrukturierter Handtest des Nutzers im VM-Fenster steht für diesen Stand aus. Nicht abgedeckt außerdem: Suche, Super+A und App-Knopf während des Greifens, der Ersatz-Abwurf, wenn das Loslassen von Strg die Karte nie erreicht, das Ergebnis `failed` bei einer Ausnahme der Anbindung und die Randscroll-Grenze „bis eine Randbreite außerhalb“ (nur Node-Test). Bekannte Grenze beim Umordnen per Tastatur: Mit Einrastfunktion (Sticky Keys) gilt ein eingerastetes Strg nur für einen Schritt (der nächste Tastendruck legt ab), ein gesperrtes Strg hält den Griff, bis Strg erneut gedrückt und losgelassen wird, und bei zwei gehaltenen Strg-Tasten legt bereits das Loslassen einer davon ab.

Offen aus P5b: (a) den Fensterfokus in den Aufbau-Hilfen der VM-Probe robust machen; (b) Messung auf echter Hardware (G2).

#### Handtest und Korrekturen vom 2026-12-06

Der Nutzer hat in der grafischen Test-VM Mausziehen und Ablegen, Tastatur-Umordnen
und erreichbare Kacheln beim Scrollen bestätigt (unstrukturierter Handtest,
keine Gesamt- oder Hardwareabnahme). Gemeldet wurden eine überlange vertikale
Einfügemarke, fehlender Kachelfokus nach der Suche und scheinbar nur einmal
wirksame Kürzel für „neu oben“ und „neue Spalte rechts“.

Korrekturen:

- Vertikale Einfügemarken reichen vom gemeinsamen Boden bis zur Höhe des
  größeren direkten Nachbarstapels (am äußeren Rand nur des einen Nachbarn),
  mindestens eine Kachelhöhe. Ein entfernter hoher Stapel vergrößert sie nicht.
  Maus und Tastatur verwenden dieselbe Geometrie; Node-Regression für 4/2/1/1.
- Bei der Rückkehr zur Karte nach der Suche wird die zuletzt fokussierte
  Desktop-ID wieder fokussiert; falls sie verschwunden ist, die aktive oder
  erste Kachel. Der Idle-Rücklauf wird beim Ausblenden und Rückbau abgebrochen.
  Fokuswiederherstellung nach Suche und Neuzeichnen verändert den manuell
  gewählten Scrollausschnitt nicht. Der `--map`-Lauf prüft Fokus und sofortige
  Pfeilbedienung ohne vorheriges Tab.
- Der `--stacks`-Lauf prüft beide eigenen Kürzel dreimal hintereinander ohne
  Nachfokussieren: jeder Aufruf erreicht die Anbindung mit demselben Fenster,
  dessen Fokus erhalten bleibt. Ein Hookverlust ist in diesem Szenario nicht
  reproduziert; die Kürzellogik bleibt unverändert. „Neu oben“ bleibt für das
  einzige Fenster auf der Spitze absichtlich wirkungslos. Rechts kann beim
  Verschieben eines Einzelstapels wegen der nativen Leerraum-Bereinigung
  optisch unverändert bleiben. Der vollständige manuelle Such-/App-Start-Ablauf
  ist damit nicht abgenommen.

Prüfung: `npm run check` bestanden (darunter 38 Geometrietests),
`git diff --check` sauber. In privaten Headless-Sitzungen der GNOME-51.0-Test-VM:
`--map` 159/159, `--overview` 69/69 und `--reorder` 405/405 mit dem endgültigen
Paket; `--stacks` 99/99 mit dem ersten Korrekturpaket (vor der abschließenden
Scrollkorrektur, identische Kürzel-/Anbindungsquellen). Lokale Berichte unter
`build/m3-feedback-map.json`, `build/m3-feedback-stacks.json`,
`build/overview-fixed.json`, `build/reorder-fixed.json` (nicht versioniert).
Der erste Kartenlauf bestand die neue Fokusprüfung, scheiterte aber an der
Scrollposition beim späteren Neuzeichnen (60 px Bodenabstand wurden zu 32 px).
Die Korrektur unterdrückt automatisches Enthüllen bei Fokuswiederherstellung;
der vollständige erneute Kartenlauf bestand. Der Fehlversuch bleibt unter
`build/m3-feedback-map-first.json` erhalten.

Das endgültige Paket ist im grafischen Testbenutzer installiert, ohne dessen
Sitzung zu beenden; zum Laden der geänderten ES-Module ist erneutes Ab-/Anmelden
im Gast nötig. Anschließend bestätigte der Nutzer im Chat: „funktioniert alles“.
Das ist ein erfolgreicher unstrukturierter manueller Nachtest der gemeldeten
Punkte, kein einzeln protokollierter Nachweis jedes Such-/App-Start-Schritts.
Hardware und G2 bleiben offen. Die G2-Vorbereitung steht in der
[Testanleitung](testing.md#m3-g2--hardwaretest-vorbereiten).

#### Hardware-Funktionsvorlauf: weiteres Nutzerfeedback

Der Nutzer berichtet nach dem Ausprobieren auf dem echten Rechner: Bedienung
ansonsten funktionierend und subjektiv performant. Das ist kein gemessener
G2-Nachweis; Renderer, Laufzeitversion und Messdaten sind hier nicht unabhängig
verifiziert. Der Suchfokus war entgegen dem ersten Nachtest **noch fehlerhaft**:
Nach Abbruch der Suche erscheint die Kachelumrandung kurz und verschwindet.
Die frühere Korrektur ist deshalb nicht als vollständige Behebung zu werten.

Ursachenprüfung: GNOMEs `SearchController.vfunc_unmap()` ruft nach der
Suchausblendung `reset()` auf und löscht den globalen Tastaturfokus. Die Karte
kann schon vorher wieder sichtbar und fokussiert sein. Gegen GNOME
[51.0](https://raw.githubusercontent.com/GNOME/gnome-shell/51.0/js/ui/searchController.js)
und [51.1](https://raw.githubusercontent.com/GNOME/gnome-shell/51.1/js/ui/searchController.js)
geprüft. Regression: Fokus muss nach vollständig ausgeblendeter Suchansicht
mit eingeschalteten Animationen erhalten bleiben, nicht nur beim Wiederanzeigen
der Karte. Vor Korrektur gezielt in der VM reproduziert: Kachelfokus und
Bühnenfokus nach der Suchanimation beide `null` (`build/m3-search-before.json`).
Nach Korrektur: `npm run check` bestanden; VM auf GNOME 51.0:
`--overview` 70/70 mit erzwungenen Animationen, `--map` 159/159 ohne Animationen
(`build/search-after.json`, `build/search-map.json`, lokale Berichte).
Der Adapter beobachtet das Ende des Such-Unmappings und stellt Fokus nur bei
weiter sichtbarer Karte, beendeter Suche und leerem Bühnenfokus erneut her;
Idle-Arbeit wird beim Ausblenden/Rückbau abgebrochen. Keine dauerhafte
Fokussperre und keine Änderung von GNOMEs Suchmethoden. Nach Bereitstellung
des Updates bestätigte der Nutzer im Chat erneut, dass alles funktioniert.
Damit ist der manuelle Hardware-Nachtest der gemeldeten Suchfokus-Korrektur
bestätigt (unstrukturierter Bericht, keine neue Messung oder Gesamt-Abnahme).
Die Testkonto-Installation erfolgt separat, ohne eine laufende Sitzung
automatisch zu beenden. G2-Leistungsmessungen bleiben offen.

Zusätzlicher Bedienbefund: Super+Strg+Shift+Links erzeugt keine Spalte links
von Stapel 1; dafür existiert bisher kein eigener Befehl. „Neu oben“ ist schon
vorhanden, bleibt beim einzigen Fenster auf der Stapelspitze aber absichtlich
ein No-op. Offene Produktentscheidung: neuer Erzeugungsbefehl nach links,
auch vor dem ersten Stapel? Die bestehende Schwerkraftregel und fehlende
Links-Aktion nicht ohne ausdrückliche Entscheidung ändern.

#### Nacharbeit P5: aktiv gegenüber Fokus (Q7) und Stapel links (Q8)

Status: **umgesetzt am 2026-12-07, in der Test-VM bestanden.**

- **Q7:** Jede Kachel hat einen 4-px-Rahmen, der nur beim aktiven Desktop in Akzentfarbe erscheint; dazu ein Balken unter der Nummer nur auf der aktiven Kachel. Der Tastaturfokus zeigt einen 3-px-Ring innen mit 2 px Abstand zum Rahmen und einen leicht aufgehellten Hintergrund. Weil St 51 nur einen Schatten je Regel auswertet und Innenschatten nur auf Widgets mit Rahmen oder nicht ganz transparentem Hintergrund zeichnet, liegt der Ring auf einer inneren Box mit kaum sichtbarem Hintergrund (Review-Befund, behoben). Nummer und Balken liegen oben links über der Kachel, die Symbole sind auf der ganzen Kachel zentriert; sie springen beim Wechsel des aktiven Desktops nicht. (Ein erster Entwurf zentrierte die Symbole nur im Platz unter der Nummer, ein zweiter legte die Ecke versehentlich mittig, weil Clutters BinLayout die Ausrichtung eines Kindes nur bei gesetztem Ausdehnen beachtet; beides in der VM gefunden und behoben.) Die aktive Kachel trägt „, current“ im zugänglichen Namen. Aufnahmen aus dem Lauf: [aktiv und fokussiert](images/m3-map-q7-active-focused.png), [aktiv und Fokus getrennt](images/m3-map-q7-active-and-focus.png).
- **Q8:** Neue Aktion `move-to-new-column-left` (Standard Super+Ctrl+Shift+Links): Fenster in einen neuen Stapel direkt links vom eigenen, auch vor den ersten Stapel (native Position 0); Fenster und Ansicht folgen. Wie bei „neue Spalte rechts“ bleibt die Anordnung sichtbar gleich, wenn das Fenster allein in einem Stapel mit nur einem Desktop liegt (GNOME entfernt den geleerten Desktop). Das Kürzel ist unter allen Standardwerten von GNOME 51.0 frei (170 Schemas im Gast geprüft).

Nachweis: Lokal `npm run check` grün (neuer Modelltest für `insertColumn` an Position 0). In der Test-VM (GNOME Shell 51.0, ein Paket, ZIP SHA-256 `0129bbf5…`, 2026-12-07) bestanden alle sieben Läufe: `--map` 180/180 (Balken nur auf der aktiven Kachel, Nummer oben links, Symbole senkrecht zentriert und gleich hoch aktiv/inaktiv, Fokusring mit Hintergrund und Innenschatten im aufgelösten Theme-Knoten, Namenszusatz), `--stacks` 137/137 (Stapel links aus der Mitte, vor den ersten Stapel, aus einem Ein-Desktop-Stapel, Fenster auf allen Desktops ohne Wirkung, Navigation, native Reihenfolge gleich Modell), `--reorder` 405/405, `--overview` 70/70, normal 43/43, 4/2/1 57/57, Fehlstart 10/10 ([Karte](m3-map-results.json), [Stapel](m3-stacks-results.json)). Probe-Korrektur: Q's Desktop wird vor der Aktivierung per Taste angesteuert, weil eine Aktivierung auf einem anderen Desktop mit `global.get_current_time()` am Fokusschutz scheiterte.

Grenzen: Aussehen nur über zwei Aufnahmen geprüft; hoher Kontrast, Bildschirmleser, Skalierung, echte Hardware sowie Fokus zusammen mit Hover/Drücken nicht geprüft. Vom Nutzer geänderte Kürzel werden nicht geprüft.

#### Gesamtumfang und Akzeptanz P5

Umfang: Kacheln ohne Live-Vorschau (Nummer, App-Symbole der Fenster). Auswahl per Klick/Enter, Tastaturnavigation in beiden Achsen, Scrollen des Ausschnitts, Ziehen ganzer Desktops mit Einfügemarke, Abbruch per Escape oder Ablegen außerhalb, Randscrollen, Umordnen per Tastatur (Vorschlag: gegriffene Kachel mit Pfeiltasten bewegen).

Akzeptanz: VM: 4/2/1 und ein hoher Stapel (Überlauf); aktiver Desktop oberhalb der Basis; externe Änderung während des Ziehens; Ziel verschwindet; Rückbau aus Karte, Suche und Sperrbildschirm. Fenster und native Workspaces bleiben erhalten.

**G2 – erste Hardwaremessung:** dieselben Abläufe auf echter Grafik gegen GNOMEs Normalübersicht derselben Sitzung (Bildzeiten, Eingabeverzögerung, Speicher nach wiederholten Zyklen). Ruckelt bereits diese Fassung, Umsortieren vereinfachen oder auf D03-B zurückfallen, bevor Vorschauen hinzukommen.

### P6 – Live-Vorschauen (M3.3/M3.5) · **Gate G3**

Umfang: Fensterinhalte als Clutter-Clones nach dem Muster von GNOMEs Workspace-Vorschauen; nur sichtbare und benachbarte Kacheln; während des Ziehens nur die gegriffene Kachel bewegen.

Akzeptanz: Messung wie G2 mit vielen Fenstern, Skalierungswechsel und wiederholten Zyklen.

**G3:** Kosten nur durch Vorschauen verursacht → Vorschauen vereinfachen (z. B. statische Momentaufnahme beim Öffnen, kleinere Auflösung), Ziehen bleibt. Keine erfundene FPS-Schwelle; Ausreißer, Fokusverlust oder wachsender Speicher sind die Gründe.

### P7 – Gerichtete Tastaturanimation (M3.8, D08) · separat

Zuerst ein isolierter Versuch, ob GNOMEs Workspace-Animation pro Wechsel die Richtung sicher ergänzen lässt, ohne die Layoutumschaltung shellweit zu ändern. Kein tragfähiger Weg → GNOMEs Übergang bleibt, Ergebnis dokumentiert. Kein Blocker für P1–P6.

### P8 – Optionaler 2D-Gestenmodus (M3.7, D02) · separat

Standardmäßig aus. Nur auf physischem Touchpad entwickel- und abnehmbar. Erst nach P4, weil der Modus die Gestenübergabe an die Übersicht nicht stören darf. Darf aus dem ersten Release herausfallen.

### P9 – Härtung und Alltag (M3.4–M3.6, D04)

**Ergänzter Abnahmepunkt aus dem Handtest:** Aktiven Desktop (wo die Sitzung
steht) und Tastaturfokus (welche Kachel Enter/Strg+Pfeile bedient) klar visuell
unterscheidbar machen. Die positiv bewertete Umrandung erhalten; konkrete
Gestaltung vor Umsetzung abstimmen. Beide Zustände müssen auch gleichzeitig,
bei hohem Kontrast und ohne ausschließliche Farbcodierung unterscheidbar sein.

Zweiter Monitor mit beiden GNOME-Einstellungen („Workspaces nur auf dem Hauptbildschirm“ an/aus); Skalierung; Bildschirmleser und Tastaturfokus; reduzierte Animationen; Konflikte mit anderen Übersichts-/Kürzel-Extensions; Benutzeranleitung; Alltagstest mit mehreren VS-Code- und Agentenfenstern; Feedback einarbeiten.

## Testumgebung

| Nachweis | Umgebung |
|---|---|
| Modell, Geometrie | lokal, `npm run check` |
| Lifecycle, Adapter, Anbindung | vorhandene KVM-VM, Headless-Wayland, ein virtueller Monitor ([Testanleitung](testing.md)) |
| Leistung (G2/G3), Touchpad (P8), echter Zweitmonitor | separates Testbenutzerkonto auf einem Rechner mit echter Grafik und Touchpad (Q3, entschieden 2026-12-03); die Arbeitssitzung wird nicht verwendet. Einrichtung und Ablauf vor G2 in der [Testanleitung](testing.md) dokumentieren. |

Die VM liefert Software-Rendering und keine echten Touchpad-Ereignisse. Ihre Ergebnisse dürfen nicht als Leistungs- oder Gestenabnahme berichtet werden.

## Entscheidungen und offene Punkte

| ID | Frage | Stand | Betrifft |
|---|---|---|---|
| Q1 | Darf ein Desktop beim Umsortieren unter die bisherige Basis gelegt werden? | **Entschieden 2026-12-03: ja.** Er wird neue Basis; [0004](decisions/0004-m2-stacks-with-gravity.md) strich nur das Neuanlegen unter der Basis. | P1, P5 |
| Q2 | Erzeugt Ablegen in einer Lücke zwischen Stapeln bzw. rechts außen einen neuen Stapel? | **Entschieden 2026-12-03: ja.** | P1, P5 |
| Q3 | Wo laufen Hardware-, Touchpad- und Zweitmonitortests? | **Entschieden 2026-12-03:** separates Testbenutzerkonto auf echter Hardware, nie die Arbeitssitzung. | G2, G3, P8, P9 |
| Q4 | Was zeigt zweimaliges Drücken von Super (nativ: App-Raster)? | **Entschieden 2026-12-03: Stapelkarte**, als Tastatur-Gegenstück zur zweiten Hoch-Geste. Super+A und App-Knopf bleiben App-Raster. Eigener Abnahmefall in P4. | P4 |
| Q5 | Standardkürzel für D07. | **Super+Ctrl+Shift+Hoch** (`move-to-new-workspace-top`), analog zu „neue Spalte rechts“; am 2026-12-03 auf GNOME 51.0 und 51.1 als frei geprüft, änderbar. | P2 |
| Q6 | Wie wird eine Kachel per Tastatur umsortiert? | **Entschieden 2026-12-05: Strg halten.** Strg+Pfeil greift die fokussierte Kachel und bewegt eine Einfügemarke wie beim Ziehen; Loslassen von Strg legt ab, Escape bricht ab. Eine einzige native Änderung beim Ablegen (D03-A). Verworfen: eigener Greif-Modus (zusätzlicher Zustand), sofortiges Verschieben je Tastendruck (weicht von D03-A ab, kein Abbruch), nur Maus in P5b (Barrierefreiheitslücke). | P5b |
| Q7 | Wie unterscheiden sich aktiver Desktop und Tastaturfokus in der Karte? | **Entschieden 2026-12-07:** Aktiv = Akzentrahmen außen (dicker als bisher) plus kleiner Balken unter der Nummer; Fokus = heller Ring innen mit Abstand zum Rahmen (GNOMEs Fokusring, ebenfalls dicker) und leicht aufgehellter Hintergrund; beides gleichzeitig möglich. Unterscheidbar über Lage, Stärke und Form, nicht nur über Farbe; die aktive Kachel trägt zusätzlich „current“ im zugänglichen Namen. | P5-Nacharbeit |
| Q8 | Soll es „neuer Stapel links“ geben? | **Entschieden 2026-12-07: ja.** Eigene belegbare Aktion analog zu „neue Spalte rechts“: fokussiertes Fenster in einen neuen Stapel direkt links vom eigenen Stapel, auch vor dem ersten Stapel (native Position 0, wie GNOMEs eigenes Ablegen vor die erste Miniatur); folgen. Vorschlag Standardkürzel Super+Ctrl+Shift+Links, vor Festlegung auf GNOME 51.0 als frei zu prüfen. | P5-Nacharbeit |

## Branch und Reihenfolge

1. [Entscheidung 0006](decisions/0006-m3-stack-map-architecture.md) (Architektur M3, einschließlich Q1, Q2 und Q4) ist geschrieben; Q5 ist geprüft.
2. Feature-Branch `3-feature/m3-stack-map` ist angelegt (vom M2-Stand `eda170a`, da M2 noch nicht in `development` ist).
3. P1 → P2 → P3 (P3 parallel möglich) → P4/G1 → P5/G2 → P6/G3 → P9. P7 und P8 laufen getrennt und blockieren das erste Release nicht.

**Stopkriterien:** G1–G3 wie oben. Ohne echte Hardware keine Leistungs- oder Gestenaussage. Keine Kompatibilitätszusage über GNOME 51/Wayland und die geprüften Monitorkombinationen hinaus.

**Abschlusskriterium M3 (erster Lieferumfang):** P1–P6 und P9 abgenommen, Abnahmeprotokoll `docs/m3-acceptance.md` mit tatsächlichen Läufen; P7/P8 entweder abgenommen oder ausdrücklich als nicht enthalten dokumentiert.
