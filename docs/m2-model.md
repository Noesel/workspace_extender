# M2.1 – Spezifikation des GNOME-unabhängigen Workspace-Modells

Stand: 2026-11-27. **Vorbereitende Spezifikation; weder implementiert noch als Architektur angenommen.** M1s VM-Abnahme bleibt offen; der lokale frische Clone ist separat nachgewiesen. Dieses Dokument schließt M2.1 nicht ab. Der [M2-Detailplan](m2-plan.md) führt die noch offenen Entscheidungen und Abhängigkeiten.

Grundlagen: [Arbeitsregeln](../AGENTS.md), [Projektvision](../PROJECT_VISION.md), [Implementierungsplan](../IMPLEMENTATION_PLAN.md), [M2-Detailplan](m2-plan.md), [M0-Machbarkeitsbericht](m0-feasibility.md) und [TypeScript-Entscheidung](decisions/0001-m1-entwicklungsbasis.md). Die ausdrücklichen Nutzerentscheidungen bleiben maßgeblich. Offene Teile von E1–E7 und ergänzende technische Optionen werden hier nicht zu Beschlüssen.

## Ziel und Abnahmeumfang

M2.1 soll die fachliche Struktur und ihre Änderungen ohne laufende GNOME Shell prüfen können: unabhängig lange, geordnete Spalten, stabile Workspace-Identitäten, individuelle Reservierung, aktive und gemerkte Positionen sowie konfigurierbare Richtungsnavigation. Für dynamische Bereinigung und gezielte Erzeugung werden die erforderlichen Fakten und Ergebnisse beschrieben. Native Erstellung, Entfernung, Fensterbewegung und Aktivierung erfolgen später außerhalb dieses Modells.

Die folgende Datenbeschreibung und die Operationsnamen sind **kleine, überprüfbare Entwurfsvorschläge**. Weder Klassen, konkrete TypeScript-Typen, Dateiaufteilung noch ein Synchronisationsframework sind damit angenommen. Ein kleines TypeScript-Modul mit gewöhnlichen Daten und Funktionen wäre ein geeigneter Ausgangspunkt; zusätzliche Schichten brauchen einen nachgewiesenen Bedarf.

Eine spätere M2.1-Abnahme verlangt implementierte, GNOME-unabhängige Tests der Struktur, Identitäten, Fehlerergebnisse, Reservierung und aller sechs Navigationskombinationen. Entscheidungsabhängige Fälle dürfen erst nach ihrer Klärung als fertiges Produktverhalten implementiert werden. Modelltests beweisen keine GNOME-Kompatibilität.

## Vereinbarte fachliche Regeln

| Thema | Verbindliche Grundlage für diese Spezifikation |
| --- | --- |
| Struktur | Geordnete horizontale Spalten enthalten jeweils eine eigene geordnete vertikale Workspace-Liste. Spalten dürfen ungleich lang sein; keine rechteckige Auffüllung. |
| Reservierung | Jede Spalte kann individuell reserviert werden. Eine Reservierung erhält die Spalte auch bei Leerstand; zusätzliche dynamische Spalten bleiben möglich. Reservierung ist keine feste Gesamtzahl. |
| Dynamik | Leere Zwischenräume bereinigen und unten je verbleibender Spalte ein leeres Ende vorhalten. Aktive leere Workspaces und gerade erzeugte beziehungsweise für eine laufende Fensteroperation benötigte Ziele schützen. Vollständig leere, unreservierte dynamische Spalten dürfen gemäß noch zu klärendem Zeitpunkt entfallen. |
| Ganze Spalten umordnen | Spaltenidentität, Reservierung und zugehörige Workspaces bleiben zusammen. |
| Gezieltes neues Ziel rechts | Für ein ausdrücklich ausgewähltes Fenster eine neue dynamische Spalte rechts erzeugen, Fenster dorthin bewegen und nach Erfolg folgen. Einfügeposition bei vorhandenem rechten Nachbarn bleibt offen. |
| Nach oben erweitern | Oberhalb vorhandener Workspaces derselben Spalte gezielt ergänzen können. Die untere Reserve bleibt; eine automatische obere Reserve ist nicht vereinbart. |
| Horizontal navigieren | Drei Modi: letzte Position der Zielspalte; gleiche Zeile mit Begrenzung; nur vorhandene gleiche Zeile. Standard: letzte Position, beim ersten Besuch oberster Workspace. |
| Randverhalten | Stoppen oder zyklisch, Standard stoppen. Richtungsnavigation erzeugt keine Spalten oder Workspaces. |
| Erstübernahme | Beim allerersten Einschalten vorhandene native Workspaces in ihrer Reihenfolge als eine Spalte übernehmen; Fenster bleiben auf ihren Workspaces. |
| Fensterbewegung | Bestehende und neue Ziele unterstützen; nach erfolgreichem Verschieben Ziel aktivieren und folgen. Native Teilfehler dürfen nicht als vollständiger Erfolg erscheinen. |

Programmzuordnung, Startprogramme und programmbezogenes Neuordnen gehören M4. Der Detailplan nennt den späteren Schutz programmgebundener Spalten; daraus wird hier kein Programmfeld, Regelwerk oder System von Schutzgründen vorab abgeleitet. M2 benötigt seine eigenständig nutzbare Reservierung. Die M2-Abnahme muss den im Detailplan geforderten modellseitigen Schutz programmgebundener Spalten als gesonderten Prüffall berücksichtigen; welche minimale Eingabe ihn ausdrückt, ist im ersten Strukturentwurf noch nicht festgelegt. Reale Programmerkennung und Zuordnungsregeln bleiben M4. Wiederherstellung nach Neustart, Prozesszustände und Persistenzformate gehören M5. Gesten, Animation, Übersicht und Bedienoberflächen gehören M3.

## Kleinster Zustand und sein Besitz

