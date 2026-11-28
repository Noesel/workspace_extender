import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// Disposable experiment: observes GNOME's own dynamic workspace cleanup.
// It never removes a workspace and never closes a window; GNOME decides removal.
const SURVIVAL_MS = 1500;
const PERFORMANCE_ROUNDS = 30;

export default class NativeDynamicsProbe extends Extension {
    enable() {
        const runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M2 dynamics probe requires its isolated runner');
        const [exists, bytes] = GLib.file_get_contents(`${runtime}/m0-owner`);
        if (!exists || new TextDecoder().decode(bytes) !== token)
            throw new Error('Isolation marker does not match');

        this._pending = new Map();
        this._cancelled = false;
        this._report = {shell: Config.PACKAGE_VERSION, observations: {}, checks: [], events: []};
        this._step = 'setup';
        this._startedAt = GLib.get_monotonic_time();
        const manager = global.workspace_manager;
        const record = type => (_manager, index) => this._report.events.push({type, index, step: this._step,
            atMs: Math.round((GLib.get_monotonic_time() - this._startedAt) / 1000), count: manager.n_workspaces});
        this._connections = [
            manager.connect('workspace-added', record('added')),
            manager.connect('workspace-removed', record('removed')),
        ];
        this._run(token).then(() => this._finish(runtime, true), error => {
            this._report.error = String(error);
            this._finish(runtime, false);
        });
    }

    // Infrastructure assertions only; GNOME behaviour is recorded, not asserted.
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

    _manager() {
        return global.workspace_manager;
    }

    _workspaces() {
        const manager = this._manager();
        return Array.from({length: manager.n_workspaces}, (_, i) => manager.get_workspace_by_index(i));
    }

    _exists(workspace) {
        return this._workspaces().includes(workspace);
    }

    _layout() {
        const active = this._manager().get_active_workspace();
        return this._workspaces().map(workspace => ({
            active: workspace === active,
            windows: workspace.list_windows()
                .filter(window => this._names.has(window))
                .map(window => this._names.get(window)),
        }));
    }

    // Polls until GNOME removes the workspace or the observation window ends.
    // GNOME's tracker runs before a redraw; an idle headless stage may not redraw,
    // so the forced variant queues a stage redraw on every poll like a live desktop.
    async _observeSurvival(workspace, milliseconds = SURVIVAL_MS, forceRedraw = true) {
        const start = GLib.get_monotonic_time();
        while (GLib.get_monotonic_time() - start < milliseconds * 1000) {
            if (!this._exists(workspace))
                return {survived: false, forceRedraw, removedAfterMs: Math.round((GLib.get_monotonic_time() - start) / 1000)};
            if (forceRedraw)
                global.stage.queue_redraw();
            await this._wait(10);
        }
        return {survived: this._exists(workspace), forceRedraw, observedMs: milliseconds};
    }

    async _observeBoth(workspace) {
        const idle = await this._observeSurvival(workspace, SURVIVAL_MS, false);
        return idle.survived ? {idle, redraw: await this._observeSurvival(workspace)} : {idle};
    }

    _createAt(index, activate) {
        const manager = this._manager();
        const start = GLib.get_monotonic_time();
        const workspace = manager.append_new_workspace(false, global.get_current_time());
        manager.reorder_workspace(workspace, index);
        if (activate)
            workspace.activate(global.get_current_time());
        return {workspace, syncMicros: GLib.get_monotonic_time() - start};
    }

    async _activateHome() {
        this._home.activate(global.get_current_time());
        await this._until(() => this._manager().get_active_workspace() === this._home, 'home active');
    }

    _state(extra = {}) {
        return {...extra, count: this._manager().n_workspaces, layout: this._layout()};
    }

