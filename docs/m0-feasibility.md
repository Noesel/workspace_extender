# M0 – Anforderungen und technische Machbarkeit

Stand: 2026-11-27. M0.1–M0.6 sind durch Dokumentation, Quellenprüfung und einen realen Headless-PoC belegt. M0.7 wurde anschließend durch die ausdrückliche Nutzerentscheidung für TypeScript/GJS abgeschlossen. Eine produktive Erweiterung und GNOME-Kompatibilitätsfreigabe sind damit nicht gegeben.

## Zielumgebung und Nachweise

Initiale Zielumgebung ist GNOME 51 unter Wayland. Lokal bestätigt: Fedora 45 Workstation, Shell/Mutter 51.1, GJS 1.90.1. Die [Bestandsaufnahme](testing.md) enthält die lesenden Versionsabfragen. Der [PoC](../experiments/m0/README.md) startet zusätzlich eine echte GNOME-Shell mit Headless-Wayland-Backend und einem echten GTK-4-Testfenster. Er nutzt eigene XDG-Verzeichnisse, einen privaten D-Bus ohne Service-Autostart und temporäre Einstellungen.

Der [maschinenlesbare Integrationsnachweis](m0-results.json) enthält die tatsächlichen Prüfergebnisse und Laufzeitversionen. Der endgültige Lauf umfasst 33 erfolgreiche Prüfungen. Kein Mock wird als Nachweis für eine native Operation verwendet. Die sieben lokalen Launcher-Tests prüfen ergänzend den Isolations- und Fehlerpfad. Die exakten Befehle stehen in der [PoC-Anleitung](../experiments/m0/README.md).

Die Standardeinschränkungen dieser Agent-Umgebung verhindern private D-Bus-Sockets; ein Versuch innerhalb der Sandbox scheiterte vor dem Shell-Start. Der reale Lauf erfolgte nach Tool-Freigabe außerhalb dieser Sandbox. Frühe Integrationsläufe schlugen bei der Initialisierung fehl und lieferten einen Fehlerstatus. Der endgültige Code verwendet die lokal verifizierte Kontext-API anstelle des unter GNOME 51 nicht vorhandenen `Meta.is_wayland_compositor()`.

Die Headless-Sitzung ersetzt die für M1 vereinbarte VM nicht. Sie teilt Systembibliotheken, Kernel, Benutzer-ID und verfügbare System-/Grafikdienste mit dem Host. Die eigene Shell wurde ohne `--replace`, mit eigenem Display und eigenem Session-Bus gestartet. Im aktiven Desktop wurden keine Erweiterungen installiert, Workspaces verändert, Fenster bewegt oder Einstellungen geschrieben.

## M0.2 – Kernabläufe

Die fachliche Grundstruktur besteht aus geordneten horizontalen Arbeitsbereichen und jeweils einer eigenen geordneten vertikalen Workspace-Liste. Jeder logische Eintrag entspricht genau einem nativen Workspace. Namen, Anzahl und Anwendungen sind frei; das Beispiel 4/2/1 ist ausschließlich ein Testfall.

| Ablauf | Gewünschtes beobachtbares Ergebnis | Noch zu konkretisieren |
| --- | --- | --- |
| Horizontalen Arbeitsbereich anlegen | neuer eigenständiger Bereich mit mindestens einem nutzbaren Workspace; bestehende Spalten müssen nicht wachsen | Einfügeposition, Benennung und Aktivierung |
| Vertikalen Workspace anlegen | ausschließlich die gewählte Spalte wächst; neue native Fläche ist erreichbar | Einfügen am Ende oder relativ zur aktiven Zeile; Fokuswechsel |
| Vertikal navigieren | vorhandenen Eintrag innerhalb derselben Spalte aktivieren | Grenzverhalten und Umlauf |
| Horizontal navigieren | einen existierenden Eintrag der gewählten Nachbarspalte aktivieren | Zielzeile bei kürzerer Spalte; letzte Position merken oder begrenzen |
| Fenster verschieben | explizit ausgewähltes Fenster liegt auf dem vorhandenen Zielworkspace | Fokus folgen, Sticky-Fenster, Dialoge und mehrere Monitore |
| Fenster auf neuen Workspace verschieben | Workspace erstellen, Fenster zuordnen, Erfolg prüfen | Verhalten bei Teilfehlern und Aktivierung |
| Externe native Änderung | keine stillschweigend falsche Zuordnung; Änderung erkennen und sicher abgleichen | Zuordnung externer neuer Workspaces und Entfernen/Teilen von Spalten |
| Deaktivieren | Fenster und nutzbare native Desktops erhalten; eigene Ressourcen freigeben | Wiederaufnahme logischer Zuordnung beim erneuten Aktivieren |

