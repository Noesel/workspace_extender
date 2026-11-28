# Reale M1-Fensterprüfung im Testgast

Diese Hilfen gehören ausschließlich in die ausdrücklich freigegebene separate
GNOME-51-Wayland-VM. Sie sind weder Produktcode noch ein Ersatz durch Shell-Mocks.
Der [Acceptance-Report](../../docs/m1-acceptance.md) unterscheidet Revision,
manuelle Vorprüfungen und diesen automatisierten Lauf.

## Voraussetzungen und Einrichtung

Vorhandene Werkzeuge: Python 3, SSH, Libvirt auf dem Host; GJS, GTK 4,
`gdbus`, `gnome-extensions`, `gsettings` und eine echte grafische Anmeldung
von `tester` im Gast. Keine zusätzliche Bibliothek und kein Testframework.
SSH-Schlüsselzugang muss bereits bestehen; keine Passwörter in Skripte aufnehmen.

`run.py` verwendet absichtlich ausschließlich `qemu:///session`, die Domain
`workspace-extender-m1-gnome51` und den bestehenden SSH-Zugang
`tester@127.0.0.1:2222` mit `~/.ssh/id_ed25519`. Vor dem Lauf den zugelassenen
Gast, das authentifizierte Original-ZIP und den erfolgreich erprobten
Baseline-Snapshot prüfen. Ein Skriptaufruf autorisiert keine andere Umgebung.

1. `probe.py` und `windows.js` nach `~/m1-acceptance/` **im Gast** übertragen.
2. Dort den Schutzmarker anlegen:

   ```sh
   mkdir -p ~/.local/state/workspace-extender-m1
   printf 'M1-TEST-GUEST\n' > ~/.local/state/workspace-extender-m1/guest-owner
   ```

3. `observer/metadata.json` und `observer/extension.js` als gleichnamige Dateien
   an der Wurzel eines separaten ZIPs paketieren. Dieses ZIP und das geprüfte
   Original-ZIP im Gast mit `gnome-extensions install` installieren. Die beiden
   UUIDs für die nächste Anmeldung aktivieren; bestehende andere Extensions
   erhalten. Danach im Gast neu anmelden. Kein `--force`, kein Shell-Unsafe-Mode,
   keine Änderung an SELinux und keine Installation auf dem Hostdesktop.

Der Beobachter hat die separate UUID
`m1-window-observer@workspace-extender.invalid`. Sein D-Bus-Objekt
`/org/example/WorkspaceExtenderM1Observer` liegt auf dem **Gast-Sitzungsbus**
unter `org.gnome.Shell`. Es erfasst ausschließlich `M1 acceptance A/B`;
`Place` verschiebt nur diese Fenster auf vorhandene Workspaces 0/1, `Focus`
aktiviert ausschließlich diese Fenster. Es erstellt/entfernt keine Workspaces,
verändert keine Einstellungen und installiert weder Patches, Timer noch
Fenster-Signalhandler. Beim Deaktivieren wird das eigene D-Bus-Objekt freigegeben;
Fenster bleiben Eigentum des GTK-Clients.

## Ausführung auf dem Host

```sh
python3 experiments/m1/run.py lifecycle --output build/m1-acceptance/lifecycle.json
```

Der Lauf deaktiviert zunächst das Original, öffnet zwei eigene GTK-Wayland-Fenster
und legt sie auf die vorhandenen Workspaces 0 und 1. Danach folgen
Enable/Disable/Enable mit echten Shell-Zuständen. Vor und nach jedem Übergang
müssen stabile Meta-Fensteridentitäten, Zuordnung, GTK-Textpuffer, Sichtbarkeit
und die Ausgangseinstellungen `false`/`4` übereinstimmen. Nach jedem Übergang
aktiviert der Runner beide Fenster einzeln und sendet eine echte virtuelle
Leertaste; der fokussierte GTK-Knopf muss darauf seinen Zähler und Textpuffer
ändern. Das bestätigt Eingabeverarbeitung statt bloßer Prozessanwesenheit.

Nach dem gesonderten regulären Gastneustart und erneuter Anmeldung:

```sh
python3 experiments/m1/run.py uninstall --output build/m1-acceptance/uninstall.json
```

Dieser Lauf prüft dieselben Fensterbedingungen bei Disable und Uninstall sowie
das Verschwinden aus Benutzerliste und UUID-Verzeichnis. Eine weitere
Gastanmeldung ist anschließend notwendig, um das tatsächlich entladene Modul
zu prüfen. Die JSON-Berichte vor einem Reset außerhalb der VM sichern.

Für den zusätzlichen Fenstererhalt beim Initialisierungsfehler auf einer sauberen
Baseline die dokumentierte Fehlervariante anstelle des Originals installieren.
Nur den Beobachter für die nächste Anmeldung aktivieren; die Fehlervariante
bleibt zunächst deaktiviert, bis beide Testfenster geöffnet sind. Danach:

```sh
python3 experiments/m1/run.py failure --output build/m1-acceptance/failure-windows.json
```

Erwartet werden ERROR nach Aktivierung, `Enabled: No` nach Deaktivierung und
weiterhin ERROR, erhaltene Fenster/Textpuffer/Workspaces und echte Eingaben an
beide Fenster. Zusätzlich müssen `M1_PROBE_ENABLE_ENTER` und `M1_INIT_PROBE`
im aktuellen Gastboot vorhanden sein und `M1_PROBE_ENABLE_RETURN` fehlen.
Der tatsächliche Enable-CLI-Exitstatus wird aufgezeichnet; ein CLI-Erfolg allein
erfüllt kein Fehlerkriterium. Ob ein Disable-Marker auftritt, wird beobachtet,
nicht als allgemeine GNOME-Garantie vorausgesetzt. Anschließend Nachweise
sichern und ausschließlich die autorisierte Gast-Baseline wiederherstellen.

## Grenzen und Fehlerverhalten

Jeder fehlgeschlagene Vergleich ergibt einen Fehlerstatus und einen Bericht mit
`passed: false`. Unvollständige Berichte sind keine bestandene Acceptance.
Der Runner meldet weder Acceptance von M2-Code noch beliebiger eigener Ressourcen
des ressourcenfreien M1-Einstiegs. Fensteridentitäten werden innerhalb derselben
Sitzung verglichen; ein Neustart ist keine Session-Restore-Prüfung.

Nach der Anmeldung kann GNOMEs Übersicht Tastatureingaben abfangen. Der Runner
schließt sie mit Escape und fokussiert gezielt den synthetischen GTK-Knopf.
Ein früherer Test-Helper-Lauf ohne diese Schritte scheiterte vor den
Produkt-Lifecycle-Prüfungen; die Eingabeassertion wurde nicht abgeschwächt.

Der Runner fährt keine VM herunter, setzt keinen Snapshot zurück, meldet keinen
Benutzer ab und schließt keine Nutzerfenster. Für den Abschluss ausschließlich
den autorisierten Baseline-Snapshot nach regulärem Ausschalten wiederherstellen;
damit verschwinden auch Beobachter, Testclient und Testdateien. Erzwungenes
Ausschalten und dauerhafte automatische Anmeldung gehören nicht zum Ablauf.
