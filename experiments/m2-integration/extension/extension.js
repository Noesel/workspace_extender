import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// Disposable experiment: drives the packaged Workspace Extender with real shortcut
// events (virtual keyboard, evdev codes) and checks the native workspace layout.
// It never removes workspaces or closes windows itself.
const PRODUCT = 'workspace-extender@local.invalid';
const INDICATOR = 'workspace-extender-indicator';
const KEY = {ESC: 1, TAB: 15, ENTER: 28, A: 30, Z: 44, SPACE: 57, LEFTCTRL: 29, LEFTSHIFT: 42, LEFTALT: 56, UP: 103,
    LEFT: 105, RIGHT: 106, DOWN: 108, LEFTMETA: 125};
// Probe modes that use the seven windows P..V; must match SEVEN_WINDOW_MODES in run.py.
const SEVEN_WINDOW_MODES = ['shape', 'stacks', 'map', 'reorder'];
// Mirrors the product's MAX_ICONS (stackMapView.ts): more apps show MAX - 1 icons and "+N".
const MAP_MAX_ICONS = 4;
// Mirror the product's MARKER_THICKNESS and EDGE_BAND (stackMapView.ts), in design pixels.
const MAP_MARKER_THICKNESS = 4;
const MAP_EDGE_BAND = 48;
const COMBOS = {
    right: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.RIGHT],
    left: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.LEFT],
    up: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.UP],
    down: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.DOWN],
    moveRight: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.RIGHT],
    moveLeft: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.LEFT],
    newColumnRight: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.RIGHT],
    // Product default of move-to-new-column-left (M3 Q8).
    newColumnLeft: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFT],
    moveUp: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.UP],
    moveColumnLeft: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTALT, KEY.LEFT],
    moveColumnRight: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTALT, KEY.RIGHT],
    newTop: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.UP],
    super: [KEY.LEFTMETA],
    superA: [KEY.LEFTMETA, KEY.A],
    superAltUp: [KEY.LEFTMETA, KEY.LEFTALT, KEY.UP],
    escape: [KEY.ESC],
    z: [KEY.Z],
    ctrlAltTab: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.TAB],
    space: [KEY.SPACE],
    enter: [KEY.ENTER],
    // Plain arrows (stack map keyboard navigation); left/right/up/down above are Ctrl+Alt.
    arrowLeft: [KEY.LEFT],
    arrowRight: [KEY.RIGHT],
    arrowUp: [KEY.UP],
    arrowDown: [KEY.DOWN],
    // Ctrl+Shift+arrow must not start a keyboard reorder (Q6).
    ctrlShiftDown: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.DOWN],
};
// Q8: product schema and default accelerator of the new-stack-left action.
const PRODUCT_SCHEMA = 'org.gnome.shell.extensions.workspace-extender';
const NEW_COLUMN_LEFT_KEY = 'move-to-new-column-left';
const NEW_COLUMN_LEFT_DEFAULT = '<Super><Control><Shift>Left';
// GNOME 51 schemas that hold keyboard shortcuts; scanned by name, plus every other
// installed schema (some may be missing in a minimal session, which is reported).
const KEYBINDING_SCHEMAS = ['org.gnome.desktop.wm.keybindings', 'org.gnome.mutter.keybindings',
    'org.gnome.mutter.wayland.keybindings', 'org.gnome.shell.keybindings', 'org.gnome.settings-daemon.plugins.media-keys'];
const MODIFIER_ALIASES = {primary: 'control', control: 'control', ctrl: 'control', ctl: 'control', shift: 'shift',
    alt: 'alt', mod1: 'alt', super: 'super', mod4: 'super', meta: 'meta', hyper: 'hyper'};

