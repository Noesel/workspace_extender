import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Test UI only. It never requests a workspace change or launches an application.
const ContentView = GObject.registerClass(
class ContentView extends St.Widget {
    _init(original, changed) {
        super._init({layout_manager: new Clutter.BinLayout(), can_focus: true,
            reactive: true, x_expand: true, y_expand: true, visible: false});
        this.original = original;
        this.apps = false;
        this.changed = changed;
        this.map = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL,
            x_expand: true, y_expand: true, style_class: 'workspace-background'});
        this.map.add_child(new St.Label({text: 'M3: eigene Inhaltskomponente',
            x_align: Clutter.ActorAlign.CENTER}));
        const row = new St.BoxLayout({x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER, y_expand: true});
        this.buttons = ['Testfeld A', 'Testfeld B'].map(label => {
            const button = new St.Button({label, can_focus: true, style_class: 'button'});
            row.add_child(button);
            return button;
        });
        this.map.add_child(row);
        this.add_child(this.map);
        this.connect('key-focus-in', () => {
            if (this.apps)
                original.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
            else
                this.buttons[0].grab_key_focus();
        });
        // A custom content view owns its keyboard traversal, just as the
        // native app component does. Leave native apps and search untouched.
        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            if (this.apps)
                return Clutter.EVENT_PROPAGATE;
            const [, symbol] = keys.get_key();
            const directions = new Map([
                [Clutter.KEY_Tab, St.DirectionType.TAB_FORWARD],
                [Clutter.KEY_ISO_Left_Tab, St.DirectionType.TAB_BACKWARD],
                [Clutter.KEY_Left, St.DirectionType.LEFT],
                [Clutter.KEY_Right, St.DirectionType.RIGHT],
                [Clutter.KEY_Up, St.DirectionType.UP],
                [Clutter.KEY_Down, St.DirectionType.DOWN],
            ]);
            const direction = directions.get(symbol);
            if (direction === undefined)
                return Clutter.EVENT_PROPAGATE;
            return this.map.navigate_focus(global.stage.get_key_focus(), direction, true);
        });
        this.add_action_full('m3-content-keynav', Clutter.EventPhase.CAPTURE, keys);
    }

    selectApp(id) {
        this.apps = true;
        this.map.hide();
        this.original.show();
        this.changed();
        this.original.selectApp(id);
    }

    showMap() {
        this.apps = false;
        this.original.hide();
        this.map.show();
        this.changed();
    }
});

/**
 * Disposable GNOME-51 adapter. Exactly two object references, one focus record,
 * and two instance methods are adapted. No prototype or gesture recognizer is
 * replaced. Original UI objects are retained and restored by identity.
 */
export class OverviewContent {
    constructor() {
        this.controls = Main.overview._overview.controls;
        this.layout = this.controls.layout_manager;
        this.original = this.controls._appDisplay;
        this.workspaces = this.controls._workspacesDisplay;
        this.adjustment = this.controls._stateAdjustment;
        this.focusItem = Main.ctrlAltTabManager._items.find(item => item.root === this.original);
        if (!this.focusItem || this.layout._appDisplay !== this.original ||
                this.original.get_parent() !== this.controls ||
                typeof this.layout._computeWorkspacesBoxForState !== 'function' ||
                typeof this.workspaces.prepareToEnterOverview !== 'function')
            throw new Error('Unsupported GNOME overview structure');
        this.index = this.controls.get_children().indexOf(this.original);
        this.focusName = this.focusItem.name;
        this.focusIcon = this.focusItem.iconName;
        this.originalVisible = this.original.visible;
        this.methods = [];
        this.signals = [];
        this.view = null;
        this.installed = false;
        this.parkedWorkspaces = false;
    }

    // Restore an inherited method by deleting our own property, rather than
    // leaving a stale shadow of a prototype method behind after disable().
    _wrap(object, name, wrap) {
        const descriptor = Object.getOwnPropertyDescriptor(object, name);
        const original = object[name];
        this.methods.push({object, name, descriptor});
        object[name] = wrap(original);
    }

    get mapStage() {
        return Boolean(this.view && !this.view.apps && this.adjustment.value > 1);
    }

    install(injectFailure = false) {
        this.view = new ContentView(this.original, () => this._sync());
        this.controls.remove_child(this.original);
        this.view.add_child(this.original);
        this.original.hide();
        this.controls.insert_child_at_index(this.view, this.index);
        this.controls._appDisplay = this.view;
        this.layout._appDisplay = this.view;
        this.focusItem.name = 'M3 Stapelkarte';
        this.focusItem.iconName = 'view-grid-symbolic';
        const owner = this;
        this._wrap(this.layout, '_computeWorkspacesBoxForState', original => function (...args) {
            const box = original.apply(this, args);
            // Stufe zwei: reclaim the strip; its native view is parked, not
            // squeezed into a second concurrently interactive workspace view.
            if (args[0] === 2 && owner.view && !owner.view.apps)
                box.set_size(box.get_width(), 0);
            return box;
        });
        this._wrap(this.workspaces, 'prepareToEnterOverview', original => function (...args) {
            if (!owner.mapStage)
                return original.apply(this, args);
            return undefined;
        });
        if (injectFailure)
            throw new Error('M3_INJECTED_FAILURE_AFTER_REFERENCES');
        this.signals.push([this.adjustment, this.adjustment.connect('notify::value', () => this._sync())]);
        this.signals.push([this.controls, this.controls.connect('notify::mapped', () => this._sync())]);
        this.installed = true;
        this._sync();
        this.controls._updateAppDisplayVisibility();
        this.layout.layout_changed();
    }

    _sync() {
        if (!this.view)
            return;
        if (this.mapStage && this.workspaces.visible) {
            // GNOME's own hide lifecycle destroys its previews and unmaps the
            // native tracker. This avoids an enabled tracker behind the map.
            this.workspaces.hide();
            this.parkedWorkspaces = true;
        } else if (!this.mapStage && this.parkedWorkspaces && this.controls.mapped) {
            this.parkedWorkspaces = false;
            this.workspaces.prepareToEnterOverview();
        }
        this.focusItem.name = this.view.apps ? this.focusName : 'M3 Stapelkarte';
        this.focusItem.iconName = this.view.apps ? this.focusIcon : 'view-grid-symbolic';
        this.layout.layout_changed();
    }

    destroy() {
        for (const [object, id] of this.signals)
            object.disconnect(id);
        this.signals = [];
        for (const {object, name, descriptor} of this.methods.reverse()) {
            if (descriptor)
                Object.defineProperty(object, name, descriptor);
            else
                delete object[name];
        }
        this.methods = [];
        const view = this.view;
        this.view = null;
        if (view) {
            const focus = global.stage.get_key_focus();
            if (focus && view.contains(focus))
                global.stage.set_key_focus(null);
            view.remove_all_transitions();
            if (this.original.get_parent() === view)
                view.remove_child(this.original);
            if (view.get_parent() === this.controls)
                this.controls.remove_child(view);
            if (this.original.get_parent() !== this.controls)
                this.controls.insert_child_at_index(this.original, this.index);
            this.controls._appDisplay = this.original;
            this.layout._appDisplay = this.original;
            this.focusItem.name = this.focusName;
            this.focusItem.iconName = this.focusIcon;
            view.destroy();
        }
        if (this.parkedWorkspaces && this.controls.mapped)
            this.workspaces.prepareToEnterOverview();
        this.parkedWorkspaces = false;
        this.original.visible = this.originalVisible;
        this.controls._updateAppDisplayVisibility();
        this.layout.layout_changed();
        this.installed = false;
    }
}