| Information | Vorgeschlagene Bedeutung und Besitz |
| --- | --- |
| Geordnete Spalten | Modell besitzt Spalten-ID, Workspace-ID-Liste und Reservierungswert jeder Spalte. Die Reihenfolge der Listen ist die logische Anordnung. |
| Workspace-Identität | Eine ID pro logischem Workspace. Eine separate Zell-ID zusätzlich zur Workspace-ID ist nicht nötig: jede Zelle bezeichnet genau einen Workspace. |
| Aktive Position | Modell hält die zuletzt bestätigte aktive Workspace-ID. Spalte und Zeile daraus ableiten; keine unabhängig veränderbaren Koordinaten doppelt speichern. |
| Letzte Position je Spalte | Letzte bestätigte Workspace-ID der Spalte. „Noch nie besucht“ von „Merker durch Entfernung verloren“ unterscheiden, solange E4s Ersatzregel offen ist; ein verlorener Merker ist kein gültiges Navigationsziel. Konkrete Darstellung noch wählen. |
| Navigationseinstellung | Horizontalmodus und Randmodus; vorbelegte Werte letzte Position/stoppen. Nur gültige Werte übernehmen. Speicherung oder grafische Konfiguration ist hier nicht festgelegt. |
| Belegung | Aufrufende GNOME-Anbindung liefert je Workspace `leer`, `belegt` oder `unbekannt`. Modell benötigt weder Fensterobjekte noch Fenstertitel, Programmkennungen oder vollständige Fensterlisten. Fehlende oder nicht mehr verlässliche Information bedeutet unbekannt. |
| Vorübergehender Zielschutz | Ausführender Aufrufer besitzt die laufenden Erzeugungs-/Verschiebevorgänge und übergibt deren geschützte Workspace-IDs; nötigenfalls die im Aufbau befindliche Spalten-ID. Schutz muss vor der ersten Bereinigung gelten und bis zum bestätigten Abschluss oder sicheren Fehlerabgleich reichen. |
| Native Referenzen | Spätere GNOME-Anbindung besitzt Zuordnung zwischen IDs und aktuellen nativen Referenzen, deren Gültigkeitsprüfung, Signale und native Reihenfolge. Keine `Meta.Workspace`-/`Meta.Window`-Objekte im Modell. |

Für einen Modellzustand gibt es genau einen schreibenden Besitzer. Aufrufer dürfen dessen Listen nicht nebenläufig oder über zurückgegebene veränderbare Referenzen umgehen. Ob dies durch Kopien oder eine andere kleine Zugriffskonvention erreicht wird, ist eine Implementierungsentscheidung. Belegung und laufende Vorgänge müssen nicht als zweite, dauerhafte Wahrheit im Modell gespeichert werden; explizite Eingaben je Auswertung genügen als Vorschlag.

Der Modellimport legt keine Ressourcen an. Das Modell startet keine Timer, schließt keine Fenster, schreibt keine Einstellungen oder Dateien und greift nicht auf Shell-Globals zu. Wo minimale Zuordnungsdaten für Deaktivieren/Wiederaktivieren innerhalb derselben Sitzung leben, bleibt M2.7/E7. Keine globale Singleton- oder Festplattenlösung dafür vorwegnehmen.

### Identität ist keine Position

Spalten- und Workspace-IDs sind innerhalb ihrer jeweiligen Art eindeutig und werden während ihrer Lebensdauer nicht geändert oder für entfernte Objekte wiederverwendet. Der aufrufende Besitzer kann frische IDs bereitstellen; dafür ist keine UUID-Abhängigkeit erforderlich. Der Vergabebesitzer gewährleistet die Nichtwiederverwendung, etwa mit fortlaufender Vergabe; das Modell braucht dafür nicht vorab ein Archiv entfernter IDs. Eindeutigkeit muss auch bei Wiederaktivierung mit weiterverwendeten IDs erhalten bleiben. Sitzungs- oder neustartübergreifende Identitäten sind damit nicht zugesagt.

Spaltenindex, Zeilenindex und nativer Listenindex sind abgeleitete, veränderliche Positionen. Beispiel: Aus `A=[a,b]` wird durch Voranstellen `A=[x,a,b]`; aktive ID `b` und Merker `b` bleiben erhalten, ihre Zeilennummer ändert sich. Beim Umordnen ganzer Spalten wechseln weder Workspace-IDs noch ihre Spaltenzugehörigkeit. Die Aufzählung aller logischen IDs ist noch keine Entscheidung über eine dauerhaft identische native Reihenfolge.

## Invarianten und Übergänge

Die folgenden Bedingungen gelten für einen **erfolgreich abgeglichenen Strukturzustand**:

1. Mindestens eine Spalte und ein erreichbarer Workspace existieren; jede verbleibende Spalte enthält mindestens einen Workspace. Das ist die Sicherheitsinvariante aus dem Detailplan.
2. Spalten-IDs sind eindeutig; jede Workspace-ID kommt genau einmal in genau einer Spalte vor. Keine Doppelzuordnung oder Verweise auf erfundene native Flächen im bestätigten Bestand.
3. Die aktive ID existiert. Der Merker ihrer Spalte entspricht dieser zuletzt bestätigten aktiven ID. Andere gültige Positionsmerker gehören jeweils zu ihrer Spalte. Entfernte Merker werden als verloren behandelt, niemals anhand alter Indizes auf andere Workspaces umgedeutet.
4. Einfügen und Bereinigen innerhalb einer Spalte verändert weder Workspace-Anzahl noch Reihenfolge anderer verbleibender Spalten. Umordnen einer ganzen Spalte ändert nur deren horizontale Position; Reservierung, aktive ID und Merker bleiben bei ihren Identitäten.
5. Reservierung verhindert die automatische Entfernung der Spalte, nicht die vereinbarte Bereinigung ihrer ungeschützten leeren Zwischen-Workspaces. Aufheben der Reservierung entfernt keinen belegten Workspace.
6. Als automatische Entfernungskandidaten gelten ausschließlich nachweislich leere, inaktive und ungeschützte Ziele. Unbekannte Belegung und fehlender Fensterfokus sind keine Leerstandsnachweise. Der letzte erreichbare Workspace und die Mindeststruktur bleiben erhalten.

