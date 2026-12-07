// Structure, virtual places and navigation of the workspace model.
// IDs refer to the test matrix in docs/m2-model.md (T.., N..).
import assert from 'node:assert/strict';
import test from 'node:test';
import {WorkspaceModel} from '../dist/workspaceModel.js';

const occupied = () => 'occupied';
const empty = () => 'empty';
const unknown = () => 'unknown';

/** Fixture A=[a0..a3], B=[b0,b1], C=[c0], new-column slot n; memories B=b1, C=c0. */
function fixture({active = 'a3'} = {}) {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0', 'a1', 'a2', 'a3'],
        activeWorkspaceId: 'a3', reserved: false});
    model.insertColumn('B', 'b0', 1, false);
    model.insertWorkspace('B', 'b1', 1);
    model.insertColumn('C', 'c0', 2, false);
    model.setNewColumnSlot('n');
    model.confirmActiveWorkspace('b1');
    model.confirmActiveWorkspace('c0');
    model.confirmActiveWorkspace(active);
    return model;
}

function ids(model) {
    return model.snapshot.columns.map(column => `${column.id}=[${column.workspaceIds.join(',')}]`).join(' ');
}

test('T03: uneven columns grow independently (stack index 0 is the base)', () => {
    const model = fixture();
    model.insertWorkspace('B', 'bTop', 0);
    model.insertWorkspace('B', 'bEnd', 3);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[bTop,b0,b1,bEnd] C=[c0]');
    assert.deepEqual(model.nativeOrder, ['a0', 'a1', 'a2', 'a3', 'bTop', 'b0', 'b1', 'bEnd', 'c0', 'n']);
});

test('T04: prepending keeps active ID and memory, row follows', () => {
    const model = fixture({active: 'b1'});
    model.insertWorkspace('B', 'x', 0);
    assert.deepEqual(model.activePosition, {columnId: 'B', columnIndex: 1, rowIndex: 2});
    assert.equal(model.snapshot.columns[1].lastActiveWorkspaceId, 'b1');
});

test('T05: moving whole columns keeps IDs, reservation, active and memories', () => {
    const model = fixture({active: 'b1'});
    model.setReserved('B', true);
    const before = model.snapshot.columns.find(column => column.id === 'B');
    model.moveColumn('B', 0);
    assert.equal(ids(model), 'B=[b0,b1] A=[a0,a1,a2,a3] C=[c0]');
    model.moveColumn('B', 2);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] C=[c0] B=[b0,b1]');
    const snapshotBefore = model.snapshot;
    model.moveColumn('B', 2);
    assert.deepEqual(model.snapshot, snapshotBefore);
    assert.deepEqual(model.snapshot.columns.find(column => column.id === 'B'), before);
    assert.equal(model.snapshot.activeWorkspaceId, 'b1');
});

