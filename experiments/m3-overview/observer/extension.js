import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

const TARGET = 'm3-overview-content@workspace-extender.invalid';
const KEY = {ESC: 1, TAB: 15, A: 30, Z: 44, CTRL: 29, ALT: 56, LEFT: 105, RIGHT: 106, SUPER: 125};

export default class OverviewObserver extends Extension {
    enable() {
        this.runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!this.runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M3 observer requires its isolated runner');
        const [ok, bytes] = GLib.file_get_contents(`${this.runtime}/m0-owner`);
        if (!ok || new TextDecoder().decode(bytes) !== token)
            throw new Error('M3 observer isolation marker does not match');
        this.pending = new Map();
        this.cancelled = false;
        this.report = {shell: Config.PACKAGE_VERSION, checks: [], facts: {},
            limitations: ['Software rendering, one virtual monitor, virtual keyboard.',
                'Synthetic overview gesture progress; no physical touchpad input.',
                'No live thumbnails, workspace changes, window moves or reel scrolling.']};
        this.run(token).then(() => this.finish(true), error => {
            this.report.error = `${error}\n${error?.stack ?? ''}`;
            this.finish(false);
        });
    }

    check(condition, name) {
        this.report.checks.push({name, passed: Boolean(condition)});
        if (!condition)
            throw new Error(name);
    }

