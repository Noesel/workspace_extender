// Geometry of the M3 stack map (decision 0006). Pure functions without Shell,
// St or Clutter objects, so placement, scrolling and drop targets are testable
// with Node. The view turns the results into actors; the model and the GNOME
// binding execute the actions.
//
// Coordinates are in content space: origin top-left, y grows downwards. Stacks
// stand on a common floor at the bottom (decision 0004); row 0 is the base.

export interface StackMapColumn {
    readonly id: string;
    readonly workspaceIds: readonly string[];
}

export interface StackMapMetrics {
    readonly tileWidth: number;
    readonly tileHeight: number;
    /** Horizontal space between stacks; it is also the drop zone for a new stack. */
    readonly columnGap: number;
    readonly rowGap: number;
    /** Space around the content; the outer drop zones for a new stack lie here. */
    readonly padding: number;
}

export interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface Size {
    readonly width: number;
    readonly height: number;
}

export interface Point {
    readonly x: number;
    readonly y: number;
}

export interface TilePlacement extends Rect {
    readonly workspaceId: string;
    readonly columnId: string;
    readonly columnIndex: number;
    readonly rowIndex: number;
}

export interface StackMapLayout {
    readonly metrics: StackMapMetrics;
    readonly columns: readonly StackMapColumn[];
    /** All tiles, column by column from the base upwards. */
    readonly tiles: readonly TilePlacement[];
    readonly width: number;
    readonly height: number;
}

/**
 * Where releasing a dragged workspace leads. `marker` is a zero-thickness line
 * the view draws as insertion mark; it never covers a tile.
 * - `workspace`: call WorkspaceModel.moveWorkspace(id, columnId, index); `index`
 *   already accounts for the dragged workspace leaving its old place.
 * - `newColumn`: call WorkspaceModel.moveWorkspaceToNewColumn(id, fresh, gapIndex, …).
 * - `unchanged`: the workspace would stay where it is; no action.
 */
export type DropTarget =
    | {readonly kind: 'workspace'; readonly columnId: string; readonly index: number; readonly marker: Rect}
    | {readonly kind: 'newColumn'; readonly gapIndex: number; readonly marker: Rect}
    | {readonly kind: 'unchanged'};

export type MapDirection = 'left' | 'right' | 'up' | 'down';

function requireNumber(value: unknown, name: string, min: number, inclusive: boolean): asserts value is number {
    if (typeof value !== 'number' || !Number.isFinite(value))
        throw new TypeError(`${name} must be a finite number`);
    if (inclusive ? value < min : value <= min)
        throw new RangeError(`${name} must be ${inclusive ? 'at least' : 'greater than'} ${min}`);
}

function requirePoint(point: Point): void {
    if (point === null || typeof point !== 'object')
        throw new TypeError('Point must be an object');
    requireNumber(point.x, 'Point x', -Infinity, false);
    requireNumber(point.y, 'Point y', -Infinity, false);
}

function requireSize(size: Size): void {
    if (size === null || typeof size !== 'object')
        throw new TypeError('Viewport must be an object');
    requireNumber(size.width, 'Viewport width', 0, true);
    requireNumber(size.height, 'Viewport height', 0, true);
}

/**
 * Tile metrics for the primary monitor (decision D06-A: readable tiles, the map
 * scrolls as a whole). `screen` is in stage pixels like all actor sizes. Tiles take
 * 16% of the screen width, limited to 140..320 design pixels times `scaleFactor`,
 * and keep the monitor's aspect ratio; gaps and padding scale with `scaleFactor`.
 */
export function tileMetricsFor(screen: Size, scaleFactor: number): StackMapMetrics {
    if (screen === null || typeof screen !== 'object')
        throw new TypeError('Screen must be an object');
    requireNumber(screen.width, 'Screen width', 0, false);
    requireNumber(screen.height, 'Screen height', 0, false);
    requireNumber(scaleFactor, 'Scale factor', 0, false);
    const tileWidth = Math.round(Math.min(Math.max(screen.width * 0.16, 140 * scaleFactor), 320 * scaleFactor));
    return {
        tileWidth,
        tileHeight: Math.round(tileWidth * screen.height / screen.width),
        // The column gap doubles as the drop zone for a new stack.
        columnGap: Math.round(32 * scaleFactor),
        rowGap: Math.round(12 * scaleFactor),
        padding: Math.round(32 * scaleFactor),
    };
}

