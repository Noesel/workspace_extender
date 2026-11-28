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
    readonly lastActiveWorkspaceId: string;
}

export interface WorkspaceSnapshot {
    readonly columns: readonly WorkspaceColumn[];
    readonly activeWorkspaceId: string;
}

export interface WorkspacePosition {
    readonly columnId: string;
    readonly columnIndex: number;
    readonly rowIndex: number;
}

function requireId(value: unknown, name: string): asserts value is string {
    if (typeof value !== 'string' || value.trim().length === 0)
        throw new TypeError(`${name} must be a non-empty string`);
}

/** Owns confirmed logical IDs only; callers own ID allocation and native facts. */
export class WorkspaceModel {
    #columns: WorkspaceColumn[];
    #activeWorkspaceId: string;

    /** Adopt the initial ordered inventory as one column, without cleanup. */
    constructor(initial: InitialWorkspaceState) {
        if (initial === null || typeof initial !== 'object')
            throw new TypeError('Initial workspace state must be an object');
        requireId(initial.columnId, 'Column ID');
        if (!Array.isArray(initial.workspaceIds) || initial.workspaceIds.length === 0)
            throw new TypeError('Workspace IDs must be a non-empty array');
        if (typeof initial.reserved !== 'boolean')
            throw new TypeError('Reservation must be an explicit boolean');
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

    /** Detached values: mutating a snapshot cannot change this model. */
    get snapshot(): WorkspaceSnapshot {
        return {
            columns: this.#columns.map(column => ({
                ...column,
                workspaceIds: [...column.workspaceIds],
            })),
            activeWorkspaceId: this.#activeWorkspaceId,
        };
    }

    /** Zero-based coordinates are derived from order, never used as identity. */
    positionOf(workspaceId: string): WorkspacePosition {
        requireId(workspaceId, 'Workspace ID');
        for (const [columnIndex, column] of this.#columns.entries()) {
            const rowIndex = column.workspaceIds.indexOf(workspaceId);
            if (rowIndex !== -1)
                return {columnId: column.id, columnIndex, rowIndex};
        }
        throw new RangeError('Workspace ID is not in the inventory');
    }

    get activePosition(): WorkspacePosition {
        return this.positionOf(this.#activeWorkspaceId);
    }

    /** Record an observed activation, not a requested or calculated target. */
    confirmActiveWorkspace(workspaceId: string): void {
        const {columnIndex} = this.positionOf(workspaceId);
        // positionOf validates membership before any state is changed.
        this.#columns = this.#columns.map((column, index) => index === columnIndex
            ? {...column, lastActiveWorkspaceId: workspaceId}
            : column);
        this.#activeWorkspaceId = workspaceId;
    }
}
