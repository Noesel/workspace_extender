# M1-Abnahme am 28.11.2026

Status: **M1.3, M1.4 und M1.7 abgenommen** (Abschlussprüfung 28.11.2026,
ca. 21:00 MEZ). Alle Pflichtprüfungen in der separaten GNOME-51-Wayland-VM
sind ausgeführt, die Nachweise sind außerhalb der VM gesichert und die Baseline
ist abschließend wiederhergestellt. Kriterienabgleich und Grenzen stehen am Ende.

## Eindeutiger Referenzstand

Getestet wird ausschließlich der saubere separate Checkout von
`5e73252f92d4d6a530f489318a715809dd15f122`. Sein Arbeitsbaum war bei der Prüfung
leer. Die parallel begonnenen uncommitteten M2-Dateien und Änderungen an der
Paketkonfiguration gehören nicht zu dieser Abnahme und werden nicht verändert.

| Gegenstand | SHA-256 |
| --- | --- |
| Original-ZIP | `6699f9f1a2d367312f1eef48d3143034052e1e7e40341245e7654dcf2113d6cb` |
| Original `src/extension.ts` | `6b9640065733578d30fa5d446b34775bea133aa285f0d12a8da1206d596de77e` |
| Instrumentierte Erfolgsquelle, übergebener Nachweis | `dc99d3de855861ed508fb72c47db21770056e5977266771a816d082ed97540f3` |
| Erfolgs-ZIP, Host-Kopie `~/m1-test-artifacts/success.zip` erneut gehasht | `1ca49dfd592cdeacf1fc0af5e732f0e8c7e71576a1d10b8f168a18b8b65e0a1b` |
| Instrumentierte Fehlerquelle, übergebener Nachweis | `1e71561ad0a6ffe7909ccf15e38322b1f5886c08dcc65d69c8b39c77d7c60175` |
| Fehler-ZIP, auf dem Host erneut gehasht | `b4d938d5efd9f47564961271d40cd59a30187eeaf5a17f27b3a03322e3958201` |
| `extension.js` im Original-ZIP und im Gast installiert | `1bc448fb1c8b0a8a184ee7d10fdd6ab7d5143fe950c2e7d83265cb4eaee36d7e` |
| `metadata.json` im Original-ZIP | `27d05c0cab64c62c4c240ac51276ab15bf973c929acf2e00a0e517ba4580107b` |

Original-Quellhash, Original-ZIP und Fehler-ZIP wurden im Fortsetzungslauf
erneut geprüft. Die Erfolgsvariante wird anhand des vom Nutzer übergebenen
manuellen Protokolls zugeordnet; ihre Quelle wurde nicht erneut gebaut, die
gesicherte Host-Kopie ihres ZIPs stimmt beim Abschluss mit dem Hash überein. Instrumentierte Varianten waren
wegwerfbare Gastkopien, keine Änderung des Originalartefakts.

## Umgebung und Rücksetzbaseline

Die neue Domain `workspace-extender-m1-gnome51` gehört zur benutzereigenen
Verbindung `qemu:///session`: KVM, zwei vCPUs, 4096 MiB RAM, 40 GiB virtuelle
QCOW2-Disk, UEFI und ein virtueller Bildschirm. Tatsächlicher KVM-Betrieb wurde
beim ersten Start über QMP mit `enabled: true` bestätigt. Die nun installierte
Domain hat keine Live-Kernel-/Initrd-/Cmdline-Einträge und keine Host-Dateifreigabe.
SPICE verwendet absichtlich `listen type='none'`; dafür keine zusätzliche
Netzwerkfreigabe anlegen. Der manuell eingerichtete Schlüsselzugang ist auf
`127.0.0.1:2222` beschränkt; Passwortanmeldung über SSH ist deaktiviert.

Gast: Fedora Workstation 45, Shell/Mutter `51.0-1.fc45`, GJS `1.90.0-1.fc45`,
Node.js `22.23.1`, npm `10.9.8`, Benutzer `tester`, deutsches Tastaturlayout,
tatsächliche grafische Wayland-Sitzung. Der SSH-Zugang allein ist kein
Wayland-Nachweis. Der Baseline-Desktop enthält die Fedora-Hintergrunderweiterung.

