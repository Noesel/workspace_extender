# Implementation Plan – Dynamische GNOME-Workspaces

Status: M0 und M1 abgeschlossen, M2 auf dem Feature-Branch abgenommen; M3 in Umsetzung auf `3-feature/m3-stack-map` (P1–P5 umgesetzt, P6–P9 und Gate G2 offen, siehe [M3-Plan](docs/m3-plan.md)). M4–M7 sind offen. [Planentscheidungen D01–D14](docs/planentscheidungen.md) am 2026-12-03 jeweils mit Option A als Planungsrichtung bestätigt; keine Umsetzungsfreigabe.

Grundlage: [PROJECT_VISION.md](PROJECT_VISION.md). Die Vision definiert das gewünschte Produkt; dieser Plan beschreibt eine vorgeschlagene Reihenfolge überprüfbarer Work Packages. Er übernimmt ausdrücklich abgestimmte Entscheidungen, legt aber keine weiteren Technologien, Termine, Versionen oder konkrete M2-Architektur fest. Die Arbeitsregeln für Coding-Agenten stehen in [AGENTS.md](AGENTS.md).

## Vorgehen

- Milestones in kleine, einzeln überprüfbare Schritte aufteilen. Jeder Schritt erhält eine stabile ID.
- Abhängigkeiten beachten. Unabhängige Schritte dürfen parallel bearbeitet werden, wenn sie sich nicht gegenseitig blockieren.
- Vor der Umsetzung eines Schritts Ziel, Umfang, Akzeptanzkriterien und Testbedarf konkretisieren.
- Tests, Dokumentation und Wartbarkeit gehören zu jedem Schritt, nicht nur zum letzten Milestone.
- Nur nachweislich abgeschlossene Schritte abhaken. Blockierte Schritte mit Grund und nächstem möglichen Schritt kennzeichnen.
- Offene Produkt- oder Architekturentscheidungen begründet zur Abstimmung vorlegen; keine Annahme stillschweigend zur Anforderung machen.

## Milestone M0 – Anforderungen und technische Machbarkeit

**Ziel:** Die gewünschte Workspace-Struktur ist fachlich ausreichend konkretisiert und auf der initialen GNOME-Zielumgebung technisch validiert.

- [x] M0.1 – Zielumgebung und tatsächlich installierte GNOME-Version ermitteln.
- [x] M0.2 – Kernabläufe beschreiben: dynamische horizontale Arbeitsbereiche, unabhängig erweiterbare vertikale Workspaces, Navigation und Fensterverschiebung.
- [x] M0.3 – Offene Bedien- und Lifecycle-Fragen erfassen: Navigation an Grenzen, Umgang mit leeren Workspaces und Spalten, Einfügen neuer Workspaces, Verhalten beim Deaktivieren.
- [x] M0.4 – Relevante GNOME-Interfaces, native Funktionen und bestehende Extensions untersuchen; Alternativen und Kompatibilitätsrisiken dokumentieren.
- [x] M0.5 – Isolierten Proof of Concept für Erstellen, Aktivieren, Umsortieren und Entfernen nativer Workspaces sowie Fensterverschiebung entwickeln.
- [x] M0.6 – Machbarkeit einer logischen, nicht rechteckigen Struktur und dynamischen Erweiterung prüfen. Konflikte mit GNOMEs Workspace-Verwaltung untersuchen.
- [x] M0.7 – Ergebnisse, Grenzen und offene Entscheidungen dokumentieren; technische Grundlage für M1 abstimmen.

**Abschlusskriterium:** Der PoC demonstriert die benötigten Operationen auf einer echten GNOME-Umgebung. Einschränkungen sind belegt, die weitere Umsetzung ist technisch begründet. Bei einem negativen Ergebnis wird die Vision nicht stillschweigend geändert; der Blocker wird festgehalten und ein alternatives Vorgehen abgestimmt.

## Milestone M1 – Projektgrundlage und Qualitätssicherung

**Ziel:** Eine verständliche, reproduzierbare und langfristig wartbare Development-Baseline steht bereit.

Abhängigkeit: M0; vorbereitende Arbeiten dürfen früher beginnen.

### Vereinbarter Planungsrahmen

- Initiale Zielplattform: GNOME 51 unter Wayland. Lokal wurden GNOME Shell/Mutter 51.1 und GJS 1.90.1 auf Fedora 45 ermittelt. Das ist eine Bestandsaufnahme, noch kein Kompatibilitätsnachweis. Weitere GNOME-Versionen sind zunächst nicht Teil der Testzusage.
- Eine neue, separate VM für GNOME-Integrationstests einplanen. Hypervisor, Gastinstallation und Ressourcenbedarf werden vor der Einrichtung anhand der verfügbaren Umgebung konkretisiert. Diese Planung autorisiert keine Eingriffe in den aktiven Desktop.
- Nach dem M0-Prototyp ausdrücklich entschieden: TypeScript mit strengem Type-Checking, Übersetzung in JavaScript-ES-Module und GJS als Laufzeit. Begründung und konkrete Werkzeugnachweise stehen in der [Development-Baseline-Entscheidung](docs/decisions/0001-m1-development-baseline.md). Weitere Architektur- oder Werkzeugentscheidungen nicht daraus ableiten, sondern gesondert begründen.
- Prüfungen zunächst lokal über dokumentierte, automatisierbare Befehle ausführen. Eine spätere CI soll dieselben Prüfungen verwenden können; Anbieter und CI-Konfiguration bleiben außerhalb von M1.
- Änderungen nach Feature organisieren: passenden bestehenden Feature-Branch erweitern oder für ein eigenständiges Feature einen neuen anlegen. Vereinbartes Schema: `<ticketnummer>-feature/<kurzbeschreibung>`; `XXX` steht für die zugewiesene Ticketnummer, beispielsweise `123-feature/workspace-modell`. Nicht automatisch für jedes Work Package einen Branch erzeugen.
- Integration-Branch ist `development`. Nur auf ausdrückliche Anweisung des Nutzers dorthin mergen. Commits und Pushes ebenfalls nur nach ausdrücklicher Anweisung. Die Existenz der benötigten Branches ist vor ihrer Verwendung zu prüfen; die Planung legt sie nicht an.

**Umfang:** Development-Baseline, minimale ladbare Extension, sichere Lifecycle-Prüfung, lokale Qualitätsprüfungen und Dokumentation. Die dynamische Workspace-Verwaltung bleibt M2; Bedienoberfläche, Anwendungszuordnung und Session-Wiederherstellung bleiben in ihren späteren Milestones.

### Work Packages und Acceptance

- [x] M1.1 – Technologiewahl und Architektur auf Basis der PoC-Ergebnisse bewerten und abstimmen.
  - Eingang: dokumentierte Ergebnisse aus M0.5–M0.7 einschließlich nachgewiesener Workspace-Operationen und bekannter Konflikte.
  - Ergebnis: begründeter Vergleich von JavaScript/GJS und TypeScript mit Build-Schritt; vorgeschlagene Laufzeiten, Werkzeuge und notwendige Abhängigkeiten mit Herkunft, Lizenz und Wartungsfolgen.
  - Acceptance: Sprach- und Werkzeugentscheidung ausdrücklich abgestimmt und in einer Architekturentscheidung dokumentiert. Ohne ausreichenden Machbarkeitsnachweis bleibt dieses Paket offen.
- [x] M1.2 – Verantwortungsbereiche, Abhängigkeiten und Grenzen zu GNOME definieren. Entscheidungen und Begründungen dokumentieren.
  - Ergebnis: kompakte Komponentenbeschreibung für GNOME-unabhängige Logik, GNOME-Anbindung und Extension-Lifecycle; Interfaces, Zustandsbesitz, Fehlerverhalten und Ressourcenverantwortung beschreiben.
  - Acceptance: versionsabhängige APIs und unvermeidbare private Interfaces sind benannt und durch M0 begründet. Anwendungszuordnung und Session-Restore werden nicht vorab implementiert oder mit dem Kern gekoppelt.
- [x] M1.3 – Minimale Repository-Struktur und Entwicklungsumgebung einrichten.
  - Eingang: abgestimmte Entscheidungen aus M1.1/M1.2.
  - Ergebnis: minimale ladbare Extension mit erforderlichen Metadaten, klar getrennten Quell-, Test- und Dokumentationsbereichen sowie den tatsächlich benötigten Werkzeugkonfigurationen. Kein Workspace-Kern aus M2.
  - Acceptance: die vereinbarten lokalen Prüfungen und das dokumentierte Deployment für die Test-VM funktionieren aus einem frischen Checkout. Versionsmetadaten ersetzen keinen Integrationstest.
