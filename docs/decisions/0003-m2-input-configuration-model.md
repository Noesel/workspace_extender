# 0003 – M2: Tastenkürzel, Konfiguration, neue Spalte rechts und Modellbasis

Status: **angenommen** (Nutzerentscheidungen vom 2026-11-28); Kürzelübernahme in GNOME 51 verifiziert

Datum: 2026-11-28

Tasks: M2.1, M2.3, M2.5, M2.6, M2.8

## Entscheidungen

### Tastenkürzel: GNOMEs Workspace-Kürzel übernehmen

Solange die Extension aktiv ist, bekommen GNOMEs eigene Workspace-Kürzel die zweidimensionale Bedeutung:

| GNOME-Aktion (Schema `org.gnome.desktop.wm.keybindings`) | Standard in GNOME 51 (im Test-VM-Gast gelesen) | Neue Bedeutung |
| --- | --- | --- |
| `switch-to-workspace-left`/`-right` | Super+Bild↑/↓, Super+Alt+Links/Rechts, Ctrl+Alt+Links/Rechts | vorige/nächste Spalte nach Horizontalmodus; rechts der letzten Spalte liegt der Neue-Spalte-Platz |
| `switch-to-workspace-up`/`-down` | Ctrl+Alt+Hoch/Runter | innerhalb der Spalte; über belegtem obersten Workspace der virtuelle Platz ([Entscheidung 0004](0004-m2-stacks-with-gravity.md)) |
| `move-to-workspace-left`/`-right`/`-up`/`-down` | dieselben Kürzel mit Shift | Fenster mitnehmen und folgen |

Die Belegung selbst bleibt die des Nutzers. Die Extension ändert keine Kürzel-Einstellungen, sondern nur, was die Aktionen tun. Beim Deaktivieren gilt wieder GNOMEs Originalverhalten.

Technischer Weg: `Main.wm.setCustomKeybindingHandler(action, Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, handler)` aus `ui/windowManager.js`. Das ist keine dokumentierte stabile Schnittstelle, wird aber von GNOME selbst für diese Aktionen genutzt. Bei der Rückgabe wird `Main.wm._showWorkspaceSwitcher` als Handler wieder eingesetzt; dafür gibt es keinen Getter, und diese Methode ist privat. Beide Stellen gehören in eine eng begrenzte, dokumentierte Plattformschicht mit Prüfung bei jedem GNOME-Versionswechsel.

**Verifiziert am 2026-11-28** im Test-VM-Gast (GNOME Shell 51.0) mit der [Keybindings-Probe](../../experiments/m2-keybindings/README.md); Ergebnis: [m2-keybindings-results.json](../m2-keybindings-results.json), `passed: true`, Quellhashes im Bericht.

| Prüfung | Ergebnis |
| --- | --- |
| Originalverhalten Ctrl+Alt+Rechts und Super+Bild↓ | wechselt Workspace 0 → 1 |
| Übernahme: Ctrl+Alt+Rechts, Super+Bild↓, Super+Alt+Rechts | eigener Handler `switch-to-workspace-right`, kein nativer Wechsel |
| Übernahme: Ctrl+Alt+Hoch/Runter | eigener Handler `switch-to-workspace-up`/`-down` |
| Übernahme: Ctrl+Shift+Alt+Rechts, Super+Shift+Bild↓ | eigener Handler `move-to-workspace-right` mit Fenster |
| Übernahme in der Übersicht | eigener Handler aufgerufen |
| Rückgabe, normal und in der Übersicht | GNOMEs Originalverhalten wieder aktiv |
| Drei weitere Zyklen aus Übernahme und Rückgabe | jeweils korrekt |
| Tatsächliche Handler-Argumente in GNOME 51 | `(Meta.Display, Meta.Window oder null, Clutter.Event, Meta.KeyBinding)`, also vier Argumente |

Nicht geprüft: Sperrbildschirm, wo GNOME Extensions standardmäßig deaktiviert und `NORMAL | OVERVIEW` ohnehin nicht gilt; echte Hardware-Tastatur statt virtueller Tastatur; andere Extensions, die dieselben Aktionen übernehmen.

Begründung: gewohnte Bedienung ohne neue Konflikte. Eigene neue Kürzel würden neben GNOMEs weiter linear schaltenden Kürzeln existieren, und das verwirrt bei Spalten.

