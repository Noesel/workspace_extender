// Compact 2D workspace indicator on the Activities button (M3.9, D08, decision 0006).
//
// Shell-internal boundary, verified against GNOME Shell 51.0/51.1 panel.js: the
// Activities button (Main.panel.statusArea.activities) has exactly one child, the
// linear WorkspaceIndicators box, and its PanelMenu.ButtonBox base lays out only
// the first child. The native box is hidden, not changed or destroyed, and shown
// again on destroy(). Click, keyboard focus, scrolling and the button's own
// accessible name stay GNOME's. If the button does not look as expected, the
// constructor throws and changes nothing; the workspace core keeps working.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {panelIndicatorLayout, type PanelIndicatorLayout} from '../panel/panelIndicatorLayout.js';
import type {WorkspaceBinding} from './workspaceBinding.js';

/** Tallest visible stack; four small dots fit into GNOME 51's 2.2em panel. */
const MAX_ROWS = 4;
// GNOME's theme sizes every StBoxLayout and .workspace-dot inside the Activities
// button for the linear dots; these inline styles override exactly those values.
const ROW_STYLE = 'spacing: 0.3em; padding: 0 0.2045em;';
const COLUMN_STYLE = 'spacing: 0.12em; padding: 0;';
const DOT_STYLE = 'min-width: 0.3em; min-height: 0.3em; width: 0.3em; height: 0.3em;';
const OPACITY = {active: 255, inactive: 115, clipped: 50};

export const INDICATOR_NAME = 'workspace-extender-indicator';

export class PanelIndicator {
    #native: Clutter.Actor | null;
    #nativeWasVisible: boolean;
    #nativeDestroyId = 0;
    #actor: St.BoxLayout | null;
    #unsubscribe: (() => void) | null;

    constructor(binding: WorkspaceBinding) {
        const button = Main.panel.statusArea.activities;
        if (!button)
            throw new Error('Activities button not found');
        const children = button.get_children();
        const native = children[0];
        if (children.length !== 1 || !(native instanceof St.BoxLayout))
            throw new Error('Activities button does not contain exactly the linear workspace indicator');

        this.#native = native;
        this.#nativeWasVisible = native.visible;
        this.#actor = new St.BoxLayout({
            name: INDICATOR_NAME,
            style: ROW_STYLE,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: false,
        });
        // The native box may be destroyed with the panel; then there is nothing to restore.
        this.#nativeDestroyId = native.connect('destroy', () => {
            this.#native = null;
            this.#nativeDestroyId = 0;
        });
        native.hide();
        // PanelMenu.ButtonBox measures and allocates only its first child, so the own
        // widget goes first; the hidden native box behind it is not allocated.
        button.insert_child_at_index(this.#actor, 0);
        this.#render(panelIndicatorLayout(binding.model.snapshot, MAX_ROWS));
        this.#unsubscribe = binding.subscribe(snapshot => this.#render(panelIndicatorLayout(snapshot, MAX_ROWS)));
    }

    /** Remove the own widget and show GNOME's dots again. Safe to call repeatedly. */
    destroy(): void {
        this.#unsubscribe?.();
        this.#unsubscribe = null;
        this.#actor?.destroy();
        this.#actor = null;
        if (this.#native) {
            if (this.#nativeDestroyId !== 0)
                this.#native.disconnect(this.#nativeDestroyId);
            if (this.#nativeWasVisible)
                this.#native.show();
        }
        this.#nativeDestroyId = 0;
        this.#native = null;
    }

    // Few dots; rebuilding them on each change is simpler than diffing.
    #render(layout: PanelIndicatorLayout): void {
        const actor = this.#actor;
        if (!actor)
            return;
        actor.destroy_all_children();
        actor.accessible_name = layout.label;
        for (const column of layout.columns) {
            const box = this.#column();
            // A vertical box lists from the top; the base belongs at the bottom.
            [...column.dots].reverse().forEach((dot, index, dots) => {
                let opacity = dot.active ? OPACITY.active : OPACITY.inactive;
                if (!dot.active && ((index === 0 && column.clippedAbove) ||
                        (index === dots.length - 1 && column.clippedBelow)))
                    opacity = OPACITY.clipped;
                box.add_child(this.#dot(opacity));
            });
            actor.add_child(box);
        }
        if (layout.newColumnSlotActive) {
            const box = this.#column();
            box.add_child(this.#dot(OPACITY.active));
            actor.add_child(box);
        }
    }

    #column(): St.BoxLayout {
        // Every stack stands on the common floor (decision 0004).
        return new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style: COLUMN_STYLE,
            y_align: Clutter.ActorAlign.END,
            y_expand: true,
        });
    }

    #dot(opacity: number): St.Widget {
        return new St.Widget({style_class: 'workspace-dot', style: DOT_STYLE, opacity});
    }
}
