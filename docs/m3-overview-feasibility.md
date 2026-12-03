# Machbarkeit einer eigenen GNOME Übersicht

Stand: 2026-11-30. M3.1/M3.3, Quellenanalyse und begrenzter Integrationsversuch abgeschlossen. Produktarchitektur und vollständiger M3-Umfang bleiben gemeinsam zu entscheiden.

Eine eigene Stapelansicht mit GNOMEs UI-Bausteinen ist technisch plausibel. Für den gewünschten Einstieg über die zweite Hoch-Geste gibt es einen konkreten Integrationskandidaten: eine eigene Inhaltskomponente anstelle des App-Rasters, während GNOME seine Übersichtsstufen weiter steuert. Dieser Weg benötigt mehrere private Anknüpfungen. Ein öffentlicher Registrierungsmechanismus für zusätzliche oder austauschbare Übersichtsseiten ist im untersuchten Code nicht vorhanden.

Der freigegebene isolierte Versuch bestätigt diesen begrenzten Weg auf GNOME 51.0: 49 Prüfungen im Normallauf und sechs im Fehlstartlauf bestanden. Eine einfache eigene Inhaltskomponente verwendet native Übersichtsstufen, Suche und Dash; der Rückbau gibt ursprüngliche Objekte und Methoden zurück. Das belegt noch nicht die Wartbarkeit und Leistung der vollständigen Stapeldarstellung. Eine separat aufrufbare eigene Shell-Ansicht hat weniger Kopplung an die Übersicht, erfüllt aber den gewünschten Gestenablauf und die Wiederverwendung von Suche und Dash nicht automatisch.