Für einen zusätzlich **fertig bereinigten Zustand mit verlässlicher Belegung und ohne ausstehende Änderungen** gilt: Jede verbleibende Spalte endet leer. Ein bereits leeres Ende genügt; ist es belegt, wird ein neues leeres Ende benötigt. Andere leere Einträge dürfen nur bestehen bleiben, soweit sie aktiv oder vorübergehend geschützt sind. Es gibt daher nicht stets genau einen leeren Workspace insgesamt pro Spalte. Ein aktiver leerer letzter Workspace darf selbst das leere Ende sein. Nach Freigabe des Schutzes erneut auswerten; wiederholte Bereinigung eines unveränderten fertigen Zustands fordert keine weiteren Änderungen an.

Das benötigte leere Ende ist selbst kein Entfernungskandidat. Bei mehreren leeren Einträgen am unteren Ende bleibt der letzte als Reserve erhalten; davor liegende leere Einträge sind nur unter denselben Aktivitäts-/Schutzprüfungen bereinigbar wie andere Zwischenräume. Beispiel: `[belegt, leer, leer]` benötigt keine weitere Reserve; nur der mittlere Eintrag ist ohne weiteren Schutz entfernbar. Wird die gesamte dynamische Spalte gemäß bestätigter E3-Regel entfernt, entfällt auch ihre Reserve. Das ist von der Bereinigung innerhalb einer verbleibenden Spalte zu unterscheiden.

Ein fehlendes Ende ist zunächst ein Erstellungsbedarf. Erst nach bestätigter Erstellung gehört der neue Workspace zum tatsächlichen Bestand. Schlägt die Erstellung fehl, bleibt dieser Bedarf sichtbar; die Struktur darf nicht als fertig bereinigt gelten. Keine bereits vorhandene Mindestfläche entfernen, bevor ein benötigter Ersatz tatsächlich besteht. Ist die Belegung des letzten Eintrags unbekannt, zunächst Fakten abgleichen: weder Leere behaupten noch bei jeder Auswertung vorsorglich eine weitere Reserve anfordern.

Erstübernahme, explizite Erstellung, Belegungswechsel und externe Ereignisse können vorübergehend ein fehlendes leeres Ende oder noch nicht bereinigte Zwischenräume hinterlassen. Strukturübernahme und Bereinigung sind getrennt zu prüfen. Die Erstübernahme darf nicht als Vorwand dienen, sofort bestehende Fenster zu verschieben oder alle leeren Flächen bereits beim Einlesen zu entfernen.

Eine native Entfernung der aktiven Fläche kann auch die bestätigte aktive ID ungültig machen. Das ist ein abzugleichender Übergang, kein gültiger Navigationszustand. Bis der tatsächliche Bestand und die tatsächliche aktive Fläche bekannt sind, keine Navigation oder Entfernung auf Basis veralteter Referenzen freigeben. Fehlende Workspaces nicht nur zum Erfüllen einer Modellinvariante als angeblich vorhanden eintragen. Ohne sicher zuordenbaren Bestand ist ein nachvollziehbares Abgleich-/Entscheidungsergebnis nötig.

## Benötigte Operationen und Ergebnisse

Die Namen unten bezeichnen fachliche Verträge, keine angenommene öffentliche API. Modelländerungen sind GNOME-frei. Eine logische Änderung in einem Test ist kein Nachweis, dass dieselbe native Änderung gelungen ist. Die spätere Anbindung muss angeforderte Ziele und tatsächlich bestätigten Bestand auseinanderhalten.

Jede Operation validiert IDs, Positionsangaben und Konfiguration vor einer eigenen Änderung. Erwartete Ergebnisse sollen unterscheidbar sein: Änderung oder vorhandenes Ziel; begründetes unverändertes Ergebnis; ungültige Eingabe; unzureichender/überholter Bestand; noch erforderliche Produktentscheidung. Ungültige Eingaben hinterlassen keinen teilweise geänderten Modellzustand. Eine konkrete Result-Typ-Hierarchie ist nicht festgelegt.

Auch bei gültigen Eingaben verändern reine Strukturprüfung, Zielberechnung und Bereinigungsauswertung ihre Eingabedaten nicht. Geplante Erzeugung und bestätigte Existenz sind verschiedene Fakten: Eine vorab vergebene ID kann einen laufenden Vorgang bezeichnen, bestätigt aber noch keinen vorhandenen Workspace. Sie gehört bis dahin nicht in die navigierbare Bestandsliste. Dafür ist keine zweite Modellkopie für einen gewünschten Gesamtzustand erforderlich.

