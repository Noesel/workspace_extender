# M3 Versuch einer eigenen Übersichtsansicht

Isolierter Integrationsversuch für M3.1/M3.3, kein Produktcode. Er prüft den im [Machbarkeitsbericht](../../docs/m3-overview-feasibility.md) beschriebenen Austausch der App-Inhaltskomponente. Eine einfache Testfläche ersetzt die Apps auf der zweiten Übersichtsstufe; GNOME behält Zustandssteuerung, Suche und Dash.

## Grenzen und Voraussetzungen

Nur in der [dedizierten GNOME-Test-VM](../../docs/vm-readiness.md) ausführen. Der Runner verweigert Ausführung außerhalb einer erkannten KVM-/QEMU-VM und außerhalb GNOME 51. Die Shell läuft innerhalb des Gasts headless auf einem privaten D-Bus ohne Dienstaktivierung, mit temporären XDG-Verzeichnissen, Keyfile-Einstellungen und Software-Rendering. Vor jedem internen Sitzungseinstieg werden Buspfad und Isolationsmarker geprüft. Die eigene Probe-Extension prüft den Marker ebenfalls.

Die Quellen folgen dem vorhandenen Muster der wegwerfbaren GJS-Experimente. Sie werden nicht in die TypeScript-Produktquellen oder das Produkt-ZIP aufgenommen. Der Runner verwendet die unveränderten [M0-Isolationshelfer](../m0/run.py) und den synthetischen [M2-Fenster-Client](../m2-native-dynamics/window.js). Er verändert keine bestehende Gastinstallation der Extension.

Die Probe verschiebt keine Fenster, erzeugt oder entfernt keine Workspaces und startet keine Anwendungen außer ihren vier eigenen synthetischen Testfenstern. Ihr Beobachter prüft, dass Fensteridentitäten, Workspace-Zugehörigkeiten, native Workspace-Referenzen und aktive Position erhalten bleiben.

## Einbindung

[overviewContent.js](extension/overviewContent.js) enthält die eigene St-Inhaltskomponente und den eng begrenzten GNOME-51-Adapter:

- Die beiden App-Komponenten-Referenzen in Steuerung und Layout zeigen auf dieselbe neue Komponente.
- Der ursprüngliche App-Actor bleibt erhalten und wird bei nativer App-Auswahl innerhalb der Inhaltskomponente angezeigt.
- Die vorhandene Fokusgruppenregistrierung bleibt als Objekt erhalten; Name und Icon werden passend zum Inhalt gesetzt und beim Rückbau zurückgegeben. Die Testansicht besitzt ihre Tab-/Pfeiltastensteuerung selbst.
- Zwei Methoden werden nur an den betroffenen Instanzen angepasst: Berechnung der Workspace-Fläche in Stufe zwei und Vorbereitung der nativen Workspace-Vorschau. Es gibt keine Änderung eines globalen Prototyps oder Gestenerkenners.
- Die native Workspace-Darstellung wird mit ihrem eigenen Hide-Lifecycle geparkt. Dadurch werden ihre Vorschauen abgebaut und ihr Tracker deaktiviert. Beim Rückweg wird sie mit ihrem eigenen Prepare-Lifecycle erneut aufgebaut. Dieser zusätzliche Aufbau ist ein später zu messender Kostenpunkt.
- Zwei eigene Signale beobachten Stufenfortschritt und Mapping. Beim Deaktivieren werden sie getrennt, ursprüngliche Methoden inklusive geerbter Struktur und Actor-Reihenfolge wiederhergestellt und die eigene UI zerstört.

Die native Animationssteuerung unterdrückt Animationen bei Software-Rendering. Der Beobachter setzt deshalb ausschließlich in der privaten Testshell `global.force_animations`, prüft die tatsächliche Einstellung und stellt den ursprünglichen Wert anschließend wieder her. Das liefert einen funktionalen Übergangstest, keine Hardware- oder Performanceaussage.

## Ausführen

Lokale Sicherheits- und GJS-Parserprüfungen, ohne eine Shell zu starten:

```bash
npm run test:m3-overview
```

Die Tests sind auch in `npm run check` enthalten. Für den realen Versuch die Verzeichnisse `experiments/m0`, `experiments/m2-native-dynamics` und `experiments/m3-overview` mit derselben relativen Struktur in die Test-VM kopieren. Anschließend ausschließlich dort:

```bash
python3 experiments/m3-overview/run.py --output normal.json
python3 experiments/m3-overview/run.py --inject-failure --output failure.json
```

Der Normallauf verwendet echte virtuelle Tastaturereignisse für Super, Super+A, Tab, Pfeiltasten, Suche, Escape und Ctrl+Alt+Tab. Beim Umschalter wird die Zielzeile programmatisch ausgewählt; das Öffnen und der Fokuswechsel bei Loslassen der Modifikatortasten verwenden den nativen Popup-Weg. Gestenfortschritt und -abschluss werden zusätzlich über die nativen Übersichtseinstiegspunkte eingespeist. Das ersetzt keine echte Drei-Finger-Geste auf Hardware.

Der Fehlstartlauf wirft gezielt `M3_INJECTED_FAILURE_AFTER_REFERENCES`, nachdem Actor, Referenzen, Fokusbezeichnung und Methoden geändert wurden. Erwartet werden GNOMEs ERROR-Status, die vollständige Rückgabe der ursprünglichen UI und ein weiterhin funktionierendes natives App-Raster. Ein fehlgeschlagener Schritt, ein neuer unerwarteter Shell-Fehler, fehlende Ergebnisse oder ein unerwartet beendeter Prozess liefern einen Fehlerstatus.

## Diagnostik und Nachweise

Vor dem ersten Eingriff hält der Beobachter an, bis der Runner die bereits aufgetretenen Shell-Diagnosen erfasst hat. Diese stehen vollständig in `preExperimentShellDiagnostics`. In der privaten Sitzung ohne Dienstaktivierung meldet GNOME einen fehlenden CalendarServer bereits beim Start. Später neu auftretende Meldungen werden damit nicht pauschal akzeptiert: Sie stehen in `unexpectedShellErrors` und lassen den Lauf scheitern. Im Fehlstartlauf wird ausschließlich die erwartete Fehlermeldung der Ziel-Extension zugelassen.

Die JSON-Berichte enthalten tatsächliche Versionen, Exitstatus, wirksame Animationseinstellung, einzelne Prüfungen und Quellhashes. Ergebnis- und Umgebungsgrenzen stehen im [Machbarkeitsbericht](../../docs/m3-overview-feasibility.md). Der Versuch prüft noch keine echte Stapeldarstellung, Live-Vorschauen, Drag-and-drop, Walzen, mehrere Monitore, Skalierungswechsel, Sperrbildschirm oder Leistung auf Zielhardware.

Nachweis vom 2026-11-30: [Normallauf](../../docs/m3-overview-results.json) mit 49/49 und [Fehlstartlauf](../../docs/m3-overview-failure-results.json) mit 6/6 bestandenen Prüfungen auf GNOME 51.0 innerhalb der dedizierten KVM-VM. Beide Läufe gehören zu denselben über Quellhashes identifizierten Probequellen.