- [x] M1.4 – Reproduzierbaren Einstieg für Installation, Entwicklung, Tests und lokale Überprüfung dokumentieren.
  - Ergebnis: Voraussetzungen und Versionsermittlung, Einrichtung, lokale Befehle, Deployment in der Test-VM, Deinstallation sowie sichere Fehlerdiagnose dokumentieren. Bestehende deutsche Projektdokumentation fortführen.
  - Acceptance: den Einstieg anhand der Anleitung aus einem frischen Checkout nachvollziehen und die tatsächlich ausgeführten Befehle und Ergebnisse festhalten. Umgebungsabhängige Schritte und offene Prüfungen explizit kennzeichnen.
- [x] M1.5 – Teststrategie, Testwerkzeuge und automatisierbare Qualitätsprüfungen etablieren; zunächst mit einem kleinen lauffähigen Beispiel.
  - Eingang: Werkzeugauswahl aus M1.1; keine Testframework-Auswahl allein aufgrund einer Vorliebe vorwegnehmen.
  - Ergebnis: dokumentierte Befehle für relevante automatisierte Tests, statische Prüfungen und Prüfung des installierbaren Extension-Artefakts. Fehlgeschlagene Prüfungen müssen einen Fehlerstatus liefern.
  - Acceptance: die minimale Extension besitzt sinnvolle Tests für ihre tatsächlich eingeführten Verantwortlichkeiten, insbesondere eigene Ressourcen und Fehlerbereinigung, soweit ohne Shell prüfbar. GNOME-unabhängige Tests benötigen keine laufende Shell. Lokale Tests und Paketprüfung bestehen; reale GNOME-Prüfungen werden getrennt in M1.7 nachgewiesen.
  - Keine unvereinbarten Coverage-Schwellen; keine Vorabimplementierung späterer Features nur für ein Testbeispiel. Die Befehle sollen später unverändert durch eine CI aufrufbar sein.
- [x] M1.6 – Entwicklungsworkflow, Änderungsreview und Dokumentationsstandard definieren.
  - Ergebnis: vereinbarten Feature-Branch-Workflow mit Ticketnummer im Branchnamen, Zielbranch `development`, ausdrückliche Freigabe für Commits/Pushes/Merges und eine kurze Review-Checkliste dokumentieren.
  - Acceptance: Anleitung beschreibt pro Änderung Umfang, Tests, Dokumentationspflege und bekannte Grenzen; Architekturentscheidungen unterscheiden Vorschlag, Zustimmung und verifizierte Ergebnisse. Tatsächliche Build-/Testbefehle nach ihrer Erprobung in [AGENTS.md](AGENTS.md) ergänzen.
- [x] M1.7 – Sichere Test-Environment für GNOME-Integration und Lifecycle-Tests bereitstellen; Kompatibilitätsstrategie dokumentieren.
  - Ergebnis: separate VM mit GNOME 51 und einer Wayland-Sitzung, reproduzierbarer Einrichtung und dokumentiertem Reset-Verfahren. Gastversion und verfügbare Virtualisierung vor Einrichtung prüfen; bei Abweichungen oder fehlenden Ressourcen die Alternative abstimmen.
  - Acceptance: minimale Extension in der VM aktivieren, deaktivieren und erneut aktivieren; keine doppelten eigenen Ressourcen, zurückbleibenden Signalhandler oder ausstehenden Arbeiten. Fehler bei der Initialisierung und anschließende Bereinigung gezielt prüfen.
  - Vorhandene Testfenster bleiben erhalten; Deinstallation und Zustand nach dem Deaktivieren werden geprüft. Ein VM-Neustart mit anschließendem Laden der Extension gehört zur reproduzierbaren Installation, nicht zur Session-Wiederherstellung aus M5.
  - Testprotokoll hält Gastbetriebssystem, Shell-/Mutter-/GJS-Version, Sitzungstyp, Schritte, Ergebnisse und Grenzen fest. Nicht ausführbare Tests bleiben offen; Mock-Tests ersetzen diesen Nachweis nicht. Der aktive Benutzerdesktop wird nicht für disruptive Tests verwendet.

### Reihenfolge und noch offene Entscheidungen

1. M0 und M1.1–M1.7 sind nachgewiesen; diese Grundlagen nicht erneut umsetzen. Das M1-Artefakt enthält noch keinen Workspace-Kern. Die [M1-Acceptance](docs/m1-acceptance.md) vom 2026-11-28 gilt für die Revision `5e73252`.
2. M1.3/M1.4: frischer Checkout von `5e73252`, lokale Check-Pipeline sowie Deployment, Deinstallation und Wiederinstallation in der Test-VM bestanden.
3. M1.7: separate KVM-VM mit GNOME 51/Wayland eingerichtet, Reset-Verfahren erprobt und vollständige Lifecycle-, Fehler-, Fenster-, Neustart- und Uninstall-Acceptance bestanden ([VM-Bereitschaft](docs/vm-readiness.md)).
4. Installation, Lifecycle einschließlich Fehlerbereinigung, Fenstererhalt, Neustart und Deinstallation des M1-Artefakts wurden gemäß [M1-Abnahme](docs/m1-acceptance.md) geprüft.

Die anschließend entschiedenen M2-Regeln und die Nachweise stehen im [M2-Detailplan](docs/m2-plan.md) und in der [Abnahme](docs/m2-acceptance.md).

**Stopkriterien:** Kein geeigneter zugelassener Host, fehlendes Budget oder kein abgestimmter Reset-Plan: keine VM-Einrichtung beginnen. Ohne erfolgreich erprobtes Reset keine Lifecycle-Acceptance beginnen. Falsche Gastversion/Sitzung, fehlgeschlagene lokale Prüfungen, nicht nachvollziehbares Artefakt oder gefährdete Testfenster: betroffenen Test stoppen, Befund sichern und Ursache klären; den aktiven Desktop nicht als Ersatz verwenden. Fehlende Pflichtnachweise halten M1 offen.

Die Sprachwahl TypeScript/GJS und das Branch-Namensschema sind geklärt. Repository-Plattform und CI-Anbindung blockieren die lokale M1-Basis nicht. Lizenz und öffentliches Release bleiben gemäß M7 offen; fremder Code oder neue Abhängigkeiten erfordern bereits vorher eine Herkunfts-/Lizenzprüfung.

**Abschlusskriterium:** Eine andere Person kann das Projekt anhand der Dokumentation einrichten, die minimale Extension in der separaten GNOME-51-Wayland-VM ausführen und die vereinbarten lokalen Prüfungen reproduzieren. Ein frischer Checkout, Paketprüfung, Lifecycle einschließlich Fehlerbereinigung und Deinstallation sind tatsächlich überprüft. Die wesentlichen Architektur- und Werkzeugentscheidungen sind begründet und abgestimmt; offene Pflichtprüfungen verhindern den Abschluss. Die Planung allein schließt kein Work Package ab.

## Milestone M2 – Dynamischer Workspace-Kern (erstes funktionales MVP)

**Ziel:** Eine zweidimensionale, nicht rechteckige Workspace-Struktur lässt sich im laufenden Betrieb dynamisch verwalten.

Abhängigkeit: M1.

**Stand:** M2.1–M2.8 sind auf dem Feature-Branch abgenommen ([M2-Abnahme](docs/m2-acceptance.md)). Der [Detailplan](docs/m2-plan.md) dokumentiert die damaligen Entscheidungen und Tests.

Die [M2.1-Modellspezifikation](docs/m2-model.md) beschreibt den ursprünglichen Entwurf. Die tatsächlich umgesetzten Regeln stehen in den Entscheidungen 0002–0005 und im Abnahmeprotokoll.

Vereinbart sind drei horizontale Navigationsmodi (Standard: letzte Position je Spalte), einstellbares Stoppen/zyklischer Wechsel am Rand (Standard: stoppen), dynamische Bereinigung mit leerem Ende je Spalte (umgesetzt über GNOMEs native Dynamik und einen virtuellen Platz je Spalte, [Entscheidung 0002](docs/decisions/0002-m2-native-dynamic-workspaces.md)), dynamische Spalten ohne Nutzerreservierung ([Entscheidung 0005](docs/decisions/0005-m2-no-reserved-stacks-e6.md)), Umordnen ganzer Spalten, Erstübernahme vorhandener Workspaces in eine Spalte, gezieltes Verschieben eines Fensters in eine neue Spalte rechts, Extensibility nach oben, Schutz später programmgebundener Spalten, Folgen verschobener Fenster und Erhalt der noch gültigen Spaltenzuordnung bei Wiederaktivierung innerhalb derselben Sitzung. Programmzuordnung und programmbezogene Neuordnung vorhandener Fenster („Reset“) gehören gemäß gemeinsamer Entscheidung zu M4. Wiederherstellung nach Neustart bleibt M5.