Das offizielle Medium `Fedora-Workstation-Live-45-1.4.x86_64.iso` wurde gegen
die signierte Fedora-Prüfsumme geprüft:
`68338c6bfe4f0d64151f2e47efe9f44a8855ad05b460e56b844fb3fa2c9a3beb`.
`gpgv` bestätigte den zuvor unabhängig abgeglichenen Fedora-45-Fingerprint
`4F50A6114CD5C6976A7F1179655A4B02F577861E` mit Exitstatus 0; ISO-Hashvergleich
und KVM-Start bestanden. Historische KVM-/Diskblocker sind dadurch überholt.

Baseline: ausgeschalteter interner Snapshot `2026-11-28-01-09-48`.
Der Nutzer hat den erfolgreichen Marker-Rücklauf bereits praktisch nachgewiesen:
Marker anlegen, ausschalten, Snapshot zurücksetzen, starten, Marker fehlt.
Dieser abgeschlossene Test wurde nicht ohne Anlass wiederholt. Der Snapshot
wurde im Fortsetzungslauf als `shutoff`/`internal` geprüft und regulär verwendet.

## Bereits manuell nachgewiesen

Quelle dieses Abschnitts ist das am 28.11. übergebene manuelle Testprotokoll.
Diese Prüfungen wurden nicht pauschal neu ausgeführt:

- Frischer Checkout `5e73252`, Installation mit `npm ci --ignore-scripts`
  (44 Pakete), `npm run check` und `npm run check:package`: bestanden;
  strenge Typprüfung, 15 Paket-/CLI-Tests, sieben Launcher-Tests, Build und ZIP.
- Original installieren, neu anmelden, ACTIVE → INACTIVE → ACTIVE und drei
  weitere Disable/Enable-Zyklen: bestanden. Artefakttransfer und Gast-SHA-256
  stimmen überein. Erste Deinstallation entfernte Verzeichnis und UUID-Eintrag.
- Erfolgsvariante um 01:38: `ENABLE_ENTER`, `ENABLE_RETURN`, `DISABLE_ENTER`,
  `DISABLE_RETURN`, `ENABLE_ENTER`, `ENABLE_RETURN`, jeweils mit Präfix
  `M1_PROBE_`, in dieser Reihenfolge; ACTIVE → INACTIVE → ACTIVE.
- Fehlervariante um 01:44:59: ERROR, `M1_PROBE_ENABLE_ENTER`, `M1_INIT_PROBE`,
  kein `M1_PROBE_ENABLE_RETURN`; nach Disable `Enabled: No`, weiterhin ERROR
  und keine zusätzlichen Disable-Marker. Die beiden Fehler-Marker waren vor
  dem Rücksetzen noch gezielt im Gastjournal auffindbar und wurden bereinigt
  exportiert. Keine vollständigen Journale wurden übernommen.

GNOME ruft nach einem fehlgeschlagenen `enable()` nicht zwingend `disable()` auf.
Spätere ressourcenbesitzende Initialisierung muss Teilfehler selbst bereinigen.
Der aktuelle M1-Einstieg besitzt keine eigenen Signale, Timer, UI-Objekte oder
Einstellungsänderungen. Das ist kein Freigabenachweis für hypothetische Ressourcen.

Einmal wurde zwischen manuellen Messungen `dynamic-workspaces=true` gemeldet.
Die Ursache blieb ungeklärt. Spätere kontrollierte Messungen ergaben vor/nach
Aktivierung/Deaktivierung `false` und vier Workspaces. Der tatsächliche
Originalcode enthält leere Lifecycle-Methoden; die Abweichung wird ohne
Nachweis weder der Erweiterung zugeschrieben noch verschwiegen.

## Neu ausgeführte automatisierte Prüfung

Nach gesichertem Fehlernachweis: reguläres Agent-Shutdown, bestätigter Zustand
`shut off`, Baseline-Revert, Start; alle betreffenden Libvirt-Befehle Exit 0.
Original erneut übertragen, SHA-256 verglichen und installiert (Exit 0), im
Gast grafisch angemeldet; Original und separater Beobachter tatsächlich ACTIVE.

Die [M1-Testhilfen](../experiments/m1/README.md) laufen ausschließlich im Gast;
der Produktcode und das geprüfte Original-ZIP bleiben unverändert. Der
zusätzliche Beobachter verwendet die gegen GNOME-51-Typdefinitionen und den
vorhandenen M0-Nachweis geprüften Meta-Fenster-/Workspace-Schnittstellen.
Er macht ausschließlich die beiden synthetischen Testfenster beobachtbar.

