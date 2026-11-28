# M2 – Dynamischer Workspace-Kern

Status: **gemeinsam geplant; ergänzende Entscheidungen offen; nicht implementiert**.

Grundlage: [Projektvision](../PROJECT_VISION.md) und [Implementierungsplan](../IMPLEMENTATION_PLAN.md). Die folgenden vereinbarten Produktentscheidungen stammen aus der gemeinsamen Planung. Ausdrücklich als Vorschlag bezeichnete Ergänzungen sind noch nicht beschlossen. Die Work Packages M2.1–M2.8 bleiben bis zur tatsächlichen Acceptance offen.

## Voraussetzungen und Umfang

M0 ist abgeschlossen: native Grundoperationen und der Konflikt mit GNOMEs automatischer Workspace-Verwaltung sind im isolierten PoC nachgewiesen. Daraus folgt noch keine produktive Synchronisations- oder Bereinigungsstrategie. M1.1/M1.2/M1.5/M1.6 sind abgeschlossen; der frische lokale Clone ist inzwischen nachgewiesen, die vollständige M1-Acceptance in der separaten GNOME-51-Wayland-VM bleibt offen. Diese Planung ersetzt keinen fehlenden Nachweis. TypeScript/GJS ist abgestimmt; eine konkrete M2-Architektur ist nicht angenommen.

Eine **Spalte** ist ein vertikaler Stapel von Workspaces innerhalb eines Arbeitsbereichs. Mehrere Spalten stehen horizontal nebeneinander. Links/rechts wechselt zwischen Spalten, hoch/runter innerhalb einer Spalte. Spalten dürfen unterschiedlich lang sein.

M2 umfasst Modell, native Anbindung, dynamisches Erstellen und Bereinigen, individuelle Spaltenreservierung, Umordnen ganzer Spalten, Navigation, Fensterverschiebung und sicheren Lifecycle. Kernbefehle und Konfiguration müssen über einen vor der betroffenen M2-Implementierung noch festzulegenden Entwicklungs-/Testzugang ausführbar sein. Tastenkombinationen, Hot-Corner-Anbindung, Übersicht und grafische Einstellungen bleiben M3. Programmzuordnung, Startprogramme und die programmbezogene Neuordnung vorhandener Fenster gehören gemeinsam zu M4. Wiederherstellung nach Abmeldung oder Neustart bleibt M5.

## Vereinbarte Produktentscheidungen

| Thema | Vereinbartes Verhalten |
| --- | --- |
| Horizontaler Wechsel | Drei einstellbare Modi: zuletzt verwendeter Workspace der Zielspalte; gleiche Zeile mit Begrenzung auf die letzte vorhandene Zeile; Wechsel nur bei vorhandener gleicher Zeile. Standard: zuletzt verwendeter Workspace je Spalte, beim ersten Besuch der oberste. |
| Navigation am Rand | Einstellbar: am Rand stoppen oder zyklisch wechseln. Standard: stoppen. Rechts von der letzten Spalte liegt der Neue-Spalte-Platz (GNOMEs leerer End-Workspace, entschieden 2026-11-28 „wie GNOME“); er ist der rechte Rand. Richtungsnavigation erzeugt keine Spalten; oben auf einem Stapel mit belegtem obersten Workspace entsteht beim Betreten just-in-time ein nativer Workspace ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). |
| Dynamik je Spalte | GNOMEs native Dynamik bleibt aktiv; die Extension ändert keine Einstellung ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Oben auf jedem Stapel gibt es einen virtuellen leeren Platz, der beim Hineinwechseln synchron erzeugt, einsortiert und aktiviert wird. Leere, nicht aktive Workspaces entfernt GNOME selbst; die Extension entfernt keine Workspaces. Spalten wachsen und schrumpfen unabhängig. |
| Bedeutung von leer | GNOMEs eigene Regel gilt (gemessen in GNOME 51): Fenster „auf allen Workspaces“ zählen nicht; minimierte Fenster und Dialoge zählen als belegt. Fehlender Fensterfokus ist kein Löschgrund. |
| Dauerhafte Spalten | Für M2 gestrichen ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)): Ein Stapel existiert, solange er Fenster hat; der letzte verbleibende Stapel bleibt immer erhalten. Wiedervorlage mit Programmzuordnungen in M4. |
| Erste Übernahme | Beim allerersten Einschalten vorhandene native Workspaces in ihrer bestehenden Reihenfolge als eine vertikale Spalte übernehmen. Fenster bleiben auf ihren Workspaces. |
| Spalten umordnen | Ganze Spalten verschieben können. Ihre Workspaces bleiben derselben Spalte zugeordnet. Umgesetzt mit Super+Ctrl+Alt+Links/Rechts (2026-11-29, in GNOME 51 frei, VM-Test bestanden). |
| Neues Ziel rechts | Ein Fenster gezielt auf einen neuen Desktop rechts verschieben können und dem Fenster folgen. Von der letzten Spalte aus genügt „Fenster nach rechts verschieben“: Es landet auf dem Neue-Spalte-Platz, der dadurch zur neuen Spalte wird. Die Einfügeposition zwischen bestehenden Spalten (E1) ist noch offen. |
| Stapel mit Schwerkraft | Spalten sind Stapel auf einem gemeinsamen Boden; neue Workspaces kommen oben drauf, leere fallen weg und der Rest rutscht nach ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)). Einfügen unter die Basis ist gestrichen. |
| Programmzuordnungen | Spalten mit festgelegten Startprogrammen/Programmzuordnungen sollen auch leer erhalten bleiben. M2 berücksichtigt diese Schutzregel im Modell; Erkennung und automatische Zuordnung der Programme folgen in M4. |
| Zusätzliche dynamische Spalten | Eine Spalte entfällt, sobald GNOME ihren letzten nativen Workspace entfernt hat, außer sie ist die letzte verbleibende. |
| Fenster verschieben | Bestehende und neu angelegte Ziele unterstützen. Nach erfolgreichem Verschieben wird das Ziel aktiv und die Ansicht folgt dem Fenster. |
| Kurz deaktivieren und wieder aktivieren | Bisherige Spaltenaufteilung innerhalb derselben GNOME-Sitzung erhalten, soweit die betreffenden Workspaces noch vorhanden sind; zwischenzeitliche Änderungen abgleichen. Keine Anwendungen neu starten. |

