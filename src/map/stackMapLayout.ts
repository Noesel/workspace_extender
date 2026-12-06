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
 * Smallest change of `scroll` that shows `rect` (content coordinates), for the
 * insertion mark of a keyboard reorder. Unlike `revealTile`, an axis on which the
 * rect is larger than the viewport moves only as far as needed to lie within the
 * rect, so a tall new-stack mark keeps the current height in view.
 */
export function revealRect(layout: StackMapLayout, viewport: Size, scroll: Point, rect: Rect): Point {
    requireRect(rect);
    const current = clampScroll(layout, viewport, scroll);
    const axis = (start: number, size: number, offset: number, visible: number): number => {
        const low = Math.min(start, start + size - visible);
        const high = Math.max(start, start + size - visible);
        return Math.min(Math.max(offset, low), high);
    };
    return clampScroll(layout, viewport, {
        x: axis(rect.x, rect.width, current.x, viewport.width),
        y: axis(rect.y, rect.height, current.y, viewport.height),
    });
}

/**
 * Actor box for an insertion mark: a zero-width or zero-height `marker` line
 * gets `thickness`, centred on the line; a non-zero extent stays as it is.
 */
export function markerRect(marker: Rect, thickness: number): Rect {
    requireRect(marker);
    requireNumber(thickness, 'Thickness', 0, false);
    const vertical = marker.width === 0;
    const horizontal = marker.height === 0;
    return {
        x: vertical ? marker.x - thickness / 2 : marker.x,
        y: horizontal ? marker.y - thickness / 2 : marker.y,
        width: vertical ? thickness : marker.width,
        height: horizontal ? thickness : marker.height,
    };
}

function requireRect(rect: Rect): void {
    if (rect === null || typeof rect !== 'object')
        throw new TypeError('Rect must be an object');
    requireNumber(rect.x, 'Rect x', -Infinity, false);
    requireNumber(rect.y, 'Rect y', -Infinity, false);
    requireNumber(rect.width, 'Rect width', 0, true);
    requireNumber(rect.height, 'Rect height', 0, true);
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
    const {tileWidth, tileHeight, rowGap, padding} = layout.metrics;
    const count = layout.columns.length;
    const columnIndex = layout.columns.findIndex((_, index) =>
        point.x >= columnX(layout, index) && point.x < columnX(layout, index) + tileWidth);

    if (columnIndex === -1) {
        let gapIndex = 0;
        while (gapIndex < count && columnX(layout, gapIndex) + tileWidth / 2 < point.x)
            gapIndex++;
        return gapDropTarget(layout, dragged, gapIndex);
    }

    const column = layout.columns[columnIndex];
    if (!column)
        throw new RangeError('Column index out of range');
    const pitch = tileHeight + rowGap;
    const aboveFloor = layout.height - padding - point.y;
    // Number of tiles in this stack whose centre lies below the pointer.
    const place = Math.min(Math.max(Math.floor((aboveFloor - tileHeight / 2) / pitch) + 1, 0),
        column.workspaceIds.length);
    return stackDropTarget(layout, dragged, columnIndex, place);
}

function columnX(layout: StackMapLayout, index: number): number {
    return layout.metrics.padding + index * (layout.metrics.tileWidth + layout.metrics.columnGap);
}

/** Shared by pointer and keyboard drops so both produce identical markers. */
function gapDropTarget(layout: StackMapLayout, dragged: TilePlacement, gapIndex: number): DropTarget {
    const {columnGap, padding, tileHeight, rowGap} = layout.metrics;
    const count = layout.columns.length;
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
        x = columnX(layout, gapIndex) - columnGap / 2;
    // A gap belongs to its neighbours, not to an unrelated taller stack elsewhere.
    const rows = Math.max(1, layout.columns[gapIndex - 1]?.workspaceIds.length ?? 0,
        layout.columns[gapIndex]?.workspaceIds.length ?? 0);
    const height = span(rows, tileHeight, rowGap);
    return {kind: 'newColumn', gapIndex,
        marker: {x, y: layout.height - padding - height, width: 0, height}};
}

