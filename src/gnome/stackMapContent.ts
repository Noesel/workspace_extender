// Content of the second overview stage (M3 P4, D01, decision 0006): either the
// stack map or GNOME's original app grid, which stays inside this widget as the
// very same object. The map's tiles, focus, scrolling and reordering live in the
// map view (stackMapView.ts, P5); this widget only switches content and routes keys.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import type {MapDirection} from '../map/stackMapLayout.js';

/** The part of GNOME's AppDisplay that callers of the overview rely on. */
export interface AppDisplayLike extends St.Widget {
    selectApp(id: string): void;
}

/** What the content needs from the map; implemented by StackMapView. */
export interface StackMapViewLike {
    readonly actor: St.Widget;
    /**
     * A new entry into the map: redraw and position the scroll, now or once the
     * actor is mapped. Call it before showing the actor, so the map draws once.
     */
    show(): void;
    /** Focus the tile to start keyboard use on. */
    focusInitial(): void;
    /** Move focus to a neighbouring tile; false if the key should propagate. */
    moveFocus(direction: MapDirection): boolean;
    /** The reorder in progress, or null. */
    readonly reorder: {readonly kind: 'pointer' | 'keyboard'} | null;
    /** Keyboard reorder (Q6): grab the focused tile if needed, move the mark; false without a focused tile. */
    reorderStep(direction: MapDirection): boolean;
    /** Drop the keyboard grab at the shown mark. */
    reorderDrop(): unknown;
    /** Cancel any reorder. */
    cancelReorder(): void;
}

const TAB_DIRECTIONS = new Map<number, St.DirectionType>([
    [Clutter.KEY_Tab, St.DirectionType.TAB_FORWARD],
    [Clutter.KEY_ISO_Left_Tab, St.DirectionType.TAB_BACKWARD],
]);

const ARROW_DIRECTIONS = new Map<number, MapDirection>([
    [Clutter.KEY_Left, 'left'],
    [Clutter.KEY_Right, 'right'],
    [Clutter.KEY_Up, 'up'],
    [Clutter.KEY_Down, 'down'],
]);

/** Modifiers that turn Ctrl+arrow into another shortcut; they never start a grab. */
const OTHER_MODIFIERS = Clutter.ModifierType.SHIFT_MASK | Clutter.ModifierType.MOD1_MASK |
    Clutter.ModifierType.SUPER_MASK | Clutter.ModifierType.MOD4_MASK;

/**
 * Modifiers held (pressed, latched or locked) when the current key event
 * arrived, or null if the controller cannot tell. KeyController reports the
 * modifiers in effect before the event, so for Ctrl+Left this includes Ctrl,
 * for Ctrl's own press it does not.
 */
function heldModifiers(keys: Clutter.KeyController): number | null {
    const [ok, pressed, latched, locked] = keys.get_state();
    return ok ? pressed | latched | locked : null;
}

export class StackMapContent extends St.Widget {
    static {
        GObject.registerClass({GTypeName: 'WorkspaceExtenderStackMapContent'}, this);
    }

    private _original: AppDisplayLike;
    private _onSelectApp: () => void;
    // The map's actor; the field name is read by the isolated VM probe.
    private _map: St.Widget;
    private _view: StackMapViewLike;
    private _showingApps = true;

    constructor(original: AppDisplayLike, onSelectApp: () => void, map: StackMapViewLike) {
        super({layout_manager: new Clutter.BinLayout(), can_focus: true, reactive: true,
            x_expand: true, y_expand: true});
        this._original = original;
        this._onSelectApp = onSelectApp;
        this._view = map;
        this._map = map.actor;
        this._map.hide();
        this.add_child(this._map);

        // Focus entering this widget goes to whatever is shown.
        this.connect('key-focus-in', () => {
            if (this._showingApps)
                this._original.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
            else
                this._view.focusInitial();
        });
        // Like GNOME's app grid, the map owns its keyboard traversal; apps and
        // search keep theirs. Arrows follow the stacks (left/right keep the height
        // above the common floor); Tab walks the tiles in St's focus order.
        // Holding Ctrl reorders (Q6): Ctrl+arrow grabs the focused tile and moves
        // the insertion mark, releasing Ctrl drops, Escape cancels. A pointer drag
        // never reaches this controller: its event actor holds key focus and grab.
        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            if (this._showingApps)
                return Clutter.EVENT_PROPAGATE;
            const [, symbol] = keys.get_key();
            const modifiers = heldModifiers(keys);
            const control = modifiers === null ? null : (modifiers & Clutter.ModifierType.CONTROL_MASK) !== 0;
            const arrow = ARROW_DIRECTIONS.get(symbol);
            if (this._view.reorder?.kind === 'keyboard') {
                // Stopped, or GNOME would leave the map (Escape goes back to the window picker).
                if (symbol === Clutter.KEY_Escape) {
                    this._view.cancelReorder();
                    return Clutter.EVENT_STOP;
                }
                if (control !== false) {
                    if (arrow !== undefined)
                        this._view.reorderStep(arrow);
                    // Other keys wait until Ctrl is released; Ctrl+Return must not
                    // activate a tile in the middle of a grab.
                    return Clutter.EVENT_STOP;
                }
                // Ctrl is up but its release never reached the map: drop as if it
                // had, then handle the key as usual.
                this._view.reorderDrop();
            }
            if (arrow !== undefined) {
                // Only plain Ctrl starts a grab; with Shift, Alt or Super the key
                // moves focus like any other modified arrow.
                const grab = control === true && ((modifiers ?? 0) & OTHER_MODIFIERS) === 0;
                if (grab && this._view.reorderStep(arrow))
                    return Clutter.EVENT_STOP;
                return this._view.moveFocus(arrow) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
            }
            const direction = TAB_DIRECTIONS.get(symbol);
            if (direction === undefined)
                return Clutter.EVENT_PROPAGATE;
            return this._map.navigate_focus(global.stage.get_key_focus(), direction, true)
                ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        });
        keys.connect('key-release', () => {
            if (this._showingApps || this._view.reorder?.kind !== 'keyboard')
                return Clutter.EVENT_PROPAGATE;
            const [, symbol] = keys.get_key();
            if (symbol !== Clutter.KEY_Control_L && symbol !== Clutter.KEY_Control_R)
                return Clutter.EVENT_PROPAGATE;
            this._view.reorderDrop();
            return Clutter.EVENT_STOP;
        });
        this.add_action_full('workspace-extender-map-keys', Clutter.EventPhase.CAPTURE, keys);
    }

    get showingMap(): boolean {
        return !this._showingApps;
    }

    /** GNOME's Main.overview.selectApp() reaches this through the app display reference. */
    selectApp(id: string): void {
        this._onSelectApp();
        this._original.selectApp(id);
    }

    showApps(): void {
        this._showingApps = true;
        this._map.hide();
        this._original.show();
    }

    /** Every entry into the map, also while it is already the shown content. */
    showMap(): void {
        this._showingApps = false;
        this._original.hide();
        // First the view, then the actor: mapping it then draws exactly once.
        this._view.show();
        this._map.show();
    }
}
