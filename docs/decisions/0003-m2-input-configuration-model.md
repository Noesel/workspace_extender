# 0003 – M2: Tastenkürzel, Konfiguration, neue Spalte rechts und Modellbasis

Status: **angenommen** (Nutzerentscheidungen vom 2026-11-28); die GNOME-51-Verifikation der Kürzelübernahme steht noch aus

Datum: 2026-11-28

Tasks: M2.1, M2.3, M2.5, M2.6, M2.8

## Entscheidungen

### Tastenkürzel: GNOMEs Workspace-Kürzel übernehmen

Solange die Extension aktiv ist, bekommen GNOMEs eigene Workspace-Kürzel die zweidimensionale Bedeutung:

| GNOME-Aktion (Schema `org.gnome.desktop.wm.keybindings`) | Standard in GNOME 51 (im Test-VM-Gast gelesen) | Neue Bedeutung |
| --- | --- | --- |
| `switch-to-workspace-left`/`-right` | Super+Bild↑/↓, Super+Alt+Links/Rechts, Ctrl+Alt+Links/Rechts | vorige/nächste Spalte nach Horizontalmodus; rechts der letzten Spalte liegt der Neue-Spalte-Platz |
| `switch-to-workspace-up`/`-down` | Ctrl+Alt+Hoch/Runter | innerhalb der Spalte; unter belegtem letztem Workspace der virtuelle Platz |
| `move-to-workspace-left`/`-right`/`-up`/`-down` | dieselben Kürzel mit Shift | Fenster mitnehmen und folgen |

Die Belegung selbst bleibt die des Nutzers. Die Extension ändert keine Kürzel-Einstellungen, sondern nur, was die Aktionen tun. Beim Deaktivieren gilt wieder GNOMEs Originalverhalten.

Technischer Weg: `Main.wm.setCustomKeybindingHandler()` aus `ui/windowManager.js`. Das ist keine dokumentierte stabile Schnittstelle, wird aber von GNOME selbst für diese Aktionen genutzt. Vor der Implementierung in der Test-VM gegen GNOME 51 verifizieren: Signatur, Wiederherstellung des Originalhandlers und Verhalten im Sperrbildschirm. Bis dahin ist der Weg nicht angenommen.

Begründung: gewohnte Bedienung ohne neue Konflikte. Eigene neue Kürzel würden neben GNOMEs weiter linear schaltenden Kürzeln existieren, und das verwirrt bei Spalten.

### Neue Spalte direkt rechts (E1)

Ein eigenes Kürzel „Fenster in neue Spalte rechts“ erzeugt direkt rechts neben der aktuellen Spalte eine neue Spalte, die übrigen rücken nach rechts. Das Fenster wird verschoben, die Ansicht folgt. Erzeugen, Verschieben und Aktivieren geschehen in einem synchronen Schritt ([Entscheidung 0002](0002-m2-native-dynamic-workspaces.md)). Am rechten Rand ist das gleichwertig mit „Fenster nach rechts verschieben“ auf den Neue-Spalte-Platz. Die Standardbelegung dieses Kürzels wird vor M2.6 auf Konflikte mit GNOME 51 geprüft und festgelegt.

### Konfiguration: GSettings-Schema

Einstellungen (Horizontalmodus, Randmodus, reservierte Spalten, das eigene Kürzel) liegen in einem GSettings-Schema der Extension. Damit sind sie per `gsettings` ohne grafische Oberfläche setz- und testbar, und eine spätere Einstellungsseite kann direkt daran anschließen. Die Paketierung (`scripts/package_extension.py` und ihre Tests) muss dafür um die Schema-Datei erweitert werden. Ob das kompilierte Schema für GNOME 51 mitgeliefert werden muss, ist vorher zu prüfen.

Spalten haben Laufzeit-IDs. Wie eine Reservierung eine Spalte über ihre Lebensdauer hinaus identifiziert, ist mit der Schema-Definition festzulegen.

### Modellbasis: `src/workspaceModel.ts`

Von den zwei parallel entstandenen GNOME-unabhängigen Ansätzen bleibt `src/workspaceModel.ts` mit seinen Tests. Beide bauten und bestanden ihre Tests (8 bzw. 15).

Gründe:
- Er folgt der [Modellspezifikation](../m2-model.md) und ist [dokumentiert](../workspace-model-implementation.md).
- Er läuft in `npm run check` und nutzt die strenge Projektkonfiguration einschließlich der geprüften Grenze ohne Shell-Ambient-Typen.
- Der funktionale Ansatz `src/workspace/model.ts` entstand laut eigener Beschreibung ohne Zugriff auf Spezifikation und Repository. Er hatte eine separate Konfiguration und ein nicht ignoriertes Ausgabeverzeichnis.

Der entfernte Ansatz enthielt bereits Einfügen, Umordnen, Reservieren und Navigationszielberechnung. Diese Operationen werden nach Spezifikation in `WorkspaceModel` ergänzt, nicht übernommen. Der alte Stand bleibt in der Git-Historie (Commit `2d945c7`).

## Offen

- Verifikation von `setCustomKeybindingHandler()` in GNOME 51 (siehe oben).
- Standardbelegung des Kürzels „Fenster in neue Spalte rechts“.
- Identifikation reservierter Spalten in GSettings.
- E4 (entfernter Merker, strikter Zeilenmodus), E6 (extern erzeugte Workspaces), E7 (Zuordnung im Speicher bei Sperrbildschirm).
- Lösung für M3-Gesten (siehe Entscheidung 0002).