    async _run(token) {
        const manager = this._manager();
        this._check(Meta.prefs_get_dynamic_workspaces(), 'dynamic workspaces enabled in isolated session');
        let windows;
        await this._until(() => {
            windows = new Map(global.get_window_actors()
                .map(actor => actor.meta_window)
                .filter(window => window.get_title()?.startsWith(`${token}:`))
                .map(window => [window.get_title().slice(token.length + 1), window]));
            return ['A', 'B', 'C', 'D'].every(name => windows.has(name));
        }, 'probe windows mapped');
        this._names = new Map([...windows].map(([name, window]) => [window, name]));
        const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(name => windows.get(name));
        this._home = a.get_workspace();
        this._check(this._home && b.get_workspace() === this._home, 'probe windows start on one workspace');
        await this._wait(500);
        const obs = this._report.observations;
        obs.initial = this._state({dialogTransientForA: d.get_transient_for() === a});

        // Setup: B on the trailing spare forms an occupied neighbour, so index 1 is a real middle slot.
        this._step = '0-right-neighbour';
        const spare = this._workspaces().at(-1);
        b.change_workspace(spare);
        await this._wait(SURVIVAL_MS);
        this._right = b.get_workspace();
        obs.rightNeighbour = this._state({newTrailingSpareCreated: this._workspaces().at(-1) !== this._right});
        this._check(this._right.index() === 1 && manager.n_workspaces === 3, 'layout home | B | spare prepared');

        const middle = async (label, prepare, restore, activate = false) => {
            this._step = label;
            const created = this._createAt(1, activate);
            const result = {syncMicros: created.syncMicros, ...prepare?.(created.workspace)};
            await this._wait(50);
            Object.assign(result, await this._observeBoth(created.workspace));
            result.after = this._state();
            restore?.();
            await this._wait(300);
            result.existsAfterRestore = this._exists(created.workspace);
            return {created: created.workspace, result};
        };

        // 1./2. Just-in-time middle workspace: kept while active? removed after leaving?
        const jit = await middle('1-jit-active', () => ({}), null, true);
        obs.activeEmptyMiddle = {...jit.result, stillActive: manager.get_active_workspace() === jit.created};
        this._step = '2-leave-active-empty';
        await this._activateHome();
        obs.afterLeavingActiveEmpty = {...await this._observeBoth(jit.created), after: this._state()};

        // 3. Inactive empty middle workspace (gesture-like gap before activation).
        obs.inactiveEmptyMiddle = (await middle('3-inactive-empty')).result;

        // 4. Which windows make a middle workspace non-empty for GNOME?
        obs.stickyOnly = (await middle('4-sticky', workspace => {
            c.change_workspace(workspace);
            c.stick();
            return {onAllWorkspaces: c.is_on_all_workspaces()};
        }, () => {
            c.unstick();
            c.change_workspace(this._home);
        })).result;
        obs.minimizedOnly = (await middle('5-minimized', workspace => {
            c.change_workspace(workspace);
            c.minimize();
            return {minimized: c.minimized};
        }, () => {
            c.unminimize();
            c.change_workspace(this._home);
        })).result;
        obs.dialogOnly = (await middle('6-dialog', workspace => {
            d.change_workspace(workspace);
            return {dialogMoved: d.get_workspace() === workspace};
        }, () => d.change_workspace(this._home))).result;
        obs.normalWindowOnly = (await middle('7-normal', workspace => {
            c.change_workspace(workspace);
            return {moved: c.get_workspace() === workspace};
        }, () => c.change_workspace(this._home))).result;

        // 8. Cost of create + reorder + activate in the middle, and cleanup after leaving.
        this._step = '8-performance';
        const sync = [];
        const removal = [];
        const keptWhileActive = [];
        let leftBehind = 0;
        for (let round = 0; round < PERFORMANCE_ROUNDS; round++) {
            const created = this._createAt(1, true);
            sync.push(created.syncMicros);
            await this._wait(50);
            keptWhileActive.push(this._exists(created.workspace));
            const leftAt = GLib.get_monotonic_time();
            this._home.activate(global.get_current_time());
            const observed = await this._observeSurvival(created.workspace, 1000);
            if (observed.survived)
                leftBehind++;
            else
                removal.push(Math.round((GLib.get_monotonic_time() - leftAt) / 1000));
        }
        const stats = values => {
            const sorted = [...values].sort((x, y) => x - y);
            return {median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1), min: sorted[0]};
        };
        obs.performance = {rounds: PERFORMANCE_ROUNDS, createReorderActivateMicros: stats(sync),
            keptWhileActive: keptWhileActive.every(Boolean), removedAfterLeaving: removal.length,
            removalAfterLeavingMs: removal.length ? stats(removal) : null, leftBehind, after: this._state()};

        // 9. Does an unrelated window event clean up left-behind middle empties?
        this._step = '9-window-event';
        c.change_workspace(this._right);
        await this._wait(SURVIVAL_MS);
        c.change_workspace(this._home);
        await this._wait(SURVIVAL_MS);
        obs.afterWindowEvent = this._state();

        this._step = 'final';
        obs.final = this._state();
        this._check([a, b, c, d].every(window => global.get_window_actors().some(actor => actor.meta_window === window)),
            'all probe windows still exist');
    }

    _cleanup() {
        this._cancelled = true;
        for (const id of this._connections ?? [])
            global.workspace_manager.disconnect(id);
        this._connections = [];
        for (const [id, reject] of this._pending ?? []) {
            GLib.source_remove(id);
            reject(new Error('Probe disabled'));
        }
        this._pending?.clear();
    }

    _finish(runtime, passed) {
        this._cleanup();
        this._report.passed = passed;
        this._report.pendingSources = this._pending.size;
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        // Never close a window or remove a workspace during extension cleanup.
        this._cleanup();
    }
}
