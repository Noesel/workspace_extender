# 0002 – GNOMEs native dynamische Workspaces beibehalten

Status: **angenommen** (Nutzerentscheidung vom 2026-11-28, Messung im Test-VM-Gast bestanden)

Datum: 2026-11-28

Tasks: M2.1–M2.4, M2.7; Grundlage für M3.1/M3.7

## Kontext

GNOME 51 verwaltet Workspaces als eine lineare native Liste. Im dynamischen Modus (Standard) hält GNOME genau einen leeren Workspace am Ende bereit und entfernt leere, nicht aktive Workspaces selbst. [M0](../m0-feasibility.md) hat gezeigt, dass das mit dauerhaft vorgehaltenen leeren Workspaces pro Spalte kollidiert. Bisher standen deshalb ein statischer nativer Modus mit eigener Dynamik (Extension verändert eine Desktop-Einstellung) und das Übernehmen der nativen Bereinigung zur Wahl.

Der Nutzer hat eine Lösung an der Wurzel verlangt: beste Linux-Usability, kein Workaround und Passung zu den bestehenden Möglichkeiten von GNOME.

## Entscheidung

Die Extension arbeitet **mit** GNOMEs nativer Dynamik und ändert keine Desktop-Einstellung:

- Spalten existieren im Modell. Native Workspaces gibt es nur dort, wo Fenster sind oder der Nutzer gerade arbeitet.
- Jede Spalte endet mit genau einem leeren Platz; seit [Entscheidung 0004](0004-m2-stacks-with-gravity.md) liegt er oben auf dem Stapel. Ist ihr letzter nativer Workspace belegt, ist dieser Platz **virtuell**: Beim Hineinwechseln erzeugt die Extension in einem synchronen Schritt einen nativen Workspace, sortiert ihn an die Spaltenposition und aktiviert ihn. Ist der letzte native Workspace leer, ist er selbst der Platz.
- Rechts von der letzten Spalte liegt der **Neue-Spalte-Platz**: GNOMEs leerer End-Workspace. Horizontal wird er wie eine leere rechteste Spalte erreicht; Richtungsnavigation erzeugt dabei nichts, weil GNOME diesen Workspace selbst bereithält. Erst ein dort abgelegtes Fenster macht ihn zu einer neuen Spalte; GNOME legt dann einen neuen End-Workspace an. (Nutzerentscheidung 2026-11-28: „wie GNOME“.)
- Leere, reservierte Spalten bleiben als **logische Spalte** ohne nativen Workspace bestehen.
- Leere Workspaces entfernt ausschließlich GNOME. Die Extension entfernt selbst keine Workspaces und gleicht Entfernungen über native Signale ab.
- Ob ein Workspace leer ist, entscheidet GNOMEs eigene Regel.
- Die native Reihenfolge hält die Extension über `reorder_workspace()` spaltenweise passend.

## Messnachweis

[Native-Dynamics-Probe](../../experiments/m2-native-dynamics/README.md), ausgeführt am 2026-11-28 im Test-VM-Gast (Fedora 45, GNOME Shell/Mutter 51.0, GJS 1.90.0) in einer isolierten Headless-Wayland-Sitzung mit Software-Rendering. Ergebnis: [m2-native-dynamics-results.json](../m2-native-dynamics-results.json), `passed: true`, Quellhashes im Bericht.

| Beobachtung | Ergebnis |
| --- | --- |
| Leerer mittlerer Workspace, synchron erzeugt und aktiviert | bleibt erhalten, solange er aktiv ist (3 s beobachtet) |
| Diesen Workspace verlassen | GNOME entfernt ihn nach ca. 15 ms |
| Leerer mittlerer Workspace, erzeugt, aber nicht aktiviert | GNOME entfernt ihn sofort |
| Zusätzlicher leerer Workspace am Ende | GNOME entfernt den überzähligen sofort; genau ein leerer Workspace am Ende bleibt |
| Belegter Workspace nach `reorder_workspace()` | Position bleibt stabil |
| Nur ein Fenster „auf allen Workspaces“ | zählt als leer, GNOME entfernt ihn |
| Nur ein minimiertes Fenster | zählt als belegt |
| Nur ein transienter, nicht modaler Dialog | zählt als belegt; Mutter verschiebt Dialog und Elternfenster gemeinsam |
| Erzeugen + Umsortieren + Aktivieren, 30 Runden | Median 4,2 ms, Maximum 8,3 ms; erste Einzelmessungen einer Sitzung bis 16,6 ms |
| Entfernen nach Verlassen, 30 Runden | 30/30 entfernt, Median 13 ms, Maximum 39 ms |

## Folgen

- Keine Einstellungsänderung, kein Besitz- oder Wiederherstellungskonzept, keine Wirkung auf GNOME oder andere Extensions. Deaktivieren und Bildschirmsperre benötigen kein Rücksetzen.
- Entfallen: eigene Bereinigungslogik und Zeitpunktregel (E3), eigene Leerstandsdefinition (E5), die Einstellungsfrage aus E7.
- Geändert: Die Reserve unten und leere reservierte Spalten sind nicht mehr als native Workspaces sichtbar, etwa in der Übersicht, solange sie nicht betreten werden.
- Ziele müssen im selben synchronen Schritt aktiviert oder belegt werden, in dem sie entstehen. Für Fensterverschiebungen gilt: erzeugen, Fenster verschieben, aktivieren.
- **Risiko für M3-Gesten:** Ein während einer Geste benötigtes, noch nicht aktives leeres Ziel entfernt GNOME sofort. Die Lösung, etwa ein Platzhalter während der Geste und das Erzeugen bei Abschluss, ist vor M3.1/M3.7 zu klären. `keepWorkspaceAlive()` ist keine stabile Schnittstelle und nicht angenommen.
- Wer GNOME bewusst auf eine feste Workspace-Anzahl gestellt hat, bekommt kein automatisches Aufräumen. Leere Workspaces bleiben dann wie bei GNOME selbst bestehen.

## Verworfene Alternativen

- **Statischer nativer Modus mit eigener Dynamik:** Die Extension müsste eine Nutzereinstellung übernehmen und wiederherstellen. Das ergibt Wechselwirkungen mit Sperrbildschirm, Deaktivierung und anderen Extensions und dupliziert GNOME-Logik.
- **Statischen Modus voraussetzen:** Der Nutzer müsste GNOME umstellen, und die eigene Bereinigungslogik würde trotzdem dupliziert.
- **Private Tracker-Manipulation oder Monkey-Patch:** versionsfragil, nicht dokumentiert.

## Grenzen der Messung

Headless mit Software-Rendering und deaktivierten Animationen, ein virtueller Monitor. Nicht gemessen: echte Hardware-Rendering-Zeiten, Animationen, mehrere Monitore (`workspaces-only-on-primary`), andere Extensions. Die GNOME-Quellcodeprüfung des Trackers wurde nicht erneut durchgeführt, weil der Quellabruf in dieser Arbeitsumgebung blockiert war. Die Aussagen beruhen auf dem beobachteten Verhalten.

## Offen

- Einfügeposition einer neuen Spalte zwischen bestehenden Spalten (E1). Am rechten Rand ist sie durch den Neue-Spalte-Platz entschieden.
- Zuordnung extern erzeugter Workspaces (E6).
