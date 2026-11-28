# M2.1 – Spezifikation des GNOME-unabhängigen Workspace-Modells

> **Ausrichtung seit [Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md):** Spalten sind Stapel mit Schwerkraft. Index 0 ist die Basis unten, „hoch“ geht im Stapel nach oben, der virtuelle Platz liegt oben, Zeilen zählen vom Boden. Ältere Formulierungen wie „unten/Ende der Spalte“ meinen die Oberseite des Stapels, „oberster Workspace“ meint die Basis.

Stand: 2026-11-27. **Vorbereitende Spezifikation; weder implementiert noch als Architektur angenommen.** M1s VM-Acceptance bleibt offen; der lokale frische Clone ist separat nachgewiesen. Dieses Dokument schließt M2.1 nicht ab. Der [M2-Detailplan](m2-plan.md) führt die noch offenen Entscheidungen und Abhängigkeiten.

Grundlagen: [Arbeitsregeln](../AGENTS.md), [Projektvision](../PROJECT_VISION.md), [Implementierungsplan](../IMPLEMENTATION_PLAN.md), [M2-Detailplan](m2-plan.md), [M0-Machbarkeitsbericht](m0-feasibility.md) und [TypeScript-Entscheidung](decisions/0001-m1-development-baseline.md). Die ausdrücklichen Nutzerentscheidungen bleiben maßgeblich. Offene Teile von E1–E7 und ergänzende technische Optionen werden hier nicht zu Beschlüssen.

## Ziel und Acceptanceumfang

M2.1 soll die fachliche Struktur und ihre Änderungen ohne laufende GNOME Shell prüfen können: unabhängig lange, geordnete Spalten, stabile Workspace-Identitäten, individuelle Reservierung, aktive und gemerkte Positionen sowie konfigurierbare Richtungsnavigation. Für dynamische Bereinigung und gezielte Erzeugung werden die erforderlichen Fakten und Ergebnisse beschrieben. Native Erstellung, Entfernung, Fensterbewegung und Aktivierung erfolgen später außerhalb dieses Modells.

Die folgende Datenbeschreibung und die Operationsnamen sind **kleine, überprüfbare Entwurfsvorschläge**. Weder Klassen, konkrete TypeScript-Typen, Dateiaufteilung noch ein Synchronisationsframework sind damit angenommen. Ein kleines TypeScript-Modul mit gewöhnlichen Daten und Funktionen wäre ein geeigneter Ausgangspunkt; zusätzliche Schichten brauchen einen nachgewiesenen Bedarf.

Eine spätere M2.1-Acceptance verlangt implementierte, GNOME-unabhängige Tests der Struktur, Identitäten, Fehlerergebnisse, Reservierung und aller sechs Navigationskombinationen. Entscheidungsabhängige Fälle dürfen erst nach ihrer Klärung als fertiges Produktverhalten implementiert werden. Modelltests beweisen keine GNOME-Kompatibilität.

## Vereinbarte fachliche Regeln

| Thema | Verbindliche Grundlage für diese Spezifikation |
| --- | --- |
| Struktur | Geordnete horizontale Spalten enthalten jeweils eine eigene geordnete vertikale Workspace-Liste. Spalten dürfen ungleich lang sein; keine rechteckige Auffüllung. |
| Reservierung | Jede Spalte kann individuell reserviert werden. Eine Reservierung erhält die Spalte auch bei Leerstand, dann als logische Spalte ohne nativen Workspace. Zusätzliche dynamische Spalten bleiben möglich. Reservierung ist keine feste Gesamtzahl. |
| Dynamik | GNOMEs native Dynamik bleibt aktiv ([Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Jede Spalte hat unten genau einen virtuellen leeren Platz, der nicht als native ID geführt wird. Beim Betreten entsteht dort synchron ein nativer Workspace. Leere, nicht aktive Workspaces entfernt GNOME; das Modell gleicht nur ab und liefert keine Entfernungsaufträge. |
| Ganze Spalten umordnen | Spaltenidentität, Reservierung und zugehörige Workspaces bleiben zusammen. |
| Gezieltes neues Ziel rechts | Für ein ausdrücklich ausgewähltes Fenster eine neue dynamische Spalte rechts erzeugen, Fenster dorthin bewegen und nach Erfolg folgen. Einfügeposition bei vorhandenem rechten Nachbarn bleibt offen. |
| Stapeln | Neue Workspaces kommen oben auf den Stapel. Einfügen unter die Basis ist gestrichen ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)). |
| Horizontal navigieren | Drei Modi: letzte Position der Zielspalte; gleiche Zeile mit Begrenzung; nur vorhandene gleiche Zeile. Standard: letzte Position, beim ersten Besuch oberster Workspace. |
| Randverhalten | Stoppen oder zyklisch, Standard stoppen. Rechter Rand ist der Neue-Spalte-Platz (GNOMEs leerer End-Workspace, [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md)). Richtungsnavigation erzeugt keine Spalten; das Betreten des virtuellen unteren Platzes erzeugt dort just-in-time einen nativen Workspace. |
| Erstübernahme | Beim allerersten Einschalten vorhandene native Workspaces in ihrer Reihenfolge als eine Spalte übernehmen; Fenster bleiben auf ihren Workspaces. |
| Fensterbewegung | Bestehende und neue Ziele unterstützen; nach erfolgreichem Verschieben Ziel aktivieren und folgen. Native Teilfehler dürfen nicht als vollständiger Erfolg erscheinen. |