Bei Teilfehlern hat der Erhalt von Fenstern Vorrang. Ein bereits erzeugter Workspace darf bei fehlgeschlagener Fensterverschiebung nicht ohne erneute Zustandsprüfung entfernt werden. Konkrete Recovery- und Synchronisationsregeln gehören in die abgestimmte M2-Implementierung.

## M0.3 – offene Produkt- und Lifecycle-Entscheidungen

| Entscheidung | Optionen und Auswirkung | Stand |
| --- | --- | --- |
| Navigation an Rändern | stehen bleiben; Umlauf innerhalb einer Achse; explizit neu anlegen | offen; kein implizites Erstellen durch Navigation angenommen |
| Horizontalwechsel in kürzere Spalte | Zielzeile begrenzen; letzte Zielposition merken; Wechsel verweigern | offen |
| Einfügeposition | Spalten-/Zeilenende; relativ zum aktuellen Eintrag | offen; PoC verwendet explizite Testpositionen |
| Leere Workspaces/Spalten | explizites Entfernen; definierte automatische Bereinigung | offen; belegte Flächen werden im PoC grundsätzlich geschützt |
| Native dynamische Verwaltung | statischen nativen Modus während Aktivierung besitzen; Shell-interne Beibehaltung nutzen; native Löschungen übernehmen | wesentliche Architektur-/Verhaltensentscheidung, siehe Konfliktbefund |
| Fremde Änderungen | neue native Einträge gezielt zuordnen; sichere erneute Übernahme; Konflikt sichtbar machen | offen; Identitäten statt dauerhafter Indizes erforderlich |
| Deaktivieren/Wiederaktivieren | native Flächen erhalten; logische Struktur im Prozess behalten oder gesondert rekonstruieren | offen; keine Fenster schließen, keine automatische Belegtlöschung |
| Besitz von Einstellungen | nur benötigte Schlüssel ändern und nur eigenen unveränderten Wert zurücksetzen | vor einer produktiven Änderung ausdrücklich abstimmen; keine Hoständerung autorisiert |
| Custom Hot Corners | native Indexaktionen weiter nutzbar halten; später eine explizite logische Schnittstelle anbieten | keine automatische Kenntnis unserer Spalten voraussetzen |

Diese Erfassung ist das Ergebnis von M0.3, keine Zustimmung zu einer der Optionen. Bedienoberfläche und Tastenkombinationen bleiben in M3; M2 braucht vor seiner Umsetzung die relevanten Verhaltensentscheidungen.

## M0.4 – nachgewiesene Schnittstellen und Alternativen

Die Signaturen wurden gegen die Mutter-51.1-Header geprüft; die Methoden zusätzlich in den lokal installierten Meta-51-Typelibs und im realen PoC verifiziert. Mutter führt die nativen Workspaces als geordnete Liste. Ihre Indizes ändern sich durch Einfügen, Umsortieren und Entfernen.

