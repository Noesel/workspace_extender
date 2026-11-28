import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

if (!GLib.getenv('WAYLAND_DISPLAY') || GLib.getenv('WORKSPACE_EXTENDER_M1_GUEST') !== 'yes')
    throw new Error('Use only inside the explicitly designated M1 Wayland test guest');

const app = new Gtk.Application({application_id: 'org.example.WorkspaceExtenderM1Client'});
const records = [];
let object;
app.connect('activate', () => {
    for (const letter of ['A', 'B']) {
        const window = new Gtk.ApplicationWindow({application: app,
            title: `M1 acceptance ${letter}`, default_width: 440, default_height: 260});
        const buffer = new Gtk.TextBuffer({text: `M1 synthetic content ${letter}`});
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12});
        box.append(new Gtk.TextView({buffer, editable: false, vexpand: true}));
        const button = new Gtk.Button({label: `M1 input probe ${letter}`});
        const record = {letter, window, buffer, button, inputs: 0};
        button.connect('clicked', () => {
            record.inputs++;
            buffer.set_text(`M1 synthetic content ${letter}; inputs=${record.inputs}`, -1);
        });
        box.append(button);
        window.set_child(box);
        records.push(record);
        window.present();
        button.grab_focus();
    }
    object = Gio.DBusExportedObject.wrapJSObject(`<node>
      <interface name="org.example.WorkspaceExtenderM1Client">
        <method name="Snapshot"><arg direction="out" type="s"/></method>
        <method name="FocusButton"><arg direction="in" type="i"/><arg direction="out" type="b"/></method>
      </interface></node>`, {
        Snapshot() {
            return JSON.stringify(records.map(({letter, window, buffer, inputs}) => ({
                letter, visible: window.get_visible(), mapped: window.get_mapped(), inputs,
                text: buffer.get_text(buffer.get_start_iter(), buffer.get_end_iter(), true),
            })));
        },
        FocusButton(index) {
            if (![0, 1].includes(index))
                throw new Error('Unknown synthetic window');
            const {window, button} = records[index];
            window.set_focus(button);
            return button.grab_focus();
        },
    });
    object.export(Gio.DBus.session, '/org/example/WorkspaceExtenderM1Client');
});
app.connect('shutdown', () => object?.unexport());
app.run([]);