Programmzuordnung, Startprogramme und programmbezogenes Neuordnen gehören M4. Der Detailplan nennt den späteren Schutz programmgebundener Spalten; daraus wird hier kein Programmfeld, Regelwerk oder System von Schutzgründen vorab abgeleitet. M2 benötigt seine eigenständig nutzbare Reservierung. Die M2-Acceptance muss den im Detailplan geforderten modellseitigen Schutz programmgebundener Spalten als gesonderten Prüffall berücksichtigen; welche minimale Eingabe ihn ausdrückt, ist im ersten Strukturentwurf noch nicht festgelegt. Reale Programmerkennung und Zuordnungsregeln bleiben M4. Wiederherstellung nach Neustart, Prozesszustände und Persistenzformate gehören M5. Gesten, Animation, Übersicht und Bedienoberflächen gehören M3.

## Kleinster Zustand und sein Besitz

| Information | Vorgeschlagene Bedeutung und Besitz |
| --- | --- |
| Geordnete Spalten | Modell besitzt Spalten-ID, Workspace-ID-Liste und Reservierungswert jeder Spalte. Die Reihenfolge der Listen ist die logische Anordnung. |
| Workspace-Identität | Eine ID pro logischem Workspace. Eine separate Zell-ID zusätzlich zur Workspace-ID ist nicht nötig: jede Zelle bezeichnet genau einen Workspace. |
| Aktive Position | Modell hält die zuletzt bestätigte aktive Workspace-ID. Spalte und Zeile daraus ableiten; keine unabhängig veränderbaren Koordinaten doppelt speichern. |
| Letzte Position je Spalte | Letzte bestätigte Workspace-ID der Spalte. Nach E4 werden „nie besucht“ und „durch Entfernung verloren“ gleich behandelt (`null`, oberster Workspace); ein verlorener Merker ist kein gültiges Navigationsziel. |
| Navigationseinstellung | Horizontalmodus und Randmodus; vorbelegte Werte letzte Position/stoppen. Nur gültige Werte übernehmen. Speicherung oder grafische Konfiguration ist hier nicht festgelegt. |
| Belegung | Die GNOME-Anbindung liefert je Workspace `leer`, `belegt` oder `unbekannt` nach GNOMEs Regel: Fenster „auf allen Workspaces“ zählen nicht, minimierte Fenster und Dialoge zählen. Das Modell benötigt weder Fensterobjekte noch Fenstertitel, Programmkennungen oder vollständige Fensterlisten. Belegung dient der Abbildung, nicht eigenen Entfernungen. |
| Vorübergehender Zielschutz | Ausführender Aufrufer besitzt die laufenden Erzeugungs-/Verschiebevorgänge und übergibt deren geschützte Workspace-IDs; nötigenfalls die im Aufbau befindliche Spalten-ID. Schutz muss vor der ersten Bereinigung gelten und bis zum bestätigten Abschluss oder sicheren Fehlerabgleich reichen. |
| Native Referenzen | Spätere GNOME-Anbindung besitzt Zuordnung zwischen IDs und aktuellen nativen Referenzen, deren Gültigkeitsprüfung, Signale und native Reihenfolge. Keine `Meta.Workspace`-/`Meta.Window`-Objekte im Modell. |

Für einen Modellzustand gibt es genau einen schreibenden Besitzer. Aufrufer dürfen dessen Listen nicht nebenläufig oder über zurückgegebene veränderbare Referenzen umgehen. Ob dies durch Kopien oder eine andere kleine Zugriffskonvention erreicht wird, ist eine Implementierungsentscheidung. Belegung und laufende Vorgänge müssen nicht als zweite, dauerhafte Wahrheit im Modell gespeichert werden; explizite Eingaben je Auswertung genügen als Vorschlag.