- [x] M2.1 – Modell für horizontale Arbeitsbereiche und ihre unabhängigen vertikalen Workspaces implementieren; Zustandsinvarianten definieren und testen.
- [x] M2.2 – Logische Struktur mit nativen GNOME-Workspaces verbinden und Änderungen synchronisieren.
- [x] M2.3 – Horizontale Arbeitsbereiche dynamisch erstellen und umordnen; neue Spalte als Ziel einer Fensterverschiebung bereitstellen.
- [x] M2.4 – Vertikale Workspaces unabhängig voneinander erstellen und erweitern; abgestimmte Regeln für Einfügen, Entfernen und leere Workspaces implementieren.
- [x] M2.5 – Navigation horizontal und vertikal inklusive Grenzverhalten umsetzen.
- [x] M2.6 – Fenster zwischen bestehenden Workspaces sowie direkt auf neu erstellte Workspaces verschieben.
- [x] M2.7 – Aktivieren, Deaktivieren und Wiederaktivieren absichern; unerwartete native Änderungen und Fehlerfälle behandeln.
- [x] M2.8 – Kernfunktionen automatisiert testen, auf GNOME integrieren und dokumentieren.

**Abschlusskriterium:** Beispielsweise können drei Spalten mit vier, zwei und einem Workspace unabhängig voneinander erweitert werden. Alle Workspaces sind erreichbar. Ein Fenster kann auf einen neu erstellten Workspace verschoben werden. Beim Deaktivieren werden keine Benutzerfenster unbeabsichtigt geschlossen. Die Zahlen sind ein Testszenario, keine feste Produktvorgabe.

Zusätzlich gelten die im [M2-Detailplan](docs/m2-plan.md) beschriebenen Abnahmekriterien für Bereinigung, alle Navigationsmodi, Wiederaktivierung und reale GNOME-Integration. Abweichungen vom ursprünglichen Plan sind in den Entscheidungen 0002–0005 und im [Abnahmeprotokoll](docs/m2-acceptance.md) festgehalten.

## Milestone M3 – Bedienung und Alltagstauglichkeit

**Ziel:** Die Kernfunktionalität ist ohne Entwicklerwerkzeuge komfortabel im Alltag nutzbar.

Abhängigkeit: M2.

### Planungsrichtung vom 2026-12-03 (D01–D08, jeweils Option A)

Bestätigt mit „alle a“; Details, Grenzen und Rückfalloptionen in den [Planentscheidungen](docs/planentscheidungen.md). Diese Richtung löst die unten als „offen“ oder „nicht beschlossen“ markierten Punkte der Feature-Notizen ab, soweit sie dieselbe Frage betreffen. Sie ist keine Implementierungsfreigabe und kein praktischer Nachweis.

- **D01 – Ort der Karte:** Zweite Hoch-Stufe der Übersicht (bisher App-Raster) zeigt die Stapelkarte; Suche und Dash bleiben nativ. App-Knopf und Super+A öffnen weiterhin das originale App-Raster – eigener Abnahmetest.
- **D02 – Drei-Finger-Wisch:** Hoch/Runter bleibt standardmäßig bei GNOMEs Übersicht. Stapelwechsel zunächst per Taste; freie 2D-Gestennavigation nur als getrennter, abschaltbarer Modus, standardmäßig aus, bis eine saubere Eingabeübergabe auf physischem Touchpad belegt ist.
- **D03 – Ganze Desktops sortieren:** Nativen Workspace samt Fenstern behalten; Modellzuordnung und native Reihenfolge erst beim Loslassen ändern. Keine Fenstermigration als Ersatz. Rückfall auf reine Auswahl (D03-B), falls Identität, Abbruch oder Leistung nicht belastbar sind.
- **D04 – Umfang:** GNOME 51/Wayland, Karte auf dem Primärmonitor; zweiter Monitor bleibt nativ und wird mit beiden GNOME-Monitoreinstellungen geprüft. Nur geprüfte Kombinationen ausweisen.
- **D05 – Erste Stufe:** GNOMEs Fensteransicht des tatsächlich aktiven Desktops bleibt unverändert, auch mitten im Stapel.
- **D06 – Überlauf:** Lesbare Kachelgröße; Karte als Ganzes scrollen, gemeinsamer Boden bleibt erkennbar. Verdeckte Ziele beim Ziehen per Randscrollen und Tastatur erreichbar. Walzen je Spalte (D06-B) bleiben Alternative.
- **D07 – Neuer Desktop mit Fenster:** Eigene belegbare Aktion: fokussiertes Fenster auf einen neuen Desktop ganz oben im aktuellen Stapel verschieben und folgen; ist es dort bereits das einzige Fenster, am Ort bleiben. M2-Kürzel bleiben unverändert.
- **D08 – Panel und Animation:** Kompakte 2D-Anzeige (M3.9) zuerst; gerichtete Tastaturanimation (M3.8) getrennt absichern, bei Unzuverlässigkeit GNOMEs Übergang belassen.

**Detailplan:** [M3-Plan](docs/m3-plan.md) mit Work Packages P1–P9, Abbruchpunkten G1–G3 und Detailentscheidungen Q1–Q8 (Q1–Q4 am 2026-12-03, Q6 am 2026-12-05, Q7/Q8 am 2026-12-07 entschieden). P1 (Modellverträge und Kartengeometrie) ist lokal umgesetzt und getestet; P2 (ID-Aktionen der Anbindung, D07-Kürzel) P3 (2D-Panel-Anzeige) und P4 (Übersichtsadapter mit getrennten Einstiegen, Gate G1) sind in der Test-VM bestanden; P5a (Kacheln der Stapelkarte mit Auswahl, Tastatur, Scrollen und Live-Aktualisierung) und P5b (Umsortieren ganzer Desktops per Maus und Strg+Pfeil) sind ebenfalls in der Test-VM bestanden, ebenso die Nacharbeit Q7 (aktiv gegenüber Fokus) und Q8 (Stapel links); Gate G2 (Hardwaremessung) und P6–P9 offen. M3.3 ist damit noch nicht abgeschlossen.

