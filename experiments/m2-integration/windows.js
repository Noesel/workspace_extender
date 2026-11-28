import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';

// Opens seven plain windows P-V for the 4/2/1 stack scenario of the M2 acceptance.
const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
if (!token || !GLib.getenv('WAYLAND_DISPLAY'))
    throw new Error('Use the isolated M2 integration runner');
const app = new Gtk.Application({application_id: 'org.example.WorkspaceExtenderM2Shape'});
app.connect('activate', () => {
    for (const name of ['P', 'Q', 'R', 'S', 'T', 'U', 'V']) {
        const window = new Gtk.ApplicationWindow({application: app, title: `${token}:${name}`,
            default_width: 200, default_height: 120});
        window.set_child(new Gtk.Label({label: `M2 shape window ${name}`}));
        window.present();
    }
});
app.run([]);
