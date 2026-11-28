# Mitwirkung und Entwicklungsworkflow

Die [Arbeitsregeln](AGENTS.md), [Projektvision](PROJECT_VISION.md) und der [Implementierungsplan](IMPLEMENTATION_PLAN.md) sind die Grundlage jeder Änderung. Bestehende deutsche Projektdokumentation wird auf Deutsch fortgeführt.

## Eine Änderung vorbereiten

1. Working Tree und vorhandene Branches mit `git status --short` und `git branch --list` prüfen. Bestehende Änderungen erhalten.
2. Milestone, Task-ID, Umfang und beobachtbare Akzeptanzkriterien festhalten. Spätere Milestones nicht nebenbei implementieren.
3. Relevante Dokumentation und Tests lesen. GNOME-APIs gegen die tatsächliche Zielversion prüfen und Quellen für wesentliche Annahmen festhalten.
4. Offene Entscheidungen mit Auswirkungen auf Verhalten, Architektur, Abhängigkeiten, Lizenz oder Kompatibilität vor der Umsetzung abstimmen. Gewöhnliche reversible Implementierungsdetails innerhalb des vereinbarten Umfangs selbst entscheiden.

## Branches und Freigaben

Änderungen werden nach Feature organisiert. Einen passenden bestehenden Feature-Branch weiterverwenden. Neue Feature-Branches erhalten das Schema `<ticketnummer>-feature/<kurzbeschreibung>`; die Ticketnummer muss tatsächlich zugewiesen sein. Keine Nummer erfinden und nicht automatisch pro Work Package einen Branch anlegen.

Der Integration-Branch heißt `development`. Seine Existenz vor der Verwendung prüfen. Die Dokumentation allein autorisiert weder seine Anlage noch einen Merge. Commit, Push und Merge erfolgen ausschließlich auf ausdrückliche Anweisung des Nutzers. Dasselbe gilt für Veröffentlichung, Releases und Änderungen an Remotes. Ein Repository ohne ersten Commit erlaubt noch keinen normalen frischen Checkout; diesen Zustand vor einer entsprechenden Prüfung berücksichtigen.

## Implementierung und Review

Änderungen klein und zusammenhängend halten. Tests und Dokumentation zusammen mit dem Verhalten ändern. Vor einem Review folgende Punkte prüfen:

- Umfang entspricht Task und vereinbarten Entscheidungen; keine unbeabsichtigten Änderungen an fremder Arbeit.
- Zustandsbesitz, Fehlerbehandlung und Freigabe eigener Ressourcen sind nachvollziehbar. GNOME-Abhängigkeiten sind eng begrenzt.
- Tests decken tatsächlich eingeführtes Verhalten, Grenzen und Fehler ab; Fehler liefern einen Fehlerstatus. Ein Mock-Ergebnis wird nicht als GNOME-Kompatibilitätsnachweis gewertet.
- Relevante lokale Prüfungen und Artefaktprüfung sind ausgeführt; echte GNOME-Tests erfolgen in der separaten VM. Ausstehende Prüfungen und ihre Gründe sind genannt.
- Dokumentation und Beispiele stimmen mit dem implementierten Stand überein. Keine Zugangsdaten, privaten Sitzungsdaten oder ungeprüften fremden Code übernehmen.
- Abschließend Diff und Working Tree prüfen. Bei neuen, noch unversionierten Dateien auch deren Inhalt prüfen; `git diff` allein zeigt sie nicht.

Für lokale Änderungen die festgeschriebenen Werkzeuge mit `npm ci --ignore-scripts` installieren und `npm run check` ausführen. Das umfasst Type-Checking, Pakettests, M0-Launcher-Regressionen, Build und Prüfung des installierbaren ZIPs. Die Befehle sind für spätere CI-Aufrufe geeignet; es ist noch kein CI-Anbieter konfiguriert. Einzelbefehle und tatsächlich erhobene Nachweise stehen in der [Testanleitung](docs/testing.md).

`src/` enthält ausschließlich den TypeScript-Extension-Code und seine Typimporte. GNOME-/Node-Typen nicht unbemerkt vermischen. Der Compiler prüft mit `strict` und ohne `skipLibCheck`; Fehler nicht durch `any`, abgeschaltete Prüfungen oder unterdrückte Meldungen umgehen. Neue Entwicklungsabhängigkeiten nur bei konkretem Bedarf nach Herkunfts-/Lizenzprüfung hinzufügen. Exakte direkte Versionen und die transitive Auflösung im Lockfile gemeinsam pflegen.

Die minimale Extension besitzt noch keine eigenen Laufzeitressourcen. Deshalb enthalten die lokalen Tests keine künstlichen Signalhandler oder eine vorgezogene Workspace-Verwaltung. Sobald Verhalten oder Ressourcen hinzukommen, sind ihre Fehler- und Cleanup-Pfade mit Tests einzuführen. Erfolgreiche Pakettests oder Syntaxprüfungen belegen kein Laden in GNOME; die echte VM-Prüfung bleibt erforderlich.

## Entscheidungen dokumentieren

Architekturentscheidungen liegen unter `docs/decisions/` mit fortlaufender Nummer. Sie nennen Status, betroffene Tasks, Kontext, Alternativen, Begründung, Abhängigkeiten samt Herkunft/Lizenz, Wartungsfolgen und Quellen. Die drei Zustände unterscheiden:

- **Vorgeschlagen:** noch nicht als Implementierungsgrundlage angenommen.
- **Angenommen:** ausdrückliche Zustimmung mit Datum und Verweis auf die Entscheidung festhalten.
- **Verifiziert:** konkrete Tests und Umgebung belegen die betreffenden Aussagen. Zustimmung allein ist kein Testnachweis.

Ein angenommener Entwurf kann noch offene technische Nachweise haben; diese separat aufführen. Ersetzte Entscheidungen mit Verweis auf die Nachfolge erhalten. Änderungen am Produktumfang bedürfen einer gesonderten Abstimmung.

## Abschluss einer Änderung

Task-ID und Status, Ergebnis, tatsächlich ausgeführte Tests, offene Pflichtprüfungen, Risiken und nächsten Schritt berichten. Im Plan nur nachweislich vollständige Work Packages abhaken. Ein vollständiger M1-Abschluss setzt unter anderem frischen Checkout, Paketprüfung und reale VM-Lifecycle-Tests einschließlich Fehlerbereinigung und Deinstallation voraus.
