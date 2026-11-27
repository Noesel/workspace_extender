import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

/** Resource-free M1 entry point. Workspace operations belong to M2. */
export default class WorkspaceExtender extends Extension {
    override enable(): void {
        // No settings, signals, UI actors or pending work are owned yet.
    }

    override disable(): void {
        // Keep native workspaces and all user windows untouched.
    }
}
