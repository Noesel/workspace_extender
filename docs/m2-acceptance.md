# M2-Abnahme am 2026-11-29

Status: **M2.1–M2.8 abgenommen**, mit den unten genannten Grenzen. Der Branch `2-feature/m2-workspace-model` ist noch nicht auf `development`; das geschieht nur auf ausdrückliche Anweisung.

## Getesteter Stand

| Gegenstand | Wert |
| --- | --- |
| Commit | `f049e45367cc554b522b12d6769e1f12081f3707` (frischer `git clone --no-local`, Arbeitsbaum vor und nach der Prüfung sauber) |
| Paket | `workspace-extender@local.invalid.shell-extension.zip`, SHA-256 `a88f2fdc73212a09248c806332cc036f280b3a70edec18e51117893380c53c20` |
| Paketinhalt | `metadata.json`, `extension.js`, `workspaceModel.js`, `gnome/workspaceBinding.js`, `gnome/keybindings.js`, `schemas/org.gnome.shell.extensions.workspace-extender.gschema.xml` |
| Test-VM | `workspace-extender-m1-gnome51` ([VM-Bereitschaft](vm-readiness.md)): Fedora Workstation 45, `gnome-shell-51.0-1.fc45`, `mutter-51.0-1.fc45`, `gjs-1.90.0-1.fc45`, ein virtueller Monitor |
| Integrationssitzung | isolierte Headless-Wayland-Shell im Gast, privater D-Bus, Software-Rendering, `dynamic-workspaces=true` im temporären Keyfile ([Integrationstest](../experiments/m2-integration/README.md)) |

## Ausgeführte Prüfungen

Im frischen Checkout:

| Befehl | Ergebnis |
| --- | --- |
| `npm ci --ignore-scripts --prefer-offline` | Exit 0, 44 Pakete |
| `npm run check` | Exit 0: strenges Type-Checking einschließlich Modellgrenze, 19 Paket-/CLI-Tests, 7 M0-Launcher-Tests, je 4 Launcher-Tests der Native-Dynamics- und Keybindings-Probe, 8 Integrations-Launcher-Tests, 8 + 29 Modelltests, Build, Paketprüfung |
| `npm run check:package` | Exit 0 |

Im Test-VM-Gast, mit Testhilfen und Paket aus diesem Checkout:

| Lauf | Ergebnis | Bericht |
| --- | --- | --- |
| `run.py` (normal) | Exit 0, `passed: true`, 33 Tastenschritte, 39/39 Prüfungen, keine Meldungen der Extension | [m2-integration-results.json](m2-integration-results.json) |
| `run.py --fail-first-enable` | Exit 0, `passed: true`, 8/8 Prüfungen, nur der injizierte Fehler im Protokoll | [m2-integration-failure-results.json](m2-integration-failure-results.json) |
| `run.py --shape` | Exit 0, `passed: true`, 40 Tastenschritte, 57/57 Prüfungen, keine Meldungen der Extension | [m2-integration-shape-results.json](m2-integration-shape-results.json) |

Die Quellhashes in allen drei Berichten stimmen mit dem Checkout überein. Die Fehlstart-Variante instrumentiert ausschließlich die entpackte Testkopie (`extension.js` SHA-256 im Bericht); das Produktpaket ist unverändert.

Zusätzlich manuell in der grafischen Wayland-Sitzung des Gasts, mit dem jeweiligen Paket aus dem genannten Commit:
- **Ausprobieren durch den Nutzer** (Stand `f9812be` und `5e9d8ae`). Ergebnis: Stapelbedienung bestätigt; die Rückmeldung führte zu [Entscheidung 0004](decisions/0004-m2-stacks-with-gravity.md).
- **Sperrbildschirm** (Stand `f60108f`): zwei Stapel, sperren, entsperren. Beide Stapel waren danach erhalten; per SSH war die Extension `ACTIVE`, das Journal ohne Meldung der Extension.

## Kriterienabgleich

