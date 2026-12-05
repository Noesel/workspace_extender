# 0006 – Architektur der M3-Stapelkarte

Status: **angenommen** (Planungsrichtung D01–D08 und Detailentscheidungen Q1, Q2, Q4 vom 2026-12-03; Architekturvorschlag aus dem [M3-Plan](../m3-plan.md))

Datum: 2026-12-03

Tasks: M3.2, M3.3, M3.9; Grundlage für M3.5–M3.8

## Kontext

M3 bringt eine 2D-Stapelkarte in die zweite Stufe von GNOMEs Übersicht ([Planentscheidungen](../planentscheidungen.md) D01–D08). Der [Integrationsversuch](../m3-overview-feasibility.md) zeigt, dass eine eigene Inhaltskomponente dort eingesetzt und wieder sauber zurückgebaut werden kann. Er zeigt auch, dass das nur über private Shell-Stellen geht. Die Karte darf deshalb den M2-Kern nicht mitreißen, wenn sie ausfällt, und die eigentliche Logik muss ohne Shell prüfbar bleiben.

## Entscheidung

Vier Schichten, Abhängigkeiten nur von oben nach unten:

1. **Modell** ([`src/workspaceModel.ts`](../../src/workspaceModel.ts)): IDs, Stapel, Reihenfolge. Neu: einzelne Desktops verschieben und das Ziel für „neuer Desktop oben“ berechnen.
2. **Kartengeometrie** ([`src/map/stackMapLayout.ts`](../../src/map/stackMapLayout.ts)): reine Funktionen für Kachelpositionen auf gemeinsamem Boden, Scroll-Grenzen, Ablageziel mit Einfügemarke und Tastaturnachbarn. Keine St-/Clutter-Objekte.
3. **GNOME-Anbindung** ([`src/gnome/workspaceBinding.ts`](../../src/gnome/workspaceBinding.ts)): einziger Besitzer nativer Workspace-Operationen. Führt Aktionen nach ID aus und prüft sie unmittelbar davor gegen den aktuellen Abgleich.
4. **Shell-UI** (Übersichtsadapter, Karte, Panel-Anzeige): liest nur Snapshots, sendet nur Aktionen und hält keine eigene Workspace-Liste. Private Shell-Zugriffe bleiben im jeweiligen Adapter.

Fachliche Regeln, die das Modell umsetzt:

- **Ganze Desktops verschieben (D03):** Der native Workspace bleibt dasselbe Objekt mit denselben Fenstern; nur Stapelzuordnung und native Reihenfolge ändern sich. Keine Fenstermigration.
- **Unter die Basis (Q1):** Ein vorhandener Desktop darf an Position 0 abgelegt werden und wird neue Basis. [0004](0004-m2-stacks-with-gravity.md) strich nur das *Neuanlegen* unter der Basis; diese Regel bleibt.
- **Neuer Stapel per Ablegen (Q2):** Ablegen in einer Lücke zwischen Stapeln oder außen erzeugt einen neuen Stapel mit genau diesem Desktop. Es entsteht kein nativer Workspace. War der Desktop allein in seinem Stapel, wird der Stapel selbst verschoben und behält seine ID.
- **Leer gewordener Quellstapel:** entfällt wie bei einer GNOME-Entfernung ([0005](0005-m2-no-reserved-stacks-e6.md)).
- **Neuer Desktop oben (D07):** Ziel ist der Platz über dem obersten Desktop des Fensterstapels. Ist der oberste Desktop leer, wird er verwendet statt einen weiteren anzulegen. Liegt das Fenster allein auf dem obersten Desktop, bleibt es am Ort. Unbekannte Belegung erzeugt nichts.
- **Zweimal Super (Q4):** zeigt die Karte wie die zweite Hoch-Geste; Super+A und der App-Knopf zeigen das App-Raster. Umgesetzt in P4: Karten-Einstiege laufen über GNOMEs `gestureBegin/gestureEnd` und `_shiftState`, alle App-Einstiege setzen den App-Knopf.
- **App-Knopf hinter der Karte (Gate G1, Variante A, Nutzerentscheidung vom 2026-12-04):** Der App-Knopf bleibt hinter der Karte gedrückt, wie GNOME ihn für die zweite Stufe setzt. Der Adapter korrigiert keinen Zustand von GNOMEs Übersicht. Aus der Karte wirken App-Knopf, Super+A und Escape daher wie GNOMEs Umschalter und führen zur Fensteransicht; ins App-Raster geht es mit einem zweiten Druck. Verworfen wurde, den Knopf still zurückzusetzen (ein Schritt ins App-Raster). Das funktionierte nur nach GNOMEs Signalausgabe und hing von deren Reihenfolge ab.

Fehlergrenze: Fällt Übersichtsadapter, Karte oder Panel aus, wird nur diese UI zurückgebaut. Navigation und Kürzel aus M2 bleiben nutzbar.

## Verworfene Alternativen

- **Eigene Workspace-Liste in der Karte:** doppelter Zustand, der bei externen GNOME-Änderungen auseinanderläuft.
- **Fenster in einen Ersatz-Workspace umziehen statt Workspace verschieben:** verliert Fensterreihenfolge und erzeugt kurzzeitig leere Workspaces, die GNOME entfernt.
- **Geometrie direkt in der St-Ansicht:** nur in einer laufenden Shell testbar.

## Folgen

- Die Kartengeometrie ist seit P5a im Paket (`map/stackMapLayout.js`, Laufzeit-Import der Karten-Ansicht); bis P4 war sie nur Teil der lokalen Tests.
- Die Änderungsbenachrichtigung für die UI gehört zur Anbindung (`subscribe`, P2).
- Einzelne Workspaces zwischen Stapeln zu verschieben, ist seit P2 in der Test-VM auf GNOME 51.0 nachgewiesen ([Ergebnis](../m3-stacks-results.json)); das native Workspace-Objekt bleibt dabei dasselbe.