test('Q8: a new column at index 0 comes first natively; slot and memories stay', () => {
    const model = fixture({active: 'a2'});
    model.insertColumn('L', 'l0', 0, false);
    assert.equal(ids(model), 'L=[l0] A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]');
    assert.deepEqual(model.nativeOrder, ['l0', 'a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'c0', 'n']);
    assert.equal(model.snapshot.newColumnSlotId, 'n');
    const remembered = () => Object.fromEntries(model.snapshot.columns.map(column => [column.id, column.lastActiveWorkspaceId]));
    // The new column has no memory until its workspace is confirmed active.
    assert.deepEqual(remembered(), {L: null, A: 'a2', B: 'b1', C: 'c0'});
    assert.equal(model.snapshot.activeWorkspaceId, 'a2');
    model.confirmActiveWorkspace('l0');
    assert.deepEqual(remembered(), {L: 'l0', A: 'a2', B: 'b1', C: 'c0'});
    assert.deepEqual(model.activePosition, {columnId: 'L', columnIndex: 0, rowIndex: 0});
});

test('T02: invalid structure changes are rejected without partial mutation', () => {
    const model = fixture();
    const before = model.snapshot;
    for (const [action, errorType] of [
        [() => model.insertColumn('A', 'fresh', 0, false), RangeError],
        [() => model.insertColumn('D', 'a0', 0, false), RangeError],
        [() => model.insertColumn('D', 'n', 0, false), RangeError],
        [() => model.insertColumn('D', 'fresh', 4, false), RangeError],
        [() => model.insertColumn('D', 'fresh', 1.5, false), TypeError],
        [() => model.insertColumn('D', 'fresh', 0, 'no'), TypeError],
        [() => model.insertWorkspace('missing', 'fresh', 0), RangeError],
        [() => model.insertWorkspace('B', 'b0', 0), RangeError],
        [() => model.insertWorkspace('B', 'fresh', 3), RangeError],
        [() => model.insertWorkspace('B', '', 0), TypeError],
        [() => model.moveColumn('B', 3), RangeError],
        [() => model.moveColumn('missing', 0), RangeError],
        [() => model.setReserved('B', 1), TypeError],
        [() => model.setNewColumnSlot('a0'), RangeError],
        [() => model.configureNavigation({horizontalMode: 'diagonal', edgeMode: 'stop'}), RangeError],
        [() => model.configureNavigation({horizontalMode: 'lastPosition', edgeMode: 'wrap'}), RangeError],
        [() => model.configureNavigation(null), TypeError],
        [() => model.navigationTarget('forward', occupied), RangeError],
        [() => model.navigationTarget('right'), TypeError],
    ]) {
        assert.throws(action, errorType);
        assert.deepEqual(model.snapshot, before);
    }
    assert.deepEqual(model.navigation, {horizontalMode: 'lastPosition', edgeMode: 'stop'});
});

test('T06/T07: reservation keeps an emptied column; unreserved column disappears', () => {
    const model = fixture({active: 'a0'});
    model.setReserved('B', true);
    model.removeWorkspace('b0');
    assert.deepEqual(model.removeWorkspace('b1'), {kind: 'removed', columnRemoved: false, activeLost: false});
    assert.deepEqual(model.removeWorkspace('c0'), {kind: 'removed', columnRemoved: true, activeLost: false});
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[]');
    model.setReserved('A', false);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[]', 'unreserving removes nothing');
});

test('T08: going up onto the virtual place on top yields a creation request; confirmation adds it', () => {
    const model = fixture({active: 'c0'});
    const before = model.snapshot;
    const target = model.navigationTarget('up', occupied);
    assert.deepEqual(target, {kind: 'createInColumn', columnId: 'C', index: 1});
    assert.deepEqual(model.snapshot, before, 'computing a target changes nothing');
    model.insertWorkspace('C', 'c1', target.index);
    model.confirmActiveWorkspace('c1');
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0,c1]');
    assert.deepEqual(model.navigationTarget('up', empty), {kind: 'none', reason: 'edge'},
        'an empty top workspace is itself the top; no second empty place');
    assert.deepEqual(model.navigationTarget('up', occupied), {kind: 'createInColumn', columnId: 'C', index: 2});
});

test('T09/T10: GNOME removals are reconciled; memory is dropped, active stays valid', () => {
    const model = fixture({active: 'b1'});
    model.insertWorkspace('A', 'aGap', 2);
    model.confirmActiveWorkspace('aGap');
    model.confirmActiveWorkspace('b1');
    assert.deepEqual(model.removeWorkspace('aGap'), {kind: 'removed', columnRemoved: false, activeLost: false});
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]');
    assert.equal(model.snapshot.columns[0].lastActiveWorkspaceId, null);
    assert.equal(model.snapshot.activeWorkspaceId, 'b1');
});

test('T13: the last remaining column is never removed', () => {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0', 'a1'], activeWorkspaceId: 'a0', reserved: false});
    model.setNewColumnSlot('n');
    model.confirmActiveWorkspace('n');
    model.removeWorkspace('a0');
    assert.deepEqual(model.removeWorkspace('a1'), {kind: 'removed', columnRemoved: false, activeLost: false});
    assert.equal(ids(model), 'A=[]');
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'createInColumn', columnId: 'A', index: 0});
});

test('T15: an unconfirmed creation adds nothing and repeats the same request', () => {
    const model = fixture({active: 'c0'});
    const first = model.navigationTarget('up', occupied);
    assert.deepEqual(model.navigationTarget('up', occupied), first);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]');
});

test('T16: unknown or repeated removals are reported without changes', () => {
    const model = fixture();
    const before = model.snapshot;
    assert.deepEqual(model.removeWorkspace('foreign'), {kind: 'unknown'});
    model.removeWorkspace('c0');
    const after = model.snapshot;
    assert.deepEqual(model.removeWorkspace('c0'), {kind: 'unknown'});
    assert.deepEqual(model.snapshot, after);
    assert.notDeepEqual(after, before);
});

test('active workspace removed externally makes navigation wait for a confirmed activation', () => {
    const model = fixture({active: 'b1'});
    assert.deepEqual(model.removeWorkspace('b1'), {kind: 'removed', columnRemoved: false, activeLost: true});
    assert.equal(model.snapshot.activeWorkspaceId, null);
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'none', reason: 'activeUnknown'});
    assert.throws(() => model.activePosition, RangeError);
    model.confirmActiveWorkspace('b0');
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'workspace', workspaceId: 'c0'});
});

