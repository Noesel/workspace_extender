// Stack map tiles on the overview's second stage (M3 P5a, D03/D06, decision 0006).
//
// The view only reads snapshots of the binding and sends actions by workspace ID;
// it keeps no own workspace list and never touches Meta.Workspace. Placement,
// scrolling and keyboard neighbours come from the pure geometry in
// ../map/stackMapLayout.ts. All tiles are rebuilt on every change (few tiles).
// Dragging, insertion marker, edge scrolling and keyboard reordering follow in
// P5b; live window previews in P6.
//
// Scrolling: the ScrollView's adjustments equal content coordinates of the
// layout (St.Viewport sets lower 0, page-size the visible size and upper at least
// the content size). Page sizes are only known after allocation, so scroll
// requests wait in `#pending` until the adjustments report them. Every map entry
// (show()) starts at the common floor with the active tile revealed; a redraw
// while the map stays open keeps the distance to the floor, because the tiles
// stand on it and the top edge moves when the tallest stack changes.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {
    clampScroll,
    floorScroll,
    layoutStackMap,
    neighbourTile,
    revealTile,
    tileLabel,
    tileMetricsFor,
    type MapDirection,
    type Point,
    type StackMapLayout,
} from '../map/stackMapLayout.js';
import type {WorkspaceBinding} from './workspaceBinding.js';

export const MAP_NAME = 'workspace-extender-stack-map';
/** At most this many entries in a tile's icon row; with more apps the last one becomes "+N". */
const MAX_ICONS = 4;
/** Largest app icon in design pixels, like GNOME's 48px app switcher icons. */
const MAX_ICON_SIZE = 48;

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
    #pending: ScrollRequest | null = null;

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
            if (!actor.mapped)
                return;
            if (this.#entering) {
                this.#enter();
            } else if (this.#dirty) {
                // Back on screen without a new entry, e.g. returning from search:
                // catch up on changes but keep the scroll position.
                this.#render();
            }
        }));
        // The parent may destroy the actor first. The adjustments outlive it as long
        // as this view references them, so their handlers are disconnected too.
        this.#connect(actor, actor.connect('destroy', () => {
            this.#disconnectAll();
            this.#release();
        }));

        this.#unsubscribe = binding.subscribe(() => this.#queueRender());
        this.#unsubscribeWindows = binding.subscribeWindows(() => this.#queueRender());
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
        this.#destroyed = true;
        this.#unsubscribe?.();
        this.#unsubscribe = null;
        this.#unsubscribeWindows?.();
        this.#unsubscribeWindows = null;
        if (this.#idleId !== 0)
            GLib.source_remove(this.#idleId);
        this.#idleId = 0;
        this.#pending = null;
        this.#entering = false;
        this.#tiles.clear();
        this.#layout = null;
        this.#focusedId = null;
    }

    #connect(object: {disconnect(id: number): void}, id: number): void {
        this.#signals.push({object, id});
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
            if (id !== null)
                this.#tiles.get(id)?.grab_key_focus();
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
            const button = this.#tile(layout, id, iconSize);
            button.set_position(tile.x, tile.y);
            button.set_size(tile.width, tile.height);
            if (id === this.#activeId)
                button.add_style_class_name('active');
            this.#canvas.add_child(button);
            this.#tiles.set(id, button);
        }
    }

    #tile(layout: StackMapLayout, id: string, iconSize: number): St.Button {
        const label = tileLabel(layout, id);
        const button = new St.Button({
            style_class: 'workspace-extender-tile',
            can_focus: true,
            reactive: true,
            track_hover: true,
            clip_to_allocation: true,
            accessible_name: label.accessible,
        });
        const content = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
        });
        content.add_child(new St.Label({
            text: label.short,
            style_class: 'workspace-extender-tile-number',
            x_align: Clutter.ActorAlign.START,
        }));
        content.add_child(this.#icons(id, iconSize));
        button.set_child(content);
        // St.Button also emits clicked for Return, KP_Enter, ISO_Enter and space while
        // focused; GNOME's app grid relies on the same for its icons (appDisplay.js).
        button.connect('clicked', () => this.#activate(id));
        button.connect('key-focus-in', () => {
            this.#focusedId = id;
            this.#requestReveal(id);
        });
        button.connect('key-focus-out', () => {
            if (this.#focusedId === id)
                this.#focusedId = null;
        });
        return button;
    }

    // One icon per app, in the order of its first window on this workspace.
    #icons(id: string, size: number): St.BoxLayout {
        const row = new St.BoxLayout({
            style_class: 'workspace-extender-tile-icons',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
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
