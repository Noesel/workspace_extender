# M1.7 – Bereitschaft der separaten GNOME-Test-VM

## Aktueller Stand: VM eingerichtet, M1.7 abgenommen (2026-11-28)

Die separate Test-VM wurde nach Klärung von E1–E6 aufgebaut und für die
vollständige M1-Abnahme verwendet ([Abnahmebericht](m1-acceptance.md)). Die
Abschnitte ab „Historischer Befund“ dokumentieren die Vorerhebung vom 2026-11-27;
ihre KVM- und Speicherblocker sind durch den tatsächlichen Aufbau überholt.

| Merkmal | Tatsächliche Konfiguration |
| --- | --- |
| Domain / Verbindung | `workspace-extender-m1-gnome51`, `qemu:///session`, KVM (über QMP `enabled: true` bestätigt) |
| Ressourcen | 2 vCPUs, 4096 MiB RAM, 40 GiB QCOW2 unter `~/.local/share/workspace-extender-test-vm/m1-gnome51/`, UEFI, ein virtueller Bildschirm, keine Host-Dateifreigabe |
| Medium | `Fedora-Workstation-Live-45-1.4.x86_64.iso`, SHA-256 gegen signierte Fedora-Prüfsumme bestätigt (Details im Abnahmebericht) |
| Gast | Fedora Workstation 45, `gnome-shell`/`mutter` `51.0-1.fc45`, `gjs` `1.90.0-1.fc45`, Wayland, Node.js 22.23.1, npm 10.9.8, Git, Python 3; Benutzer `tester`, deutsches Tastaturlayout |
| Baseline | interner ausgeschalteter Snapshot `2026-11-28-01-09-48`, ohne Workspace-Extender-Installation; aktiv nur `background-logo@fedorahosted.org`, `dynamic-workspaces=false`, `num-workspaces=4` |

Abweichungen vom Vorschlag unten: Benutzer `tester` statt `m1-test`, 40 statt
30 GiB, Transfer per SCP über eine auf `127.0.0.1` beschränkte passt-Portweiterleitung
statt separatem Medium, Snapshot über `virsh` statt Boxes-Oberfläche.

### Zugang

```bash
virsh -c qemu:///session domstate workspace-extender-m1-gnome51
virsh -c qemu:///session start workspace-extender-m1-gnome51
virt-viewer --connect qemu:///session --attach workspace-extender-m1-gnome51
ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1
scp -P 2222 -i ~/.ssh/id_ed25519 DATEI tester@127.0.0.1:~/
```

SSH erlaubt nur Schlüsselanmeldung. SPICE verwendet absichtlich
`listen type='none'`; keine zusätzliche Netzwerkfreigabe anlegen. Virt Viewer
ist zuverlässiger als GNOME Boxes, das nach Snapshot-Rücksetzungen wiederholt
Anzeigeprobleme hatte. Für GNOME-Befehle über SSH im Gast
`XDG_RUNTIME_DIR=/run/user/$(id -u)` und
`DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus` setzen. Voraussetzung
ist eine tatsächliche grafische Anmeldung von `tester`; SSH allein erzeugt keine
Wayland-Sitzung. Eine dauerhafte automatische Anmeldung ist bewusst nicht eingerichtet.

### Rücksetzen

```bash
virsh -c qemu:///session shutdown workspace-extender-m1-gnome51 --mode agent
virsh -c qemu:///session domstate workspace-extender-m1-gnome51
virsh -c qemu:///session snapshot-revert workspace-extender-m1-gnome51 2026-11-28-01-09-48
virsh -c qemu:///session start workspace-extender-m1-gnome51
```

Erst zurücksetzen, wenn `domstate` `shut off` meldet und benötigte Nachweise
außerhalb der VM gesichert sind. Das Herunterfahren über den Guest Agent ist
zuverlässig; ACPI-Shutdown verursachte zuvor Probleme. Keine erzwungene
Abschaltung. Der Marker-Rücklauf (Datei anlegen, ausschalten, zurücksetzen,
starten, Datei fehlt) bestand; der Revert wurde am 2026-11-28 mehrfach regulär
verwendet. Ein früheres Bootproblem wurde durch Entfernen verbliebener
Live-Kernel-/Initrd-/Cmdline-Einträge aus der Domain behoben.

Historischer Befund: 2026-11-27, lesende Erhebung ungefähr 16:58–17:03 UTC; Ressourcen-Nachprüfung um 22:07 UTC. **Vorbereitung teilweise abgeschlossen; VM-Einrichtung und M1.7-Abnahme offen.** Es wurde keine VM angelegt oder gestartet, kein Medium heruntergeladen, nichts installiert und keine Desktop-Einstellung geändert. Die folgenden Beobachtungen gelten für diese Messzeitpunkte. Bei der späteren Planprüfung wurde keine neue Host-Erhebung durchgeführt. Werkzeug-, Ressourcen- und KVM-Angaben vor einem autorisierten Aufbau erneut gezielt prüfen; private Domain-/Datei-Inventare sind dafür nicht erforderlich.

Grundlagen: [Arbeitsregeln](../AGENTS.md), [Projektvision](../PROJECT_VISION.md), [M1.7 und Definition of Done](../IMPLEMENTATION_PLAN.md), [Testanleitung](testing.md), [M0-Machbarkeitsbericht](m0-feasibility.md), [M0-Ergebnis](m0-results.json), [PoC-Anleitung](../experiments/m0/README.md) und [TypeScript-Entscheidung](decisions/0001-m1-entwicklungsbasis.md). Dieses Dokument ergänzt die Testanleitung um den historischen VM-Befund; es ersetzt weder deren Fortschreibung noch einen tatsächlichen Testnachweis.

