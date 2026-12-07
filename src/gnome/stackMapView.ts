// Stack map tiles on the overview's second stage (M3 P5a, D03/D06, decision 0006).
//
// The view only reads snapshots of the binding and sends actions by workspace ID;
// it keeps no own workspace list and never touches Meta.Workspace. Placement,
// scrolling and keyboard neighbours come from the pure geometry in
// ../map/stackMapLayout.ts. All tiles are rebuilt on every change (few tiles).
// Live window previews follow in P6.
//
// Scrolling: the ScrollView's adjustments equal content coordinates of the
// layout (St.Viewport sets lower 0, page-size the visible size and upper at least
// the content size). Page sizes are only known after allocation, so scroll
// requests wait in `#pending` until the adjustments report them. Every map entry
// (show()) starts at the common floor with the active tile revealed; a redraw
// while the map stays open keeps the distance to the floor, because the tiles
// stand on it and the top edge moves when the tallest stack changes.
//
// Reordering (P5b; D03-A, Q1, Q2, Q6): one reorder at a time, by pointer or by
// keyboard. It holds only the dragged workspace ID and the current DropTarget; the
// model and the native order change once, on drop, through exactly one binding
// call. The dragged tile stays in place, dimmed, and an insertion mark on the
// canvas shows the target: no actor is reparented or cloned, so a redraw never has
// to account for a moving tile. Every snapshot or window notification, every
// redraw, the map leaving the screen and destroy() cancel a reorder first, so a
// drop never uses geometry that no longer matches the model; the user starts
// again on the redrawn map. The binding re-validates the IDs anyway (`stale`).
// - Pointer: like GNOME's DND (ui/dnd.js, 51), St.DndStartGesture on each tile
//   decides when a press becomes a drag (GNOME's own threshold handling), so a
//   press and release without moving stays a click. Main.pushModal() on a 0x0
//   event actor in uiGroup then delivers motion, release and keys to that actor,
//   wherever the pointer is; it also takes key focus (Escape) and blocks
//   keybindings until popModal() hands focus back. Release over the map drops,
//   release outside or Escape cancels; a timer scrolls while the pointer is near
//   an edge, inside the map or at most one edge band outside it (edgeScrollStep).
//   dragBegin/dragMotion/dragEnd are the same path with canvas coordinates; the
//   isolated VM probe uses them because the headless virtual pointer does not
//   reach the map.
// - Keyboard (Q6): StackMapContent calls reorderStep() for Ctrl+arrow on a
//   focused tile, reorderDrop() when Ctrl is released and cancelReorder() for
//   Escape. Each step uses nextDropPlace(), so every press changes what is
//   shown except at the map edge. Focus leaving the dragged tile cancels.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {
    clampScroll,
    dropTargetForPlace,
    edgeScrollStep,
    floorScroll,
    initialDropPlace,
    layoutStackMap,
    markerRect,
    neighbourTile,
    nextDropPlace,
    resolveDrop,
    revealRect,
    revealTile,
    tileLabel,
    tileMetricsFor,
    type DropPlace,
    type DropTarget,
    type MapDirection,
    type Point,
    type Rect,
    type StackMapLayout,
} from '../map/stackMapLayout.js';
import type {ActionResult, WorkspaceBinding} from './workspaceBinding.js';

export const MAP_NAME = 'workspace-extender-stack-map';
/** At most this many entries in a tile's icon row; with more apps the last one becomes "+N". */
const MAX_ICONS = 4;
/** Largest app icon in design pixels, like GNOME's 48px app switcher icons. */
const MAX_ICON_SIZE = 48;
/** Paint opacity of the dragged tile (0-255), set in code: St 51's ThemeNode offers no opacity. */
const DRAGGING_OPACITY = 128;
/** Thickness of the insertion mark in design pixels. */
const MARKER_THICKNESS = 4;
/** Edge scrolling while dragging: band width and largest step per tick in design pixels. */
const EDGE_BAND = 48;
const EDGE_MAX_STEP = 12;
const EDGE_INTERVAL_MS = 16;
const UNCHANGED: DropTarget = {kind: 'unchanged'};

/** A reorder in progress, as exposed to the probe. */
export interface MapReorder {
    readonly kind: 'pointer' | 'keyboard';
    readonly workspaceId: string;
    /** Where a drop would lead now; `unchanged` shows no mark. */
    readonly target: DropTarget;
}

/**
 * How a reorder ended: `moved`, `unchanged` (dropped on its own place) or `stale`
 * from the binding; `cancelled` without a binding call; `failed` if the binding threw.
 */
export type ReorderOutcome = 'moved' | 'unchanged' | 'stale' | 'cancelled' | 'failed';

