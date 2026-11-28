import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// Disposable experiment: drives the packaged Workspace Extender with real shortcut
// events (virtual keyboard, evdev codes) and checks the native workspace layout.
// It never removes workspaces or closes windows itself.
const PRODUCT = 'workspace-extender@local.invalid';
const KEY = {LEFTCTRL: 29, LEFTSHIFT: 42, LEFTALT: 56, UP: 103, LEFT: 105, RIGHT: 106, DOWN: 108, LEFTMETA: 125};
const COMBOS = {
    right: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.RIGHT],
    left: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.LEFT],
    up: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.UP],
    down: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.DOWN],
    moveRight: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.RIGHT],
    moveLeft: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.LEFT],
    newColumnRight: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.RIGHT],
};

export default class IntegrationProbe extends Extension {
    enable() {
        const runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M2 integration probe requires its isolated runner');
        const [exists, bytes] = GLib.file_get_contents(`${runtime}/m0-owner`);
        if (!exists || new TextDecoder().decode(bytes) !== token)
            throw new Error('Isolation marker does not match');
        this._pending = new Map();
        this._cancelled = false;
        this._report = {shell: Config.PACKAGE_VERSION, steps: [], checks: []};
        this._run(token).then(() => this._finish(runtime, true), error => {
            this._report.error = `${error}\n${error?.stack ?? ''}`;
            this._finish(runtime, false);
        });
    }

    _check(condition, name, detail = undefined) {
        this._report.checks.push({name, passed: Boolean(condition), ...detail === undefined ? {} : {detail}});
        if (!condition)
            throw new Error(name);
    }