Die einstellbaren Regeln müssen in M2 ohne grafische Einstellungsoberfläche gezielt gesetzt und getestet werden können. M0/M1 legen dafür noch keinen konkreten Speicherort, Befehlszugang oder Modell-Testläufer fest. Die gewünschte Dynamik orientiert sich fachlich am GNOME-Workflow; damit ist keine technische Gleichwertigkeit mit GNOMEs nativer Verwaltung nachgewiesen.

## Entscheidungsstand und ergänzende Vorschläge

E1 und E2 wurden teilweise beziehungsweise vollständig entschieden; die Reservierung der allerersten übernommenen Spalte ist dadurch noch nicht festgelegt. Verbleibende Produktfragen vor der betroffenen Implementierung klären; technische Details anhand von M0 konkretisieren:

| ID | Entscheidung / verbleibende Klärung | Betrifft |
| --- | --- | --- |
| E1 | Entschieden: Erstübernahme als eine Spalte, Extensibility nach oben und Umordnen ganzer Spalten. Neue Spalte rechts: am rechten Rand über den Neue-Spalte-Platz; bei vorhandenem Nachbarn per eigenem Kürzel direkt rechts der aktuellen Spalte, Nachbarn rücken weiter ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)). Standardbelegung Super+Ctrl+Shift+Rechts, umgesetzt und im VM-Test bestanden. | M2.2–M2.4, M2.6 |
| E2 | Für M2 gestrichen ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)); Wiedervorlage in M4. Das Modell behält einen getesteten Schutzwert als Grundlage für programmgebundene Spalten. | M2.1, M2.3, M2.4 |
| E3 | Durch [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md) gelöst: GNOME entfernt leere Workspaces nach dem Verlassen (gemessen ca. 15 ms) und schützt den aktiven. Neue Ziele werden im selben synchronen Schritt aktiviert oder belegt, weil GNOME nicht aktive leere Workspaces sofort entfernt. | M2.3, M2.4, M2.6 |
| E4 | Entschieden 2026-11-28: Wurde der zuletzt verwendete Workspace entfernt, beim nächsten Spaltenwechsel die Basis (unterster noch vorhandener Workspace, [Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)) verwenden. Im strikten Zeilenmodus einen unmöglichen Wechsel unterlassen und keine Spalten überspringen. Zyklische horizontale Navigation verwendet denselben Spaltenwechselmodus. | M2.5 |
| E5 | Durch [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md) gelöst: GNOMEs Leerstandsregel gilt (siehe „Bedeutung von leer“). Offen nur: Fenster auf Nebenmonitoren, nicht sicher verschiebbare Fenstertypen mit nachvollziehbarem Ergebnis ablehnen. | M2.2, M2.4, M2.6 |
| E6 | Entschieden 2026-11-29 ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)): Ein extern entstandener Workspace kommt in den Stapel seines nativen Vorgängers, direkt darüber; ein neuer leerer Workspace am Ende ist der Neue-Spalte-Platz. Nichts wird verschoben. Entfernte oder umsortierte Workspaces werden über ihre Identität abgeglichen. | M2.2, M2.7 |
| E7 | Entschieden 2026-11-28 (M2.7): Beim Deaktivieren bleiben native Workspaces und Fenster bestehen; eigene Verbindungen werden freigegeben, Einstellungen müssen nicht zurückgesetzt werden. Die Spaltenaufteilung bleibt innerhalb derselben Shell-Sitzung im Speicher des Extension-Moduls erhalten: nur Modell-IDs und native Workspace-Referenzen, keine Fenstertitel oder Anwendungsinhalte, nichts auf der Festplatte. Beim Wiederaktivieren, auch nach der Bildschirmsperre, wird sie mit dem aktuellen Bestand abgeglichen. Nach Abmelden oder Shell-Neustart beginnt eine neue Erstübernahme. | M2.2, M2.7 |