/**
 * Tile caption: `short` is the position in the stack (1 = base); `accessible`
 * uses the wording of the panel indicator. Throws if the ID is not on the map.
 */
export function tileLabel(layout: StackMapLayout, workspaceId: string): {readonly short: string; readonly accessible: string} {
    const tile = requireTile(layout, workspaceId);
    const height = layout.columns[tile.columnIndex]?.workspaceIds.length ?? 0;
    return {
        short: String(tile.rowIndex + 1),
        accessible: `Stack ${tile.columnIndex + 1} of ${layout.columns.length}, ` +
            `workspace ${tile.rowIndex + 1} of ${height}`,
    };
}

/** Place all tiles on the common floor. Throws on invalid metrics or duplicate IDs. */
export function layoutStackMap(columns: readonly StackMapColumn[], metrics: StackMapMetrics): StackMapLayout {
    if (metrics === null || typeof metrics !== 'object')
        throw new TypeError('Metrics must be an object');
    requireNumber(metrics.tileWidth, 'Tile width', 0, false);
    requireNumber(metrics.tileHeight, 'Tile height', 0, false);
    requireNumber(metrics.columnGap, 'Column gap', 0, true);
    requireNumber(metrics.rowGap, 'Row gap', 0, true);
    requireNumber(metrics.padding, 'Padding', 0, true);
    if (!Array.isArray(columns))
        throw new TypeError('Columns must be an array');

    const columnIds = new Set<string>();
    const workspaceIds = new Set<string>();
    const copies: StackMapColumn[] = columns.map(column => {
        if (column === null || typeof column !== 'object' || !Array.isArray(column.workspaceIds))
            throw new TypeError('Invalid column');
        if (typeof column.id !== 'string' || column.id.length === 0 || columnIds.has(column.id))
            throw new RangeError('Column IDs must be unique non-empty strings');
        columnIds.add(column.id);
        for (const id of column.workspaceIds) {
            if (typeof id !== 'string' || id.length === 0 || workspaceIds.has(id))
                throw new RangeError('Workspace IDs must be unique non-empty strings');
            workspaceIds.add(id);
        }
        return {id: column.id, workspaceIds: [...column.workspaceIds]};
    });

    const {tileWidth, tileHeight, columnGap, rowGap, padding} = metrics;
    const rows = Math.max(0, ...copies.map(column => column.workspaceIds.length));
    const width = 2 * padding + span(copies.length, tileWidth, columnGap);
    const height = 2 * padding + span(rows, tileHeight, rowGap);
    const floor = height - padding;
    const tiles = copies.flatMap((column, columnIndex) => column.workspaceIds.map((workspaceId, rowIndex) => ({
        workspaceId,
        columnId: column.id,
        columnIndex,
        rowIndex,
        x: padding + columnIndex * (tileWidth + columnGap),
        y: floor - tileHeight - rowIndex * (tileHeight + rowGap),
        width: tileWidth,
        height: tileHeight,
    })));
    return {metrics: {...metrics}, columns: copies, tiles, width, height};
}

function span(count: number, size: number, gap: number): number {
    return count === 0 ? 0 : count * size + (count - 1) * gap;
}

/** Largest scroll offsets; 0 when the content fits into the viewport. */
export function scrollLimits(layout: StackMapLayout, viewport: Size): Point {
    requireSize(viewport);
    return {x: Math.max(0, layout.width - viewport.width), y: Math.max(0, layout.height - viewport.height)};
}

export function clampScroll(layout: StackMapLayout, viewport: Size, scroll: Point): Point {
    requirePoint(scroll);
    const limits = scrollLimits(layout, viewport);
    return {x: Math.min(Math.max(scroll.x, 0), limits.x), y: Math.min(Math.max(scroll.y, 0), limits.y)};
}

/** Start position: left edge and common floor visible (decision 0004). */
export function floorScroll(layout: StackMapLayout, viewport: Size): Point {
    return {x: 0, y: scrollLimits(layout, viewport).y};
}

/**
 * Smallest change of `scroll` that shows the whole tile, for keyboard focus and
 * selection. A tile larger than the viewport is aligned to its top-left corner.
 */
