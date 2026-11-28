import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';

// Opens the probe's own windows: three normal windows and one non-modal dialog.
const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
if (!token || !GLib.getenv('WAYLAND_DISPLAY'))
    throw new Error('Use the isolated M2 native dynamics runner');
const app = new Gtk.Application({application_id: 'org.example.WorkspaceExtenderM2Dynamics'});
app.connect('activate', () => {
    const open = (name, options = {}) => {
        const window = new Gtk.ApplicationWindow({application: app, title: `${token}:${name}`,
            default_width: 240, default_height: 160, ...options});
        window.set_child(new Gtk.Label({label: `M2 probe window ${name}`}));
        window.present();
        return window;
    };
    const anchor = open('A');
    open('B');
    open('C');
    open('D', {transient_for: anchor, modal: false});
});
app.run([]);