Programmbezogener Schutz ist vor M4 eine Modellregel für die spätere Integration. Keine automatische Programmzuordnung vorziehen. Nutzerreservierungen sind für M2 gestrichen ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)).

Zusätzlich offen, ohne neue E-Nummern oder vorweggenommene Entscheidung:

| Frage | Optionen / Auswirkung | Vor Umsetzung |
| --- | --- | --- |
| Native dynamische Workspaces | Entschieden 2026-11-28: native Dynamik beibehalten, virtuelle Plätze, keine Einstellungsänderung ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Neues Risiko für M3-Gesten: nicht aktive leere Ziele entfernt GNOME sofort. | M2.2–M2.4/M2.7, M3 |
| Test-/Befehlszugang und Konfiguration | Entschieden 2026-11-28 ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)): GSettings-Schema der Extension, per `gsettings` setzbar; GNOMEs Workspace-Kürzel werden übernommen (`setCustomKeybindingHandler()` in GNOME 51 verifiziert, [Ergebnis](m2-keybindings-results.json)). Modelltests laufen über `npm run test:model` mit `src/workspaceModel.ts`. Offen: Identifikation reservierter Spalten im Schema. | vor M2.2/M2.5 |
| Erstspalte | Entfällt mit [Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md): Es gibt keine Reservierung; die letzte verbleibende Spalte bleibt immer erhalten. | – |


## Abgrenzung zu M4: programmbezogene Neuordnung

Der Nutzer bezeichnet mit „Reset“ eine regelbasierte Neuordnung bereits vorhandener Programmfenster:

- Ein Programm einer Zielspalte zuordnen können, beispielsweise VS Code der Entwickler-Spalte.
- Auf einen Neuordnen-Befehl passende, anderweitig verteilte Instanzen/Fenster wieder in diese Zielspalte einsortieren.
- Je zurücksortiertem Fenster einen eigenen Workspace verwenden und diese oberhalb der bereits vorhandenen Ziel-Workspaces stapeln.
- Bestehende Fenster und ihre Inhalte erhalten. Der Befehl startet keine Anwendungen neu und stellt keine Prozesse wieder her.

**Vereinbart am 2026-11-27:** Programmzuordnung und die darauf aufbauende Neuordnung werden gemeinsam in M4 geplant und umgesetzt. M2 bleibt beim Workspace-Kern. Der Neuordnen-Befehl wird als M4.7 im [Implementierungsplan](../IMPLEMENTATION_PLAN.md) geführt; er setzt bestehende Fenster anhand ihrer Programmzuordnung um. Ein pauschales Reset aller Einstellungen ist damit nicht vereinbart.

Bei der weiteren Planung konkretisieren: Regel für ein ganzes Programm oder zusätzlich einzelne Fenster; stabile Programmidentifikation; Reihenfolge mehrerer zurücksortierter Fenster; Umgang mit bereits passenden Fenstern, fehlenden Zielspalten, Dialogen und sich während der Neuordnung ändernden Fenstern. Ein belegtes Fenster beziehungsweise ein Workspace darf bei Fehlschlag nicht verloren gehen.

## Zustandsinvarianten und Fehlerverhalten

