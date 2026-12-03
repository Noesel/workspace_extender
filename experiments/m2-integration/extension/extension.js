import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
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
const KEY = {ESC: 1, TAB: 15, A: 30, Z: 44, SPACE: 57, LEFTCTRL: 29, LEFTSHIFT: 42, LEFTALT: 56, UP: 103, LEFT: 105, RIGHT: 106,
    DOWN: 108, LEFTMETA: 125};
const COMBOS = {
    right: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.RIGHT],
    left: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.LEFT],
    up: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.UP],
    down: [KEY.LEFTCTRL, KEY.LEFTALT, KEY.DOWN],
    moveRight: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.RIGHT],
    moveLeft: [KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.LEFTALT, KEY.LEFT],
    newColumnRight: [KEY.LEFTMETA, KEY.LEFTCTRL, KEY.LEFTSHIFT, KEY.RIGHT],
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

    // Build stacks of four, two and one workspaces: P|S|R|Q* (base P), U|T, V.
    async _buildShape(windows) {
        await this._wait(1500);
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
        try {
            const [x, y] = Main.panel.statusArea.activities.get_transformed_position();
            const stream = Gio.MemoryOutputStream.new_resizable();
            await new Shell.Screenshot().screenshot_area(Math.max(0, Math.floor(x) - 4), Math.max(0, Math.floor(y)),
                160, Main.panel.height, stream);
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

    async _doubleSuper() {
        // GNOME shifts to stage two when Super comes again while the overview opens.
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
        await this._press('z', 300);
        await this._until(() => this._controls()._searchController.searchActive, 'search from map');
        this._checkOv('typing in the map opens search', {search: true});
        await this._press('escape', 300);
        await this._until(() => !this._controls()._searchController.searchActive, 'search closed');
        await this._wait(300);
        this._checkOv('Escape after search returns to the map', {map: true, stage: 2});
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
        this._check([...windows.values()].every(window => global.get_window_actors().some(a => a.meta_window === window)),
            'all probe windows still exist');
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
        const names = mode === 'shape' || mode === 'stacks' ? ['P', 'Q', 'R', 'S', 'T', 'U', 'V'] : ['A', 'B', 'C', 'D'];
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
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        this._cleanup();
    }
}
