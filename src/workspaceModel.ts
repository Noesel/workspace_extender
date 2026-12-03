// GNOME-independent workspace model (M2.1). See docs/m2-model.md and
// docs/decisions/0002-m2-native-dynamic-workspaces.md for the rules it encodes.
// The model only holds logical IDs; the caller owns ID allocation, native
// references and the confirmation of native facts.

export interface InitialWorkspaceState {
    readonly columnId: string;
    readonly workspaceIds: readonly string[];
    readonly activeWorkspaceId: string;
    readonly reserved: boolean;
}

export interface WorkspaceColumn {
    readonly id: string;
    readonly workspaceIds: readonly string[];
    readonly reserved: boolean;
    /** Last confirmed active workspace of this column; null if never visited or removed. */
    readonly lastActiveWorkspaceId: string | null;
}

export interface WorkspaceSnapshot {
    readonly columns: readonly WorkspaceColumn[];
    /** Null after the confirmed active workspace was removed externally, until a new activation is confirmed. */
    readonly activeWorkspaceId: string | null;
    /** GNOME's trailing empty workspace, shown as the "new column" slot right of the last column. */
    readonly newColumnSlotId: string | null;
}

export interface WorkspacePosition {
    readonly columnId: string;
    readonly columnIndex: number;
    /** Height in the stack: 0 is the base at the bottom (decision 0004). */
    readonly rowIndex: number;
}

export type HorizontalMode = 'lastPosition' | 'sameRowClamped' | 'sameRowStrict';
export type EdgeMode = 'stop' | 'cycle';
export type Direction = 'left' | 'right' | 'up' | 'down';
export type Occupancy = 'empty' | 'occupied' | 'unknown';

export interface NavigationSettings {
    readonly horizontalMode: HorizontalMode;
    readonly edgeMode: EdgeMode;
}

/**
 * Result of a navigation request. Nothing is changed by computing it:
 * - `workspace`: switch to an existing workspace.
 * - `newColumnSlot`: switch to GNOME's existing trailing empty workspace.
 * - `createInColumn`: the target is the column's virtual empty place; the caller
 *   creates a native workspace at `index`, activates it in the same step and
 *   confirms both (GNOME removes inactive empty workspaces immediately).
 * - `none`: no switch, with the reason.
 */
export type NavigationTarget =
    | {readonly kind: 'workspace'; readonly workspaceId: string}
    | {readonly kind: 'newColumnSlot'; readonly workspaceId: string}
    | {readonly kind: 'createInColumn'; readonly columnId: string; readonly index: number}
    | {readonly kind: 'none'; readonly reason: 'edge' | 'noSameRow' | 'alreadyActive' | 'activeUnknown'};

export type RemovalResult =
    | {readonly kind: 'removed'; readonly columnRemoved: boolean; readonly activeLost: boolean}
    | {readonly kind: 'newColumnSlotRemoved'; readonly activeLost: boolean}
    | {readonly kind: 'unknown'};

/**
 * Result of moving a whole workspace (M3, decision 0006):
 * - `moved`: `columnId` is the column that now holds the workspace;
 *   `sourceColumnRemoved` tells whether its former column disappeared because it became empty.
 * - `unchanged`: the requested place is where the workspace already is.
 */
export type WorkspaceMoveResult =
    | {readonly kind: 'moved'; readonly columnId: string; readonly sourceColumnRemoved: boolean}
    | {readonly kind: 'unchanged'};

/**
 * Where "move the window onto a new workspace on top of its stack" leads (D07).
 * Nothing is changed by computing it:
 * - `workspace`: the stack's top workspace is empty; use it instead of creating another one.
 * - `createInColumn`: create a workspace on top of the stack, as for navigation.
 * - `none`: stay; the window is already alone on top, the source is not part of a
 *   column (unknown or the new-column slot), or occupancy is unknown.
 */
export type NewTopTarget =
    | {readonly kind: 'workspace'; readonly workspaceId: string}
    | {readonly kind: 'createInColumn'; readonly columnId: string; readonly index: number}
    | {readonly kind: 'none'; readonly reason: 'alreadyAloneOnTop' | 'notInColumn' | 'occupancyUnknown'};

/** Tells the model whether a workspace holds windows that GNOME counts. */
export type OccupancyLookup = (workspaceId: string) => Occupancy;