- Im erfolgreich abgeglichenen Zustand gehört jeder verwaltete native Workspace genau einer logischen Zelle. Logische Identität, Spaltenzugehörigkeit und aktueller nativer Index werden nicht gleichgesetzt.
- Mindestens eine Spalte und mindestens ein Workspace bleiben erreichbar. Jede verbleibende Spalte besitzt nach abgeschlossener Bereinigung einen leeren End-Workspace. Der aktuell genutzte leere Workspace darf zusätzlich bestehen.
- Erweitern oder Bereinigen einer Spalte verändert die Workspace-Anzahl anderer verbleibender Spalten nicht. Reservierte und später programmgebundene Spalten sind vor automatischer Entfernung geschützt.
- Laufende Befehle, verspätete Signale und automatische Bereinigung dürfen weder doppelte Zuordnungen noch Operationen auf ungültigen Referenzen erzeugen. Übergangszustände und Zeitpunkt des Abgleichs ausdrücklich dokumentieren.
- Bei teilweisem Fehlschlag den tatsächlich vorhandenen Zustand neu erfassen und sicher abgleichen. Kein destruktives Zurückrollen durch Entfernen belegter Workspaces. Fehler sichtbar erhalten; Fehlergrenzen sind Teil des dokumentierten Kern-Interfaces.

Die Invarianten beschreiben die Anforderungen an die Umsetzung. Die konkrete Synchronisationsstrategie und benötigte APIs anhand des PoC und der M1-Verantwortungsgrenzen gesondert bewerten und abstimmen; M1 nimmt diese M2-Architektur nicht vorweg.

## Work Packages und Acceptance

### M2.1 – GNOME-unabhängiges Modell

Eingang: M1-Architekturentscheidung; Reservierungsregeln E2 vor ihrer Implementierung geklärt.

Umfang: Spalten, Zellen, stabile Identitäten, aktive Position, letzte Position je Spalte, Reservierung und konfigurierbare Navigation modellieren. Keine konkreten GNOME-Objekte im fachlichen Modell voraussetzen.

Acceptance: Ungleich lange Spalten und Änderungen daran erhalten die Invarianten. Ungültige Ziele und Konfigurationen haben definierte Ergebnisse. Drei horizontale Modi und beide Randmodi sind unabhängig von GNOME testbar. Keine leeren Abstraktionen für spätere Programmstarts oder Session-Restoration einführen.

### M2.2 – Native Anbindung und Abgleich

Eingang: M2.1, in M0 belegte APIs und bestätigte Regeln E1/E5/E6.

Umfang: Bestand erfassen, native Referenzen zuordnen und eigene/externe Ereignisse abgleichen. Kurzfristige Änderungen zusammenführen, ohne reentrante Endlosschleifen zu erzeugen. Adapter-Ergebnisse und Fehler nachvollziehbar an das Modell melden.

Acceptance: Hinzufügen, Entfernen und Umsortieren nativer Workspaces führt nach Abgleich zu gültigen Zuordnungen. Ungültig gewordene Referenzen und native Fehlerfälle sind getestet. Bereits vorhandene Fenster bleiben bei der Übernahme erhalten.

### M2.3 – Horizontale Arbeitsbereiche

Eingang: M2.1/M2.2 und bestätigte Regeln E1–E3.

Umfang: Spalte gezielt mit erstem leerem Workspace anlegen; beim Verschieben auf ein neues Ziel rechts eine neue Spalte erzeugen können. Spalten einzeln reservieren und ganze Spalten umordnen. Reservierung konfigurieren können, ohne M4 vorauszusetzen.

Acceptance: Neue Spalte ist erreichbar und während ihrer Erstellung nutzbar. Andere Spalten behalten ihre Workspaces. Einzelne Reservierungen schützen vor automatischem Entfernen und begrenzen zusätzliche dynamische Spalten nicht. Beim Umordnen bleiben Spaltenidentitäten, Workspace-Zugehörigkeit und Reservierungen erhalten. Programmbezogenen Schutz im Modell testen; keine Startprogramme implementieren.

### M2.4 – Dynamische Erweiterung und Bereinigung

Eingang: M2.1–M2.3 und bestätigte Leerstands-, Reservierungs- und Bereinigungsregeln E1–E3/E5.

Umfang: Virtuellen leeren Platz je Spalte beim Betreten nativ erzeugen, GNOMEs native Entfernung leerer Workspaces abgleichen und unreservierte Spalten ohne native Workspaces aus dem Modell entfernen. Die Extension entfernt selbst keine Workspaces.

