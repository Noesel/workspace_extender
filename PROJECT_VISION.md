# Projektvision und Entwicklungsplan – Dynamische GNOME-Workspaces

## 1. Vision

Das Projekt soll eine GNOME-Erweiterung schaffen, die virtuelle Desktops nicht nur als eindimensionale Reihe oder starres zweidimensionales Raster organisiert, sondern als flexible, zweidimensionale Workspace-Struktur.

Die horizontale Ebene dient der Organisation verschiedener Arbeitsbereiche. Innerhalb jedes horizontalen Arbeitsbereichs können unabhängig voneinander beliebig viele vertikale Workspaces angelegt werden. Dadurch kann die Desktop-Struktur mit den tatsächlichen Anforderungen des Nutzers wachsen und sich an unterschiedliche Arbeitsweisen anpassen.

Langfristig soll die Erweiterung nicht nur die Organisation und Navigation zwischen virtuellen Desktops verbessern, sondern auch die automatische Zuordnung von Anwendungen zu Arbeitsbereichen und die Wiederaufnahme einer Arbeitsumgebung nach einem Neustart ermöglichen.

Das Projekt soll von Beginn an so entwickelt werden, dass es langfristig wartbar, verständlich, erweiterbar und zuverlässig ist. Perspektivisch soll daraus ein öffentliches Open-Source-Projekt entstehen, das auch von anderen Entwicklern und der Community weiterentwickelt werden kann.

## 2. Funktionale Vision

### 2.1 Flexible zweidimensionale Workspace-Struktur

GNOME-Workspaces sollen sowohl horizontal als auch vertikal organisiert werden können.

- Horizontale Arbeitsbereiche sollen dynamisch angelegt und erweitert werden können.
- Jeder horizontale Arbeitsbereich soll eine unabhängige Anzahl vertikaler Workspaces besitzen können.
- Die Struktur soll nicht auf ein rechteckiges Raster beschränkt sein.
- Neue Workspaces sollen während der Nutzung dynamisch erstellt werden können, vergleichbar mit dem bestehenden Workflow über Custom Hot Corners.
- Das Erweitern eines Arbeitsbereichs soll nicht erfordern, dass andere Arbeitsbereiche ebenfalls erweitert werden.
- Fenster sollen zwischen Workspaces verschoben und direkt auf neu angelegte Workspaces übertragen werden können.
- Die Navigation soll sowohl zwischen horizontalen Arbeitsbereichen als auch zwischen den vertikalen Workspaces eines Arbeitsbereichs möglich sein.

#### Beispiel

```text
Horizontale Arbeitsbereiche

AI Agents          Development        Organisation
────────────       ─────────────      ────────────
Claude             VS Code 1          Thunderbird
Codex              VS Code 2          Obsidian
ChatGPT            VS Code 3
Gemini

    ↕                   ↕                  ↕

              ← Navigation →
```

Jeder Eintrag repräsentiert einen eigenständigen virtuellen Desktop. Die dargestellten Anwendungen und Arbeitsbereiche dienen ausschließlich als Beispiel. Anzahl, Inhalt und Anordnung sollen nicht fest vorgegeben sein.

Die genaue Bedienung, automatische Bereinigung leerer Workspaces, Navigation an den Grenzen eines Arbeitsbereichs und Darstellung der Übersicht sind im weiteren Entwicklungsprozess zu konkretisieren.

#### Ergänzte Anforderung: optionale zweidimensionale Touchpad-Gesten

Sofern technisch mit vertretbarem Grafik- und Wartungsaufwand realisierbar, soll die Navigation mit einer Drei-Finger-Touchpad-Geste flüssig in beiden Achsen erfolgen können. Diagonale Bewegung soll einen direkten räumlichen Übergang ermöglichen. Verbleibender Bewegungsschwung soll nach dem Loslassen gegebenenfalls über weitere vorhandene Workspaces tragen, beispielsweise diagonal nach oben und bei ausreichender Geschwindigkeit weiter nach links oben.

