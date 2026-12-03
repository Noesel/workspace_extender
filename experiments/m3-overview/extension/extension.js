import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {OverviewContent} from './overviewContent.js';

export default class ContentExperiment extends Extension {
    enable() {
        const runtime = GLib.getenv('XDG_RUNTIME_DIR');
        const token = GLib.getenv('WORKSPACE_EXTENDER_M0_TOKEN');
        if (!runtime || !token || GLib.getenv('GSETTINGS_BACKEND') !== 'keyfile')
            throw new Error('M3 content requires its isolated runner');
        const [ok, bytes] = GLib.file_get_contents(`${runtime}/m0-owner`);
        if (!ok || new TextDecoder().decode(bytes) !== token)
            throw new Error('M3 isolation marker does not match');
        this.integration = new OverviewContent();
        try {
            this.integration.install(GLib.getenv('WORKSPACE_EXTENDER_M3_INJECT_FAILURE') === '1');
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    disable() {
        this.integration?.destroy();
        this.integration = null;
    }
}