Acceptance: Den virtuellen Platz betreten, Fenster dorthin verschieben und danach genau einen neuen virtuellen Platz darüber erhalten. Fenster entfernen; GNOMEs Entfernung betrifft im Modell nur die betroffene Spalte. Aktive leere Workspaces, geschützte Spalten und laufende Fensteroperationen bleiben sicher. Erneute Bereinigung eines stabilen Zustands ändert nichts.

### M2.5 – Navigation

Eingang: M2.1/M2.2, verfügbare Struktur aus M2.3/M2.4 und bestätigte Regel E4.

Umfang: Vier Richtungen, alle vereinbarten Modi und ihre Standardwerte implementieren. Positionsmerker mit der Bereinigung abgeglichen halten.

Acceptance: Erste/letzte/einzige Spalte und erster/letzter/einziger Workspace funktionieren mit Stoppen und zyklischem Wechsel. Zu kurze Zielspalten verursachen keine ungültigen Ziele. Im Standardmodus erinnert sich jede Spalte bei Hin- und Rückwechsel an ihre letzte Position. Navigation erzeugt keine zusätzlichen Workspaces.

### M2.6 – Fenster verschieben und folgen

Eingang: M2.2–M2.5, in M0 belegte Fensteroperationen und bestätigte Regeln E3/E5.

Umfang: Ziel prüfen oder anlegen, einschließlich eines neuen Workspaces in einer neu erzeugten Spalte rechts; gewähltes vorhandenes Fenster verschieben, Ziel aktivieren und ausstehende Bereinigung kontrolliert abschließen.

Acceptance: Ansicht folgt einem erfolgreich verschobenen Fenster. Ein währenddessen geschlossenes Fenster, verschwundenes Ziel oder fehlgeschlagener nativer Aufruf führt zu sicherem Abgleich und nachvollziehbarem Ergebnis. Keine fremden Fenster bewegen oder schließen; kein während der Operation belegtes Ziel als vermeintlich leer entfernen.

### M2.7 – Lifecycle und Fehlerbehandlung

Eingang: Technische Lösung für Zuordnung während einer Deaktivierung und Auswirkungen der nativen Bereinigung im PoC geprüft; E6/E7 geklärt.

Umfang: Lebensdauer eigener Ressourcen und minimaler Zuordnungsdaten festlegen. Initialisierungsfehler bereinigen und Wiederaktivierung mit aktuellem Bestand abgleichen. Diese Arbeit begleitet M2.2–M2.6 von Anfang an.

Acceptance: Wiederholtes Aktivieren/Deaktivieren/Wiederaktivieren erhält Fenster und rekonstruiert noch gültige Spaltenzuordnungen. Änderungen während der Deaktivierung verursachen keine veralteten Zugriffe. Keine doppelten Signalhandler, zurückbleibenden Arbeiten oder unberechtigten Einstellungsänderungen. Fehlgeschlagene Initialisierung und anschließende erfolgreiche Aktivierung real testen. Keine Wiederherstellung von Anwendungen oder Prozesszuständen vorsehen.

### M2.8 – Integration und Dokumentation

Eingang: M2.1–M2.7 sowie die tatsächlichen Qualitätsbefehle und separate Test-VM aus M1.

Umfang: Szenarien unten mit automatisierten Modell-/Adaptertests und echten Integrationstests in der GNOME-51-Wayland-VM nachweisen. Tests begleiten jedes Work Package; sie werden nicht bis M2.8 aufgeschoben.

Acceptance: Vereinbarte lokale Prüfungen und Paketprüfung bestehen. Kernbefehle, Konfiguration, Abgleichverhalten, Wiederaktivierung und Grenzen sind reproduzierbar dokumentiert. Testaufbau, Versionen und tatsächliche Ergebnisse festhalten. Nicht ausgeführte Pflichtprüfungen bleiben offen; Testdoubles belegen keine GNOME-Kompatibilität.

## Übergreifende Testszenarien