| Operation | Eingaben | Ergebnis und Grenzen |
| --- | --- | --- |
| Erstbestand übernehmen | Vollständige geordnete eindeutige Workspace-IDs, bestätigte aktive ID, frische Spalten-ID; explizite Reservierungsangabe | Eine Spalte in übergebener Reihenfolge und gültige aktive/gemerkte Position. Leere Liste, Duplikate oder fremde aktive ID ablehnen beziehungsweise Bestand neu erfassen lassen. Kein Fenster wird bewegt. Initiale Reservierung siehe offene Fragen. |
| Struktur prüfen / Position bestimmen | Struktur beziehungsweise Workspace-ID | Gültigkeit und abgeleitete Spalten-/Zeilenposition oder nachvollziehbarer Fehler; keine Mutation, keine Normalisierung nebenbei. |
| Spalte einfügen | Frische Spalten-ID, frische erste Workspace-ID, explizite Einfügeposition, Reservierungswert | Neue Spalte mit einem ersten Workspace; andere Listen unverändert. Keine automatische Aktivierung. Native Erstellung/Bestätigung und Schutz sind Sache des Aufrufers. Keine Produktvorgabe für eine feste Spaltenzahl. |
| Workspace einfügen | Existierende Spalten-ID, frische Workspace-ID, explizit gültige Position vor einem vorhandenen Workspace oder am Ende | Nur Zielspalte wächst. Voranstellen ermöglicht Erweiterung nach oben. Aktive ID und gültige Merker bleiben erhalten. Keine automatische obere Reserve. |
| Reservierung setzen/aufheben | Spalten-ID, boolescher Reservierungswert | Nur Reservierung ändern; gleicher Wert ist unverändert. Keine implizite native Entfernung oder Fensterbewegung. Spätere Bereinigung gesondert auswerten. |
| Ganze Spalte umordnen | Spalten-ID, gültige Zielposition in der resultierenden Spaltenliste | Spaltenliste entsprechend umordnen; identische Position ist unverändert. Workspace-Reihenfolge innerhalb aller Spalten, Reservierung, aktive ID und Merker bleiben erhalten. Native Umsortierung folgt gesondert. |
| Navigation konfigurieren | Gültiger Horizontal- und Randmodus | Werte übernehmen, ungültige Werte ohne Änderung ablehnen. Keine versteckte Rücksetzung einer bereits gültigen Einstellung. |
| Navigationsziel bestimmen | Abgeglichene Struktur, bestätigte aktive ID, Richtung, aktuelle Modi/Merker | Bestehende Ziel-ID oder begründeter Stillstand beziehungsweise offene Entscheidung nach E4. Weder aktive ID noch Merker verändern; keine Erzeugung, Entfernung oder Fensterbewegung. |
| Aktivierung bestätigen | Tatsächlich beobachtete aktive Workspace-ID | Aktive ID und Merker ihrer Spalte aktualisieren. Auch fremd ausgelöste Aktivierung berücksichtigen. Ein berechnetes Ziel oder fehlgeschlagener Aktivierungsversuch genügt nicht. |
| Bereinigung auswerten | Aktueller Bestand, Belegungsfakten, aktive ID, geschützte Ziele, bestätigte zeitliche Regel für vollständig leere Spalten | Benötigte untere Enden, zu erhaltende Reserve-IDs und sichere Entfernungskandidaten mit Grund unterscheiden. Reservierung, Mindeststruktur und Schutz berücksichtigen. Keine nativen Aufrufe. Bei unbekannter Belegung keine darauf gestützte Entfernung oder spekulative Reservekette; offen gebliebene Regeln ausweisen. |
| Explizite Entfernung prüfen | Ziel-ID, Bestand, Belegung und Schutz | Belegte, aktive, geschützte oder für die Mindeststruktur nötige Ziele ablehnen. Entfernung eines benötigten Endes darf keinen fertig bereinigten Zustand vortäuschen. Ein Kandidat ist keine dauerhafte Löschberechtigung. |
| Bestätigte Bestandsänderung übernehmen | Aktuelle IDs/Existenz und aktive ID; bekannte Zuordnung überlebender IDs; bestätigte Einfüge-/Entfernungs-/Ordnungsänderungen | Tatsächliche Existenz übernehmen, überlebende Identitäten erhalten und verlorene Merker erkennen. Eine bereits extern entfernte Fläche nicht als „geschützt noch vorhanden“ führen. Unklare externe Zugänge/Ordnungen oder entfallene Spaltenzuordnung nach E6 behandeln; keine erfundene Standardspalte oder stillschweigende Neuübernahme. |

Ein allgemeines Ereignisprotokoll, ein Command-Bus, Repository-Interfaces oder eine Transaktionsbibliothek sind dafür nicht erforderlich. Die konkrete Umsetzung darf Verträge zusammenfassen, sofern Zustandsbesitz und Fehlerergebnisse klar bleiben.

### Navigation im Detail

Zeilen werden für die Zielberechnung von oben ab 0 gezählt; diese Nummern sind keine IDs. Vertikal wird ausschließlich in der aktuellen Spalte zwischen bestehenden Einträgen gewechselt. Am oberen/unteren Ende gilt Stoppen oder zyklisch erster/letzter Eintrag.

Horizontal wird entsprechend der Richtung eine Zielspalte bestimmt. An der äußeren Grenze gilt Stoppen oder zyklisch gegenüberliegende Spalte. In der Zielspalte gilt:

| Modus | Zielregel |
| --- | --- |
| Letzte Position, Standard | Gültigen Merker verwenden; bei noch nie besuchter Spalte deren obersten Workspace. Ersatz für einen entfernten Merker bleibt E4. |
| Gleiche Zeile, begrenzen | Zeile `min(Quellzeile, Zielhöhe − 1)`. |
| Nur vorhandene gleiche Zeile | Quellzeile muss in der Zielspalte existieren. Fehlt sie, ist dort kein Ziel vorhanden; ob weitere Spalten gesucht werden, bleibt E4. |

Zyklische horizontale Übergänge verwenden denselben Horizontalmodus. Ein Übergang zum bereits aktiven Workspace ist wirkungslos und erzeugt nichts. Merker werden erst durch bestätigte Aktivierung fortgeschrieben. Nach Voranstellen oder Entfernen eines Vorgängers folgt der Merker seiner ID; zeilenbezogene Modi verwenden dagegen die neue aktuelle Zeilennummer.

### Gezieltes Fensterziel und Schutz ohne Fenstermodell

Für „Fenster in neue Spalte rechts“ genügt im Modell die Kombination aus Spalten-/Workspace-Erzeugung, Zielschutz und späterer Aktivierungsbestätigung. Es benötigt weder eine dauerhafte Fenster-ID-Liste noch Programmregeln. Der ausführende M2.6-Code muss später dieses fachliche Ergebnis unterscheiden können:

1. Explizites Fenster und Zielposition prüfen; Schutz für den Aufbau etablieren, bevor Bereinigung das neue Ziel sehen kann.
2. Native Zielerzeugung bestätigen und logische Identitäten zuordnen. Reine Navigation bleibt davon unabhängig.
3. Gewähltes Fenster verschieben und seine tatsächliche Zielzuordnung prüfen. Erst danach dem Fenster durch Aktivierung folgen und diese gesondert bestätigen.
4. Nach Abschluss oder Fehler tatsächlichen Bestand/Belegung abgleichen, dann Schutz freigeben und Bereinigung erneut auswerten.

