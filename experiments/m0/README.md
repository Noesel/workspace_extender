# M0 – isolierter Workspace-PoC

Dieses Versuchsprogramm prüft native Workspace-Operationen auf GNOME 51 unter Wayland. Es ist keine produktive Erweiterung und enthält kein wiederverwendbares Workspace-Modell aus M2. Die Verwendung von JavaScript/GJS und Python für diesen Versuch legt die Technologie für M1 nicht fest.

## Voraussetzungen

Erprobt auf Fedora 45 mit GNOME Shell/Mutter 51.1, GJS 1.90.1, GTK 4 und Python 3.15.2. Benötigt werden `gnome-shell`, `gjs`, `gsettings`, `dbus-run-session`, `rpm` und Python 3 mit seiner Standardbibliothek. Es werden keine zusätzlichen Pakete installiert. Der Renderer und der Headless-Backend müssen eine echte Shell starten können. Andere GNOME-Hauptversionen weist der Runner zurück.

## Ausführen

Vom Repository-Stamm:

```sh
python3 -m unittest discover -s experiments/m0 -p 'test_*.py' -v
python3 experiments/m0/run.py
```

Optional einen tatsächlichen Integrationsnachweis schreiben:

```sh
python3 experiments/m0/run.py --output docs/m0-results.json
```

Der Runner erstellt ein privates temporäres Verzeichnis mit eigenen XDG-Verzeichnissen, einem eigenen D-Bus ohne Service-Autostart und einem eigenen Wayland-Display. Einstellungen gehen ausschließlich in den temporären Keyfile-Backend. Es werden weder das Host-Home-Verzeichnis ersetzt noch Erweiterungsdateien in den aktiven Desktop installiert. Die Test-Erweiterung verweigert das Laden ohne passenden Versuchsmarker. Nicht manuell im Benutzerdesktop installieren oder aktivieren.

Der Test startet eine echte Headless-Shell und ein eigenes GTK-4-Fenster. Nach dem Ergebnis beendet er ausschließlich diese selbst gestarteten Prozesse und die private Prozessgruppe. Die Erweiterungsbereinigung selbst schließt keine Fenster und entfernt keine Workspaces. Temporäre Dateien werden anschließend entfernt. Der optionale JSON-Bericht bleibt erhalten, enthält aber weder den privaten Marker noch Fenstertitel oder Sitzungsdaten.

Die Sitzung ist ein isolierter Funktionsversuch, keine VM und keine Sicherheitsgrenze: sie teilt Benutzer-ID, Kernel, Bibliotheken und verfügbare Systemdienste beziehungsweise Grafikgeräte mit dem Host. Software-Rendering wird angefordert; die konkrete Hardwarebeschleunigung wird nicht als getestet behauptet. Für M1 bleibt die vereinbarte separate VM erforderlich.

## Prüfumfang und Fehler

Der Versuch demonstriert die Abbildung 4/2/1, das unabhängige Erweitern der mittleren Spalte, Aktivierung aller nativen Workspaces, Umsortierung, Fensterverschiebung auf einen neu angelegten Workspace, Entfernung leerer Workspaces und native Signale. Er verweigert Entfernung belegter, letzter oder bereits entfernter Workspaces. Externe Umsortierung wird erkannt und die experimentelle Zuordnung anschließend ausdrücklich korrigiert; automatische Synchronisationsregeln für M2 sind damit nicht implementiert.

Ein separater Versuch schaltet dynamische Workspaces nur in der Testsitzung ein und weist die automatische Entfernung leerer Workspaces nach. Die experimentelle statische Ausgangseinstellung wird anschließend wiederhergestellt. Die Zuordnung der Beispielspalten, ihre Größen und die Art des Einfügens sind ausschließlich Testszenarien.

Erfolg liefert Exitstatus 0 und einen JSON-Bericht mit `passed: true`. Fehlende Voraussetzungen, eine unpassende GNOME-Version, Erweiterungsfehler, fehlendes Ergebnis oder fehlgeschlagene Prüfungen liefern Exitstatus 1. Die innere Sitzung hat 45 Sekunden für das Ergebnis, der Elternprozess begrenzt die gesamte private Sitzung auf 65 Sekunden und beendet sie bei einem Fehler ebenfalls. Betriebssystemsignale wie SIGKILL können keine erfolgreiche Bereinigung garantieren.

In eingeschränkten Ausführungsumgebungen kann schon das Anlegen des privaten D-Bus-Sockets verboten sein. Dann liefert der Runner einen Fehler; das ist kein GNOME-Testresultat. Die dokumentierte erfolgreiche Ausführung erfolgte nach Freigabe außerhalb dieser Sandbox. Es gibt keinen Fallback auf den D-Bus oder das Display des aktiven Desktops.

Bei absichtlich deaktiviertem D-Bus-Service-Autostart meldet GNOME unter anderem fehlende Kalender-, Portal- und Authentifizierungsdienste. Die Workspace-Prüfungen müssen trotzdem vollständig erfolgreich sein. Erweiterungseigene Ladefehler werden sofort als Fehler behandelt. Vollständige Desktop-Dienste, Multi-Monitor-Betrieb und Zusammenarbeit mit anderen Erweiterungen sind nicht abgenommen.

## Lokale Syntaxprüfung

Ohne laufende Shell:

```sh
gjs -c 'const GLib=imports.gi.GLib; for(const path of ARGV){const [ok,bytes]=GLib.file_get_contents(path); if(!ok)throw new Error(path); Reflect.parse(new TextDecoder().decode(bytes), {target:"module"}); print("Syntax OK: "+path);}' experiments/m0/extension/extension.js experiments/m0/window.js
```

Die sieben Launcher-Tests prüfen unter anderem Trennung von Host- und Testumgebung, Verweigerung direkter beziehungsweise falscher Sitzungsaufrufe, Versionsschutz und Beendigung eines selbst gestarteten Kindes. Sie ersetzen den echten GNOME-Lauf nicht. Syntaxprüfung ist kein Linter und keine statische Typprüfung.

Ergebnisse, Quellen und offene Produktentscheidungen: [M0-Machbarkeitsbericht](../../docs/m0-feasibility.md).