Dieser Bericht bewertet die Einbindung der Ansicht. Die vor jeder M3-Implementierung verlangte Gesamteinschätzung muss zusätzlich die noch offenen Produktregeln und übrigen M3-Funktionen zusammenführen; siehe [Feature-Notizen und verbindliche Reihenfolge](../IMPLEMENTATION_PLAN.md#feature-notizen-aus-der-gemeinsamen-planung-vom-2026-11-29).

## Ziel und Qualitätsmaßstab

Der [Nutzerentwurf](../IMPLEMENTATION_PLAN.md#feature-notizen-aus-der-gemeinsamen-planung-vom-2026-11-29) verwendet die zweite Übersichtsstufe für eine große Karte: Spalten stehen auf einem gemeinsamen Boden, Workspaces wachsen nach oben, ein virtuelles „+“ dient als Ziel für ein Fenster. Suche und Dash bleiben sichtbar. Bei vielen Desktops ist später eine Bedienung wie bei Automatenwalzen gewünscht; Zwei-Finger-Scrollen ist bislang eine Idee.

Eine saubere Lösung braucht eine eigene Komponente mit klaren Zuständigkeiten und einen nachvollziehbaren Integrationsvertrag. Dabei müssen Anzeige, Eingabe, Fokus, Gesten und Lifecycle denselben Zustand verwenden. Shell-interne Abhängigkeiten müssen vollständig benannt, örtlich begrenzt und bei Versionswechseln überprüfbar sein. Umfangreiche Kopien der nativen Übersichtssteuerung, wiederholtes Korrigieren nativer Zustandsänderungen oder ein verdecktes, weiterhin bedienbares App-Raster würden diesen Maßstab verfehlen.

## Untersuchte Quellen und Umgebung

Lokal gelesen wurden die ausgelieferten JavaScript-Ressourcen aus `libshell-51.so`, ohne sie in einem Shell-Prozess auszuführen. Paketstände des Hosts:

- GNOME Shell `51.1-1.fc45.x86_64`.
- Mutter `51.1-1.fc45.x86_64`.
- GJS `1.90.1-2.fc45.x86_64`.

Die bisherige [M2-VM-Abnahme](m2-acceptance.md) gilt für GNOME 51.0. Der Host-Code ist deshalb ein zusätzlicher Quellenbefund, keine Übertragung dieser Abnahme auf 51.1. Die relevanten Strukturen wurden außerdem in den Upstream-Tags 51.0 und 51.1 gelesen; ein byteweiser Vergleich mit den Fedora-Ressourcen wurde nicht durchgeführt.

Die folgenden öffentlichen Quellen erleichtern die Nachprüfung:

- [GNOME Architektur mit St und Clutter](https://gjs.guide/extensions/overview/architecture.html).
- [Übersichtssteuerung 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/overviewControls.js) und [51.0](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/overviewControls.js).
- [Übersicht und Gesteneinbindung 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/overview.js).
- [Workspace-Darstellung 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/workspacesView.js).
- [Suche 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/searchController.js) und [Fokusgruppen 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/ctrlAltTab.js).
- [Shell-Flächen und Monitore 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/layout.js), [Eingabeübernahme 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/main.js) und [Dokumentation modaler Shell-UI](https://gjs.guide/extensions/topics/dialogs.html).
- [Workspace-Vorschauen 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/workspaceThumbnail.js), [Drag-and-drop 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/dnd.js) und [App-Darstellung 51.1](https://github.com/GNOME/gnome-shell/blob/51.1/js/ui/appDisplay.js).
- [InjectionManager](https://gjs.guide/extensions/topics/extension.html#injectionmanager) und [GNOME über Änderungen zwischen Versionen](https://gjs.guide/extensions/overview/updates-and-breakage.html). Die dokumentierte Möglichkeit, Methoden zu ändern und zurückzugeben, macht betroffene Interna nicht zu stabilen Schnittstellen.

## Konkrete Integrationsstellen

Der lokale Suchlauf erfasste 163 JavaScript-Ressourcen. Direkte Zugriffe auf die App-Komponente fanden sich übergreifend in der Übersicht und ihrer Steuerung; innerhalb der App-Darstellung gibt es zusätzlich eigene Referenzen. Dieser Textsuchlauf ist keine Laufzeitgarantie für einen Komponententausch.

| Integrationsstelle | Quellenbefund | Folgerung für unseren Entwurf |
| --- | --- | --- |
| `ControlsState`, `OverviewAdjustment`, `gestureBegin/Progress/End` | GNOME kennt die drei Stufen und animiert deren Fortschritt. | Die vorhandene Abfolge könnte erhalten bleiben. Ein neuer vierter Zustand wäre eine zusätzliche Änderung. |
| `ControlsManager._appDisplay` und `ControlsManagerLayout._appDisplay` | Steuerung und Layout halten jeweils eine Referenz auf dieselbe App-Komponente. | Ein Tausch nur einer Referenz wäre inkonsistent. Beide Besitzer und der Actor-Baum gehören zum Integrationsvertrag. |
| `vfunc_navigate_focus`, `_updateAppDisplayVisibility`, `_onSearchChanged` | Fokus, Sichtbarkeit und Suchübergänge verwenden diese Komponente. | Eine passende Inhaltskomponente könnte vorhandene Steuerung nutzen; bloßes Verstecken würde diese Verträge nicht ersetzen. |
| `Main.overview.selectApp(id)` | Die Übersicht erwartet weiterhin `appDisplay.selectApp(id)`. | App-Auswahl durch native Aufrufer muss definiert bleiben. Ein gewöhnliches Widget ohne diesen Vertrag genügt nicht. |
| `CtrlAltTabManager` | Die Apps-Fokusgruppe ist mit dem ursprünglichen Actor registriert; ihr Callback verwendet die aktuelle App-Komponente. | Fokusgruppen, Bezeichnungen und ihr Rückbau brauchen eigene Behandlung. Das Umschreiben der Referenzen erledigt das nicht. |
| `_computeWorkspacesBoxForState`, `_getAppDisplayBoxForState` | Das native Layout reserviert in Stufe zwei eine obere Workspace-Zeile. | Der App-Inhaltsbereich allein entspricht noch nicht der gesamten gewünschten Kartenfläche. |
| `WorkspacesDisplay._updateSwipeTracker` | Der native Workspace-Tracker richtet seine Aktivierung unter anderem nach `mapped`. | Eine unsichtbare Vorschau darf nicht weiter unbemerkt Workspace-Gesten auswerten. |

Die letzte Zeile ist für eine vollflächige Karte wesentlich: Das Ausblenden eines Unterelements und das Abschalten der Gestenauswertung sind unterschiedliche Vorgänge. Ebenso kann die Suche native Sichtbarkeit nach einer Animation erneut setzen. Die Integration benötigt eine eindeutige Zuständigkeit; konkurrierende Signalhandler, die sich gegenseitig korrigieren, wären kein tragfähiger Ansatz.

## Erprobter Ansatz für die zweite Übersichtsstufe

Im [Experiment](../experiments/m3-overview/README.md) nimmt eine eigene Inhaltskomponente an der Stelle der App-Komponente am nativen Layout teil. Sie zeigt zwei bedienbare Testfelder; echte Stapel zeichnet sie noch nicht. Der Adapter verwaltet die beiden Inhaltsreferenzen, den ursprünglichen Actor, die Beschriftung der vorhandenen Fokusgruppe, Kartenfläche und native Vorschau-Lebensdauer. Dies ist ein erprobter Integrationsansatz, keine bereits angenommene Produktarchitektur.

Im Versuch bleiben native Fortschrittssteuerung und Suchanimation verwendbar. Zwei Methoden werden nur an den betroffenen Instanzen angepasst: `_computeWorkspacesBoxForState` und `prepareToEnterOverview`. Globale Prototypen und der native Übersichtsgestenerkenner bleiben unverändert. Der ursprüngliche App-Actor wird innerhalb der Inhaltskomponente behalten; `selectApp(id)` zeigt ihn wieder an. Die native Workspace-Darstellung wird über ihren Hide-Lifecycle geparkt und beim Rückweg über ihren Prepare-Lifecycle erneut aufgebaut. Dieser zusätzliche Neuaufbau ist ein Kostenpunkt für die spätere Performanceprüfung. Die eigene Inhaltskomponente benötigt außerdem ihre eigene Tastaturnavigation.

Für die Umsetzung wären folgende Verträge erforderlich:

1. **Daten und Aktionen:** Die Ansicht erhält eine Projektion des Workspace-Modells und sendet ausdrückliche Auswahl- oder Verschiebeaktionen. Sie führt keine eigene native Workspace-Liste.
2. **Inhaltskomponente:** Layout, Fokus und Suchübergänge betreffen die aktuell sichtbare Ansicht. Ein veralteter Actor darf weder Eingabe erhalten noch ein unsichtbares Ziel im Tastaturpfad bleiben.
3. **App-Zugang:** Die native App-Komponente bleibt als ursprüngliches Objekt erhalten. Wie sie für Nutzer und `selectApp(id)` erreichbar ist, wird vor einem endgültigen Tausch entschieden. Ihre Zerstörung und anschließende Neuerzeugung wäre kein angemessener Rückbau.
4. **Fläche und Tracker:** Die native Workspace-Zeile wird in der Kartenstufe konsistent behandelt. Ihre Eingabeauswertung und ihre Fläche dürfen nicht unabhängig von der sichtbaren Ansicht weiterlaufen. Die normale Fensterübersicht muss anschließend unverändert benutzbar sein.
5. **Lebensdauer:** Vor dem ersten Eingriff Originalreferenzen, Elternpositionen und betroffene Zustände sichern. Nach Teilfehlern und beim Deaktivieren dieselben Originalobjekte wieder einsetzen, eigene Actor und Verbindungen freigeben. Fokusgruppen nicht wiederholt mit zusätzlichen dauerhaften Zerstörungssignalen registrieren.

Eine in die aktive Übersicht integrierte Karte sollte deren vorhandene Eingabeübernahme verwenden. Ein zusätzlicher modaler Grab wäre hier problematisch: Die native Suche ignoriert bestimmte Tastaturereignisse bei mehr als einer modalen Übernahme. Ein Systemdialog als äußere Hülle würde also andere Eingaberegeln mitbringen. Das folgt aus `SearchController._onStageKeyPress()` und `Main.pushModal()`; es ist ein Argument für eine reguläre Inhaltskomponente innerhalb der Übersicht.

## Vergleich der Wege

Die Aufwandseinschätzungen sind qualitativ aus den betroffenen Verantwortlichkeiten abgeleitet, keine gemessenen Implementierungszeiten.

| Weg | Passung zum Wunsch | Kopplung und Pflege | Bewertung |
| --- | --- | --- | --- |
| Eigene Inhaltskomponente in der zweiten Stufe | Einstieg, gemeinsame Suche/Dash und Rückbau mit einfacher Testfläche auf GNOME 51.0 nachgewiesen. | Private Referenzen, Fokuszuordnung, Flächenaufteilung und Vorschau-Lifecycle. Mittlerer bis hoher Integrationsaufwand für die vollständige UI. | Bevorzugter Ansatz für die weitere gemeinsame Architekturplanung. |
| Eigene separat aufrufbare Shell-Ansicht | Eigenes natives Layout mit klarer Lebensdauer. | Weniger Kopplung an die Übersicht; eigene Eingabe- und Fokusregeln. Suche und Dash werden nicht automatisch mitgeliefert. | Wartbare Alternative, falls der Einstieg angepasst werden darf. |
| Eigenen Screen zusätzlich als vierte native Stufe registrieren | Zusätzliche Ansicht statt Ersatz. | Keine allgemeine Seitenregistrierung im untersuchten Code; Zustandsgrenzen und feste Verzweigungen wären betroffen. | Bietet für diesen Wunsch keinen erkennbaren Vorteil. |
| Ganze Übersichtssteuerung kopieren oder ersetzen | Große Gestaltungsfreiheit. | Hoher Pflegeaufwand und Verantwortung für native Sonderfälle. | Für den geforderten wartbaren Ansatz nicht empfohlen. |

Eine eigene separat aufrufbare Ansicht kann St/Clutter sowie vorhandene Shell-Flächen und Eingabeverwaltung nutzen. `addChrome()`/`removeChrome()` und `pushModal()`/`popModal()` sind konkrete vorhandene Bausteine. Auch das sind Shell-JavaScript-Schnittstellen mit Versionsabhängigkeiten. Wird dieselbe Ansicht wieder über die zweite native Hoch-Geste aufgerufen, kommt die Kopplung an die Übersicht zurück. Diese Variante darf deshalb nicht als gleichwertig und zugleich frei von Integrationsaufwand verkauft werden.

Langfristig wäre ein von GNOME bereitgestellter Vertrag für austauschbare Übersichtsseiten die bessere Grundlage. Seine Entwicklung und Übernahme ist eine separate Upstream-Aufgabe und keine Voraussetzung, die wir für GNOME 51 als vorhanden annehmen können.

## Workspace Funktionen und spätere Walzenbedienung

**Aktueller Planungsumfang:** Der Nutzer stellt die „+“-Desktops vorerst zurück und möchte Fenster zunächst über Hotkeys verschieben beziehungsweise auf neue Ziele mitnehmen. Die große Karte dient zunächst der Desktop-Auswahl und dem Umordnen ganzer Desktops. Die folgenden „+“- und Fenster-Drop-Überlegungen bleiben als spätere Optionen dokumentiert. Eine interaktive Fenster-Vorschau innerhalb jeder Kachel wäre als Ziehquelle grundsätzlich gestaltbar, ist aber keine automatische Eigenschaft einer Desktop-Vorschau und wird vorerst nicht vorausgesetzt. Der versionsgleiche native Code unterscheidet Fensterquellen (`metaWindow`, vorhandenes Fenster verschieben) von App-Quellen (`app`, neues Fenster öffnen, sofern unterstützt); ein Dash-Symbol ist somit kein eindeutiger Griff für ein bestehendes Fenster ([GNOME 51](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/workspaceThumbnail.js)).

Die vorhandenen M2-Kürzel verschieben das fokussierte Fenster und folgen ihm; ein eigenes Kürzel erzeugt eine neue rechte Spalte. Neues Ziel oben bleibt an die bestehenden Belegungsregeln gebunden, wobei das verschobene Fenster nicht mitzählt. Ein zusätzliches, davon unabhängiges „immer neu anlegen und Fenster mitnehmen“ ist noch eine offene Produktentscheidung. Die geplante Desktop-Karte erhält dadurch noch keine Auswahl einzelner Fenster für Hotkeys.

Die [bestehende Plattformanbindung](../src/gnome/workspaceBinding.ts) bietet Richtungsnavigation, das Verschieben eines Fensters in eine neue rechte Spalte und das Umordnen ganzer Spalten. Die [Modellsnapshots](../src/workspaceModel.ts) liefern stabile logische IDs. Eine Karten-UI benötigt zusätzlich gezielte Auswahl- und Drop-Aktionen nach ID sowie eine definierte Änderungsbenachrichtigung. Diese Verträge sind noch nicht implementiert.

Für das „+“ genügt eine visuelle Zielfläche. Native Workspaces entstehen erst beim bestätigten Ablegen; die vorhandene Reihenfolge „erzeugen, Fenster verschieben, aktivieren“ bleibt maßgeblich ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Ziel und Fenster müssen unmittelbar vorher erneut gültig sein. Verschwindet ein Ziel während des Ziehens, braucht die Aktion einen sicheren Abbruch. Die Ansicht darf keine leeren nativen Workspaces anlegen, nur um Vorschaubilder zu füllen.

Der Nutzer befürwortet inzwischen sowohl das Verschieben einzelner Fenster als auch das Umordnen ganzer Workspace-Kacheln, sofern es performant und grundsätzlich sinnvoll ist. Das Umordnen ganzer Kacheln benötigt einen zusätzlichen Modellvertrag und ist durch das vorhandene Verschieben einzelner Fenster nicht bewiesen. Identität, Spaltenmitgliedschaft, letzte Position, leer gewordene Spalten und native Reihenfolge gehören in dieselbe Änderung. Bevorzugter Prüfweg ist, das vorhandene native Workspace-Objekt samt Fensterzugehörigkeiten zu erhalten und seine logische Zuordnung sowie native Reihenfolge zu ändern. Die bestehende Plattformanbindung gleicht die native Reihenfolge bereits über `reorder_workspace` an; der neue Vorgang innerhalb beziehungsweise zwischen Stapeln ist dennoch nicht implementiert oder praktisch nachgewiesen. Eine Griffzone für Desktopziehen und Einfügemarkierungen ohne Zusammenlegen bleiben Gestaltungsvorschläge.

**Vorläufige Bewertung:** Beide Aktionen passen fachlich zur räumlichen Organisation. Die Wiederverwendung des vorhandenen Workspace-Objekts erscheint als sinnvoller Ansatz für ganze Desktops; die zusätzliche Modell- und Ereignissynchronisation muss zuverlässig geprüft werden. Der größte noch offene grafische Kostenpunkt sind Vorschauen, ihre Anzahl und Übergänge, nicht allein die Unterscheidung zwischen Fenster- und Desktopziehen. GNOME 51 verwendet selbst Actor-Clones für Fenster-Vorschauen ([versionsgleiche Quelle](https://github.com/GNOME/gnome-shell/blob/51.0/js/ui/workspaceThumbnail.js)); daraus folgt keine Performancegarantie für die eigene Karte. Sichtbare und unmittelbar benachbarte Vorschauen begrenzen, während des Ziehens möglichst nur die Vorschau bewegen und den eigentlichen Modell-/GNOME-Vorgang erst beim bestätigten Ablegen ausführen, sind zu prüfende Empfehlungen. Auf Grafik-Hardware müssen Öffnen, Ziehen, Scrollen, Rückkehr zur ersten Stufe und Speicherentwicklung bei vielen Workspaces/Fenstern sowie wiederholten Zyklen gemessen werden. Der erfolgreiche Headless-Versuch enthielt keine Live-Vorschauen und erfüllt die Performancebedingung nicht. Die bedingte Zustimmung ersetzt weder diese Prüfung noch die verlangte Gesamteinschätzung vor produktiver Implementierung.

Für die Walzenidee gibt es grundlegende UI-Bausteine: St bietet scrollbare Bereiche, GNOMEs App-Darstellung verarbeitet Scroll-Deltas über Clutter-Controller. Das macht vertikales Scrollen plausibel. Schwung, Einrasten und das Verhalten des tatsächlichen Touchpads sind damit nicht nachgewiesen. Der Ansatz sollte zunächst die Anzeige verschieben; ob Scrollen zusätzlich einen Workspace aktiviert, wäre eine eigene Produktentscheidung.

Bei unabhängig verschobenen Spalten stimmen gleiche Bildschirmhöhen nicht mehr automatisch mit gleichen Modellhöhen überein. Das widerspricht nicht dem logischen gemeinsamen Boden, verlangt aber eine verständliche Anzeige der Position. Gemeinsames Scrollen und einzelne Walzen bleiben deshalb Alternativen. Zwei Finger, Scrollrichtung und Grenzverhalten werden wie gewünscht erst nach der grundsätzlichen Integrationsentscheidung konkretisiert.

## Bestätigte Bedienregeln und offene Abläufe

Der Nutzer hat bestätigt: Beim Umordnen ganzer Desktops bleibt die Stapelübersicht offen. Ein Klick auf eine Desktop-Vorschau aktiviert den gewählten Desktop und schließt die Übersicht. Einzelne Fenster-Drops und „+“-Ziele sind inzwischen vorerst zurückgestellt. Die zuvor diskutierte Unterscheidung zwischen Fenster-Drop auf vorhandene Workspaces und auf „+“ wurde nicht bestätigt und ist kein aktiver Bedienvertrag. Diese Regeln sind Planungsentscheidungen und durch den Integrationsversuch nicht praktisch geprüft.

## Empfehlungen für einen robusten Entwurf

- Die eigene Ansicht vom GNOME-Adapter trennen. Geometrie, Zielermittlung und Auswahl lassen sich dann unabhängig von der Shell prüfen.
- Native Compositor-Inhalte für Vorschauen prüfen, statt regelmäßig Screenshots aufzunehmen. Nur sichtbare beziehungsweise unmittelbar benachbarte Vorschauen vorhalten; tatsächliche Renderkosten messen. Die nativen Vorschauklassen sind mögliche Referenzen, keine automatisch passenden Komponenten für virtuelle Ziele.
- Während einer Ziehaktion Zielgrößen und Ausschnitt möglichst stabil halten. Änderungen durch Schwerkraft über IDs abgleichen; keine alten nativen Indizes als dauerhafte Ziele verwenden.
- In der ersten Übersichtsstufe nicht zum Anzeigen einer Basis den aktiven Workspace verändern. Falls nur Basen gezeigt werden sollen, ist das eine zusätzliche Darstellungsaufgabe. Der Einstieg aus einem höheren aktiven Workspace ist noch zu entscheiden.
- Bei der Kartenansicht zuerst die native Zustandssteuerung und einen verlässlichen Übergang absichern. Das räumliche Heruntergleiten einzelner Vorschauen separat bewerten; die native App-Animation beweist diesen Effekt nicht.
- Vor Anschluss an eine unbekannte Struktur die benötigten Verträge prüfen. Ein Fehlschlag muss die eigene UI vollständig zurückbauen und den Workspace-Kern nutzbar lassen. Ein bloßer Versionsnummernvergleich genügt nicht als Funktionsprüfung.

## Durchgeführter isolierter Nachweis

Der Nutzer hat diesen begrenzten Versuch am 2026-11-30 freigegeben. Er wurde in der vorhandenen KVM-Test-VM ausgeführt: GNOME Shell/Mutter 51.0, GJS 1.90.0, private Headless-Wayland-Sitzung, ein virtueller Monitor mit 1366 × 768 und Software-Rendering. Die Probe enthält keine produktive M3-Funktion. Die ursprüngliche Gastinstallation und der aktive Hostdesktop wurden nicht als Testfläche verwendet.

| Nachweis | Tatsächliches Ergebnis |
| --- | --- |
| [Normallauf](m3-overview-results.json) | 49/49 Prüfungen bestanden; Prozess-Exitstatus 0; keine neuen unerwarteten Shell-Fehler. |
| [Fehlstartlauf](m3-overview-failure-results.json) | 6/6 Prüfungen bestanden; erwarteter ERROR-Status nach `M3_INJECTED_FAILURE_AFTER_REFERENCES`, ursprüngliche UI danach funktionsfähig; Exitstatus 0. |
| Quellzuordnung | Alle acht gespeicherten Quellhashes je Bericht stimmen mit den lokalen Probequellen und verwendeten Helfern überein. |
| Lokale Sicherheits-/Parserprüfungen | `npm run test:m3-overview`: neun Tests bestanden; Teil von `npm run check`. |
| Bestehende lokale Gesamtkette | `npm run check` mit strengem Type-Checking, allen lokalen Testgruppen, Build und ZIP-Prüfung bestanden. Kein neuer Checkout-Nachweis. |

Der Normallauf nutzt virtuelle Tastaturereignisse für den Einstieg und prüft tatsächliche Tab-/Pfeilnavigation, Suche, Escape sowie den Ctrl+Alt+Tab-Popup-Weg. Nur die Auswahl der Zielzeile im Popup erfolgt programmatisch. Gestenfortschritt und -abschluss werden über die nativen Übersichtseinstiegspunkte eingespeist; es wurde keine echte Touchpad-Geste erzeugt. Animationen sind tatsächlich aktiv: Die private Testshell verwendet dafür GNOMEs `force_animations`-Schalter, weil GNOME sie bei Software-Rendering sonst unterdrückt. Der ursprüngliche Wert wird beim Aufräumen zurückgegeben.

Die vier synthetischen Testfenster blieben als dieselben nativen Objekte auf ihren ursprünglichen Workspaces; native Workspace-Referenzen, Anzahl und aktive Position blieben erhalten. Der Normallauf prüft drei Aktivierungs-/Deaktivierungszyklen, darunter Deaktivieren aus der Kartenstufe und aus der Suche. Geerbte Methoden, Actor-Reihenfolge, Fokusdatensatz und Referenzen werden mit den ursprünglichen Werten verglichen; eigene UI und Signalverbindungen werden freigegeben. Nach dem Schließen bleibt keine modale Eingabeübernahme zurück.

Vor Einschalten der Probe wird die bestehende Shell-Diagnostik über einen Handshake mit dem Runner erfasst. Beide Sitzungen melden bereits beim Start den wegen gesperrter D-Bus-Dienstaktivierung fehlenden CalendarServer. Diese konkreten Meldungen bleiben in `preExperimentShellDiagnostics` erhalten. Spätere neue Fehler führen weiter zum Fehlschlag; die erwartete Fault-Injection ist ausschließlich im Fehlstartmodus als konkrete Ziel-Extension-Meldung erlaubt und steht in `expectedInjectedShellDiagnostics`.

Ein früher Lauf scheiterte an fehlender Tab-Navigation der eigenen Testansicht; die Ansicht erhielt daraufhin ihre eigene Clutter-Tastatursteuerung. Ein weiterer Fehlstartlauf bestand alle funktionalen Prüfungen, lieferte aber Fehlerstatus, weil der Runner die erwartete Meldung als `JS ERROR` statt GNOMEs tatsächlichem `CRITICAL`-Format erwartete. Die Erkennung verlangt jetzt den exakten Ziel-Extension- und Fehlertext; ein Regressionstest prüft, dass andere Fehler weiter abgelehnt werden. Die gespeicherten erfolgreichen Berichte stammen anschließend von identischen endgültigen Probequellen.

Beim Start der vorher ausgeschalteten VM verhinderte eine doppelte identische Weiterleitung `127.0.0.1:2222 → 22` den Start von passt. Nach Sicherung der ursprünglichen Domain-XML wurde ausschließlich der zweite identische Eintrag entfernt; es wurde kein zusätzlicher Zugang eingerichtet. Der Versuch benötigte keinen Snapshot-Revert. Nach Sicherung der Ergebnisse wurde die VM über den Guest Agent regulär heruntergefahren.

**Geprüfter Umfang:** Eine eigene St-Inhaltskomponente in Stufe zwei einsetzen, Suche und Dash weiterverwenden, Fokus korrekt in die neue Komponente führen und beim Deaktivieren die ursprüngliche App-Komponente mit ihren Referenzen und Fokuswegen zurückgeben. Die vorhandene lineare Workspace-Zeile und ihr Tracker werden über den nativen Vorschau-Lifecycle behandelt. Die Testfläche enthält keine Live-Vorschauen, Fensterbewegungen, neuen Workspaces, Walzen oder neuen Gestenerkenner.

| Prüffall | Erforderliches Ergebnis |
| --- | --- |
| Einstieg und Rückweg | Fensterübersicht und zweite Stufe per nativer Steuerung erreichbar; Rückweg und Escape funktionieren. |
| Übergang und Abbruch | Laufender Übergang kann umgekehrt werden; keine zweite unsichtbare Eingabefläche bleibt aktiv. |
| Suche | Tippen, Suchergebnis, Abbruch und Rückkehr zur richtigen Ansicht funktionieren. |
| Tastatur und Fokusgruppen | Tab, Pfeiltasten und Ctrl+Alt+Tab führen zu sichtbaren, sinnvoll benannten Zielen. |
| Native App-Auswahl | `selectApp(id)` zeigt den behaltenen ursprünglichen App-Actor. Der endgültige Nutzerzugang zu Apps ist weiterhin offen. |
| Workspace-Eingabe | Verdeckte native Workspace-Ansichten wechseln keine Workspaces durch unbeabsichtigte Gesten. |
| Lifecycle | Enable/Disable/Re-enable, Deaktivierung aus Stufe zwei und aus der Suche sowie Teilfehler stellen Originalzustände wieder her. |
| Umgebung | Gültige Fläche bei festen 1366 × 768 geprüft. Skalierungs-/Geometriewechsel und tatsächliche Touchpad-Eingabe bleiben offen. |

**Abbruchkriterien:** Die Probe benötigt eine Kopie der gesamten nativen Steuerung, wiederholtes Zurücksetzen nativer Eigenschaften, unzuverlässige Fokusumleitung oder einen Rückbau mit neuen statt den ursprünglichen Shell-Objekten. In diesen Fällen den Inhaltskomponenten-Ansatz verwerfen und die separat aufrufbare Ansicht oder eine kleinere Integration gemeinsam bewerten. Der Kern bleibt unabhängig davon bestehen.

Dieser bestandene Versuch weist nur die beschriebene Integrationsgrenze nach. Er ist keine Abnahme von Drag-and-drop, zweiachsigen Gesten, Rendering-Performance, Barrierefreiheit insgesamt oder anderen GNOME-Versionen.

## Prüfstand und Reproduktion

Für die Quellenanalyse wurden Paketversionen gelesen, die lokale GResource ohne Shell-Ausführung extrahiert, relevante Module gelesen, direkte App-Komponenten-Zugriffe über 163 JavaScript-Ressourcen gesucht und bestehende Modell-/Binding-Verträge geprüft. Ein direkter Python-Download der Upstream-Quellen scheiterte an DNS; öffentliche Quellen wurden über das Recherchewerkzeug gelesen, der lokale Paketbefund ist davon unabhängig. Der später freigegebene Versuch ist separat unter [experiments/m3-overview](../experiments/m3-overview/README.md) umgesetzt; Produktquellen und Abhängigkeiten wurden nicht geändert.

Nicht ausgeführt: echte Touchpad-Eingabe, Hardware-Performance, Live-Vorschauen, Drag-and-drop, Walzen, mehrere Monitore, Skalierungswechsel, Sperrbildschirm, ein Lauf mit GNOME 51.1 oder ein frischer Git-Checkout. Der erfolgreiche Headless-Versuch innerhalb der VM ist keine grafische Alltagserprobung oder vollständige Barrierefreiheitsprüfung. M3.1 und M3.3 bleiben insgesamt offen.

Für die lokale Quelle kann die ELF-Ressourcensektion mit `readelf -SW /usr/lib64/gnome-shell/libshell-51.so` ermittelt werden. In der untersuchten Datei heißt sie `.gresource.shell_js_resources`, Offset `0x1c0b8`, Länge `0x29b768`. Die Bytes dieses Bereichs wurden mit `Gio.Resource.new_from_data(GLib.Bytes.new(...))` gelesen und die Module unter `/org/gnome/shell/ui/` ausschließlich in ein temporäres Verzeichnis extrahiert. Bei einer anderen Paketdatei zuerst deren eigene Abschnittsangaben ermitteln; diese Offsets sind keine allgemeine Schnittstelle.

SHA-256 der tatsächlich gelesenen lokalen Module:

| Modul | SHA-256 |
| --- | --- |
| `overviewControls.js` | `62c95b5d12a5f7804a129a07213d453c9d68207c0a97d1022653dd88c0686c3f` |
| `overview.js` | `1fb938b6899669121d93a5b01d623003db85753551ff3941251d784f0c9394f5` |
| `workspacesView.js` | `f9c34bdd476e0ab0f5fa7062c7dc47e6618c74e732ed3faf4f435f570957bf13` |
| `searchController.js` | `d3b5cbbf973a59875e187784e0fc2192bd8b458db60d3b121f284569d2e07654` |
| `ctrlAltTab.js` | `8db476ca05e815f8926924abe3e0d55b0f96b5de8641ecc85e0505b694dcbfa3` |

Nächster Schritt: Auf Grundlage dieses begrenzten Nachweises die Produktregeln und übrigen M3-Risiken gemeinsam vervollständigen und die verlangte Gesamteinschätzung vorlegen. Erst danach die Produktarchitektur und den endgültigen Umsetzungsumfang festlegen. Aus dem Versuch folgt keine Freigabe zur produktiven M3-Implementierung.