type ActiveReorder =
    | {readonly kind: 'pointer'; readonly workspaceId: string; target: DropTarget}
    | {readonly kind: 'keyboard'; readonly workspaceId: string; target: DropTarget; place: DropPlace};

interface PointerDrag {
    readonly eventActor: Clutter.Actor;
    readonly destroyId: number;
    grab: Clutter.Grab | null;
    /** Input device that started the drag; null for probe drags (any pointer counts). */
    readonly sprite: Clutter.Sprite | null;
    timerId: number;
    /** Pointer in canvas (content) coordinates. */
    canvas: Point;
    /** Pointer relative to the map actor, or null if it could not be converted. */
    viewport: Point | null;
}

function isPoint(point: Point | null): point is Point {
    return point !== null && typeof point === 'object' && Number.isFinite(point.x) && Number.isFinite(point.y);
}

interface ScrollRequest {
    /** Start at the common floor and the left edge (decision 0004) before revealing. */
    readonly floor: boolean;
    /**
     * Unless `floor`: distance between the visible bottom edge and the bottom of
     * the content to restore after a redraw, or null to keep the current offset.
     */
    readonly bottomGap: number | null;
    /** Tile to bring fully into view, or null. */
    readonly id: string | null;
}

export class StackMapView {
    readonly #binding: WorkspaceBinding;
    readonly #onActivated: () => void;
    /** The ScrollView to place in the overview. */
    readonly actor: St.ScrollView;
    #destroyed = false;
    readonly #canvas: St.Widget;
    readonly #hadjustment: St.Adjustment;
    readonly #vadjustment: St.Adjustment;
    #signals: {object: {disconnect(id: number): void}; id: number}[] = [];
    #unsubscribe: (() => void) | null;
    #unsubscribeWindows: (() => void) | null;
    #idleId = 0;
    // Something changed while the map was not on screen; redraw when it is.
    #dirty = true;
    // show() was called while the actor was not mapped; enter once it is.
    #entering = false;
    #layout: StackMapLayout | null = null;
    #activeId: string | null = null;
    readonly #tiles = new Map<string, St.Button>();
    // Workspace of the tile that currently has key focus; maintained by the tiles'
    // key-focus-in/out handlers.
    #focusedId: string | null = null;
    // Keep an ID across search, where GNOME moves key focus out of the map.
    #lastFocusedId: string | null = null;
    #focusIdleId = 0;
    #pending: ScrollRequest | null = null;
    #scale = 1;
    #reorder: ActiveReorder | null = null;
    #drag: PointerDrag | null = null;
    #marker: St.Widget | null = null;
    // Set while popModal() hands key focus back after a pointer drag; that focus
    // change is no user navigation and must not scroll the map.
    #restoringFocus = false;

