// Stack map on the second stage of GNOME's overview (M3 P4, D01, Q4, decision 0006).
//
// GNOME Shell 51 has no API to register an overview page, so this adapter touches
// private Shell objects, verified against 51.0 (test VM) and 51.1 (local) sources of
// overviewControls.js, overview.js and searchController.js. It builds on the
// isolated experiment in experiments/m3-overview, which proved install and removal.
//
// What it changes, all restored by identity in destroy():
// - Controls and its layout get our StackMapContent as `_appDisplay`; GNOME's app
//   display moves inside it and stays the same object.
// - Five instance methods are wrapped, no prototype: layout._computeWorkspacesBoxForState
//   and workspacesDisplay.prepareToEnterOverview (from the experiment: park the native
//   workspace strip behind the map), controls.gestureBegin/gestureEnd and
//   controls._shiftState (to recognise how stage two was entered). The wrappers only
//   decide which content is shown; they never change GNOME's overview state.
//
// Which content stage two shows:
// - Map: the second upward swipe, pressing Super twice and shift-overview-up
//   (Super+Alt+Up) - all go through gestureBegin/gestureEnd or _shiftState.
// - App grid: the dash's apps button, Super+A, Main.overview.showApps()/selectApp()
//   and Ctrl+Alt+Tab "Apps" - all check the apps button outside those paths.
// The apps button keeps GNOME's meaning "stage two is shown", also behind the map
// (decision of 2026-12-04, option A of gate G1): it is never reset, so no state is
// corrected and nothing depends on signal order. From the map, the apps button,
// Super+A and Escape therefore act like GNOME's toggle and go back to the window
// picker; a second press opens the app grid.
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {StackMapContent, type AppDisplayLike} from './stackMapContent.js';

const WINDOW_PICKER = 1;
const APP_GRID = 2;

interface StateAdjustment extends St.Adjustment {
    getStateTransitionParams(): {initialState: number; finalState: number; currentState: number; transitioning: boolean};
}

interface ControlsLayout extends Clutter.LayoutManager {
    _appDisplay: Clutter.Actor;
    _computeWorkspacesBoxForState(state: number, ...rest: unknown[]): Clutter.ActorBox;
}

interface WorkspacesDisplay extends Clutter.Actor {
    prepareToEnterOverview(): void;
}

interface Controls extends St.Widget {
    _appDisplay: Clutter.Actor;
    _workspacesDisplay: WorkspacesDisplay;
    _stateAdjustment: StateAdjustment;
    dash: {showAppsButton: St.Button};
    _updateAppDisplayVisibility(): void;
    gestureBegin(tracker: unknown): void;
    gestureEnd(target: number, duration: number, onComplete: unknown): void;
    _shiftState(direction: Meta.MotionDirection): void;
}

type Method = (...args: never[]) => unknown;

export class OverviewIntegration {
    #controls: Controls;
    #layout: ControlsLayout;
    #original: AppDisplayLike;
    #workspaces: WorkspacesDisplay;
    #adjustment: StateAdjustment;
    #button: St.Button;
    #index: number;
    #originalVisible: boolean;
    #content: StackMapContent | null = null;
    #methods: {object: object; name: string; descriptor: PropertyDescriptor | undefined}[] = [];
    #signals: {object: {disconnect(id: number): void}; id: number}[] = [];
    #parkedWorkspaces = false;
    // A map entry (gesture or _shiftState) is about to check the apps button.
    #mapPending = false;