## Ergebnis und Aussagegrenzen

| Ebene | Tatsächlicher Nachweis | Konsequenz |
| --- | --- | --- |
| Installierte Werkzeuge | QEMU/KVM, libvirt samt Client und GNOME Boxes vorhanden; Versions- und Hilfebefehle funktionieren | Einrichtung grundsätzlich planbar; daraus folgt kein KVM-Betrieb |
| Hostvirtualisierung | Hardwareprüfung von `virt-host-validate qemu` scheiterte am Messzeitpunkt auch außerhalb der Agent-Sandbox; `/dev/kvm` fehlte | KVM zum Erhebungszeitpunkt nicht als nutzbar nachgewiesen; kein Startversuch vorgenommen |
| Verwaltungszugriff | Schreibgeschützter libvirt-Systemsocket erreichbar, null definierte Domains | libvirt-Verbindung funktioniert; keine vorhandene System-VM für M1.7 nachgewiesen |
| Bestehende Integration | Gespeicherter M0-Nachweis: 33 erfolgreiche echte Headless-Wayland-Prüfungen, `vm: false` | Gilt für den begrenzten M0-PoC, nicht für das M1-Artefakt oder die VM |
| M1.7 | Keine neue VM, keine Gastinstallation, kein erprobtes Rücksetzen, keine VM-Lifecycle-/Deinstallationstests | Keine M1-Abnahme oder GNOME-Kompatibilitätsfreigabe ableiten |

Die VM bleibt eine neue, separate GNOME-51-Wayland-Umgebung. Weder der laufende Hostdesktop noch M0s Headless-Sitzung sind ein vereinbarter Ersatz. Ein Rückfall auf QEMU-Softwareemulation wäre eine ausdrücklich abzustimmende Alternative mit anderer Leistungscharakteristik.

## Tatsächlich erhobene Voraussetzungen

### Werkzeuge und Laufzeit

| Abfrage | Beobachtung |
| --- | --- |
| Betriebssystem / Kernel / Architektur | Fedora 45 Workstation; `7.3.6-300.fc45.x86_64`; x86_64 |
| Shell / Mutter / GJS | RPM: `51.1-1.fc45` / `51.1-1.fc45` / `1.90.1-2.fc45`; Shell und GJS zusätzlich per Versionsbefehl bestätigt |
| QEMU | `qemu-kvm`, `qemu-system-x86-core`, `qemu-img`: `11.1.3-1.fc45`; Emulator und Imagewerkzeug zusätzlich per Versionsbefehl bestätigt |
| libvirt | `libvirt-daemon-kvm`, `libvirt-client`, `libvirt-daemon-driver-qemu`: `12.6.0-4.fc45`; `virsh --version`: `12.6.0` |
| GNOME Boxes | RPM `50.0-8.fc45`; Programm im Suchpfad; grafische Oberfläche nicht geöffnet |
| Weitere VM-Werkzeuge | `virsh`, `virt-host-validate`, `qemu-img` vorhanden; `virt-install` und `virt-manager` weder installiert noch im Suchpfad; `VBoxManage` und `vmware` nicht im Suchpfad |
| QEMU-Buildfähigkeiten | `qemu-system-x86_64 -accel help` nennt `tcg`, `nitro`, `xen`, `kvm`; das ist nur eine Buildliste, kein verfügbarer Beschleuniger |
| Host-Sitzung | `XDG_SESSION_TYPE=wayland`; weder Gastnachweis noch Anlass für einen Zugriff auf den aktiven Session-Bus |

### KVM und Verwaltungszugriff

Zunächst wurden die sichtbaren Pfade in der Sandbox geprüft. Anschließend wurde der eng begrenzte lesende Hardware-/Pfadcheck mit Tool-Freigabe außerhalb der Sandbox wiederholt. Damit lässt sich die fehlende Sandbox-Sichtbarkeit der libvirt-Sockets von der dort ebenfalls fehlenden KVM-Sichtbarkeit unterscheiden:

- `/dev/kvm`, `/sys/module/kvm`, `/sys/module/kvm_intel` und `/sys/module/kvm_amd` waren in beiden Kontexten nicht vorhanden (`ENOENT`). Die Prüfung von `/proc/cpuinfo` fand weder `vmx` noch `svm`. Das allein legt die Ursache nicht fest: Firmwarekonfiguration, nicht durchgereichte Virtualisierung oder Einschränkungen der Ausführungsumgebung sind nicht geklärt.
- Vorgesehen war zusätzlich Öffnen von `/dev/kvm` und ausschließlich `KVM_GET_API_VERSION` (`0xAE00`), ohne `KVM_CREATE_VM`. Schon der vorgelagerte `stat` scheiterte; deshalb wurde kein Device geöffnet und kein KVM-ioctl ausgeführt. Ein Rechtewechsel würde den fehlenden Gerätenachweis nicht ersetzen.
- `virt-host-validate qemu` außerhalb der Sandbox lieferte **Exitstatus 1**: Hardwarevirtualisierung **FAIL**, Diagnose „Host not compatible with KVM; HW virtualization CPU features not found. Only emulated CPUs are available“. TUN, vhost-net und mehrere cgroup-Controller wurden als PASS gemeldet; der Gerätecontroller, IOMMU und sichere Gäste lieferten WARN. Diese PASS-Ergebnisse beheben den KVM-Fehler nicht.
- Die Systempfade für `libvirt-sock`, `libvirt-sock-ro`, `virtqemud-sock` und `virtqemud-sock-ro` existierten außerhalb der Sandbox, waren darin aber nicht sichtbar. Ausschließlich über `qemu+unix:///system?socket=/run/libvirt/virtqemud-sock-ro` wurde mit `virsh --readonly` gelesen. Verbindung und Domainabfrage: Exitstatus 0; **null definierte Domains**. Kein schreibender Socketzugriff, keine XML-Abfrage einer bestehenden VM, keine VM-Aktion.
- Für die aktuelle Benutzerlaufzeit waren weder monolithische noch modulare libvirt-Sockets unter `libvirt/` sichtbar. Ein Session-Daemon wurde nicht durch einen Verbindungsversuch gestartet. Das belegt keine generelle Unbenutzbarkeit von `qemu:///session` nach einer später autorisierten Einrichtung.

