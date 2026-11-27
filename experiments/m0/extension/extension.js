import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// Disposable experiment, deliberately separate from a future workspace model.
export default class WorkspaceProbe extends Extension {
    enable() {
        const runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M0 probe requires its isolated runner');
        const [exists, bytes] = GLib.file_get_contents(`${runtime}/m0-owner`);
        if (!exists || new TextDecoder().decode(bytes) !== token)
            throw new Error('M0 isolation marker does not match');

        this._pending = new Map();
        this._connections = [];
        this._cancelled = false;
        this._report = {
            shell: Config.PACKAGE_VERSION,
            checks: [],
            signals: {},
        };
        this._run(token).then(() => this._finish(runtime, true), error => {
            this._report.error = String(error);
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

    async _until(predicate, name) {
        const deadline = GLib.get_monotonic_time() + 8_000_000;
        while (!predicate()) {
            if (GLib.get_monotonic_time() > deadline)
                throw new Error(`Timed out: ${name}`);
            await this._wait(50);
        }
        this._check(true, name);
    }

    _workspaces() {
        const manager = global.workspace_manager;
        return Array.from({length: manager.n_workspaces}, (_, i) =>
            manager.get_workspace_by_index(i));
    }

    _removeEmpty(workspace) {
        const all = this._workspaces();
        if (!all.includes(workspace))
            throw new Error('Workspace no longer exists');
        if (all.length === 1 || workspace.list_windows().length > 0)
            throw new Error('Refusing to remove occupied or only workspace');
        global.workspace_manager.remove_workspace(workspace, global.get_current_time());
    }

    _expectRefusal(operation, name) {
        let refused = false;
        try {
            operation();
        } catch {
            refused = true;
        }
        this._check(refused, name);
    }

    async _run(token) {
        const manager = global.workspace_manager;
        this._report.wayland = global.context.get_wayland_compositor() !== null;
        this._check(this._report.wayland, 'real Wayland compositor');
        this._check(Config.PACKAGE_VERSION.startsWith('51.'), 'GNOME Shell 51');
        const settings = new Gio.Settings({schema_id: 'org.gnome.mutter'});
        this._check(!settings.get_boolean('dynamic-workspaces'), 'isolated static initial setting');
        for (const signal of ['workspace-added', 'workspace-removed',
            'workspaces-reordered', 'active-workspace-changed']) {
            this._report.signals[signal] = 0;
            const id = manager.connect(signal, () => this._report.signals[signal]++);
            this._connections.push([manager, id]);
        }

        await this._until(() => global.get_window_actors().some(actor =>
            actor.meta_window.get_title() === token), 'owned GTK Wayland window mapped');
        const window = global.get_window_actors().find(actor =>
            actor.meta_window.get_title() === token).meta_window;
        this._check(!window.is_on_all_workspaces(), 'test window belongs to one workspace');
        this._check(manager.n_workspaces === 1, 'one initial native workspace');
        const first = manager.get_workspace_by_index(0);
        this._expectRefusal(() => this._removeEmpty(first), 'only workspace removal refused');
        for (let i = 0; i < 6; i++)
            manager.append_new_workspace(false, global.get_current_time());
        const original = this._workspaces();
        const columns = [original.slice(0, 4), original.slice(4, 6), original.slice(6)];
        const matches = () => {
            const flat = columns.flat();
            return flat.length === manager.n_workspaces &&
                new Set(flat).size === flat.length &&
                flat.every((workspace, i) => workspace === manager.get_workspace_by_index(i));
        };
        this._check(matches(), 'ragged 4/2/1 mapping covers seven native workspaces');
        for (const workspace of original) {
            workspace.activate(global.get_current_time());
            this._check(manager.get_active_workspace() === workspace,
                `activate native workspace ${workspace.index()}`);
            await this._wait(60);
        }
        manager.reorder_workspace(original[6], 1);
        this._check(manager.get_workspace_by_index(1) === original[6], 'native reorder preserves identity');
        original.forEach((workspace, i) => manager.reorder_workspace(workspace, i));
        this._check(matches(), 'original order restored by references');

        const added = manager.append_new_workspace(false, global.get_current_time());
        manager.reorder_workspace(added, 6);
        columns[1].push(added);
        this._check(matches() && columns.map(c => c.length).join('/') === '4/3/1',
            'grow middle column independently');
        window.change_workspace(added);
        await this._until(() => window.get_workspace() === added, 'move real window to newly created workspace');
        this._expectRefusal(() => this._removeEmpty(added), 'occupied workspace removal refused');
        this._check(this._workspaces().includes(added) && window.get_workspace() === added,
            'refusal preserves workspace and window');

        // Simulate an operation outside the logical mapping; no automatic policy is implied.
        manager.reorder_workspace(original[1], 2);
        this._check(!matches(), 'external reorder detected by identity mapping');
        manager.reorder_workspace(original[1], 1);
        this._check(matches(), 'identity mapping valid after explicit reconciliation');
        const removed = columns[0].pop();
        this._removeEmpty(removed);
        this._check(matches(), 'mapping reconciles removal without fixed indices');
        this._expectRefusal(() => this._removeEmpty(removed), 'stale workspace removal refused');
        const emptyActive = columns[2][0];
        emptyActive.activate(global.get_current_time());
        this._removeEmpty(emptyActive);
        columns.pop();
        this._check(matches() && manager.get_active_workspace() !== emptyActive,
            'remove empty active workspace and select native neighbour');

        window.change_workspace(first);
        first.activate(global.get_current_time());
        await this._until(() => window.get_workspace() === first, 'return owned window to initial workspace');
        for (const workspace of this._workspaces().reverse()) {
            if (workspace !== first)
                this._removeEmpty(workspace);
        }
        this._check(manager.n_workspaces === 1, 'remove empty experiment workspaces');

        // This setting is confined to the runner's disposable keyfile backend.
        try {
            settings.set_boolean('dynamic-workspaces', true);
            await this._until(() => manager.n_workspaces >= 2, 'native dynamic mode adds spare workspace');
            const empty = Array.from({length: 4}, () =>
                manager.append_new_workspace(false, global.get_current_time()));
            await this._until(() => empty.some(workspace => !this._workspaces().includes(workspace)),
                'native dynamic mode removes requested empty workspaces');
            await this._wait(300);
            this._report.dynamicRemaining = manager.n_workspaces;
            this._check(window.get_workspace() === first &&
                global.get_window_actors().some(actor => actor.meta_window === window),
            'native cleanup preserves occupied workspace and real window');
        } finally {
            settings.set_boolean('dynamic-workspaces', false);
        }
        for (const workspace of this._workspaces().reverse()) {
            if (workspace !== first)
                this._removeEmpty(workspace);
        }
        this._check(manager.n_workspaces === 1, 'static baseline restored after conflict experiment');
        this._check(Object.values(this._report.signals).every(count => count > 0),
            'native add/remove/reorder/activation signals observed');
    }

    _cleanup() {
        this._cancelled = true;
        for (const [id, reject] of this._pending ?? []) {
            GLib.source_remove(id);
            reject(new Error('Probe disabled'));
        }
        this._pending?.clear();
        for (const [object, id] of this._connections ?? [])
            object.disconnect(id);
        this._connections = [];
    }

    _finish(runtime, passed) {
        this._cleanup();
        this._report.passed = passed;
        this._report.pendingSources = this._pending.size;
        this._report.connectedSignals = this._connections.length;
        GLib.file_set_contents(`${runtime}/result.json`, JSON.stringify(this._report, null, 2));
    }

    disable() {
        this._cleanup();
        // Never close a window or remove a workspace during extension cleanup.
    }
}