| Kriterium | Nachweis | Ergebnis |
| --- | --- | --- |
| M2.1 ungleich lange Spalten, Invarianten | Modelltests T02–T16; 4/2/1-Lauf | bestanden |
| M2.1 ungültige Ziele und Konfigurationen definiert | Modelltests T02, T16, Wiederherstellung | bestanden |
| M2.1 drei Horizontalmodi × zwei Randmodi ohne GNOME | Modelltests N01–N13, E4-Fall | bestanden |
| M2.1 keine leeren Abstraktionen | Schutzwert `reserved` dient dem geforderten modellseitigen Schutz programmgebundener Spalten ([0005](decisions/0005-m2-no-reserved-stacks-e6.md)) | bestanden |
| M2.2 Hinzufügen, Entfernen, Umsortieren → gültige Zuordnung | 4/2/1-Lauf: externer Workspace (E6), externe Umsortierung; GNOMEs Entfernungen in allen Läufen | bestanden |
| M2.2 ungültige Referenzen, native Fehlerfälle | Modelltests T16 und unbekannte IDs; entfernte aktive Fläche; Fehlstart | bestanden; fehlschlagende Mutter-Aufrufe nicht injiziert (siehe Grenzen) |
| M2.2 vorhandene Fenster bei Übernahme erhalten | alle Läufe, Fensterprüfung am Ende | bestanden |
| M2.3 neue Spalte erreichbar, andere unverändert | „Fenster nach rechts“, Super+Ctrl+Shift+Rechts, 4/2/1-Aufbau | bestanden |
| M2.3 Umordnen erhält Identität und Zugehörigkeit | Super+Ctrl+Alt+Links/Rechts im 4/2/1-Lauf; Modelltest T05 | bestanden |
| M2.3 Reservierung | für M2 gestrichen ([0005](decisions/0005-m2-no-reserved-stacks-e6.md)); Schutz im Modell getestet (T06, N11) | entfällt / Modell bestanden |
| M2.4 virtueller Platz, genau ein neuer Platz darüber | Hoch auf belegtem Stapel in allen Läufen; Modelltest T08 | bestanden |
| M2.4 Entfernung betrifft nur die betroffene Spalte | 4/2/1-Lauf, unabhängiges Wachsen und Schrumpfen | bestanden |
| M2.4 aktive leere Workspaces, laufende Operationen sicher | aktiver leerer Workspace bleibt; Erzeugen, Sortieren und Aktivieren in einem Schritt ([0002](decisions/0002-m2-native-dynamic-workspaces.md)) | bestanden |
| M2.5 Ränder, Stoppen und zyklisch | Modelltests N01–N10; Rand- und `cycle`-Schritte im VM-Lauf | bestanden |
| M2.5 zu kurze Zielspalten, letzte Position | Modelltests N05/N06, N12, E4-Fall; Hin- und Rückwechsel im 4/2/1-Lauf | bestanden |
| M2.5 „Navigation erzeugt keine Workspaces“ | ersetzt durch [0002](decisions/0002-m2-native-dynamic-workspaces.md)/[0004](decisions/0004-m2-stacks-with-gravity.md): nur der virtuelle Platz oben entsteht beim Betreten und verschwindet leer wieder | bestanden nach geänderter Regel |
| M2.6 Ansicht folgt verschobenem Fenster | Shift-Kürzel, neue Spalte direkt rechts | bestanden |
| M2.6 geschlossenes Fenster, verschwundenes Ziel | 4/2/1-Lauf: einziges Fenster eines Stapels geschlossen, Stapel verschwindet, Navigation korrekt; Änderungen während der Deaktivierung | bestanden |
| M2.6 keine fremden Fenster bewegen | nur das fokussierte Fenster bewegt; transiente Dialoge folgen ihrem Elternfenster (Mutter-Verhalten) | bestanden |
| M2.7 Zyklen erhalten Fenster und Zuordnungen | normaler Lauf, Sperrbildschirm manuell | bestanden |
| M2.7 Änderungen während Deaktivierung ohne veraltete Zugriffe | normaler Lauf (Umsortieren und Verschieben im deaktivierten Zustand) | bestanden |
| M2.7 keine doppelten Handler, keine ausstehende Arbeit, keine Einstellungsänderungen | keine zurückgebliebene Verbindung nach drei Zyklen; ausstehender Idle-Abgleich wird beim Deaktivieren abgebrochen; keine Einstellung geändert | bestanden; Handler nicht direkt zählbar |
| M2.7 Fehlstart und anschließende Aktivierung real | Fehlstart-Lauf; Wiederaufnahme über GNOMEs Neuladen | bestanden |
| M2.8 lokale Prüfungen und Paketprüfung | frischer Checkout | bestanden |
| M2.8 dokumentiert und reproduzierbar | [GNOME-Anbindung](m2-gnome-binding.md), [Modell](workspace-model-implementation.md), Entscheidungen 0002–0005, Testhilfen-Anleitungen | bestanden |
| Abschlusskriterium 4/2/1, alles erreichbar, Fenster auf neuen Workspace, keine Fenster geschlossen | 4/2/1-Lauf | bestanden |

## Geänderte Regeln gegenüber dem ursprünglichen Plan

- Native Dynamik bleibt aktiv; virtuelle Plätze statt vorgehaltener leerer Workspaces ([0002](decisions/0002-m2-native-dynamic-workspaces.md)).
- Stapel mit Schwerkraft: Basis unten, Wachsen nach oben ([0004](decisions/0004-m2-stacks-with-gravity.md)).
- Keine Nutzerreservierungen in M2; E6 entschieden ([0005](decisions/0005-m2-no-reserved-stacks-e6.md)).
- Custom-Hot-Corners-Konflikte nicht mehr gefordert (Nutzerentscheidung vom 2026-11-29).

## Grenzen

- Geprüft auf GNOME Shell/Mutter 51.0 und GJS 1.90.0 mit einem Monitor. Nicht geprüft: mehrere Monitore, andere GNOME-Versionen, echte Hardware-Tastatur, Animationen, Zusammenspiel mit weiteren Extensions; die Integrationssitzungen liefen nur mit dieser Extension und dem Probe-Helper.
- Fehlschlagende Mutter-Aufrufe wurden nicht injiziert. Die verwendeten Aufrufe liefern keine Fehlerrückgabe, und die Anbindung führt eigene Änderungen synchron in einem Schritt aus; ein Abgleich folgt nach jeder nativen Änderung.
- Doppelte Signalhandler sind nur funktional ausgeschlossen, weil GJS keine Handlerzählung bietet.
- Übernahme und Rückgabe der Kürzel stützen sich auf Shell-interne Schnittstellen (`setCustomKeybindingHandler`, `_showWorkspaceSwitcher`); bei jedem GNOME-Versionswechsel neu prüfen.
- Eine fehlgeschlagene Extension bleibt in GNOME 51 für die Sitzung im Zustand ERROR, bis GNOME sie neu lädt oder eine neue Anmeldung erfolgt.
- Darstellung bleibt GNOME-Standard: seitliche Übergänge, lineare Übersicht und Workspace-Punkte. Das ist M3 (M3.3, M3.8, M3.9); ebenso Gesten (M3.7) und die Lösung für nicht aktive leere Gestenziele.