Eine erfolgreiche libvirt-Verbindung belegt weder Hardwarebeschleunigung noch Gastgrafik, Wayland oder Erweiterungskompatibilität. Auch ein künftig erfolgreiches `KVM_GET_API_VERSION` würde zunächst nur Devicezugriff belegen; ein tatsächlicher Gaststart und Gastprüfung blieben erforderlich.

### Ressourcen am Messzeitpunkt

Nachprüfung am 2026-11-27 um 22:07 UTC mit `df -h . /tmp` und `free -h`: Auf dem Workspace-Dateisystem sind weiterhin rund **33 GiB frei**; `/tmp` bietet rund 7,7 GiB. Von 15 GiB RAM waren rund **6,7 GiB verfügbar**, 3,5 von 8 GiB Swap belegt. Eine Freigabe auf einem anderen Dateisystem wird damit weder bestätigt noch ausgeschlossen. Der Vollkopieplan benötigt auf dem tatsächlich gewählten Speicherort weiterhin ein separat geprüftes Budget. KVM wurde bei dieser Nachprüfung nicht erneut geprüft.

Die nachfolgende Tabelle dokumentiert die ursprüngliche Messung um 17 Uhr:

| Ressource | Beobachtung | Einordnung für den Vorschlag |
| --- | --- | --- |
| CPU | 12 sichtbare logische CPUs | Zwei vCPUs sind ein Planungskandidat; keine reservierte Kapazität oder Lastmessung |
| RAM | Rund 15 GiB insgesamt, 5,3 GiB verfügbar laut `free -h` | 4 GiB für den Gast ließen am Messzeitpunkt nur ungefähr 1,3 GiB des verfügbaren Speichers vor Hypervisorbedarf übrig; keine ausreichende Reserve nachgewiesen |
| Swap | Rund 2,6 von 8 GiB belegt | Keine Freigabe von Hostspeicher und kein Beenden laufender Anwendungen vorgenommen |
| Workspace-Dateisystem | 475 GiB insgesamt, rund 33 GiB frei, 93 % belegt laut `df -h .` | 30 GiB virtuelle Gastkapazität plus eine unabhängig vollständig belegbare 30-GiB-Rücksetzkopie benötigen bereits 60 GiB, zusätzlich ISO, Protokolle und Hostreserve; passt hier nicht |
| Temporärspeicher | `/tmp` ist tmpfs, rund 7,7 GiB groß | Kein geeigneter Ausweichspeicher für Gastdisk oder Rücksetzabbild; belegt RAM/Swap |
| Prozessgrenzen | Abgefragte cgroup-Dateien `memory.max`, `memory.current`, `cpu.max` nicht sichtbar | Hostwerte sind keine zugesicherten Ressourcen dieses Agent-Prozesses oder eines späteren Hypervisors |

Sparse-Dateien, Reflinks oder Snapshots können zunächst weniger Platz benötigen, reservieren aber weder freien Speicher noch das spätere Wachstum. Snapshot-Deltas können bis in die Größenordnung der Gastdisk wachsen. Vor Einrichtung freien Platz und RAM erneut prüfen und Speicherort, Wachstumsbudget sowie Hostreserve ausdrücklich festlegen. Der frühere Messstand in der Testanleitung und diese Momentaufnahme können wegen laufender Hostarbeit abweichen.

### Vorhandene Testumgebungen ohne private Inhalte

- Im aktuellen libvirt-Systembestand wurden ausschließlich Domains gezählt: null. Keine Domainnamen, Gastdisks oder Sitzungsinhalte wurden ausgegeben oder geöffnet.
- An den üblichen aktuellen Benutzerpfaden für Boxes-Images und libvirt-QEMU-Definitionen waren keine Verzeichnisse vorhanden. Der System-Imageordner existiert, ist für diesen Benutzer jedoch nicht lesbar; weder sein Inhalt noch Berechtigungen wurden verändert. Andere Benutzer, benutzerdefinierte Speicherorte und Remote-Hypervisoren wurden nicht durchsucht. Eine globale Behauptung „keine VMs vorhanden“ wäre deshalb unzulässig.
- Die begrenzte Suche nach sichtbaren `*.iso`, `*.qcow2`, `*.img`, `*.ova` und `*.vmdk` im Repository ergab keinen Treffer (`rg`-Status 1). Das ist keine Suche in privaten Download- oder VM-Verzeichnissen. Das mit Boxes ausgelieferte Installationshilfsimage ist kein GNOME-Testgast.
- Ein geeignetes Installationsmedium samt authentifizierter Prüfsumme oder eine bestehende GNOME-51-Wayland-VM ist damit **nicht nachgewiesen**.
- Der vorhandene [M0-Bericht](m0-results.json) meldet Shell 51.1, Wayland, 33 bestandene Checks, null eigene ausstehende Quellen/Signalverbindungen und einen am Versuchsende lebenden GTK-Client. Er wurde hier nur gelesen, nicht neu ausgeführt. Er enthält explizit `vm: false` und belegt weder M1-Laden noch Deinstallation.