Erzeugung kann gelingen, während das Fenster schon geschlossen ist. Bewegung kann gelingen, während Aktivierung fehlschlägt. Beide Fälle müssen voneinander und vom vollständigen Erfolg unterscheidbar bleiben. Kein belegtes Ziel als Rücknahme einer fehlgeschlagenen Operation entfernen; kein anderes Fenster ersatzweise bewegen. Die genaue asynchrone Ausführung und Fehlerdiagnostik gehören M2.2/M2.6.

Wenn mehrere laufende Vorgänge dieselbe Fläche benötigen, darf das Ende eines Vorgangs nicht den Schutz des anderen freigeben. Dies muss der Besitzer der Vorgänge beim übergebenen Schutzbestand gewährleisten; ein generisches Sperrsystem im Modell ist dafür nicht vorab nötig.

## Technisch untersuchte Folgen und Grenzen

| Befund / Quelle | Konsequenz für M2.1 |
| --- | --- |
| M0 zeigt eine native Liste mit durch Einfügen/Entfernen/Umordnen veränderlichen Indizes; ungleich lange logische Spalten sind auf Referenzen abbildbar. Quellen und realer Nachweis stehen im [Machbarkeitsbericht](m0-feasibility.md). | Stabile IDs und explizite Zuordnung statt dauerhafter Indexidentität. Ein natives rechteckiges Layout liefert nicht unser Spaltenmodell. Keine zusätzlichen GNOME-APIs werden hier angenommen. |
| M0 zeigt den Konflikt mit GNOMEs eigener dynamischer Bereinigung zusätzlicher leerer Flächen. | Das Modell kann das gewünschte leere Ende beschreiben, aber nicht dessen nativen Erhalt garantieren. Entscheidung über Einstellungsbesitz/native Dynamik vor M2.2–M2.4; keine private Tracker-Manipulation oder Einstellungsänderung durch diese Spezifikation autorisiert. |
| Native Ereignisse und Fensterbestand können sich zwischen Zielberechnung und Ausführung ändern. | IDs und Existenz unmittelbar vor nativer Nutzung erneut prüfen; vor Entfernung Belegung, aktive Fläche und laufenden Schutz neu prüfen. Überholte Bereinigungsvorschläge verwerfen und neu auswerten. Ein einmaliges Modellresultat ist kein Synchronisationsbeweis. |
| Die aktualisierte [TypeScript-Entscheidung](decisions/0001-m1-entwicklungsbasis.md) und [M1-Testanleitung](testing.md) dokumentieren die lokale Prüfkette mit TypeScript 7.0.2, `@girs/gnome-shell` 51.0.1 und `@girs/gjs` 5.6.0 sowie Strict-Prüfung einschließlich `skipLibCheck:false`. Paketkonfiguration und Compileroptionen stimmen damit überein. | Keine erneute Sprachwahl und keine neue Abhängigkeit nötig. Lokale M1-Prüfungen, saubere Quellkopie und inzwischen der echte frische lokale Clone sind im M1-Testprotokoll dokumentiert; keine hier wiederholten Tests und keine VM-Abnahme. |
| Die aktuelle [Compilerkonfiguration](../tsconfig.json) erfasst nur TypeScript-Dateien unterhalb des Quellverzeichnisses; die [Ambient-Datei](../src/ambient.d.ts) bindet dabei Shell-Globals für dessen Typprüfung ein. Tests außerhalb dieses Bereichs werden dadurch noch nicht automatisch kompiliert. | Ein erfolgreicher Gesamtbuild allein beweist weder die Ausführung von Modelltests noch deren Unabhängigkeit von Shell-Globals. Als kleiner Nachweis bietet sich später ein auf Modell und Testeingang begrenzter TypeScript-Prüflauf ohne Shell-Ambient-Datei an. Dessen Ausführung in einem separaten GJS-Prozess darf weder den Erweiterungseinstieg laden noch eine Shell voraussetzen. Das ist ein Prüfvorschlag, noch keine neue Konfiguration oder Runner-Entscheidung. |
| Vorhandene [Tests](../tests/test_package.py) prüfen Paketierung, nicht M2-Logik. Die TypeScript-Entscheidung lässt den Modell-Testzugang offen. | Vor M2.1 den kleinsten lauffähigen Testzugang auf der M1-Basis abstimmen/verifizieren; GJS-Prozess ohne Shell ist ein Kandidat. Node als Testlaufzeit ist nicht durch die bloße Nutzung von npm/TypeScript beschlossen. Jetzt kein Framework oder Coverage-Ziel einführen. |
| Die aktuell eingesehene [Paketierung](../scripts/package_extension.py) verpackt und akzeptiert genau Metadaten und Erweiterungseinstieg. | Falls der Einstieg später ein eigenes Modellmodul importiert, Paketierung und Pakettests gezielt um benötigte Laufzeitdateien ergänzen. Das ist eine spätere technische Folge, kein Grund für einen Bundler oder eine Änderung im jetzigen Auftrag. |

Die Untersuchung beschränkt sich auf vorhandene Dokumente, Quellen und Konfiguration. Keine neuen GNOME-Experimente, kein Shell-Start und keine Desktop-Eingriffe wurden für diese Spezifikation durchgeführt. Echte API-/Integrationsprüfungen bleiben auf der initialen Zielplattform GNOME 51/Wayland in der vereinbarten separaten Umgebung nachzuweisen.

## Testmatrix für die spätere Implementierung

Alle nachstehenden Fälle sind **spezifiziert, noch nicht als M2-Tests implementiert oder ausgeführt**. Nach jeder Strukturänderung die Invarianten und erhaltenen IDs prüfen. Entscheidungsabhängige Erwartungen sind ausdrücklich gekennzeichnet; ein Test darf keinen offenen Vorschlag stillschweigend festschreiben.

### Struktur, Identität und Dynamik

