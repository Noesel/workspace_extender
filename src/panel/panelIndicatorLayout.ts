// What the compact 2D workspace indicator in the top bar shows (M3.9, D08).
// Pure function of a model snapshot, testable without GNOME Shell; the Shell
// widget in src/gnome/panelIndicator.ts only draws the result.

import type {WorkspaceColumn, WorkspaceSnapshot} from '../workspaceModel.js';

export interface IndicatorDot {
    readonly workspaceId: string;
    /** Height in the stack; 0 is the base (decision 0004). */
    readonly rowIndex: number;
    readonly active: boolean;
}

export interface IndicatorColumn {
    readonly columnId: string;
    /** Visible dots from the base upwards; at most `maxRows`. */
    readonly dots: readonly IndicatorDot[];
    /** More workspaces exist below the lowest visible dot. */
    readonly clippedBelow: boolean;
    /** More workspaces exist above the highest visible dot. */
    readonly clippedAbove: boolean;
}

export interface PanelIndicatorLayout {
    /** Stacks with at least one workspace, left to right. */
    readonly columns: readonly IndicatorColumn[];
    /** GNOME's empty end workspace is active; it is shown as an extra dot on the right. */
    readonly newColumnSlotActive: boolean;
    /** Text for assistive technologies, for example "Stack 2 of 3, workspace 1 of 2". */
    readonly label: string;
}

/**
 * Compute the indicator for `snapshot`. A stack taller than `maxRows` shows a
 * window of `maxRows` dots: around the active workspace in its own stack, from
 * the base otherwise, so the common floor stays recognisable.
 */
export function panelIndicatorLayout(snapshot: WorkspaceSnapshot, maxRows: number): PanelIndicatorLayout {
    if (typeof maxRows !== 'number' || !Number.isInteger(maxRows))
        throw new TypeError('Maximum rows must be an integer');
    if (maxRows < 1)
        throw new RangeError('Maximum rows must be at least 1');
    if (snapshot === null || typeof snapshot !== 'object' || !Array.isArray(snapshot.columns))
        throw new TypeError('Snapshot must contain columns');

    const active = snapshot.activeWorkspaceId;
    // Array.isArray above widens the readonly element type; restore it explicitly.
    const all: readonly WorkspaceColumn[] = snapshot.columns;
    const stacks = all.filter(column => column.workspaceIds.length > 0);
    const columns = stacks.map(column => {
        const ids = column.workspaceIds;
        const activeRow = active === null ? -1 : ids.indexOf(active);
        let start = 0;
        if (ids.length > maxRows && activeRow !== -1)
            start = Math.min(Math.max(activeRow - Math.floor((maxRows - 1) / 2), 0), ids.length - maxRows);
        const end = Math.min(start + maxRows, ids.length);
        return {
            columnId: column.id,
            dots: ids.slice(start, end).map((workspaceId, offset) =>
                ({workspaceId, rowIndex: start + offset, active: workspaceId === active})),
            clippedBelow: start > 0,
            clippedAbove: end < ids.length,
        };
    });

    const newColumnSlotActive = active !== null && active === snapshot.newColumnSlotId;
    let label = 'Workspaces';
    if (newColumnSlotActive) {
        label = 'New stack';
    } else if (active !== null) {
        const columnIndex = stacks.findIndex(column => column.workspaceIds.includes(active));
        const stack = stacks[columnIndex];
        if (stack) {
            label = `Stack ${columnIndex + 1} of ${stacks.length}, ` +
                `workspace ${stack.workspaceIds.indexOf(active) + 1} of ${stack.workspaceIds.length}`;
        }
    }
    return {columns, newColumnSlotActive, label};
}