## Reproduzierbare lesende Wiederholungsprüfung

Die folgenden Befehle sind Bestandsabfragen. Paketabfragefehler für fehlende Kandidaten sind erwartete Befunde; Hilfebefehle starten keine VM. Ausgaben nur in bereinigter Form übernehmen:

```sh
cat /etc/os-release
uname -r
gnome-shell --version
gjs --version
rpm -q gnome-shell mutter gjs libvirt-daemon-kvm libvirt-client libvirt-daemon-driver-qemu qemu-kvm qemu-system-x86-core qemu-img gnome-boxes virt-install virt-manager
qemu-system-x86_64 --version
qemu-system-x86_64 -accel help
qemu-img --version
virsh --version
free -h
df -h . /tmp
printenv XDG_SESSION_TYPE
virt-host-validate qemu
```

Suchpfad-, CPU- und KVM-Prüfung wie bei der Erhebung, ohne Gastanlage:

```sh
python3 - <<'PY'
import fcntl
import os
from pathlib import Path
import shutil

for name in ['qemu-system-x86_64', 'qemu-kvm', 'virsh', 'virt-install',
             'virt-manager', 'virt-host-validate', 'gnome-boxes', 'qemu-img',
             'VBoxManage', 'vmware', 'sha256sum', 'cp']:
    print(name, shutil.which(name) or 'not in PATH')
flags = next((line.partition(':')[2].split()
              for line in Path('/proc/cpuinfo').read_text().splitlines()
              if line.startswith(('flags', 'Features'))), [])
print('logical CPUs', os.cpu_count())
print('virtualization flags', [x for x in ['vmx', 'svm', 'hypervisor'] if x in flags])
try:
    os.stat('/dev/kvm')
    fd = os.open('/dev/kvm', os.O_RDWR | os.O_CLOEXEC)
    try:
        print('KVM_GET_API_VERSION', fcntl.ioctl(fd, 0xAE00, 0))
    finally:
        os.close(fd)
except OSError as error:
    print('KVM check', type(error).__name__, error.errno)
PY
```

Nur wenn der explizite System-RO-Socket vorhanden und sein Zugriff erlaubt ist, die Domainanzahl abfragen. Namen/UUIDs bleiben im Prozess; keine privaten Konfigurationen lesen und nicht auf einen schreibenden Socket ausweichen:

```sh
python3 - <<'PY'
from pathlib import Path
import subprocess

socket = Path('/run/libvirt/virtqemud-sock-ro')
if not socket.exists():
    raise SystemExit('RO socket unavailable; inventory remains open')
result = subprocess.run(
    ['virsh', '--readonly', '--connect',
     'qemu+unix:///system?socket=/run/libvirt/virtqemud-sock-ro',
     'list', '--all', '--uuid'],
    capture_output=True, text=True, timeout=15)
print('virsh exit', result.returncode)
if result.returncode == 0:
    print('defined domain count', sum(bool(line.strip()) for line in result.stdout.splitlines()))
else:
    print('Inventory unavailable; no domain data emitted')
PY
```

Zusätzlich tatsächlich ausgeführt: `stat`/`os.access` für die oben genannten Geräte-, Modul- und Socketpfade sowie ausschließlich Existenz-/Zugriffsprüfung der Standard-Imageverzeichnisse; eingeschränkte Repository-Dateisuche; Lesen der installierten Boxes-Hilfe und der Hilfen von `virsh` und `gnome-extensions`. Eine erste Suche nach libvirt-/qemu-img-Dokumentationsordnern fand diese Ordner nicht; die installierten CLI-Hilfen und die Boxes-Hilfe waren verfügbar. Es wurden keine Produkt-, Build-, Paket- oder Integrationstests in diesem Auftrag ausgeführt: Diese würden Dateien erzeugen oder eine Sitzung starten und gehören zu den anderen M1-Arbeiten beziehungsweise dem späteren VM-Lauf.

## Historischer Vorschlag zur Einrichtung (inzwischen mit den oben genannten Abweichungen umgesetzt)

Dieser Ablauf ist erst nach Entscheidungen E1–E5 unten und einem erneuten Ressourcencheck ausführbar. Er ist kein Auftrag, im aktuellen Host jetzt etwas anzulegen.