Die Gestenfunktion muss ein- und ausschaltbar sein; ihre Empfindlichkeit soll einstellbar sein, damit sie während der Erprobung gezielt genutzt und bei unzuverlässigem Verhalten abgeschaltet werden kann. Das Verhalten an fehlenden Feldern einer ungleichmäßigen Anordnung, das Einrasten, Abbrechen einer Geste, natürliche Scrollrichtung und Konflikte mit GNOMEs vorhandenen Gesten sind noch zu konkretisieren. Eine Voreinstellung ist damit nicht festgelegt.

Das Beispiel mit vier Feldern in einer Reihe und zwei in einer anderen beschreibt den gewünschten räumlichen Bewegungsablauf, keine feste Rastergröße. Die grafische Machbarkeit und Performance sind praktisch zu prüfen; eine aufwendige Darstellung wird nicht ohne erneute Abstimmung vorausgesetzt.

### 2.2 Langfristiges Ziel: Automatische Anwendungszuordnung

Obwohl die horizontale Workspace-Struktur dynamisch bleiben soll, sollen Nutzer festlegen können, in welchem horizontalen Arbeitsbereich bestimmte Anwendungen geöffnet werden.

Beispielsweise könnte festgelegt werden, dass neu geöffnete VS-Code-Fenster automatisch dem zweiten horizontalen Arbeitsbereich zugeordnet werden. Dort können mehrere VS-Code-Instanzen auf unterschiedlichen vertikalen Workspaces organisiert werden. KI-Agenten könnten entsprechend in einem anderen horizontalen Arbeitsbereich zusammengefasst werden.

Die automatische Zuordnung soll die dynamische Organisation ergänzen, nicht einschränken.

Die genaue Identifikation von Anwendungen und Fenstern, das Verhalten beim Öffnen mehrerer Fenster, der Umgang mit verschobenen oder entfernten Arbeitsbereichen sowie die Konfiguration der Zuordnungsregeln sind noch zu definieren.

### 2.3 Langfristiges Ziel: Wiederherstellung von Desktop-Sitzungen

Nach dem Herunterfahren und erneuten Starten des Computers soll die zuvor verwendete Arbeitsumgebung möglichst vollständig wiederhergestellt werden können.

Die Vision umfasst insbesondere:

- Wiederherstellung der horizontalen und vertikalen Workspace-Struktur.
- Erneutes Öffnen zuvor verwendeter Anwendungen und Fenster.
- Wiederherstellung ihrer Zuordnung zu den jeweiligen Workspaces.
- Möglichst nahtlose Fortsetzung der vorherigen Arbeitsumgebung.

Dabei ist zu unterscheiden zwischen der Wiederherstellung der Desktop-Organisation und der Wiederherstellung des internen Zustands einzelner Anwendungen. Ob beispielsweise ein Editor seine Projekte, ein Browser seine Tabs oder ein KI-Agent eine laufende Aufgabe wiederherstellen kann, hängt von den Fähigkeiten der jeweiligen Anwendung ab.

Eine vollständige Wiederherstellung beliebiger laufender Prozesse nach einem regulären Herunterfahren ist nicht als gesicherte Funktion vorauszusetzen.

Sofern GNOME bereits geeignete native Funktionen bereitstellt oder diese künftig einführt, soll zunächst geprüft werden, inwieweit sie verwendet werden können. Eine eigene Implementierung soll nur dort in Betracht gezogen werden, wo sie für die angestrebte Funktionalität tatsächlich erforderlich ist.

Die Session-Wiederherstellung ist ein langfristiges, von der grundlegenden Workspace-Verwaltung getrenntes Entwicklungsziel.

## 3. Qualitätsanforderungen

Die folgenden Anforderungen sind grundlegende Projektziele und sollen während der gesamten Entwicklung berücksichtigt werden. Sie sind keine nachträglichen Optimierungsmaßnahmen.

### 3.1 Wartbarkeit (Maintainability)