Der Modellimport legt keine Ressourcen an. Das Modell startet keine Timer, schließt keine Fenster, schreibt keine Einstellungen oder Dateien und greift nicht auf Shell-Globals zu. Wo minimale Zuordnungsdaten für Deaktivieren/Wiederaktivieren innerhalb derselben Sitzung leben, bleibt M2.7/E7. Keine globale Singleton- oder Festplattenlösung dafür vorwegnehmen.

### Identität ist keine Position

Spalten- und Workspace-IDs sind innerhalb ihrer jeweiligen Art eindeutig und werden während ihrer Lebensdauer nicht geändert oder für entfernte Objekte wiederverwendet. Der aufrufende Besitzer kann frische IDs bereitstellen; dafür ist keine UUID-Abhängigkeit erforderlich. Der Vergabebesitzer gewährleistet die Nichtwiederverwendung, etwa mit fortlaufender Vergabe; das Modell braucht dafür nicht vorab ein Archiv entfernter IDs. Eindeutigkeit muss auch bei Wiederaktivierung mit weiterverwendeten IDs erhalten bleiben. Sitzungs- oder neustartübergreifende Identitäten sind damit nicht zugesagt.

Spaltenindex, Zeilenindex und nativer Listenindex sind abgeleitete, veränderliche Positionen. Beispiel: Aus `A=[a,b]` wird durch Voranstellen `A=[x,a,b]`; aktive ID `b` und Merker `b` bleiben erhalten, ihre Zeilennummer ändert sich. Beim Umordnen ganzer Spalten wechseln weder Workspace-IDs noch ihre Spaltenzugehörigkeit. Die Aufzählung aller logischen IDs ist noch keine Entscheidung über eine dauerhaft identische native Reihenfolge.

## Invarianten und Übergänge

Die folgenden Bedingungen gelten für einen **erfolgreich abgeglichenen Strukturzustand**:

1. Mindestens eine Spalte und ein erreichbarer nativer Workspace existieren. Jede Spalte enthält mindestens einen nativen Workspace, oder sie ist eine reservierte beziehungsweise geschützte leere logische Spalte; deren virtueller Platz entsteht nativ erst beim Betreten.
2. Spalten-IDs sind eindeutig; jede Workspace-ID kommt genau einmal in genau einer Spalte vor. Keine Doppelzuordnung oder Verweise auf erfundene native Flächen im bestätigten Bestand.
3. Die aktive ID existiert. Der Merker ihrer Spalte entspricht dieser zuletzt bestätigten aktiven ID. Andere gültige Positionsmerker gehören jeweils zu ihrer Spalte. Entfernte Merker werden als verloren behandelt, niemals anhand alter Indizes auf andere Workspaces umgedeutet.
4. Einfügen und Bereinigen innerhalb einer Spalte verändert weder Workspace-Anzahl noch Reihenfolge anderer verbleibender Spalten. Umordnen einer ganzen Spalte ändert nur deren horizontale Position; Reservierung, aktive ID und Merker bleiben bei ihren Identitäten.
5. Reservierung erhält die logische Spalte, auch wenn GNOME ihren letzten nativen Workspace entfernt hat. Aufheben der Reservierung entfernt keinen belegten Workspace.
6. Das Modell erzeugt keine Entfernungsaufträge. Native Entfernungen durch GNOME werden anhand der ID abgeglichen; unbekannte Belegung und fehlender Fensterfokus ändern daran nichts.

**Virtueller Platz:** Jede Spalte endet mit genau einem leeren Platz. Ist ihr letzter nativer Workspace leer, ist er selbst dieser Platz. Ist er belegt, liegt darunter ein virtueller Platz ohne native ID. Wird er betreten (Navigation oder Fensterverschiebung), liefert das Modell einen Erstellungsauftrag mit Zielposition. Die GNOME-Anbindung erzeugt, sortiert und aktiviert beziehungsweise belegt den Workspace im selben synchronen Schritt, weil GNOME nicht aktive leere Workspaces sofort entfernt (gemessen). Erst die bestätigte Erstellung macht die neue ID zum Bestand; ein fehlgeschlagener Auftrag hinterlässt keinen erfundenen Workspace.

**Neue-Spalte-Platz:** Rechts von der letzten Spalte liegt der **Neue-Spalte-Platz**: GNOMEs leerer End-Workspace. Horizontal wird er wie eine leere rechteste Spalte erreicht; Richtungsnavigation erzeugt dabei nichts, weil GNOME diesen Workspace selbst bereithält. Erst ein dort abgelegtes Fenster macht ihn zu einer neuen Spalte; GNOME legt dann einen neuen End-Workspace an. Das Modell führt seine native ID getrennt von den Spalten.