| GJS-Aufruf | Bedeutung / Randbedingung |
| --- | --- |
| `global.workspace_manager.get_workspace_by_index(index)` | nativen Eintrag holen; Referenz vor späterer Nutzung erneut gegen aktuelle Liste prüfen |
| `manager.append_new_workspace(activate, timestamp)` | neuen nativen Workspace anhängen, Referenz zurückgeben; keine logische Spalte als Parameter |
| `workspace.activate(timestamp)` | nativen Workspace aktivieren; aktuellen Shell-Zeitstempel verwenden |
| `manager.reorder_workspace(workspace, newIndex)` | vorhandene Referenz auf neuen Listenindex verschieben; andere Indizes ändern sich |
| `manager.remove_workspace(workspace, timestamp)` | native Entfernung; Mutter kann dabei Fenster auf Nachbarflächen verlagern. PoC ruft dies nur für leere Flächen auf |
| `window.change_workspace(workspace)` / `window.get_workspace()` | eigenes reales Testfenster verschieben und Zuordnung prüfen |
| `workspace.list_windows()` | konservative Belegungsprüfung vor expliziter Testentfernung |
| `global.context.get_wayland_compositor()` | vorhandenen Wayland-Compositor nachweisen; lokal gegen Meta-51-Typelib geprüft |
| `workspace-added`, `workspace-removed`, `workspaces-reordered`, `active-workspace-changed` | native Änderungen beobachten; Callback darf keinen alten Index als dauerhafte Identität behandeln |
| `manager.override_workspace_layout(corner, vertical, rows, columns)` | natives rechteckiges Layout beschreiben; keine unabhängig langen Spalten definieren |

`get_workspaces()` steht zwar im C-Header, wird dort aber im Quellcode als für Introspection übersprungen markiert und ist nicht auf dem lokal introspektierten GJS-Prototyp verfügbar. Der PoC nutzt deshalb Anzahl und Indexzugriff. Die aktuelle Online-API-Dokumentation meldete bereits Version 52 und wurde nicht als Beleg für die Zielversion übernommen.

Verglichene Ansätze:

- **Natives Layout:** einfache Anordnung über Zeilen-/Spaltenzahlen; die fachlich ungleich langen Listen benötigen eine zusätzliche logische Zuordnung. Allein ein Layout-Override erfüllt die Vision nicht.
- **Workspace Matrix:** laut eigener Dokumentation konfigurierbare Zeilen und Spalten, Vorschauen und Umlaufmodi. Das ist ein rechteckiges Raster. Dokumentierte Probleme mit dynamischen Workspaces und die Empfehlung statischer Workspaces stützen den Bedarf einer eigenen Lifecycle-Strategie. Keine Installation, kein GNOME-51-Kompatibilitätsnachweis und keine Codeübernahme.
- **Custom Hot Corners – Extended:** vorhandene Aktionen für Workspace- und Fensternavigation sind relevant. Der untersuchte GNOME-51-Zweig arbeitet mit nativen Workspace-Indizes und Shell-Aktionen. Daraus folgt keine Kenntnis unabhängiger logischer Spalten. Zusammenarbeit ist praktisch noch zu prüfen; diese Erweiterung wurde nicht im aktiven Desktop umkonfiguriert.
- **Eigene logische Zuordnung über nativen Referenzen:** der PoC belegt, dass ungleich lange Listen ohne native Platzhalter-Workspaces abbildbar sind. Das spätere Modell, Synchronisation, Richtungsnavigation und Übersicht bleiben eigenständige M2-/M3-Arbeit.

Es wurde kein fremder Quellcode in das Repository übernommen und keine neue Drittanbieterabhängigkeit installiert. Die vorhandenen GNOME-Bibliotheken werden nur über ihre APIs verwendet. Die Produktlizenz und Lizenzprüfung einer späteren Veröffentlichung bleiben offen.

### Ergänzung: Drei-Finger-Gesten, Diagonalen und Schwung

Die ergänzte [Produktanforderung](../PROJECT_VISION.md) verlangt optional eine kontinuierliche Bewegung in beiden Achsen mit diagonalem Übergang, Weitergleiten bei ausreichender Restgeschwindigkeit, einstellbarer Empfindlichkeit und Ein-/Ausschalter. Das Verhalten an fehlenden Feldern und die Voreinstellung bleiben offen. Die Umsetzung ist unter M3.1/M3.7 eingeplant.

Die versionsgleiche lokale Shell-GResource zeigt in `ui/swipeTracker.js`, dass Touchpad-Ereignisse Phase, Zeit, Fingerzahl und beide Bewegungsdeltas über `get_gesture_motion_delta_unaccelerated()` liefern. Drei Finger sind im nativen Tracker als Basis definiert. Die Eingangsdaten eignen sich damit grundsätzlich für eine eigene zweiachsige Auswertung.