| ID | Eingabe / Ablauf | Aussagekräftige Erwartung |
| --- | --- | --- |
| T01 | Erstübernahme `[w0,w1,w2]`, aktiv `w1` | Genau eine Spalte in derselben Reihenfolge, aktiv/Merker `w1`; kein Bewegungs-/Löschauftrag. Übernahme eines einzigen Workspace ebenfalls gültig. |
| T02 | Leere Erstliste, doppelte IDs, aktive ID außerhalb des Bestands, ungültiger Modus oder Position | Definiertes Fehler-/Abgleichergebnis ohne Teilmutation. Spalten- und Workspace-ID-Duplikate jeweils prüfen. |
| T03 | Spaltenlängen 4/2/1; nur mittlere Spalte oben und unten erweitern | Nur mittlere Liste wächst; keine rechteckige Auffüllung. Zahlen sind Testdaten. |
| T04 | Aktiv und gemerkt `b` in `[a,b]`; `x` davor einfügen, danach `a` entfernen | Aktive ID und Merker bleiben `b`; abgeleitete Zeile ändert sich korrekt. Gelöschte IDs werden nicht neu vergeben. |
| T05 | Reservierte Spalte von Mitte nach links/rechts umordnen; identische Position wiederholen | IDs, Reservierung, Zugehörigkeit, aktive ID und alle Merker bleiben erhalten; Wiederholung unverändert. |
| T06 | Eine leere Spalte reservieren, andere nicht; zusätzliche Spalte anlegen | Reservierung wirkt individuell und begrenzt Anzahl nicht. Leere reservierte Spalte bleibt; Entfernung anderer Spalte zeitlich abhängig von E3. |
| T07 | Reservierung belegter Spalte aufheben | Nur Wert ändert sich; keine Entfernung belegter Workspaces. Reservierung schützt keine beliebigen leeren Zwischenzeilen vor Bereinigung. |
| T08 | Ein vorhandenes leeres Ende wird belegt; erneut bereinigen | Genau ein neues unteres leeres Ende benötigt; andere Spalten unverändert. Bereits leeres Ende benötigt keinen zusätzlichen Workspace. |
| T09 | `[belegt, leer, belegt, leer]`, zweite Zelle inaktiv/ungeschützt | Leeren Zwischenraum entfernen, belegte IDs behalten; letztes leeres Ende erhalten. Erneute Auswertung nach Bestätigung ist unverändert. |
| T10 | Aktive leere Zwischenzelle und leeres Ende; anschließend andere Zelle aktiv bestätigen | Aktive Leere zunächst erhalten; nach Verlassen und aktueller Prüfung als Zwischenraum bereinigbar. Aktives leeres Ende allein erzwingt kein zweites Ende. |
| T11 | Neue leere Zielzelle und neue Spalte während Erstellung/Verschiebung; zwei Vorgänge schützen dasselbe Ziel | Keine Bereinigung des benötigten Ziels; Ende eines Vorgangs hebt übrigen Schutz nicht auf. Nach vollständiger Freigabe tatsächlichen Bestand neu bewerten. |
| T12 | Belegung fehlt/ist unbekannt; oder Fokus fehlt bei vorhandenem Fenster | Kein Entfernungskandidat aus diesen Umständen. Ein inzwischen belegter früherer Kandidat wird vor Ausführung verworfen. |
| T13 | Nur eine Spalte/ein erreichbarer Workspace; vollständig leere dynamische Struktur | Mindeststruktur und aktives Ziel bleiben erhalten; keine leere Spaltenliste. Zeitliche Auswahl weiterer leerer Spalten abhängig von E3. |
| T14 | Neues Ziel rechts erzeugen; dort Fensterbestand bestätigen; anschließend Workspace darüber einfügen | Neue Spalten-/Workspace-ID, übrige Spalten erhalten; Ziel-ID bleibt nach Voranstellen gleich. Rechte Einfügeposition abhängig von E1. Keine automatische obere Reserve. |
| T15 | `[belegt, leer, leer]` in einer verbleibenden Spalte, beide leeren Zellen inaktiv/ungeschützt; danach mittlere Entfernung bestätigen | Letzte leere ID als Reserve behalten, nur mittlere leere ID als Kandidat liefern; keine weitere Reserve. Nach Bestätigung erneute Auswertung unverändert. Mit aktivem/geschütztem mittleren Eintrag diesen zusätzlich behalten. |
| T16 | Belegung des letzten Eintrags unbekannt; dieselbe Auswertung ohne neue Fakten wiederholen | Unvollständigen Nachweis melden, keine Entfernung und keine wiederholt angeforderten spekulativen Enden. Nach bestätigtem Leerstand Reserve behalten, nach bestätigter Belegung ein neues Ende benötigen. |

### Alle sechs Navigationskombinationen

Strukturfixture: `A=[a0,a1,a2,a3]`, `B=[b0,b1]`, `C=[c0]`. Merker zunächst `B=b1`, `C=c0`. Navigation wird isoliert ausgewertet; Bereinigung verändert dieses Fixture nicht nebenbei. Reservierung allein würde leere Zwischenzeilen nicht vor Bereinigung schützen.

Jede Tabellenzeile beginnt wieder im angegebenen Ausgangszustand. Für den Randtest rechts ab `c0` ist der Merker von A ausdrücklich `a2`.

| ID | Horizontalmodus | Randmodus | Rechts ab `a3` | Rechts ab äußerem `c0` |
| --- | --- | --- | --- | --- |
| N01 | Letzte Position | Stoppen | `b1` | Unverändert `c0` |
| N02 | Letzte Position | Zyklisch | `b1` | `a2` |
| N03 | Gleiche Zeile, begrenzen | Stoppen | `b1` | Unverändert `c0` |
| N04 | Gleiche Zeile, begrenzen | Zyklisch | `b1` | `a0` |
| N05 | Nur vorhandene gleiche Zeile | Stoppen | In B kein Ziel; Suchregel E4 offen | Unverändert `c0` |
| N06 | Nur vorhandene gleiche Zeile | Zyklisch | In B kein Ziel; Suchregel E4 offen | `a0` |