`python3 experiments/m1/run.py lifecycle --output build/m1-acceptance/recovery-lifecycle.json`
bestand mit Exit 0 und `passed: true`. Zwei echte GTK-Wayland-Fenster auf den
Workspaces 0 und 1 behielten ihre stabilen Fensteridentitäten, Textpuffer,
Sichtbarkeit und Zuordnung über Enable/Disable/Enable hinweg. Die Shellzustände
waren tatsächlich ACTIVE → INACTIVE → ACTIVE; jede CLI-Operation hatte Exit 0.
Nach jedem Übergang kamen echte virtuelle Tastendrücke bei beiden GTK-Knöpfen
an und änderten deren Textpuffer/Zähler. Einstellungen blieben `false`/`4`.

Drei anfängliche Testhilfen-Läufe scheiterten vor dem jeweiligen Produkt-Lifecycle an der
Eingabeprüfung: GNOMEs offene Übersicht fing Eingaben ab und der GTK-Knopf
hatte noch keinen explizit gesetzten Fokus. Die Korrektur schließt die Übersicht
und setzt den GTK-Fokus; alle Identitäts-, Inhalts- und Eingabeassertionen blieben
erhalten. Fehlversuche sind in den lokalen JSON-Nachweisen als fehlgeschlagen
gesichert, nicht als Produktregression oder bestandene Abnahme ausgegeben.
Beim frischen Login vor der Deinstallationsprüfung wurde zudem die Reihenfolge
festgelegt: zuerst Übersicht schließen, danach den GTK-Fokus setzen.
Ein weiterer Testhilfe-Vorlauf des Fehler-Fenstertests scheiterte an der falschen
Annahme `INACTIVE` vor der allerersten Aktivierung. Die tatsächlich nur
registrierte, deaktivierte Variante stand auf `INITIALIZED`; dieser konkrete
Ausgangszustand wird nun ausdrücklich geprüft. Die anschließenden ERROR-,
Marker-, Fenster- und Eingabekriterien wurden nicht gelockert.

Der reguläre Gastneustart wurde mit `virsh reboot ... --mode agent` (Exit 0)
angefordert. Die erste kurze SSH-Bereitschaftsprüfung schlug fehl, während
`dnfdaemon-server.service` noch regulär beendet wurde. Keine erzwungene
Abschaltung und keine Änderung von Sicherheitsmechanismen. Danach änderte sich
der Gast-Boot-Identifier tatsächlich. Nach neuer grafischer Anmeldung wurden
GNOME 51/Wayland und das ohne manuelle Aktivierung erneut ACTIVE geladene
Original bestätigt. Die separat aufgerufenen Shell-/GJS-/Node-/npm-Versionsbefehle
lieferten Exit 0; eine frühere RPM-Abfrage des Paketnamens `npm` hatte Exit 1
geliefert und war kein Nachweis eines fehlenden npm-Programms.

`python3 experiments/m1/run.py uninstall --output build/m1-acceptance/uninstall.json`
bestand anschließend mit Exit 0 und `passed: true`: zwei synthetische Fenster
auf Workspaces 0/1, erhaltene Identitäten, Textpuffer und Sichtbarkeit bei Disable
und Uninstall, weiterhin echte Eingaben an beide GTK-Knöpfe, Einstellungen
`false`/`4`. UUID-Verzeichnis und Benutzerlisteneintrag fehlten nach Uninstall.
Die Aktivierungsliste enthielt nur die ursprüngliche Fedora-Erweiterung und den
separaten Beobachter. Die gezielte UUID-Journalsuche im neuen Boot fand keine
Meldungen (`journalctl --grep` Exit 1 bedeutet hier keinen Treffer).