1. **Ausführungsort klären.** Zuerst auf dem tatsächlichen, zugelassenen Virtualisierungshost den KVM-Check wiederholen. Bei unverändertem Fehler Ursache durch den Betreiber klären lassen oder einen anderen isolierten Host abstimmen. Firmware, Kernelmodule, Gruppen und Dienste in dieser Untersuchung nicht ändern. Keine Softwareemulation automatisch einschalten.
2. **Werkzeug vorschlagen.** GNOME Boxes mit seinem benutzereigenen `qemu:///session` verwenden, sofern KVM und Ressourcen dort nachgewiesen sind. Das nutzt vorhandene Werkzeuge ohne `virt-install`-Installation oder neue Systemrechte. Die installierte Boxes-Quelldefinition nennt `qemu+unix:///session`; der erfolgreiche System-RO-Check beweist diesen Session-Betrieb nicht. Für vollständig skriptbasierte Anlage wäre eine eigene Entscheidung für zusätzliche Werkzeuge/Konfiguration nötig.
3. **Medium festlegen.** Kandidat ist Fedora Workstation 45 x86_64 aus offizieller Fedora-Quelle. ISO-Dateiname, URL, Datum, Größe, SHA-256 und das Verfahren zur Authentifizierung der Fedora-CHECKSUM-Datei vorab festhalten. Die Hostversion allein beweist nicht die Gastversion des Mediums. Nach später autorisiertem Bezug gegen die authentifizierte Soll-Prüfsumme prüfen; eine bloß selbst berechnete Prüfsumme belegt nur Identität, nicht Herkunft. Keine beliebige Liste anderer Dateien mit `sha256sum --check` prüfen. Aktuell wurden weder Quelle noch Prüfsumme online verifiziert und kein Medium bezogen.
4. **Neue VM erstellen.** Nach installierter Boxes-Hilfe: `+` → lokale ISO wählen → „Review and Create“/Überprüfung → vor dem Erstellen RAM und Diskkapazität setzen. Vorschlagswerte: Name `workspace-extender-m1-gnome51`, 2 vCPUs, 4 GiB RAM, 30 GiB virtuelle Disk, genau ein Display. Unter Einstellungen → Ressourcen CPU/RAM/Speicher kontrollieren. Das sind Kandidaten, keine bestätigten Fedora-Mindestwerte oder zugesagte ausreichende Ausstattung. Grafikkonfiguration, tatsächlichen KVM-Betrieb und Diskformat festhalten; kein Touchpad-/Performanceurteil aus dieser VM ableiten.
5. **Installation isolieren.** Eigenen Gastbenutzer `m1-test` ohne persönliche Konten oder Daten anlegen. Kein Host-Home, keine privaten Shared Folders und keine USB-Geräte einbinden; automatische Zwischenablage-/Dateifreigabe und Gastnetzbedarf bewusst festlegen. Notwendige Gastpakete/Updates nur im autorisierten Aufbau installieren, Paketversionen danach einfrieren und protokollieren. Änderungen am aktiven Hostdesktop bleiben ausgeschlossen.
6. **Ziel im Gast verifizieren.** Dort `cat /etc/os-release`, `gnome-shell --version`, `gjs --version`, `rpm -q gnome-shell mutter gjs` und `printenv XDG_SESSION_TYPE` ausführen. Die grafische Testsitzung muss tatsächlich GNOME 51/Wayland sein; Anmeldung und sichtbarer funktionierender Desktop sind Teil des Nachweises. Andere Hauptversion, X11 oder nicht ladende Shell: stoppen, Alternative abstimmen. Metadaten oder eine vorhandene Wayland-Umgebungsvariable allein reichen nicht.
7. **Transfer und Baseline.** Nur das geprüfte M1-ZIP samt Prüfsumme und bei Bedarf eine bereinigte Quellstandkopie übertragen. Vorschlag: separates Transfermedium mit ausschließlich diesen Dateien, anschließend trennen; Erstellungswerkzeug/Verfahren dafür ist noch festzulegen. Keine implizite neue SSH-Freigabe oder Hostfreigabe anlegen. Vor Installation den leeren Erweiterungsbestand des Testbenutzers, Versionsstand und Baseline dokumentieren und das folgende Rücksetzverfahren erproben.

Die grafischen Schritte stammen aus der zum installierten Boxes-Paket gehörenden Hilfe, nicht aus einem hier ausgeführten Einrichtungsversuch. Wenn diese Schritte auf dem ausgewählten Host abweichen, tatsächlichen Ablauf protokollieren und den Vorschlag korrigieren.

## Rücksetzen reproduzierbar erproben

**Vorschlag A: ausgeschaltete Baseline über Boxes-Snapshot**, sofern für die konkrete neue VM verfügbar. Kein Live-Speicherabbild benötigt; so werden keine laufenden Testprogramme zum vermeintlichen Session-Restore-Nachweis.

1. Gast nach Installation, Versionsprüfung und Werkzeugvorbereitung, aber vor Erweiterungsinstallation vollständig herunterfahren. „Paused“, suspendiert oder gespeicherter RAM-Zustand ist keine ausgeschaltete Baseline. In der ausschließlich neuen VM `virsh -c qemu:///session domstate workspace-extender-m1-gnome51` beziehungsweise die tatsächlich gewählte Verbindung/Domain kontrollieren; Zustand muss ausgeschaltet sein.
2. In Boxes für diese VM: Einstellungen → Snapshots → `+`; Baseline eindeutig `m1-clean-gnome51-<Datum>` nennen. Datum, installierte Gastversionen, Disk-/Firmwarekonfiguration und verfügbaren Hostplatz protokollieren. Fehlender Snapshot-Tab oder Snapshotfehler: Rücksetzen bleibt offen, keine Testabnahme starten.
3. Gast starten und als harmlosen Rücksetztest eine ausschließlich dafür angelegte Datei erstellen: `printf 'reset-probe\n' > "$HOME/m1-reset-probe.txt"`. Wieder ordentlich ausschalten. Zum genannten Snapshot zurückkehren: Einstellungen → Snapshots → Baseline auswählen → Rücksetzen.
4. Gast erneut starten: Marker muss fehlen; Paketversionen, GNOME-51-Wayland-Anmeldung und noch nicht installiertes M1-Artefakt müssen der Baseline entsprechen. Firmware-/Diskzustand und eventuelle weitere Datenträger müssen ebenfalls konsistent sein. Ein vorhandener Snapshot ohne diesen erfolgreichen Rücklauf reicht nicht.
5. Vor jedem unabhängigen Lauf auf dieselbe ausgeschaltete Baseline zurückkehren. Vor dem Rücksetzen nur bereinigte Nachweise exportieren; anschließend Gastzustand erneut kontrollieren. Platzverbrauch vor und nach dem Lauf messen; bei fehlendem Wachstumsbudget stoppen.

