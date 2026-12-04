// Change notification for snapshots (M3, decision 0006). Shell-free so the
// deduplication is testable with Node; the GNOME binding feeds it after each
// reconciliation and the UI subscribes.
//
// Invariant: the remembered key is always the last published snapshot, also while
// nobody listens. A subscriber reads the current snapshot itself when it
// subscribes; every later change, including a return to an earlier state, then
// reaches it.

export type SnapshotListener<T> = (snapshot: T) => void;

export class ChangeNotifier<T> {
    #listeners = new Set<SnapshotListener<T>>();
    #lastKey: string | null = null;
    #onListenerError: (error: unknown) => void;

    /** `onListenerError` receives what a listener throws; the other listeners still run. */
    constructor(onListenerError: (error: unknown) => void) {
        if (typeof onListenerError !== 'function')
            throw new TypeError('Error handler must be a function');
        this.#onListenerError = onListenerError;
    }

    /** Returns a function that unsubscribes. */
    subscribe(listener: SnapshotListener<T>): () => void {
        if (typeof listener !== 'function')
            throw new TypeError('Listener must be a function');
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    }

    /**
     * Record `snapshot` and pass it to the listeners if it differs from the last
     * published one. `snapshot` must be JSON-serialisable; equal JSON means unchanged.
     */
    publish(snapshot: T): void {
        const key = JSON.stringify(snapshot);
        if (key === this.#lastKey)
            return;
        this.#lastKey = key;
        for (const listener of [...this.#listeners]) {
            try {
                listener(snapshot);
            } catch (error) {
                this.#onListenerError(error);
            }
        }
    }

    /** Drop all listeners; the remembered snapshot stays. */
    clear(): void {
        this.#listeners.clear();
    }
}