    _wait(milliseconds) {
        return new Promise((resolve, reject) => {
            if (this._cancelled) {
                reject(new Error('Probe disabled'));
                return;
            }
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
                this._pending.delete(id);
                resolve();
                return GLib.SOURCE_REMOVE;
            });
            this._pending.set(id, reject);
        });
    }

    async _until(predicate, name, timeoutMs = 8000) {
        const deadline = GLib.get_monotonic_time() + timeoutMs * 1000;
        while (!predicate()) {
            if (GLib.get_monotonic_time() > deadline)
                throw new Error(`Timed out: ${name}`);
            await this._wait(20);
        }
    }

    async _press(name) {
        for (const key of COMBOS[name]) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.PRESSED);
            await this._wait(40);
        }
        for (const key of [...COMBOS[name]].reverse()) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.RELEASED);
            await this._wait(40);
        }
        await this._wait(500);
    }

    _layout() {
        const manager = global.workspace_manager;
        const active = manager.get_active_workspace();
        return Array.from({length: manager.n_workspaces}, (_, index) => {
            const workspace = manager.get_workspace_by_index(index);
            const names = workspace.list_windows().filter(w => this._names.has(w)).map(w => this._names.get(w)).sort();
            return `${names.join('') || '_'}${workspace === active ? '*' : ''}`;
        }).join('|');
    }

    // Press a shortcut and require the resulting native layout ("*" marks the active workspace).
    async _step(combo, expected) {
        await this._press(combo);
        const layout = this._layout();
        this._report.steps.push({combo, expected, layout});
        this._check(layout === expected, `${combo} -> ${expected}`, layout);
    }

    // M2.7: a failed first enable() leaves nothing behind. GNOME keeps the extension
    // in ERROR for the session; whether its own reload recovers it is recorded.
    async _failureScenario() {
        // GNOME's own handler is back: up does nothing natively (ours would stack).
        await this._step('up', 'ABCD*|_');
        await this._step('right', 'ABCD|_*');
        await this._step('left', 'ABCD*|_');

        Main.extensionManager.disableExtension(PRODUCT);
        Main.extensionManager.enableExtension(PRODUCT);
        await this._wait(1000);
        this._report.stateAfterDisableEnable = this._productState();
        const manager = Main.extensionManager;
        this._report.reloadAvailable = typeof manager.reloadExtension === 'function';
        if (this._report.reloadAvailable) {
            try {
                await manager.reloadExtension(manager.lookup(PRODUCT));
            } catch (error) {
                this._report.reloadError = String(error);
            }
            await this._wait(1000);
        }
        this._report.stateAfterReload = this._productState();
        if (this._report.stateAfterReload === ExtensionState.ACTIVE) {
            await this._step('up', 'ABCD|_*');
            await this._step('down', 'ABCD*|_');
        }
        this._check(this._layout() === 'ABCD*|_', 'failed start changed no workspace', this._layout());
    }

    // M2.7: repeated cycles leave no stale handlers that would still act while disabled.
    async _cycleScenario(windows) {
        windows.get('B').activate(global.get_current_time());
        await this._wait(300);
        await this._step('moveRight', 'ACD|B*|_');
        for (let cycle = 0; cycle < 3; cycle++) {
            Main.extensionManager.disableExtension(PRODUCT);
            await this._until(() => this._productState() === ExtensionState.INACTIVE, `cycle ${cycle} disabled`);
            await this._reenable();
        }
        await this._step('left', 'ACD*|B|_');
        await this._step('right', 'ACD|B*|_');
        // While disabled, a native reorder must stay: a leaked handler would restore the column order.
        Main.extensionManager.disableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.INACTIVE, 'disabled for stale-handler check');
        global.workspace_manager.reorder_workspace(windows.get('B').get_workspace(), 0);
        await this._wait(800);
        const reordered = this._layout();
        this._report.layoutAfterNativeReorderWhileDisabled = reordered;
        this._check(reordered === 'B*|ACD|_', 'no stale handler acts while disabled', reordered);
        // Re-enabling restores the session's stacks and their order.
        await this._reenable();
        const restored = this._layout();
        this._check(restored === 'ACD|B*|_', 're-enable restores stack order', restored);
        await this._step('left', 'ACD*|B|_');

        // E1: Super+Ctrl+Shift+Right puts the focused window into a new stack directly right.
        windows.get('A').activate(global.get_current_time());
        await this._wait(300);
        // D is A's transient dialog; Mutter moves it together with A.
        await this._step('newColumnRight', 'C|AD*|B|_');
        await this._step('left', 'C*|AD|B|_');
        await this._step('right', 'C|AD*|B|_');
        await this._step('right', 'C|AD|B*|_');
        await this._step('right', 'C|AD|B|_*');
    }

    async _reenable() {
        Main.extensionManager.enableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.ACTIVE, 'product re-enabled');
        await this._wait(300);
    }

    _productState() {
        return Main.extensionManager.lookup(PRODUCT)?.state;
    }

    async _run(token) {
        const failureMode = GLib.getenv('WORKSPACE_EXTENDER_M2_MODE') === 'failure';
        this._report.mode = failureMode ? 'failure' : 'normal';
        const expectedState = failureMode ? ExtensionState.ERROR : ExtensionState.ACTIVE;
        await this._until(() => this._productState() === expectedState, 'product extension started');
        this._check(true, failureMode ? 'first enable failed (ERROR)' : 'product extension active');
        let windows;
        await this._until(() => {
            windows = new Map(global.get_window_actors().map(actor => actor.meta_window)
                .filter(window => window.get_title()?.startsWith(`${token}:`))
                .map(window => [window.get_title().slice(token.length + 1), window]));
            return ['A', 'B', 'C', 'D'].every(name => windows.has(name));
        }, 'probe windows mapped');
        this._names = new Map([...windows].map(([name, window]) => [window, name]));
        Main.overview.hide();
        await this._until(() => !Main.overview.visible && Main.modalCount === 0, 'no modal overlay');
        const seat = global.stage.context.get_backend().get_default_seat();
        this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        await this._wait(500);
        const start = this._layout();
        this._report.start = start;
        this._check(start === 'ABCD*|_', 'start: one column plus GNOME end workspace', start);
        if (failureMode) {
            await this._failureScenario();
            return;
        }

        // Navigation into the new-column slot creates nothing; back again.
        await this._step('right', 'ABCD|_*');
        await this._step('left', 'ABCD*|_');
        // Moving a window right from the last column turns the slot into a new column.
        windows.get('B').activate(global.get_current_time());
        await this._wait(300);
        await this._step('moveRight', 'ACD|B*|_');
        // Up on top of an occupied top workspace (stacks with gravity): created just in time in column 2.
        // GNOME keeps only one empty workspace at the end, so it replaces the slot while active.
        await this._step('up', 'ACD|B|_*');
        // Leaving it: it stays as GNOME's end workspace and is the new-column slot again.
        await this._step('down', 'ACD|B*|_');
        await this._step('right', 'ACD|B|_*');
        await this._step('left', 'ACD|B*|_');
        await this._step('left', 'ACD*|B|_');
        // Up in column 1 creates the new workspace at the column position, not at the end.
        await this._step('up', 'ACD|_*|B|_');
        // Right from the new empty workspace goes to column 2 (last position B); the empty one goes.
        await this._step('right', 'ACD|B*|_');

        // Disable: GNOME's original behaviour returns; nothing is removed or moved.
        await this._step('left', 'ACD*|B|_');
        Main.extensionManager.disableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.INACTIVE, 'product disabled');
        this._check(this._layout() === 'ACD*|B|_', 'disable keeps workspaces and windows', this._layout());
        await this._step('up', 'ACD*|B|_');
        await this._step('right', 'ACD|B*|_');
        await this._step('left', 'ACD*|B|_');

        // Re-enable within the same session: the two stacks are kept (M2.7), so up
        // grows stack 1 instead of treating both workspaces as one stack.
        await this._reenable();
        await this._step('up', 'ACD|_*|B|_');
        await this._step('down', 'ACD*|B|_');
        await this._step('right', 'ACD|B*|_');

        // Changes while disabled are reconciled: GNOME's own move empties stack 2,
        // GNOME removes it, and after re-enabling only one stack is left.
        Main.extensionManager.disableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.INACTIVE, 'product disabled again');
        windows.get('B').activate(global.get_current_time());
        await this._wait(300);
        await this._step('moveLeft', 'ABCD*|_');
        await this._reenable();
        await this._step('right', 'ABCD|_*');
        await this._step('left', 'ABCD*|_');
        // GNOME keeps one empty workspace at the end: the new one on top replaces the slot while active.
        await this._step('up', 'ABCD|_*');
        await this._step('down', 'ABCD*|_');

        // Settings: cyclic edges via GSettings, applied live.
        const settings = new Gio.Settings({
            settings_schema: Gio.SettingsSchemaSource.new_from_directory(
                `${Main.extensionManager.lookup(PRODUCT).path}/schemas`, Gio.SettingsSchemaSource.get_default(), false)
                .lookup('org.gnome.shell.extensions.workspace-extender', false),
        });
        settings.set_string('edge-mode', 'cycle');
        await this._wait(300);
        await this._step('left', 'ABCD|_*');
        settings.reset('edge-mode');
        await this._wait(300);
        await this._step('left', 'ABCD*|_');
        await this._cycleScenario(windows);

        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'all probe windows still exist');
    }

    _cleanup() {
        this._cancelled = true;
        for (const [id, reject] of this._pending ?? []) {
            GLib.source_remove(id);
            reject(new Error('Probe disabled'));
        }
        this._pending?.clear();
        this._keyboard?.run_dispose();
        this._keyboard = null;
    }

    _finish(runtime, passed) {
        this._cleanup();
        this._report.passed = passed;
        this._report.productState = this._productState();
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        this._cleanup();
    }
}