export function revealTile(layout: StackMapLayout, viewport: Size, scroll: Point, workspaceId: string): Point {
    const tile = requireTile(layout, workspaceId);
    const current = clampScroll(layout, viewport, scroll);
    const axis = (start: number, size: number, offset: number, visible: number): number => {
        if (start < offset || size > visible)
            return start;
        if (start + size > offset + visible)
            return start + size - visible;
        return offset;
    };
    return clampScroll(layout, viewport, {
        x: axis(tile.x, tile.width, current.x, viewport.width),
        y: axis(tile.y, tile.height, current.y, viewport.height),
    });
}

/**
 * Drop target for `draggedWorkspaceId` released at `point` (content coordinates).
 * Over a stack, the insertion place follows the tile centres, measured from the
 * floor; above a stack means on top of it. Between or outside stacks means a new
 * stack (Q2).
 */
export function resolveDrop(layout: StackMapLayout, draggedWorkspaceId: string, point: Point): DropTarget {
    const dragged = requireTile(layout, draggedWorkspaceId);
    requirePoint(point);
    const {tileWidth, tileHeight, columnGap, rowGap, padding} = layout.metrics;
    const columnX = (index: number): number => padding + index * (tileWidth + columnGap);
    const count = layout.columns.length;
    const columnIndex = layout.columns.findIndex((_, index) =>
        point.x >= columnX(index) && point.x < columnX(index) + tileWidth);

    if (columnIndex === -1) {
        let gapIndex = 0;
        while (gapIndex < count && columnX(gapIndex) + tileWidth / 2 < point.x)
            gapIndex++;
        const draggedColumn = layout.columns[dragged.columnIndex];
        if (draggedColumn?.workspaceIds.length === 1 &&
                (gapIndex === dragged.columnIndex || gapIndex === dragged.columnIndex + 1))
            return {kind: 'unchanged'};
        let x: number;
        if (gapIndex === 0)
            x = padding / 2;
        else if (gapIndex === count)
            x = layout.width - padding / 2;
        else
            x = columnX(gapIndex) - columnGap / 2;
        return {kind: 'newColumn', gapIndex,
            marker: {x, y: padding, width: 0, height: layout.height - 2 * padding}};
    }

    const column = layout.columns[columnIndex];
    if (!column)
        throw new RangeError('Column index out of range');
    const length = column.workspaceIds.length;
    const pitch = tileHeight + rowGap;
    const floor = layout.height - padding;
    const aboveFloor = floor - point.y;
    // Number of tiles in this stack whose centre lies below the pointer.
    const place = Math.min(Math.max(Math.floor((aboveFloor - tileHeight / 2) / pitch) + 1, 0), length);
    let index = place;
    if (columnIndex === dragged.columnIndex) {
        if (place === dragged.rowIndex || place === dragged.rowIndex + 1)
            return {kind: 'unchanged'};
        if (place > dragged.rowIndex)
            index = place - 1;
    }
    const y = place === 0 ? floor : floor - place * pitch + rowGap / 2;
    return {kind: 'workspace', columnId: column.id, index,
        marker: {x: columnX(columnIndex), y, width: tileWidth, height: 0}};
}

/**
 * Keyboard neighbour of a tile, or null at the edge. Left and right keep the
 * height above the common floor, limited to the target stack's top; stacks
 * without workspaces are skipped.
 */
export function neighbourTile(layout: StackMapLayout, workspaceId: string, direction: MapDirection): string | null {
    const tile = requireTile(layout, workspaceId);
    const column = layout.columns[tile.columnIndex];
    if (!column)
        return null;
    switch (direction) {
    case 'up':
        return column.workspaceIds[tile.rowIndex + 1] ?? null;
    case 'down':
        return tile.rowIndex > 0 ? column.workspaceIds[tile.rowIndex - 1] ?? null : null;
    case 'left':
    case 'right': {
        const step = direction === 'left' ? -1 : 1;
        for (let index = tile.columnIndex + step; index >= 0 && index < layout.columns.length; index += step) {
            const ids = layout.columns[index]?.workspaceIds ?? [];
            if (ids.length > 0)
                return ids[Math.min(tile.rowIndex, ids.length - 1)] ?? null;
        }
        return null;
    }
    default:
        throw new RangeError('Unknown direction');
    }
}

function requireTile(layout: StackMapLayout, workspaceId: string): TilePlacement {
    const tile = layout.tiles.find(candidate => candidate.workspaceId === workspaceId);
    if (!tile)
        throw new RangeError('Workspace ID is not on the map');
    return tile;
}