/** `place` counts insertion slots from the floor in the current layout, before removal. */
function stackDropTarget(layout: StackMapLayout, dragged: TilePlacement, columnIndex: number, place: number): DropTarget {
    const {tileWidth, tileHeight, rowGap, padding} = layout.metrics;
    const column = layout.columns[columnIndex];
    if (!column)
        throw new RangeError('Column index out of range');
    let index = place;
    if (columnIndex === dragged.columnIndex) {
        if (place === dragged.rowIndex || place === dragged.rowIndex + 1)
            return {kind: 'unchanged'};
        if (place > dragged.rowIndex)
            index = place - 1;
    }
    const pitch = tileHeight + rowGap;
    const floor = layout.height - padding;
    const y = place === 0 ? floor : floor - place * pitch + rowGap / 2;
    return {kind: 'workspace', columnId: column.id, index,
        marker: {x: columnX(layout, columnIndex), y, width: tileWidth, height: 0}};
}

/**
 * Keyboard drop place (decision Q6), in the current layout before the dragged
 * workspace is removed.
 * - `stack`: insertion slot `place` in a stack, counted from the floor (0 = below
 *   the base, height = on top). The two slots next to the dragged tile in its own
 *   stack both mean "stay", as do the two gaps next to a stack holding only the
 *   dragged tile. `stepDropPlace` visits each of them; the keyboard uses
 *   `nextDropPlace`, which skips consecutive "stay" places so that every press
 *   changes what is shown.
 * - `gap`: a new stack at `gapIndex` (0 = left of the first stack, count = right of
 *   the last). `level` remembers the last stack slot so that stepping back into a
 *   stack keeps the height above the floor; absent means 0.
 */
export type DropPlace =
    | {readonly kind: 'stack'; readonly columnIndex: number; readonly place: number}
    | {readonly kind: 'gap'; readonly gapIndex: number; readonly level?: number};

function requireInteger(value: unknown, name: string, max: number): asserts value is number {
    if (typeof value !== 'number' || !Number.isInteger(value))
        throw new TypeError(`${name} must be an integer`);
    if (value < 0 || value > max)
        throw new RangeError(`${name} must be between 0 and ${max}`);
}

function requireDropPlace(layout: StackMapLayout, place: DropPlace): void {
    if (place === null || typeof place !== 'object')
        throw new TypeError('Drop place must be an object');
    if (place.kind === 'stack') {
        requireInteger(place.columnIndex, 'Column index', layout.columns.length - 1);
        requireInteger(place.place, 'Place', layout.columns[place.columnIndex]?.workspaceIds.length ?? 0);
    } else if (place.kind === 'gap') {
        requireInteger(place.gapIndex, 'Gap index', layout.columns.length);
        if (place.level !== undefined)
            requireInteger(place.level, 'Level', Number.MAX_SAFE_INTEGER);
    } else {
        throw new RangeError('Unknown drop place kind');
    }
}

/** The dragged tile's own slot; `dropTargetForPlace` maps it to `unchanged`. */
export function initialDropPlace(layout: StackMapLayout, draggedWorkspaceId: string): DropPlace {
    const dragged = requireTile(layout, draggedWorkspaceId);
    return {kind: 'stack', columnIndex: dragged.columnIndex, place: dragged.rowIndex};
}

/**
 * One keyboard step of the insertion marker. Up/down move within a stack
 * (clamped, no effect in a gap); left/right walk gap, stack, gap ... across the
 * whole map and stay at the outer gaps. Entering a stack keeps the slot number,
 * limited to the stack's height. Empty stacks are visited with slot 0.
 */
export function stepDropPlace(layout: StackMapLayout, draggedWorkspaceId: string, from: DropPlace,
    direction: MapDirection): DropPlace {
    requireTile(layout, draggedWorkspaceId);
    requireDropPlace(layout, from);
    if (direction !== 'left' && direction !== 'right' && direction !== 'up' && direction !== 'down')
        throw new RangeError('Unknown direction');
    const heightOf = (columnIndex: number): number => layout.columns[columnIndex]?.workspaceIds.length ?? 0;

    if (from.kind === 'stack') {
        switch (direction) {
        case 'up':
            return {...from, place: Math.min(from.place + 1, heightOf(from.columnIndex))};
        case 'down':
            return {...from, place: Math.max(from.place - 1, 0)};
        case 'left':
            return {kind: 'gap', gapIndex: from.columnIndex, level: from.place};
        default:
            return {kind: 'gap', gapIndex: from.columnIndex + 1, level: from.place};
        }
    }
    const level = from.level ?? 0;
    if (direction === 'left' && from.gapIndex > 0) {
        const columnIndex = from.gapIndex - 1;
        return {kind: 'stack', columnIndex, place: Math.min(level, heightOf(columnIndex))};
    }
    if (direction === 'right' && from.gapIndex < layout.columns.length) {
        const columnIndex = from.gapIndex;
        return {kind: 'stack', columnIndex, place: Math.min(level, heightOf(columnIndex))};
    }
    return from;
}

