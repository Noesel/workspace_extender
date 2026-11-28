// Takes over GNOME's own workspace shortcuts while the extension is enabled
// (decision 0003, verified on GNOME 51). The user's key assignments are not
// changed; only what the actions do. Shell-internal API, kept in this one place.
import type Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import type {Direction} from '../workspaceModel.js';

export type NavigationHandler = (direction: Direction, window: Meta.Window | null, time: number) => void;
export type WindowHandler = (window: Meta.Window | null, time: number) => void;

const DIRECTIONS: readonly Direction[] = ['left', 'right', 'up', 'down'];
const MODES = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;

// GNOME offers no getter for the previous handler; its own one is a private method.
interface ShellWorkspaceSwitcher {
    _showWorkspaceSwitcher: Meta.KeyHandlerFunc;
}

export class WorkspaceKeybindings {
    #active = false;
    #own: string[] = [];

    /**
     * Register an extension-owned shortcut whose keys come from the extension's GSettings.
     * Per-window shortcuts receive the focused window and only fire when there is one.
     */
    addOwn(name: string, settings: Gio.Settings, handler: WindowHandler, perWindow = true): void {
        Main.wm.addKeybinding(name, settings,
            perWindow ? Meta.KeyBindingFlags.PER_WINDOW : Meta.KeyBindingFlags.NONE, MODES,
            (_display, window, event) => {
                try {
                    handler(window ?? null, event.get_time());
                } catch (error) {
                    logError(error as object, `Workspace Extender: ${name} failed`);
                }
            });
        this.#own.push(name);
    }

    enable(handler: NavigationHandler): void {
        for (const direction of DIRECTIONS) {
            Main.wm.setCustomKeybindingHandler(`switch-to-workspace-${direction}`, MODES,
                (_display, _window, event) => this.#call(handler, direction, null, event));
            Main.wm.setCustomKeybindingHandler(`move-to-workspace-${direction}`, MODES,
                (_display, window, event) => this.#call(handler, direction, window ?? null, event));
        }
        this.#active = true;
    }

    /** Hand GNOME's original behaviour back. Safe to call repeatedly. */
    disable(): void {
        for (const name of this.#own)
            Main.wm.removeKeybinding(name);
        this.#own = [];
        if (!this.#active)
            return;
        const wm = Main.wm as unknown as ShellWorkspaceSwitcher;
        const original = wm._showWorkspaceSwitcher.bind(Main.wm);
        for (const direction of DIRECTIONS) {
            for (const action of ['switch-to-workspace', 'move-to-workspace'])
                Main.wm.setCustomKeybindingHandler(`${action}-${direction}`, MODES, original);
        }
        this.#active = false;
    }

    #call(handler: NavigationHandler, direction: Direction, window: Meta.Window | null,
        event: {get_time(): number}): void {
        try {
            handler(direction, window, event.get_time());
        } catch (error) {
            logError(error as object, 'Workspace Extender: navigation failed');
        }
    }
}
