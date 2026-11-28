// GNOME binding for the workspace model (M2.2/M2.5/M2.6).
// Maps native Meta.Workspace objects to model IDs, reconciles native changes and
// executes navigation. Follows decision 0002: GNOME's native dynamic workspaces
// stay active, the binding never removes workspaces and never changes settings.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import {WorkspaceModel, type Direction, type NavigationSettings, type Occupancy,
    type WorkspaceSnapshot} from '../workspaceModel.js';

type Signal = {object: {disconnect(id: number): void}; id: number};

/**
 * What survives a disable/enable cycle within the same GNOME session (M2.7), for
 * example the screen lock. Only logical IDs and native workspace references; no
 * window data. It lives in memory only and ends with the Shell process.
 */
export interface BindingState {
    readonly snapshot: WorkspaceSnapshot;
    readonly workspaces: ReadonlyArray<readonly [Meta.Workspace, string]>;
    readonly nextWorkspace: number;
    readonly nextColumn: number;
}

export class WorkspaceBinding {
    readonly #manager: Meta.WorkspaceManager;
    readonly #dynamic: boolean;
    readonly #model: WorkspaceModel;
    readonly #ids = new Map<Meta.Workspace, string>();
    readonly #workspaceSignals = new Map<Meta.Workspace, Signal[]>();
    #signals: Signal[] = [];
    #nextWorkspace = 1;
    #nextColumn = 1;
    // Set while the binding itself changes native state, so its own signals are not re-interpreted.
    #busy = false;
    #pendingReconcile: number | null = null;

    constructor(manager: Meta.WorkspaceManager, saved: BindingState | null = null) {
        this.#manager = manager;
        this.#dynamic = Meta.prefs_get_dynamic_workspaces();
        this.#model = this.#restore(saved) ?? this.#adoptAll();
        // GNOME appends a new workspace first and may move it right afterwards (for example
        // when a window is dropped between overview thumbnails), so additions are
        // reconciled once the main loop is idle; everything else immediately.
        this.#signals.push({object: manager, id: manager.connect('workspace-added', () => this.#scheduleReconcile())});
        for (const name of ['workspace-removed', 'workspaces-reordered', 'active-workspace-changed'] as const)
            this.#signals.push({object: manager, id: manager.connect(name, () => this.#reconcile())});
        // Changes made while the extension was disabled are reconciled here.
        this.#reconcile();
    }

