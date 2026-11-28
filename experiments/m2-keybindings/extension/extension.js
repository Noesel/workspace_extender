import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// Disposable experiment: can GNOME 51's workspace shortcuts be taken over and
// handed back with setCustomKeybindingHandler()? Keys come from a virtual keyboard.
const ACTIONS = ['left', 'right', 'up', 'down'].flatMap(direction => [
    `switch-to-workspace-${direction}`, `move-to-workspace-${direction}`]);
// Linux evdev key codes (linux/input-event-codes.h), sent like a hardware keyboard.
const KEY = {ESC: 1, LEFTCTRL: 29, LEFTSHIFT: 42, LEFTALT: 56, UP: 103, PAGEDOWN: 109, DOWN: 108, RIGHT: 106, LEFTMETA: 125};
const COMBOS = {
    ctrlAltRight: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.RIGHT],
    superPageDown: [KEY.LEFTMETA, KEY.PAGEDOWN],
    superAltRight: [KEY.LEFTMETA, KEY.LEFTALT, KEY.RIGHT],
    ctrlAltDown: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.DOWN],
    ctrlAltUp: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.UP],
    ctrlShiftAltRight: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.RIGHT],
    superShiftPageDown: [KEY.LEFTMETA, KEY.LEFTSHIFT, KEY.PAGEDOWN],
};

export default class KeybindingsProbe extends Extension {
    enable() {
        const runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M2 keybindings probe requires its isolated runner');
        const [exists, bytes] = GLib.file_get_contents(`${runtime}/m0-owner`);
        if (!exists || new TextDecoder().decode(bytes) !== token)
            throw new Error('Isolation marker does not match');
        this._pending = new Map();
        this._cancelled = false;
        this._calls = [];
        this._report = {shell: Config.PACKAGE_VERSION, facts: {}, observations: {}, checks: []};
        this._run(token).then(() => this._finish(runtime, true), error => {
            this._report.error = `${error}\n${error?.stack ?? ''}`;
            this._finish(runtime, false);
        });
    }