- Der Quellcode soll verständlich, konsistent und leicht nachvollziehbar sein.
- Komponenten sollen klar abgegrenzte Verantwortlichkeiten besitzen.
- Änderungen und Fehlerbehebungen sollen möglichst lokal vorgenommen werden können, ohne unnötige Auswirkungen auf andere Funktionen.
- Unnötige Komplexität, redundanter Code und schwer nachvollziehbare Abhängigkeiten sollen vermieden werden.
- Technische Entscheidungen sollen begründet und nachvollziehbar bleiben.
- Die Wartung soll langfristig nicht vom Wissen einer einzelnen Person abhängen.

### 3.2 Struktur und Erweiterbarkeit (Structure and Extensibility)

- Das Projekt soll eine klare und nachvollziehbare Architektur besitzen.
- Workspace-Verwaltung, Benutzerinteraktion, Anwendungszuordnung und Session-Wiederherstellung sollen als getrennte Verantwortungsbereiche betrachtet werden.
- Neue Funktionen sollen möglichst ergänzt werden können, ohne bestehende Kernfunktionen grundlegend umzubauen.
- Abhängigkeiten von GNOME und versionsspezifische Besonderheiten sollen möglichst klar abgegrenzt werden.
- Die Architektur soll sich an tatsächlichen Anforderungen orientieren und keine unnötigen Abstraktionen vorwegnehmen.

### 3.3 Dokumentation (Documentation)

Eine hochwertige Dokumentation soll integraler Bestandteil des Projekts sein.

Sie soll insbesondere folgende Fragen beantworten:

- Welches Problem löst die Erweiterung und wie wird sie verwendet?
- Wie wird sie installiert, konfiguriert und aktualisiert?
- Wie ist das Projekt strukturiert und wie arbeiten seine Komponenten zusammen?
- Wie wird die Entwicklungsumgebung eingerichtet?
- Wie können Tests ausgeführt und neue Funktionen implementiert werden?
- Warum wurden relevante technische Entscheidungen getroffen?
- Welche GNOME-Versionen werden unterstützt und welche Einschränkungen sind bekannt?
- Wie können externe Entwickler zum Projekt beitragen?

Die Dokumentation soll gemeinsam mit dem Quellcode weiterentwickelt werden und den tatsächlichen Implementierungsstand widerspiegeln. Kommentare und Schnittstellenbeschreibungen sollen insbesondere dort helfen, wo der Code allein die Gründe oder Randbedingungen einer Implementierung nicht ausreichend erklärt.

### 3.4 Testbarkeit und Zuverlässigkeit (Testability and Reliability)

Das Projekt soll von Beginn an auf eine hohe Testbarkeit ausgelegt sein.

- Kernfunktionen und relevante Zustandsänderungen sollen automatisiert getestet werden können.
- Neben regulären Anwendungsfällen sollen Grenzfälle, Fehlerfälle und unerwartete Zustände berücksichtigt werden.
- Das Zusammenspiel mit GNOME soll unter realistischen Bedingungen geprüft werden.
- Behobene Fehler sollen nach Möglichkeit durch Regressionstests abgesichert werden.
- Änderungen sollen überprüfbar sein, bevor sie in eine veröffentlichte Version übernommen werden.
- Das Aktivieren, Deaktivieren und Aktualisieren der Erweiterung soll die bestehende Desktop-Umgebung nicht unnötig beeinträchtigen.
- Benutzerfenster und Arbeitsumgebungen sollen vor unbeabsichtigtem Verlust geschützt werden.

Besonders relevante Testszenarien sind unterschiedlich lange Workspace-Spalten, dynamisches Anlegen und Verschieben, Navigation, Anwendungszuordnung, Neustarts sowie Änderungen an der GNOME-Umgebung.

Konkrete Testwerkzeuge, Coverage-Ziele und automatisierte Qualitätsprüfungen sind im Rahmen der technischen Planung festzulegen. Hohe Testabdeckung allein soll nicht als Nachweis für Zuverlässigkeit gelten.

### 3.5 Langfristige GNOME-Kompatibilität