// N01-N06: rows follow the table in docs/m2-model.md; A's memory is a2 for the edge test.
const NAVIGATION_TABLE = [
    ['N01', 'lastPosition', 'stop', {kind: 'workspace', workspaceId: 'b1'}, {kind: 'none', reason: 'edge'}],
    ['N02', 'lastPosition', 'cycle', {kind: 'workspace', workspaceId: 'b1'}, {kind: 'workspace', workspaceId: 'a2'}],
    ['N03', 'sameRowClamped', 'stop', {kind: 'workspace', workspaceId: 'b1'}, {kind: 'none', reason: 'edge'}],
    ['N04', 'sameRowClamped', 'cycle', {kind: 'workspace', workspaceId: 'b1'}, {kind: 'workspace', workspaceId: 'a0'}],
    ['N05', 'sameRowStrict', 'stop', {kind: 'none', reason: 'noSameRow'}, {kind: 'none', reason: 'edge'}],
    ['N06', 'sameRowStrict', 'cycle', {kind: 'none', reason: 'noSameRow'}, {kind: 'workspace', workspaceId: 'a0'}],
];
for (const [id, horizontalMode, edgeMode, fromA3, fromSlot] of NAVIGATION_TABLE) {
    test(`${id}: ${horizontalMode}/${edgeMode} right from a3, c0 and the new-column slot`, () => {
        const model = fixture();
        model.configureNavigation({horizontalMode, edgeMode});
        assert.deepEqual(model.navigationTarget('right', occupied), fromA3);
        model.confirmActiveWorkspace('a2');
        model.confirmActiveWorkspace('c0');
        const before = model.snapshot;
        assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'newColumnSlot', workspaceId: 'n'});
        assert.deepEqual(model.snapshot, before, 'navigation into the slot creates nothing');
        model.confirmActiveWorkspace('n');
        assert.ok(model.activeIsNewColumnSlot);
        assert.deepEqual(model.navigationTarget('right', occupied), fromSlot);
    });
}

test('E4: strict row mode does not skip a too-short neighbour column', () => {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0', 'a1', 'a2'], activeWorkspaceId: 'a2', reserved: false});
    model.insertColumn('B', 'b0', 1, false);
    model.insertColumn('C', 'c0', 2, false);
    model.insertWorkspace('C', 'c1', 1);
    model.insertWorkspace('C', 'c2', 2);
    for (const edgeMode of ['stop', 'cycle']) {
        model.configureNavigation({horizontalMode: 'sameRowStrict', edgeMode});
        assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'none', reason: 'noSameRow'});
    }
});

test('N07: defaults are last position and stop; never-visited column starts at the base', () => {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0'], activeWorkspaceId: 'a0', reserved: false});
    model.insertColumn('B', 'b0', 1, false);
    model.insertWorkspace('B', 'b1', 1);
    assert.deepEqual(model.navigation, {horizontalMode: 'lastPosition', edgeMode: 'stop'});
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'workspace', workspaceId: 'b0'});
});

test('N08: memories follow IDs after insertions and column moves; row modes use current rows', () => {
    const model = fixture({active: 'b1'});
    model.confirmActiveWorkspace('a1');
    model.insertWorkspace('B', 'bTop', 0);
    model.moveColumn('B', 0);
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'workspace', workspaceId: 'b1'});
    model.configureNavigation({horizontalMode: 'sameRowClamped', edgeMode: 'stop'});
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'workspace', workspaceId: 'b0'});
});

test('N09: both edges in both modes; stacks grow upward, vertical cycling stays within the column', () => {
    const model = fixture({active: 'a0'});
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'none', reason: 'edge'});
    assert.deepEqual(model.navigationTarget('down', occupied), {kind: 'none', reason: 'edge'});
    model.confirmActiveWorkspace('a3');
    assert.deepEqual(model.navigationTarget('up', empty), {kind: 'none', reason: 'edge'});
    assert.deepEqual(model.navigationTarget('up', occupied), {kind: 'createInColumn', columnId: 'A', index: 4});
    assert.deepEqual(model.navigationTarget('up', unknown), {kind: 'none', reason: 'edge'},
        'unknown occupancy never creates a workspace');
    model.configureNavigation({horizontalMode: 'lastPosition', edgeMode: 'cycle'});
    assert.deepEqual(model.navigationTarget('up', empty), {kind: 'workspace', workspaceId: 'a0'});
    assert.deepEqual(model.navigationTarget('up', occupied), {kind: 'createInColumn', columnId: 'A', index: 4},
        'the virtual place is the top before cycling');
    model.confirmActiveWorkspace('a0');
    assert.deepEqual(model.navigationTarget('down', occupied), {kind: 'workspace', workspaceId: 'a3'});
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'newColumnSlot', workspaceId: 'n'});
    model.confirmActiveWorkspace('n');
    assert.deepEqual(model.navigationTarget('down', occupied), {kind: 'none', reason: 'edge'});
    assert.deepEqual(model.navigationTarget('up', occupied), {kind: 'none', reason: 'edge'});
});