    _check(condition, name) {
        this._report.checks.push({name, passed: Boolean(condition)});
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
        // Separate main-loop iterations between key events, like a real keyboard.
        const keys = COMBOS[name];
        for (const key of keys) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.PRESSED);
            await this._wait(40);
        }
        for (const key of [...keys].reverse()) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.RELEASED);
            await this._wait(40);
        }
        await this._wait(300);
    }

    _activeIndex() {
        return global.workspace_manager.get_active_workspace_index();
    }

    async _home() {
        global.workspace_manager.get_workspace_by_index(0).activate(global.get_current_time());
        await this._until(() => this._activeIndex() === 0, 'back on workspace 0');
        this._window.activate(global.get_current_time());
        await this._wait(200);
    }

    _takeOver() {
        for (const action of ACTIONS) {
            Main.wm.setCustomKeybindingHandler(action, Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
                (...args) => {
                    // Record the real argument shape instead of assuming it.
                    const binding = args.find(arg => typeof arg?.get_name === 'function');
                    this._report.facts.handlerArguments ??= args.map(arg => arg?.constructor?.name ?? typeof arg);
                    this._calls.push({action, binding: binding?.get_name() ?? 'unknown',
                        window: args.some(arg => typeof arg?.get_workspace === 'function'),
                        overview: Main.overview.visible});
                });
        }
    }

    // GNOME has no getter for the previous handler; the shell's own handler is private.
    _handBack() {
        const original = Main.wm._showWorkspaceSwitcher.bind(Main.wm);
        for (const action of ACTIONS)
            Main.wm.setCustomKeybindingHandler(action, Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, original);
    }

    // Presses a combo and reports what happened: custom calls and native switching.
    async _observe(combo) {
        const callsBefore = this._calls.length;
        const before = this._activeIndex();
        await this._press(combo);
        const result = {from: before, to: this._activeIndex(),
            customCalls: this._calls.slice(callsBefore).map(call => `${call.binding}${call.window ? '+window' : ''}`)};
        if (result.to !== before)
            await this._home();
        return result;
    }

    async _run(token) {
        const facts = this._report.facts;
        facts.setCustomKeybindingHandler = typeof Main.wm.setCustomKeybindingHandler;
        facts.setCustomKeybindingHandlerArity = Main.wm.setCustomKeybindingHandler?.length;
        facts.showWorkspaceSwitcher = typeof Main.wm._showWorkspaceSwitcher;
        facts.actionModes = {NORMAL: Shell.ActionMode.NORMAL, OVERVIEW: Shell.ActionMode.OVERVIEW};
        this._check(facts.setCustomKeybindingHandler === 'function', 'setCustomKeybindingHandler exists');
        this._check(facts.showWorkspaceSwitcher === 'function', 'shell workspace switcher handler exists');

        await this._until(() => {
            this._window = global.get_window_actors().map(actor => actor.meta_window)
                .find(window => window.get_title() === `${token}:A`);
            return Boolean(this._window);
        }, 'probe window mapped');
        await this._until(() => global.workspace_manager.n_workspaces >= 2, 'spare workspace present');
        // Clutter.get_default_backend() no longer exists in GNOME 51; try the current access paths.
        const seat = [
            () => global.stage.context.get_backend().get_default_seat(),
            () => global.backend.get_default_seat(),
        ].map(get => {
            try {
                return get();
            } catch {
                return null;
            }
        }).find(Boolean);
        facts.seatAccess = seat ? 'found' : 'missing';
        this._check(seat, 'default seat available');
        this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        await this._wait(500);
        await this._home();
        // GNOME opens the overview at startup; overview and dialogs are modal and
        // block normal-mode shortcuts. The welcome dialog is suppressed by the runner.
        facts.modalCountAtStart = Main.modalCount;
        facts.overviewAtStart = Main.overview.visible;
        Main.overview.hide();
        await this._until(() => !Main.overview.visible, 'startup overview hidden', 5000);
        await this._wait(300);
        facts.modalCountBeforeKeys = Main.modalCount;
        await this._home();
        facts.focusWindowIsA = global.display.focus_window === this._window;
        const obs = this._report.observations;

        obs.nativeBefore = {ctrlAltRight: await this._observe('ctrlAltRight'),
            superPageDown: await this._observe('superPageDown')};

        this._takeOver();
        obs.takenOver = {};
        for (const combo of Object.keys(COMBOS).filter(Boolean))
            obs.takenOver[combo] = await this._observe(combo);

        Main.overview.show();
        await this._until(() => Main.overview.visible, 'overview shown');
        await this._wait(300);
        obs.takenOverInOverview = {ctrlAltRight: await this._observe('ctrlAltRight')};
        Main.overview.hide();
        await this._until(() => !Main.overview.visible, 'overview hidden');
        await this._home();

        this._handBack();
        obs.handedBack = {ctrlAltRight: await this._observe('ctrlAltRight'),
            superPageDown: await this._observe('superPageDown')};
        Main.overview.show();
        await this._until(() => Main.overview.visible, 'overview shown again');
        await this._wait(300);
        obs.handedBackInOverview = {ctrlAltRight: await this._observe('ctrlAltRight')};
        Main.overview.hide();
        await this._until(() => !Main.overview.visible, 'overview hidden again');
        await this._home();

        obs.cycles = [];
        for (let cycle = 0; cycle < 3; cycle++) {
            this._takeOver();
            const taken = await this._observe('ctrlAltRight');
            this._handBack();
            const back = await this._observe('ctrlAltRight');
            obs.cycles.push({taken, back});
        }
        this._check(this._window && global.get_window_actors().some(actor => actor.meta_window === this._window),
            'probe window still exists');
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
        try {
            this._handBack();
        } catch (error) {
            this._report.handBackError = String(error);
        }
        this._cleanup();
        this._report.passed = passed;
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        this._cleanup();
    }
}