Leere native Workspaces innerhalb einer Spalte, etwa nach dem Schließen des letzten Fensters, sind Übergangszustände. GNOME entfernt sie nach dem Verlassen; das Modell entfernt die gemeldete ID aus ihrer Spalte und verwirft betroffene Merker. Erstübernahme und externe Ereignisse werden ebenso abgeglichen, ohne Fenster zu verschieben.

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
| Navigationsziel bestimmen | Abgeglichene Struktur, bestätigte aktive ID, Richtung, aktuelle Modi/Merker | Bestehende Ziel-ID oder begründeter Stillstand beziehungsweise Stillstand im strikten Zeilenmodus nach E4. Weder aktive ID noch Merker verändern; keine Erzeugung, Entfernung oder Fensterbewegung. |
| Aktivierung bestätigen | Tatsächlich beobachtete aktive Workspace-ID | Aktive ID und Merker ihrer Spalte aktualisieren. Auch fremd ausgelöste Aktivierung berücksichtigen. Ein berechnetes Ziel oder fehlgeschlagener Aktivierungsversuch genügt nicht. |
| Virtuellen Platz betreten | Spalten-ID, abgeglichener Bestand | Erstellungsauftrag mit Zielposition unter dem letzten nativen Workspace dieser Spalte. Keine nativen Aufrufe; die neue ID gilt erst nach bestätigter Erstellung als Bestand. |
| Native Entfernung abgleichen | Von GNOME gemeldete entfernte ID | ID aus ihrer Spalte entfernen, Merker verwerfen. Eine unreservierte Spalte ohne native Workspaces entfällt; eine reservierte bleibt als logische Spalte. Unbekannte IDs als Abgleichbedarf melden. |
| Bestätigte Bestandsänderung übernehmen | Aktuelle IDs/Existenz und aktive ID; bekannte Zuordnung überlebender IDs; bestätigte Einfüge-/Entfernungs-/Ordnungsänderungen | Tatsächliche Existenz übernehmen, überlebende Identitäten erhalten und verlorene Merker erkennen. Eine bereits extern entfernte Fläche nicht als „geschützt noch vorhanden“ führen. Unklare externe Zugänge/Ordnungen oder entfallene Spaltenzuordnung nach E6 behandeln; keine erfundene Standardspalte oder stillschweigende Neuübernahme. |

Ein allgemeines Ereignisprotokoll, ein Command-Bus, Repository-Interfaces oder eine Transaktionsbibliothek sind dafür nicht erforderlich. Die konkrete Umsetzung darf Verträge zusammenfassen, sofern Zustandsbesitz und Fehlerergebnisse klar bleiben.

### Navigation im Detail

Zeilen werden für die Zielberechnung vom Boden ab 0 gezählt ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)); diese Nummern sind keine IDs. Vertikal wird ausschließlich in der aktuellen Spalte zwischen bestehenden Einträgen gewechselt. Über einem belegten obersten Eintrag ist der virtuelle Platz das obere Ende. Am oberen/unteren Ende gilt Stoppen oder zyklisch erster/letzter Eintrag.

Horizontal wird entsprechend der Richtung eine Zielspalte bestimmt. Der Neue-Spalte-Platz zählt horizontal als leere rechteste Spalte mit Zeile 0. An der äußeren Grenze gilt Stoppen oder zyklisch gegenüberliegende Spalte. In der Zielspalte gilt:

| Modus | Zielregel |
| --- | --- |
| Letzte Position, Standard | Gültigen Merker verwenden; bei noch nie besuchter Spalte deren Basis. Ein entfernter Merker wird wie „nie besucht“ behandelt (E4). |
| Gleiche Zeile, begrenzen | Zeile `min(Quellzeile, Zielhöhe − 1)`. |
| Nur vorhandene gleiche Zeile | Quellzeile muss in der Zielspalte existieren. Fehlt sie, ist dort kein Ziel vorhanden; weitere Spalten werden nicht durchsucht (E4). |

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
| M0 zeigt den Konflikt mit GNOMEs eigener dynamischer Bereinigung zusätzlicher leerer Flächen. | Gelöst durch [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md): native Dynamik beibehalten, virtuelle Plätze, Messung in GNOME 51 bestanden. Keine Einstellungsänderung und keine private Tracker-Manipulation. |
| Native Ereignisse und Fensterbestand können sich zwischen Zielberechnung und Ausführung ändern. | IDs und Existenz unmittelbar vor nativer Nutzung erneut prüfen; vor Entfernung Belegung, aktive Fläche und laufenden Schutz neu prüfen. Überholte Bereinigungsvorschläge verwerfen und neu auswerten. Ein einmaliges Modellresultat ist kein Synchronisationsbeweis. |
| Die aktualisierte [TypeScript-Entscheidung](decisions/0001-m1-development-baseline.md) und [M1-Testanleitung](testing.md) dokumentieren die lokale Check-Pipeline mit TypeScript 7.0.2, `@girs/gnome-shell` 51.0.1 und `@girs/gjs` 5.6.0 sowie Strict-Prüfung einschließlich `skipLibCheck:false`. Paketkonfiguration und Compileroptionen stimmen damit überein. | Keine erneute Sprachwahl und keine neue Abhängigkeit nötig. Lokale M1-Prüfungen, saubere Quellkopie und inzwischen der echte frische lokale Clone sind im M1-Testprotokoll dokumentiert; keine hier wiederholten Tests und keine VM-Acceptance. |
| Die aktuelle [Compilerkonfiguration](../tsconfig.json) erfasst nur TypeScript-Dateien unterhalb des Quellverzeichnisses; die [Ambient-Datei](../src/ambient.d.ts) bindet dabei Shell-Globals für dessen Type-Checking ein. Tests außerhalb dieses Bereichs werden dadurch noch nicht automatisch kompiliert. | Ein erfolgreicher Gesamtbuild allein beweist weder die Ausführung von Modelltests noch deren Unabhängigkeit von Shell-Globals. Als kleiner Nachweis bietet sich später ein auf Modell und Testeingang begrenzter TypeScript-Prüflauf ohne Shell-Ambient-Datei an. Dessen Ausführung in einem separaten GJS-Prozess darf weder den Extension-Einstieg laden noch eine Shell voraussetzen. Das ist ein Prüfvorschlag, noch keine neue Konfiguration oder Runner-Entscheidung. |
| Vorhandene [Tests](../tests/test_package.py) prüfen Packaging, nicht M2-Logik. Die TypeScript-Entscheidung lässt den Modell-Testzugang offen. | Vor M2.1 den kleinsten lauffähigen Testzugang auf der M1-Basis abstimmen/verifizieren; GJS-Prozess ohne Shell ist ein Kandidat. Node als Testlaufzeit ist nicht durch die bloße Nutzung von npm/TypeScript beschlossen. Jetzt kein Framework oder Coverage-Ziel einführen. |
| Die aktuell eingesehene [Packaging](../scripts/package_extension.py) verpackt und akzeptiert genau Metadaten und Extension-Einstieg. | Falls der Einstieg später ein eigenes Modellmodul importiert, Packaging und Pakettests gezielt um benötigte Laufzeitdateien ergänzen. Das ist eine spätere technische Folge, kein Grund für einen Bundler oder eine Änderung im jetzigen Auftrag. |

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
| T06 | Eine leere Spalte reservieren, andere nicht; GNOME entfernt jeweils den letzten nativen Workspace | Reservierte Spalte bleibt als logische Spalte ohne native ID; unreservierte Spalte entfällt. Reservierung begrenzt die Anzahl nicht. |
| T07 | Reservierung belegter Spalte aufheben | Nur Wert ändert sich; keine Entfernung belegter Workspaces. Reservierung schützt keine beliebigen leeren Zwischenzeilen vor Bereinigung. |
| T08 | Virtuellen Platz einer Spalte betreten; Erstellung bestätigen; dort ein Fenster ablegen | Erstellungsauftrag nur für diese Spalte; nach Bestätigung neue ID am Spaltenende und erneut genau ein virtueller Platz darunter. Andere Spalten unverändert. |
| T09 | `[belegt, leer, belegt]`; GNOME meldet Entfernung der leeren ID | Nur diese ID entfällt, belegte IDs und Reihenfolge bleiben; kein eigener Entfernungsauftrag. |
| T10 | Aktive leere Zelle; anschließend andere Zelle aktiv bestätigen und Entfernung melden | Zunächst unverändert; nach gemeldeter Entfernung ID und Merker verwerfen, aktive ID bleibt gültig. |
| T11 | Neue leere Zielzelle und neue Spalte während Erstellung/Verschiebung; zwei Vorgänge schützen dasselbe Ziel | Keine Bereinigung des benötigten Ziels; Ende eines Vorgangs hebt übrigen Schutz nicht auf. Nach vollständiger Freigabe tatsächlichen Bestand neu bewerten. |
| T12 | Belegung fehlt/ist unbekannt; oder Fokus fehlt bei vorhandenem Fenster | Kein Entfernungskandidat aus diesen Umständen. Ein inzwischen belegter früherer Kandidat wird vor Ausführung verworfen. |
| T13 | Nur eine Spalte/ein erreichbarer Workspace; vollständig leere dynamische Struktur | Mindeststruktur und aktives Ziel bleiben erhalten; keine leere Spaltenliste. Zeitliche Auswahl weiterer leerer Spalten abhängig von E3. |
| T14 | Neues Ziel rechts erzeugen; dort Fensterbestand bestätigen; anschließend Workspace darüber einfügen | Neue Spalten-/Workspace-ID, übrige Spalten erhalten; Ziel-ID bleibt nach Voranstellen gleich. Rechte Einfügeposition abhängig von E1. Keine automatische obere Reserve. |
| T15 | Erstellungsauftrag scheitert oder wird nicht bestätigt | Keine neue ID im Bestand, virtueller Platz bleibt; wiederholtes Betreten liefert denselben Auftrag. |
| T16 | Entfernung einer unbekannten oder bereits entfernten ID gemeldet | Abgleichbedarf melden, keine Teilmutation. |