    /**
     * `onActivated` runs after a tile activated its workspace (the overview
     * integration closes the overview). Nothing is drawn before the first show().
     */
    constructor(binding: WorkspaceBinding, onActivated: () => void) {
        this.#binding = binding;
        this.#onActivated = onActivated;
        // Fixed positions from the layout; the viewport centres the canvas while it
        // is smaller than the visible area and scrolls it otherwise.
        this.#canvas = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const viewport = new St.Viewport({layout_manager: new Clutter.BinLayout()});
        viewport.add_child(this.#canvas);
        const actor = new St.ScrollView({
            name: MAP_NAME,
            style_class: 'workspace-extender-map',
            x_expand: true,
            y_expand: true,
            overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.AUTOMATIC,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            enable_mouse_scrolling: true,
            child: viewport,
        });
        this.actor = actor;
        this.#hadjustment = actor.hadjustment;
        this.#vadjustment = actor.vadjustment;

        // `changed` covers page-size and upper, which St.Viewport sets on allocation.
        this.#connect(this.#hadjustment, this.#hadjustment.connect('changed', () => this.#applyPending()));
        this.#connect(this.#vadjustment, this.#vadjustment.connect('changed', () => this.#applyPending()));
        this.#connect(actor, actor.connect('notify::mapped', () => {
            if (!actor.mapped) {
                if (this.#focusIdleId !== 0)
                    GLib.source_remove(this.#focusIdleId);
                this.#focusIdleId = 0;
                // Overview closing, app grid or search shown: a reorder ends unseen.
                this.#finish(false);
                return;
            }
            if (this.#entering) {
                this.#enter();
            } else {
                // Back on screen without a new entry, e.g. returning from search:
                // catch up on changes but keep the scroll position.
                if (this.#dirty)
                    this.#render();
                this.restoreFocusAfterSearch();
            }
        }));
        // The parent may destroy the actor first. The adjustments outlive it as long
        // as this view references them, so their handlers are disconnected too.
        this.#connect(actor, actor.connect('destroy', () => {
            this.#disconnectAll();
            this.#release();
        }));

        this.#unsubscribe = binding.subscribe(() => this.#onChange());
        this.#unsubscribeWindows = binding.subscribeWindows(() => this.#onChange());
    }

    // Read-only state for the isolated VM integration probe; not a stable interface.

    /** Tile buttons of the last drawing by workspace ID. */
    get tiles(): ReadonlyMap<string, St.Button> {
        return this.#tiles;
    }

    /** Workspace of the tile that currently has key focus, or null. */
    get focusedWorkspaceId(): string | null {
        return this.#focusedId;
    }

    /** Geometry of the last drawing, or null before the first one. */
    get layout(): StackMapLayout | null {
        return this.#layout;
    }

    /** The reorder in progress, or null. */
    get reorder(): MapReorder | null {
        const reorder = this.#reorder;
        return reorder ? {kind: reorder.kind, workspaceId: reorder.workspaceId, target: reorder.target} : null;
    }

    /** The insertion mark on the canvas, or null; hidden while the target is `unchanged`. */
    get marker(): St.Widget | null {
        return this.#marker;
    }

    // Pointer drag in canvas coordinates. Real pointer events take this path too;
    // the isolated VM probe calls it directly. Not a stable interface.

    /**
     * Start a pointer drag of a tile at `canvasPoint`. False if the map is not on
     * screen, the ID has no tile or a reorder is already in progress.
     */
    dragBegin(workspaceId: string, canvasPoint: Point): boolean {
        return this.#beginDrag(workspaceId, canvasPoint, null);
    }

    /** Move the dragged pointer; false without a pointer drag. */
    dragMotion(canvasPoint: Point): boolean {
        if (this.#reorder?.kind !== 'pointer' || !isPoint(canvasPoint))
            return false;
        this.#updatePointer(canvasPoint, null);
        return true;
    }

    /**
     * Release the pointer at `canvasPoint`: over the map's visible area it drops,
     * elsewhere or with null it cancels.
     */
    dragEnd(canvasPoint: Point | null): ReorderOutcome {
        if (this.#reorder?.kind !== 'pointer')
            return 'cancelled';
        if (!isPoint(canvasPoint))
            return this.#finish(false);
        this.#updatePointer(canvasPoint, null);
        const viewport = this.#drag?.viewport ?? null;
        return this.#finish(viewport !== null && this.#inside(viewport));
    }

    /**
     * Keyboard reorder (Q6): start a grab of the focused tile at its own place if
     * none is active, then move the insertion mark one step. False when no tile has
     * key focus (the key then moves focus as usual).
     */
    reorderStep(direction: MapDirection): boolean {
        const layout = this.#layout;
        if (this.#destroyed || !this.actor.mapped || !layout)
            return false;
        let reorder = this.#reorder;
        // A pointer drag owns the input until it ends.
        if (reorder?.kind === 'pointer')
            return true;
        try {
            if (!reorder) {
                const id = this.#keyFocusedId();
                if (id === null)
                    return false;
                reorder = {kind: 'keyboard', workspaceId: id, target: UNCHANGED, place: initialDropPlace(layout, id)};
                this.#reorder = reorder;
                this.#markDragged(id);
            }
            reorder.place = nextDropPlace(layout, reorder.workspaceId, reorder.place, direction);
            const target = dropTargetForPlace(layout, reorder.workspaceId, reorder.place);
            this.#setTarget(target);
            if (target.kind !== 'unchanged')
                this.#reveal(markerRect(target.marker, this.#markerThickness()));
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map reorder failed');
            this.#finish(false);
        }
        return true;
    }

    /** Drop the keyboard grab at the shown target. */
    reorderDrop(): ReorderOutcome {
        return this.#reorder?.kind === 'keyboard' ? this.#finish(true) : 'cancelled';
    }

    /** Cancel any reorder without changing anything. */
    cancelReorder(): void {
        this.#finish(false);
    }

    /**
     * A new entry into the map: draw, then scroll to the common floor and reveal
     * the active tile once the visible size is known. Runs now if the actor is
     * mapped, otherwise as soon as it is; call it before showing the actor so that
     * the map is drawn only once.
     */
    show(): void {
        if (this.#destroyed)
            return;
        this.#entering = true;
        if (this.actor.mapped)
            this.#enter();
    }

    /** Restore after GNOME has unmapped its fading search controller and reset focus. */
    restoreFocusAfterSearch(): void {
        if (this.#destroyed || !this.actor.mapped || this.#focusIdleId !== 0)
            return;
        this.#focusIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#focusIdleId = 0;
            if (!this.#destroyed && this.actor.mapped && Main.modalCount <= 1) {
                const id = this.#lastFocusedId !== null && this.#tiles.has(this.#lastFocusedId)
                    ? this.#lastFocusedId : this.#initialId();
                // Restoring focus must not change the manually chosen viewport.
                this.#restoringFocus = true;
                try {
                    if (id !== null)
                        this.#tiles.get(id)?.grab_key_focus();
                } finally {
                    this.#restoringFocus = false;
                }
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Focus the active tile, or the first one if the active workspace is not on the map. */
    focusInitial(): void {
        const id = this.#initialId();
        if (id === null)
            return;
        this.#tiles.get(id)?.grab_key_focus();
        // A tile that already had focus emits no key-focus-in.
        this.#requestReveal(id);
    }

    /**
     * Move key focus to the neighbouring tile. At an edge focus stays and the key
     * is still consumed. Returns false only when the map has no tiles.
     */
    moveFocus(direction: MapDirection): boolean {
        const layout = this.#layout;
        if (!layout || this.#tiles.size === 0)
            return false;
        const current = this.#keyFocusedId();
        if (current === null) {
            this.focusInitial();
            return true;
        }
        const next = neighbourTile(layout, current, direction);
        if (next !== null)
            this.#tiles.get(next)?.grab_key_focus();
        return true;
    }

    /** Release subscriptions, pending work and the actor. Safe to call repeatedly. */
    destroy(): void {
        if (this.#destroyed)
            return;
        this.#disconnectAll();
        this.#release();
        this.actor.destroy();
    }

    #disconnectAll(): void {
        for (const {object, id} of this.#signals)
            object.disconnect(id);
        this.#signals = [];
    }

    #release(): void {
        this.#finish(false);
        this.#destroyed = true;
        this.#unsubscribe?.();
        this.#unsubscribe = null;
        this.#unsubscribeWindows?.();
        this.#unsubscribeWindows = null;
        if (this.#idleId !== 0)
            GLib.source_remove(this.#idleId);
        this.#idleId = 0;
        if (this.#focusIdleId !== 0)
            GLib.source_remove(this.#focusIdleId);
        this.#focusIdleId = 0;
        this.#lastFocusedId = null;
        this.#pending = null;
        this.#entering = false;
        this.#tiles.clear();
        this.#layout = null;
        this.#focusedId = null;
    }

    #connect(object: {disconnect(id: number): void}, id: number): void {
        this.#signals.push({object, id});
    }

    // The model or the windows changed: whatever a reorder showed may be wrong now.
    #onChange(): void {
        this.#finish(false);
        this.#queueRender();
    }

    // Snapshot and window changes arrive in bursts; one redraw per idle cycle.
    #queueRender(): void {
        if (this.#destroyed)
            return;
        if (!this.actor.mapped) {
            this.#dirty = true;
            return;
        }
        if (this.#idleId !== 0)
            return;
        this.#idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#idleId = 0;
            // Hidden meanwhile: draw when it is on screen again, not off-screen now.
            if (this.actor.mapped)
                this.#render();
            else
                this.#dirty = true;
            return GLib.SOURCE_REMOVE;
        });
    }

    #enter(): void {
        this.#entering = false;
        // Set before drawing, so that #render() does not keep the old position.
        this.#pending = {floor: true, bottomGap: null, id: null};
        this.#render();
        const active = this.#activeId !== null && this.#tiles.has(this.#activeId) ? this.#activeId : null;
        this.#pending = {floor: true, bottomGap: null, id: active};
        this.#applyPending();
    }

    #render(): void {
        if (this.#destroyed)
            return;
        // The tiles and the mark are about to be replaced.
        this.#finish(false);
        if (this.#idleId !== 0)
            GLib.source_remove(this.#idleId);
        this.#idleId = 0;
        this.#dirty = false;
        const focus = global.stage.get_key_focus();
        const hadFocus = focus !== null && this.actor.contains(focus);
        // Read before the tiles are replaced; their focus handlers clear #focusedId.
        const focusedBefore = hadFocus ? this.#keyFocusedId() : null;
        // Keep the distance to the floor while the map stays open (see the header).
        // A pending request already describes where to go. A layout that fitted has
        // gap 0, so a map that starts to overflow keeps its floor in view.
        const previous = this.#layout;
        const v = this.#vadjustment;
        const bottomGap = this.#pending === null && previous !== null && v.page_size > 0
            ? Math.max(0, previous.height - (v.value + v.page_size)) : null;
        try {
            this.#build();
        } catch (error) {
            // Only the map suffers; the overview and the workspace core keep working.
            logError(error as object, 'Workspace Extender: stack map could not be drawn');
        }
        // Normally null: none of the new tiles has key focus yet.
        this.#focusedId = this.#keyFocusedId();
        if (bottomGap !== null && this.#pending === null)
            this.#pending = {floor: false, bottomGap, id: null};
        if (hadFocus) {
            // The focused tile was rebuilt; keep focus on its workspace, or fall back
            // like focusInitial() if it vanished, so the keyboard stays in the map.
            const id = focusedBefore !== null && this.#tiles.has(focusedBefore) ? focusedBefore : this.#initialId();
            this.#restoringFocus = true;
            try {
                if (id !== null)
                    this.#tiles.get(id)?.grab_key_focus();
            } finally {
                this.#restoringFocus = false;
            }
        }
        this.#applyPending();
    }

    #build(): void {
        const snapshot = this.#binding.model.snapshot;
        const columns = snapshot.columns.filter(column => column.workspaceIds.length > 0);
        const monitor = Main.layoutManager.primaryMonitor;
        const screen = monitor
            ? {width: monitor.width, height: monitor.height}
            : {width: global.stage.width, height: global.stage.height};
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.#scale = scale;
        const layout = layoutStackMap(columns, tileMetricsFor(screen, scale));
        // create_icon_texture() takes design pixels and scales them itself (like
        // GNOME's dash and app switcher); tile sizes are already in stage pixels.
        const iconSize = Math.max(1, Math.floor(Math.min(MAX_ICON_SIZE * scale, layout.metrics.tileHeight / 3) / scale));

        this.#canvas.destroy_all_children();
        this.#tiles.clear();
        this.#layout = layout;
        this.#activeId = snapshot.activeWorkspaceId;
        this.#canvas.set_size(layout.width, layout.height);
        for (const tile of layout.tiles) {
            const id = tile.workspaceId;
            const active = id === this.#activeId;
            const button = this.#tile(layout, id, iconSize, active);
            button.set_position(tile.x, tile.y);
            button.set_size(tile.width, tile.height);
            if (active)
                button.add_style_class_name('active');
            this.#canvas.add_child(button);
            this.#tiles.set(id, button);
        }
    }

    #tile(layout: StackMapLayout, id: string, iconSize: number, active: boolean): St.Button {
        const label = tileLabel(layout, id);
        const button = new St.Button({
            style_class: 'workspace-extender-tile',
            can_focus: true,
            reactive: true,
            track_hover: true,
            clip_to_allocation: true,
            // Q7: the active state must not rely on the border colour alone.
            accessible_name: active ? `${label.accessible}, current` : label.accessible,
        });
        // Carries the focus ring (stylesheet.css, Q7), so the ring keeps a gap to
        // the tile's border. A bin layout overlays its children: the number (and
        // the active bar) sit in the top-left corner, the icons are centred on the
        // whole tile, independent of the number and of whether the bar is shown.
        const content = new St.Widget({
            style_class: 'workspace-extender-tile-content',
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
            y_expand: true,
        });
        // BinLayout honours a child's alignment only when the child expands;
        // otherwise it centres it (observed in the VM, 2026-12-07).
        const corner = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
            x_expand: true,
            y_expand: true,
        });
        corner.add_child(new St.Label({
            text: label.short,
            style_class: 'workspace-extender-tile-number',
            x_align: Clutter.ActorAlign.START,
        }));
        // Q7: a shape cue for the active workspace, only on the active tile.
        if (active) {
            corner.add_child(new St.Widget({
                style_class: 'workspace-extender-tile-active-bar',
                x_align: Clutter.ActorAlign.START,
            }));
        }
        content.add_child(corner);
        content.add_child(this.#icons(id, iconSize));
        button.set_child(content);
        // St.Button also emits clicked for Return, KP_Enter, ISO_Enter and space while
        // focused; GNOME's app grid relies on the same for its icons (appDisplay.js).
        button.connect('clicked', () => this.#activate(id));
        button.connect('key-focus-in', () => {
            this.#focusedId = id;
            this.#lastFocusedId = id;
            if (!this.#restoringFocus)
                this.#requestReveal(id);
        });
        button.connect('key-focus-out', () => {
            if (this.#focusedId === id)
                this.#focusedId = null;
            // A keyboard grab follows the focused tile; focus elsewhere ends it.
            if (this.#reorder?.kind === 'keyboard' && this.#reorder.workspaceId === id)
                this.#finish(false);
        });
        // GNOME's drag start detection, as in ui/dnd.js; a drag then never ends as
        // a click (see #beginDrag).
        const gesture = new St.DndStartGesture({manual_mode: false, timeout_threshold: 0});
        gesture.connect('recognize', () => this.#onDragRecognized(id, gesture));
        button.add_action(gesture);
        return button;
    }

    // One icon per app, in the order of its first window on this workspace.
    #icons(id: string, size: number): St.BoxLayout {
        const row = new St.BoxLayout({
            style_class: 'workspace-extender-tile-icons',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            y_expand: true,
        });
        const tracker = Shell.WindowTracker.get_default();
        const apps: Shell.App[] = [];
        for (const window of this.#binding.windowsOf(id)) {
            const app = tracker.get_window_app(window);
            if (app && !apps.includes(app))
                apps.push(app);
        }
        const shown = apps.length > MAX_ICONS ? MAX_ICONS - 1 : apps.length;
        for (const app of apps.slice(0, shown))
            row.add_child(app.create_icon_texture(size));
        if (apps.length > shown) {
            row.add_child(new St.Label({
                text: `+${apps.length - shown}`,
                style_class: 'workspace-extender-tile-more',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        return row;
    }

    #activate(id: string): void {
        try {
            const result = this.#binding.activateWorkspace(id, global.get_current_time());
            // A stale ID vanished meanwhile; the redraw shows the current state instead.
            if (result.kind === 'activated')
                this.#onActivated();
            else
                this.#queueRender();
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map selection failed');
        }
    }

    #onDragRecognized(id: string, gesture: St.DndStartGesture): void {
        try {
            const event = gesture.get_drag_triggering_event();
            const [x, y] = event.get_coords();
            const point = this.#stageToCanvas(x, y);
            if (point !== null)
                this.#beginDrag(id, point, this.#spriteOf(event));
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map drag failed');
            this.#finish(false);
        }
    }

    #beginDrag(id: string, canvasPoint: Point, sprite: Clutter.Sprite | null): boolean {
        if (this.#destroyed || !this.actor.mapped || this.#reorder !== null || !this.#layout ||
                !this.#tiles.has(id) || !isPoint(canvasPoint))
            return false;
        const eventActor = new Clutter.Actor({width: 0, height: 0, reactive: true});
        Main.layoutManager.uiGroup.add_child(eventActor);
        eventActor.connect('event', (_actor, event: Clutter.Event) => this.#onDragEvent(event));
        // Connected before pushModal() so it runs before GNOME's own destroy handler
        // and pops the modal itself; that handler then finds nothing left to pop.
        const destroyId = eventActor.connect('destroy', () => {
            if (this.#drag?.eventActor === eventActor)
                this.#finish(false);
        });
        const drag: PointerDrag = {eventActor, destroyId, grab: null, sprite, timerId: 0, canvas: canvasPoint, viewport: null};
        this.#drag = drag;
        this.#reorder = {kind: 'pointer', workspaceId: id, target: UNCHANGED};
        try {
            // Default action mode NONE, like GNOME's DND: no keybinding runs mid-drag.
            drag.grab = Main.pushModal(eventActor) as Clutter.Grab;
            // The press now belongs to the drag; never let it end as a click.
            this.#tiles.get(id)?.fake_release();
            this.#markDragged(id);
            drag.timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, EDGE_INTERVAL_MS, () => this.#edgeScroll(drag));
            this.#updatePointer(canvasPoint, null);
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map drag failed');
            this.#finish(false);
            return false;
        }
        return true;
    }

    // Events reach the event actor because it holds the modal grab and key focus.
    #onDragEvent(event: Clutter.Event): boolean {
        const drag = this.#drag;
        if (!drag)
            return Clutter.EVENT_PROPAGATE;
        try {
            const type = event.type();
            if (type === Clutter.EventType.KEY_PRESS || type === Clutter.EventType.KEY_RELEASE) {
                if (type === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape)
                    this.#finish(false);
                return Clutter.EVENT_STOP;
            }
            if (type !== Clutter.EventType.MOTION && type !== Clutter.EventType.BUTTON_RELEASE &&
                    type !== Clutter.EventType.TOUCH_UPDATE && type !== Clutter.EventType.TOUCH_END &&
                    type !== Clutter.EventType.TOUCH_CANCEL)
                return Clutter.EVENT_PROPAGATE;
            // Like ui/dnd.js: only the device that started the drag moves or drops it.
            if (drag.sprite !== null && this.#spriteOf(event) !== drag.sprite)
                return Clutter.EVENT_PROPAGATE;
            if (type === Clutter.EventType.TOUCH_CANCEL) {
                this.#finish(false);
                return Clutter.EVENT_STOP;
            }
            const [x, y] = event.get_coords();
            const point = this.#stageToCanvas(x, y);
            if (type === Clutter.EventType.MOTION || type === Clutter.EventType.TOUCH_UPDATE) {
                if (point !== null)
                    this.dragMotion(point);
            } else {
                this.dragEnd(point);
            }
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map drag failed');
            this.#finish(false);
        }
        return Clutter.EVENT_STOP;
    }

    // `viewport` is given by edge scrolling, where the pointer stays put on screen.
    #updatePointer(canvasPoint: Point, viewport: Point | null): void {
        const drag = this.#drag;
        const reorder = this.#reorder;
        const layout = this.#layout;
        if (!drag || reorder?.kind !== 'pointer' || !layout)
            return;
        drag.canvas = canvasPoint;
        drag.viewport = viewport ?? this.#toViewport(canvasPoint);
        // Releasing outside the map cancels, so no mark is shown there.
        const inside = drag.viewport !== null && this.#inside(drag.viewport);
        const target = inside ? resolveDrop(layout, reorder.workspaceId, canvasPoint) : UNCHANGED;
        this.#setTarget(target);
        drag.eventActor.set_cursor_type(target.kind === 'unchanged' ? Clutter.CursorType.NO_DROP : Clutter.CursorType.MOVE);
    }

    #edgeScroll(drag: PointerDrag): boolean {
        if (this.#drag !== drag)
            return GLib.SOURCE_REMOVE;
        const layout = this.#layout;
        const h = this.#hadjustment;
        const v = this.#vadjustment;
        if (!layout || !drag.viewport || h.page_size <= 0 || v.page_size <= 0)
            return GLib.SOURCE_CONTINUE;
        try {
            const [width, height] = this.actor.get_allocation_box().get_size();
            const step = edgeScrollStep({width, height}, drag.viewport,
                EDGE_BAND * this.#scale, EDGE_MAX_STEP * this.#scale);
            if (step.x === 0 && step.y === 0)
                return GLib.SOURCE_CONTINUE;
            const before = {x: h.value, y: v.value};
            const target = clampScroll(layout, {width: h.page_size, height: v.page_size},
                {x: before.x + step.x, y: before.y + step.y});
            h.set_value(target.x);
            v.set_value(target.y);
            const dx = h.value - before.x;
            const dy = v.value - before.y;
            // The content moved under a pointer that stayed where it was.
            if (dx !== 0 || dy !== 0)
                this.#updatePointer({x: drag.canvas.x + dx, y: drag.canvas.y + dy}, drag.viewport);
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map drag failed');
            this.#finish(false);
            return GLib.SOURCE_REMOVE;
        }
        return GLib.SOURCE_CONTINUE;
    }

    /** End the reorder; with `drop` act on its target. Idempotent. */
    #finish(drop: boolean): ReorderOutcome {
        const reorder = this.#reorder;
        if (!reorder)
            return 'cancelled';
        this.#endReorder();
        return drop ? this.#drop(reorder) : 'cancelled';
    }

    // Exactly one binding call per drop (D03-A); the binding notifies and the map redraws.
    #drop(reorder: ActiveReorder): ReorderOutcome {
        const target = reorder.target;
        if (target.kind === 'unchanged')
            return 'unchanged';
        let result: ActionResult;
        try {
            result = target.kind === 'workspace'
                ? this.#binding.moveWorkspace(reorder.workspaceId, target.columnId, target.index)
                : this.#binding.moveWorkspaceToNewColumn(reorder.workspaceId, target.gapIndex);
        } catch (error) {
            logError(error as object, 'Workspace Extender: stack map reorder failed');
            this.#queueRender();
            return 'failed';
        }
        switch (result.kind) {
        case 'moved':
            // The redraw keeps focus by workspace ID; the moved tile already has it.
            if (reorder.kind === 'keyboard' && this.#keyFocusedId() !== reorder.workspaceId)
                this.#tiles.get(reorder.workspaceId)?.grab_key_focus();
            return 'moved';
        case 'stale':
            // An ID vanished meanwhile; show the current state instead.
            this.#queueRender();
            return 'stale';
        default:
            return 'unchanged';
        }
    }

    // Releases everything a reorder owns: grab, timer, event actor, mark, tile style.
    #endReorder(): void {
        const reorder = this.#reorder;
        const drag = this.#drag;
        this.#reorder = null;
        this.#drag = null;
        if (drag) {
            if (drag.timerId !== 0)
                GLib.source_remove(drag.timerId);
            drag.timerId = 0;
            drag.eventActor.disconnect(drag.destroyId);
            if (drag.grab) {
                // Gives key focus back to whatever had it before the drag.
                this.#restoringFocus = true;
                try {
                    Main.popModal(drag.grab);
                } catch (error) {
                    logError(error as object, 'Workspace Extender: stack map drag grab could not be released');
                } finally {
                    this.#restoringFocus = false;
                }
                drag.grab = null;
            }
            drag.eventActor.destroy();
        }
        const marker = this.#marker;
        this.#marker = null;
        marker?.destroy();
        const tile = reorder ? this.#tiles.get(reorder.workspaceId) : undefined;
        if (tile) {
            tile.remove_style_class_name('dragging');
            tile.opacity = 255;
        }
    }

    #markDragged(id: string): void {
        const tile = this.#tiles.get(id);
        tile?.add_style_class_name('dragging');
        if (tile)
            tile.opacity = DRAGGING_OPACITY;
    }

    #setTarget(target: DropTarget): void {
        const reorder = this.#reorder;
        if (!reorder)
            return;
        reorder.target = target;
        if (target.kind === 'unchanged') {
            this.#marker?.hide();
            return;
        }
        let marker = this.#marker;
        if (!marker) {
            const created = new St.Widget({style_class: 'workspace-extender-drop-marker'});
            created.connect('destroy', () => {
                if (this.#marker === created)
                    this.#marker = null;
            });
            this.#canvas.add_child(created);
            this.#marker = created;
            marker = created;
        }
        this.#canvas.set_child_above_sibling(marker, null);
        const box = markerRect(target.marker, this.#markerThickness());
        marker.set_position(Math.round(box.x), Math.round(box.y));
        marker.set_size(Math.round(box.width), Math.round(box.height));
        marker.show();
    }

    #markerThickness(): number {
        return Math.max(1, Math.round(MARKER_THICKNESS * this.#scale));
    }

    #reveal(rect: Rect): void {
        const layout = this.#layout;
        const h = this.#hadjustment;
        const v = this.#vadjustment;
        if (!layout || h.page_size <= 0 || v.page_size <= 0)
            return;
        const target = revealRect(layout, {width: h.page_size, height: v.page_size}, {x: h.value, y: v.value}, rect);
        h.set_value(target.x);
        v.set_value(target.y);
    }

    #stageToCanvas(x: number, y: number): Point | null {
        const [ok, canvasX, canvasY] = this.#canvas.transform_stage_point(x, y);
        return ok ? {x: canvasX, y: canvasY} : null;
    }

    // Through the actors' transforms, so the viewport's scroll offset and the
    // centring of a small canvas are both accounted for.
    #toViewport(canvasPoint: Point): Point | null {
        const point = this.#canvas.apply_relative_transform_to_point(this.actor,
            new Graphene.Point3D({x: canvasPoint.x, y: canvasPoint.y, z: 0}));
        return Number.isFinite(point.x) && Number.isFinite(point.y) ? {x: point.x, y: point.y} : null;
    }

    // The allocation, not `width`/`height`: right after a redraw a relayout is queued
    // and those report the preferred (content) size, while the transforms used by
    // #toViewport still describe the allocated area (VM 2026-12-06: 720 vs. 800 px).
    #inside(viewport: Point): boolean {
        const [width, height] = this.actor.get_allocation_box().get_size();
        return viewport.x >= 0 && viewport.y >= 0 && viewport.x < width && viewport.y < height;
    }

    #spriteOf(event: Clutter.Event): Clutter.Sprite | null {
        return this.actor.get_context().get_backend().get_sprite(global.stage, event);
    }

    #initialId(): string | null {
        if (this.#activeId !== null && this.#tiles.has(this.#activeId))
            return this.#activeId;
        return this.#layout?.tiles[0]?.workspaceId ?? null;
    }

    #keyFocusedId(): string | null {
        const focus = global.stage.get_key_focus();
        if (!focus)
            return null;
        for (const [id, button] of this.#tiles) {
            if (button.contains(focus))
                return id;
        }
        return null;
    }

    #requestReveal(id: string): void {
        const pending = this.#pending;
        this.#pending = {floor: pending?.floor ?? false, bottomGap: pending?.bottomGap ?? null, id};
        this.#applyPending();
    }

    // Applies the pending scroll request once both page sizes are known. It stays
    // pending while an adjustment still clamps the target: right after a redraw the
    // adjustments describe the previous content until the next allocation, and
    // St.Viewport updates them one after the other, each with its own `changed`.
    #applyPending(): void {
        const pending = this.#pending;
        const layout = this.#layout;
        const h = this.#hadjustment;
        const v = this.#vadjustment;
        if (!pending || !layout || this.#destroyed || h.page_size <= 0 || v.page_size <= 0)
            return;
        const viewport = {width: h.page_size, height: v.page_size};
        let target: Point;
        if (pending.floor)
            target = floorScroll(layout, viewport);
        else if (pending.bottomGap !== null)
            target = clampScroll(layout, viewport, {x: h.value, y: layout.height - viewport.height - pending.bottomGap});
        else
            target = {x: h.value, y: v.value};
        if (pending.id !== null && layout.tiles.some(tile => tile.workspaceId === pending.id))
            target = revealTile(layout, viewport, target, pending.id);
        // Set directly, never eased: no animation to respect or to cancel.
        h.set_value(target.x);
        v.set_value(target.y);
        if (Math.abs(h.value - target.x) < 0.5 && Math.abs(v.value - target.y) < 0.5)
            this.#pending = null;
    }
}
