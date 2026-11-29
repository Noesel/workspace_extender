# Dynamische GNOME-Workspaces

Geplant ist eine GNOME-Extension für horizontale Arbeitsbereiche mit unabhängig langen vertikalen Workspace-Spalten. Ziele und offene Produktentscheidungen stehen in der [Projektvision](PROJECT_VISION.md), die Work Packages im [Implementierungsplan](IMPLEMENTATION_PLAN.md).

## Aktueller Stand

M0 ist abgeschlossen. Der [isolierte PoC](experiments/m0/README.md) hat native Workspace-Operationen auf einer echten GNOME-51.1-Headless-Wayland-Sitzung nachgewiesen. Die [M1-Development-Baseline](docs/decisions/0001-m1-development-baseline.md) verwendet nach ausdrücklicher Entscheidung TypeScript mit strengem Type-Checking und erzeugt JavaScript-ES-Module für GJS.

Auf dem Feature-Branch `2-feature/m2-workspace-model` ist M2 umgesetzt und am 2026-11-29 abgenommen ([M2-Abnahme](docs/m2-acceptance.md)): Stapel mit unabhängig vielen Workspaces, bedient über GNOMEs eigene Workspace-Kürzel und eigene Kürzel ([GNOME-Anbindung](docs/m2-gnome-binding.md)). Er ist noch nicht auf `development`. Lokales Type-Checking, Tests, Build und Paketprüfung sind eingerichtet. GNOME 51 unter Wayland ist das initiale Testziel; lokale Prüfungen und die separate VM-Acceptance (Fedora 45, GNOME Shell 51.0, Wayland) sind für den M1-Stand nachgewiesen ([M1-Acceptance](docs/m1-acceptance.md)). Eine produktive Kompatibilitätsfreigabe folgt daraus nicht.

## Lokal entwickeln und prüfen

Benötigt werden Node.js ab 22.18, npm, Python 3 mit Standardbibliothek, GJS und das Packaging-Tool `gnome-extensions`. Erprobt wurden Node.js 22.23.1, npm 10.9.8, Python 3.15.2 und GJS 1.90.1 auf Fedora 45. Die festgeschriebenen npm-Pakete sind ausschließlich Entwicklungsabhängigkeiten.

```sh
npm ci --ignore-scripts
npm run check
```

`check` führt strenges Type-Checking, die Paket- und Launcher-Tests, die Modelltests, den Build und die Paketprüfung aus. Dafür wird keine laufende GNOME-Sitzung benötigt. Es werden keine Workspaces oder Desktop-Einstellungen verändert und keine Extension installiert.

Weitere Befehle:

| Befehl | Wirkung |
| --- | --- |
| `npm run typecheck` | TypeScript einschließlich importierter Typdefinitionen ohne Ausgabe prüfen |
| `npm run build` | Quellen aus `src/` nach `dist/` übersetzen |
| `npm test` | Paket- und Fehlerpfadtests ohne Shell ausführen |
| `npm run test:m0` | vorhandene Isolations-/Launcher-Tests des M0-PoC ausführen |
| `npm run test:model` | GNOME-unabhängige Modelltests ausführen |
| `npm run package` | frisch bauen und das GNOME-ZIP erzeugen sowie prüfen |
| `npm run check:package` | vorhandenes ZIP einschließlich GJS-Syntax erneut prüfen |

Das erzeugte Artefakt heißt `build/workspace-extender@local.invalid.shell-extension.zip`. Es enthält `metadata.json`, die kompilierten Module und die GSettings-Schema-Quelle; `gnome-extensions install` kompiliert das Schema. `workspace-extender@local.invalid` ist eine technische Entwicklungskennung; öffentliche Identität und Projektlizenz bleiben offen. Das npm-Projekt ist entsprechend als privat und `UNLICENSED` markiert.

Die [Test- und Installationsanleitung](docs/testing.md) beschreibt das erprobte Deployment ausschließlich in der separaten Test-VM. Den M0-PoC nicht manuell im aktiven Desktop installieren.

## Einstieg

- [Mitwirkung und Entwicklungsworkflow](CONTRIBUTING.md)
- [M0-Machbarkeitsbericht](docs/m0-feasibility.md) und [Versuchsprogramm mit Testbefehlen](experiments/m0/README.md)
- [Angenommene Technologie und lokale Architektur für M1](docs/decisions/0001-m1-development-baseline.md)
- [Teststrategie, VM-Vorbereitung und Prüfstand](docs/testing.md)

Die [M0-Ergebnisse](docs/m0-feasibility.md) bleiben von der M1-Acceptance getrennt. Workspace-Kern, optionale zweiachsige Drei-Finger-Gesten, Anwendungszuordnung, Session-Wiederherstellung, CI-Anbieter und öffentliche Veröffentlichung gehören zu ihren späteren Milestones.