// Accelerator in a canonical form, so that different spellings of the same shortcut
// compare equal: modifier aliases folded (<Primary> = <Control> = <Ctrl>, <Mod4> =
// <Super>), modifiers in any order and case, key name case-insensitive (which can
// only over-report a clash, never hide one). Gtk's parser is not available in the Shell.
function canonicalAccelerator(accelerator) {
    const modifiers = new Set();
    let rest = accelerator.trim();
    for (let match = /^<([^>]+)>/.exec(rest); match; match = /^<([^>]+)>/.exec(rest)) {
        const name = match[1].trim().toLowerCase();
        modifiers.add(MODIFIER_ALIASES[name] ?? name);
        rest = rest.slice(match[0].length);
    }
    return `${[...modifiers].sort().map(name => `<${name}>`).join('')}${rest.trim().toLowerCase()}`;
}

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
        this._startedAt = GLib.get_monotonic_time();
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

    async _press(name, settle = 500, whileHeld = null) {
        for (const key of COMBOS[name]) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.PRESSED);
            await this._wait(40);
        }
        if (whileHeld)
            await whileHeld();
        for (const key of [...COMBOS[name]].reverse()) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.RELEASED);
            await this._wait(40);
        }
        await this._wait(settle);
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
        this._checkPanel('failed start leaves native dots', {ours: 0, nativeVisible: [true], columns: null});
        this._checkNativeOverview('failed start');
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
        this._checkPanel('no duplicate indicator after three cycles', {ours: 1, nativeVisible: [false], columns: '1/1', active: 1});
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

    async _focusAndStep(windows, name, combo, expected) {
        const window = windows.get(name);
        window.activate(global.get_current_time());
        await this._until(() => global.display.focus_window === window, `${name} focused`, 3000);
        // Freshly mapped windows may still take focus; require it to be stable.
        await this._wait(300);
        this._check(global.display.focus_window === window, `${name} still focused`,
            this._names.get(global.display.focus_window) ?? null);
        await this._step(combo, expected);
    }

    // The seven windows map one after another and GNOME focuses each new one. Wait
    // until focus has not changed for a second before the first activation; a fixed
    // pause was not enough (VM 2026-12-06: P or T took focus 300 ms after V's
    // activation in five runs in a row). The focus checks themselves stay as they are.
    async _focusSettled(timeoutMs = 10000) {
        const deadline = GLib.get_monotonic_time() + timeoutMs * 1000;
        let last = global.display.focus_window;
        let since = GLib.get_monotonic_time();
        while (GLib.get_monotonic_time() - since < 1000000) {
            if (GLib.get_monotonic_time() > deadline)
                throw new Error('Timed out: window focus settled');
            await this._wait(50);
            const now = global.display.focus_window;
            if (now !== last) {
                last = now;
                since = GLib.get_monotonic_time();
            }
        }
    }

    // Build stacks of four, two and one workspaces: P|S|R|Q* (base P), U|T, V.
    async _buildShape(windows) {
        await this._wait(1500);
        await this._focusSettled();
        await this._focusAndStep(windows, 'V', 'newColumnRight', 'PQRSTU|V*|_');
        await this._step('left', 'PQRSTU*|V|_');
        await this._focusAndStep(windows, 'U', 'newColumnRight', 'PQRST|U*|V|_');
        await this._step('left', 'PQRST*|U|V|_');
        await this._focusAndStep(windows, 'T', 'moveRight', 'PQRS|TU*|V|_');
        await this._focusAndStep(windows, 'T', 'moveUp', 'PQRS|U|T*|V|_');
        await this._step('left', 'PQRS*|U|T|V|_');
        await this._focusAndStep(windows, 'S', 'moveUp', 'PQR|S*|U|T|V|_');
        await this._step('down', 'PQR*|S|U|T|V|_');
        await this._focusAndStep(windows, 'R', 'moveUp', 'PQ|RS*|U|T|V|_');
        await this._focusAndStep(windows, 'R', 'moveUp', 'PQ|S|R*|U|T|V|_');
        await this._step('down', 'PQ|S*|R|U|T|V|_');
        await this._step('down', 'PQ*|S|R|U|T|V|_');
        await this._focusAndStep(windows, 'Q', 'moveUp', 'P|QS*|R|U|T|V|_');
        await this._focusAndStep(windows, 'Q', 'moveUp', 'P|S|QR*|U|T|V|_');
        await this._focusAndStep(windows, 'Q', 'moveUp', 'P|S|R|Q*|U|T|V|_');
        this._check(true, 'stacks of 4, 2 and 1 workspaces built');
    }

    // M2 completion criterion: three stacks with four, two and one workspaces, all
    // reachable and independently extendable; plus external changes and stack moves.
    async _shapeScenario(windows) {
        await this._buildShape(windows);

        // Every workspace is reachable.
        await this._step('down', 'P|S|R*|Q|U|T|V|_');
        await this._step('down', 'P|S*|R|Q|U|T|V|_');
        await this._step('down', 'P*|S|R|Q|U|T|V|_');
        await this._step('down', 'P*|S|R|Q|U|T|V|_');
        await this._step('right', 'P|S|R|Q|U|T*|V|_');
        await this._step('down', 'P|S|R|Q|U*|T|V|_');
        await this._step('right', 'P|S|R|Q|U|T|V*|_');
        await this._step('right', 'P|S|R|Q|U|T|V|_*');
        await this._step('left', 'P|S|R|Q|U|T|V*|_');
        await this._step('left', 'P|S|R|Q|U*|T|V|_');
        // Stack 2 grows independently; leaving the new empty top removes it again.
        await this._step('up', 'P|S|R|Q|U|T*|V|_');
        await this._step('up', 'P|S|R|Q|U|T|_*|V|_');
        await this._step('down', 'P|S|R|Q|U|T*|V|_');

        await this._step('down', 'P|S|R|Q|U*|T|V|_');
        // M2.2/E6: a workspace appended and placed by someone else joins the stack of
        // its native predecessor (here after Q, the top of stack 1).
        const manager = global.workspace_manager;
        const time = global.get_current_time();
        const external = manager.append_new_workspace(false, time);
        manager.reorder_workspace(external, 4);
        windows.get('T').change_workspace(external);
        await this._wait(800);
        const afterExternal = this._layout();
        this._check(afterExternal === 'P|S|R|Q|T|U*|V|_', 'external workspace placed after Q', afterExternal);
        external.activate(global.get_current_time());
        await this._wait(300);
        await this._step('down', 'P|S|R|Q*|T|U|V|_');
        await this._step('up', 'P|S|R|Q|T*|U|V|_');

        // M2.2: an external reorder while enabled is reconciled back to the stack order.
        manager.reorder_workspace(windows.get('V').get_workspace(), 0);
        await this._wait(800);
        const afterReorder = this._layout();
        this._check(afterReorder === 'P|S|R|Q|T*|U|V|_', 'external reorder reconciled', afterReorder);

        // M2.3: whole stacks move; they keep their workspaces and windows.
        await this._step('moveColumnRight', 'U|P|S|R|Q|T*|V|_');
        await this._step('moveColumnRight', 'U|V|P|S|R|Q|T*|_');
        await this._step('moveColumnRight', 'U|V|P|S|R|Q|T*|_');
        await this._step('moveColumnLeft', 'U|P|S|R|Q|T*|V|_');
        await this._step('left', 'U*|P|S|R|Q|T|V|_');

        // M2.6/Konkurrenz: the only window of a stack closes (the probe closes its own
        // test window). The emptied stack disappears after leaving; navigation stays valid.
        const closing = windows.get('U');
        closing.delete(global.get_current_time());
        await this._until(() => !global.get_window_actors().some(a => a.meta_window === closing), 'U closed');
        windows.delete('U');
        await this._wait(500);
        const afterClose = this._layout();
        this._check(afterClose === '_*|P|S|R|Q|T|V|_', 'active emptied workspace kept while active', afterClose);
        await this._step('right', 'P|S|R|Q|T*|V|_');
        await this._step('left', 'P|S|R|Q|T*|V|_');
        await this._step('right', 'P|S|R|Q|T|V*|_');
        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'all remaining probe windows still exist');
    }

    // M3 P3: what the Activities button shows. Dots per visible stack from the base,
    // number of fully opaque (active) dots and the accessible label.
    _panel() {
        const children = Main.panel.statusArea.activities.get_children();
        const ours = children.filter(child => child.name === INDICATOR);
        const indicator = ours[0];
        return {
            ours: ours.length,
            nativeVisible: children.filter(child => child.name !== INDICATOR).map(child => child.visible),
            columns: indicator ? indicator.get_children().map(column => column.get_n_children()).join('/') : null,
            active: indicator ? indicator.get_children().flatMap(column => column.get_children())
                .filter(dot => dot.opacity === 255).length : null,
            label: indicator?.accessible_name ?? null,
            // PanelMenu.ButtonBox lays out only its first child; a widget behind it is never drawn.
            first: children[0]?.name === INDICATOR,
            drawn: indicator ? indicator.has_allocation() && indicator.width > 0 && indicator.height > 0 : null,
        };
    }

    _checkPanel(name, expected) {
        const state = this._panel();
        const ok = Object.entries(expected).every(([key, value]) => JSON.stringify(state[key]) === JSON.stringify(value));
        this._check(ok, `panel: ${name}`, state);
    }

    // Visual evidence only (not a check): PNG of the top-left panel corner as base64.
    async _panelScreenshot(name) {
        const [x, y] = Main.panel.statusArea.activities.get_transformed_position();
        await this._screenshot(name, Math.floor(x) - 4, Math.floor(y), 160, Main.panel.height);
    }

    // Visual evidence only (not a check): PNG of a stage area as base64 in the report.
    async _screenshot(name, x, y, width, height) {
        try {
            const left = Math.max(0, Math.floor(x));
            const top = Math.max(0, Math.floor(y));
            const stream = Gio.MemoryOutputStream.new_resizable();
            await new Shell.Screenshot().screenshot_area(left, top,
                Math.max(1, Math.min(Math.ceil(width), global.stage.width - left)),
                Math.max(1, Math.min(Math.ceil(height), global.stage.height - top)), stream);
            stream.close(null);
            this._report.screenshots ??= {};
            this._report.screenshots[name] = GLib.base64_encode(stream.steal_as_bytes().toArray());
        } catch (error) {
            this._report.screenshotError = String(error);
        }
    }

    // ---- M3 P4: overview integration ----

    _controls() {
        return Main.overview._overview.controls;
    }

    _integration() {
        return Main.extensionManager.lookup(PRODUCT)?.stateObj?.overview ?? null;
    }

    // Native app display: while installed it sits inside the product's content widget.
    _appGrid() {
        const display = this._controls()._appDisplay;
        return display.constructor.name === 'StackMapContent' ? display._original : display;
    }

    _ov() {
        const controls = this._controls();
        const integration = this._integration();
        return {
            visible: Main.overview.visible,
            stage: controls._stateAdjustment.value,
            map: integration?.mapShown ?? false,
            apps: this._appGrid().mapped,
            checked: controls.dash.showAppsButton.checked,
            strip: controls._workspacesDisplay.visible,
            tracker: controls._workspacesDisplay._swipeTracker?.enabled ?? null,
            modal: Main.modalCount,
            search: controls._searchController.searchActive,
        };
    }

    async _settle(stage, name) {
        const adjustment = this._controls()._stateAdjustment;
        try {
            await this._until(() => !adjustment.get_transition('value') &&
                Math.abs(adjustment.value - stage) < 0.001 && (stage > 0) === Main.overview.visible, `${name}: stage ${stage}`);
        } catch (error) {
            throw new Error(`${error.message}; observed ${JSON.stringify(this._ov())}`);
        }
        await this._wait(250);
    }

    _checkOv(name, expected) {
        const state = this._ov();
        const ok = Object.entries(expected).every(([key, value]) => state[key] === value);
        this._report.steps.push({overview: name, state});
        this._check(ok, `overview: ${name}`, state);
    }

    async _closeOverview() {
        Main.overview.hide();
        await this._until(() => !Main.overview.visible && Main.modalCount === 0, 'overview closed');
        await this._wait(300);
    }

    // Map entry without double Super: window picker via Main.overview.show() (not a
    // key), then shift-overview-up (Super+Alt+Up). Whether a second Super shifts to
    // stage two is GNOME's own rule (overlay-key handler in overviewControls.js, 51.1):
    // with St animations enabled only while the opening transition runs; with
    // animations disabled only if the overview is visible and the second press comes
    // within Overview.ANIMATION_TIME of the first. In the --map run (animations off,
    // VM 2026-12-05) the probe's double press did not reach stage two; the cause was
    // not investigated further (probably timing under load). --overview covers that
    // entry with and without forced animations.
    async _openMap(name) {
        Main.overview.show();
        await this._settle(1, `${name}: window picker`);
        await this._press('superAltUp', 200);
        await this._settle(2, name);
    }

    async _doubleSuper() {
        // GNOME shifts to stage two on a second Super while the opening transition
        // runs (animations on) or within Overview.ANIMATION_TIME of the first press
        // (animations off); see _openMap.
        for (let i = 0; i < 2; i++) {
            this._keyboard.notify_key(GLib.get_monotonic_time(), KEY.LEFTMETA, Clutter.KeyState.PRESSED);
            await this._wait(20);
            this._keyboard.notify_key(GLib.get_monotonic_time(), KEY.LEFTMETA, Clutter.KeyState.RELEASED);
            await this._wait(140);
        }
    }

    // Keyboard activation of the dash's apps button (focus + Space): the same toggle
    // path as a click. A virtual pointer in the headless session did not reach the
    // button (pointer stayed at y=0), so the probe does not use one.
    async _clickAppsButton() {
        const button = this._controls().dash.showAppsButton;
        button.grab_key_focus();
        await this._wait(80);
        this._check(global.stage.get_key_focus() === button, 'apps button has keyboard focus');
        await this._press('space', 200);
    }

    async _gesture(points, target) {
        const tracker = {confirmSwipe() {}};
        Main.overview._gestureBegin(tracker);
        for (const progress of points) {
            Main.overview._gestureUpdate(tracker, progress);
            await this._wait(60);
        }
        Main.overview._gestureEnd(tracker, 180, target);
        await this._settle(target, `gesture to ${target}`);
    }

    _checkNativeOverview(name) {
        const controls = this._controls();
        const own = ['gestureBegin', 'gestureEnd', '_shiftState'].filter(method => Object.hasOwn(controls, method));
        if (Object.hasOwn(controls.layout_manager, '_computeWorkspacesBoxForState'))
            own.push('_computeWorkspacesBoxForState');
        if (Object.hasOwn(controls._workspacesDisplay, 'prepareToEnterOverview'))
            own.push('prepareToEnterOverview');
        const display = controls._appDisplay;
        this._check(display.constructor.name !== 'StackMapContent' && controls.layout_manager._appDisplay === display &&
            display.get_parent() === controls && own.length === 0,
        `native overview restored: ${name}`, {display: display.constructor.name, own});
    }

    async _overviewEntries(animations) {
        const tag = animations ? 'animated' : 'instant';
        await this._closeOverview();
        await this._press('super', 200);
        await this._settle(1, `${tag} Super`);
        this._checkOv(`${tag}: Super opens the window picker`, {map: false, strip: true, checked: false});

        await this._closeOverview();
        await this._doubleSuper();
        await this._settle(2, `${tag} Super Super`);
        this._checkOv(`${tag}: Super twice shows the map (Q4)`,
            {map: true, apps: false, checked: true, strip: false, modal: 1});

        await this._press('escape', 200);
        await this._settle(1, `${tag} Escape from map`);
        this._checkOv(`${tag}: Escape returns to the window picker`, {map: false, strip: true, tracker: true, checked: false});

        await this._press('superAltUp', 200);
        await this._settle(2, `${tag} Super+Alt+Up`);
        this._checkOv(`${tag}: shift-overview-up shows the map`, {map: true, apps: false, checked: true});

        // Option A (G1): the apps button stays checked behind the map and toggles like GNOME's.
        await this._clickAppsButton();
        await this._settle(1, `${tag} apps button from map`);
        this._checkOv(`${tag}: apps button in the map returns to the window picker`,
            {map: false, checked: false, strip: true, tracker: true});
        await this._clickAppsButton();
        await this._settle(2, `${tag} apps button again`);
        this._checkOv(`${tag}: apps button again opens the app grid`, {map: false, apps: true, checked: true, strip: true});

        await this._press('superA', 200);
        await this._settle(1, `${tag} Super+A from apps`);
        this._checkOv(`${tag}: Super+A in the app grid returns to the window picker`, {map: false, checked: false});
        await this._press('superA', 200);
        await this._settle(2, `${tag} Super+A from picker`);
        this._checkOv(`${tag}: Super+A opens the app grid`, {map: false, apps: true, checked: true});
        await this._press('escape', 200);
        await this._settle(1, `${tag} Escape from apps`);
        this._checkOv(`${tag}: Escape in the app grid returns to the window picker`, {map: false, strip: true});

        await this._gesture([1.3, 1.8], 2);
        this._checkOv(`${tag}: second swipe up shows the map`, {map: true, apps: false, checked: true, strip: false});
        await this._press('superA', 200);
        await this._settle(1, `${tag} Super+A from map`);
        this._checkOv(`${tag}: Super+A in the map returns to the window picker`, {map: false, checked: false, strip: true});
        await this._press('superA', 200);
        await this._settle(2, `${tag} Super+A again`);
        this._checkOv(`${tag}: Super+A again opens the app grid`, {map: false, apps: true, checked: true});
        await this._gesture([1.7, 1.3], 1);
        this._checkOv(`${tag}: swipe down from apps`, {map: false, strip: true});
        await this._gesture([1.2, 1.6], 1);
        this._checkOv(`${tag}: cancelled swipe stays in the window picker`, {map: false, strip: true, tracker: true});
        await this._gesture([1.3, 1.8], 2);
        this._checkOv(`${tag}: swipe up again shows the map`, {map: true});
        await this._gesture([1.6, 1.2], 1);
        this._checkOv(`${tag}: swipe down from the map`, {map: false, strip: true, tracker: true});

        await this._closeOverview();
        await this._press('superA', 200);
        await this._settle(2, `${tag} Super+A from desktop`);
        this._checkOv(`${tag}: Super+A from the desktop opens the app grid`, {map: false, apps: true, checked: true});
        await this._closeOverview();
        Main.overview.showApps();
        await this._settle(2, `${tag} showApps`);
        this._checkOv(`${tag}: Main.overview.showApps() opens the app grid`, {map: false, apps: true});
        await this._closeOverview();
        // Only animated: without animations GNOME's ease completes at once and
        // nothing can be interrupted.
        if (animations)
            await this._interruptedShiftRegression(tag);
    }

    // Regression: shift down from the map, interrupted by a shift up (programmatic
    // calls of controls._shiftState, the same path as Super+Alt+Down/Up). In GNOME
    // 51.1 the second ease removes the first unfinished, so its onComplete never
    // unchecks the apps button; the UP ease's onComplete sets checked = true again
    // without notify::checked. A map-entry flag set for that UP shift must not
    // survive and turn the next app-grid entry into the map.
    async _interruptedShiftRegression(tag) {
        const name = `${tag} interrupted shift`;
        await this._closeOverview();
        await this._openMap(name);
        this._checkOv(`${tag}: map before the interrupted shift`, {map: true, stage: 2, checked: true});
        const controls = this._controls();
        const adjustment = controls._stateAdjustment;
        controls._shiftState(Meta.MotionDirection.DOWN);
        const down = adjustment.get_transition('value');
        // Interrupt as soon as the value has left stage two, well before the 250 ms ease ends.
        const deadline = GLib.get_monotonic_time() + 200 * 1000;
        while (down !== null && adjustment.get_transition('value') === down && adjustment.value > 1.999 &&
            GLib.get_monotonic_time() < deadline)
            await this._wait(5);
        const interrupted = {value: adjustment.value, downStillRunning: down !== null && adjustment.get_transition('value') === down,
            checked: controls.dash.showAppsButton.checked};
        this._check(interrupted.downStillRunning && interrupted.value > 1 && interrupted.value < 2,
            `${tag}: programmatic _shiftState(DOWN) from the map is still easing when _shiftState(UP) follows`, interrupted);
        controls._shiftState(Meta.MotionDirection.UP);
        await this._settle(2, `${name}: back on stage two`);
        this._checkOv(`${tag}: programmatic _shiftState(UP) during the DOWN ease settles on the map`,
            {map: true, stage: 2, checked: true, strip: false});
        // Option A: Super+A from the map goes to the window picker, again to the app grid.
        await this._press('superA', 200);
        await this._settle(1, `${name}: Super+A from the map`);
        this._checkOv(`${tag}: Super+A after the interrupted shift returns to the window picker`,
            {map: false, checked: false, strip: true});
        await this._press('superA', 200);
        await this._settle(2, `${name}: Super+A from the picker`);
        const state = this._ov();
        this._report.steps.push({overview: `${tag}: regression after interrupted shift`, state});
        this._check(state.apps && !state.map && state.checked && Math.abs(state.stage - 2) < 0.001,
            'regression: app grid after interrupted programmatic shift down/up from the map',
            {...state, mapShown: state.map, interruptedAt: interrupted});
        await this._closeOverview();
    }

    async _overviewScenario() {
        const integration = this._integration();
        this._check(integration !== null, 'overview integration active');
        const startLayout = this._layout();
        this._originalForceAnimations = global.force_animations;
        for (const animations of [true, false]) {
            global.force_animations = animations;
            await this._until(() => St.Settings.get().enable_animations === animations, `animations ${animations}`);
            await this._overviewEntries(animations);
        }
        global.force_animations = true;
        await this._until(() => St.Settings.get().enable_animations, 'animations on again');

        // Keyboard focus, search, selectApp and Ctrl+Alt+Tab from the map.
        await this._doubleSuper();
        await this._settle(2, 'map for focus');
        const content = this._controls()._appDisplay;
        this._controls().navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        await this._wait(200);
        const focus = global.stage.get_key_focus();
        this._check(focus !== null && content._map.contains(focus), 'keyboard focus enters the map', focus?.constructor?.name);
        const searchTile = this._view().focusedWorkspaceId;
        await this._press('z', 300);
        await this._until(() => this._controls()._searchController.searchActive, 'search from map');
        this._checkOv('typing in the map opens search', {search: true});
        await this._press('escape', 300);
        await this._until(() => !this._controls()._searchController.searchActive, 'search closed');
        await this._wait(300);
        this._checkOv('Escape after search returns to the map', {map: true, stage: 2});
        await this._until(() => !this._controls()._searchController.mapped, 'search fade completed');
        await this._wait(200);
        this._checkFocus('animated search: tile focus survives the search controller unmapping', searchTile);
        const appId = Shell.AppSystem.get_default().get_installed().find(info => info.should_show()).get_id();
        Main.overview.selectApp(appId);
        await this._settle(2, 'selectApp');
        this._checkOv('selectApp from the map shows the app grid', {map: false, apps: true, checked: true});
        await this._gesture([1.7, 1.3], 1);
        await this._gesture([1.3, 1.8], 2);
        this._checkOv('map again before Ctrl+Alt+Tab', {map: true});
        await this._press('ctrlAltTab', 300, async () => {
            await this._until(() => Boolean(Main.ctrlAltTabManager._popup), 'Ctrl+Alt+Tab popup');
            const popup = Main.ctrlAltTabManager._popup;
            const index = popup._items.findIndex(item => item.root === this._appGrid());
            this._check(index >= 0, 'Ctrl+Alt+Tab still lists the app grid');
            popup._select(index);
        });
        await this._settle(2, 'Ctrl+Alt+Tab apps');
        // Known limitation of option A: the apps button is already checked behind the map,
        // so GNOME's "Apps" focus callback changes nothing and the map stays.
        this._checkOv('Ctrl+Alt+Tab "Apps" from the map keeps the map (known limitation)', {map: true, checked: true});
        await this._gesture([1.7, 1.3], 1);
        await this._press('ctrlAltTab', 300, async () => {
            await this._until(() => Boolean(Main.ctrlAltTabManager._popup), 'Ctrl+Alt+Tab popup from picker');
            const popup = Main.ctrlAltTabManager._popup;
            popup._select(popup._items.findIndex(item => item.root === this._appGrid()));
        });
        await this._settle(2, 'Ctrl+Alt+Tab apps from picker');
        this._checkOv('Ctrl+Alt+Tab "Apps" from the window picker shows the app grid', {map: false, apps: true});

        // Lifecycle: disable from the map, from the app grid and during search.
        for (const where of ['map', 'apps', 'search']) {
            await this._closeOverview();
            await this._doubleSuper();
            await this._settle(2, `${where} before disable`);
            if (where === 'apps') {
                await this._clickAppsButton();
                await this._settle(1, 'picker before apps');
                await this._clickAppsButton();
                await this._settle(2, 'apps before disable');
            } else if (where === 'search') {
                await this._press('z', 300);
                await this._until(() => this._controls()._searchController.searchActive, 'search before disable');
            }
            Main.extensionManager.disableExtension(PRODUCT);
            await this._until(() => this._productState() === ExtensionState.INACTIVE, `disabled from ${where}`);
            await this._wait(400);
            this._checkNativeOverview(`disabled from ${where}`);
            if (where === 'search') {
                this._check(this._controls()._searchController.searchActive, 'disable during search keeps native search');
                await this._press('escape', 300);
            } else {
                this._checkOv(`native app grid after disable from ${where}`, {apps: true, strip: true});
            }
            await this._press('escape', 300);
            await this._closeOverview();
            await this._press('superA', 200);
            await this._settle(2, `native Super+A after disable from ${where}`);
            this._checkOv(`native Super+A after disable from ${where}`, {apps: true, checked: true});
            await this._closeOverview();
            await this._reenable();
        }
        this._check(this._layout() === startLayout, 'overview scenario keeps windows and workspaces', this._layout());
        this._check(Main.modalCount === 0, 'no input grab remains');
    }

    _binding() {
        return Main.extensionManager.lookup(PRODUCT)?.stateObj?.binding ?? null;
    }

    // Model ID of the workspace a probe window is on (native order follows the model).
    _idOf(windows, name) {
        return this._binding().model.nativeOrder[windows.get(name).get_workspace().index()];
    }

    _columnOf(id) {
        return this._binding().model.snapshot.columns.find(column => column.workspaceIds.includes(id)).id;
    }

    _structure() {
        return this._binding().model.snapshot.columns.map(column => column.workspaceIds.length).join('/');
    }

    // Run a binding action and require its result kind and the resulting native layout.
    async _action(name, call, kind, expected) {
        const result = call();
        await this._wait(500);
        const layout = this._layout();
        this._report.steps.push({action: name, result, expected, layout, structure: this._structure()});
        this._check(result?.kind === kind, `${name} returns ${kind}`, result);
        this._check(layout === expected, `${name} -> ${expected}`, layout);
        return result;
    }

    // M3 P2 (decision 0006): whole workspaces move by ID with their windows; the native
    // workspace object stays the same. Plus D07 via its shortcut and change listeners.
    async _stacksScenario(windows) {
        await this._buildShape(windows);
        this._check(this._layout() === 'P|S|R|Q*|U|T|V|_' && this._structure() === '4/2/1', '4/2/1 start',
            `${this._layout()} ${this._structure()}`);
        const binding = this._binding();
        this._check(binding !== null, 'product binding reachable');
        this._checkPanel('4/2/1 shown', {ours: 1, nativeVisible: [false], columns: '4/2/1', active: 1,
            label: 'Stack 1 of 3, workspace 4 of 4', first: true, drawn: true});
        await this._panelScreenshot('stacks421');
        const notified = [];
        const unsubscribe = binding.subscribe(snapshot => notified.push(snapshot));
        const id = name => this._idOf(windows, name);
        const nativeS = windows.get('S').get_workspace();

        // D03 between stacks: S (inactive, row 1 of stack 1) onto V.
        await this._action('S onto V', () => binding.moveWorkspace(id('S'), this._columnOf(id('V')), 1),
            'moved', 'P|R|Q*|U|T|V|S|_');
        this._check(windows.get('S').get_workspace() === nativeS, 'S keeps its native workspace object');
        this._check(this._structure() === '3/2/2', 'structure 3/2/2', this._structure());
        this._check(notified.length > 0 && JSON.stringify(notified.at(-1)) === JSON.stringify(binding.model.snapshot),
            'listener received the current snapshot', notified.length);

        // Q1: the active top of stack 1 becomes the new base of stack 2; it stays active.
        const nativeQ = windows.get('Q').get_workspace();
        await this._action('Q below base of U', () => binding.moveWorkspace(id('Q'), this._columnOf(id('U')), 0),
            'moved', 'P|R|Q*|U|T|V|S|_');
        this._check(this._structure() === '2/3/2', 'structure 2/3/2', this._structure());
        this._check(windows.get('Q').get_workspace() === nativeQ && nativeQ.active, 'Q same object and still active');
        await this._step('down', 'P|R|Q*|U|T|V|S|_');
        await this._step('up', 'P|R|Q|U*|T|V|S|_');
        // Stack 1 lost its remembered workspace Q: left falls back to its base (E4).
        await this._step('left', 'P*|R|Q|U|T|V|S|_');

        // Reorder within a stack, then the same drop again changes nothing.
        await this._action('R below P', () => binding.moveWorkspace(id('R'), this._columnOf(id('P')), 0),
            'moved', 'R|P*|Q|U|T|V|S|_');
        await this._action('R again', () => binding.moveWorkspace(id('R'), this._columnOf(id('P')), 0),
            'unchanged', 'R|P*|Q|U|T|V|S|_');

        // Q2: T into a new stack left of all others; then as the only workspace of
        // that stack into stack 3, which removes the emptied stack.
        await this._action('T new stack left', () => binding.moveWorkspaceToNewColumn(id('T'), 0),
            'moved', 'T|R|P*|Q|U|V|S|_');
        this._check(this._structure() === '1/2/2/2', 'structure 1/2/2/2', this._structure());
        const lastMove = await this._action('T onto S', () => binding.moveWorkspace(id('T'), this._columnOf(id('V')), 2),
            'moved', 'R|P*|Q|U|V|S|T|_');
        this._check(lastMove.sourceColumnRemoved === true && this._structure() === '2/2/3', 'emptied stack removed',
            this._structure());
        this._checkPanel('follows moves', {ours: 1, columns: '2/2/3', active: 1, label: 'Stack 1 of 3, workspace 2 of 2'});

        // A workspace that GNOME removed meanwhile is stale; nothing happens.
        await this._step('up', 'R|P|_*|Q|U|V|S|T|_');
        const vanished = binding.model.snapshot.activeWorkspaceId;
        await this._step('down', 'R|P*|Q|U|V|S|T|_');
        await this._action('move vanished', () => binding.moveWorkspace(vanished, this._columnOf(id('P')), 0),
            'stale', 'R|P*|Q|U|V|S|T|_');
        await this._action('activate vanished', () => binding.activateWorkspace(vanished, global.get_current_time()),
            'stale', 'R|P*|Q|U|V|S|T|_');
        await this._action('activate S', () => binding.activateWorkspace(id('S'), global.get_current_time()),
            'activated', 'R|P|Q|U|V|S*|T|_');
        this._checkPanel('follows activation', {active: 1, label: 'Stack 3 of 3, workspace 2 of 3'});

        unsubscribe();
        const count = notified.length;

        // A real key event gives a fresh timestamp; outside an event handler
        // global.get_current_time() may repeat an old one, and Mutter's focus-stealing
        // prevention then refuses the next window activation.
        await this._step('down', 'R|P|Q|U|V*|S|T|_');
        // D07: from the base of stack 3, V goes onto a new top; its emptied base goes.
        await this._focusAndStep(windows, 'V', 'newTop', 'R|P|Q|U|S|T|V*|_');
        this._check(notified.length === count, 'no notification after unsubscribe', notified.length - count);
        // Alone on top: stays.
        await this._focusAndStep(windows, 'V', 'newTop', 'R|P|Q|U|S|T|V*|_');
        // Reach Q by keys for the same timestamp reason; then D07 from the base of stack 2.
        await this._step('left', 'R|P|Q|U*|S|T|V|_');
        await this._step('down', 'R|P|Q*|U|S|T|V|_');
        await this._focusAndStep(windows, 'Q', 'newTop', 'R|P|U|Q*|S|T|V|_');
        this._check(this._structure() === '2/2/3', 'structure 2/2/3 after D07', this._structure());

        // Lifecycle: disabling keeps everything, re-enabling restores the moved stacks.
        const before = JSON.stringify(this._binding().model.snapshot.columns.map(column => column.workspaceIds));
        Main.extensionManager.disableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.INACTIVE, 'disabled after moves');
        this._check(this._layout() === 'R|P|U|Q*|S|T|V|_', 'disable keeps moved workspaces', this._layout());
        this._checkPanel('native dots back while disabled', {ours: 0, nativeVisible: [true], columns: null});
        await this._panelScreenshot('disabled');
        await this._reenable();
        this._checkPanel('indicator back after re-enable', {ours: 1, nativeVisible: [false], columns: '2/2/3',
            label: 'Stack 2 of 3, workspace 2 of 2', first: true, drawn: true});
        await this._panelScreenshot('afterReenable');
        const after = JSON.stringify(this._binding().model.snapshot.columns.map(column => column.workspaceIds));
        this._check(after === before, 're-enable restores moved stacks', after);
        await this._step('left', 'R|P*|U|Q|S|T|V|_');
        // User report: own shortcuts stop after one move. Do not repair focus
        // between presses: verify delivery and the focused window on every call.
        const liveBinding = this._binding();
        for (const [combo, method] of [['newTop', 'moveToNewTop'], ['newColumnRight', 'moveToNewColumnRight']]) {
            const original = liveBinding[method];
            const received = [];
            liveBinding[method] = function (window, time) {
                received.push(window);
                return original.call(this, window, time);
            };
            try {
                for (let press = 1; press <= 3; press++) {
                    await this._step(combo, 'R|P*|U|Q|S|T|V|_');
                    this._check(received.length === press && received[press - 1] === windows.get('P'),
                        `${combo}: repeated press ${press} reaches the binding with P`, received.length);
                    this._check(global.display.focus_window === windows.get('P'),
                        `${combo}: repeated press ${press} preserves window focus`);
                }
            } finally {
                delete liveBinding[method];
            }
        }
        await this._newColumnLeftScenario(windows);
        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'all probe windows still exist');
    }

    // Q8 (a): no installed schema default, GNOME 51's keybinding schemas included,
    // uses the product's default accelerator for move-to-new-column-left.
    _checkNewColumnLeftFree() {
        const wanted = canonicalAccelerator(NEW_COLUMN_LEFT_DEFAULT);
        this._check(canonicalAccelerator('<shift><Primary><super>left') === wanted &&
            canonicalAccelerator('<Mod4><Ctrl><Shift>Left') === wanted &&
            canonicalAccelerator('<Super><Shift>Left') !== wanted && canonicalAccelerator('<Super><Control><Shift>Right') !== wanted,
        'Q8 shortcut: the accelerator normaliser folds aliases, order and case', wanted);
        const users = schema => schema.list_keys().filter(key => {
            const type = schema.get_key(key).get_value_type().dup_string();
            if (type !== 'as' && type !== 's')
                return false;
            const value = schema.get_key(key).get_default_value().deepUnpack();
            return (Array.isArray(value) ? value : [value]).some(accelerator => canonicalAccelerator(accelerator) === wanted);
        }).map(key => `${schema.get_id()}::${key}`);
        const source = Gio.SettingsSchemaSource.get_default();
        const present = KEYBINDING_SCHEMAS.filter(id => source.lookup(id, true) !== null);
        const missing = KEYBINDING_SCHEMAS.filter(id => !present.includes(id));
        const [installed] = source.list_schemas(true);
        const clashes = installed.filter(id => id !== PRODUCT_SCHEMA).flatMap(id => users(source.lookup(id, true)));
        this._report.q8Shortcut = {wanted, present, missing, scannedSchemas: installed.length, clashes};
        // Mutter's and the Shell's own schemas belong to every GNOME 51 session; the
        // media keys of gnome-settings-daemon may be missing and are only reported.
        this._check(KEYBINDING_SCHEMAS.slice(0, 4).every(id => present.includes(id) && installed.includes(id)),
            'Q8 shortcut: the keybinding schemas of Mutter and the Shell are installed and scanned', {present, missing});
        this._check(clashes.length === 0, `Q8 shortcut: no installed schema default uses ${NEW_COLUMN_LEFT_DEFAULT}`,
            this._report.q8Shortcut);
        // Positive control: the same scan finds the product's own default exactly once.
        const product = Gio.SettingsSchemaSource.new_from_directory(`${Main.extensionManager.lookup(PRODUCT).path}/schemas`,
            source, false).lookup(PRODUCT_SCHEMA, false);
        const own = users(product);
        this._check(own.length === 1 && own[0] === `${PRODUCT_SCHEMA}::${NEW_COLUMN_LEFT_KEY}`,
            'Q8 shortcut: the scan finds the product default in exactly move-to-new-column-left (positive control)', own);
    }

    // M3 Q8: Super+Ctrl+Shift+Left puts the focused window into a new stack directly
    // left of its own stack, before the first stack at native index 0, and follows it.
    // Starts where the repeated presses above end: R | P | U,Q | S,T,V with P active.
    async _newColumnLeftScenario(windows) {
        const started = GLib.get_monotonic_time();
        const binding = this._binding();
        const manager = global.workspace_manager;
        const focused = name => global.display.focus_window === windows.get(name);
        this._checkNewColumnLeftFree();
        this._checkModel('Q8 start', 'R / P / U,Q / S,T,V', 'R|P*|U|Q|S|T|V|_');

        // Setup: two windows on one workspace in a middle stack (Q, T) and in the first
        // stack (R, V). GNOME removes the workspaces T and V leave (both inactive).
        const nativeQ = windows.get('Q').get_workspace();
        windows.get('T').change_workspace(nativeQ);
        this._check(await this._waitFor(() => this._layout() === 'R|P*|U|QT|S|V|_'),
            'Q8 setup: T joins Q, GNOME removes T\'s emptied workspace', this._layout());
        const nativeR = windows.get('R').get_workspace();
        windows.get('V').change_workspace(nativeR);
        this._check(await this._waitFor(() => this._layout() === 'RV|P*|U|QT|S|_'),
            'Q8 setup: V joins R, GNOME removes V\'s emptied workspace', this._layout());
        await this._wait(500);
        this._checkModel('Q8 setup', 'RV / P / U,QT / S', 'RV|P*|U|QT|S|_');

        // (b) From the top of the middle stack U,QT: Q goes into a new stack directly
        // left of it; T stays on the source workspace.
        // Q's workspace is not active: go there by keys first. Activating a window on
        // another workspace with global.get_current_time() timed out in the VM
        // (2026-12-07; Mutter's focus protection). Right lands on the stack's
        // remembered place (lastPosition), which may be its base U; then up.
        await this._press('right');
        if (this._layout() === 'RV|P|U*|QT|S|_')
            await this._step('up', 'RV|P|U|QT*|S|_');
        this._check(this._layout() === 'RV|P|U|QT*|S|_', 'Q8 setup: keys reach Q\'s workspace (top of U,QT)', this._layout());
        await this._focusAndStep(windows, 'Q', 'newColumnLeft', 'RV|P|Q*|U|T|S|_');
        this._check(focused('Q') && windows.get('Q').get_workspace() !== nativeQ && windows.get('Q').get_workspace().active,
            'Q8 middle stack: window and focus follow Q onto the new, active workspace',
            {focus: this._names.get(global.display.focus_window) ?? null});
        this._check(windows.get('T').get_workspace() === nativeQ, 'Q8 middle stack: the source workspace keeps T (same object)');
        this._checkModel('Q8 middle stack', 'RV / P / Q / U,T / S', 'RV|P|Q*|U|T|S|_');

        // (g) Default horizontal mode (last position) from and back to the new stack.
        await this._step('left', 'RV|P*|Q|U|T|S|_');
        await this._step('right', 'RV|P|Q*|U|T|S|_');
        // U,T remembers the workspace that was active there (Q's old one, now T's).
        await this._step('right', 'RV|P|Q|U|T*|S|_');
        await this._step('left', 'RV|P|Q*|U|T|S|_');

        // (c) From the first stack, which keeps R: the new workspace takes native index 0.
        await this._step('left', 'RV|P*|Q|U|T|S|_');
        await this._step('left', 'RV*|P|Q|U|T|S|_');
        await this._focusAndStep(windows, 'V', 'newColumnLeft', 'V*|R|P|Q|U|T|S|_');
        const model = binding.model;
        const first = {activeIndex: manager.get_active_workspace_index(), order: model.nativeOrder,
            active: model.snapshot.activeWorkspaceId, slot: model.snapshot.newColumnSlotId};
        this._check(first.activeIndex === 0 && first.order[0] === first.active && first.slot !== null &&
            first.order.at(-1) === first.slot && first.order.length === manager.n_workspaces,
        'Q8 first stack: the new workspace is at native index 0, the new-stack slot stays last', first);
        this._check(focused('V') && windows.get('R').get_workspace() === nativeR,
            'Q8 first stack: focus follows V, R keeps its workspace (same object)',
            {focus: this._names.get(global.display.focus_window) ?? null});
        this._checkModel('Q8 first stack', 'V / R / P / Q / U,T / S', 'V*|R|P|Q|U|T|S|_');

        // (d) V alone on a single-workspace stack: the new workspace is created at index 0,
        // GNOME then removes the emptied one (expected, as for the right variant). The
        // native layout reads the same, so the new Meta.Workspace object is the evidence.
        const aloneV = windows.get('V').get_workspace();
        const count = manager.n_workspaces;
        await this._step('newColumnLeft', 'V*|R|P|Q|U|T|S|_');
        // (e) after GNOME's cleanup and the binding's idle reconcile.
        await this._wait(500);
        this._check(windows.get('V').get_workspace() !== aloneV && manager.get_active_workspace_index() === 0 &&
            manager.n_workspaces === count && focused('V'),
        'Q8 single-workspace stack: V moves onto a new workspace at index 0, GNOME removes the emptied one, ' +
            'no extra workspace', {count, now: manager.n_workspaces, active: manager.get_active_workspace_index()});
        this._checkModel('Q8 single-workspace stack, stack count unchanged', 'V / R / P / Q / U,T / S', 'V*|R|P|Q|U|T|S|_');

        // (f) A window on all workspaces: the shortcut reaches the binding and changes
        // nothing. V is alone on the active workspace, which GNOME keeps while active.
        const homeV = windows.get('V').get_workspace();
        const before = {snapshot: JSON.stringify(binding.model.snapshot), count: manager.n_workspaces};
        const original = binding.moveToNewColumnLeft;
        const received = [];
        binding.moveToNewColumnLeft = function (window, time) {
            received.push(window);
            return original.call(this, window, time);
        };
        try {
            windows.get('V').stick();
            await this._wait(500);
            this._check(windows.get('V').is_on_all_workspaces() && focused('V'),
                'Q8 all workspaces: V is on all workspaces (Meta.Window.stick) and focused');
            await this._press('newColumnLeft');
            this._check(received.length === 1 && received[0] === windows.get('V') && manager.n_workspaces === before.count &&
                manager.get_active_workspace() === homeV && JSON.stringify(binding.model.snapshot) === before.snapshot,
            'Q8 all workspaces: the shortcut reaches the binding with V and changes nothing',
            {calls: received.length, count: manager.n_workspaces, active: manager.get_active_workspace_index()});
        } finally {
            delete binding.moveToNewColumnLeft;
            windows.get('V').unstick();
        }
        await this._wait(500);
        this._check(this._layout() === 'V*|R|P|Q|U|T|S|_' && windows.get('V').get_workspace() === homeV,
            'Q8 all workspaces: after unstick V is back on its own workspace', this._layout());
        this._checkModel('Q8 end', 'V / R / P / Q / U,T / S', 'V*|R|P|Q|U|T|S|_');
        // Measured, for the session limit (SESSION_TIMEOUT in run.py).
        this._report.q8Seconds = (GLib.get_monotonic_time() - started) / 1000000;
    }

    // ---- M3 P5a: stack map tiles ----

    _view() {
        return this._integration()?.mapView ?? null;
    }

    // Like _until, but reports whether the condition was met, so that the caller
    // records a specific check with detail instead of a bare timeout.
    async _waitFor(predicate, timeoutMs = 8000) {
        const deadline = GLib.get_monotonic_time() + timeoutMs * 1000;
        while (!predicate()) {
            if (GLib.get_monotonic_time() > deadline)
                return false;
            await this._wait(20);
        }
        return true;
    }

    // Probe window names on a workspace ID, for readable details.
    _wsName(id) {
        if (id === null || id === undefined)
            return null;
        const names = (this._binding()?.windowsOf(id) ?? []).filter(window => this._names.has(window))
            .map(window => this._names.get(window)).sort().join('');
        return names || `${id} (no probe window)`;
    }

    // Stacks as the map draws them: the snapshot's columns that hold workspaces.
    _mapColumns() {
        return this._binding().model.snapshot.columns.filter(column => column.workspaceIds.length > 0);
    }

    _workspaceCount() {
        return this._mapColumns().reduce((sum, column) => sum + column.workspaceIds.length, 0);
    }

    // Distinct apps of the windows the binding lists for a workspace (the product's icon rule).
    _appsOf(id) {
        const tracker = Shell.WindowTracker.get_default();
        const apps = [];
        for (const window of this._binding().windowsOf(id)) {
            const app = tracker.get_window_app(window);
            if (app && !apps.includes(app))
                apps.push(app);
        }
        return apps;
    }

    // Number label and icon row anywhere in the tile (the number sits in a corner
    // box overlaid on the centred icons since 2026-12-07).
    _tileParts(button) {
        const children = [];
        const walk = actor => {
            for (const child of actor.get_children()) {
                children.push(child);
                walk(child);
            }
        };
        walk(button);
        const withClass = name => children.find(child => child instanceof St.Widget && child.has_style_class_name(name));
        return {
            number: withClass('workspace-extender-tile-number')?.text ?? null,
            icons: withClass('workspace-extender-tile-icons')?.get_children() ?? null,
        };
    }

    // Q7: active-desktop bars anywhere in a tile button's child tree.
    _activeBars(button) {
        const found = [];
        const walk = actor => {
            for (const child of actor.get_children()) {
                if (child instanceof St.Widget && child.has_style_class_name('workspace-extender-tile-active-bar'))
                    found.push(child);
                walk(child);
            }
        };
        walk(button);
        return found;
    }

    // Direct child of a tile's content box with a style class, or null.
    // First descendant of a tile button with the style class (depth first).
    _tileChild(button, styleClass) {
        for (const child of button.get_children()) {
            if (child instanceof St.Widget && child.has_style_class_name(styleClass))
                return child;
            const found = this._tileChild(child, styleClass);
            if (found)
                return found;
        }
        return null;
    }

    // Offset of a descendant within a tile button, summed from the allocation boxes.
    _offsetIn(button, actor) {
        let x = 0;
        let y = 0;
        for (let current = actor; current && current !== button; current = current.get_parent()) {
            const box = current.get_allocation_box();
            x += box.x1;
            y += box.y1;
        }
        return [x, y];
    }

    // Q7: exactly the active tile (snapshot) has one bar, and the bar does not move the
    // icon row: same y offset within the tile for active and inactive tiles of equal size.
    async _checkActiveCues(name) {
        const view = this._view();
        const activeId = this._binding().model.snapshot.activeWorkspaceId;
        await this._waitFor(() => view.layout.tiles.every(tile => {
            const button = view.tiles.get(tile.workspaceId);
            return button?.has_allocation() && this._tileChild(button, 'workspace-extender-tile-icons')?.has_allocation();
        }), 2000);
        const rows = view.layout.tiles.map(tile => {
            const button = view.tiles.get(tile.workspaceId);
            const icons = this._tileChild(button, 'workspace-extender-tile-icons');
            const number = this._tileChild(button, 'workspace-extender-tile-number');
            return {name: this._wsName(tile.workspaceId), active: tile.workspaceId === activeId,
                size: `${tile.width}x${tile.height}`, bars: this._activeBars(button).length,
                iconsY: icons?.has_allocation() ? this._offsetIn(button, icons)[1] : null,
                // Vertical distance between the icon row's centre and the tile's centre.
                iconsCentreOffset: icons?.has_allocation()
                    ? this._offsetIn(button, icons)[1] + icons.height / 2 - tile.height / 2 : null,
                numberX: number?.has_allocation() ? this._offsetIn(button, number)[0] : null,
                numberY: number?.has_allocation() ? this._offsetIn(button, number)[1] : null};
        });
        const active = rows.filter(row => row.active);
        const withBars = rows.filter(row => row.bars > 0);
        this._check(active.length === 1 && withBars.length === 1 && withBars[0].active && withBars[0].bars === 1,
            `map active cue (Q7): ${name}: exactly the active tile has one active bar`, rows);
        const peers = rows.filter(row => !row.active && active.length === 1 && row.size === active[0].size);
        this._check(active.length === 1 && active[0].iconsY !== null && peers.length > 0 &&
            peers.every(row => row.iconsY !== null && Math.abs(row.iconsY - active[0].iconsY) <= 1),
        `map active cue (Q7): ${name}: icon row at the same height in active and inactive tiles of equal size`, rows);
        this._check(rows.every(row => row.iconsCentreOffset !== null && Math.abs(row.iconsCentreOffset) <= 1),
            `map active cue (Q7): ${name}: icons centred vertically on every tile (±1 px), independent of number and bar`, rows);
        // Border 4 + tile padding 2 + inner padding 4 = 10 px inset (stylesheet.css).
        this._check(rows.every(row => row.numberX !== null && row.numberY !== null && row.numberX <= 12 && row.numberY <= 12),
            `map active cue (Q7): ${name}: the number sits in the tile's top-left corner on every tile`, rows);
    }

    // Q7: focus ring of a tile, read from the resolved theme node of its content box.
    _focusRing(id) {
        const button = this._view()?.tiles.get(id);
        const content = button?.get_child();
        if (!(content instanceof St.Widget) || !content.has_style_class_name('workspace-extender-tile-content'))
            return {content: false};
        const node = content.get_theme_node();
        const background = node.get_background_color();
        const shadow = node.get_box_shadow();
        return {content: true, backgroundAlpha: background.alpha,
            shadow: shadow ? {inset: shadow.inset, spread: shadow.spread, blur: shadow.blur, alpha: shadow.color.alpha} : null};
    }

    // St paints an inset box-shadow only over a background that is not fully
    // transparent (review finding); so the focused content box needs both.
    _checkFocusRing(name, id) {
        const focused = this._focusRing(id);
        const others = [...this._view().tiles.keys()].filter(key => key !== id)
            .map(key => ({name: this._wsName(key), ...this._focusRing(key)}));
        this._check(focused.content && focused.backgroundAlpha > 0 && focused.shadow?.inset === true &&
            focused.shadow.spread > 0 && focused.shadow.alpha > 0 &&
            others.every(other => other.content && other.shadow === null),
        `map focus ring (Q7): ${name}: focused content box has an inset ring over a non-transparent background, ` +
            'other tiles have none', {focused: {name: this._wsName(id), ...focused}, others});
    }

    // Illustration only (not a check): the visible part of the map as PNG.
    async _mapScreenshot(name) {
        const actor = this._view().actor;
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        await this._screenshot(name, x, y, width, height);
    }

    // Differences between the drawn tiles and the binding's current snapshot, by
    // aspect; all lists empty means the map shows exactly the snapshot.
    _mapProblems() {
        const view = this._view();
        const problems = {placement: [], labels: [], active: [], activeBar: [], icons: []};
        if (!view?.layout) {
            problems.placement.push('no drawing');
            return problems;
        }
        const activeId = this._binding().model.snapshot.activeWorkspaceId;
        const columns = this._mapColumns();
        const count = this._workspaceCount();
        if (view.tiles.size !== count || view.layout.tiles.length !== count || view.layout.columns.length !== columns.length) {
            problems.placement.push({tiles: view.tiles.size, layoutTiles: view.layout.tiles.length,
                layoutColumns: view.layout.columns.length, expectedTiles: count, expectedColumns: columns.length});
        }
        columns.forEach((column, c) => column.workspaceIds.forEach((id, r) => {
            const name = this._wsName(id);
            const tile = view.layout.tiles.find(candidate => candidate.workspaceId === id);
            const button = view.tiles.get(id);
            if (!tile || !button || tile.columnIndex !== c || tile.rowIndex !== r) {
                problems.placement.push({name, expected: [c, r], layout: tile ? [tile.columnIndex, tile.rowIndex] : null,
                    button: Boolean(button)});
                return;
            }
            const parts = this._tileParts(button);
            // Q7: only the active tile (from the snapshot) carries ", current".
            const accessible = `Stack ${c + 1} of ${columns.length}, workspace ${r + 1} of ${column.workspaceIds.length}` +
                (id === activeId ? ', current' : '');
            if (button.accessible_name !== accessible || parts.number !== String(r + 1))
                problems.labels.push({name, accessible: button.accessible_name, expected: accessible, number: parts.number});
            if (button.has_style_class_name('active') !== (id === activeId))
                problems.active.push({name, active: button.has_style_class_name('active')});
            const bars = this._activeBars(button).length;
            if (bars !== (id === activeId ? 1 : 0))
                problems.activeBar.push({name, bars, active: id === activeId});
            const apps = this._appsOf(id).length;
            const expected = apps > MAP_MAX_ICONS ? MAP_MAX_ICONS : apps;
            if (parts.icons?.length !== expected)
                problems.icons.push({name, icons: parts.icons?.length ?? null, apps});
        }));
        return problems;
    }

    _mapRecord() {
        const view = this._view();
        const v = view?.actor.vadjustment;
        return {
            stacks: this._mapColumns().map(column => column.workspaceIds.map(id => this._wsName(id)).join(',')).join(' / '),
            tiles: view?.tiles.size ?? null,
            focused: this._wsName(view?.focusedWorkspaceId ?? null),
            scroll: v ? {value: v.value, pageSize: v.page_size, upper: v.upper, layoutHeight: view.layout?.height ?? null} : null,
        };
    }

    _checkMapMatches(name) {
        const found = Object.entries(this._mapProblems()).filter(([, list]) => list.length > 0);
        this._check(found.length === 0, `map tiles: ${name}`, found.length > 0 ? Object.fromEntries(found) : this._mapRecord());
    }

    _checkFocus(name, id) {
        const view = this._view();
        const tile = view?.tiles.get(id) ?? null;
        const focus = global.stage.get_key_focus();
        this._check(tile !== null && view.focusedWorkspaceId === id && focus === tile, `map focus: ${name}`, {
            expected: this._wsName(id),
            focused: this._wsName(view?.focusedWorkspaceId ?? null),
            stageFocus: tile !== null && focus === tile ? 'expected tile' : focus?.constructor?.name ?? null,
        });
    }

    // Whether a tile is fully inside the visible part of the map, measured twice: in
    // content coordinates against the scroll adjustments, and on the stage against
    // the ScrollView's rectangle (independent of how the product maps the two).
    _visibility(id) {
        const view = this._view();
        const tile = view?.layout?.tiles.find(candidate => candidate.workspaceId === id);
        const button = view?.tiles.get(id);
        if (!tile || !button)
            return {missing: this._wsName(id), byAdjustments: false, onStage: false};
        const h = view.actor.hadjustment;
        const v = view.actor.vadjustment;
        const within = (start, size, adjustment) => start >= adjustment.value - 1 &&
            start + size <= adjustment.value + adjustment.page_size + 1;
        const [bx, by] = button.get_transformed_position();
        const [bw, bh] = button.get_transformed_size();
        const [sx, sy] = view.actor.get_transformed_position();
        const [sw, sh] = view.actor.get_transformed_size();
        return {
            overflow: v.upper - v.page_size > 0.5 || h.upper - h.page_size > 0.5,
            byAdjustments: within(tile.x, tile.width, h) && within(tile.y, tile.height, v),
            onStage: bx >= sx - 1 && by >= sy - 1 && bx + bw <= sx + sw + 1 && by + bh <= sy + sh + 1,
            tile: [tile.x, tile.y, tile.width, tile.height],
            scroll: {x: h.value, y: v.value, pageWidth: h.page_size, pageHeight: v.page_size, upperX: h.upper, upperY: v.upper},
            stageTile: [bx, by, bw, bh].map(Math.round),
            stageView: [sx, sy, sw, sh].map(Math.round),
        };
    }

    _checkVisible(name, id) {
        const state = this._visibility(id);
        this._check(state.byAdjustments && state.onStage, `map scroll: ${name}`, state);
    }

    // Scroll offset a new map entry must show: the common floor, moved only as far
    // as needed to reveal the active tile (floorScroll + revealTile of the layout).
    _entryScroll(id) {
        const view = this._view();
        const v = view.actor.vadjustment;
        const tile = view.layout.tiles.find(candidate => candidate.workspaceId === id);
        const floor = Math.max(0, v.upper - v.page_size);
        return tile && tile.y < floor ? tile.y : floor;
    }

    // Tiles stand on a common floor: layout, actor allocation and stage position agree.
    _checkFloor(name) {
        const view = this._view();
        const close = (a, b) => Math.abs(a - b) <= 1;
        const placed = view.layout.tiles.map(tile => {
            const button = view.tiles.get(tile.workspaceId);
            const box = button.get_allocation_box();
            const [x, y] = button.get_transformed_position();
            const [, height] = button.get_transformed_size();
            return {name: this._wsName(tile.workspaceId), column: tile.columnIndex, row: tile.rowIndex,
                layout: [tile.x, tile.y, tile.width, tile.height],
                allocation: [box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1],
                stageX: Math.round(x), stageBottom: Math.round(y + height), allocated: button.has_allocation()};
        });
        this._check(placed.every(p => p.allocated && p.layout.every((value, i) => close(value, p.allocation[i]))),
            `map geometry: ${name}: tile actors are allocated at their layout rectangles`, placed);
        const base = placed.filter(p => p.row === 0).sort((a, b) => a.column - b.column);
        const first = base[0];
        this._check(base.length === view.layout.columns.length &&
            base.every(p => p.layout[1] + p.layout[3] === first.layout[1] + first.layout[3] &&
                close(p.allocation[1] + p.allocation[3], first.allocation[1] + first.allocation[3]) &&
                close(p.stageBottom, first.stageBottom)),
        `map geometry: ${name}: base tiles stand on a common floor`, base);
        this._check(base.every((p, i) => i === 0 || (p.layout[0] > base[i - 1].layout[0] && p.stageX > base[i - 1].stageX)),
            `map geometry: ${name}: x grows with the stack index`, base.map(p => [p.name, p.layout[0], p.stageX]));
        this._check(placed.every(p => p.row === 0 || placed.some(below => below.column === p.column &&
            below.row === p.row - 1 && below.layout[1] > p.layout[1] && below.stageBottom > p.stageBottom)),
        `map geometry: ${name}: y decreases with the row`, placed.map(p => [p.name, p.column, p.row, p.layout[1], p.stageBottom]));
    }

    // After a live redraw the new tile actors get their allocation with the next
    // frame; wait for it (bounded), then run the full geometry checks.
    async _checkFloorAfterRedraw(name) {
        await this._waitFor(() => {
            const view = this._view();
            return Boolean(view?.layout) && view.layout.tiles.every(tile => {
                const button = view.tiles.get(tile.workspaceId);
                const box = button?.get_allocation_box();
                return button?.has_allocation() && Math.abs(box.x1 - tile.x) <= 1 && Math.abs(box.y1 - tile.y) <= 1;
            });
        }, 2000);
        await this._wait(100);
        this._checkFloor(name);
    }

    async _focusMap() {
        this._controls().navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        await this._wait(200);
    }

    // M3 P5a: tiles of the stack map, keyboard selection, scrolling and live updates.
    // Keyboard only: the virtual pointer did not reach actors in the headless session (P4).
    async _mapScenario(windows) {
        await this._buildShape(windows);
        const binding = this._binding();
        const id = name => this._idOf(windows, name);
        this._check(this._layout() === 'P|S|R|Q*|U|T|V|_' && this._structure() === '4/2/1', 'map: 4/2/1 start',
            `${this._layout()} ${this._structure()}`);
        this._check(this._view() !== null, 'map: overview integration with map view active');

        // (a) First entry: the tiles of 4/2/1.
        await this._openMap('map: first entry');
        this._checkOv('map: Super+Alt+Up from the window picker shows the map', {map: true, stage: 2, modal: 1});
        this._check(await this._waitFor(() => this._view()?.tiles.size === 7), 'map: seven tiles drawn for 4/2/1',
            this._mapRecord());
        const problems = this._mapProblems();
        this._check(problems.placement.length === 0, 'map tiles: column and row of every tile follow the snapshot',
            problems.placement.length > 0 ? problems.placement : this._mapRecord());
        this._checkFloor('4/2/1');
        this._check(problems.labels.length === 0,
            'map tiles: number is the position in the stack; accessible name "Stack c of n, workspace r of m" ' +
            '(", current" only on the active tile)', problems.labels);
        const tileQ = this._view().tiles.get(id('Q'));
        const partsQ = this._tileParts(tileQ);
        this._check(tileQ.accessible_name === 'Stack 1 of 3, workspace 4 of 4, current' && partsQ.number === '4',
            'map tiles: active Q reads "Stack 1 of 3, workspace 4 of 4, current" with number 4',
            {accessible: tileQ.accessible_name, number: partsQ.number});
        const activeTiles = [...this._view().tiles].filter(([, button]) => button.has_style_class_name('active'))
            .map(([key]) => this._wsName(key));
        this._check(problems.active.length === 0 && activeTiles.length === 1 && activeTiles[0] === 'Q',
            'map tiles: exactly the tile of active Q has class active', activeTiles);
        this._check(problems.activeBar.length === 0 && this._activeBars(tileQ).length === 1,
            'map tiles: exactly the tile of active Q has one active bar (Q7)', problems.activeBar);
        await this._checkActiveCues('first entry, Q active');
        const iconRows = [...this._view().tiles].map(([key, button]) => {
            const icons = this._tileParts(button).icons;
            return {name: this._wsName(key), icons: icons?.length ?? null, kinds: icons?.map(icon => icon.constructor.name) ?? null,
                apps: this._appsOf(key).map(app => app.get_id())};
        });
        this._report.mapIconRows = iconRows;
        this._check(problems.icons.length === 0 && iconRows.every(row => row.icons === 1),
            'map tiles: every icon row shows exactly one app icon', iconRows);
        // Observation only: whether GNOME's own focus handling already put focus on a tile.
        this._report.mapFocusAfterFirstEntry = this._wsName(this._view().focusedWorkspaceId);
        const firstEntry = this._view().actor.vadjustment;
        this._report.mapScroll421 = {...this._visibility(id('Q')), layoutHeight: this._view().layout.height,
            metrics: this._view().layout.metrics};
        const expectedEntry = this._entryScroll(id('Q'));
        this._check(Math.abs(firstEntry.value - expectedEntry) <= 1,
            'map scroll: first entry starts at the floor and reveals active Q',
            {value: firstEntry.value, expected: expectedEntry, upper: firstEntry.upper, pageSize: firstEntry.page_size});
        this._checkVisible('active Q fully visible on first entry', id('Q'));

        // (b) Keyboard: focus enters on the active tile; arrows follow neighbourTile on 4/2/1.
        await this._focusMap();
        this._checkFocus('keyboard focus enters the map on active Q', id('Q'));
        this._checkVisible('Q fully visible after focus entry', id('Q'));
        this._checkFocusRing('active Q focused', id('Q'));
        await this._mapScreenshot('mapActiveFocused');
        for (const [combo, from, to, note] of [
            ['arrowRight', 'Q', 'T', 'height limited to the top of stack 2'],
            ['arrowRight', 'T', 'V', 'height limited to the top of stack 3'],
            ['arrowRight', 'V', 'V', 'right edge'],
            ['arrowLeft', 'V', 'U', 'same height'],
            ['arrowUp', 'U', 'T', 'within the stack'],
            ['arrowUp', 'T', 'T', 'top of the stack'],
            ['arrowDown', 'T', 'U', 'within the stack'],
            ['arrowDown', 'U', 'U', 'base of the stack'],
            ['arrowLeft', 'U', 'P', 'same height'],
            ['arrowLeft', 'P', 'P', 'left edge'],
            ['arrowDown', 'P', 'P', 'base of stack 1'],
        ]) {
            await this._press(combo, 300);
            const name = `${combo} from ${from} focuses ${to} (${note})`;
            this._checkFocus(name, id(to));
            this._checkVisible(`${name}: tile fully visible`, id(to));
            if (from === to)
                this._checkOv(`${name}: map stays open`, {map: true, stage: 2});
            if (from === 'Q' && to === 'T') {
                // Q7: active (Q) and focused (T) tiles differ; each keeps its own cue.
                this._checkFocusRing('T focused while Q is active', id('T'));
                this._checkMapMatches('focus on T leaves label, class and bar on active Q');
                await this._mapScreenshot('mapActiveAndFocusDiffer');
            }
        }

        // (c) Return on the focused tile activates its workspace and closes the overview.
        this._report.mapScrollBeforeSelect = this._view().actor.vadjustment.value;
        await this._press('enter', 300);
        this._check(await this._waitFor(() => !Main.overview.visible && Main.modalCount === 0),
            'map select: Return on P closes the overview', this._ov());
        await this._wait(300);
        this._check(this._layout() === 'P*|S|R|Q|U|T|V|_', 'map select: Return on P activates P, windows unchanged',
            this._layout());

        // (d) Re-entry in a later overview session: P active, scroll at the floor again.
        await this._openMap('map: re-entry');
        this._checkOv('map: Super+Alt+Up shows the map again', {map: true, stage: 2});
        await this._waitFor(() => Object.values(this._mapProblems()).every(list => list.length === 0));
        this._checkMapMatches('re-entry shows the current snapshot with P active');
        await this._checkActiveCues('re-entry after activating P');
        const reentry = this._view().actor.vadjustment;
        const reentryFloor = reentry.upper > reentry.page_size ? reentry.upper - reentry.page_size : 0;
        this._check(Math.abs(reentry.value - reentryFloor) <= 1, 'map scroll: re-entry starts at the floor',
            {value: reentry.value, floor: reentryFloor, before: this._report.mapScrollBeforeSelect});
        this._report.mapFocusAfterReentry = this._wsName(this._view().focusedWorkspaceId);
        await this._focusMap();
        this._checkFocus('re-entry: keyboard focus enters on active P', id('P'));

        // (e) Snapshot change while the map is open: V onto the top of stack 2 (4/3).
        const focusBefore = this._view().focusedWorkspaceId;
        const idV = id('V');
        const moved = binding.moveWorkspace(idV, this._columnOf(id('U')), 2);
        this._check(moved?.kind === 'moved', 'map live: binding moves V onto the top of stack 2', moved);
        this._check(await this._waitFor(() => {
            const tile = this._view()?.layout?.tiles.find(candidate => candidate.workspaceId === idV);
            return tile?.columnIndex === 1 && tile.rowIndex === 2 && this._view().layout.columns.length === 2;
        }), 'map live: redraw shows V in stack 2, row 3, and stack 3 gone', this._mapRecord());
        this._check(this._structure() === '4/3' && this._layout() === 'P*|S|R|Q|U|T|V|_', 'map live: 4/3 after moving V',
            `${this._layout()} ${this._structure()}`);
        this._check(this._view().tiles.size === 7, 'map live: still seven tiles after moving V', this._mapRecord());
        this._checkMapMatches('tiles follow the snapshot after moving V');
        await this._checkFloorAfterRedraw('after moving V (4/3)');
        await this._checkActiveCues('live redraw after moving V');
        this._checkFocus('focus stays on the same workspace (P) across the redraw', focusBefore);
        this._checkFocusRing('P focused after the live redraw', focusBefore);

        // (f) Window change while open: S joins R; GNOME removes S's emptied workspace.
        windows.get('S').change_workspace(windows.get('R').get_workspace());
        this._check(await this._waitFor(() => this._layout() === 'P*|RS|Q|U|T|V|_' && this._view()?.tiles.size === 6 &&
            this._mapProblems().placement.length === 0),
        'map live: S moved onto R, GNOME removed the emptied workspace, six tiles',
        {layout: this._layout(), structure: this._structure(), map: this._mapRecord()});
        const idR = id('R');
        const appsR = this._appsOf(idR);
        const iconsR = this._tileParts(this._view().tiles.get(idR)).icons;
        const expectedIconsR = appsR.length > MAP_MAX_ICONS ? MAP_MAX_ICONS : appsR.length;
        this._check(binding.windowsOf(idR).length === 2 && iconsR?.length === expectedIconsR,
            'map live: R\'s icon row shows one icon per distinct app of R and S',
            {windows: binding.windowsOf(idR).length, icons: iconsR?.length ?? null, apps: appsR.map(app => app.get_id())});
        this._checkMapMatches('tiles follow the snapshot after the window move');
        this._checkFocus('focus stays on P after the window move', id('P'));
        this._report.steps.push({map: 'after window move', layout: this._layout(), structure: this._structure()});

        // (f2) Window change between two workspaces that both stay occupied: S from R's
        // workspace to Q's. The snapshot does not change, so only the binding's window
        // notifications (subscribeWindows) can drive the redraw. All probe windows belong
        // to one app, so icon counts cannot show it; the observable signal is that the
        // tile button objects were replaced (identity only, the old ones are not touched).
        const idQ = id('Q');
        const snapshotBeforeWindowMove = JSON.stringify(binding.model.snapshot);
        const oldTileQ = this._view().tiles.get(idQ);
        const oldTileR = this._view().tiles.get(idR);
        // Control: without a change the tiles stay the same objects, so a late redraw
        // from (f) cannot be mistaken for one caused by the window move below.
        await this._wait(600);
        this._check(this._view().tiles.get(idQ) === oldTileQ && JSON.stringify(binding.model.snapshot) === snapshotBeforeWindowMove,
            'map live (window path): no redraw and no snapshot change while nothing changes (control)', this._mapRecord());
        windows.get('S').change_workspace(windows.get('Q').get_workspace());
        const replaced = await this._waitFor(() => this._layout() === 'P*|R|QS|U|T|V|_' &&
            this._view()?.tiles.get(idQ) !== undefined && this._view().tiles.get(idQ) !== oldTileQ);
        const snapshotUnchanged = JSON.stringify(binding.model.snapshot) === snapshotBeforeWindowMove;
        this._check(replaced && snapshotUnchanged,
            'map live (window path): S moved from R\'s to Q\'s workspace, snapshot unchanged, Q\'s tile button is a new object ' +
            '(tile identity is the signal; one app, so icon counts cannot show it)',
        {layout: this._layout(), snapshotUnchanged, tileQReplaced: this._view()?.tiles.get(idQ) !== oldTileQ,
            tileRReplaced: this._view()?.tiles.get(idR) !== oldTileR, map: this._mapRecord()});
        this._check(binding.windowsOf(idQ).length === 2 && binding.windowsOf(idR).length === 1,
            'map live (window path): windowsOf lists Q and S for Q\'s workspace and only R for R\'s',
            {q: binding.windowsOf(idQ).map(window => this._names.get(window) ?? null),
                r: binding.windowsOf(idR).map(window => this._names.get(window) ?? null)});
        this._checkMapMatches('tiles follow the snapshot after the window-only move');
        await this._checkFloorAfterRedraw('after the window-only move');
        this._checkFocus('focus stays on P after the window-only move', id('P'));
        // The last intended window move: from here on every window keeps this workspace.
        const homes = new Map([...windows].map(([name, window]) => [name, window.get_workspace()]));

        // (g) Overflow: all workspaces in one stack, taller than the 800x600 screen.
        await this._closeOverview();
        while (binding.model.snapshot.columns.length > 1) {
            const [first, second] = binding.model.snapshot.columns;
            const moving = second.workspaceIds[0];
            const name = this._wsName(moving);
            const result = binding.moveWorkspace(moving, first.id, first.workspaceIds.length);
            this._check(result?.kind === 'moved', `map overflow: ${name} onto the top of stack 1`, result);
            await this._wait(200);
        }
        this._check(this._structure() === '6' && this._layout() === 'P*|R|QS|U|T|V|_',
            'map overflow: one stack of six, native order unchanged', `${this._layout()} ${this._structure()}`);
        await this._openMap('map: overflow entry');
        this._check(await this._waitFor(() => this._view()?.tiles.size === 6 && this._mapProblems().placement.length === 0),
            'map overflow: six tiles in one stack', this._mapRecord());
        this._checkMapMatches('one stack of six');
        this._checkFloor('one stack of six');
        const tall = this._view().actor.vadjustment;
        this._report.mapOverflow = {upper: tall.upper, pageSize: tall.page_size, layoutHeight: this._view().layout.height,
            metrics: this._view().layout.metrics};
        this._check(tall.upper > tall.page_size + 1, 'map overflow: content taller than the visible area',
            this._report.mapOverflow);
        const floorY = tall.upper - tall.page_size;
        this._check(Math.abs(tall.value - floorY) <= 1, 'map scroll: overflow entry starts at the floor',
            {value: tall.value, floor: floorY});
        this._checkVisible('overflow entry reveals active P', id('P'));
        await this._focusMap();
        this._checkFocus('overflow: keyboard focus enters on active P', id('P'));
        const stack = binding.model.snapshot.columns[0].workspaceIds;
        for (let row = 1; row <= stack.length; row++) {
            const target = stack[Math.min(row, stack.length - 1)];
            await this._press('arrowUp', 300);
            const name = row < stack.length
                ? `overflow: arrowUp focuses row ${row + 1} (${this._wsName(target)})`
                : `overflow: arrowUp at the top keeps ${this._wsName(target)}`;
            this._checkFocus(name, target);
            this._checkVisible(`${name}: tile fully visible`, target);
        }
        const topScroll = this._view().actor.vadjustment.value;
        this._check(topScroll < floorY - 1, 'map scroll: walking up scrolled away from the floor',
            {value: topScroll, floor: floorY});

        // Search from the map and back keeps scroll and restores keyboard focus.
        const focusBeforeSearch = this._view().focusedWorkspaceId;
        await this._press('z', 300);
        this._check(await this._waitFor(() => this._controls()._searchController.searchActive),
            'map search: typing on a focused tile opens search', this._ov());
        // GNOME hides the content (our map) while search is shown; stage two and the
        // map as chosen content stay.
        this._check(await this._waitFor(() => !this._view().actor.mapped, 2000),
            'map search: the map is not mapped while search is active', {mapped: this._view().actor.mapped, ...this._ov()});
        this._checkOv('map search: stage two with the map as content before Escape', {stage: 2, map: true, search: true});
        await this._press('escape', 300);
        await this._waitFor(() => !this._controls()._searchController.searchActive);
        await this._wait(300);
        this._checkOv('map search: Escape returns to the map', {map: true, stage: 2, search: false});
        this._checkFocus('map search: Escape restores the previously focused tile', focusBeforeSearch);
        await this._press('arrowDown', 200);
        this._checkFocus('map search: arrows work immediately without Tab', stack[stack.length - 2]);
        await this._press('arrowUp', 200);
        this._checkFocus('map search: arrows return to the previous tile', focusBeforeSearch);
        const afterSearch = this._view().actor;
        this._check(afterSearch.mapped && Math.abs(afterSearch.vadjustment.value - topScroll) <= 1,
            'map scroll: returning from search keeps the scroll position',
            {before: topScroll, after: afterSearch.vadjustment.value, mapped: afterSearch.mapped});

        // (h) A redraw while overflowing keeps the distance to the floor. A programmatic
        // scroll (stand-in for scrolling by hand) first sets a distance that the content
        // can still keep after it shrinks by one row.
        const before = this._view();
        const pitch = before.layout.metrics.tileHeight + before.layout.metrics.rowGap;
        const room = before.layout.height - pitch - before.actor.vadjustment.page_size;
        const wanted = room > 2 ? Math.floor(Math.min(60, room / 2)) : 0;
        // Precondition, not a fallback: without room the scenario would test nothing.
        this._check(wanted > 0, 'map scroll: precondition: content can keep a distance from the floor after losing a row',
            {wanted, room, pitch, layoutHeight: before.layout.height, pageSize: before.actor.vadjustment.page_size});
        const adjustment = before.actor.vadjustment;
        adjustment.set_value(adjustment.upper - adjustment.page_size - wanted);
        await this._wait(200);
        const gapBefore = adjustment.upper - (adjustment.value + adjustment.page_size);
        this._check(Math.abs(gapBefore - wanted) <= 1, 'map scroll: programmatic scroll to a distance from the floor',
            {wanted, gap: gapBefore, value: adjustment.value, upper: adjustment.upper, pageSize: adjustment.page_size});
        const top = binding.model.snapshot.columns[0].workspaceIds.at(-1);
        const topName = this._wsName(top);
        const split = binding.moveWorkspaceToNewColumn(top, 1);
        this._check(split?.kind === 'moved' && this._structure() === '5/1',
            `map overflow: ${topName} from the top of the stack into a new stack on the right`,
            {result: split, structure: this._structure()});
        this._check(await this._waitFor(() => this._view()?.layout?.columns.length === 2),
            'map live: redraw shows the new stack', this._mapRecord());
        const shrunk = this._view();
        // Upper follows the new content size once the viewport is allocated again.
        const reallocated = await this._waitFor(() => Math.abs(shrunk.actor.vadjustment.upper -
            Math.max(shrunk.layout.height, shrunk.actor.vadjustment.page_size)) < 1, 2000);
        await this._wait(300);
        const after = shrunk.actor.vadjustment;
        const detail = {gapBefore, value: after.value, upper: after.upper, pageSize: after.page_size,
            layoutHeight: shrunk.layout.height, reallocated};
        this._check(after.upper > after.page_size + 1, 'map scroll: precondition: still overflowing after the split', detail);
        const gapAfter = after.upper - (after.value + after.page_size);
        this._check(Math.abs(gapAfter - gapBefore) <= 1, 'map scroll: redraw while overflowing keeps the distance to the floor',
            {...detail, gapAfter});
        this._checkMapMatches('tiles follow the snapshot after the split');
        await this._checkFloorAfterRedraw('after the split (5/1)');

        // (i) Disable while the map is shown and a tile has key focus.
        await this._focusMap();
        this._checkFocus('focus on active P before disable', id('P'));
        const oldTiles = [...this._view().tiles.values()];
        Main.extensionManager.disableExtension(PRODUCT);
        await this._until(() => this._productState() === ExtensionState.INACTIVE, 'disabled from map with tiles');
        await this._wait(400);
        this._checkNativeOverview('disabled from map with tiles');
        // Identity comparison only; the destroyed tiles are never accessed.
        this._check(!oldTiles.includes(global.stage.get_key_focus()), 'map lifecycle: key focus left the destroyed tiles');
        this._checkOv('native app grid after disable from map with tiles', {apps: true, strip: true});
        await this._press('escape', 300);
        await this._press('escape', 300);
        await this._closeOverview();
        await this._reenable();
        await this._openMap('map: after re-enable');
        this._check(await this._waitFor(() => this._view()?.tiles.size === this._workspaceCount() &&
            Object.values(this._mapProblems()).every(list => list.length === 0)),
        'map lifecycle: tiles rebuilt for the current snapshot after re-enable', this._mapRecord());
        this._checkMapMatches('after re-enable');
        await this._checkActiveCues('after re-enable');
        await this._focusMap();
        this._checkFocus('after re-enable: keyboard focus enters on active P', id('P'));
        await this._closeOverview();

        // (j) Nothing lost: windows exist; only S's first workspace went, removed by GNOME by design.
        this._check(Main.modalCount === 0 && !Main.overview.visible, 'map: no input grab remains after closing',
            {modal: Main.modalCount, visible: Main.overview.visible});
        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'map: all probe windows still exist');
        const groups = this._layout().split('|').map(part => part.replace('*', ''));
        const movedWindows = [...windows].filter(([name, window]) => window.get_workspace() !== homes.get(name)).map(([name]) => name);
        this._check(movedWindows.length === 0,
            'map: every window keeps its workspace object since the last intended move (S joined Q in (f2))', {moved: movedWindows});
        this._check(JSON.stringify(groups.filter(part => part !== '_').sort()) === JSON.stringify(['P', 'QS', 'R', 'T', 'U', 'V']) &&
            groups.filter(part => part === '_').length === 1 && groups.at(-1) === '_',
        'map: final grouping P, R, QS, U, T, V, one empty end workspace', this._layout());
    }

    // ---- M3 P5b: reordering whole workspaces in the stack map (D03-A, Q1, Q2, Q6) ----

    _id(name) {
        return this._idOf(this._windows, name);
    }

    _probeNames(workspace) {
        return workspace.list_windows().filter(w => this._names.has(w)).map(w => this._names.get(w)).sort().join('');
    }

    // Stacks as the model holds them, base first; each workspace shown by the probe
    // windows on the native workspace at its model position ("Q,P / R,U").
    _stacks() {
        const model = this._binding().model;
        const order = model.nativeOrder;
        const manager = global.workspace_manager;
        return model.snapshot.columns.filter(column => column.workspaceIds.length > 0).map(column =>
            column.workspaceIds.map(id => {
                const index = order.indexOf(id);
                return index >= 0 && index < manager.n_workspaces
                    ? this._probeNames(manager.get_workspace_by_index(index)) || '_' : '?';
            }).join(',')).join(' / ');
    }

    // Native order equals the model: one model ID per native workspace, and the
    // binding's windows for the ID at native index i are the windows GNOME lists there.
    _checkNativeOrder(name) {
        const binding = this._binding();
        const order = binding.model.nativeOrder;
        const manager = global.workspace_manager;
        const problems = [];
        if (order.length !== manager.n_workspaces || new Set(order).size !== order.length)
            problems.push({modelLength: order.length, distinct: new Set(order).size, native: manager.n_workspaces});
        order.forEach((id, index) => {
            if (index >= manager.n_workspaces)
                return;
            const native = this._probeNames(manager.get_workspace_by_index(index));
            const listed = binding.windowsOf(id).filter(w => this._names.has(w)).map(w => this._names.get(w)).sort().join('');
            if (native !== listed)
                problems.push({index, native, listed});
        });
        this._check(problems.length === 0, `native order equals the model: ${name}`, problems.length > 0 ? problems : order.length);
    }

    _checkModel(name, stacks, layout) {
        const actual = {stacks: this._stacks(), layout: this._layout()};
        this._check(actual.stacks === stacks && actual.layout === layout, `${name}: stacks ${stacks}, native ${layout}`, actual);
        this._checkNativeOrder(name);
    }

    _modelState() {
        return {snapshot: JSON.stringify(this._binding().model.snapshot), layout: this._layout(), stacks: this._stacks()};
    }

    _canvas() {
        return this._view()?.tiles.values().next().value?.get_parent() ?? null;
    }

    // Drawn, allocated at the layout's rectangles and mapped: stage positions and
    // the canvas offset can be used, and a drag starts on the current drawing.
    _mapSettled() {
        const view = this._view();
        const canvas = this._canvas();
        if (!view?.layout || !view.actor.mapped || !canvas?.has_allocation() || view.tiles.size !== view.layout.tiles.length)
            return false;
        const box = canvas.get_allocation_box();
        if (Math.abs(box.x2 - box.x1 - view.layout.width) > 1 || Math.abs(box.y2 - box.y1 - view.layout.height) > 1)
            return false;
        return view.layout.tiles.every(tile => {
            const button = view.tiles.get(tile.workspaceId);
            const tileBox = button?.get_allocation_box();
            return button?.has_allocation() && Math.abs(tileBox.x1 - tile.x) <= 1 && Math.abs(tileBox.y1 - tile.y) <= 1;
        });
    }

    async _openReorderMap(name) {
        await this._openMap(name);
        this._check(await this._waitFor(() => this._mapSettled() &&
            Object.values(this._mapProblems()).every(list => list.length === 0)),
        `${name}: map drawn for the current snapshot`, this._mapRecord());
    }

    // Canvas minus viewport (map actor) coordinates per axis: the adjustment value
    // where the content overflows (St.Viewport scrolls the canvas), otherwise the
    // centring offset of the canvas measured on stage.
    _canvasOffset() {
        const view = this._view();
        const [cx, cy] = this._canvas().get_transformed_position();
        const [ax, ay] = view.actor.get_transformed_position();
        const axis = (adjustment, stage) => adjustment.upper - adjustment.page_size > 0.5 ? adjustment.value : stage;
        return {x: axis(view.actor.hadjustment, ax - cx), y: axis(view.actor.vadjustment, ay - cy)};
    }

    _viewportToCanvas(point) {
        const offset = this._canvasOffset();
        return {x: point.x + offset.x, y: point.y + offset.y};
    }

    _canvasToViewport(point) {
        const offset = this._canvasOffset();
        return {x: point.x - offset.x, y: point.y - offset.y};
    }

    _band() {
        return MAP_EDGE_BAND * St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    // Canvas point for a drop place, computed from the drawn layout:
    // {slot: [name, place]}: insertion slot `place` (0 = below the base, height = on
    //   top) in the stack holding `name`'s workspace, halfway between the tile
    //   centres around it, in the lower quarter of the base tile, or in the row gap
    //   above the top tile;
    // {gap: g}: middle of gap g (0 = left of the first stack), at base-row height;
    // {own: true}: centre of the dragged tile; {outside: true}: two edge bands below the map.
    _point(to, start) {
        const view = this._view();
        const layout = view.layout;
        if (to.own)
            return start.centre;
        if (to.outside) {
            const [width, height] = view.actor.get_allocation_box().get_size();
            return this._viewportToCanvas({x: width / 2, y: height + 2 * this._band()});
        }
        if (to.gap !== undefined) {
            const bases = layout.tiles.filter(tile => tile.rowIndex === 0).sort((a, b) => a.columnIndex - b.columnIndex);
            const left = to.gap === 0 ? 0 : bases[to.gap - 1].x + bases[to.gap - 1].width;
            const right = to.gap === bases.length ? layout.width : bases[to.gap].x;
            return {x: (left + right) / 2, y: bases[0].y + bases[0].height / 2};
        }
        const [name, place] = to.slot;
        const column = this._columnOf(this._id(name));
        const tiles = layout.tiles.filter(tile => tile.columnId === column).sort((a, b) => a.rowIndex - b.rowIndex);
        const centre = tile => tile.y + tile.height / 2;
        let y;
        if (place === 0)
            y = tiles[0].y + tiles[0].height * 3 / 4;
        else if (place === tiles.length)
            y = tiles.at(-1).y - layout.metrics.rowGap / 2;
        else
            y = (centre(tiles[place - 1]) + centre(tiles[place])) / 2;
        return {x: tiles[0].x + tiles[0].width / 2, y};
    }

    _describePoint(to) {
        if (to === null)
            return 'no point';
        if (to.own)
            return 'its own tile centre';
        if (to.outside)
            return 'a point two edge bands below the map';
        if (to.gap !== undefined)
            return `the centre of gap ${to.gap}`;
        return `slot ${to.slot[1]} of ${to.slot[0]}'s stack`;
    }

    _describeTarget(expect) {
        if (expect.kind === 'workspace')
            return `${expect.column}'s stack at index ${expect.index}`;
        if (expect.kind === 'newColumn')
            return `new stack at gap ${expect.gapIndex}`;
        return 'own place (no mark)';
    }

    // Differences between a reported DropTarget and the hard-coded expectation;
    // columns are named by a probe window on a workspace of that stack.
    _targetProblems(target, expect) {
        if (!target)
            return [{target: null}];
        if (target.kind !== expect.kind)
            return [{kind: target.kind, expected: expect.kind}];
        if (expect.kind === 'workspace') {
            const column = this._columnOf(this._id(expect.column));
            if (target.columnId !== column || target.index !== expect.index)
                return [{columnId: target.columnId, expectedColumnId: column, index: target.index, expectedIndex: expect.index}];
        }
        if (expect.kind === 'newColumn' && target.gapIndex !== expect.gapIndex)
            return [{gapIndex: target.gapIndex, expected: expect.gapIndex}];
        return [];
    }

    // The insertion mark: hidden (or absent) for `unchanged`; otherwise visible, at
    // markerRect(target.marker) of the product geometry (1 px) and inside the canvas.
    _markerProblems(target) {
        const view = this._view();
        const marker = view.marker;
        if (!target || target.kind === 'unchanged')
            return marker !== null && marker.visible ? [{markerVisibleWithoutTarget: true}] : [];
        if (!marker || !marker.visible || !marker.mapped)
            return [{markerVisible: false}];
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const expected = this._geometry.markerRect(target.marker, Math.max(1, Math.round(MAP_MARKER_THICKNESS * scale)));
        const actual = {x: marker.x, y: marker.y, width: marker.width, height: marker.height};
        const problems = [];
        if (['x', 'y', 'width', 'height'].some(key => Math.abs(actual[key] - expected[key]) > 1))
            problems.push({markerGeometry: actual, expected});
        const {width, height} = view.layout;
        if (actual.x < -1 || actual.y < -1 || actual.x + actual.width > width + 1 || actual.y + actual.height > height + 1)
            problems.push({markerOutsideCanvas: actual, canvas: [width, height]});
        return problems;
    }

    _extraUi(before) {
        return Main.layoutManager.uiGroup.get_children().filter(child => !before.ui.includes(child));
    }

    // D03-A: records the binding's reorder calls while `body(calls)` runs. The
    // recorders are own properties of the current binding instance (a new object
    // after every re-enable) that shadow the prototype methods and still call them,
    // so the product's drop takes its normal path. They are removed in every case,
    // also when a check inside `body` throws.
    async _countingMoves(body) {
        const binding = this._binding();
        const names = ['moveWorkspace', 'moveWorkspaceToNewColumn'];
        if (!binding || names.some(name => Object.hasOwn(binding, name) || typeof binding[name] !== 'function'))
            throw new Error('Binding reorder methods cannot be counted (no binding, or an own property is left)');
        const calls = [];
        try {
            for (const name of names) {
                const original = binding[name];
                binding[name] = (...args) => {
                    calls.push({name, args});
                    return original.apply(binding, args);
                };
            }
            return await body(calls);
        } finally {
            for (const name of names)
                delete binding[name];
        }
    }

    // The one binding call a drop on `target` makes for `workspaceId`, or null when
    // it makes none (`unchanged`, no target).
    _expectedCall(workspaceId, target) {
        if (target?.kind === 'workspace')
            return {name: 'moveWorkspace', args: [workspaceId, target.columnId, target.index]};
        if (target?.kind === 'newColumn')
            return {name: 'moveWorkspaceToNewColumn', args: [workspaceId, target.gapIndex]};
        return null;
    }

    _checkCalls(name, calls, expected) {
        const want = expected === null ? [] : [expected];
        this._check(JSON.stringify(calls) === JSON.stringify(want),
            expected === null
                ? `${name}: no binding reorder call (moveWorkspace, moveWorkspaceToNewColumn)`
                : `${name}: exactly one binding call, ${expected.name} with the shown target`,
            {calls, expected: want});
    }

    // Q6/D03-A: while a grab is held nothing changes; snapshot and native order are
    // as right before the grab began, and the binding has not been called yet.
    _checkGrabChangesNothing(label, before, calls) {
        const now = this._modelState();
        this._check(now.snapshot === before.snapshot && now.layout === before.layout && calls.length === 0,
            `${label}: snapshot and native order as before the grab, no binding reorder call yet`,
            {stacks: now.stacks, stacksBefore: before.stacks, layout: now.layout, layoutBefore: before.layout, calls});
    }

    async _focusTile(name, focus) {
        const view = this._view();
        const id = this._id(focus);
        await this._waitFor(() => this._mapSettled(), 2000);
        view.tiles.get(id)?.grab_key_focus();
        await this._waitFor(() => view.focusedWorkspaceId === id, 1000);
        this._checkFocus(`${name}: programmatic grab_key_focus on ${focus}'s tile`, id);
    }

    // Q6 with real keys: hold Left Ctrl, tap each key (evdev code) and await
    // `afterTap(index)` while Ctrl is still down, then `whileHeld()`, then release
    // Ctrl. Ctrl is released even if a check fails, so no modifier stays down.
    async _withCtrl(keys, afterTap = null, whileHeld = null) {
        const notify = (key, state) => this._keyboard?.notify_key(GLib.get_monotonic_time(), key, state);
        notify(KEY.LEFTCTRL, Clutter.KeyState.PRESSED);
        try {
            await this._wait(60);
            for (const [index, key] of keys.entries()) {
                notify(key, Clutter.KeyState.PRESSED);
                await this._wait(40);
                notify(key, Clutter.KeyState.RELEASED);
                if (afterTap)
                    await afterTap(index);
                else
                    await this._wait(150);
            }
            if (whileHeld)
                await whileHeld();
        } finally {
            notify(KEY.LEFTCTRL, Clutter.KeyState.RELEASED);
        }
        await this._wait(100);
    }

    // One tap while Ctrl is held. Arrows: still a keyboard grab of `id`, and the
    // target changed to `tap.expect` with a matching mark. Escape: grab cancelled,
    // map open. Return: swallowed, nothing activated, grab and target unchanged.
    // After every tap: model and native order as `before` (captured right before
    // Ctrl went down) and no binding call recorded in `calls` (_countingMoves).
    async _checkTap(label, id, tap, previous, before, calls) {
        const view = this._view();
        if (tap.key === KEY.ESC) {
            const cancelled = await this._waitFor(() => view.reorder === null, 1000);
            const state = this._ov();
            this._check(cancelled && view.marker === null && state.map && state.stage === 2,
                `${label}: Escape with Ctrl held cancels the keyboard grab, no mark, map stays open (stage 2)`,
                {reorder: view.reorder, marker: view.marker !== null, ...state});
        } else if (tap.key === KEY.ENTER) {
            await this._wait(250);
            const state = this._ov();
            this._check(view.reorder?.kind === 'keyboard' && JSON.stringify(view.reorder.target) === previous &&
                state.visible && state.map && state.stage === 2 && this._layout() === before.layout,
            `${label}: Ctrl+Return during the grab activates nothing; overview, map and grab stay`,
            {reorder: view.reorder, layout: this._layout(), ...state});
        } else {
            await this._waitFor(() => JSON.stringify(view.reorder?.target ?? null) !== previous, 1000);
            await this._wait(30);
            const reorder = view.reorder;
            const target = reorder?.target ?? null;
            const problems = [...this._targetProblems(target, tap.expect), ...this._markerProblems(target)];
            this._check(reorder?.kind === 'keyboard' && reorder.workspaceId === id && JSON.stringify(target) !== previous &&
                problems.length === 0,
            `${label}: keyboard grab, target changes to ${this._describeTarget(tap.expect)}`,
            {reorder, previous: JSON.parse(previous), problems});
        }
        this._checkGrabChangesNothing(label, before, calls);
    }

    // A keyboard reorder: focus a tile, hold Ctrl, tap, release. `result` null means
    // nothing may change; otherwise the hard-coded stacks and native layout.
    async _keyboardReorder(c) {
        const name = `reorder keyboard: ${c.name}`;
        const view = this._view();
        const id = this._id(c.focus);
        await this._focusTile(name, c.focus);
        const workspace = this._windows.get(c.focus).get_workspace();
        const residents = this._probeNames(workspace);
        await this._countingMoves(async calls => {
            const before = this._modelState();
            let previous = 'null';
            await this._withCtrl(c.taps.map(tap => tap.key), async index => {
                const tap = c.taps[index];
                await this._checkTap(`${name}: tap ${index + 1} (Ctrl+${tap.label})`, id, tap, previous, before, calls);
                previous = JSON.stringify(view.reorder?.target ?? null);
            });
            if (c.result === null) {
                await this._wait(300);
                const after = this._modelState();
                this._check(view.reorder === null && after.snapshot === before.snapshot && after.layout === before.layout,
                    `${name}: releasing Ctrl changes nothing (snapshot and native order unchanged)`,
                    {reorder: view.reorder, before: before.stacks, after: after.stacks, layout: after.layout});
                this._checkCalls(`${name}: releasing Ctrl`, calls, null);
            } else {
                await this._waitFor(() => this._stacks() === c.result.stacks && this._layout() === c.result.layout, 2000);
                this._check(view.reorder === null, `${name}: releasing Ctrl ends the grab`, view.reorder);
                // `previous` is the target shown when Ctrl went up.
                this._checkCalls(`${name}: releasing Ctrl drops`, calls, this._expectedCall(id, JSON.parse(previous)));
                this._checkModel(`${name}: releasing Ctrl drops`, c.result.stacks, c.result.layout);
                this._check(this._windows.get(c.focus).get_workspace() === workspace && this._probeNames(workspace) === residents,
                    `${name}: ${c.focus}'s workspace keeps its Meta.Workspace object and its windows`, this._probeNames(workspace));
            }
        });
        await this._waitFor(() => this._mapSettled() && view.focusedWorkspaceId === id &&
            Object.values(this._mapProblems()).every(list => list.length === 0), 2000);
        this._checkMapMatches(`${name}: tiles follow the snapshot`);
        this._checkFocus(`${name}: focus stays on ${c.focus}'s tile`, id);
        this._checkOv(`${name}: map stays open`, {map: true, stage: 2});
    }

    // Programmatic pointer drag through the view's probe entry points (the same
    // path as real pointer events): dragBegin on the centre of `dragged`'s tile.
    // `calls` records binding calls (_countingMoves) for _dragMove and _dragFinish.
    async _dragStart(name, dragged, calls) {
        const view = this._view();
        const id = this._id(dragged);
        const settled = await this._waitFor(() => this._mapSettled(), 2000);
        const before = {modal: Main.modalCount, action: Main.actionMode, ui: Main.layoutManager.uiGroup.get_children(),
            ...this._modelState()};
        const tile = view.layout.tiles.find(candidate => candidate.workspaceId === id);
        const centre = {x: tile.x + tile.width / 2, y: tile.y + tile.height / 2};
        const began = settled && view.dragBegin(id, centre);
        const extra = this._extraUi(before);
        const actor = extra[0] ?? null;
        const button = view.tiles.get(id);
        const state = {began, settled, reorder: view.reorder, actionMode: Main.actionMode, actionBefore: before.action,
            modal: Main.modalCount, modalBefore: before.modal, extraUiChildren: extra.length,
            eventActorSize: actor ? [actor.width, actor.height] : null,
            focusOnEventActor: actor !== null && global.stage.get_key_focus() === actor,
            dragging: button?.has_style_class_name('dragging') ?? null, marker: this._markerProblems(view.reorder?.target)};
        this._check(began && view.reorder?.kind === 'pointer' && view.reorder.workspaceId === id &&
            view.reorder.target.kind === 'unchanged' && state.marker.length === 0 &&
            before.action === Shell.ActionMode.OVERVIEW && Main.actionMode === Shell.ActionMode.NONE &&
            Main.modalCount === before.modal + 1 && extra.length === 1 && actor.width === 0 && actor.height === 0 &&
            state.focusOnEventActor && state.dragging,
        `${name}: dragBegin on the centre of ${dragged}'s tile (programmatic) starts a pointer drag: action mode NONE ` +
            '(OVERVIEW before), one more modal, key focus on a new 0x0 event actor in uiGroup, tile dimmed, no mark',
        state);
        return {id, dragged, centre, before, calls, workspace: this._windows.get(dragged).get_workspace(),
            residents: this._probeNames(this._windows.get(dragged).get_workspace())};
    }

    _dragMove(name, start, to, expect) {
        const view = this._view();
        const point = this._point(to, start);
        const viewport = this._canvasToViewport(point);
        const moved = view.dragMotion(point);
        const target = view.reorder?.target ?? null;
        const [allocWidth, allocHeight] = view.actor.get_allocation_box().get_size();
        const inside = viewport.x >= 0 && viewport.y >= 0 && viewport.x < allocWidth && viewport.y < allocHeight;
        const resolved = inside ? this._geometry.resolveDrop(view.layout, start.id, point) : {kind: 'unchanged'};
        const problems = [...this._targetProblems(target, expect), ...this._markerProblems(target)];
        this._check(moved && view.reorder?.kind === 'pointer' && problems.length === 0 &&
            JSON.stringify(target) === JSON.stringify(resolved),
        `${name}: dragMotion to ${this._describePoint(to)} (programmatic): target ${this._describeTarget(expect)}, ` +
            'equal to resolveDrop, mark at its marker rectangle',
        {point, viewport, inside, target, resolved, problems,
            actorSize: [view.actor.width, view.actor.height], allocation: view.actor.get_allocation_box().get_size(),
            canvasOffset: this._canvasOffset()});
        this._checkGrabChangesNothing(`${name}: after dragMotion to ${this._describePoint(to)}`, start.before, start.calls);
    }

    _checkReleased(name, start) {
        const view = this._view();
        const extra = this._extraUi(start.before);
        const state = {reorder: view?.reorder ?? null, marker: Boolean(view?.marker), modal: Main.modalCount,
            modalBefore: start.before.modal, actionMode: Main.actionMode, actionBefore: start.before.action,
            extraUiChildren: extra.length};
        this._check(state.reorder === null && !state.marker && state.modal === state.modalBefore &&
            state.actionMode === state.actionBefore && extra.length === 0,
        `${name}: grab released: modal count and action mode as before the drag, no event actor left in uiGroup, no mark`,
        state);
    }

    async _dragFinish(name, start, end, outcome, result) {
        const view = this._view();
        const layoutBefore = view.layout;
        const point = end === null ? null : this._point(end, start);
        // A drop acts on the target of the release point (every point here lies in
        // the map's visible area); anything but `moved` makes no binding call.
        const expectedCall = outcome === 'moved' && point !== null
            ? this._expectedCall(start.id, this._geometry.resolveDrop(view.layout, start.id, point)) : null;
        const got = view.dragEnd(point);
        const call = end === null ? 'dragEnd(null)' : `dragEnd at ${this._describePoint(end)}`;
        this._check(got === outcome, `${name}: ${call} (programmatic) returns ${outcome}`,
            {got, point});
        this._checkCalls(`${name}: ${call}`, start.calls, expectedCall);
        this._checkReleased(name, start);
        if (result === null) {
            await this._wait(200);
            const after = this._modelState();
            this._check(after.snapshot === start.before.snapshot && after.layout === start.before.layout,
                `${name}: no binding change (snapshot and native order unchanged)`, {stacks: after.stacks, layout: after.layout});
            return;
        }
        await this._waitFor(() => this._stacks() === result.stacks && this._layout() === result.layout, 2000);
        this._checkModel(`${name}: drop`, result.stacks, result.layout);
        this._check(this._windows.get(start.dragged).get_workspace() === start.workspace &&
            this._probeNames(start.workspace) === start.residents,
        `${name}: the moved workspace keeps its Meta.Workspace object and its windows`, this._probeNames(start.workspace));
        await this._waitFor(() => view.layout !== layoutBefore && this._mapSettled() &&
            Object.values(this._mapProblems()).every(list => list.length === 0), 2000);
        this._checkMapMatches(`${name}: redrawn after the drop`);
        this._checkOv(`${name}: map stays open after the drop`, {map: true, stage: 2});
    }

    async _pointerReorder(c) {
        const name = `reorder pointer: ${c.name}`;
        await this._countingMoves(async calls => {
            const start = await this._dragStart(name, c.drag, calls);
            for (const [to, expect] of c.moves)
                this._dragMove(name, start, to, expect);
            await this._dragFinish(name, start, c.end, c.outcome, c.result);
        });
    }

    // M3 P5b: whole workspaces reordered in the stack map, by keyboard with real
    // keys (Q6) and by pointer through the view's probe entry points. Every expected
    // structure is hard-coded; the product geometry module (resolveDrop,
    // markerRect) is used only to compare the shown target and mark.
    async _reorderScenario(windows) {
        this._windows = windows;
        this._report.reorderSections = [];
        let sectionStart = GLib.get_monotonic_time();
        const section = label => {
            const now = GLib.get_monotonic_time();
            this._report.reorderSections.push({section: label, seconds: Math.round((now - sectionStart) / 1e5) / 10});
            sectionStart = now;
        };
        await this._buildShape(windows);
        section('build 4/2/1');
        const path = Main.extensionManager.lookup(PRODUCT).path;
        this._geometry = await import(GLib.filename_to_uri(`${path}/map/stackMapLayout.js`, null));
        this._check(typeof this._geometry.resolveDrop === 'function' && typeof this._geometry.markerRect === 'function',
            'reorder: product geometry module loaded (resolveDrop, markerRect)');
        const id = name => this._id(name);
        const ws = (column, index) => ({kind: 'workspace', column, index});
        const gap = gapIndex => ({kind: 'newColumn', gapIndex});
        const UNCHANGED = {kind: 'unchanged'};
        const up = expect => ({key: KEY.UP, label: 'Up', expect});
        const down = expect => ({key: KEY.DOWN, label: 'Down', expect});
        const right = expect => ({key: KEY.RIGHT, label: 'Right', expect});
        const escape = () => ({key: KEY.ESC, label: 'Escape', expect: null});
        const enter = () => ({key: KEY.ENTER, label: 'Return', expect: null});
        this._checkModel('reorder: 4/2/1 start', 'P,S,R,Q / U,T / V', 'P|S|R|Q*|U|T|V|_');

        // (a) Keyboard (Q6), real keys on 4/2/1. Spot checks first: without Ctrl and
        // with Ctrl+Shift, arrows move focus as in P5a and start no grab.
        await this._openReorderMap('reorder: first entry');
        const view = this._view();
        await this._focusMap();
        this._checkFocus('reorder: keyboard focus enters on active Q', id('Q'));
        await this._press('arrowDown', 250);
        this._checkFocus('reorder keyboard: without Ctrl, Down moves focus from Q to R (as in P5a)', id('R'));
        this._check(view.reorder === null, 'reorder keyboard: without Ctrl, Down starts no grab', view.reorder);
        await this._press('ctrlShiftDown', 250, async () => {
            // Bounded well below the 500 ms key repeat delay, so Down is not repeated.
            await this._waitFor(() => view.focusedWorkspaceId === id('S'), 300);
            this._check(view.reorder === null && view.marker === null,
                'reorder keyboard: Ctrl+Shift+Down starts no grab (checked while the keys are held)',
                {reorder: view.reorder, marker: view.marker !== null});
        });
        this._checkFocus('reorder keyboard: Ctrl+Shift+Down moves focus like a modified arrow (R to S)', id('S'));
        this._checkModel('reorder keyboard: spot checks change nothing', 'P,S,R,Q / U,T / V', 'P|S|R|Q*|U|T|V|_');

        for (const c of [
            {name: 'P up two places within its stack', focus: 'P', taps: [up(ws('P', 1)), up(ws('P', 2))],
                result: {stacks: 'S,R,P,Q / U,T / V', layout: 'S|R|P|Q*|U|T|V|_'}},
            {name: 'active Q from the top below the base becomes the new base (Q1)', focus: 'Q',
                taps: [down(ws('Q', 2)), down(ws('Q', 1)), down(ws('Q', 0))],
                result: {stacks: 'Q,S,R,P / U,T / V', layout: 'Q*|S|R|P|U|T|V|_'}},
            {name: 'R into stack 2 between U and T', focus: 'R', taps: [right(gap(1)), right(ws('U', 2)), down(ws('U', 1))],
                result: {stacks: 'Q,S,P / U,R,T / V', layout: 'Q*|S|P|U|R|T|V|_'}},
            {name: 'S into the gap between stacks 2 and 3 becomes a new stack (Q2)', focus: 'S',
                taps: [right(gap(1)), right(ws('U', 1)), right(gap(2))],
                result: {stacks: 'Q,P / U,R,T / S / V', layout: 'Q*|P|U|R|T|S|V|_'}},
            {name: 'T into the right outer gap', focus: 'T',
                taps: [right(gap(2)), right(ws('S', 1)), right(gap(3)), right(ws('V', 1)), right(gap(4))],
                result: {stacks: 'Q,P / U,R / S / V / T', layout: 'Q*|P|U|R|S|V|T|_'}},
            {name: 'S, alone in its stack, onto V: the emptied stack disappears', focus: 'S',
                taps: [right(ws('V', 0)), up(ws('V', 1))],
                result: {stacks: 'Q,P / U,R / V,S / T', layout: 'Q*|P|U|R|V|S|T|_'}},
            {name: 'V up and back to its own place', focus: 'V', taps: [up(ws('V', 1)), down(UNCHANGED)], result: null},
            {name: 'Escape while Ctrl is held', focus: 'U', taps: [up(ws('U', 1)), escape()], result: null},
            {name: 'Ctrl+Return during the grab, then R below U', focus: 'R', taps: [down(ws('U', 0)), enter()],
                result: {stacks: 'Q,P / R,U / V,S / T', layout: 'Q*|P|R|U|V|S|T|_'}},
        ])
            await this._keyboardReorder(c);

        // Without Ctrl the keys behave as in P5a again.
        await this._press('arrowRight', 250);
        this._checkFocus('reorder keyboard: after the grabs, Right without Ctrl moves focus from R to V (as in P5a)', id('V'));
        await this._press('enter', 300);
        this._check(await this._waitFor(() => !Main.overview.visible && Main.modalCount === 0),
            'reorder keyboard: after the grabs, Return without Ctrl activates V and closes the overview (as in P5a)', this._ov());
        await this._wait(300);
        this._checkModel('reorder keyboard: V active after Return', 'Q,P / R,U / V,S / T', 'Q|P|R|U|V*|S|T|_');
        section('keyboard');

        // (b) External change during a keyboard grab: window T joins S's workspace;
        // GNOME removes T's emptied workspace. The grab ends; only that change applies.
        await this._openReorderMap('reorder: external change during a keyboard grab');
        await this._focusMap();
        this._checkFocus('reorder keyboard external: focus enters on active V', id('V'));
        const modalBeforeKeyboard = Main.modalCount;
        await this._countingMoves(async calls => {
            const before = this._modelState();
            await this._withCtrl([KEY.UP], async () => {
                await this._checkTap('reorder keyboard external: Ctrl+Up', id('V'), up(ws('V', 1)), 'null', before, calls);
            }, async () => {
                windows.get('T').change_workspace(windows.get('S').get_workspace());
                const cancelled = await this._waitFor(() => view.reorder === null && this._layout() === 'Q|P|R|U|V*|ST|_', 3000);
                this._check(cancelled && view.marker === null && Main.modalCount === modalBeforeKeyboard,
                    'reorder keyboard external: moving window T onto S\'s workspace during the grab (Ctrl held) cancels it; ' +
                    'modal count as before',
                    {reorder: view.reorder, marker: view.marker !== null, modal: Main.modalCount, before: modalBeforeKeyboard,
                        layout: this._layout()});
                this._checkModel('reorder keyboard external: only the window move applies (GNOME removed T\'s emptied workspace)',
                    'Q,P / R,U / V,ST', 'Q|P|R|U|V*|ST|_');
            });
            await this._wait(200);
            this._check(view.reorder === null && this._stacks() === 'Q,P / R,U / V,ST' && this._layout() === 'Q|P|R|U|V*|ST|_',
                'reorder keyboard external: releasing Ctrl afterwards changes nothing', {reorder: view.reorder, stacks: this._stacks()});
            this._checkCalls('reorder keyboard external: external change and releasing Ctrl', calls, null);
        });
        section('keyboard external change');

        // (c) Pointer drags (programmatic). Stacks of at most two fit into the map, so
        // no point lies in an edge band of an overflowing map.
        for (const c of [
            {name: 'U into a new stack in the gap between stacks 1 and 2 (Q2)', drag: 'U',
                moves: [[{slot: ['Q', 0]}, ws('Q', 0)], [{gap: 1}, gap(1)]], end: {gap: 1}, outcome: 'moved',
                result: {stacks: 'Q,P / U / R / V,ST', layout: 'Q|P|U|R|V*|ST|_'}},
            {name: 'S\'s workspace (S, T) below V within its stack', drag: 'S',
                moves: [[{gap: 4}, gap(4)], [{slot: ['V', 0]}, ws('V', 0)]], end: {slot: ['V', 0]}, outcome: 'moved',
                result: {stacks: 'Q,P / U / R / ST,V', layout: 'Q|P|U|R|ST|V*|_'}},
            {name: 'R, alone in its stack, onto U: the emptied stack disappears', drag: 'R',
                moves: [[{gap: 2}, UNCHANGED], [{slot: ['U', 1]}, ws('U', 1)]], end: {slot: ['U', 1]}, outcome: 'moved',
                result: {stacks: 'Q,P / U,R / ST,V', layout: 'Q|P|U|R|ST|V*|_'}},
            {name: 'Q released on its own place', drag: 'Q', moves: [[{slot: ['Q', 2]}, ws('Q', 1)], [{own: true}, UNCHANGED]],
                end: {own: true}, outcome: 'unchanged', result: null},
            {name: 'P released without a point', drag: 'P', moves: [[{slot: ['U', 0]}, ws('U', 0)]],
                end: null, outcome: 'cancelled', result: null},
            {name: 'V released outside the map', drag: 'V', moves: [[{gap: 0}, gap(0)], [{outside: true}, UNCHANGED]],
                end: {outside: true}, outcome: 'cancelled', result: null},
        ])
            await this._pointerReorder(c);
        this._checkModel('reorder pointer: after the pointer cases', 'Q,P / U,R / ST,V', 'Q|P|U|R|ST|V*|_');
        section('pointer');

        // (d) External change during a pointer drag: window S moves from its
        // workspace (S, T) to Q's; both stay occupied, so the snapshot does not change
        // and only the binding's window notification can cancel the drag.
        await this._countingMoves(async calls => {
            const name = 'reorder pointer external';
            const binding = this._binding();
            const start = await this._dragStart(name, 'P', calls);
            this._dragMove(name, start, {slot: ['U', 1]}, ws('U', 1));
            // Counted from the move until the layout settled (plus a pause for late ones).
            const notified = {subscribe: 0, subscribeWindows: 0};
            const unsubscribe = binding.subscribe(() => notified.subscribe++);
            const unsubscribeWindows = binding.subscribeWindows(() => notified.subscribeWindows++);
            let endedAtOnce;
            let cancelled;
            try {
                windows.get('S').change_workspace(windows.get('Q').get_workspace());
                // Read before any await: Mutter emits window-removed/added within
                // change_workspace(), and the binding notifies synchronously.
                endedAtOnce = view.reorder === null;
                cancelled = await this._waitFor(() => view.reorder === null && this._layout() === 'QS|P|U|R|T|V*|_', 3000);
                await this._wait(200);
            } finally {
                unsubscribe();
                unsubscribeWindows();
            }
            this._check(endedAtOnce, `${name}: the drag has ended when change_workspace() returns (no await)`,
                {reorder: view.reorder});
            this._check(cancelled, `${name}: moving window S to Q's workspace during the drag cancels it`,
                {reorder: view.reorder, layout: this._layout()});
            this._check(notified.subscribeWindows > 0 && notified.subscribe === 0,
                `${name}: only the binding's window notification fired (subscribeWindows), no snapshot notification (subscribe)`,
                notified);
            this._checkReleased(name, start);
            this._check(JSON.stringify(this._binding().model.snapshot) === start.before.snapshot,
                `${name}: snapshot unchanged (window-only change), no reorder applied`, this._stacks());
            this._checkModel(`${name}: only the window move applies`, 'QS,P / U,R / T,V', 'QS|P|U|R|T|V*|_');
            this._check(view.dragEnd(this._point({slot: ['U', 1]}, start)) === 'cancelled' &&
                this._layout() === 'QS|P|U|R|T|V*|_',
            `${name}: a later dragEnd returns cancelled and changes nothing`, this._layout());
            this._checkCalls(`${name}: external change and the later dragEnd`, calls, null);
        });
        // The last intended window move: from here on every window keeps its workspace.
        const homes = new Map([...windows].map(([name, window]) => [name, window.get_workspace()]));
        section('pointer external change');

        // (e) Repetition: drops and cancels by pointer and keyboard in turn.
        await this._pointerReorder({name: 'repeat 1: P below QS', drag: 'P', moves: [[{slot: ['Q', 0]}, ws('Q', 0)]],
            end: {slot: ['Q', 0]}, outcome: 'moved', result: {stacks: 'P,QS / U,R / T,V', layout: 'P|QS|U|R|T|V*|_'}});
        await this._pointerReorder({name: 'repeat 2: U released without a point', drag: 'U',
            moves: [[{slot: ['T', 1]}, ws('T', 1)]], end: null, outcome: 'cancelled', result: null});
        await this._keyboardReorder({name: 'repeat 3: R below U', focus: 'R', taps: [down(ws('U', 0))],
            result: {stacks: 'P,QS / R,U / T,V', layout: 'P|QS|R|U|T|V*|_'}});
        await this._keyboardReorder({name: 'repeat 4: T cancelled with Escape', focus: 'T', taps: [up(ws('T', 1)), escape()],
            result: null});
        await this._pointerReorder({name: 'repeat 5: P back on top of QS', drag: 'P', moves: [[{slot: ['P', 2]}, ws('P', 1)]],
            end: {slot: ['P', 2]}, outcome: 'moved', result: {stacks: 'QS,P / R,U / T,V', layout: 'QS|P|R|U|T|V*|_'}});
        await this._countingMoves(async calls => {
            // A real Escape key during a pointer drag reaches the drag's event actor.
            const name = 'reorder pointer: repeat 6: R cancelled by a real Escape key';
            const start = await this._dragStart(name, 'R', calls);
            this._dragMove(name, start, {gap: 0}, gap(0));
            await this._press('escape', 200);
            this._checkReleased(name, start);
            this._check(this._modelState().snapshot === start.before.snapshot && this._layout() === start.before.layout,
                `${name}: nothing moved`, this._stacks());
            this._checkCalls(`${name}: Escape`, calls, null);
            this._checkOv(`${name}: Escape ends only the drag; the map stays open`, {map: true, stage: 2});
        });
        section('repetition');

        // (f) The map leaves the screen during a grab: Main.overview.hide().
        await this._countingMoves(async calls => {
            const name = 'reorder pointer: overview hidden during the drag';
            const start = await this._dragStart(name, 'R', calls);
            this._dragMove(name, start, {gap: 0}, gap(0));
            Main.overview.hide();
            const closed = await this._waitFor(() => !Main.overview.visible && Main.modalCount === 0, 5000);
            const extra = this._extraUi(start.before);
            this._check(closed && view.reorder === null && view.marker === null && extra.length === 0 &&
                Main.actionMode === Shell.ActionMode.NORMAL,
            `${name}: drag cancelled; overview closed with modalCount 0, action mode NORMAL, no event actor left in uiGroup`,
            {reorder: view.reorder, modal: Main.modalCount, actionMode: Main.actionMode, extraUiChildren: extra.length});
            this._checkCalls(`${name}: overview hidden`, calls, null);
            this._checkModel(`${name}: nothing moved`, 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
        });
        await this._openReorderMap('reorder: overview hidden during a keyboard grab');
        await this._focusMap();
        this._checkFocus('reorder keyboard hide: focus enters on active V', id('V'));
        await this._countingMoves(async calls => {
            const before = this._modelState();
            await this._withCtrl([KEY.DOWN], async () => {
                await this._checkTap('reorder keyboard hide: Ctrl+Down', id('V'), down(ws('T', 0)), 'null', before, calls);
            }, async () => {
                Main.overview.hide();
                const closed = await this._waitFor(() => !Main.overview.visible && Main.modalCount === 0, 5000);
                this._check(closed && view.reorder === null && view.marker === null,
                    'reorder keyboard hide: overview hidden during the grab (Ctrl held) cancels it; modalCount 0',
                    {reorder: view.reorder, modal: Main.modalCount, visible: Main.overview.visible});
            });
            this._checkCalls('reorder keyboard hide: overview hidden and releasing Ctrl', calls, null);
        });
        this._checkModel('reorder keyboard hide: nothing moved, also after releasing Ctrl', 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
        section('overview hidden');

        // (f2) The grab loses its tile or the map without the overview closing: key
        // focus moves to another tile (programmatic grab_key_focus) during a keyboard
        // grab; the app grid replaces the map during a pointer drag and during a
        // keyboard grab. Main.overview.selectApp() is the programmatic way from the map
        // into the app grid that --overview verifies; showApps() is verified there
        // only from the desktop.
        await this._openReorderMap('reorder: focus loss during a keyboard grab');
        await this._focusMap();
        this._checkFocus('reorder keyboard focus loss: focus enters on active V', id('V'));
        await this._countingMoves(async calls => {
            const name = 'reorder keyboard focus loss';
            const before = this._modelState();
            await this._withCtrl([KEY.DOWN], async () => {
                await this._checkTap(`${name}: Ctrl+Down`, id('V'), down(ws('T', 0)), 'null', before, calls);
            }, async () => {
                view.tiles.get(id('R'))?.grab_key_focus();
                const cancelled = await this._waitFor(() => view.reorder === null, 1000);
                this._check(cancelled && view.marker === null && view.focusedWorkspaceId === id('R'),
                    `${name}: key focus moved to R's tile during the grab (programmatic grab_key_focus, Ctrl held) ` +
                    'cancels it; no mark',
                    {reorder: view.reorder, marker: view.marker !== null, focused: this._wsName(view.focusedWorkspaceId)});
            });
            await this._wait(200);
            this._checkCalls(`${name}: focus loss and releasing Ctrl`, calls, null);
            this._checkModel(`${name}: nothing moved, also after releasing Ctrl`, 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
            this._checkFocus(`${name}: focus stays on R's tile`, id('R'));
            this._checkOv(`${name}: map stays open`, {map: true, stage: 2});
        });
        const appId = Shell.AppSystem.get_default().get_installed().find(info => info.should_show())?.get_id() ?? null;
        this._check(appId !== null, 'reorder app grid: precondition: an installed app to select', appId);
        await this._countingMoves(async calls => {
            const name = 'reorder pointer: app grid during the drag';
            const start = await this._dragStart(name, 'R', calls);
            this._dragMove(name, start, {gap: 0}, gap(0));
            Main.overview.selectApp(appId);
            await this._waitFor(() => view.reorder === null, 1000);
            this._checkReleased(name, start);
            await this._settle(2, `${name}: app grid`);
            this._checkOv(`${name}: Main.overview.selectApp() (programmatic) shows the app grid instead of the map`,
                {map: false, apps: true, stage: 2});
            this._checkCalls(`${name}: app grid shown`, calls, null);
            this._checkModel(`${name}: nothing moved`, 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
            this._check(view.dragEnd(this._point({gap: 0}, start)) === 'cancelled' && calls.length === 0,
                `${name}: a later dragEnd returns cancelled and calls nothing`, {calls});
        });
        await this._closeOverview();
        await this._openReorderMap('reorder: app grid during a keyboard grab');
        await this._focusMap();
        this._checkFocus('reorder keyboard app grid: focus enters on active V', id('V'));
        await this._countingMoves(async calls => {
            const name = 'reorder keyboard app grid';
            const before = this._modelState();
            const modalBefore = Main.modalCount;
            await this._withCtrl([KEY.DOWN], async () => {
                await this._checkTap(`${name}: Ctrl+Down`, id('V'), down(ws('T', 0)), 'null', before, calls);
            }, async () => {
                Main.overview.selectApp(appId);
                const cancelled = await this._waitFor(() => view.reorder === null, 1000);
                this._check(cancelled && view.marker === null && Main.modalCount === modalBefore,
                    `${name}: Main.overview.selectApp() (programmatic) during the grab (Ctrl held) cancels it; ` +
                    'no mark, modal count as before',
                    {reorder: view.reorder, marker: view.marker !== null, modal: Main.modalCount, modalBefore});
            });
            await this._settle(2, `${name}: app grid`);
            this._checkOv(`${name}: the app grid replaces the map`, {map: false, apps: true, stage: 2});
            this._checkCalls(`${name}: app grid shown and releasing Ctrl`, calls, null);
            this._checkModel(`${name}: nothing moved, also after releasing Ctrl`, 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
        });
        await this._closeOverview();
        section('focus loss and app grid');

        // (g) Disable during a pointer drag: native overview back, no grab left.
        await this._openReorderMap('reorder: disable during a pointer drag');
        // Counted on the binding of this enable; the re-enable below creates a new one.
        await this._countingMoves(async calls => {
            const name = 'reorder pointer: disable during the drag';
            const start = await this._dragStart(name, 'Q', calls);
            this._dragMove(name, start, {slot: ['R', 2]}, ws('R', 2));
            Main.extensionManager.disableExtension(PRODUCT);
            await this._until(() => this._productState() === ExtensionState.INACTIVE, 'disabled during a pointer drag');
            await this._wait(400);
            this._checkNativeOverview('disabled during a pointer drag');
            const extra = this._extraUi(start.before);
            this._check(Main.overview.visible && Main.modalCount === start.before.modal &&
                Main.actionMode === start.before.action && extra.length === 0,
            `${name}: drag grab released (modal count and action mode as before the drag, no event actor left in uiGroup)`,
            {modal: Main.modalCount, modalBefore: start.before.modal, actionMode: Main.actionMode, extraUiChildren: extra.length});
            this._check(this._layout() === 'QS|P|R|U|T|V*|_', `${name}: no reorder applied`, this._layout());
            this._checkCalls(`${name}: disable`, calls, null);
        });
        await this._closeOverview();
        await this._reenable();
        await this._openReorderMap('reorder: after re-enable');
        this._checkModel('reorder: re-enable restores the stacks', 'QS,P / R,U / T,V', 'QS|P|R|U|T|V*|_');
        await this._pointerReorder({name: 'after re-enable: QS on top of P', drag: 'Q', moves: [[{slot: ['P', 2]}, ws('Q', 1)]],
            end: {slot: ['P', 2]}, outcome: 'moved', result: {stacks: 'P,QS / R,U / T,V', layout: 'P|QS|R|U|T|V*|_'}});
        section('disable and re-enable');

        // (h) Edge scrolling (programmatic pointer): one stack of six overflows the map.
        await this._closeOverview();
        const binding = this._binding();
        while (binding.model.snapshot.columns.length > 1) {
            const [first, second] = binding.model.snapshot.columns;
            const moving = second.workspaceIds[0];
            const result = binding.moveWorkspace(moving, first.id, first.workspaceIds.length);
            this._check(result?.kind === 'moved', `reorder edge: ${this._wsName(moving)} onto the top of stack 1 (binding)`, result);
            await this._wait(200);
        }
        this._checkModel('reorder edge: one stack of six', 'P,QS,R,U,T,V', 'P|QS|R|U|T|V*|_');
        await this._openReorderMap('reorder: edge scrolling');
        {
            const name = 'reorder edge';
            // A new view since the re-enable; the one from (a) is destroyed.
            const map = this._view();
            const actor = map.actor;
            const v = actor.vadjustment;
            this._check(v.upper > v.page_size + 1, `${name}: precondition: the stack of six overflows the map`,
                {upper: v.upper, pageSize: v.page_size});
            // Programmatic scroll to the middle, so both directions have room.
            v.set_value((v.upper - v.page_size) / 2);
            await this._wait(150);
            const [cx, cy] = this._canvas().get_transformed_position();
            const [ax, ay] = actor.get_transformed_position();
            this._check(Math.abs(ay - cy - v.value) <= 1,
                `${name}: precondition: stage offset of the canvas equals the vertical adjustment`,
                {stageOffset: [ax - cx, ay - cy], value: v.value});
            const band = this._band();
            const mapHeight = actor.get_allocation_box().get_height();
            const offset = this._canvasOffset();
            const candidates = map.layout.tiles.map(tile => ({tile, y: tile.y + tile.height / 2 - offset.y}))
                .sort((a, b) => Math.abs(a.y - mapHeight / 2) - Math.abs(b.y - mapHeight / 2));
            const chosen = candidates[0];
            const dragged = [...windows.keys()].find(key => this._id(key) === chosen.tile.workspaceId);
            this._check(chosen.y > band && chosen.y < mapHeight - band && dragged !== undefined,
                `${name}: precondition: the dragged tile's centre lies outside the edge bands`,
                {centreY: chosen.y, band, height: mapHeight, dragged});
            await this._countingMoves(async calls => {
                const start = await this._dragStart(name, dragged, calls);
                const x = start.centre.x - this._canvasOffset().x;
                const scrollWhile = async (label, viewportY, ms) => {
                    map.dragMotion(this._viewportToCanvas({x, y: viewportY}));
                    await this._wait(50);
                    const from = v.value;
                    await this._wait(ms);
                    const result = {from, to: v.value};
                    this._checkGrabChangesNothing(`${name}: after dragMotion ${label}`, start.before, calls);
                    return result;
                };
                const top = await scrollWhile('4 px below the top edge', 4, 300);
                this._check(top.to < top.from - 1, `${name}: pointer 4 px below the top edge scrolls up (programmatic)`, top);
                const bottom = await scrollWhile('4 px above the bottom edge', mapHeight - 4, 300);
                this._check(bottom.to > bottom.from + 1,
                    `${name}: pointer 4 px above the bottom edge scrolls down (programmatic)`, bottom);
                const outside = await scrollWhile('three bands below the map', mapHeight + 3 * band, 300);
                this._check(Math.abs(outside.to - outside.from) < 0.5 && map.reorder?.target.kind === 'unchanged' &&
                    this._markerProblems(map.reorder.target).length === 0,
                `${name}: pointer three bands below the map stops scrolling; no mark`, {...outside, target: map.reorder?.target});
                this._check(map.dragEnd(null) === 'cancelled', `${name}: dragEnd(null) (programmatic) returns cancelled`);
                this._checkCalls(`${name}: dragEnd(null)`, calls, null);
                const afterEnd = v.value;
                await this._wait(300);
                this._check(Math.abs(v.value - afterEnd) < 0.5, `${name}: scrolling stops after the drag (timer gone)`,
                    {afterEnd, later: v.value});
                this._checkReleased(name, start);
                this._checkModel(`${name}: nothing moved`, 'P,QS,R,U,T,V', 'P|QS|R|U|T|V*|_');
            });
        }
        section('edge scrolling');

        // (i) Nothing lost.
        await this._closeOverview();
        this._check(Main.modalCount === 0 && !Main.overview.visible, 'reorder: no input grab remains after closing',
            {modal: Main.modalCount, visible: Main.overview.visible});
        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'reorder: all probe windows still exist');
        const movedWindows = [...windows].filter(([name, window]) => window.get_workspace() !== homes.get(name))
            .map(([name]) => name);
        this._check(movedWindows.length === 0,
            'reorder: every window keeps its workspace object since the last intended window move (S to Q)',
            {moved: movedWindows});
        this._checkModel('reorder: final', 'P,QS,R,U,T,V', 'P|QS|R|U|T|V*|_');
        section('final');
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
        const mode = GLib.getenv('WORKSPACE_EXTENDER_M2_MODE') ?? 'normal';
        const failureMode = mode === 'failure';
        const names = SEVEN_WINDOW_MODES.includes(mode) ? ['P', 'Q', 'R', 'S', 'T', 'U', 'V'] : ['A', 'B', 'C', 'D'];
        this._report.mode = mode;
        const expectedState = failureMode ? ExtensionState.ERROR : ExtensionState.ACTIVE;
        await this._until(() => this._productState() === expectedState, 'product extension started');
        this._check(true, failureMode ? 'first enable failed (ERROR)' : 'product extension active');
        let windows;
        await this._until(() => {
            windows = new Map(global.get_window_actors().map(actor => actor.meta_window)
                .filter(window => window.get_title()?.startsWith(`${token}:`))
                .map(window => [window.get_title().slice(token.length + 1), window]));
            return names.every(name => windows.has(name));
        }, 'probe windows mapped');
        this._names = new Map([...windows].map(([name, window]) => [window, name]));
        Main.overview.hide();
        await this._until(() => !Main.overview.visible && Main.modalCount === 0, 'no modal overlay');
        const seat = global.stage.context.get_backend().get_default_seat();
        this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        await this._wait(500);
        const start = this._layout();
        this._report.start = start;
        this._check(start === `${names.join('')}*|_`, 'start: one column plus GNOME end workspace', start);
        if (mode === 'shape') {
            await this._shapeScenario(windows);
            return;
        }
        if (mode === 'stacks') {
            await this._stacksScenario(windows);
            return;
        }
        if (mode === 'overview') {
            await this._overviewScenario();
            return;
        }
        if (mode === 'map') {
            await this._mapScenario(windows);
            return;
        }
        if (mode === 'reorder') {
            await this._reorderScenario(windows);
            return;
        }
        if (failureMode) {
            await this._failureScenario();
            return;
        }

        this._checkPanel('one stack at start', {ours: 1, nativeVisible: [false], columns: '1', active: 1,
            label: 'Stack 1 of 1, workspace 1 of 1', first: true, drawn: true});
        // Navigation into the new-column slot creates nothing; back again.
        await this._step('right', 'ABCD|_*');
        this._checkPanel('new-column slot active', {columns: '1/1', active: 1, label: 'New stack'});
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
        this._checkPanel('disable restores native dots', {ours: 0, nativeVisible: [true], columns: null});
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
        if (this._originalForceAnimations !== undefined)
            global.force_animations = this._originalForceAnimations;
    }

    _finish(runtime, passed) {
        this._cleanup();
        this._report.passed = passed;
        this._report.productState = this._productState();
        // Probe run time from enable(), for the session limit (SESSION_TIMEOUT in run.py).
        this._report.elapsedSeconds = (GLib.get_monotonic_time() - this._startedAt) / 1000000;
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        this._cleanup();
    }
}
