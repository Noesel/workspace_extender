import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const titles = ['M1 acceptance A', 'M1 acceptance B'];
const path = '/org/example/WorkspaceExtenderM1Observer';
const xml = `<node><interface name="org.example.WorkspaceExtenderM1Observer">
<method name="Snapshot"><arg direction="out" type="s"/></method>
<method name="Place"><arg direction="in" type="s"/><arg direction="in" type="i"/></method>
<method name="Focus"><arg direction="in" type="s"/></method>
</interface></node>`;

// Disposable observer for the real guest Shell, separate from the tested ZIP.
// No Shell patch, settings change, timer or window-created handler is installed.
export default class M1Observer extends Extension {
    enable() {
        const marker = `${GLib.get_home_dir()}/.local/state/workspace-extender-m1/guest-owner`;
        const [ok, contents] = GLib.file_get_contents(marker);
        if (!ok || new TextDecoder().decode(contents).trim() !== 'M1-TEST-GUEST')
            throw new Error('M1 observer requires the disposable test guest');
        this._object = Gio.DBusExportedObject.wrapJSObject(xml, this);
        this._object.export(Gio.DBus.session, path);
    }

    _window(title) {
        if (!titles.includes(title))
            throw new Error('Only the two synthetic M1 windows are allowed');
        const matches = global.get_window_actors().map(a => a.meta_window)
            .filter(w => w.get_title() === title);
        if (matches.length !== 1)
            throw new Error(`Expected one synthetic window: ${title}`);
        return matches[0];
    }

    Snapshot() {
        return JSON.stringify({
            windows: global.get_window_actors().map(a => a.meta_window)
                .filter(w => titles.includes(w.get_title()))
                .map(w => ({title: w.get_title(), id: w.get_stable_sequence(),
                    workspace: w.get_workspace().index(), sticky: w.is_on_all_workspaces(),
                    focused: global.display.focus_window === w}))
                .sort((a, b) => a.title.localeCompare(b.title)),
        });
    }

    Place(title, index) {
        if (![0, 1].includes(index))
            throw new Error('Only test workspaces 0 and 1 are allowed');
        const workspace = global.workspace_manager.get_workspace_by_index(index);
        if (!workspace)
            throw new Error('Required pre-existing test workspace is missing');
        this._window(title).change_workspace(workspace);
    }

    Focus(title) {
        const window = this._window(title);
        window.get_workspace().activate_with_focus(window, global.get_current_time());
    }

    disable() {
        this._object?.unexport();
        this._object = null;
        // Existing windows and workspaces remain owned by the guest applications.
    }
}