    /** State for the next enable() in this session; see BindingState. */
    exportState(): BindingState {
        return {
            snapshot: this.#model.snapshot,
            workspaces: [...this.#ids],
            nextWorkspace: this.#nextWorkspace,
            nextColumn: this.#nextColumn,
        };
    }

    // Columns from the same session; workspaces that vanished meanwhile are removed
    // by the following reconciliation. Invalid state falls back to a first adoption.
    #restore(saved: BindingState | null): WorkspaceModel | null {
        if (!saved)
            return null;
        try {
            const model = WorkspaceModel.restore(saved.snapshot);
            const present = new Set(this.#natives());
            this.#nextWorkspace = saved.nextWorkspace;
            this.#nextColumn = saved.nextColumn;
            for (const [workspace, id] of saved.workspaces) {
                if (present.has(workspace))
                    this.#register(workspace, id);
                else
                    this.#ids.set(workspace, id);
            }
            const known = new Set(this.#ids.values());
            const snapshot = model.snapshot;
            for (const id of [...snapshot.columns.flatMap(column => column.workspaceIds), snapshot.newColumnSlotId]) {
                if (id !== null && !known.has(id))
                    model.removeWorkspace(id);
            }
            return model;
        } catch (error) {
            logError(error as object, 'Workspace Extender: session state discarded');
            this.#releaseWorkspaces();
            return null;
        }
    }

    // First adoption: all workspaces in their order as one column; no window moves.
    #adoptAll(): WorkspaceModel {
        const natives = this.#natives();
        const last = natives.at(-1);
        // With native dynamics, GNOME's trailing empty workspace is the new-column slot.
        const slot = this.#dynamic && natives.length > 1 && last && !this.#occupied(last) ? last : null;
        const columnWorkspaces = slot ? natives.slice(0, -1) : natives;
        for (const workspace of natives)
            this.#register(workspace);
        const active = this.#manager.get_active_workspace();
        const first = columnWorkspaces[0];
        if (!first)
            throw new Error('No native workspace to adopt');
        const model = new WorkspaceModel({
            columnId: this.#freshColumnId(),
            workspaceIds: columnWorkspaces.map(workspace => this.#id(workspace)),
            activeWorkspaceId: this.#id(active === slot ? first : active),
            reserved: false,
        });
        if (slot)
            model.setNewColumnSlot(this.#id(slot));
        if (active === slot)
            model.confirmActiveWorkspace(this.#id(active));
        return model;
    }

    get model(): WorkspaceModel {
        return this.#model;
    }

    configureNavigation(settings: NavigationSettings): void {
        this.#model.configureNavigation(settings);
    }

    /** Switch in a direction; with a window, move it along and follow it. */
    navigate(direction: Direction, window: Meta.Window | null, time: number): void {
        if (window && window.is_on_all_workspaces())
            return;
        this.#reconcile();
        // A moving window does not count for the workspace it leaves.
        const target = this.#model.navigationTarget(direction, id => this.#occupancyOf(id, window));
        switch (target.kind) {
        case 'none':
            return;
        case 'workspace':
        case 'newColumnSlot': {
            const workspace = this.#workspace(target.workspaceId);
            if (workspace)
                this.#switchTo(workspace, window, time);
            return;
        }
        case 'createInColumn':
            // Create, place and activate in one synchronous step: GNOME removes
            // inactive empty workspaces immediately (decision 0002).
            this.#asOwner(() => {
                const workspace = this.#manager.append_new_workspace(false, time);
                this.#register(workspace);
                this.#model.insertWorkspace(target.columnId, this.#id(workspace), target.index);
                this.#applyOrder();
                this.#switchTo(workspace, window, time);
            });
        }
    }

    /**
     * Move a window into a new column directly right of its own column and follow it
     * (E1, decision 0003). From the last column this is the new-column slot.
     */
    moveToNewColumnRight(window: Meta.Window | null, time: number): void {
        if (!window || window.is_on_all_workspaces())
            return;
        this.#reconcile();
        const source = window.get_workspace();
        const sourceId = source ? this.#ids.get(source) : undefined;
        if (sourceId === undefined || sourceId === this.#model.snapshot.newColumnSlotId)
            return;
        const {columnIndex} = this.#model.positionOf(sourceId);
        const columns = this.#model.snapshot.columns;
        const slotId = this.#model.snapshot.newColumnSlotId;
        const slot = slotId === null ? null : this.#workspace(slotId);
        if (columnIndex === columns.length - 1 && slot) {
            // GNOME's own empty end workspace becomes the new column once the window lands there.
            this.#switchTo(slot, window, time);
            return;
        }
        this.#asOwner(() => {
            const workspace = this.#manager.append_new_workspace(false, time);
            this.#register(workspace);
            this.#model.insertColumn(this.#freshColumnId(), this.#id(workspace), columnIndex + 1, false);
            this.#applyOrder();
            this.#switchTo(workspace, window, time);
        });
    }

    /** Move the active stack one place left or right; it stays active (M2.3). */
    moveActiveColumn(direction: 'left' | 'right'): void {
        this.#reconcile();
        if (this.#model.activeIsNewColumnSlot || this.#model.snapshot.activeWorkspaceId === null)
            return;
        const {columnId, columnIndex} = this.#model.activePosition;
        const target = columnIndex + (direction === 'left' ? -1 : 1);
        if (target < 0 || target >= this.#model.snapshot.columns.length)
            return;
        this.#asOwner(() => {
            this.#model.moveColumn(columnId, target);
            this.#applyOrder();
        });
    }

    destroy(): void {
        if (this.#pendingReconcile !== null) {
            GLib.source_remove(this.#pendingReconcile);
            this.#pendingReconcile = null;
        }
        for (const {object, id} of this.#signals)
            object.disconnect(id);
        this.#signals = [];
        this.#releaseWorkspaces();
    }

    #releaseWorkspaces(): void {
        for (const signals of this.#workspaceSignals.values()) {
            for (const {object, id} of signals)
                object.disconnect(id);
        }
        this.#workspaceSignals.clear();
        this.#ids.clear();
    }

    #switchTo(workspace: Meta.Workspace, window: Meta.Window | null, time: number): void {
        if (window) {
            window.change_workspace(workspace);
            workspace.activate_with_focus(window, time);
        } else {
            workspace.activate(time);
        }
    }

    #asOwner(action: () => void): void {
        this.#busy = true;
        try {
            action();
        } finally {
            this.#busy = false;
        }
        this.#reconcile();
    }