**Vorschlag B: vollständige Offline-Kopie**, wenn A nicht unterstützt oder ein unabhängiges Rücksetzabbild gewünscht wird. Zunächst eigenen ausreichend großen Speicherort festlegen. Nach vollständigem Ausschalten ausschließlich die neu angelegte Testdomain mit `virsh -c qemu:///session dumpxml workspace-extender-m1-gnome51 --inactive` sichern. Alle zu dieser Testdomain gehörenden beschreibbaren Datenträger und gegebenenfalls UEFI-NVRAM-/TPM-Zustand anhand ihrer Konfiguration identifizieren und gemeinsam kopieren; nur die QCOW2-Datei plus XML kann bei UEFI/TPM unvollständig sein. Keine privaten anderen Domains ansehen. Kopie, Pfade, Eigentümer/Modi und Prüfsummen in einem lokalen Manifest festhalten, ohne private Hostpfade ins Repository zu übernehmen.

Zum Rücklauf Boxes schließen, ausgeschalteten Zustand erneut prüfen und ausschließlich diese Testdateien am dokumentierten Ort zurückkopieren; bei geänderter Definition nur die gesicherte Testdomain wieder definieren. Vor Start Dateiprüfsummen mit der Baseline vergleichen und anschließend denselben Marker-/Versions-/Anmeldungstest durchführen. Konkrete Kopier-/Restorebefehle erst aus den tatsächlichen neuen Pfaden ableiten; keine universellen Überschreibbefehle und kein `virsh destroy` voraussetzen. Snapshot und Kopie niemals an laufenden Images manipulieren. Das bisherige Dateisystem bietet für eine vollständig belegbare 30-GiB-Disk samt Vollkopie nicht genug Platz.

## M1-Lifecycle und Deinstallation im Gast

Maßgeblich bleibt die [Testanleitung](testing.md). Bei der Einsicht waren [M1-Einstieg](../src/extension.ts), [Metadaten](../metadata.json), [Build-/Prüfbefehle](../package.json) und [Paketierung](../scripts/package_extension.py) im gemeinsamen Arbeitsbaum vorhanden, aber hier nicht gebaut oder getestet. Der Einstieg war bewusst ressourcenfrei. Den endgültigen Quellstand und das Artefakt vor jedem Lauf erneut prüfen; spätere Quelländerungen können diese Beobachtung überholen.

### Artefakt und Ausgangszustand

1. Auf dem freigegebenen Entwicklungsstand die endgültig dokumentierten Qualitätsbefehle ausführen. Die [Testanleitung](testing.md) dokumentiert inzwischen erfolgreiche lokale Läufe von `npm run check` und `npm run check:package`; sie ersetzen keinen Gastlauf. Exitstatus und ZIP-Hash festhalten. Die aktuelle technische UUID ist `workspace-extender@local.invalid`, das vorgesehene ZIP `build/workspace-extender@local.invalid.shell-extension.zip`; vor Verwendung gegen die finalen Metadaten prüfen.
2. Baseline wiederherstellen. Im Gast Prüfsumme des übertragenen ZIP mit der Quellseite vergleichen. Quellstand und Artefaktidentität über Commit-ID und Inhalts-Hashes dokumentieren. Den frischen Checkout separat mit tatsächlich ausgeführten Befehlen nachweisen; die ursprüngliche Erhebung enthielt keinen solchen Nachweis.
3. Zwei harmlose Testfenster öffnen, etwa Terminal und Texteditor mit dem synthetischen Text `M1-Fensterprobe`. Keine privaten Dateien benutzen. Fensterzahl, synthetischen Inhalt, Workspace-Zuordnung und die relevanten Einstellungen vor dem Test festhalten. Vor Logout/Neustart Testinhalt speichern; gewöhnliche Gastabmeldung darf Fenster beenden und ist von der Fenstererhalt-Prüfung getrennt.

### Erfolgreiche Aktivierung und Wiederholung

Die folgenden realen GNOME-Befehle wurden hier nur über ihre Hilfe geprüft. **Später ausschließlich als Gast-Testbenutzer** mit dem übertragenen ZIP ausführen, ohne `sudo` und ohne Host-Session-Bus:

```sh
gnome-extensions install ./workspace-extender@local.invalid.shell-extension.zip
gnome-extensions info workspace-extender@local.invalid
gnome-extensions enable workspace-extender@local.invalid
gnome-extensions info workspace-extender@local.invalid
gnome-extensions disable workspace-extender@local.invalid
gnome-extensions info workspace-extender@local.invalid
gnome-extensions enable workspace-extender@local.invalid
gnome-extensions info workspace-extender@local.invalid
```