Die Erweiterung soll mit dem Ziel entwickelt werden, auch bei zukünftigen GNOME-Versionen nutzbar beziehungsweise mit vertretbarem Aufwand anpassbar zu bleiben.

- Abhängigkeiten von GNOME-Schnittstellen sollen nachvollziehbar dokumentiert werden.
- Versionsabhängige Implementierungsdetails sollen möglichst von der eigentlichen Workspace-Logik getrennt bleiben.
- Änderungen an GNOME sollen möglichst keine vollständige Neuimplementierung der Erweiterung erfordern.
- Kompatibilitätsprobleme sollen durch geeignete Tests möglichst frühzeitig erkannt werden.
- Unterstützte Versionen und bekannte Einschränkungen sollen transparent kommuniziert werden.

Eine pauschale Garantie für zukünftige GNOME-Versionen ist nicht möglich. Das Qualitätsziel besteht deshalb darin, notwendige Anpassungen möglichst einfach, nachvollziehbar und zuverlässig durchführen zu können.

## 4. Entwicklungsplan

Die folgenden Schritte beschreiben eine mögliche fachliche Reihenfolge. Sie stellen keine verbindliche Festlegung von Versionen, Zeitplänen, Technologien oder Implementierungsdetails dar. Qualitätssicherung und Dokumentation begleiten alle Phasen.

### Phase 1 – Anforderungen und technische Machbarkeit

- Die gewünschte Workspace-Struktur und die wichtigsten Bedienabläufe konkretisieren.
- Prüfen, welche GNOME-Schnittstellen die erforderlichen Workspace-Operationen ermöglichen.
- Bestehende GNOME-Funktionen und Erweiterungen hinsichtlich geeigneter Lösungsansätze untersuchen.
- Technische Einschränkungen und Kompatibilitätsrisiken identifizieren.
- Die Kernfunktionalität in einem kleinen technischen Prototyp validieren.

**Ziel:** Nachweisen, dass die flexible zweidimensionale Workspace-Verwaltung zuverlässig realisierbar ist.

### Phase 2 – Projektgrundlage und dynamische Workspace-Verwaltung

- Eine verständliche, wartbare Projektstruktur entwickeln.
- Eine geeignete Entwicklungs- und Testumgebung etablieren.
- Dynamische horizontale Arbeitsbereiche und unabhängig erweiterbare vertikale Workspaces implementieren.
- Navigation und das Verschieben von Fenstern zwischen bestehenden und neu angelegten Workspaces umsetzen.
- Die grundlegenden Funktionen dokumentieren und automatisiert absichern.

**Ziel:** Eine zuverlässig nutzbare Kernfunktionalität für die dynamische Workspace-Organisation.

### Phase 3 – Bedienung und Alltagstauglichkeit

- Die Bedienung der dynamischen Workspace-Struktur weiterentwickeln.
- Eine geeignete Darstellung der zweidimensionalen Anordnung erarbeiten.
- Typische Arbeitsabläufe und Grenzfälle in der praktischen Nutzung überprüfen.
- Erkenntnisse aus der Nutzung in Funktionalität, Dokumentation und Tests einfließen lassen.

**Ziel:** Eine intuitive und stabile Erweiterung, die sich im täglichen Einsatz bewährt.

### Phase 4 – Automatische Anwendungszuordnung

- Anforderungen an die Zuordnung von Anwendungen zu horizontalen Arbeitsbereichen konkretisieren.
- Die automatische Zuordnung unabhängig von einer starren Workspace-Anordnung ermöglichen.
- Das Zusammenspiel mit dynamisch angelegten und veränderten Arbeitsbereichen prüfen.
- Konfiguration, Verhalten und Einschränkungen dokumentieren und testen.

**Ziel:** Anwendungen können entsprechend den individuellen Arbeitsabläufen automatisch organisiert werden.

### Phase 5 – Session-Wiederherstellung

