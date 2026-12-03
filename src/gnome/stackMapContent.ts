// Content of the second overview stage (M3 P4, D01, decision 0006): either the
// stack map or GNOME's original app grid, which stays inside this widget as the
// very same object. The map itself is still a placeholder; P5 draws the stacks.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

/** The part of GNOME's AppDisplay that callers of the overview rely on. */
export interface AppDisplayLike extends St.Widget {
    selectApp(id: string): void;
}

const KEY_DIRECTIONS = new Map<number, St.DirectionType>([
    [Clutter.KEY_Tab, St.DirectionType.TAB_FORWARD],
    [Clutter.KEY_ISO_Left_Tab, St.DirectionType.TAB_BACKWARD],
    [Clutter.KEY_Left, St.DirectionType.LEFT],
    [Clutter.KEY_Right, St.DirectionType.RIGHT],
    [Clutter.KEY_Up, St.DirectionType.UP],
    [Clutter.KEY_Down, St.DirectionType.DOWN],
]);

export class StackMapContent extends St.Widget {
    static {
        GObject.registerClass({GTypeName: 'WorkspaceExtenderStackMapContent'}, this);
    }

    private _original: AppDisplayLike;
    private _onSelectApp: () => void;
    private _map: St.BoxLayout;
    private _showingApps = true;

    constructor(original: AppDisplayLike, onSelectApp: () => void) {
        super({layout_manager: new Clutter.BinLayout(), can_focus: true, reactive: true,
            x_expand: true, y_expand: true});
        this._original = original;
        this._onSelectApp = onSelectApp;
        this._map = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true, y_expand: true,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        this._map.add_child(new St.Label({text: 'Stack map', style_class: 'search-statustext',
            x_align: Clutter.ActorAlign.CENTER}));
        this._map.add_child(new St.Button({label: 'Workspace stacks will appear here', can_focus: true,
            style_class: 'button', x_align: Clutter.ActorAlign.CENTER}));
        this.add_child(this._map);

        // Focus entering this widget goes to whatever is shown.
        this.connect('key-focus-in', () => {
            if (this._showingApps)
                this._original.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
            else
                this._map.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        });
        // Like GNOME's app grid, the map owns its keyboard traversal; apps and
        // search keep theirs.
        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            if (this._showingApps)
                return Clutter.EVENT_PROPAGATE;
            const [, symbol] = keys.get_key();
            const direction = KEY_DIRECTIONS.get(symbol);
            if (direction === undefined)
                return Clutter.EVENT_PROPAGATE;
            return this._map.navigate_focus(global.stage.get_key_focus(), direction, true)
                ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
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

    showMap(): void {
        this._showingApps = false;
        this._original.hide();
        this._map.show();
    }
}