**Validierungsreihenfolge:** Dieselbe Karte zuerst mit einfachen Kacheln, dann mit Live-Vorschauen messen, um Sortier- und Darstellungskosten zu trennen. Praktischer Nachweis auf isolierter GNOME-Sitzung mit echter Grafik und physischem Touchpad gemäß [Planentscheidungen](docs/planentscheidungen.md#folgen-der-paketbestätigung).

### Feature-Notizen aus der gemeinsamen Planung vom 2026-11-29

Status: **historische Notizen; abgelöst durch die Planungsrichtung D01–D08 und den [M3-Plan](docs/m3-plan.md), nach dem P1–P4 umgesetzt sind. Keine vollständige M3-Abnahme.**

**Aktuelle Präzisierung: Fenster per Hotkey, „+“-Ziele vorerst zurückgestellt.** Der Nutzer möchte die „+“-Desktops zunächst vernachlässigen: In der großen Stapelkarte fehlt die große Einzelfensteransicht der ersten Übersichtsstufe als offensichtliche Ziehquelle. Fenster zunächst im normalen Desktop fokussieren und per Richtungskürzel verschieben beziehungsweise ein neues Ziel mit Fenster anlegen. Einzelne Fenster aus Kachelvorschauen herausziehbar zu machen wäre eine zusätzliche UI-Funktion; sie wird vorerst nicht vorausgesetzt. App-Symbole im Dash sind keine eindeutige Auswahl eines vorhandenen Fensters. Die Karte dient zunächst der Auswahl und dem bedingt befürworteten Umordnen ganzer Desktops. Der frühere „+“-Wunsch bleibt als spätere Idee erhalten. Damit sind die nachfolgenden historischen „+“- und Fenster-Drop-Notizen vorerst kein aktiver Umsetzungsumfang.

**Vorhandene Grundlage, keine neue M3-Implementierung:** M2 übernimmt die zugewiesenen GNOME-Fensterkürzel für vier Richtungen, verschiebt das fokussierte Fenster und folgt ihm. Die im Testgast gelesene Belegung ist unter anderem Ctrl+Alt+Shift+Pfeil; individuelle Nutzerbelegungen bleiben erhalten. Ein eigenes Kürzel erzeugt eine neue Spalte rechts und nimmt das Fenster mit (Standard Super+Ctrl+Shift+Rechts; [Entscheidung 0003](docs/decisions/0003-m2-input-configuration-model.md)). Ein neues Ziel oben folgt den vorhandenen Belegungsregeln: Das mitgenommene Fenster zählt bei der Quellbelegung nicht mit. Ein zusätzliches Kürzel, das unabhängig von diesen Regeln immer ein neues Ziel im Stapel erzeugt, ist noch nicht beschlossen. Die Bedeutung eines Fenster-Klicks innerhalb der großen Karte ist damit nicht definiert.

**Verbindlicher Schritt vor der Implementierung (ausdrücklicher Nutzerwunsch vom 2026-11-29):** Der Nutzer möchte vor Beginn der M3-Implementierung die gesamte Machbarkeitseinschätzung erhalten und gemeinsam besprechen. Einzelne vorläufige Einschätzungen während der Planung ersetzen diese Gesamtschau nicht. Sie umfasst den gemeinsam geplanten M3-Umfang und insbesondere:

- Umsetzbarkeit je Funktion auf GNOME 51, geeignete vorhandene Bausteine, erforderliche Shell-interne Eingriffe und technische Grenzen; überprüfte Fakten, Annahmen und noch fehlende praktische Nachweise klar unterscheiden.
- Zusammenspiel von integrierter Übersicht, 2D-Anzeige, „+“-Zielen, Fensterziehen, gerichteten Übergängen und optionalen Touchpad-Gesten.
- Platzbedarf bei hohen oder vielen Stapeln, Bedienbarkeit, Performance, Barrierefreiheit, Lifecycle und mögliche Konflikte mit GNOME oder anderen Extensions.
- Konkrete Tipps und Tricks, Verbesserungsvorschläge und einfachere beziehungsweise zuverlässigere Lösungswege mit ihren Vor- und Nachteilen. Die integrierte und die separate Übersicht sowie relevante Layoutalternativen bewerten.
- Aufwand und Wartungsfolgen qualitativ einordnen; einen begründeten Umsetzungsvorschlag, Alternativen und einen passenden Validierungsplan vorlegen. Bei verbleibender Unsicherheit benennen, welche isolierte Untersuchung sie auflösen könnte.

**Reihenfolge:** Anforderungen gemeinsam klären → vollständige Einschätzung vorlegen und besprechen → Umsetzungsumfang gemeinsam festlegen → implementieren. Die bisherigen Layoutvorschläge und die Präferenz für Integration gelten nicht als Freigabe zum Implementieren. Falls vor der Gesamteinschätzung ein Code-Prototyp für einen praktischen Machbarkeitsnachweis nötig erscheint, dessen Umfang zunächst gemeinsam abstimmen.

**Nutzerpräferenz: integrierte Übersicht.** Die zweidimensionale Stapelanordnung soll vorzugsweise innerhalb von GNOMEs Übersicht erscheinen. Voraussetzung ist eine technisch tragfähige Integration in die Zielversion GNOME 51. Eine separate Übersicht ist eine mögliche Alternative, falls die integrierte Lösung nicht vertretbar ist; diese Alternative ist nicht beschlossen.

**Zurückgestellter Feature-Wunsch: virtuelles „+“-Ziel oberhalb jedes Stapels.** Über dem obersten Workspace soll ein noch nicht existierender Desktop als Platzhalter mit „+“ erscheinen. Der Nutzer möchte ein vorhandenes Fenster darauf ziehen und ablegen können. Erst beim Ablegen wird der neue Workspace in genau diesem Stapel erzeugt, das Fenster dorthin verschoben und die Ansicht folgt zum neuen Workspace. Der Platzhalter selbst benötigt keinen vorab erzeugten nativen Workspace. Das entspricht der bisherigen Regel „erzeugen, Fenster verschieben, aktivieren“ aus [Entscheidung 0002](docs/decisions/0002-m2-native-dynamic-workspaces.md). Fenster und Inhalte bleiben erhalten.

- Noch zu konkretisieren: Zustand bei abgebrochenem Ziehen oder Fehlern, Darstellung bei bereits vorhandenem leerem oberstem Workspace sowie Verbleib in der Übersicht oder Schließen der Übersicht nach erfolgreichem Ablegen. Ein Klick auf „+“ ohne Fenster ist bislang nicht festgelegt.
- Die vom Nutzer gezeigte GNOME-Übersicht mit kleiner Vorschauleiste und großer Fensteransicht dient als Ausgangspunkt für die Gestaltung; kein Screenshot mit Fensterinhalten wird im Repository gespeichert.

**Bestätigte Bedienregeln der Stapelkarte:** Beim Umordnen ganzer Desktops bleibt die Übersicht offen, damit mehrere Desktops nacheinander sortiert werden können. Ein Klick auf eine Desktop-Vorschau aktiviert diesen Desktop und schließt die Übersicht. Einzelne Fenster-Drops und „+“-Ziele sind inzwischen vorerst zurückgestellt; die früheren Detailfragen dazu werden bei einer Wiederaufnahme geklärt. Die Regeln beschreiben geplantes Verhalten, keine implementierte Funktion.

**Platzbedarf: offen, gemeinsam zu entscheiden.** Hohe Stapel dürfen die Darstellung nicht unbegrenzt in die Höhe treiben oder Vorschauen unbrauchbar klein machen. Als Gestaltungsvorschlag steht eine 2D-Karte mit begrenzter Bildschirmfläche, gemeinsamer Verschiebung des sichtbaren Ausschnitts und bei Bedarf Zoom zur Diskussion. Gemeinsames Verschieben würde die Ausrichtung auf einem gemeinsamen Boden erhalten. Erreichbarkeit verdeckter „+“-Ziele während des Fensterziehens, sichtbare Hinweise auf weitere Workspaces und das Verhältnis von Karte zu großer Fensteransicht müssen dabei entworfen und geprüft werden. Position, Größen, Scroll-/Zoom-Bedienung und automatisches Verschieben am Rand sind nicht beschlossen.

**Neuer Nutzerentwurf vom 2026-11-30: Stapelkarte auf der zweiten Übersichtsstufe.** Statt der zuvor vorgeschlagenen seitlichen Karte möchte der Nutzer folgende Variante auf Machbarkeit und Wartbarkeit bewerten lassen:

- Einmal mit drei Fingern nach oben: erste Übersichtsstufe; nach der Nutzervorstellung sind dort die untersten Workspaces der Spalten sichtbar.
- Ein zweites Mal nach oben: die bisherige App-Raster-Stufe zeigt stattdessen eine große 2D-Workspace-Karte. Basen stehen gemeinsam unten, weitere Workspaces darüber, mit einem virtuellen „+“-Ziel über jedem Stapel und dem Neue-Spalte-Platz rechts. Suche und Dash sind im Nutzerentwurf weiterhin zu sehen. Die gezeigten Anzahlen sind Beispiele, keine festen Größen oder Grenzen.
- Der Nutzer hat das Verschieben einzelner Fenster sowie das Umordnen ganzer Workspace-Kacheln samt allen Fenstern innerhalb eines Stapels und zwischen Stapeln bedingt befürwortet: nur wenn es performant und grundsätzlich eine gute Entscheidung ist. Die Leistungsfähigkeit ist damit nicht bestätigt. Ganze Workspaces benötigen einen zusätzlichen Operationsvertrag gegenüber dem vorhandenen Fenster- und Spaltenverschieben; keine produktive Implementierungsfreigabe vor der verlangten Gesamteinschätzung.
- Noch offen: Verhalten der ersten Übersichtsstufe beim Öffnen aus einem höher gelegenen aktiven Workspace; Zugang zur bisherigen App-Liste und Bedeutung des App-Raster-Knopfs beziehungsweise zugehöriger Tastenkürzel; Navigation bei Überlauf. Detailfragen zu vorerst zurückgestellten Fenster-Drops werden bei einer Wiederaufnahme behandelt. Desktop-Klick und Verbleib beim Umordnen ganzer Desktops sind oben festgelegt.
- Gestenkonflikt ausdrücklich klären: Derselbe Drei-Finger-Hoch-/Runter-Ablauf kann nicht zugleich uneingeschränkt Übersichtsstufen und die vertikale Workspace-Navigation steuern. Die vorhandene optionale zweiachsige Gestenanforderung bleibt bestehen; Zuständigkeit nach Ansicht, alternative Aktivierung oder andere Gesten gemeinsam bewerten.

**Quellcodebasierte Einschätzung zu diesem Entwurf:** GNOME 51.0 besitzt bereits die Zustände `HIDDEN`, `WINDOW_PICKER` und `APP_GRID`; der native Übersichtsgestentracker steuert diese drei Stufen ([Übersichtssteuerung](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/overviewControls.js), [Gesteneinbindung](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/overview.js)). Die zweite Stufe als Einstieg für eine eigene Karte zu verwenden, erscheint deshalb plausibel, ohne einen zusätzlichen Übersichtszustand oder eine vollständig eigene Eingangsgeste einzuführen. Das ist eine Einschätzung, kein praktischer Nachweis und keine fertige Erweiterungsschnittstelle. GNOMEs vorhandene Workspace-Ansicht bleibt einachsig; für das 2D-Layout ist eigene UI nötig. Übergänge, Flächenaufteilung, Sichtbarkeit/Eingabeverhalten des App-Rasters, Suche, Fokus, Dash-Knopf und vollständige Wiederherstellung beim Deaktivieren erfordern gezielte Shell-interne Integration. Einfaches Ausblenden der App-Symbole genügt nicht.

**Gestaltungsvorschläge zu diesem Entwurf, noch nicht beschlossen:** Die Karte am gemeinsamen Boden oberhalb des Dash verankern; Suche und Dash aussparen; zunächst sinnvoll große Vorschauen zeigen und bei Überlauf den gemeinsamen Ausschnitt verschieben statt alles unbegrenzt zu verkleinern. Beim Fenster- oder Workspace-Ziehen müssen verdeckte Ziele durch Randscrollen erreichbar bleiben. Während einer laufenden Ziehaktion sollte die Karte ihre Zielgrößen und Positionen möglichst stabil halten. Kontinuierliches Heruntergleiten der bisherigen Vorschauen in die Karte ist gegenüber einem einfachen Übergang zusätzlicher Animationsaufwand und separat zu bewerten.

**Bedingung für Fenster- und Desktopziehen:** Vor der endgültigen Umsetzungsentscheidung Aufwand, Zuverlässigkeit und Performance beider Aktionen bewerten. Bevorzugter technischer Prüfweg für ganze Desktops: die Identität des vorhandenen nativen Workspace erhalten, seine logische Spaltenzuordnung ändern und die native Reihenfolge angleichen, statt Fenster einzeln in einen Ersatz-Workspace zu übertragen. Dieser neue Vertrag ist noch nicht implementiert oder praktisch geprüft. Vorschau-/Animationskosten separat messen: Öffnen, Ziehen, Scrollen und Rückkehr zur ersten Stufe bei vielen Workspaces/Fenstern sowie wiederholte Zyklen auf Grafik-Hardware; Speicherentwicklung beobachten. Der bisherige Headless-Nachweis ohne Live-Vorschauen erfüllt diese Bedingung nicht. Eine Griffzone für ganze Desktops und Einfügemarkierungen ohne Zusammenlegen sind Gestaltungsvorschläge. Neben den oben bestätigten Regeln bleiben genaue Ziehbedienung und Aktivierung beim Ablegen zu klären.

**Präzisierung des Nutzers vom 2026-11-30: saubere eigene Ansicht als Voraussetzung.** Gewünscht ist eine eigene, architektonisch sauber in GNOME eingebundene Shell-Ansicht. Eine bloß optische Lösung, die das App-Raster überdeckt und dessen Eingabe-, Fokus- oder Zustandsverhalten ungeklärt lässt, erfüllt den Wunsch nicht. Die Machbarkeitseinschätzung muss die Entwicklung der eigenen Ansicht und ihre Einbindung in die native Übersicht getrennt bewerten. Eine Eigenentwicklung der Ansicht ist noch keine nachgewiesene saubere Integration und keine Umsetzungsfreigabe.

- **Möglicher Ansatz, noch nicht als Architektur angenommen:** Eigene UI-Komponente mit GNOMEs vorhandenen St-/Clutter-Bausteinen, expliziten Daten und Aktionen zum Workspace-Modell sowie einer eng begrenzten GNOME-Anbindung. Layout, Auswahl und späteres Scrollen gehören der Ansicht; native Workspace-Operationen bleiben in der Plattformanbindung. Zustände, Fokus, Gestenübergabe und Cleanup müssen definierte Verträge erhalten.
- **Grenze der bisherigen Recherche:** St und Clutter sind GNOMEs eigene UI-Bausteine ([Architektur](https://gjs.guide/extensions/overview/architecture.html)). Im geprüften GNOME-51.0-Übersichtscode ist jedoch kein allgemeiner Erweiterungspunkt zum Registrieren einer neuen Übersichtsseite erkennbar. Das Einsetzen anstelle der App-Raster-Stufe erfordert daher nach bisheriger Einschätzung Shell-interne Integration. GNOME dokumentiert zwar rücknehmbare Methodenänderungen für Extensions ([InjectionManager](https://gjs.guide/extensions/topics/extension.html#injectionmanager)); das garantiert weder Stabilität der betroffenen Shell-Interna noch die Wartbarkeit einer konkreten Lösung.
- Vor Umsetzung die tatsächlich benötigten Eingriffe, ihre Begründung, Konfliktrisiken und Prüfungen offenlegen. Wenn nur umfangreiche Ersetzungen der nativen Übersichtssteuerung zum Ziel führen, das als Architekturproblem berichten und mit dem Nutzer Alternativen bewerten, statt den Ansatz als sauber nachgewiesen zu behandeln. Eine Lösung ausschließlich über stabile öffentliche Erweiterungspunkte ist bislang nicht nachgewiesen.

**Spätere Bedienidee: Stapel wie Automatenwalzen durchscrollen.** Bei vielen Desktops möchte der Nutzer durch die Stapel scrollen können, vergleichbar mit den Walzen eines einarmigen Banditen; möglicherweise mit zwei Fingern. Die Bedienung erst weiter konkretisieren, wenn die saubere Einbindung der eigenen Ansicht grundsätzlich geklärt ist. Unabhängiges Scrollen einzelner Stapel oder gemeinsames Scrollen, Einrasten, Grenzen, Gestenzuordnung und Auswirkungen auf die sichtbare Höhenausrichtung sind noch offen. Daraus folgen bislang weder eine festgelegte Zwei-Finger-Geste noch eine beschlossene zyklische Navigation. Die bisherigen Vorschläge zu gemeinsamem Verschieben und Zoom bleiben Alternativen, keine Entscheidung.

**Nachweis vom 2026-11-30:** Nach Quellenanalyse hat der Nutzer den begrenzten Integrationsversuch ausdrücklich freigegeben. Die [Machbarkeitsbewertung der eigenen Übersicht](docs/m3-overview-feasibility.md) dokumentiert den [separaten Prototyp](experiments/m3-overview/README.md), konkrete private Integrationsstellen und Alternativen. In einer privaten Headless-Wayland-Sitzung innerhalb der vorhandenen GNOME-51.0-KVM-VM bestanden [49/49 Prüfungen im Normallauf](docs/m3-overview-results.json) und [6/6 im Fehlstartlauf](docs/m3-overview-failure-results.json). Eigene Testfläche, native Zustandssteuerung, Suche/Dash, Tastaturfokus, Rückwege und Rückbau sind in diesem Umfang nachgewiesen; Fenster und Workspaces blieben erhalten. Neun lokale Sicherheits-/Parserprüfungen und `npm run check` bestanden. Keine produktive M3-UI, echte Touchpad-Prüfung, Live-Vorschauen, Drag-and-drop, Walzen oder Performance-Abnahme. M3.1/M3.3 und die vor produktiver Implementierung verlangte Gesamteinschätzung bleiben offen.

**Technische Ersteinschätzung, noch kein Integrationsnachweis:** Im versionsgleichen [GNOME-51.0-Code für Workspace-Vorschauen](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/workspaceThumbnail.js) gibt es bereits Drag-and-drop auf einen Platzhalter mit anschließender Workspace-Erzeugung und Fensterverschiebung. Die [Workspace-Ansicht](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/workspacesView.js) berechnet ihre Anordnung entlang einer horizontalen oder vertikalen Achse; die [Übersichtsaufteilung](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/overviewControls.js) teilt die Bildschirmhöhe zwischen Suche, Vorschauen, Fensteransicht und Dash auf. Daraus folgt als vorläufige Einschätzung: vorhandene Bausteine sind relevant, eine ungleichmäßige 2D-Anordnung ist dadurch noch nicht nachgewiesen. Vor einer Umsetzungsentscheidung die notwendigen Shell-internen Eingriffe eingrenzen und die Integration isoliert praktisch prüfen.

### Work Packages

- [ ] M3.1 – Bedienkonzept für Navigation, Erstellen und Verschieben konkretisieren; Konflikte mit GNOME und Custom Hot Corners einschließlich nativer Touchpad-Gesten prüfen. Gestenrichtung, fehlende Rasterfelder, Einrasten und Abbruch für ungleich lange Spalten abstimmen.
- [ ] M3.2 – Vereinbarte Benutzerinteraktionen und gegebenenfalls konfigurierbare Tastenkombinationen umsetzen.
- [ ] M3.3 – Geeignete Übersicht für unterschiedlich lange Spalten entwerfen und nach Abstimmung implementieren.
- [ ] M3.4 – Praktische Arbeitsabläufe mit mehreren KI-Agenten, VS-Code-Fenstern und weiteren Anwendungen erproben.
- [ ] M3.5 – Relevante Darstellungs-, Bedienungs-, Barrierefreiheits- und Performance-Grenzfälle untersuchen; vereinbarten Umfang absichern.
- [ ] M3.6 – Feedback aus dem Alltagseinsatz einarbeiten; Regressionstests und Benutzeranleitung ergänzen.
- [ ] M3.7 – Optionale Drei-Finger-Touchpad-Navigation in beiden Achsen erproben und bei vertretbarem Grafik-/Wartungsaufwand umsetzen: flüssige diagonale Übergänge, Weitergleiten über mehrere vorhandene Workspaces abhängig von Restgeschwindigkeit, konfigurierbare Empfindlichkeit und Ein-/Ausschalter. Verhalten an fehlenden Feldern und Konflikte mit nativen Gesten nach M3.1 absichern; praktische Touchpad- und Performance-Tests erforderlich. Voreinstellung bleibt abzustimmen.
- [ ] M3.8 – Vertikale Übergänge beim Wechsel per Tastatur: Hoch/Runter gleitet sichtbar im Stapel, links/rechts zwischen den Spalten, passend zu [Entscheidung 0004](docs/decisions/0004-m2-stacks-with-gravity.md). Vorher prüfen, wie GNOMEs Workspace-Animation sicher ergänzt werden kann; GNOMEs Sofortbereinigung nicht aktiver leerer Ziele berücksichtigen ([Entscheidung 0002](docs/decisions/0002-m2-native-dynamic-workspaces.md)).
- [ ] M3.9 – Die Workspace-Punkte in der oberen Leiste durch eine kompakte 2D-Anzeige ersetzen: Spalten nebeneinander, Workspaces gestapelt, aktueller Platz hervorgehoben (Nutzerwunsch vom 2026-11-28). Beim Deaktivieren GNOMEs Originalanzeige wiederherstellen.

**Abschlusskriterium:** Die Kernworkflows funktionieren im alltäglichen GNOME-Einsatz und können anhand der Benutzeranleitung nachvollzogen werden. Bekannte Einschränkungen sind transparent. Der frühere Drag-and-drop-Ablauf am „+“-Ziel bleibt als zurückgestellte Idee erfasst; Fenster werden zunächst per Hotkey verschoben. Machbarkeit und endgültiger Umsetzungsumfang der Stapelkarte werden im Rahmen von M3.1/M3.3 konkretisiert. Weitere Live-Thumbnail-, Drag-and-drop- und UI-Funktionen sind keine verpflichtenden Features, solange sie nicht vereinbart wurden.

## Milestone M4 – Anwendungszuordnung und programmbezogene Neuordnung

**Ziel:** Anwendungen können automatisch bestimmten horizontalen Arbeitsbereichen zugeordnet und bereits verteilte Programmfenster auf ausdrücklichen Befehl wieder in ihre Zielspalten einsortiert werden, ohne die dynamische Struktur einzuschränken.

Abhängigkeit: M3.

**Umfangsentscheidung vom 2026-11-27:** Programmzuordnung und die vom Nutzer als „Reset“ bezeichnete Neuordnung gemeinsam in M4 umsetzen. M2 bleibt beim Workspace-Kern. Der [festgehaltene Neuordnungsablauf](docs/m2-plan.md) erhält Fenster und Inhalte, verwendet je zurücksortiertem Fenster einen eigenen Workspace und stapelt diese oberhalb der vorhandenen Ziel-Workspaces. Programmidentifikation, Einzel-/Programmregeln, Reihenfolge und Fehlerfälle werden vor der Umsetzung konkretisiert; Anwendungen werden dabei nicht neu gestartet.

**Planungsrichtung vom 2026-12-03:** D09-A – Regeln merken sich eine dauerhafte logische Zielkennung samt relativer Spaltenposition; ein leeres Ziel bleibt nur im Modell, ein nativer Workspace entsteht erst mit einem passenden Fenster. D10-A – Regeln je GNOME-App-ID; neue eindeutig erkannte Hauptfenster einmal zuordnen, manuelle Moves respektieren, Neuordnen nur auf Befehl. Details und Startregel in den [Planentscheidungen](docs/planentscheidungen.md).

- [ ] M4.1 – Regeln für Anwendungsidentifikation, mehrere Fenster, Zielspalten und fehlende Zielspalten konkretisieren.
- [ ] M4.2 – Zuordnung so entwerfen, dass Änderungen der Workspace-Struktur gemäß den abgestimmten Regeln behandelt werden.
- [ ] M4.3 – Automatische Platzierung neu geöffneter Anwendungsfenster implementieren.
- [ ] M4.4 – Nutzerkonfiguration der Zuordnungsregeln implementieren und dokumentieren.
- [ ] M4.5 – Mehrere Instanzen derselben Anwendung, schnelle Fenstererstellung, manuelle Verschiebungen und Veränderungen von Zielspalten testen.
- [ ] M4.6 – Zusammenspiel mit der Kernfunktionalität prüfen; bekannte Grenzen der Anwendungserkennung dokumentieren.
- [ ] M4.7 – Vorhandene Programmfenster auf ausdrücklichen Neuordnen-Befehl anhand ihrer Zuordnungsregeln in die Zielspalten zurücksortieren.
  - Acceptance: beispielsweise verstreute VS-Code-Fenster in die zugeordnete Entwickler-Spalte übernehmen, je zurücksortiertem Fenster einen eigenen Workspace oberhalb der bestehenden Ziel-Workspaces verwenden und Fensterinhalte erhalten. Bereits passende Fenster, fehlende Ziele, währenddessen geschlossene/geöffnete Fenster, wiederholte Aufrufe und Teilausfälle gemäß den zuvor abgestimmten Regeln testen. Keine Fenster schließen und keine Anwendungen neu starten.

**Abschlusskriterium:** Eine konfigurierte VS-Code-Zuordnung funktioniert auch bei mehreren Fenstern und einer unabhängig veränderlichen vertikalen Struktur. Der Neuordnen-Befehl führt verteilte passende Fenster sicher in ihre Zielspalte zurück, jeweils auf einen eigenen Workspace gemäß den abgestimmten Regeln. Andere Anwendungen bleiben gemäß dem vereinbarten Standardverhalten nutzbar; bestehende Fenster und ihre Inhalte bleiben erhalten.

## Milestone M5 – Session-Wiederherstellung

**Ziel:** Die vorherige Arbeitsumgebung kann nach einem regulären Neustart möglichst vollständig wieder aufgenommen werden, soweit GNOME und die Anwendungen dies unterstützen.

Abhängigkeit: M2–M4 für die vollständige Integration; Recherche kann früher beginnen. Eigenständiger Funktionsbereich, kein Blocker für die Veröffentlichung des Workspace-Kerns.

**Planungsrichtung vom 2026-12-03 (D11-A):** GNOME und Apps stellen ihre Fenster selbst wieder her; die Extension ergänzt optional nur die fehlende logische Stapelzuordnung (lokal, versioniert) und ordnet eindeutig zuordenbare Fenster wieder ein. Keine eigenen App-Starts, keine Fenstertitel oder Startbefehle als Ersatzidentität. Vor eigener Speicherung echter Logout-/Reboot-Test.

- [ ] M5.1 – Native GNOME-Möglichkeiten, bestehende Extensions und anwendungsinterne Restore-Funktionen zum Implementierungszeitpunkt evaluieren.
- [ ] M5.2 – Realistisch wiederherstellbare Daten und Anwendungszustände bestimmen; Umfang, Datenschutz und Fallback-Verhalten abstimmen.
- [ ] M5.3 – Speicherung und Wiederherstellung der logischen Workspace-Struktur entwickeln, soweit keine geeignete native Lösung existiert.
- [ ] M5.4 – Wiederaufnahme von Anwendungen und Zuordnung ihrer Fenster umsetzen beziehungsweise geeignete native Funktionen integrieren.
- [ ] M5.5 – Wiederherstellung mehrerer Fenster derselben Anwendung und Zusammenspiel mit automatischen Zuordnungsregeln absichern.
- [ ] M5.6 – Fehlerfälle testen: fehlende Anwendungen, unvollständige oder beschädigte Sitzungsdaten, doppelte Wiederherstellung und geänderte Desktop-Umgebung.
- [ ] M5.7 – Echten Abmelde- und Neustarttest durchführen; dokumentieren, was zuverlässig wiederhergestellt wird und was nicht.

**Abschlusskriterium:** Eine dokumentierte Beispielsession lässt sich nach einem echten Neustart im zugesagten Umfang wiederherstellen. Nicht wiederherstellbare Zustände werden transparent behandelt. Beliebige laufende Prozesse oder KI-Agentenaufgaben werden nicht als allgemein wiederherstellbar vorausgesetzt.

## Milestone M6 – Stabilität und langfristige Kompatibilität

**Ziel:** Die Extension kann mit nachvollziehbarem Aufwand gepflegt und an neue GNOME-Versionen angepasst werden.

Abhängigkeit: für die Freigabe jeweils die zu veröffentlichenden Funktionen. Qualitätssicherung beginnt bereits in M0/M1.

**Planungsrichtung vom 2026-12-03 (D04-A):** Erster Zielbereich GNOME 51/Wayland mit Karte auf dem Primärmonitor; nur tatsächlich geprüfte Monitor- und Versionskombinationen ausweisen.

- [ ] M6.1 – Abhängigkeiten von GNOME-APIs und versionsspezifische Implementierungsdetails prüfen und dokumentieren.
- [ ] M6.2 – Unterstützte GNOME-Versionen und Vorgehen für künftige Versionswechsel abstimmen.
- [ ] M6.3 – Reproduzierbare Integrationstests für die zugesagten Zielversionen etablieren.
- [ ] M6.4 – Lifecycle, Ressourcenfreigabe, Konflikte mit anderen Extensions, Performance und relevante Fehlerfälle prüfen.
- [ ] M6.5 – Installation, Aktualisierung, Deaktivierung und Recovery testen; mögliche Änderungen an Desktop-Einstellungen absichern.
- [ ] M6.6 – Architektur, Testabdeckung kritischer Pfade, Dokumentation und verbleibende technische Schulden überprüfen.

**Abschlusskriterium:** Die zugesagten GNOME-Versionen sind tatsächlich getestet; Einschränkungen und Portierungsschritte sind dokumentiert. Eine neue Version wird nicht allein durch Anpassung der Versionsmetadaten als unterstützt erklärt.

## Milestone M7 – Öffentliches Repository und Community

**Ziel:** Das Projekt kann öffentlich genutzt, verstanden und von anderen Entwicklern erweitert werden.

Abhängigkeit: M6 für den jeweils veröffentlichten Funktionsumfang. Erste öffentliche Version kann bereits nach M3 und entsprechender Stabilisierung erfolgen; M4/M5 müssen nicht abgeschlossen sein.

**Planungsrichtung vom 2026-12-03 (D12–D14, jeweils A):** Erste Veröffentlichung als geprüftes Projekt-ZIP des stabilisierten M3-Kerns; Einreichung bei extensions.gnome.org nach eigener Review-Prüfung – vorher klären, wie das M2-Verhalten, Sitzungsdaten beim Deaktivieren zu behalten, mit GNOMEs Review-Vorgaben vereinbar ist. Ziellizenz GPL-2.0-or-later nach Prüfung der Rechte und mitgelieferten Bestandteile. Bestehender GitHub-Projektort, „Workspace Extender“ als Namensvorschlag, öffentliche UUID vor dem ersten Release festlegen, CI ruft die vorhandenen lokalen Checks auf. Keine Lizenzdatei, Veröffentlichung oder Remote-Änderung ohne gesonderte Freigabe.

- [ ] M7.1 – Projektname, Repository-Plattform, Lizenz und Veröffentlichungskanal abstimmen; Lizenzkompatibilität übernommener Bestandteile prüfen.
- [ ] M7.2 – Benutzer- und Entwicklerdokumentation, Architekturüberblick und lokale Testanleitung auf Vollständigkeit prüfen.
- [ ] M7.3 – Contribution-Prozess, Fehlerberichte, Feature Requests, Review und Sicherheitsmeldungen dokumentieren.
- [ ] M7.4 – Reproduzierbaren Build beziehungsweise Packaging, Release- und Update-Prozess definieren und überprüfen.
- [ ] M7.5 – Repository auf private Daten, Zugangsdaten, unzulässige Inhalte und veröffentlichungsfähige Abhängigkeiten prüfen.
- [ ] M7.6 – Öffentliche Freigabe nach ausdrücklicher Zustimmung; bekannte Einschränkungen und Roadmap transparent veröffentlichen.
- [ ] M7.7 – Verfahren für neue Beiträge, Regressionen und GNOME-Updates etablieren.

**Abschlusskriterium:** Externe Entwickler können das Projekt anhand seiner Dokumentation installieren, testen, verstehen und Änderungen beitragen. Die veröffentlichte Funktionalität ist klar abgegrenzt.

## Vorlage für einzelne Arbeitsschritte

```markdown
### Mx.y – Titel

Status: offen | in Arbeit | blockiert | abgeschlossen
Ziel:
Abhängigkeiten:
Umfang:
Nicht im Umfang:
Offene Entscheidungen:

Akzeptanzkriterien:
- [ ] Beobachtbares Ergebnis

Testnachweis:
- Automatisierte Tests:
- Integration / manuelle Prüfung:

Dokumentation:
Ergebnis / offene Punkte:
```

## Gemeinsame Definition of Done

Ein Implementierungsschritt ist erst abgeschlossen, wenn seine Akzeptanzkriterien erfüllt, relevante Tests durchgeführt und Ergebnisse nachvollziehbar dokumentiert sind. Source Code und Dokumentation müssen konsistent sein; notwendige Architekturentscheidungen sind begründet, bekannte Einschränkungen offengelegt und relevante Regressionen abgesichert. Nicht ausgeführte Pflichtprüfungen bleiben offen oder blockiert, statt als bestanden zu gelten.

Recherche- und Planungsschritte sind abgeschlossen, wenn die Ergebnisse und Quellen überprüfbar dokumentiert und notwendige Entscheidungen getroffen oder ausdrücklich als noch offen festgehalten sind (sofern sie den Abschluss nicht verhindern).

## Fortschritt

M0 und M1 sind abgeschlossen, M2 ist auf dem Feature-Branch abgenommen; M3–M7 bleiben offen. Der Plan wird mit der Implementierung fortgeschrieben; abgeschlossene Schritte erhalten einen kurzen Ergebnis- und Testnachweis, etwa über einen Commit-, Issue- oder Dokumentverweis. Änderungen des vereinbarten Produktumfangs werden mit dem Projektverantwortlichen abgestimmt.

### M0 – Nachweise vom 2026-11-27

Status: **abgeschlossen; M0.1–M0.6 nachgewiesen, M0.7 durch ausdrückliche Nutzerentscheidung für TypeScript/GJS abgestimmt**.

- [Machbarkeitsbericht](docs/m0-feasibility.md): Zielumgebung, Kernabläufe, offene Entscheidungen, versionsgleiche APIs, Alternativen und Risiken dokumentiert.
- [Isolierter PoC und Reproduktionsanleitung](experiments/m0/README.md): echte GNOME-Shell-51.1-Headless-Wayland-Sitzung mit privatem D-Bus, temporären XDG-Verzeichnissen, Keyfile-Einstellungen und eigenem GTK-4-Fenster. Keine produktive M2-Implementierung und keine Änderung des aktiven Desktops.
- [Realer Integrationsnachweis](docs/m0-results.json): 33 erfolgreiche Prüfungen für native Operationen, 4/2/1-Abbildung, unabhängiges Erweitern, Fensterverschiebung, Schutzpfade, Signale und dynamische Bereinigung. Sieben lokale Launcher-Tests und GJS-Syntaxprüfung erfolgreich. Frühe fehlgeschlagene Integrationsläufe lieferten Fehlerstatus; der abschließende Nachweis gehört zur korrigierten Revision.
- Befund: native Liste kann ungleich lange logische Spalten tragen; GNOMEs dynamische Bereinigung entfernt jedoch zusätzliche leere Flächen. Strategie am 2026-11-28 entschieden und gemessen: native Dynamik beibehalten, virtuelle Plätze, keine Einstellungsänderung ([Entscheidung 0002](docs/decisions/0002-m2-native-dynamic-workspaces.md)). Keine private Tracker-Manipulation.
- Grenze: Headless-Nachweis ist keine VM-Acceptance. Reale Touchpad-Gesten, Performance, mehrere Monitore und Zusammenarbeit mit anderen Extensions sind noch nicht geprüft. Die ergänzte Gestenanforderung ist unter M3.1/M3.7 erfasst und in M0 anhand des vorhandenen GNOME-51-Source-Codes eingeordnet.

Die abgestimmte TypeScript-/GNOME-51-Development-Baseline ist inzwischen in M1 eingerichtet; verbleibende Nachweise stehen unten. Die separate M1-Test-VM und deren Lifecycle-Acceptance sind am 2026-11-28 nachgewiesen. Die native Workspace-Einstellungsstrategie wird erst vor M2 abgestimmt.

### M2 – Abnahme vom 2026-11-29

Status: **abgenommen; M2.1–M2.8 erfüllt** auf Branch `2-feature/m2-workspace-model`, getesteter Commit `f049e45`. Ein Merge nach `development` erfolgt nur auf ausdrückliche Anweisung.

- Nachweise: frischer Checkout mit `npm ci`, `npm run check` und Paketprüfung; drei VM-Integrationsläufe in GNOME 51.0 (normal 39/39, Fehlstart 8/8, 4/2/1-Szenario 57/57 Prüfungen); manueller Sperrbildschirm-Test und Ausprobieren durch den Nutzer. Details und Kriterienabgleich: [M2-Abnahme](docs/m2-acceptance.md).
- Geänderte Regeln: native Dynamik und virtuelle Plätze (0002), Kürzel/Konfiguration/Modellbasis (0003), Stapel mit Schwerkraft (0004), keine Nutzerreservierungen und E6 (0005); Custom Hot Corners nicht mehr gefordert.
- Grenzen: ein Monitor, GNOME 51.0, keine injizierten Mutter-Fehler, Handler nur funktional geprüft, Shell-interne Kürzel-Schnittstelle, Darstellung erst in M3.

### M1 – Umsetzung vom 2026-11-27

Status: **abgeschlossen; M1.1–M1.7 accepted** (VM-Acceptance am 2026-11-28, siehe [M1-Acceptance-Report](docs/m1-acceptance.md)). Die Acceptance gilt für Revision `5e73252`, nicht für spätere uncommittete M2-Änderungen.

- M1.1/M1.2 abgeschlossen: TypeScript/GJS ausdrücklich angenommen; [Entscheidung, Verantwortungsgrenzen und Werkzeugnachweise](docs/decisions/0001-m1-development-baseline.md) finalisiert. TypeScript 7.0.2, GNOME-Shell-Typdefinitionen 51.0.1 und GJS-Typdefinitionen 5.6.0 sind in [Paketkonfiguration](package.json) und Lockfile exakt gepinnt. Herkunft, Integritätswerte, Lizenzangaben und Entwicklungs-/Laufzeitgrenzen sind dokumentiert. Der M1-Einstieg verwendet keine zusätzlichen Workspace-APIs oder privaten Interfaces. Die Entscheidungen behaupten keine VM-Acceptance.
- M1.3: [minimaler TypeScript-Einstieg](src/extension.ts), Metadaten, strenge Compilerkonfiguration und Packaging-Tool vorhanden. Installation und lokale Prüfungen zunächst aus einer temporären sauberen Quellkopie erfolgreich. Inzwischen auch aus einem echten frischen lokalen Clone von `0f28943` bestanden. Am 2026-11-28 aus frischem Checkout von `5e73252` erneut bestanden; das daraus gebaute ZIP (SHA-256 `6699f9f1…d6cb`) wurde in der Test-VM installiert, registriert und geladen. Abgeschlossen.
- M1.4: [Einstieg](README.md) und [Testanleitung](docs/testing.md) dokumentieren M1-Befehle und die tatsächlichen Ergebnisse. Die saubere Quellkopie enthielt anfangs weder installierte Abhängigkeiten noch Build-Ausgaben oder Git-Daten. Installation mit eigenem npm-Cache und deaktivierten Installationsskripten, `npm run check` und `npm run check:package` bestanden. Der tatsächliche frische lokale Clone von `0f28943` bestätigt inzwischen diesen Einstieg; die VM-Schritte (Deployment, Lifecycle, Deinstallation, Wiederinstallation, Reset) wurden am 2026-11-28 ausgeführt und mit Befehlen, Exitcodes und Ergebnissen im [Acceptance-Report](docs/m1-acceptance.md) festgehalten. Abgeschlossen.
- M1.5 abgeschlossen: [lokale Gesamtkette](package.json) laut ursprünglichem M1-Lauf bestanden: strenges Type-Checking einschließlich `skipLibCheck: false`, 13 Paket-/CLI-Tests, sieben M0-Launcher-Tests, Build und ZIP-/GJS-Syntaxprüfung. Nach dem separat abgesicherten DEFLATE-Fehlerfix bestehen 15 Paket-/CLI-Tests plus sieben Launcher-Tests auch im frischen Clone. Das geprüfte ZIP enthält ausschließlich `metadata.json` und den kompilierten Einstieg `extension.js`. Derselbe Ablauf und erneute Artefaktprüfung bestanden auch aus der sauberen Quellkopie. Die nun 22 lokalen Tests belegen keine M1-VM-Integration; Details und negative Prüfpfade stehen im [Prüfstand](docs/testing.md). Die dokumentierten drei Lifecycle-Testvarianten wurden zusätzlich streng typgeprüft, aber nicht in einer VM ausgeführt.
- M1.6 abgeschlossen: [Entwicklungsworkflow und Review-Checkliste](CONTRIBUTING.md), [Testanleitung](docs/testing.md) und [Arbeitsregeln](AGENTS.md) sind abgeglichen. Die erprobten Befehle `npm ci --ignore-scripts`, `npm run check` und `npm run check:package` sind dokumentiert. Der Workflow unterscheidet lokale Prüfungen, saubere Quellkopie, tatsächlichen Checkout und reale GNOME-Acceptance.
- M1.7 abgeschlossen: separate Libvirt-Domain `workspace-extender-m1-gnome51` (`qemu:///session`, KVM, Fedora Workstation 45, Shell/Mutter 51.0, GJS 1.90.0, Wayland) mit internem Baseline-Snapshot und praktisch erprobtem Reset. Original: Enable/Disable/Enable (ACTIVE → INACTIVE → ACTIVE) manuell und automatisiert, regulärer Gastneustart mit erneutem Laden ohne manuelle Aktivierung, Deinstallation mit Neuanmeldung und Wiederinstallation bestanden. Instrumentierte Fehlervariante: ERROR, `M1_INIT_PROBE`, kein Rückkehrmarker; GNOME rief danach kein `disable()` auf. Zwei synthetische GTK-Wayland-Testfenster behielten bei allen Übergängen Identität, Inhalt, Workspace und Eingabefähigkeit ([Test-Helper](experiments/m1/README.md)). Die Ressourcenfreiheit des M1-Einstiegs ist kein Freigabenachweis für künftige Ressourcen. Historische KVM-/Speicherblocker vom 2026-11-27 sind durch den Aufbau überholt. Details, Hashes und Grenzen im [Acceptance-Report](docs/m1-acceptance.md).

Die dokumentierte lokale Bestandsaufnahme meldet Fedora 45, Shell/Mutter 51.1 und GJS 1.90.1 sowie Wayland. Der M0-PoC und die lokalen M1-Prüfungen sind getrennte Nachweise; eine produktive Kompatibilitätsfreigabe folgt daraus nicht. Die damalige M1-Bestandsprüfung fand ausschließlich den ressourcenfreien M1-Einstieg, Paket-/Launcher-Tests und M2-Spezifikationen, keine produktive M2-Implementierung.

Lokaler Checkout-Nachweis aus dem M1-Bericht: `git clone --no-local` von `0f28943f27d00c9d7600156968c5f27c603f680e`, anfangs ohne Abhängigkeiten oder Ausgaben. Installation von 44 gesperrten Paketen mit eigenem Cache nach Netzwerkfreigabe bestanden; `npm run check` (15 Paket-/CLI-Tests, sieben Launcher-Tests, Type-Checking, Build, ZIP) und `npm run check:package` bestanden; Clone-Working-Tree anschließend sauber. Die vier hier geführten Plan-/VM-Dokumente waren damals noch nicht versioniert und nicht Teil dieses Clone-Nachweises. Details einschließlich anfänglichem DNS-Fehlschlag und Artefakt-Hash stehen im [Testprotokoll](docs/testing.md#frischer-lokaler-clone-nach-dem-paketfehlerfix).

Zusätzlicher Prüfnachweis aus dem Hauptchat: `npm run check:package` bestanden und alle vier Quellhashes des gespeicherten M0-Nachweises stimmen überein. Das bestätigt Artefaktprüfung und die Zuordnung des historischen PoC-Nachweises zum Quellbestand, keinen neuen GNOME-Lauf.

Damals vorgesehene Schritte nach M1: Test-Helper und Acceptance-Dokumente nach Freigabe versionieren; danach die offenen M2-Entscheidungen klären. Die M1-Acceptance autorisiert keinen M2-Code und gilt nicht für dessen uncommittete Änderungen.