- Native GNOME-Funktionen und die Wiederherstellungsfähigkeiten einzelner Anwendungen evaluieren.
- Festlegen, welche Teile einer Arbeitsumgebung zuverlässig gespeichert und wiederhergestellt werden können.
- Die Wiederherstellung der Workspace-Struktur und der Anwendungszuordnungen entwickeln und testen, soweit technisch möglich.
- Grenzen der Wiederherstellung transparent dokumentieren.

**Ziel:** Nach einem Neustart soll die vorherige Arbeitsumgebung möglichst vollständig wieder nutzbar sein.

### Phase 6 – Öffentliche Bereitstellung und langfristige Weiterentwicklung

- Die Erweiterung und ihre Dokumentation für die öffentliche Nutzung vorbereiten.
- Einen nachvollziehbaren Prozess für externe Beiträge, Fehlerberichte und Verbesserungen etablieren.
- Die Kompatibilität mit unterstützten GNOME-Versionen überprüfen.
- Die langfristige Wartung und Weiterentwicklung des Projekts ermöglichen.

**Ziel:** Ein öffentliches, nachvollziehbares und gemeinschaftlich erweiterbares Open-Source-Projekt.

## 5. Open-Source- und Community-Vision

Langfristig soll das Projekt in einem öffentlichen Repository bereitgestellt werden. Andere Entwickler sollen den Quellcode verstehen, Fehler beheben, neue Funktionen beitragen und die Erweiterung an zukünftige GNOME-Versionen anpassen können.

Dafür sollen insbesondere folgende Voraussetzungen geschaffen werden:

- Verständliche Architektur und einheitliche Codequalität.
- Ausreichende Benutzer- und Entwicklerdokumentation.
- Ein nachvollziehbarer Einstieg in die lokale Entwicklung.
- Reproduzierbare Tests und transparente Qualitätsanforderungen.
- Ein dokumentierter Prozess für Beiträge und Fehlerberichte.
- Eine nachvollziehbare Entwicklungsgeschichte und transparente technische Entscheidungen.
- Eine geeignete Open-Source-Lizenz, deren konkrete Auswahl noch aussteht.

Die öffentliche Bereitstellung soll nicht erst Anlass sein, das Projekt wartbar zu gestalten. Die Voraussetzungen für externe Beiträge sollen bereits während der Entwicklung mitgedacht werden.

## 6. Bewusst offene Entscheidungen

Dieses Dokument beschreibt die Produktvision und die angestrebten Qualitätsmerkmale. Es soll keine noch nicht abgestimmten technischen Entscheidungen vorwegnehmen.

Im weiteren Projektverlauf sind insbesondere zu klären:

- Projektname, Lizenz und konkrete Repository-Plattform.
- Programmiersprache, Architektur, Komponentenstruktur und technische Abhängigkeiten.
- Konkrete GNOME-Schnittstellen und Umgang mit Versionsunterschieden.
- Bedienkonzept, Tastenkombinationen und grafische Darstellung.
- Regeln für das Anlegen, Entfernen und Zuordnen von Workspaces.
- Umfang und technische Umsetzung der Session-Wiederherstellung.
- Testwerkzeuge, Qualitätsmetriken und Automatisierung der Entwicklungsprozesse.
- Unterstützte GNOME-Versionen und langfristige Support-Strategie.
- Veröffentlichungsmodell, Versionierung und Community-Prozesse.

Diese Entscheidungen sollen auf Basis der Anforderungen, technischer Erkenntnisse und praktischer Erfahrungen getroffen, begründet und dokumentiert werden.

## 7. Erfolgskriterien der Projektvision

Die Vision ist erreicht, wenn die Erweiterung eine dynamische, nicht rechteckig begrenzte zweidimensionale Workspace-Organisation ermöglicht, sich im täglichen Einsatz zuverlässig nutzen lässt und langfristig um Anwendungszuordnung und technisch realisierbare Session-Wiederherstellung ergänzt werden kann.

Gleichzeitig soll das Projekt so verständlich, strukturiert, dokumentiert und getestet sein, dass auch andere Entwickler es eigenständig weiterentwickeln und bei Veränderungen der GNOME-Plattform anpassen können.