/**
 * One keyboard press (decision Q6): like `stepDropPlace`, but every press changes
 * what is shown. From a visible mark, one step suffices, even onto a "stay" place
 * (the mark disappears). From a "stay" place, stepping continues past further
 * "stay" places until a visible target appears or the map edge stops it; at the
 * edge the last place reached is returned, so nothing shown changes there.
 *
 * Terminates: in a fixed direction `stepDropPlace` either moves strictly onward
 * (up/down along a stack's slots, left/right along the gap, stack, gap ... order)
 * or returns the same place at a clamp, which ends the loop.
 */
export function nextDropPlace(layout: StackMapLayout, draggedWorkspaceId: string, from: DropPlace,
    direction: MapDirection): DropPlace {
    let place = stepDropPlace(layout, draggedWorkspaceId, from, direction);
    // Leaving a visible mark for "stay" hides the mark: already a visible change.
    if (dropTargetForPlace(layout, draggedWorkspaceId, from).kind !== 'unchanged')
        return place;
    while (dropTargetForPlace(layout, draggedWorkspaceId, place).kind === 'unchanged') {
        const next = stepDropPlace(layout, draggedWorkspaceId, place, direction);
        if (samePlace(next, place))
            return place;
        place = next;
    }
    return place;
}

// `level` is ignored: a gap step that does not move returns the same place anyway.
function samePlace(a: DropPlace, b: DropPlace): boolean {
    if (a.kind === 'stack')
        return b.kind === 'stack' && a.columnIndex === b.columnIndex && a.place === b.place;
    return b.kind === 'gap' && a.gapIndex === b.gapIndex;
}

/** Same result and marker as `resolveDrop` for a pointer in the corresponding slot or gap. */
export function dropTargetForPlace(layout: StackMapLayout, draggedWorkspaceId: string, place: DropPlace): DropTarget {
    const dragged = requireTile(layout, draggedWorkspaceId);
    requireDropPlace(layout, place);
    return place.kind === 'stack'
        ? stackDropTarget(layout, dragged, place.columnIndex, place.place)
        : gapDropTarget(layout, dragged, place.gapIndex);
}

/**
 * Scroll delta per tick while dragging near the viewport edge. `pointer` is in
 * viewport coordinates. Per axis: 0 outside the `band`, otherwise proportional to
 * the depth into the band, up to `maxStep`; negative toward top/left. A pointer
 * up to `band` outside the viewport counts as full depth; farther out on either
 * axis there is no scrolling at all, so a pointer that has left the map does not
 * keep it moving. A band wider than half the viewport is limited to half inside
 * it so opposite bands never overlap. The caller applies `clampScroll`.
 */
export function edgeScrollStep(viewport: Size, pointer: Point, band: number, maxStep: number): Point {
    requireSize(viewport);
    requirePoint(pointer);
    requireNumber(band, 'Band', 0, false);
    requireNumber(maxStep, 'Maximum step', 0, true);
    if (pointer.x < -band || pointer.x > viewport.width + band ||
            pointer.y < -band || pointer.y > viewport.height + band)
        return {x: 0, y: 0};
    const axis = (position: number, size: number): number => {
        const width = Math.min(band, size / 2);
        if (width <= 0)
            return 0;
        if (position < width)
            return -maxStep * Math.min((width - position) / width, 1) || 0;
        if (position > size - width)
            return maxStep * Math.min((position - (size - width)) / width, 1) || 0;
        return 0;
    };
    return {x: axis(pointer.x, viewport.width), y: axis(pointer.y, viewport.height)};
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