Falls eine neue Anmeldung für die Registrierung erforderlich ist, nur im Gast ab-/anmelden und danach die zwei Testfenster für den Lifecycle neu öffnen. Nicht `--force` verwenden, um einen unerwarteten Bestand zu übergehen. Jeden Exitstatus und den tatsächlichen Shell-Zustand erfassen; CLI-Erfolg allein beweist keinen fehlerfreien `enable()`-Aufruf. Die Aus-/Einfolge mehrfach wiederholen, beispielsweise drei Zyklen als Prüfszenario, ohne daraus eine allgemeine Belastungsgarantie abzuleiten.

Nach jedem Schritt Fenster, Inhalt, Workspace-Zuordnung und relevante Einstellungen vergleichen. Eigene Signalhandler, Quellen oder UI-Ressourcen anhand des finalen Codes und geeigneter Testinstrumentierung prüfen. Bei dem ressourcenfreien M1-Einstieg ist „legt keine solchen Ressourcen an“ die prüfbare Aussage; ein erfundener Null-Zähler oder fehlender Absturz wäre kein Cleanup-Nachweis. Später eingeführte Ressourcen benötigen zusätzliche Fehler- und Freigabenachweise. Shell-Diagnosen zeitlich auf diesen Gastlauf und die UUID beschränken, vollständige Journale nicht ins Repository kopieren.

### Kontrollierter Initialisierungsfehler und Wiederanlauf

In einer separaten, wegwerfbaren Gastkopie des geprüften Pakets eine eindeutig dokumentierte `throw new Error('M1_INIT_PROBE')`-Stelle im Aktivierungspfad verwenden. Ursprünglichen und veränderten Dateihash, genaue Änderung und Zeitpunkt sichern; keine permanente Fehleroption in die Produktdateien übernehmen. Wenn Ressourcen vorhanden sind, den Fehler nach deren Anlage auslösen, damit ihre Freigabe beobachtbar wird. Beim aktuell ressourcenfreien Einstieg prüft dies nur Fehlerdiagnose und erneutes Laden, keinen nicht vorhandenen Teilinitialisierungs-Cleanup.

Moduländerungen durch eine neue Gastanmeldung sicher laden; einen bloßen Disable/Enable-Zyklus nicht als Neuladen des ES-Moduls behandeln. Aktivierung muss den erwarteten Fehler sichtbar machen, Fenster und Desktop müssen nutzbar bleiben. Cleanup entsprechend den tatsächlich eingeführten Ressourcen belegen. Anschließend die unveränderte geprüfte Paketversion wiederherstellen, erneut im Gast anmelden und erfolgreichen Enable/Disable/Enable-Lauf nachweisen. Die inzwischen konkretisierte Fehlerinjektionsanleitung und Messpunkte in der [Testanleitung](testing.md) verwenden und gegen das finale Artefakt prüfen; ohne diesen tatsächlichen Lauf bleibt das M1.7-Fehlerkriterium offen.

### Neustart, Deinstallation und Wiederinstallation

1. Mit dem fehlerfreien Paket einmal ausschließlich den Gast regulär neu starten und danach GNOME 51/Wayland, Registrierung und erneutes Laden prüfen. Protokollieren, ob erneute manuelle Aktivierung nötig war. Keine Wiederherstellung laufender Prozesse oder zuvor offener Fenster fordern beziehungsweise behaupten; das gehört nicht zu M1.
2. Nach Gastanmeldung die synthetischen Testfenster wieder öffnen. Deaktivieren, Fenster-/Einstellungszustand prüfen, dann im laufenden Gast `gnome-extensions uninstall workspace-extender@local.invalid` ausführen. Status dokumentieren. Während dieser Deaktivierung und Deinstallation müssen die bestehenden Testfenster einschließlich Inhalt erhalten bleiben.
3. Abwesenheit in `gnome-extensions list --user` und des UUID-Verzeichnisses unter dem Gastdatenpfad prüfen. Den vorab dokumentierten Dateibestand vergleichen: Paketdateien und tatsächlich extensioneigene Ressourcen dürfen nicht zurückbleiben; fremde Einstellungen nicht überschreiben. Einen eventuell vom Shell-Werkzeug verbleibenden UUID-Eintrag in der Aktivierungskonfiguration gesondert protokollieren, nicht durch pauschales Zurücksetzen fremder Erweiterungen kaschieren.
4. Nur im Gast neu anmelden. Erweiterung darf nicht weiter geladen werden oder unerwartet Fehler erzeugen. Dann aus sauberem Baseline-Stand unverändertes ZIP erneut installieren und Enable/Disable/Enable prüfen. Rücksetzverfahren abschließend wiederholen und dessen Ergebnis dokumentieren.

M2-Workspacefunktionen, Custom-Hot-Corners-Zusammenspiel, Multi-Monitor-Betrieb, Touchpad-Gesten und Performance bleiben außerhalb dieser M1-Abnahme. Die Metadaten mit Zielversion 51 sind keine Zusage für weitere Versionen oder bereits bestandene GNOME-Kompatibilität.

## Gesammelte Entscheidungen und Blocker für den Hauptchat