test('N10: a single workspace and no slot never targets itself', () => {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0'], activeWorkspaceId: 'a0', reserved: false});
    model.configureNavigation({horizontalMode: 'lastPosition', edgeMode: 'cycle'});
    for (const direction of ['left', 'right', 'down'])
        assert.deepEqual(model.navigationTarget(direction, empty), {kind: 'none', reason: 'alreadyActive'});
});

test('N11: entering a reserved empty column requests its first workspace', () => {
    const model = fixture({active: 'a0'});
    model.setReserved('B', true);
    model.removeWorkspace('b0');
    model.removeWorkspace('b1');
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'createInColumn', columnId: 'B', index: 0});
});

test('N12: a removed memory falls back to the base workspace (E4)', () => {
    const model = fixture({active: 'a0'});
    model.removeWorkspace('b1');
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'workspace', workspaceId: 'b0'});
});

test('N13: a window landing on the slot turns it into a new column; GNOME adds a new slot', () => {
    const model = fixture({active: 'c0'});
    model.confirmActiveWorkspace('n');
    model.promoteNewColumnSlot('D', false);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0] D=[n]');
    assert.equal(model.snapshot.newColumnSlotId, null);
    assert.deepEqual(model.activePosition, {columnId: 'D', columnIndex: 3, rowIndex: 0});
    model.setNewColumnSlot('n2');
    assert.deepEqual(model.navigationTarget('right', occupied), {kind: 'newColumnSlot', workspaceId: 'n2'});
    assert.deepEqual(model.navigationTarget('left', occupied), {kind: 'workspace', workspaceId: 'c0'});
    assert.throws(() => model.promoteNewColumnSlot('D', false), RangeError);
});

test('replacing the slot while it is active makes the active workspace unknown', () => {
    const model = fixture({active: 'c0'});
    model.confirmActiveWorkspace('n');
    model.setNewColumnSlot('n2');
    assert.equal(model.snapshot.activeWorkspaceId, null);
    assert.deepEqual(model.removeWorkspace('n2'), {kind: 'newColumnSlotRemoved', activeLost: false});
    assert.equal(model.snapshot.newColumnSlotId, null);
});

test('M2.7: restoring a snapshot reproduces the model and keeps navigating', () => {
    const model = fixture({active: 'b1'});
    model.setReserved('C', true);
    const restored = WorkspaceModel.restore(model.snapshot);
    assert.deepEqual(restored.snapshot, model.snapshot);
    assert.deepEqual(restored.nativeOrder, model.nativeOrder);
    assert.deepEqual(restored.navigationTarget('left', occupied), model.navigationTarget('left', occupied));
    restored.removeWorkspace('c0');
    assert.equal(ids(restored), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[]', 'reserved column survives reconciliation');
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]', 'restore owns a copy');
});

test('M2.7: restore accepts an unknown active workspace and an active slot', () => {
    const model = fixture({active: 'b1'});
    model.removeWorkspace('b1');
    assert.equal(WorkspaceModel.restore(model.snapshot).snapshot.activeWorkspaceId, null);
    model.confirmActiveWorkspace('n');
    assert.ok(WorkspaceModel.restore(model.snapshot).activeIsNewColumnSlot);
});

test('M2.7: invalid snapshots are rejected', () => {
    const valid = fixture().snapshot;
    const variant = change => {
        const snapshot = structuredClone(valid);
        change(snapshot);
        return snapshot;
    };
    for (const [snapshot, errorType] of [
        [null, TypeError],
        [variant(s => { s.columns = []; }), TypeError],
        [variant(s => { s.columns[1].id = 'A'; }), RangeError],
        [variant(s => { s.columns[1].workspaceIds.push('a0'); }), RangeError],
        [variant(s => { s.columns[0].reserved = 'yes'; }), TypeError],
        [variant(s => { s.columns[0].lastActiveWorkspaceId = 'b0'; }), RangeError],
        [variant(s => { s.newColumnSlotId = 'c0'; }), RangeError],
        [variant(s => { s.activeWorkspaceId = 'foreign'; }), RangeError],
        [variant(s => { s.columns[2].workspaceIds = [' ']; }), TypeError],
    ])
        assert.throws(() => WorkspaceModel.restore(snapshot), errorType);
});