const HORIZONTAL_MODES: readonly string[] = ['lastPosition', 'sameRowClamped', 'sameRowStrict'];
const EDGE_MODES: readonly string[] = ['stop', 'cycle'];
const DIRECTIONS: readonly string[] = ['left', 'right', 'up', 'down'];

interface MutableColumn {
    id: string;
    workspaceIds: string[];
    reserved: boolean;
    lastActiveWorkspaceId: string | null;
}

function requireId(value: unknown, name: string): asserts value is string {
    if (typeof value !== 'string' || value.trim().length === 0)
        throw new TypeError(`${name} must be a non-empty string`);
}

function requireBoolean(value: unknown, name: string): asserts value is boolean {
    if (typeof value !== 'boolean')
        throw new TypeError(`${name} must be an explicit boolean`);
}

function requireIndex(value: unknown, max: number, name: string): asserts value is number {
    if (typeof value !== 'number' || !Number.isInteger(value))
        throw new TypeError(`${name} must be an integer`);
    if (value < 0 || value > max)
        throw new RangeError(`${name} must be between 0 and ${max}`);
}

/** Owns confirmed logical IDs only; callers own ID allocation and native facts. */
export class WorkspaceModel {
    #columns: MutableColumn[];
    #activeWorkspaceId: string | null;
    #newColumnSlotId: string | null = null;
    #navigation: NavigationSettings = {horizontalMode: 'lastPosition', edgeMode: 'stop'};