### Neue Spalte direkt rechts (E1)

Ein eigenes Kürzel „Fenster in neue Spalte rechts“ erzeugt direkt rechts neben der aktuellen Spalte eine neue Spalte, die übrigen rücken nach rechts. Das Fenster wird verschoben, die Ansicht folgt. Erzeugen, Verschieben und Aktivieren geschehen in einem synchronen Schritt ([Entscheidung 0002](0002-m2-native-dynamic-workspaces.md)). Am rechten Rand ist das gleichwertig mit „Fenster nach rechts verschieben“ auf den Neue-Spalte-Platz. Standardbelegung: **Super+Ctrl+Shift+Rechts** (`move-to-new-column-right` im Schema, änderbar). Am 2026-11-28 im Test-VM-Gast über alle GNOME-51-Keybinding-Schemas geprüft und dort frei. Shift steht wie bei GNOMEs eigenen Kürzeln für „Fenster mitnehmen“. Registriert über `Main.wm.addKeybinding()`, beim Deaktivieren mit `removeKeybinding()` entfernt. Im VM-Integrationstest bestanden.

### Stapel umsortieren (M2.3)

**Super+Ctrl+Alt+Links/Rechts** (`move-column-left`/`move-column-right`, änderbar) verschiebt den aktuellen Stapel samt Workspaces und Fenstern um eine Position. Der Stapel bleibt aktiv, und am Rand passiert nichts. Am 2026-11-29 im Test-VM-Gast über alle GNOME-51-Keybinding-Schemas geprüft und dort frei. Registriert ohne Fensterbezug (`Meta.KeyBindingFlags.NONE`), weil kein fokussiertes Fenster nötig ist. Im VM-Integrationstest bestanden.

### Konfiguration: GSettings-Schema

Einstellungen (Horizontalmodus, Randmodus, reservierte Spalten, das eigene Kürzel) liegen in einem GSettings-Schema der Extension. Damit sind sie per `gsettings` ohne grafische Oberfläche setz- und testbar, und eine spätere Einstellungsseite kann direkt daran anschließen. Die Paketierung (`scripts/package_extension.py` und ihre Tests) liefert die Schema-Quelle mit. Im Test-VM-Gast geprüft: `gnome-extensions pack` packt kein kompiliertes Schema, `gnome-extensions install` erzeugt `schemas/gschemas.compiled`, und ohne diese Datei schlägt `getSettings()` in GNOME 51 fehl.

Spalten haben Laufzeit-IDs. Wie eine Reservierung eine Spalte über ihre Lebensdauer hinaus identifiziert, ist mit der Schema-Definition festzulegen.

### Modellbasis: `src/workspaceModel.ts`

Von den zwei parallel entstandenen GNOME-unabhängigen Ansätzen bleibt `src/workspaceModel.ts` mit seinen Tests. Beide bauten und bestanden ihre Tests (8 bzw. 15).

Gründe:
- Er folgt der [Modellspezifikation](../m2-model.md) und ist [dokumentiert](../workspace-model-implementation.md).
- Er läuft in `npm run check` und nutzt die strenge Projektkonfiguration einschließlich der geprüften Grenze ohne Shell-Ambient-Typen.
- Der funktionale Ansatz `src/workspace/model.ts` entstand laut eigener Beschreibung ohne Zugriff auf Spezifikation und Repository. Er hatte eine separate Konfiguration und ein nicht ignoriertes Ausgabeverzeichnis.

Der entfernte Ansatz enthielt bereits Einfügen, Umordnen, Reservieren und Navigationszielberechnung. Diese Operationen werden nach Spezifikation in `WorkspaceModel` ergänzt, nicht übernommen. Der alte Stand bleibt in der Git-Historie (Commit `2d945c7`).

## Offen

- Verhalten, wenn eine andere Extension dieselben Aktionen übernimmt (der zuletzt Setzende gewinnt; bei der Rückgabe würde die Extension GNOMEs Original einsetzen).
- Identifikation reservierter Spalten in GSettings.
- E4 (entfernter Merker, strikter Zeilenmodus), E6 (extern erzeugte Workspaces), E7 (Zuordnung im Speicher bei Sperrbildschirm).
- Lösung für M3-Gesten (siehe Entscheidung 0002).