    #scheduleReconcile(): void {
        if (this.#pendingReconcile !== null)
            return;
        this.#pendingReconcile = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#pendingReconcile = null;
            this.#reconcile();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Bring the model in line with the native state; idempotent and reentrancy-safe. */
    #reconcile(): void {
        if (this.#busy)
            return;
        this.#busy = true;
        try {
            const natives = this.#natives();
            const present = new Set(natives);
            for (const [workspace, id] of [...this.#ids]) {
                if (!present.has(workspace)) {
                    this.#ids.delete(workspace);
                    this.#workspaceSignals.delete(workspace);
                    this.#model.removeWorkspace(id);
                }
            }
            const slotId = this.#model.snapshot.newColumnSlotId;
            const slot = slotId === null ? null : this.#workspace(slotId);
            if (slot && this.#occupied(slot))
                this.#model.promoteNewColumnSlot(this.#freshColumnId(), false);
            natives.forEach((workspace, index) => {
                if (!this.#ids.has(workspace))
                    this.#adoptExternal(workspace, index, natives);
            });
            this.#restoreNewColumnSlot(natives);
            const active = this.#ids.get(this.#manager.get_active_workspace());
            if (active !== undefined && active !== this.#model.snapshot.activeWorkspaceId)
                this.#model.confirmActiveWorkspace(active);
            this.#applyOrder();
        } catch (error) {
            logError(error as object, 'Workspace Extender: reconciliation failed');
        } finally {
            this.#busy = false;
        }
    }

    // A workspace the binding did not create: GNOME's new trailing workspace becomes the
    // slot; any other joins the column of its native predecessor (E6, decision 0005).
    #adoptExternal(workspace: Meta.Workspace, index: number, natives: Meta.Workspace[]): void {
        this.#register(workspace);
        const id = this.#id(workspace);
        if (this.#dynamic && index === natives.length - 1 && !this.#occupied(workspace) &&
                this.#model.snapshot.newColumnSlotId === null) {
            this.#model.setNewColumnSlot(id);
            return;
        }
        for (let i = index - 1; i >= 0; i--) {
            const previous = natives[i] && this.#ids.get(natives[i]!);
            if (previous === undefined || previous === this.#model.snapshot.newColumnSlotId)
                continue;
            try {
                const position = this.#model.positionOf(previous);
                this.#model.insertWorkspace(position.columnId, id, position.rowIndex + 1);
                return;
            } catch {
                // Predecessor not yet in a column; keep searching.
            }
        }
        const firstColumn = this.#model.snapshot.columns[0];
        if (firstColumn)
            this.#model.insertWorkspace(firstColumn.id, id, 0);
    }

    // GNOME keeps exactly one empty workspace at the end. An empty place created on top
    // of the last column therefore replaces the slot while it is active; once it is left,
    // the trailing empty workspace is the new-column slot again.
    #restoreNewColumnSlot(natives: Meta.Workspace[]): void {
        const last = natives.at(-1);
        if (!this.#dynamic || !last || this.#model.snapshot.newColumnSlotId !== null ||
                last === this.#manager.get_active_workspace() || this.#occupied(last))
            return;
        const id = this.#id(last);
        const columns = this.#model.snapshot.columns;
        const lastColumn = columns.at(-1);
        if (!lastColumn || lastColumn.workspaceIds.at(-1) !== id)
            return;
        this.#model.removeWorkspace(id);
        this.#model.setNewColumnSlot(id);
    }

    #applyOrder(): void {
        this.#model.nativeOrder.forEach((id, index) => {
            const workspace = this.#workspace(id);
            if (workspace && this.#manager.get_workspace_by_index(index) !== workspace)
                this.#manager.reorder_workspace(workspace, index);
        });
    }

    #register(workspace: Meta.Workspace, id: string | null = null): void {
        if (this.#ids.has(workspace))
            return;
        this.#ids.set(workspace, id ?? `workspace-${this.#nextWorkspace++}`);
        // Window changes decide whether the new-column slot became a column.
        this.#workspaceSignals.set(workspace, (['window-added', 'window-removed'] as const).map(name =>
            ({object: workspace, id: workspace.connect(name, () => this.#reconcile())})));
    }

    #freshColumnId(): string {
        return `column-${this.#nextColumn++}`;
    }

    #id(workspace: Meta.Workspace): string {
        const id = this.#ids.get(workspace);
        if (id === undefined)
            throw new Error('Unregistered workspace');
        return id;
    }

    #workspace(id: string): Meta.Workspace | null {
        for (const [workspace, candidate] of this.#ids) {
            if (candidate === id)
                return workspace;
        }
        return null;
    }

    #natives(): Meta.Workspace[] {
        return Array.from({length: this.#manager.get_n_workspaces()},
            (_, index) => this.#manager.get_workspace_by_index(index)).filter((w): w is Meta.Workspace => w !== null);
    }

    // GNOME's rule (measured on 51): windows on all workspaces do not count;
    // minimized windows and dialogs do.
    #occupied(workspace: Meta.Workspace, ignore: Meta.Window | null = null): boolean {
        return workspace.list_windows().some(window => window !== ignore && !window.is_on_all_workspaces());
    }

    #occupancyOf(id: string, ignore: Meta.Window | null): Occupancy {
        const workspace = this.#workspace(id);
        if (!workspace)
            return 'unknown';
        return this.#occupied(workspace, ignore) ? 'occupied' : 'empty';
    }
}