### Alle sechs Navigationskombinationen

Strukturfixture: `A=[a0,a1,a2,a3]`, `B=[b0,b1]`, `C=[c0]`. Merker zunächst `B=b1`, `C=c0`. Navigation wird isoliert ausgewertet; Bereinigung verändert dieses Fixture nicht nebenbei. Reservierung allein würde leere Zwischenzeilen nicht vor Bereinigung schützen.

Jede Tabellenzeile beginnt wieder im angegebenen Ausgangszustand. Rechts von C liegt der Neue-Spalte-Platz `n`. Für den Randtest rechts ab `n` ist der Merker von A ausdrücklich `a2`.

| ID | Horizontalmodus | Randmodus | Rechts ab `a3` | Rechts ab `c0` | Rechts ab äußerem `n` |
| --- | --- | --- | --- | --- | --- |
| N01 | Letzte Position | Stoppen | `b1` | `n`, nichts erzeugt | Unverändert `n` |
| N02 | Letzte Position | Zyklisch | `b1` | `n`, nichts erzeugt | `a2` |
| N03 | Gleiche Zeile, begrenzen | Stoppen | `b1` | `n`, nichts erzeugt | Unverändert `n` |
| N04 | Gleiche Zeile, begrenzen | Zyklisch | `b1` | `n`, nichts erzeugt | `a0` |
| N05 | Nur vorhandene gleiche Zeile | Stoppen | In B kein Ziel (E4) | `n`, nichts erzeugt | Unverändert `n` |
| N06 | Nur vorhandene gleiche Zeile | Zyklisch | In B kein Ziel (E4) | `n`, nichts erzeugt | `a0` |

N05/N06 prüfen bereits verbindlich: kein ungültiges `b3`, kein Erzeugen und keine vorgetäuschte Aktivierung. Nach E4 wird nicht weitergesucht: Im Folgefall `A=[a0,a1,a2]`, `B=[b0]`, `C=[c0,c1,c2]`, aktiv `a2`, gibt es kein Ziel, nicht `c2`.

Zusätzlich erforderlich:

| ID | Ablauf | Erwartung |
| --- | --- | --- |
| N07 | Standardwerte laden; eine noch nie besuchte Spalte erreichen | Letzte-Position-Modus und Stoppen; erster Besuch oberster Workspace. |
| N08 | Zwischen Spalten hin und zurück aktivieren; danach oben einfügen und Spalten umordnen | Bestätigte letzte IDs wiederfinden, nicht alte Zeilennummern. Zeilenmodi folgen dagegen aktuellen Zeilen. |
| N09 | Links vom ersten, rechts vom Neue-Spalte-Platz `n`; hoch bei `a0`; runter bei leerem `a3` und bei belegtem `a3` | Beide Ränder und beide Richtungen mit Stoppen/zyklisch prüfen; vertikal zyklisch `a0↔a3` ohne Spaltenwechsel. Bei belegtem `a3` ist runter der virtuelle Platz und liefert einen Erstellungsauftrag statt eines Stillstands. |
| N10 | Eine Spalte; eine Zelle je Spalte; insgesamt nur eine Zelle | Vorhandene gültige Ziele oder unveränderter Zustand, keine Erzeugung. Gleiche aktive Ziel-ID ist wirkungslos. |
| N11 | Nur Ziel berechnen; Aktivierung scheitert; danach anderes tatsächliches Ziel bestätigen | Berechnung/Fehler verändern keine aktive ID oder Merker; bestätigte Aktivierung aktualisiert genau die betroffene Spalte. |
| N12 | Gemerkte Zelle entfernen; anschließend in deren Spalte wechseln | Entfernte ID nie dereferenzieren; nach E4 oberster verbleibender Workspace. „Nie besucht“ separat testen (N07). |
| N13 | Von `c0` ein Fenster nach rechts verschieben; Ablage auf `n` bestätigen | `n` wird neue Spalte D mit einem Workspace; der neue native End-Workspace wird neuer Neue-Spalte-Platz. Übrige Spalten unverändert. |