N05/N06 prüfen bereits verbindlich: kein ungültiges `b3`, kein Erzeugen und keine vorgetäuschte Aktivierung. Ob nach dem erfolglosen unmittelbaren Nachbarn weitergesucht wird, muss E4 entscheiden. Für einen trennscharfen Folgetest `A=[a0,a1,a2]`, `B=[b0]`, `C=[c0,c1,c2]`, aktiv `a2` verwenden: Stoppen des Wechsels oder `c2` hängen von dieser Entscheidung ab.

Zusätzlich erforderlich:

| ID | Ablauf | Erwartung |
| --- | --- | --- |
| N07 | Standardwerte laden; eine noch nie besuchte Spalte erreichen | Letzte-Position-Modus und Stoppen; erster Besuch oberster Workspace. |
| N08 | Zwischen Spalten hin und zurück aktivieren; danach oben einfügen und Spalten umordnen | Bestätigte letzte IDs wiederfinden, nicht alte Zeilennummern. Zeilenmodi folgen dagegen aktuellen Zeilen. |
| N09 | Links vom ersten, rechts vom letzten; hoch bei `a0`, runter bei `a3` | Beide Ränder und beide Richtungen mit Stoppen/zyklisch prüfen; vertikal zyklisch `a0↔a3`, ohne Spaltenwechsel. |
| N10 | Eine Spalte; eine Zelle je Spalte; insgesamt nur eine Zelle | Vorhandene gültige Ziele oder unveränderter Zustand, keine Erzeugung. Gleiche aktive Ziel-ID ist wirkungslos. |
| N11 | Nur Ziel berechnen; Aktivierung scheitert; danach anderes tatsächliches Ziel bestätigen | Berechnung/Fehler verändern keine aktive ID oder Merker; bestätigte Aktivierung aktualisiert genau die betroffene Spalte. |
| N12 | Gemerkte Zelle entfernen; anschließend in deren Spalte wechseln | Entfernte ID nie dereferenzieren; konkretes Ersatzziel erst nach E4 festschreiben. „Nie besucht“ weiterhin separat testen. |

### Abgleich- und Fehlergrenze

| ID | Ablauf | Modellnachweis / spätere Integration |
| --- | --- | --- |
| F01 | Ziel wird nach Berechnung entfernt oder nativ umgeordnet | Keine Verwendung alter Indizes. Entfernte ID ablehnen/Abgleich anfordern; überlebende IDs erhalten. Native Ordnungsregel abhängig von E6. |
| F02 | Externe aktive Fläche entfällt; tatsächliche neue aktive Fläche wird gemeldet | Vor neuem Bestand keine ungültige Navigation; danach tatsächliche aktive ID übernehmen. Alte Belegung nicht als aktuelle Wahrheit nutzen. |
| F03 | Neue externe Workspace-ID oder unauflösbare Zuordnung | Kein stilles Anhängen oder Zurücksetzen. Konkretes Ergebnis nach E6; bekannte überlebende Identitäten nicht unbemerkt austauschen. |
| F04 | Zielerzeugung gelungen, Fenster geschlossen oder Verschieben fehlgeschlagen | Geschütztes Ziel bis Fehlerabgleich erhalten; kein belegtes Ziel als Rollback löschen. Modell verarbeitet aktuelle Fakten; reale Fensterbewegung erst M2.6 prüfen. |
| F05 | Bewegung gelungen, Aktivierung fehlgeschlagen | Bewegung und fehlendes Folgen unterscheidbar; aktive ID nicht auf Wunschziel setzen. Reales Verhalten M2.6 nachweisen. |
| F06 | Doppelte Bestätigung desselben Bestands oder verspätetes Ergebnis für nicht mehr laufenden Vorgang | Keine doppelte Zuordnung/Erzeugung; verspäteter Abschluss darf Schutz anderer Vorgänge nicht aufheben. Ausführungsbesitzer und Modell gemeinsam testen. |
| F07 | Für eine Spalte mit belegtem Ende neue Reserve-ID vorsehen; native Erstellung scheitert | Vorgesehene ID ist kein navigierbarer Bestand, aktive Position bleibt unverändert. Fehlendes Ende bleibt als Bedarf erkennbar; kein Erfolg der Bereinigung und keine Entfernung als destruktive Rücknahme. |

Modelltests dürfen die Fakten für F01–F07 kontrolliert liefern. Signalreihenfolge, native Lebensdauer, Sticky-/Dialogfenster, mehrere Monitore, native Dynamik, Wiederaktivierung und reale Fenstersicherheit müssen zusätzlich in M2.2/M2.6/M2.7/M2.8 geprüft werden. Testdoubles ersetzen diese Nachweise nicht.

### Anforderungen an den späteren Testlauf

- Modell und Testeingang ohne laufende Shell und ohne Import des Erweiterungseinstiegs laden können; dabei darf kein Ressourcenaufbau stattfinden.
- Modell auch ohne die Shell-Ambient-Definitionen streng prüfen. Ein fehlender GI-Import allein genügt nicht, wenn Shell-Globals bereits durch den gesamten Compilerlauf verfügbar sind.
- Für reine Auswertungen den Eingabezustand vor/nach dem Aufruf vergleichen; T02 prüft zusätzlich unveränderte Eingaben bei Ablehnung. Die Ergebniserwartung und die Zustandsinvarianten getrennt prüfen.
- Einen absichtlich verletzten Erwartungswert als Fehlschlag mit von null verschiedenem Prozessstatus nachweisen, anschließend den Fehler entfernen. Ein Runner, der nur Ausgaben schreibt oder Tests nicht lädt, erfüllt die Abnahme nicht.
- Erst wenn diese Modelltests tatsächlich an die lokale Prüfkette angeschlossen sind, kann deren Erfolg im M2.1-Nachweis stehen. Die gegenwärtige M1-Prüfkette enthält nach dem Paketfehlerfix laut Testanleitung 15 Paket-/CLI-Tests und sieben M0-Launcher-Tests, noch keine Modelltests.

## Offene Entscheidungen mit konkreten Optionen