Der bestehende Shell-`SwipeTracker` entscheidet sich jedoch anhand der anfänglichen Bewegung für eine horizontale oder vertikale Orientierung und verarbeitet danach einen skalaren Fortschritt. Seine Geschwindigkeitsschätzung, Verzögerung und `allow-long-swipes` betreffen diese einzelne Achse. Eine freie diagonale Geste lässt sich daher nicht allein durch das Einschalten langer Swipes erhalten. Eingabekonflikte mit den vorhandenen Trackern und deren Besitz während einer Geste müssen gezielt gelöst werden; ein breiter Monkey-Patch wird nicht als Grundlage gewählt.

`ui/workspaceAnimation.js` verwendet bereits `Clutter.Clone` für Fensterdarstellungen und verschiebt Workspace-Gruppen entlang eines Fortschrittswerts. Das macht eine Wiederverwendung vorhandener Compositor-Inhalte plausibel, ohne Anwendungsfenster eigens neu zeichnen zu lassen. Eine zweiachsige Anordnung, Begrenzung gleichzeitig sichtbarer Flächen, Einrasten auf existierende Ziele und passende Bewegungsphysik erfordern trotzdem einen eigenen kleinen Gesten-/Animationsversuch. Ob dies auf dem tatsächlichen Touchpad und der Zielgrafik angenehm und ausreichend schnell läuft, ist noch nicht nachgewiesen.

Für M3 sind mindestens Richtungswechsel, diagonale Bewegung, unterschiedliche Geschwindigkeiten, mehrere überfahrene Ziele, Abbruch, Umschalten während einer Geste, fehlende Nachbarfelder, natürliche Scrollrichtung und Konflikte mit nativen Gesten praktisch zu testen. Ein Abschalten muss eigene Gestenübernahme und Animation freigeben. Keine Zahlen für Empfindlichkeit, Verzögerung oder ein Performance-Budget wurden bereits festgelegt.

## M0.5/M0.6 – Ergebnis des realen Versuchs

| Nachweis | Beobachtung |
| --- | --- |
| Erstellen / Aktivieren | sieben native Workspaces angelegt, alle einzeln aktiviert |
| Ungleich lange Spalten | 4/2/1 vollständig und eindeutig auf sieben Referenzen abgebildet |
| Unabhängiges Wachstum | mittlere Spalte auf drei Einträge erweitert; 4/3/1 ohne Wachstum der anderen Spalten |
| Umsortierung | Referenzen erhalten; Reihenfolge wiederhergestellt; Zuordnung erkennt eine externe Umsortierung |
| Fenster | echtes GTK-4-Wayland-Fenster auf neu angelegte Fläche und wieder zurück verschoben |
| Entfernen | leere Flächen einschließlich aktiver Fläche entfernt; native Nachbarauswahl beobachtet |
| Schutzpfade | belegte, letzte und veraltete Referenzen abgewiesen; belegte Fläche und Testfenster erhalten |
| Externe Entfernung | experimentelle Liste ausdrücklich mit nativer Entfernung abgeglichen; keine automatische Produktregel vorweggenommen |
| Ereignisse | im erfolgreichen Lauf 12 Hinzufüge-, 12 Entfernen-, 9 Umsortier- und 16 Aktivierungsereignisse |
| Dynamischer Konflikt | nach Einschalten der nativen Dynamik zusätzliche leere Flächen entfernt; zwei native Workspaces verblieben |
| Eigene Ressourcen | am Versuchsende null registrierte eigene Signalhandler und null ausstehende eigene GLib-Quellen; Testfenster noch lebendig |

Der technische Kernansatz ist unter dieser Umgebung **machbar**: eine nicht rechteckige logische Anordnung kann auf die native Liste abgebildet und unabhängig erweitert werden. Eine eigene Übersicht oder korrekte räumliche Navigation wird dadurch noch nicht bewiesen. Auch die automatische Synchronisation bei beliebigen asynchronen Fremdereignissen ist nicht umgesetzt.

