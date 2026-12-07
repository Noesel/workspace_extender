import type Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {WorkspaceBinding, type BindingState} from './gnome/workspaceBinding.js';
import {WorkspaceKeybindings} from './gnome/keybindings.js';
import {PanelIndicator} from './gnome/panelIndicator.js';
import {OverviewIntegration} from './gnome/overviewIntegration.js';
import type {EdgeMode, HorizontalMode} from './workspaceModel.js';

// Column layout kept between disable() and enable() within one Shell process,
// for example across the screen lock (M2.7). Memory only, ends with the session.
let sessionState: BindingState | null = null;

/**
 * Two-dimensional workspaces (M2). Owns the GNOME binding, the shortcut takeover
 * and the settings connection; all of them are released in disable().
 */
export default class WorkspaceExtender extends Extension {
    #settings: Gio.Settings | null = null;
    #settingsId: number | null = null;
    #binding: WorkspaceBinding | null = null;
    #keybindings: WorkspaceKeybindings | null = null;
    #indicator: PanelIndicator | null = null;
    #overview: OverviewIntegration | null = null;

    /**
     * The active GNOME binding, or null while disabled. Read by the isolated VM
     * integration probe to drive ID-based actions until the stack map (M3 P5)
     * uses them; not a stable interface for other extensions.
     */
    get binding(): WorkspaceBinding | null {
        return this.#binding;
    }

    /** The overview integration, or null while disabled or unavailable; for the same probe. */
    get overview(): OverviewIntegration | null {
        return this.#overview;
    }

    override enable(): void {
        // GNOME does not call disable() after a failed enable() (M1 finding),
        // so a partial start cleans up itself.
        try {
            const settings = this.getSettings();
            this.#settings = settings;
            const binding = new WorkspaceBinding(global.workspace_manager, sessionState);
            this.#binding = binding;
            this.#applySettings();
            this.#settingsId = settings.connect('changed', () => this.#applySettings());
            // Optional UI (decision 0006): if GNOME's panel differs, keep the core without it.
            try {
                this.#indicator = new PanelIndicator(binding);
            } catch (error) {
                logError(error as object, 'Workspace Extender: panel indicator not available');
            }
            try {
                this.#overview = new OverviewIntegration(binding);
            } catch (error) {
                logError(error as object, 'Workspace Extender: stack map not available');
            }
            const keybindings = new WorkspaceKeybindings();
            this.#keybindings = keybindings;
            keybindings.enable((direction, window, time) => binding.navigate(direction, window, time));
            keybindings.addOwn('move-to-new-column-right', settings,
                (window, time) => binding.moveToNewColumnRight(window, time));
            keybindings.addOwn('move-to-new-column-left', settings,
                (window, time) => binding.moveToNewColumnLeft(window, time));
            keybindings.addOwn('move-to-new-workspace-top', settings,
                (window, time) => binding.moveToNewTop(window, time));
            keybindings.addOwn('move-column-left', settings, () => binding.moveActiveColumn('left'), false);
            keybindings.addOwn('move-column-right', settings, () => binding.moveActiveColumn('right'), false);
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    override disable(): void {
        // Native workspaces and all windows stay untouched.
        this.#overview?.destroy();
        this.#overview = null;
        this.#indicator?.destroy();
        this.#indicator = null;
        this.#keybindings?.disable();
        this.#keybindings = null;
        if (this.#settings && this.#settingsId !== null)
            this.#settings.disconnect(this.#settingsId);
        this.#settingsId = null;
        this.#settings = null;
        if (this.#binding)
            sessionState = this.#binding.exportState();
        this.#binding?.destroy();
        this.#binding = null;
    }

    #applySettings(): void {
        if (!this.#settings || !this.#binding)
            return;
        try {
            this.#binding.configureNavigation({
                horizontalMode: this.#settings.get_string('horizontal-mode') as HorizontalMode,
                edgeMode: this.#settings.get_string('edge-mode') as EdgeMode,
            });
        } catch (error) {
            logError(error as object, 'Workspace Extender: invalid navigation settings ignored');
        }
    }
}