| Szenario | Nachzuweisendes Ergebnis |
| --- | --- |
| Ungleich lange Spalten | Beispielsweise 4/2/1 Workspaces einschließlich leerer Enden entsprechend belegen/reservieren; alle Ziele erreichen und jede Spalte unabhängig erweitern. Zahlen sind Testdaten, keine Vorgabe. |
| Navigationskombinationen | Drei horizontale Modi mit beiden Randmodi prüfen; erste/letzte/einzige Position, zu kurze Zielspalte und gelöschte letzte Position abdecken. |
| Dynamische Bereinigung | Leeren Zwischen-Workspace nach dem Verlassen entfernen; ein leeres Ende pro stabiler Spalte behalten; aktive und gerade neu erzeugte Ziele schützen. |
| Spaltenschutz | Dauerhafte Spalten und im Modell programmgebundene Spalten bleiben leer erhalten; zusätzliche ungeschützte leere Spalten verschwinden gemäß bestätigter Regel. Ohne M4 keine reale Programmzuordnung behaupten. |
| Spalten umordnen | Spalten an andere Positionen verschieben; Identitäten, Fensterzugehörigkeit, aktive Zelle und gemerkte Positionen erhalten. |
| Neue Spalte rechts | Fenster gezielt in eine neue rechte Spalte verschieben, dem Fenster folgen und auf der Zielspalte stapeln; reine Navigation erzeugt weiterhin keine neuen Ziele. |
| Fensteroperation | Bestehendes und neues Ziel, automatisches Folgen und Bereinigung des leer gewordenen Ursprungs prüfen. |
| Konkurrenz und Teilausfall | Fenster schließt oder erscheint während einer Operation; natives Ziel wird entfernt/umsortiert; Operation schlägt fehl. Erneuter Abgleich bewahrt gültige Fenster und Zuordnungen. |
| Lifecycle | Mehrere Aus-/Einschaltzyklen, Änderungen während der Deaktivierung, fehlerhafte Initialisierung und anschließende Wiederaktivierung mit vorhandenen Testfenstern prüfen. |
| GNOME-Integration | Tatsächliche native Dynamik und die konfigurierte Monitorsituation auf der Zielversion untersuchen; tatsächlich geprüfte Extension-Versionen dokumentieren. Konflikte mit Custom Hot Corners werden nicht mehr gefordert: Nutzerentscheidung vom 2026-11-29, die Extension ersetzt diesen Workflow. |

Alle störenden Integrationstests ausschließlich in der separaten Test-Environment ausführen. Die [Teststrategie](testing.md) gilt; eine eventuelle andere Test-Environment und deren Acceptance vorher ausdrücklich abstimmen. Keine Benutzersitzung für Workspace- oder Lifecycle-Experimente verwenden.

## Reihenfolge und Abschluss

1. M0 nicht erneut öffnen. Der lokale M1-Checkout-Nachweis liegt vor; zuerst die verbleibende M1-VM-Acceptance abschließen; unabhängig davon E1–E7, native Dynamik und Test-/Konfigurationszugang prüfen und vor den betroffenen Implementierungen entscheiden.
2. Nach M1-Acceptance den [Modellentwurf](m2-model.md) prüfen und zunächst Identitäten, geordnete Spalten, validierte Erstübernahme und bestätigte aktive Position mit Shell-freien Tests umsetzen; keine offenen Defaults festschreiben. Danach M2.1 schrittweise vervollständigen; M2.2 daran und am verifizierten nativen Verhalten anbinden.
3. M2.3/M2.4 für die dynamische Struktur und M2.5/M2.6 für Navigation/Fensteroperationen schrittweise integrieren. Bereinigung und laufende Operationen gemeinsam testen.
4. Lifecycle und Fehlerbehandlung aus M2.7 mitentwickeln; abschließend M2.8 mit realen VM-Nachweisen erfüllen.

**Stopkriterien:** Ohne M1-Acceptance keine M2-Implementierung beginnen. Ohne benötigte Entscheidung keine betroffene Regel implementieren oder in Tests als beschlossen festschreiben. Bei unzuverlässigem Bestand, fehlgeschlagener nativer Operation oder unklarer Belegung keine destruktive Bereinigung freigeben; Fehler sichtbar halten und sicher abgleichen. Lokale Modelltests ersetzen keine reale Integration.

**Abschlusskriterium:** Dynamische Spalten ohne Nutzerreservierung ([Entscheidung 0005](decisions/0005-m2-no-reserved-stacks-e6.md)) einschließlich Bereinigung, sämtlichen Navigationsmodi und Fensterverschiebung funktionieren im laufenden GNOME-51-Wayland-Testsystem. Workspaces bleiben erreichbar und die Ansicht folgt verschobenen Fenstern. Deaktivieren schließt keine Benutzerfenster; Wiederaktivieren ordnet noch vorhandene Workspaces sicher zu. Automatisierte Prüfungen und reale Integrationstests bestehen, notwendige Entscheidungen sind getroffen und Dokumentation stimmt mit dem Verhalten überein. Die Planung allein schließt M2 nicht ab.