### Abgleich- und Fehlergrenze

| ID | Ablauf | Modellnachweis / spätere Integration |
| --- | --- | --- |
| F01 | Ziel wird nach Berechnung entfernt oder nativ umgeordnet | Keine Verwendung alter Indizes. Entfernte ID ablehnen/Abgleich anfordern; überlebende IDs erhalten. Native Ordnungsregel abhängig von E6. |
| F02 | Externe aktive Fläche entfällt; tatsächliche neue aktive Fläche wird gemeldet | Vor neuem Bestand keine ungültige Navigation; danach tatsächliche aktive ID übernehmen. Alte Belegung nicht als aktuelle Wahrheit nutzen. |
| F03 | Neue externe Workspace-ID oder unauflösbare Zuordnung | Kein stilles Anhängen oder Reset. Konkretes Ergebnis nach E6; bekannte überlebende Identitäten nicht unbemerkt austauschen. |
| F04 | Zielerzeugung gelungen, Fenster geschlossen oder Verschieben fehlgeschlagen | Geschütztes Ziel bis Fehlerabgleich erhalten; kein belegtes Ziel als Rollback löschen. Modell verarbeitet aktuelle Fakten; reale Fensterbewegung erst M2.6 prüfen. |
| F05 | Bewegung gelungen, Aktivierung fehlgeschlagen | Bewegung und fehlendes Folgen unterscheidbar; aktive ID nicht auf Wunschziel setzen. Reales Verhalten M2.6 nachweisen. |
| F06 | Doppelte Bestätigung desselben Bestands oder verspätetes Ergebnis für nicht mehr laufenden Vorgang | Keine doppelte Zuordnung/Erzeugung; verspäteter Abschluss darf Schutz anderer Vorgänge nicht aufheben. Ausführungsbesitzer und Modell gemeinsam testen. |
| F07 | Für eine Spalte mit belegtem Ende neue Reserve-ID vorsehen; native Erstellung scheitert | Vorgesehene ID ist kein navigierbarer Bestand, aktive Position bleibt unverändert. Fehlendes Ende bleibt als Bedarf erkennbar; kein Erfolg der Bereinigung und keine Entfernung als destruktive Rücknahme. |

Modelltests dürfen die Fakten für F01–F07 kontrolliert liefern. Signalreihenfolge, native Lebensdauer, Sticky-/Dialogfenster, mehrere Monitore, native Dynamik, Wiederaktivierung und reale Fenstersicherheit müssen zusätzlich in M2.2/M2.6/M2.7/M2.8 geprüft werden. Testdoubles ersetzen diese Nachweise nicht.

### Anforderungen an den späteren Testlauf

- Modell und Testeingang ohne laufende Shell und ohne Import des Extension-Einstiegs laden können; dabei darf kein Ressourcenaufbau stattfinden.
- Modell auch ohne die Shell-Ambient-Definitionen streng prüfen. Ein fehlender GI-Import allein genügt nicht, wenn Shell-Globals bereits durch den gesamten Compilerlauf verfügbar sind.
- Für reine Auswertungen den Eingabezustand vor/nach dem Aufruf vergleichen; T02 prüft zusätzlich unveränderte Eingaben bei Ablehnung. Die Ergebniserwartung und die Zustandsinvarianten getrennt prüfen.
- Einen absichtlich verletzten Erwartungswert als Fehlschlag mit von null verschiedenem Prozessstatus nachweisen, anschließend den Fehler entfernen. Ein Runner, der nur Ausgaben schreibt oder Tests nicht lädt, erfüllt die Acceptance nicht.
- Erst wenn diese Modelltests tatsächlich an die lokale Check-Pipeline angeschlossen sind, kann deren Erfolg im M2.1-Nachweis stehen. Die gegenwärtige M1-Check-Pipeline enthält nach dem Paketfehlerfix laut Testanleitung 15 Paket-/CLI-Tests und sieben M0-Launcher-Tests, noch keine Modelltests.

## Offene Entscheidungen mit konkreten Optionen

Keine Option dieser Tabelle ist durch ihre Erwähnung angenommen. Vor der jeweils betroffenen Implementierung entscheiden; unabhängige Strukturtests können vorher umgesetzt werden.