    /** Checks the expected GNOME structure and installs; on any failure nothing stays changed. */
    constructor() {
        const controls = (Main.overview as unknown as {_overview?: {controls?: Controls}})._overview?.controls;
        const layout = controls?.layout_manager as ControlsLayout | undefined;
        const original = controls?._appDisplay as AppDisplayLike | undefined;
        if (!controls || !layout || !original || layout._appDisplay !== original ||
                original.get_parent() !== controls || typeof original.selectApp !== 'function' ||
                typeof layout._computeWorkspacesBoxForState !== 'function' ||
                typeof controls._workspacesDisplay?.prepareToEnterOverview !== 'function' ||
                typeof controls.gestureBegin !== 'function' || typeof controls.gestureEnd !== 'function' ||
                typeof controls._shiftState !== 'function' ||
                !(controls.dash?.showAppsButton instanceof St.Button) ||
                typeof controls._stateAdjustment?.getStateTransitionParams !== 'function')
            throw new Error('Unsupported GNOME overview structure');
        this.#controls = controls;
        this.#layout = layout;
        this.#original = original;
        this.#workspaces = controls._workspacesDisplay;
        this.#adjustment = controls._stateAdjustment;
        this.#button = controls.dash.showAppsButton;
        this.#index = controls.get_children().indexOf(original);
        this.#originalVisible = original.visible;
        try {
            this.#install();
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    /** True while stage two shows the stack map (for the integration probe and later the map). */
    get mapShown(): boolean {
        return this.#mapStage;
    }

    get #mapStage(): boolean {
        return Boolean(this.#content?.showingMap && this.#adjustment.value > WINDOW_PICKER);
    }

    #install(): void {
        const content = new StackMapContent(this.#original, () => this.#showApps());
        this.#content = content;
        this.#controls.remove_child(this.#original);
        content.add_child(this.#original);
        this.#controls.insert_child_at_index(content, this.#index);
        this.#controls._appDisplay = content;
        this.#layout._appDisplay = content;

        const owner = this;
        this.#wrap(this.#layout, '_computeWorkspacesBoxForState', original => function (this: unknown, ...args: unknown[]) {
            const box = original.apply(this, args as never[]) as Clutter.ActorBox;
            // Stage two with the map: the native strip is parked, its area belongs to the map.
            if (args[0] === APP_GRID && owner.#content?.showingMap)
                box.set_size(box.get_width(), 0);
            return box;
        });
        this.#wrap(this.#workspaces, 'prepareToEnterOverview', original => function (this: unknown, ...args: unknown[]) {
            return owner.#mapStage ? undefined : original.apply(this, args as never[]);
        });
        this.#wrap(this.#controls, 'gestureBegin', original => function (this: unknown, ...args: unknown[]) {
            // Swiping up from the window picker leads to the map; from the app grid, apps stay.
            if (owner.#adjustment.value < (WINDOW_PICKER + APP_GRID) / 2)
                owner.#showMap();
            return original.apply(this, args as never[]);
        });
        this.#wrap(this.#controls, 'gestureEnd', original => function (this: unknown, ...args: unknown[]) {
            owner.#mapPending = args[0] === APP_GRID && Boolean(owner.#content?.showingMap);
            try {
                return original.apply(this, args as never[]);
            } finally {
                owner.#mapPending = false;
            }
        });
        this.#wrap(this.#controls, '_shiftState', original => function (this: unknown, ...args: unknown[]) {
            const {finalState} = owner.#adjustment.getStateTransitionParams();
            if (args[0] === Meta.MotionDirection.UP && finalState === WINDOW_PICKER) {
                owner.#showMap();
                // GNOME checks the apps button when this transition completes.
                owner.#mapPending = true;
            }
            const result = original.apply(this, args as never[]);
            const transition = owner.#adjustment.get_transition('value');
            if (owner.#mapPending && transition) {
                const id = transition.connect('stopped', (_transition: Clutter.Transition, finished: boolean) => {
                    transition.disconnect(id);
                    if (!finished)
                        owner.#mapPending = false;
                });
            } else {
                owner.#mapPending = false;
            }
            return result;
        });

        this.#connect(this.#button, this.#button.connect('notify::checked', () => this.#onButtonChecked()));
        this.#connect(this.#adjustment, this.#adjustment.connect('notify::value', () => this.#sync()));
        this.#connect(this.#controls, this.#controls.connect('notify::mapped', () => this.#sync()));

        content.showApps();
        this.#sync();
        this.#controls._updateAppDisplayVisibility();
        this.#layout.layout_changed();
    }

    // Every way into the app grid checks the apps button; a pending map entry also does,
    // and then the map stays.
    #onButtonChecked(): void {
        if (!this.#button.checked)
            return;
        if (this.#mapPending)
            this.#mapPending = false;
        else
            this.#showApps();
    }

    #showMap(): void {
        if (this.#content && !this.#content.showingMap) {
            this.#content.showMap();
            this.#sync();
        }
    }

    #showApps(): void {
        if (this.#content?.showingMap) {
            this.#content.showApps();
            this.#sync();
        }
    }

    #sync(): void {
        if (!this.#content)
            return;
        if (this.#mapStage && this.#workspaces.visible) {
            // GNOME's own hide lifecycle destroys the strip's previews and disables its
            // swipe tracker, so no hidden view keeps reacting to workspace gestures.
            this.#workspaces.hide();
            this.#parkedWorkspaces = true;
        } else if (!this.#mapStage && this.#parkedWorkspaces && this.#controls.mapped) {
            this.#parkedWorkspaces = false;
            this.#workspaces.prepareToEnterOverview();
        }
        this.#layout.layout_changed();
    }

    // Restoring by deleting our own property keeps the inherited method, not a stale copy.
    #wrap(object: object, name: string, wrap: (original: Method) => Method): void {
        const target = object as Record<string, unknown>;
        const original = target[name] as Method;
        this.#methods.push({object, name, descriptor: Object.getOwnPropertyDescriptor(object, name)});
        target[name] = wrap(original);
    }

    #connect(object: {disconnect(id: number): void}, id: number): void {
        this.#signals.push({object, id});
    }

    /** Restore GNOME's overview exactly; windows and workspaces are never touched. Idempotent. */
    destroy(): void {
        for (const {object, id} of this.#signals)
            object.disconnect(id);
        this.#signals = [];
        for (const {object, name, descriptor} of this.#methods.reverse()) {
            if (descriptor)
                Object.defineProperty(object, name, descriptor);
            else
                delete (object as Record<string, unknown>)[name];
        }
        this.#methods = [];
        this.#mapPending = false;

        const content = this.#content;
        this.#content = null;
        if (content) {
            const focus = global.stage.get_key_focus();
            if (focus && content.contains(focus))
                global.stage.set_key_focus(null);
            content.remove_all_transitions();
            if (this.#original.get_parent() === content)
                content.remove_child(this.#original);
            if (content.get_parent() === this.#controls)
                this.#controls.remove_child(content);
            if (this.#original.get_parent() !== this.#controls)
                this.#controls.insert_child_at_index(this.#original, this.#index);
            this.#controls._appDisplay = this.#original;
            this.#layout._appDisplay = this.#original;
            content.destroy();
        }
        if (this.#parkedWorkspaces && this.#controls.mapped)
            this.#workspaces.prepareToEnterOverview();
        this.#parkedWorkspaces = false;
        this.#original.visible = this.#originalVisible;
        this.#controls._updateAppDisplayVisibility();
        this.#layout.layout_changed();
    }
}