Der zentrale Konflikt ist sowohl im realen Lauf als auch im versionsgleichen Shell-Quellcode belegt: `WorkspaceTracker` in `ui/windowManager.js` plant seine Prüfung vor dem Neuzeichnen. Im dynamischen Modus entfernt er bestimmte leere Flächen und erzeugt eine Reservefläche. Eine dauerhaft leere logische Zeile kann dadurch ihre native Entsprechung verlieren. In GNOME 51 liegt diese Logik nicht in einer separaten `ui/workspaceTracker.js`.

Ein zeitweises Beibehalten über `Main.wm.keepWorkspaceAlive()` und die internen `_workspaceTracker`-Mechanismen ist keine stabile dokumentierte API und keine allgemeine Lösung für dauerhafte leere Spalten. Der PoC benötigt dafür weder private Aufrufe noch Monkey-Patches. Für die Produktion stehen sich insbesondere statische native Verwaltung mit eigener abgestimmter Dynamik und das Übernehmen nativer Bereinigung als Produktregel gegenüber.

## M0.7 – technische Grundlage für die Abstimmung

Der Nutzer hat nach dem erfolgreichen GJS-PoC ausdrücklich **TypeScript** wegen seiner statischen Typprüfung gewählt. Die [Architekturentscheidung](decisions/0001-m1-entwicklungsbasis.md) hält diese Zustimmung fest. M1 verwendet damit TypeScript-Quellen und einen Build-Schritt zu JavaScript-ES-Modulen für GJS. Die anfängliche Empfehlung für direktes JavaScript wurde verworfen. Der M0-PoC bleibt als Experiment unverändert; seine Sprache legt nicht die produktive Quellsprache fest.

Für M2 empfiehlt sich nach diesem Befund eine explizite Entscheidung über die native Dynamik, bevor dauerhaft leere logische Workspaces implementiert werden. Statischer nativer Modus plus eigene Dynamik wäre einfacher als ein Eingriff in private Shell-Tracker, greift aber in eine Desktop-Einstellung ein und verlangt ein verlässliches Besitz-/Rücksetzkonzept sowie ausdrückliche Zustimmung. M1s minimale Erweiterung benötigt diese Einstellungsänderung noch nicht.

M0 ist damit abgeschlossen. Für M1 sind konkrete Compiler-/Typdefinitionsversionen zu prüfen und eine separate GNOME-51-Wayland-VM mit vollständiger Lifecycle-Abnahme bereitzustellen. Multi-Monitor-Verhalten, Sticky-/Dialogfenster, andere Erweiterungen, automatische Synchronisation, Shell-Abstürze und produktive Grenznavigation sind durch diesen kleinen PoC nicht abgenommen.

## Quellen

Am 2026-11-27 gelesen, ausschließlich zur Analyse:

- [Mutter 51.1: WorkspaceManager-Header](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/meta/meta-workspace-manager.h) und [Implementierung](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/core/meta-workspace-manager.c).
- [Mutter 51.1: Workspace-Header](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/meta/workspace.h) und [Window-Header](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/meta/window.h).
- [GNOME Shell 51.1: WindowManager und WorkspaceTracker](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js); zusätzlich aus der lokalen GResource des Fedora-Pakets gelesen.
- [GNOME Shell 51.1: SwipeTracker](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/swipeTracker.js) und [Workspace-Animation](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/workspaceAnimation.js); beide aus der lokalen GResource des installierten Pakets gelesen.
- [GNOME Shell: Aufbau einer Erweiterung](https://gjs.guide/extensions/development/creating.html) und [Portierung auf GNOME 51](https://gjs.guide/extensions/upgrading/gnome-shell-51.html).
- [Workspace Matrix: Projektbeschreibung](https://github.com/mzur/gnome-shell-wsmatrix/blob/master/README.md).
- [Custom Hot Corners – Extended: Projektbeschreibung](https://github.com/G-dH/custom-hot-corners-extended/blob/main/README.md) und [GNOME-51-Aktionen](https://github.com/G-dH/custom-hot-corners-extended/blob/gnome-51/src/extension/actions.js). Die externen Branch-Verweise sind veränderlich; keine Kompatibilitätszusage daraus abgeleitet.
- Lokal installierte Meta-51-/Shell-51-Typelibs; Herkunft und Lizenzen der vorhandenen Werkzeuge siehe [Entwicklungsbasis](decisions/0001-m1-entwicklungsbasis.md).
