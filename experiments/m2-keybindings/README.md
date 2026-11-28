# M2 – Keybindings-Probe

Wegwerf-Experiment, das die Übernahme von GNOMEs Workspace-Kürzeln mit `Main.wm.setCustomKeybindingHandler()` und deren Rückgabe in GNOME 51 prüft. Es ist kein Produktcode. Grundlage für die [Entscheidung 0003](../../docs/decisions/0003-m2-input-configuration-model.md).

## Ablauf

Die Isolation entspricht der [Native-Dynamics-Probe](../m2-native-dynamics/README.md): Der Runner ist von dort abgeleitet, verwendet die M0-Isolations-Helper und den dortigen Fenster-Client. Zusätzlich unterdrückt er im temporären Keyfile GNOMEs modalen Willkommensdialog.

Die Probe-Extension blendet die beim Start offene Übersicht aus und sendet Tastendrücke als Linux-evdev-Codes über ein virtuelles Clutter-Keyboard. Dabei prüft sie:

1. GNOMEs Originalverhalten mit Ctrl+Alt+Rechts und Super+Bild↓.
2. Die Übernahme aller acht Aktionen `switch-`/`move-to-workspace-left/right/up/down` mit den Standardkürzeln von GNOME 51, auch in der Übersicht.
3. Die Rückgabe an GNOMEs eigenen Handler `Main.wm._showWorkspaceSwitcher`, auch in der Übersicht.
4. Drei weitere Zyklen aus Übernahme und Rückgabe.

Aufgezeichnet werden die tatsächlichen Handler-Argumente und der Wechsel des aktiven Workspace.

## Ausführen

Nur im dedizierten Test-VM-Gast. Die Verzeichnisse `experiments/m0`, `experiments/m2-native-dynamics` und `experiments/m2-keybindings` mit derselben relativen Struktur kopieren:

```bash
scp -P 2222 -i ~/.ssh/id_ed25519 -r experiments/m0 experiments/m2-native-dynamics experiments/m2-keybindings tester@127.0.0.1:m2-probe/experiments/
ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1 'cd m2-probe && python3 experiments/m2-keybindings/run.py --output result.json'
```

Lokale Launcher-Tests ohne Shell: `npm run test:m2-keybindings`.

## Grenzen

Headless mit virtueller Tastatur statt echter Hardware-Eingabe und ein virtueller Monitor. Der Sperrbildschirm ist nicht geprüft; dort deaktiviert GNOME Extensions standardmäßig, und `NORMAL | OVERVIEW` schließt den Sperrmodus ohnehin aus. Die Rückgabe stützt sich auf GNOMEs private Methode `_showWorkspaceSwitcher`.
