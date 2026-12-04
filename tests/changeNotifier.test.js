// Change notification between the GNOME binding and the UI (M3, decision 0006).
import assert from 'node:assert/strict';
import test from 'node:test';
import {ChangeNotifier} from '../dist/changeNotifier.js';

function notifier(errors = []) {
    return new ChangeNotifier(error => errors.push(error));
}

test('only changed snapshots reach listeners', () => {
    const changes = notifier();
    const seen = [];
    changes.subscribe(snapshot => seen.push(snapshot.active));
    changes.publish({active: 'a'});
    changes.publish({active: 'a'});
    changes.publish({active: 'b'});
    assert.deepEqual(seen, ['a', 'b']);
});

test('regression: a return to the last notified state after a gap without listeners is reported', () => {
    // The panel stays subscribed, but the stack map subscribes only while it is open.
    const changes = notifier();
    const first = changes.subscribe(() => {});
    changes.publish({active: 'a'});
    first();
    changes.publish({active: 'b'}); // nobody listens
    const seen = [];
    changes.subscribe(snapshot => seen.push(snapshot.active)); // reads 'b' itself
    changes.publish({active: 'a'});
    assert.deepEqual(seen, ['a']);
});

test('a snapshot published before anyone subscribed is not repeated', () => {
    const changes = notifier();
    changes.publish({active: 'a'});
    const seen = [];
    changes.subscribe(snapshot => seen.push(snapshot.active));
    changes.publish({active: 'a'});
    assert.deepEqual(seen, []);
});

test('unsubscribing and clearing stop notifications; unsubscribing twice is harmless', () => {
    const changes = notifier();
    const seen = [];
    const unsubscribe = changes.subscribe(snapshot => seen.push(`x${snapshot.n}`));
    changes.subscribe(snapshot => seen.push(`y${snapshot.n}`));
    changes.publish({n: 1});
    unsubscribe();
    unsubscribe();
    changes.publish({n: 2});
    changes.clear();
    changes.publish({n: 3});
    assert.deepEqual(seen, ['x1', 'y1', 'y2']);
});

test('a failing listener is reported and does not stop the others', () => {
    const errors = [];
    const changes = notifier(errors);
    const seen = [];
    changes.subscribe(() => {
        throw new Error('listener broke');
    });
    changes.subscribe(snapshot => seen.push(snapshot.n));
    changes.publish({n: 1});
    assert.deepEqual(seen, [1]);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].message, 'listener broke');
});

test('a listener that unsubscribes another during a notification does not disturb this round', () => {
    const changes = notifier();
    const seen = [];
    let second = () => {};
    changes.subscribe(snapshot => {
        seen.push(`a${snapshot.n}`);
        second();
    });
    second = changes.subscribe(snapshot => seen.push(`b${snapshot.n}`));
    changes.publish({n: 1});
    changes.publish({n: 2});
    assert.deepEqual(seen, ['a1', 'b1', 'a2']);
});

test('invalid arguments are rejected', () => {
    assert.throws(() => new ChangeNotifier(null), TypeError);
    assert.throws(() => notifier().subscribe('not a function'), TypeError);
});