| ID | Benötigte Entscheidung / Nachweis | Optionen und Konsequenz |
| --- | --- | --- |
| E1 | Tatsächlich nutzbarer Virtualisierungshost / KVM | Betreiber prüft den vorgesehenen Host außerhalb der eingeschränkten Umgebung, gegebenenfalls separat autorisierte Firmware-/Virtualisierungsfreigabe; alternativ anderen isolierten GNOME-51-Wayland-Host abstimmen. TCG nur ausdrücklich als abweichenden Ansatz erwägen, ohne Leistungs-/Hardwaregleichwertigkeit zu behaupten. Aktuell der erste Einrichtungsblocker. |
| E2 | Hypervisor und Verwaltungsumfang | Vorschlag vorhandene Boxes-/libvirt-Benutzersitzung ohne neue Pakete; System-libvirt oder skriptbasierte Anlage benötigen konkreten Rechte-/Werkzeugentscheid. Der System-RO-Zugriff allein legt keinen Verwaltungsweg fest. |
| E3 | RAM-/Diskbudget und Speicherort | Vorschlag 2 vCPUs/4 GiB/30 GiB erst gegen konkrete Gastanforderungen und freie Hostreserve bestätigen. Externen ausreichend großen Platz oder anderes abgestimmtes Disk-/Snapshotbudget bestimmen; 33 GiB lokal genügen nicht für den Vollkopieplan. Keine privaten Hostanwendungen zur Ressourcenfreigabe eigenmächtig schließen. |
| E4 | Installationsmedium und Bezug | Fedora-Workstation-45-ISO mit offizieller, authentifizierter SHA-256-Referenz wählen und spätere Downloads/Installationen freigeben. Gastpakete, Update-/Versionsstand und Netzbedarf festlegen; GNOME 51 und Wayland nach Installation tatsächlich prüfen. |
| E5 | Transfer und Rücksetzen | Nur bereinigtes Artefakt/Quelle übertragen; separates Medium oder ausdrücklich begrenzte andere Übertragung festlegen. Vorschlag ausgeschalteter Boxes-Snapshot mit bestandenem Rücklauf; bei fehlender Unterstützung Offline-Kopie samt aller veränderlichen VM-Dateien. Konkrete Pfade und Speicherbedarf sind erst an der neuen VM bekannt. |
| E6 | M1-Abnahmezugang und Fehlerinjektion | ZIP, UUID, Qualitätsbefehle und kontrollierter Initialisierungsfehler sind inzwischen in der [Testanleitung](testing.md) konkretisiert; vor dem Gastlauf gegen das finale Artefakt prüfen. Aktuell ressourcenfreier Einstieg braucht keine künstlichen Produktionsressourcen; tatsächlicher Fehler-/Wiederanlauf und Fenstererhalt bleiben dennoch Pflicht. |

Die VM-IDs E1–E6 gelten nur in diesem Dokument und sind von den M2-Produktentscheidungen E1–E7 im [M2-Detailplan](m2-plan.md) zu unterscheiden. Ein positiver Beschluss ersetzt keinen tatsächlichen Test. Vorhandene Nutzerentscheidungen – TypeScript/GJS, separate neue VM und GNOME 51/Wayland – werden dadurch nicht erneut zur Disposition gestellt.

## Quellenprüfung, Abschluss und nächster sicherer Schritt

Neben den verlinkten Repository-Nachweisen wurden die **lokal installierten**, zum Paket gehörenden Boxes-Hilfeseiten `create.page`, `prop-system.page`, `backup.page`, `snapshot-create.page`, `snapshot-revert.page`, `edit-domain.page` und `shared-folders.page` unter `/usr/share/help/C/gnome-boxes/` gelesen. Die Hilfen sind reproduzierbar mit `rpm -ql gnome-boxes` auffindbar. Die Datei `/usr/share/gnome-boxes/sources/QEMU_Session` bestätigt die Session-Verbindung. Für Befehlsformen wurden `virsh help list`, `domstate`, `dumpxml`, `shutdown`, `snapshot-create-as`, `snapshot-revert` sowie `gnome-extensions help install`, `uninstall`, `info`, `enable`, `disable`, `list` gelesen. Hilfeverfügbarkeit und Syntax sind keine erfolgreich ausgeführten Änderungsoperationen. Keine Onlinequelle, Abbildsignatur oder VM-Konfiguration wurde in dieser Untersuchung als verifiziert ausgegeben.

`KVM_GET_API_VERSION` wurde gegen den vorhandenen Linux-Header `/usr/include/linux/kvm.h` geprüft (`KVMIO=0xAE`, `_IO(KVMIO, 0x00)`, API-Version 12); der Geräteaufruf selbst blieb wegen des fehlenden Geräts unausgeführt. Dokumentprüfung: 15 relative Links auf vorhandene Ziele, ausgeglichene Codeblöcke und keine nachgestellten Leerzeichen; alle vier Shell-Codeblöcke mit `bash -n` und die enthaltenen Python-Heredocs mit `compile()` ausschließlich syntaktisch geprüft, ohne ihre Befehle auszuführen. Diese Dokumentprüfungen bestanden und sind keine Integrationstests.

**Historischer Status vom 2026-11-27:** teilweise vorbereitet, durch fehlenden KVM-Nachweis und ungeklärte Ressourcen blockiert. **Aktueller Status (2026-11-28): M1.7 abgenommen**; siehe Abschnitt „Aktueller Stand“ oben und den [Abnahmebericht](m1-acceptance.md). Der jeweils aktuelle M1-Paket-/Checkoutstand steht in der [Testanleitung](testing.md) und im [Implementierungsplan](../IMPLEMENTATION_PLAN.md).

Für künftige Läufe dieselbe Baseline über das oben beschriebene Rücksetzverfahren verwenden und neue Quellstände erneut vollständig abnehmen; die M1-Abnahme gilt nur für `5e73252`.
