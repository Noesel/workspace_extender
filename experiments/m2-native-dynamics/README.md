# M2 – Native-Dynamics-Probe

Wegwerf-Experiment, das GNOMEs eigene dynamische Workspace-Bereinigung beobachtet. Es ist kein Produktcode. Grundlage für die [Entscheidung 0002](../../docs/decisions/0002-m2-native-dynamic-workspaces.md).

## Ablauf

Der Runner verwendet die Isolations-Helper des [M0-Runners](../m0/README.md) unverändert: privater D-Bus ohne Service-Activation, temporäre XDG-Verzeichnisse, Keyfile-Einstellungen, eigene Headless-Wayland-Shell (GNOME 51) mit Software-Rendering. `dynamic-workspaces` wird nur im temporären Keyfile auf `true` gesetzt. Ein GJS-Client öffnet drei normale Fenster und einen transienten, nicht modalen Dialog.

Die Probe-Extension erzeugt Workspaces, sortiert sie, aktiviert sie und verschiebt ihre eigenen Fenster. Sie entfernt selbst nie einen Workspace und schließt kein Fenster. Aufgezeichnet werden, mit Zeitstempel und Auslöser, die Entfernungen durch GNOME (`workspace-added`/`workspace-removed`), die Lebensdauer leerer mittlerer Workspaces mit und ohne erzwungenes Neuzeichnen, die Belegung durch Sticky-, minimierte und Dialogfenster sowie die Dauer von Erzeugen, Umsortieren und Aktivieren über 30 Runden. GNOME-Verhalten wird beobachtet, nicht vorausgesetzt; Assertions betreffen nur die Infrastruktur.

## Ausführen

Nur im dedizierten Test-VM-Gast, nicht auf dem aktiven Desktop. Beide Experimentverzeichnisse in den Gast kopieren, mit derselben relativen Struktur:

```bash
scp -P 2222 -i ~/.ssh/id_ed25519 -r experiments/m0 experiments/m2-native-dynamics tester@127.0.0.1:m2-probe/experiments/
ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1 'cd m2-probe && python3 experiments/m2-native-dynamics/run.py --output result.json'
```

Eine grafische Anmeldung im Gast ist nicht nötig. Erfolg: Exitstatus 0 und `passed: true`. Der Bericht enthält keine Fenstertitel mit dem privaten Marker, nur die Kurznamen A–D.

Lokale Launcher-Tests ohne Shell:

```bash
python3 -m unittest discover -s experiments/m2-native-dynamics -p 'test_*.py' -v
```

## Grenzen

Headless, Software-Rendering, Animationen aus, ein virtueller Monitor. Die Zeiten sind Richtwerte, keine Messung auf echter Hardware. Mehrere Monitore, andere Extensions und echte Touchpad-Gesten sind nicht abgedeckt.
