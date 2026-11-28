# 0005 – Keine reservierten Stapel in M2; E6 entschieden

Status: **angenommen** (Nutzerentscheidungen vom 2026-11-29)

Datum: 2026-11-29

Tasks: M2.1, M2.3, M2.4, M2.7; Wiedervorlage in M4

## Reservierte Stapel: für M2 gestrichen

**Kontext:** E2 sah vor, Stapel einzeln dauerhaft zu reservieren: Sie sollten auch leer bestehen bleiben und nach der Anmeldung wieder da sein. Nach [Entscheidung 0002](0002-m2-native-dynamic-workspaces.md) arbeitet die Extension mit GNOMEs nativer Dynamik, und GNOME kennt keine dauerhaft leeren Workspaces. Ein reservierter leerer Stapel wäre zwar technisch nur logisch, also ohne nativen Workspace. Er widerspricht aber dem GNOME-Prinzip und bräuchte eigene Einstellung, Persistenz über Neustarts und Abgleich beim Umsortieren.

**Entscheidung:**
- In M2 gibt es keine vom Nutzer reservierten Stapel und keine Einstellung dafür.
- Ein Stapel existiert, solange er Fenster hat.
- Der letzte verbleibende Stapel bleibt immer erhalten. Die Erstübernahme ist damit unkritisch, und die offene Frage zur Reservierung der ersten Spalte entfällt.
- **Wiedervorlage in M4:** Stapel mit Programmzuordnung brauchen einen festen Platz. Ob sie leer bestehen bleiben, wird dort entschieden.

**Folgen im Code:** Das Modell behält seinen getesteten Schutzwert (`reserved`) als Grundlage für den in M2 geforderten modellseitigen Schutz programmgebundener Spalten (M4-Vorbereitung). Die GNOME-Anbindung setzt ihn in M2 immer auf `false`. Es gibt keine Einstellung und kein Kürzel dafür.

## E6: extern entstandene Workspaces

**Entscheidung:** Ein Workspace, der nicht durch die Extension entsteht, etwa durch Ziehen eines Fensters in der Übersicht oder durch eine andere Extension, kommt in den Stapel seines Vorgängers in GNOMEs Liste, direkt darüber. Nichts wird verschoben.

Ausnahme: Ein neuer leerer Workspace ganz am Ende ist GNOMEs End-Workspace und damit der Neue-Spalte-Platz. Diese Regel war vorläufig umgesetzt und ist jetzt bestätigt. Entfernte oder umsortierte Workspaces werden weiterhin über ihre Identität abgeglichen.