Nach regulärem Gast-Logout und neuer grafischer Anmeldung lieferte
`gnome-extensions info` für das Original Exit 2 („doesn't exist“), während der
Beobachter tatsächlich ACTIVE war. Damit war der Sitzungsbus erreichbar und
das Original tatsächlich entladen, statt nur wegen fehlender Shell-Verbindung
scheinbar abwesend. Verzeichnis und Benutzerlisteneintrag fehlten weiterhin.

Nach erneutem regulärem Ausschalten, Baseline-Revert und Start wurde dasselbe
Original-ZIP noch einmal übertragen, im Gast gehasht und ohne `--force`
installiert (Exit 0). Nach neuer grafischer Anmeldung bestand der vollständige
Fenster-/Eingabe-Lifecycle ein zweites Mal (`reinstall-lifecycle.json`, Exit 0,
`passed: true`). Das unveränderte Original war wieder ACTIVE.

Beim abschließenden Kriterienabgleich fehlte noch die Fensterbeobachtung während
des absichtlichen Fehlers. Nur dieser fehlende Teil wurde mit dem bereits
hashgeprüften Fehler-ZIP auf neuer sauberer Baseline ergänzt:

```sh
python3 experiments/m1/run.py failure --output build/m1-acceptance/failure-windows.json
```

Ergebnis: Exit 0, `passed: true`. Der Ausgangszustand war INITIALIZED und
deaktiviert. Aktivieren lieferte CLI-Exit 0, tatsächlich ERROR und `Enabled: Yes`;
Deaktivieren CLI-Exit 0, weiterhin ERROR und `Enabled: No`. Beide Fenster
behielten Identitäten, Inhalte, Sichtbarkeit und Workspaces; beide reagierten
vor/nach den Zustandswechseln auf echte Tastatureingaben. `ENABLE_ENTER` und
`M1_INIT_PROBE` waren im aktuellen Gastjournal vorhanden, `ENABLE_RETURN`
fehlte; erneut wurde kein Disable-Marker beobachtet. Damit sind auch
Desktop-/Fensternutzbarkeit beim Initialisierungsfehler praktisch belegt.

## Abschließender Baseline-Rücklauf

Nach dem Fehler-Fenstertest (`final-restore.json`, 17:18 UTC): reguläres
Agent-Shutdown Exit 0, Zustand `shut off` vor dem Revert bestätigt,
`snapshot-revert` auf `2026-11-28-01-09-48` Exit 0, Start Exit 0, SSH bereit.

Abschlussprüfung des laufenden Gasts per SSH (ca. 20:59 MEZ, Gast seit dem
Revert ununterbrochen gestartet): `gnome-shell-51.0-1.fc45`, `mutter-51.0-1.fc45`,
`gjs-1.90.0-1.fc45`, Node.js 22.23.1, npm 10.9.8, `gnome-extensions`, Python 3
und Git vorhanden; GDM aktiv mit Anmeldebildschirm auf `seat0`; keine
fehlgeschlagenen systemd-Units. `enabled-extensions` enthält nur
`background-logo@fedorahosted.org`, `dynamic-workspaces=false`,
`num-workspaces=4`. Es existiert kein Benutzer-Erweiterungsverzeichnis, keine
Testhilfe und kein Schutzmarker im Gast-Home; die Journalsuche nach beiden
Test-UUIDs im aktuellen Boot ergab keine Treffer (Exit 1). Der Snapshot ist
weiterhin vorhanden (`shutoff`). Dieselbe Baseline wurde am Tag mehrfach nach
Revert erfolgreich grafisch angemeldet und für die Läufe verwendet; für diese
letzte Bestätigung wurde keine weitere grafische Anmeldung durchgeführt.

## Testhilfen und Nachweisablage

Die JSON-Berichte, Bildschirmfotos und das Beobachter-ZIP liegen ausschließlich
lokal unter `build/m1-acceptance/` (per `.gitignore` nicht versioniert; keine
vollständigen Journale). Die Testhilfen unter `experiments/m1/` sind zum
Abschluss noch nicht versioniert und nicht Teil von `5e73252`. Ihre Hashes
wurden während der Läufe nicht in die Berichte geschrieben; Stand beim Abschluss:

| Datei | SHA-256 |
| --- | --- |
| `experiments/m1/run.py` | `a55f8b6eb1977d7fcf28130b11c2e6d7ab1a3f2860ad486c8c120fa9c2f1ec56` |
| `experiments/m1/probe.py` | `8b928720a65ae002584200e7021ada5eb79848e769ad17bfe3fbd0641bc3695c` |
| `experiments/m1/windows.js` | `83538ba61ae6af57c550d3358bdc3553f7424a552e0ba0b9a8e2d3e314d8408e` |
| `experiments/m1/observer/extension.js` | `f799b2c5cf8609861eb951acd0b74598856e83b70c6601ef83ece1bafe713fda` |
| `experiments/m1/observer/metadata.json` | `44768a791f867466dcd6a78bc2eb69494bf3df6783cea9de4ae60b55b49284d2` |
| Beobachter-ZIP `build/m1-acceptance/observer.zip` | `d1585f6963db0244deebf55864a62a24ff283aaa947215b1c588ae185433304b` |

## Kriterienabgleich

| Kriterium | Nachweis | Ergebnis |
| --- | --- | --- |
| M1.3 lokale Prüfungen aus frischem Checkout | Clone `5e73252`: `npm ci --ignore-scripts`, `npm run check`, `npm run check:package` | bestanden |
| M1.3 dokumentierte Bereitstellung in der Test-VM aus frischem Checkout | ZIP aus diesem Clone, Transfer/Hash, Installation, Registrierung nach Anmeldung, ACTIVE | bestanden |
| M1.4 Einstieg nach Anleitung nachvollzogen, Befehle/Ergebnisse festgehalten | dieser Bericht, [Testanleitung](testing.md), [VM-Bereitschaft](vm-readiness.md) | bestanden |
| M1.4 Deinstallation und sichere Fehlerdiagnose dokumentiert | `uninstall.json`, `after-uninstall-relogin.json`; UUID-gefilterte Journalsuche | bestanden |
| M1.7 GNOME 51, Wayland, separate VM, Rücksetzverfahren | Versionen, `Type=wayland`, Marker-Rücklauf, mehrere reguläre Reverts | bestanden |
| M1.7 Enable/Disable/Enable | manuell und automatisiert (`recovery-lifecycle.json`, `reinstall-lifecycle.json`), Marker der Erfolgsvariante | bestanden |
| M1.7 keine doppelten Ressourcen, Signalhandler, ausstehenden Arbeiten | installierter Code bytegleich zum Original; leere Lifecycle-Methoden, keine eigenen Ressourcen | erfüllt, weil keine Ressourcen existieren; kein Freigabenachweis für künftige Ressourcen |
| M1.7 Initialisierungsfehler und Bereinigung | Fehlervariante: ERROR, Marker, kein Return; `failure-windows.json` | bestanden; GNOME rief kein `disable()` auf |
| M1.7 Testfenster bleiben erhalten | Identität, Textpuffer, Sichtbarkeit, Workspace, echte Eingaben bei allen Übergängen | bestanden |
| M1.7 Deaktivieren/Deinstallation geprüft | `uninstall.json`, Neuanmeldung: `info` Exit 2, Verzeichnis fehlt | bestanden |
| M1.7 Gastneustart mit erneutem Laden | Boot-ID geändert, Wayland, ACTIVE ohne manuelle Aktivierung | bestanden |
| M1.7 Testprotokoll | dieser Bericht | vorhanden |

## Grenzen und offene Punkte

- Freigegeben ist nur der Quellstand `5e73252` auf Fedora 45 mit GNOME Shell/
  Mutter 51.0, GJS 1.90.0, Wayland, ein Monitor. Kein Nachweis für die
  uncommitteten M2-Änderungen, andere GNOME-Versionen, Multi-Monitor,
  Gesten oder Zusammenarbeit mit weiteren Erweiterungen außer der
  Fedora-Hintergrunderweiterung.
- Nach der Erstinstallation war jeweils eine neue grafische Anmeldung nötig,
  bevor GNOME die Erweiterung erkannte (erwartetes Wayland-Verhalten).
- GNOME ruft nach fehlgeschlagenem `enable()` nicht zwingend `disable()` auf;
  künftige ressourcenbesitzende Initialisierung muss Teilfehler selbst bereinigen.
- Die einmalige, ungeklärte Messung `dynamic-workspaces=true` bleibt
  unerklärt; alle kontrollierten Messungen und die Abschlussprüfung ergaben `false`.
- Die automatisierten Läufe brauchen eine echte grafische Anmeldung von `tester`
  im Gast; sie ist bewusst nicht automatisiert (keine Autologin-Konfiguration).
- Fehlgeschlagene Testhilfe-Vorläufe (Übersicht/Fokus, falsche
  INITIALIZED-Annahme) sind als `passed: false` gesichert und betrafen die
  Testhilfe, nicht das Produkt.
- Testhilfen, dieser Bericht und die VM-Bereitschaftsdokumentation sind noch
  nicht committet; eine Versionierung erfordert eine gesonderte Freigabe.