Keine Option dieser Tabelle ist durch ihre Erwähnung angenommen. Vor der jeweils betroffenen Implementierung entscheiden; unabhängige Strukturtests können vorher umgesetzt werden.

| Bezug | Frage | Kurze Optionen und Auswirkung |
| --- | --- | --- |
| E1 | Neue Spalte „rechts“ bei vorhandenem Nachbarn | Direkt rechts der Quellspalte einfügen: räumlich benachbart, Nachbarn rücken weiter. Ganz rechts anhängen: bestehende Nachbarschaften bleiben weitgehend erhalten. |
| E1 | Allgemeines Einfügen/Erzeugen und Aktivierung | Position relativ zum aktiven Ziel oder explizit gewählter Position; beim Erzeugen aktivieren oder erst durch separaten Befehl. Primitive bekommen deshalb zunächst eine explizite Position und keine implizite Aktivierung. Besonders leeres neues oberes Ziel muss bis zur Nutzbarkeit geschützt sein. |
| E1/E2 | Reservierung der allerersten übernommenen Spalte | Dynamisch übernehmen oder unmittelbar reservieren. Aktive Fläche/Mindeststruktur bleiben bei beiden sicher; späterer Leerstand kann verschieden behandelt werden. Kein Default dafür vereinbart. |
| E3 | Zeitpunkt vollständig leerer dynamischer Spaltenbereinigung | Nach Verlassen beim nächsten Abgleich; alternativ erst nach einem ausdrücklich definierten späteren Auslöser. Aktive/gerade erzeugte Ziele bleiben in beiden Fällen geschützt. Kein stillschweigend eingeführtes Zeitlimit. |
| E4 | Merker wurde entfernt | Obersten verbleibenden Workspace wählen: einfach und vorhersehbar. Nächste verbleibende frühere Zeilenposition wählen: räumliche Nähe, benötigt zusätzliche Positionsinformation. |
| E4 | Strikter Zeilenmodus trifft zu kurze Nachbarspalte | Wechsel unterlassen: unmittelbare Nachbarschaft. Bis zur nächsten passenden Spalte suchen: überspringt Bereiche, benötigt bei zyklischem Rand eine begrenzte Suche. |
| E5 | Welche Fenster belegen eine Fläche? | Vorhandene Fenster konservativ zählen; oder ausdrücklich geprüfte Sonderregeln für Sticky-/Dialog-/Nebenmonitor-/entstehende Fenster festlegen. Keine Ableitung aus Fokus und keine Änderung bestehender Monitoreinstellungen. Technische Wirkung je Fenstertyp in M2.2 untersuchen. |
| E6 | Extern erzeugte Workspaces zuordnen | Einer bestimmten bestehenden Spalte nach klarer Positionsregel zuordnen; oder eigene Spalte erzeugen. Ohne vereinbarte Regel Konflikt melden, keine automatische Erstübernahme wiederholen. |
| E6 | Externe native Umsortierung / unauflösbare Zuordnung | Logische Spalten bei überlebenden IDs beibehalten und native Ordnung gesondert behandeln; oder nach ausdrücklich vereinbarter Übernahmeregel neu ordnen. Bei nicht rekonstruierbarem Bestand: gemeinsame Spalte übernehmen oder sichere Restzuordnung mit sichtbarem Konflikt erhalten. Kein Fenster dafür verschieben/schließen. |
| E7 | Zuordnung bei kurzer Deaktivierung | Sitzungsgebunden im Speicher halten oder geeigneten minimalen sitzungsgebundenen Speicher verwenden. Ort, Lebensdauer und Verhalten nach nativer Bereinigung untersuchen; keine M5-Wiederherstellung daraus machen. |

Die Strategie gegenüber GNOMEs eigener Dynamik ist zusätzlich eine offene technische Entscheidung mit Produkt-/Einstellungsfolgen: statischer nativer Modus plus eigene Dynamik erfordert ausdrücklich autorisierten Einstellungsbesitz und sicheres Rücksetzen; native Dynamik zu übernehmen muss den nachgewiesenen Konflikt mit unabhängigen leeren Enden lösen. M0 belegt den Konflikt, aber keine produktive Lösung. Eine private Tracker-Manipulation ist nicht als angenommene Alternative dokumentiert.

## Erster Implementierungsschritt nach M1

Nach tatsächlicher M1-Abnahme und Prüfung dieser Entwurfsvorschläge zunächst **nur Identitäten, geordnete Spalten, validierte Erstübernahme, Strukturinvarianten und bestätigte aktive Position** mit GNOME-unabhängigen Tests für Übernahme und ungültige Bestände aus T01/T02 implementieren. Für Reservierung der Erstspalte einen expliziten Eingabewert verwenden; keinen offenen Produktdefault erfinden. Den kleinsten Testzugang dabei anhand der dann abgenommenen M1-Basis nachweisen.

Darauf können explizite Strukturänderungen mit T03/T04, Reservierung/Spaltenumordnung und reine Navigationszielberechnung mit N01–N12 folgen, soweit E4 geklärt ist. Automatische Bereinigung, native Synchronisation und Fensteroperationen anschließend nach den jeweils nötigen Entscheidungen integrieren. Keine M2-Codeänderung vor M1-Abnahme aus dieser vorbereitenden Spezifikation ableiten.

**Nachweisstand dieses Dokuments:** Quellen und vorhandene Konfiguration lesend untersucht; zwei unabhängige Leseprüfungen zu Modellumfang und Testfällen eingearbeitet. Die spätere Testmatrix ist eine Spezifikation, kein Testprotokoll. M2.1-Implementierung, GNOME-Integration und deren Abnahmen bleiben offen. Die Prüfung bestätigt die Trennung von Zielberechnung und tatsächlicher Aktivierung sowie von Erstellungsbedarf und bestätigtem Bestand. Native Dynamik, Test-/Konfigurationszugang und offene E1–E7 bleiben Entscheidungsvoraussetzungen; diese Spezifikation wählt dafür keine Lösung.
