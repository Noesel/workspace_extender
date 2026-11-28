# 0004 – Spalten als Stapel mit Schwerkraft

Status: **angenommen** (Nutzerentscheidung vom 2026-11-28 nach dem ersten Ausprobieren in der Test-VM)

Datum: 2026-11-28

Tasks: M2.1, M2.4, M2.5; Grundlage für M3.3, M3.7, M3.8, M3.9

## Kontext

Bisher hingen die Spalten von oben nach unten: Der erste Workspace war oben, der leere Platz entstand unten. Nach dem Ausprobieren wünschte der Nutzer echte Stapel: „literally stapeln … Schwerkraft“.

## Entscheidung

- Jede Spalte ist ein **Stapel auf einem gemeinsamen Boden**. Der erste Workspace (Index 0 im Modell) ist die **Basis** ganz unten, weitere liegen darüber.
- **Hoch** geht im Stapel nach oben. Über einem belegten obersten Workspace liegt der virtuelle leere Platz, beim Hineinwechseln entsteht dort just-in-time ein Workspace ([Entscheidung 0002](0002-m2-native-dynamic-workspaces.md)). **Runter** geht zur Basis; am Boden ist der Rand.
- **Schwerkraft:** Wird ein Workspace im Stapel leer, entfernt GNOME ihn nach dem Verlassen, und alles darüber rutscht nach unten. Das ist GNOMEs bestehende Bereinigung, keine eigene Logik.
- **Gleiche Höhe zählt vom Boden** (`sameRowClamped`, `sameRowStrict`): Die Stapel stehen auf demselben Boden.
- **Erster Besuch und entfernter Merker (E4)** führen zur Basis, also dem bisher „obersten“ ersten Workspace in der neuen Richtung.
- **Gestrichen:** gezieltes Einfügen unter die Basis. Die bisherige Anforderung „nach oben erweiterbar“ ist mit Stapeln das normale Wachsen.
- Die Erstübernahme behält die native Reihenfolge: Der erste native Workspace wird die Basis.

## Folgen

- Technisch ändert sich nur die Richtung der vertikalen Navigation im Modell. Anbindung, native Reihenfolge und Bereinigung bleiben gleich. Modell- und Integrationstests sind angepasst; der Integrationstest im Test-VM-Gast besteht ([Ergebnis](../m2-integration-results.json)).
- Wie es aussieht, bestimmt weiterhin GNOME: Der Wechsel gleitet seitlich, die Übersicht und die Workspace-Punkte oben links sind linear. Eine passende Darstellung ist in M3 eingeplant: Übersicht (M3.3), Gesten (M3.7), vertikale Übergänge (M3.8) und eine 2D-Anzeige in der oberen Leiste (M3.9).
- In den M2-Dokumenten, die vor dieser Entscheidung entstanden sind, meint „unten/Ende der Spalte“ jetzt die Oberseite des Stapels und „oberster Workspace“ die Basis, soweit dort nicht schon angepasst.
