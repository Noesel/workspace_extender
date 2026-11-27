import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';

const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
if (!token || !GLib.getenv('WAYLAND_DISPLAY'))
    throw new Error('Use the isolated M0 runner');
const app = new Gtk.Application({application_id: 'org.example.WorkspaceExtenderM0'});
app.connect('activate', () => {
    const window = new Gtk.ApplicationWindow({application: app, title: token,
        default_width: 320, default_height: 200});
    window.set_child(new Gtk.Label({label: 'Isoliertes M0-Testfenster'}));
    window.present();
});
app.run([]);