| Bezug | Frage | Kurze Optionen und Auswirkung |
| --- | --- | --- |
| E1 | Neue Spalte „rechts“ bei vorhandenem Nachbarn | Entschieden ([Entscheidung 0003](decisions/0003-m2-input-configuration-model.md)): direkt rechts der Quellspalte einfügen, Nachbarn rücken weiter. |
| E1 | Allgemeines Einfügen/Erzeugen und Aktivierung | Position relativ zum aktiven Ziel oder explizit gewählter Position; beim Erzeugen aktivieren oder erst durch separaten Befehl. Primitive bekommen deshalb zunächst eine explizite Position und keine implizite Aktivierung. Besonders leeres neues oberes Ziel muss bis zur Nutzbarkeit geschützt sein. |
| E1/E2 | Reservierung der allerersten übernommenen Spalte | Dynamisch übernehmen oder unmittelbar reservieren. Aktive Fläche/Mindeststruktur bleiben bei beiden sicher; späterer Leerstand kann verschieden behandelt werden. Kein Default dafür vereinbart. |
| E3 | Zeitpunkt vollständig leerer dynamischer Spaltenbereinigung | Gelöst durch [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md): GNOME entfernt nach dem Verlassen. |
| E4 | Merker wurde entfernt | Entschieden: Basis wählen, wie bei einer nie besuchten Spalte ([Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md)). |
| E4 | Strikter Zeilenmodus trifft zu kurze Nachbarspalte | Entschieden: Wechsel unterlassen, keine Spalten überspringen. |
| E5 | Welche Fenster belegen eine Fläche? | Gelöst durch [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md) (GNOMEs Regel). Offen nur Nebenmonitore. |
| E6 | Extern erzeugte Workspaces zuordnen | Einer bestimmten bestehenden Spalte nach klarer Positionsregel zuordnen; oder eigene Spalte erzeugen. Ohne vereinbarte Regel Konflikt melden, keine automatische Erstübernahme wiederholen. |
| E6 | Externe native Umsortierung / unauflösbare Zuordnung | Logische Spalten bei überlebenden IDs beibehalten und native Ordnung gesondert behandeln; oder nach ausdrücklich vereinbarter Übernahmeregel neu ordnen. Bei nicht rekonstruierbarem Bestand: gemeinsame Spalte übernehmen oder sichere Restzuordnung mit sichtbarem Konflikt erhalten. Kein Fenster dafür verschieben/schließen. |
| E7 | Zuordnung bei kurzer Deaktivierung | Sitzungsgebunden im Speicher halten oder geeigneten minimalen sitzungsgebundenen Speicher verwenden. Ort, Lebensdauer und Verhalten nach nativer Bereinigung untersuchen; keine M5-Wiederherstellung daraus machen. |

Die Strategie gegenüber GNOMEs eigener Dynamik ist entschieden: [Entscheidung 0002](decisions/0002-m2-native-dynamic-workspaces.md). Der rechte Rand ist der Neue-Spalte-Platz (GNOMEs leerer End-Workspace).

## Erster Implementierungsschritt nach M1

Nach tatsächlicher M1-Acceptance und Prüfung dieser Entwurfsvorschläge zunächst **nur Identitäten, geordnete Spalten, validierte Erstübernahme, Strukturinvarianten und bestätigte aktive Position** mit GNOME-unabhängigen Tests für Übernahme und ungültige Bestände aus T01/T02 implementieren. Für Reservierung der Erstspalte einen expliziten Eingabewert verwenden; keinen offenen Produktdefault erfinden. Den kleinsten Testzugang dabei anhand der dann abgenommenen M1-Basis nachweisen.

Darauf können explizite Strukturänderungen mit T03/T04, Reservierung/Spaltenumordnung und reine Navigationszielberechnung mit N01–N13 folgen, soweit E4 geklärt ist. Abgleich nativer Entfernungen, native Synchronisation und Fensteroperationen anschließend nach den jeweils nötigen Entscheidungen integrieren. Keine M2-Codeänderung vor M1-Acceptance aus dieser vorbereitenden Spezifikation ableiten.

**Nachweisstand dieses Dokuments:** Quellen und vorhandene Konfiguration lesend untersucht; zwei unabhängige Leseprüfungen zu Modellumfang und Testfällen eingearbeitet. Die spätere Testmatrix ist eine Spezifikation, kein Testprotokoll. M2.1-Implementierung, GNOME-Integration und deren Acceptancen bleiben offen. Die Prüfung bestätigt die Trennung von Zielberechnung und tatsächlicher Aktivierung sowie von Erstellungsbedarf und bestätigtem Bestand. Native Dynamik, Test-/Konfigurationszugang und offene E1–E7 bleiben Entscheidungsvoraussetzungen; diese Spezifikation wählt dafür keine Lösung.