    wait(ms) {
        return new Promise((resolve, reject) => {
            if (this.cancelled) {
                reject(new Error('Observer disabled'));
                return;
            }
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this.pending.delete(id);
                resolve();
                return GLib.SOURCE_REMOVE;
            });
            this.pending.set(id, reject);
        });
    }

    async until(predicate, name, timeout = 10000) {
        const deadline = GLib.get_monotonic_time() + timeout * 1000;
        while (!predicate()) {
            if (GLib.get_monotonic_time() > deadline)
                throw new Error(`Timed out: ${name}`);
            await this.wait(25);
        }
    }

    async press(keys, heldAction = null) {
        for (const key of keys) {
            this.keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.PRESSED);
            await this.wait(30);
        }
        if (heldAction)
            await heldAction();
        for (const key of [...keys].reverse()) {
            this.keyboard.notify_key(GLib.get_monotonic_time(), key, Clutter.KeyState.RELEASED);
            await this.wait(30);
        }
        await this.wait(400);
    }

    get target() {
        return Main.extensionManager.lookup(TARGET);
    }

    get integration() {
        return this.target.stateObj.integration;
    }

    async state(value) {
        await this.until(() => Math.abs(this.controls._stateAdjustment.value - value) < 0.001 &&
            !this.controls._stateAdjustment.getStateTransitionParams().transitioning,
        `overview state ${value}`);
        await this.wait(100);
    }

    inventoryUnchanged(name) {
        const manager = global.workspace_manager;
        this.check(manager.n_workspaces === this.workspaces.length &&
            this.workspaces.every((workspace, i) => manager.get_workspace_by_index(i) === workspace) &&
            manager.get_active_workspace() === this.activeWorkspace &&
            this.windows.every(window => global.get_window_actors().some(actor => actor.meta_window === window) &&
                window.get_workspace() === this.windowWorkspaces.get(window)), name);
    }

    restored(name) {
        this.check(this.controls._appDisplay === this.original &&
            this.layout._appDisplay === this.original &&
            this.original.get_parent() === this.controls &&
            this.controls.get_children().every((actor, i) => actor === this.children[i]) &&
            this.controls.get_children().length === this.children.length &&
            this.layout._computeWorkspacesBoxForState === this.layoutMethod &&
            this.display.prepareToEnterOverview === this.prepareMethod &&
            Object.hasOwn(this.layout, '_computeWorkspacesBoxForState') === this.layoutOwn &&
            Object.hasOwn(this.display, 'prepareToEnterOverview') === this.prepareOwn &&
            this.focusItem.name === this.focusName && this.focusItem.iconName === this.focusIcon &&
            Main.ctrlAltTabManager._items.length === this.focusCount,
        `${name}: original objects, methods, actor order and focus records restored`);
        this.inventoryUnchanged(`${name}: workspaces and windows unchanged`);
    }

    async enableTarget() {
        this.check(Main.extensionManager.enableExtension(TARGET), 'experiment can be enabled');
        await this.until(() => this.target.state === ExtensionState.ACTIVE, 'experiment ACTIVE');
        this.check(this.controls._appDisplay !== this.original &&
            this.layout._appDisplay === this.controls._appDisplay, 'both content owners use the same test component');
    }

    async disableTarget(name) {
        const adapter = this.integration;
        const view = adapter.view;
        let destroyed = false;
        view.connect('destroy', () => { destroyed = true; });
        Main.extensionManager.disableExtension(TARGET);
        await this.until(() => this.target.state === ExtensionState.INACTIVE, 'experiment INACTIVE');
        await this.wait(400);
        this.restored(name);
        this.check(!adapter.installed && adapter.signals.length === 0 && adapter.methods.length === 0 &&
            destroyed, `${name}: own UI and connections released`);
    }

    async showPicker() {
        Main.overview.hide();
        await this.until(() => !Main.overview.visible, 'overview closed');
        await this.press([KEY.SUPER]);
        await this.state(1);
        this.check(Main.overview.visible && this.display.visible, 'native first overview stage reachable');
    }

    async showMap() {
        await this.press([KEY.SUPER, KEY.A]);
        await this.state(2);
        const adapter = this.integration;
        this.check(adapter.view.mapped && adapter.view.map.mapped && !this.original.mapped,
            'second overview stage shows the test component');
        this.check(!this.display.visible && !this.display._swipeTracker.enabled &&
            this.display._workspacesViews.length === 0, 'native previews and their tracker are parked');
        this.check(Main.modalCount === 1, 'map uses the existing overview grab');
        const [x, y] = adapter.view.get_transformed_position();
        const [width, height] = adapter.view.get_transformed_size();
        const [, searchY] = this.controls._searchEntryBin.get_transformed_position();
        const [, searchHeight] = this.controls._searchEntryBin.get_transformed_size();
        const [, dashY] = this.controls.dash.get_transformed_position();
        this.report.facts.mapBox = {x, y, width, height};
        this.check(width > 100 && height > 100 && y >= searchY + searchHeight - 1 &&
            y + height <= dashY + 1, 'test component fits between search and dash');
    }

    async gesture(points, target, name) {
        const observed = {};
        const tracker = {confirmSwipe(distance, snapPoints, progress, cancel) {
            Object.assign(observed, {distance, snapPoints, progress, cancel});
        }};
        Main.overview._gestureBegin(tracker);
        for (const progress of points) {
            Main.overview._gestureUpdate(tracker, progress);
            await this.wait(60);
        }
        Main.overview._gestureEnd(tracker, 180, target);
        await this.state(target);
        this.check(observed.snapPoints?.join(',') === '0,1,2', `${name}: native gesture snap points preserved`);
        this.check(target === 1 ? this.display.visible : this.integration.view.map.mapped,
            `${name}: expected component visible after gesture`);
    }

    async run(token) {
        await this.until(() => {
            this.windows = global.get_window_actors().map(actor => actor.meta_window)
                .filter(window => window.get_title()?.startsWith(`${token}:`));
            return this.windows.length === 4;
        }, 'four synthetic windows mapped');
        await this.until(() => Boolean(this.target), 'target extension discovered');
        Main.overview.hide();
        await this.until(() => !Main.overview.visible, 'startup overview hidden');
        await this.wait(700);
        const seat = global.stage.context.get_backend().get_default_seat();
        this.keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        this.controls = Main.overview._overview.controls;
        this.layout = this.controls.layout_manager;
        this.original = this.controls._appDisplay;
        this.display = this.controls._workspacesDisplay;
        this.children = this.controls.get_children();
        this.layoutMethod = this.layout._computeWorkspacesBoxForState;
        this.prepareMethod = this.display.prepareToEnterOverview;
        this.layoutOwn = Object.hasOwn(this.layout, '_computeWorkspacesBoxForState');
        this.prepareOwn = Object.hasOwn(this.display, 'prepareToEnterOverview');
        this.focusItem = Main.ctrlAltTabManager._items.find(item => item.root === this.original);
        this.focusName = this.focusItem.name;
        this.focusIcon = this.focusItem.iconName;
        this.focusCount = Main.ctrlAltTabManager._items.length;
        const manager = global.workspace_manager;
        this.workspaces = Array.from({length: manager.n_workspaces}, (_, i) => manager.get_workspace_by_index(i));
        this.activeWorkspace = manager.get_active_workspace();
        this.windowWorkspaces = new Map(this.windows.map(window => [window, window.get_workspace()]));
        this.originalForceAnimations = global.force_animations;
        global.force_animations = true;
        await this.until(() => St.Settings.get().enable_animations, 'native software animation override active');
        this.report.facts.animationsEnabled = St.Settings.get().enable_animations;
        this.report.facts.forcedSoftwareAnimations = true;
        this.report.facts.initialWorkspaceCount = this.workspaces.length;
        // Parent records all diagnostics that predate any experiment mutation.
        GLib.file_set_contents(`${this.runtime}/baseline-request`, 'ready');
        await this.until(() => GLib.file_test(`${this.runtime}/baseline-ack`, GLib.FileTest.EXISTS),
            'parent captured pre-experiment diagnostics');

        if (GLib.getenv('WORKSPACE_EXTENDER_M3_INJECT_FAILURE') === '1') {
            Main.extensionManager.enableExtension(TARGET);
            await this.until(() => this.target.state === ExtensionState.ERROR, 'injected startup failure');
            this.check(this.target.errors.some(error => error.includes('M3_INJECTED_FAILURE_AFTER_REFERENCES')),
                'injected failure reached the intended mutation boundary');
            this.restored('partial startup failure');
            await this.showPicker();
            await this.press([KEY.SUPER, KEY.A]);
            await this.state(2);
            this.check(this.original.mapped, 'native app raster works after failed startup');
            await this.press([KEY.ESC]);
            await this.state(1);
            this.inventoryUnchanged('failed startup leaves windows and workspaces unchanged');
            return;
        }

        await this.enableTarget();
        await this.showPicker();
        await this.showMap();
        await this.press([KEY.CTRL, KEY.ALT, KEY.TAB], async () => {
            await this.until(() => Boolean(Main.ctrlAltTabManager._popup), 'native Ctrl+Alt+Tab popup');
            const popup = Main.ctrlAltTabManager._popup;
            const index = popup._items.findIndex(item => item.name === 'M3 Stapelkarte');
            this.check(index >= 0, 'native Ctrl+Alt+Tab lists the correctly named test component');
            popup._select(index);
        });
        this.check(this.integration.view.contains(global.stage.get_key_focus()), 'Ctrl+Alt+Tab release focuses test component');
        const firstFocus = global.stage.get_key_focus();
        await this.press([KEY.TAB]);
        this.check(this.integration.view.contains(global.stage.get_key_focus()) &&
            firstFocus !== global.stage.get_key_focus(), 'Tab reaches another visible test control');
        await this.press([KEY.LEFT]);
        this.check(global.stage.get_key_focus() === firstFocus, 'Left reaches the first visible test control');
        await this.press([KEY.RIGHT]);
        this.check(this.integration.view.contains(global.stage.get_key_focus()) &&
            firstFocus !== global.stage.get_key_focus(), 'Right reaches the second visible test control');
        await this.press([KEY.Z]);
        await this.until(() => this.controls.searchController.searchActive && !this.integration.view.visible, 'native search active');
        this.check(this.controls.searchEntry.text === 'z', 'typing opens native search');
        await this.press([KEY.ESC]);
        await this.until(() => !this.controls.searchController.searchActive && this.integration.view.mapped, 'map after search');
        this.check(this.controls.dash.mapped && this.controls.searchEntry.mapped, 'search and dash remain available');
        await this.press([KEY.ESC]);
        await this.state(1);
        this.check(this.display.visible && this.display._swipeTracker.enabled, 'Escape restores native workspace preview and tracker');
        await this.gesture([1.2, 1.6], 1, 'cancelled second-stage gesture');
        await this.gesture([1.3, 1.8], 2, 'completed second-stage gesture');
        const appId = Shell.AppSystem.get_default().get_installed().find(info => info.should_show()).get_id();
        Main.overview.selectApp(appId);
        await this.wait(500);
        this.check(this.original.mapped && this.integration.view.apps && this.focusItem.name === this.focusName,
            'native selectApp routes to retained app component');
        this.integration.view.showMap();
        await this.wait(300);
        this.check(this.integration.view.map.mapped && !this.display._swipeTracker.enabled, 'map can return from native app component');
        this.inventoryUnchanged('overview, keyboard and gesture scenarios preserve inventory');
        await this.disableTarget('disable from map');
        this.check(this.original.mapped, 'original app component visible after disable in stage two');

        for (let cycle = 0; cycle < 2; cycle++) {
            await this.enableTarget();
            await this.showPicker();
            await this.showMap();
            if (cycle === 1) {
                await this.press([KEY.Z]);
                await this.until(() => this.controls.searchController.searchActive, 'search before disable');
            }
            await this.disableTarget(`cycle ${cycle + 1}`);
            if (cycle === 1) {
                this.check(this.controls.searchController.searchActive && this.controls.searchEntry.text === 'z',
                    'disable during search preserves native search');
                await this.press([KEY.ESC]);
            }
        }
        Main.overview.hide();
        await this.until(() => !Main.overview.visible, 'overview closes after restoration');
        this.check(Main.modalCount === 0, 'no input grab remains after restoration');
        this.inventoryUnchanged('final inventory unchanged');
    }

    finish(passed) {
        try {
            if (this.target?.state === ExtensionState.ACTIVE)
                Main.extensionManager.disableExtension(TARGET);
        } catch (error) {
            this.report.cleanupError = String(error);
            passed = false;
        }
        this.cleanup();
        this.report.passed = passed;
        GLib.file_set_contents(`${this.runtime}/result.json`, JSON.stringify(this.report, null, 2));
    }

    cleanup() {
        this.cancelled = true;
        for (const [id, reject] of this.pending ?? []) {
            GLib.source_remove(id);
            reject(new Error('Observer disabled'));
        }
        this.pending?.clear();
        this.keyboard?.run_dispose();
        this.keyboard = null;
        if (this.originalForceAnimations !== undefined)
            global.force_animations = this.originalForceAnimations;
    }

    disable() {
        this.cleanup();
    }
}