    /** Adopt the initial ordered inventory as one column, without cleanup. */
    constructor(initial: InitialWorkspaceState) {
        if (initial === null || typeof initial !== 'object')
            throw new TypeError('Initial workspace state must be an object');
        requireId(initial.columnId, 'Column ID');
        if (!Array.isArray(initial.workspaceIds) || initial.workspaceIds.length === 0)
            throw new TypeError('Workspace IDs must be a non-empty array');
        requireBoolean(initial.reserved, 'Reservation');
        const workspaceIds = [...initial.workspaceIds];
        const seen = new Set<string>();
        for (const id of workspaceIds) {
            requireId(id, 'Workspace ID');
            if (seen.has(id))
                throw new RangeError('Duplicate workspace ID');
            seen.add(id);
        }
        requireId(initial.activeWorkspaceId, 'Active workspace ID');
        if (!seen.has(initial.activeWorkspaceId))
            throw new RangeError('Active workspace ID is not in the inventory');

        this.#columns = [{
            id: initial.columnId,
            workspaceIds,
            reserved: initial.reserved,
            lastActiveWorkspaceId: initial.activeWorkspaceId,
        }];
        this.#activeWorkspaceId = initial.activeWorkspaceId;
    }

    /**
     * Rebuild a model from an earlier snapshot of the same GNOME session (M2.7), for
     * example after the screen lock disabled and re-enabled the extension. The
     * snapshot is validated like any other input; workspaces that disappeared in
     * the meantime are reconciled afterwards with removeWorkspace().
     */
    static restore(snapshot: WorkspaceSnapshot): WorkspaceModel {
        if (snapshot === null || typeof snapshot !== 'object' || !Array.isArray(snapshot.columns) ||
                snapshot.columns.length === 0)
            throw new TypeError('Snapshot must contain at least one column');
        const columnIds = new Set<string>();
        const workspaceIds = new Set<string>();
        const columns: MutableColumn[] = snapshot.columns.map(column => {
            if (column === null || typeof column !== 'object' || !Array.isArray(column.workspaceIds))
                throw new TypeError('Invalid column in snapshot');
            requireId(column.id, 'Column ID');
            if (columnIds.has(column.id))
                throw new RangeError('Duplicate column ID');
            columnIds.add(column.id);
            requireBoolean(column.reserved, 'Reservation');
            const ids = [...column.workspaceIds];
            for (const id of ids) {
                requireId(id, 'Workspace ID');
                if (workspaceIds.has(id))
                    throw new RangeError('Duplicate workspace ID');
                workspaceIds.add(id);
            }
            const memory = column.lastActiveWorkspaceId;
            if (memory !== null && !ids.includes(memory))
                throw new RangeError('Remembered workspace is not in its column');
            return {id: column.id, workspaceIds: ids, reserved: column.reserved, lastActiveWorkspaceId: memory};
        });
        const slot = snapshot.newColumnSlotId;
        if (slot !== null) {
            requireId(slot, 'Workspace ID');
            if (workspaceIds.has(slot))
                throw new RangeError('New-column slot belongs to a column');
        }
        const active = snapshot.activeWorkspaceId;
        if (active !== null) {
            requireId(active, 'Active workspace ID');
            if (!workspaceIds.has(active) && active !== slot)
                throw new RangeError('Active workspace ID is not in the inventory');
        }
        // Start from a valid placeholder model, then replace its whole state with the
        // validated snapshot; the placeholder IDs never become visible.
        const model = new WorkspaceModel({columnId: 'restoring', workspaceIds: ['restoring'],
            activeWorkspaceId: 'restoring', reserved: false});
        model.#columns = columns;
        model.#activeWorkspaceId = active;
        model.#newColumnSlotId = slot;
        return model;
    }

    /** Detached values: mutating a snapshot cannot change this model. */
    get snapshot(): WorkspaceSnapshot {
        return {
            columns: this.#columns.map(column => ({
                ...column,
                workspaceIds: [...column.workspaceIds],
            })),
            activeWorkspaceId: this.#activeWorkspaceId,
            newColumnSlotId: this.#newColumnSlotId,
        };
    }

    get navigation(): NavigationSettings {
        return {...this.#navigation};
    }

    /** All logical workspace IDs in the native order the caller should maintain. */
    get nativeOrder(): string[] {
        const ids = this.#columns.flatMap(column => column.workspaceIds);
        return this.#newColumnSlotId === null ? ids : [...ids, this.#newColumnSlotId];
    }

    /** Zero-based coordinates are derived from order, never used as identity; row 0 is the base. */
    positionOf(workspaceId: string): WorkspacePosition {
        requireId(workspaceId, 'Workspace ID');
        const position = this.#find(workspaceId);
        if (!position)
            throw new RangeError('Workspace ID is not in the inventory');
        return {columnId: position.column.id, columnIndex: position.columnIndex, rowIndex: position.rowIndex};
    }

    /** Position of the active workspace; throws if it is the new-column slot or unknown. */
    get activePosition(): WorkspacePosition {
        if (this.#activeWorkspaceId === null)
            throw new RangeError('Active workspace is unknown');
        return this.positionOf(this.#activeWorkspaceId);
    }

    get activeIsNewColumnSlot(): boolean {
        return this.#activeWorkspaceId !== null && this.#activeWorkspaceId === this.#newColumnSlotId;
    }

    /** Record an observed activation, not a requested or calculated target. */
    confirmActiveWorkspace(workspaceId: string): void {
        requireId(workspaceId, 'Workspace ID');
        if (workspaceId === this.#newColumnSlotId) {
            this.#activeWorkspaceId = workspaceId;
            return;
        }
        const position = this.#find(workspaceId);
        if (!position)
            throw new RangeError('Workspace ID is not in the inventory');
        position.column.lastActiveWorkspaceId = workspaceId;
        this.#activeWorkspaceId = workspaceId;
    }

    /** Insert a confirmed new column with its first, already created workspace. */
    insertColumn(columnId: string, firstWorkspaceId: string, index: number, reserved: boolean): void {
        requireId(columnId, 'Column ID');
        requireId(firstWorkspaceId, 'Workspace ID');
        requireIndex(index, this.#columns.length, 'Column index');
        requireBoolean(reserved, 'Reservation');
        this.#requireFreshColumnId(columnId);
        this.#requireFreshWorkspaceId(firstWorkspaceId);
        this.#columns.splice(index, 0,
            {id: columnId, workspaceIds: [firstWorkspaceId], reserved, lastActiveWorkspaceId: null});
    }

    /** Insert a confirmed, already created workspace into an existing column. */
    insertWorkspace(columnId: string, workspaceId: string, index: number): void {
        requireId(columnId, 'Column ID');
        requireId(workspaceId, 'Workspace ID');
        const column = this.#column(columnId);
        requireIndex(index, column.workspaceIds.length, 'Workspace index');
        this.#requireFreshWorkspaceId(workspaceId);
        column.workspaceIds.splice(index, 0, workspaceId);
    }

    setReserved(columnId: string, reserved: boolean): void {
        requireId(columnId, 'Column ID');
        requireBoolean(reserved, 'Reservation');
        this.#column(columnId).reserved = reserved;
    }

    /** Move a whole column; `index` is its position in the resulting column list. */
    moveColumn(columnId: string, index: number): void {
        requireId(columnId, 'Column ID');
        const column = this.#column(columnId);
        requireIndex(index, this.#columns.length - 1, 'Column index');
        const from = this.#columns.indexOf(column);
        this.#columns.splice(from, 1);
        this.#columns.splice(index, 0, column);
    }

    /**
     * Move an existing workspace, with its windows, to `index` of a column (D03).
     * `index` is the position in the target stack after the workspace left its old
     * place; 0 makes it the new base (Q1). The active workspace stays active.
     */
    moveWorkspace(workspaceId: string, targetColumnId: string, index: number): WorkspaceMoveResult {
        requireId(workspaceId, 'Workspace ID');
        requireId(targetColumnId, 'Column ID');
        const source = this.#requireColumnWorkspace(workspaceId);
        const target = this.#column(targetColumnId);
        const sameColumn = source.column === target;
        requireIndex(index, target.workspaceIds.length - (sameColumn ? 1 : 0), 'Workspace index');
        if (sameColumn && index === source.rowIndex)
            return {kind: 'unchanged'};

        this.#detach(source.column, source.rowIndex, !sameColumn);
        target.workspaceIds.splice(index, 0, workspaceId);
        if (this.#activeWorkspaceId === workspaceId)
            target.lastActiveWorkspaceId = workspaceId;
        const sourceColumnRemoved = !sameColumn && this.#dropIfEmpty(source.column);
        return {kind: 'moved', columnId: target.id, sourceColumnRemoved};
    }

    /**
     * Move an existing workspace into a new column of its own (Q2). `gapIndex` names
     * the gap in the current column list: 0 is left of the first column, `n` right of
     * the last. If the workspace is alone in its column, that column itself moves and
     * keeps its ID; `columnId` must be fresh in any case.
     */
    moveWorkspaceToNewColumn(workspaceId: string, columnId: string, gapIndex: number,
        reserved: boolean): WorkspaceMoveResult {
        requireId(workspaceId, 'Workspace ID');
        requireId(columnId, 'Column ID');
        requireIndex(gapIndex, this.#columns.length, 'Gap index');
        requireBoolean(reserved, 'Reservation');
        this.#requireFreshColumnId(columnId);
        const source = this.#requireColumnWorkspace(workspaceId);

        if (source.column.workspaceIds.length === 1) {
            // The gaps on both sides of a single-workspace column lead to the same place.
            if (gapIndex === source.columnIndex || gapIndex === source.columnIndex + 1)
                return {kind: 'unchanged'};
            this.moveColumn(source.column.id, gapIndex > source.columnIndex ? gapIndex - 1 : gapIndex);
            return {kind: 'moved', columnId: source.column.id, sourceColumnRemoved: false};
        }

        this.#detach(source.column, source.rowIndex, true);
        this.#columns.splice(gapIndex, 0, {id: columnId, workspaceIds: [workspaceId], reserved,
            lastActiveWorkspaceId: this.#activeWorkspaceId === workspaceId ? workspaceId : null});
        return {kind: 'moved', columnId, sourceColumnRemoved: false};
    }

    /**
     * Compute where D07 leads for a window on `workspaceId`. `occupancy` must not count
     * the moving window, as for navigationTarget(). Changes nothing; see NewTopTarget.
     */
    newTopTarget(workspaceId: string, occupancy: OccupancyLookup): NewTopTarget {
        requireId(workspaceId, 'Workspace ID');
        if (typeof occupancy !== 'function')
            throw new TypeError('Occupancy lookup must be a function');
        const source = this.#find(workspaceId);
        if (!source)
            return {kind: 'none', reason: 'notInColumn'};
        const ids = source.column.workspaceIds;
        const top = ids[ids.length - 1];
        if (top === undefined)
            return {kind: 'none', reason: 'notInColumn'};
        const state = occupancy(top);
        if (state === 'unknown')
            return {kind: 'none', reason: 'occupancyUnknown'};
        if (top === workspaceId) {
            // Gravity: a new workspace above an otherwise empty top would gain no room.
            return state === 'empty' ? {kind: 'none', reason: 'alreadyAloneOnTop'}
                : {kind: 'createInColumn', columnId: source.column.id, index: ids.length};
        }
        return state === 'empty' ? {kind: 'workspace', workspaceId: top}
            : {kind: 'createInColumn', columnId: source.column.id, index: ids.length};
    }

    configureNavigation(settings: NavigationSettings): void {
        if (settings === null || typeof settings !== 'object')
            throw new TypeError('Navigation settings must be an object');
        if (!HORIZONTAL_MODES.includes(settings.horizontalMode))
            throw new RangeError('Unknown horizontal mode');
        if (!EDGE_MODES.includes(settings.edgeMode))
            throw new RangeError('Unknown edge mode');
        this.#navigation = {horizontalMode: settings.horizontalMode, edgeMode: settings.edgeMode};
    }

    /** Set or clear GNOME's trailing empty workspace (the new-column slot). */
    setNewColumnSlot(workspaceId: string | null): void {
        if (workspaceId !== null) {
            requireId(workspaceId, 'Workspace ID');
            if (this.#find(workspaceId))
                throw new RangeError('Workspace ID already belongs to a column');
        }
        if (this.#activeWorkspaceId !== null && this.#activeWorkspaceId === this.#newColumnSlotId &&
                workspaceId !== this.#newColumnSlotId)
            this.#activeWorkspaceId = null;
        this.#newColumnSlotId = workspaceId;
    }

    /**
     * A window landed on the new-column slot: it becomes a new column at the right
     * end. GNOME then appends a new trailing workspace, reported via setNewColumnSlot.
     */
    promoteNewColumnSlot(columnId: string, reserved: boolean): void {
        requireId(columnId, 'Column ID');
        requireBoolean(reserved, 'Reservation');
        const slot = this.#newColumnSlotId;
        if (slot === null)
            throw new RangeError('No new-column slot is known');
        this.#requireFreshColumnId(columnId);
        this.#columns.push({id: columnId, workspaceIds: [slot], reserved,
            lastActiveWorkspaceId: this.#activeWorkspaceId === slot ? slot : null});
        this.#newColumnSlotId = null;
    }

    /**
     * Reconcile a workspace that GNOME removed. The model never asks for removals.
     * An unreserved column without workspaces disappears; a reserved one, or the
     * last remaining column, stays as a logical column without native workspace.
     */
    removeWorkspace(workspaceId: string): RemovalResult {
        requireId(workspaceId, 'Workspace ID');
        const activeLost = this.#activeWorkspaceId === workspaceId;
        if (workspaceId === this.#newColumnSlotId) {
            this.#newColumnSlotId = null;
            if (activeLost)
                this.#activeWorkspaceId = null;
            return {kind: 'newColumnSlotRemoved', activeLost};
        }
        const position = this.#find(workspaceId);
        if (!position)
            return {kind: 'unknown'};
        const {column} = position;
        column.workspaceIds.splice(position.rowIndex, 1);
        if (column.lastActiveWorkspaceId === workspaceId)
            column.lastActiveWorkspaceId = null;
        if (activeLost)
            this.#activeWorkspaceId = null;
        const columnRemoved = column.workspaceIds.length === 0 && !column.reserved && this.#columns.length > 1;
        if (columnRemoved)
            this.#columns.splice(position.columnIndex, 1);
        return {kind: 'removed', columnRemoved, activeLost};
    }

    /** Compute where a direction leads. Changes nothing; see NavigationTarget. */
    navigationTarget(direction: Direction, occupancy: OccupancyLookup): NavigationTarget {
        if (!DIRECTIONS.includes(direction))
            throw new RangeError('Unknown direction');
        if (typeof occupancy !== 'function')
            throw new TypeError('Occupancy lookup must be a function');
        if (this.#activeWorkspaceId === null)
            return {kind: 'none', reason: 'activeUnknown'};
        const inSlot = this.activeIsNewColumnSlot;
        const source = inSlot ? null : this.#find(this.#activeWorkspaceId);
        if (!inSlot && !source)
            return {kind: 'none', reason: 'activeUnknown'};
        if (direction === 'up' || direction === 'down')
            return source ? this.#vertical(source.column, source.rowIndex, direction, occupancy)
                : {kind: 'none', reason: 'edge'};
        const sourceIndex = source ? source.columnIndex : this.#columns.length;
        return this.#horizontal(sourceIndex, source ? source.rowIndex : 0, direction);
    }

    #vertical(column: MutableColumn, row: number, direction: 'up' | 'down',
        occupancy: OccupancyLookup): NavigationTarget {
        const ids = column.workspaceIds;
        const cycle = this.#navigation.edgeMode === 'cycle';
        // Columns are stacks with gravity (decision 0004): index 0 is the base at the
        // bottom, higher indexes lie above it.
        if (direction === 'down') {
            if (row > 0)
                return this.#workspace(ids[row - 1]);
            return cycle ? this.#workspace(ids[ids.length - 1]) : {kind: 'none', reason: 'edge'};
        }
        if (row < ids.length - 1)
            return this.#workspace(ids[row + 1]);
        // On top of an occupied top workspace lies the column's virtual empty place.
        // Unknown occupancy never creates a workspace.
        const top = ids[row];
        if (top !== undefined && occupancy(top) === 'occupied')
            return {kind: 'createInColumn', columnId: column.id, index: ids.length};
        return cycle ? this.#workspace(ids[0]) : {kind: 'none', reason: 'edge'};
    }

    #horizontal(sourceIndex: number, sourceRow: number, direction: 'left' | 'right'): NavigationTarget {
        // The new-column slot counts as an empty rightmost column with row 0.
        const count = this.#columns.length + (this.#newColumnSlotId === null ? 0 : 1);
        let target = sourceIndex + (direction === 'right' ? 1 : -1);
        if (target < 0 || target >= count) {
            if (this.#navigation.edgeMode === 'stop')
                return {kind: 'none', reason: 'edge'};
            target = (target + count) % count;
        }
        if (target === this.#columns.length && this.#newColumnSlotId !== null)
            return this.#workspace(this.#newColumnSlotId, 'newColumnSlot');
        const column = this.#columns[target];
        if (!column)
            return {kind: 'none', reason: 'edge'};
        const ids = column.workspaceIds;
        if (ids.length === 0)
            return {kind: 'createInColumn', columnId: column.id, index: 0};
        switch (this.#navigation.horizontalMode) {
        case 'lastPosition':
            // A never-visited or removed memory falls back to the base workspace (E4, decision 0004).
            return this.#workspace(column.lastActiveWorkspaceId ?? ids[0]);
        case 'sameRowClamped':
            return this.#workspace(ids[Math.min(sourceRow, ids.length - 1)]);
        case 'sameRowStrict':
            return sourceRow < ids.length ? this.#workspace(ids[sourceRow]) : {kind: 'none', reason: 'noSameRow'};
        }
    }

    #workspace(workspaceId: string | undefined, kind: 'workspace' | 'newColumnSlot' = 'workspace'): NavigationTarget {
        if (workspaceId === undefined)
            return {kind: 'none', reason: 'edge'};
        if (workspaceId === this.#activeWorkspaceId)
            return {kind: 'none', reason: 'alreadyActive'};
        return {kind, workspaceId};
    }

    #find(workspaceId: string): {column: MutableColumn; columnIndex: number; rowIndex: number} | null {
        for (const [columnIndex, column] of this.#columns.entries()) {
            const rowIndex = column.workspaceIds.indexOf(workspaceId);
            if (rowIndex !== -1)
                return {column, columnIndex, rowIndex};
        }
        return null;
    }

    #requireColumnWorkspace(workspaceId: string): {column: MutableColumn; columnIndex: number; rowIndex: number} {
        const position = this.#find(workspaceId);
        if (!position)
            throw new RangeError('Workspace ID is not in a column');
        return position;
    }

    // Take a workspace out of its column. When it leaves the column, a memory pointing
    // at it no longer belongs there (fallback: base, E4).
    #detach(column: MutableColumn, rowIndex: number, leavesColumn: boolean): void {
        const [id] = column.workspaceIds.splice(rowIndex, 1);
        if (leavesColumn && column.lastActiveWorkspaceId === id)
            column.lastActiveWorkspaceId = null;
    }

    // Same rule as for removals reported by GNOME: an empty unreserved column goes,
    // the last remaining column stays.
    #dropIfEmpty(column: MutableColumn): boolean {
        if (column.workspaceIds.length > 0 || column.reserved || this.#columns.length <= 1)
            return false;
        this.#columns.splice(this.#columns.indexOf(column), 1);
        return true;
    }

    #column(columnId: string): MutableColumn {
        const column = this.#columns.find(candidate => candidate.id === columnId);
        if (!column)
            throw new RangeError('Column ID is not in the model');
        return column;
    }

    #requireFreshColumnId(columnId: string): void {
        if (this.#columns.some(column => column.id === columnId))
            throw new RangeError('Duplicate column ID');
    }

    #requireFreshWorkspaceId(workspaceId: string): void {
        if (this.#find(workspaceId) || workspaceId === this.#newColumnSlotId)
            throw new RangeError('Duplicate workspace ID');
    }
}
