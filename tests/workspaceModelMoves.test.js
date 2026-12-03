// M3 model contracts (decision 0006): moving whole workspaces (D03, Q1, Q2)
// and the target for "move the window onto a new workspace on top" (D07).
import assert from 'node:assert/strict';
import test from 'node:test';
import {WorkspaceModel} from '../dist/workspaceModel.js';

/** 4/2/1 fixture A=[a0..a3], B=[b0,b1], C=[c0], slot n; memories A=active, B=b1, C=c0. */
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

function memory(model, columnId) {
    return model.snapshot.columns.find(column => column.id === columnId)?.lastActiveWorkspaceId;
}

test('D03: reorder within a stack, including below the base (Q1)', () => {
    const model = fixture();
    assert.deepEqual(model.moveWorkspace('a3', 'A', 1), {kind: 'moved', columnId: 'A', sourceColumnRemoved: false});
    assert.equal(ids(model), 'A=[a0,a3,a1,a2] B=[b0,b1] C=[c0]');
    model.moveWorkspace('a2', 'A', 0);
    assert.equal(ids(model), 'A=[a2,a0,a3,a1] B=[b0,b1] C=[c0]');
    model.moveWorkspace('a2', 'A', 3);
    assert.equal(ids(model), 'A=[a0,a3,a1,a2] B=[b0,b1] C=[c0]');
    assert.deepEqual(model.nativeOrder, ['a0', 'a3', 'a1', 'a2', 'b0', 'b1', 'c0', 'n']);
    // The active workspace and its column memory stay the same object, only the row changes.
    assert.equal(model.snapshot.activeWorkspaceId, 'a3');
    assert.equal(memory(model, 'A'), 'a3');
    assert.deepEqual(model.activePosition, {columnId: 'A', columnIndex: 0, rowIndex: 1});
});

test('D03: an inactive remembered workspace keeps its memory when reordered in its stack', () => {
    const model = fixture({active: 'a3'});
    model.moveWorkspace('b1', 'B', 0);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b1,b0] C=[c0]');
    assert.equal(memory(model, 'B'), 'b1');
    assert.deepEqual(model.navigationTarget('right', () => 'occupied'), {kind: 'workspace', workspaceId: 'b1'});
});

test('D03: moving to the current place changes nothing', () => {
    const model = fixture();
    const before = model.snapshot;
    assert.deepEqual(model.moveWorkspace('a1', 'A', 1), {kind: 'unchanged'});
    assert.deepEqual(model.snapshot, before);
});

test('D03: move between stacks; the active workspace takes its column memory along', () => {
    const model = fixture({active: 'a2'});
    assert.deepEqual(model.moveWorkspace('a2', 'B', 0), {kind: 'moved', columnId: 'B', sourceColumnRemoved: false});
    assert.equal(ids(model), 'A=[a0,a1,a3] B=[a2,b0,b1] C=[c0]');
    assert.equal(model.snapshot.activeWorkspaceId, 'a2');
    assert.deepEqual(model.activePosition, {columnId: 'B', columnIndex: 1, rowIndex: 0});
    assert.equal(memory(model, 'B'), 'a2');
    assert.equal(memory(model, 'A'), null);
});

test('D03: an inactive workspace leaves its memory behind as "never visited"', () => {
    const model = fixture({active: 'a3'});
    model.moveWorkspace('b1', 'C', 1);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0] C=[c0,b1]');
    assert.equal(memory(model, 'B'), null);
    assert.equal(memory(model, 'C'), 'c0');
    assert.equal(model.snapshot.activeWorkspaceId, 'a3');
});

test('D03: moving the last workspace of a stack removes the stack', () => {
    const model = fixture({active: 'c0'});
    assert.deepEqual(model.moveWorkspace('c0', 'A', 4), {kind: 'moved', columnId: 'A', sourceColumnRemoved: true});
    assert.equal(ids(model), 'A=[a0,a1,a2,a3,c0] B=[b0,b1]');
    assert.equal(model.snapshot.activeWorkspaceId, 'c0');
    assert.deepEqual(model.nativeOrder, ['a0', 'a1', 'a2', 'a3', 'c0', 'b0', 'b1', 'n']);
});

test('D03: a reserved stack stays as logical column when emptied by a move', () => {
    const model = fixture();
    model.setReserved('C', true);
    assert.deepEqual(model.moveWorkspace('c0', 'B', 2), {kind: 'moved', columnId: 'B', sourceColumnRemoved: false});
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1,c0] C=[]');
});

test('D03: repeated drops follow IDs, not old indexes', () => {
    const model = fixture();
    model.moveWorkspace('a0', 'B', 2);
    model.moveWorkspace('a0', 'B', 2);
    assert.equal(ids(model), 'A=[a1,a2,a3] B=[b0,b1,a0] C=[c0]');
    model.moveWorkspace('a0', 'C', 0);
    model.moveWorkspace('a0', 'A', 0);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]');
});

test('D03: invalid moves are rejected without partial mutation', () => {
    const model = fixture();
    const before = model.snapshot;
    const invalid = [
        [() => model.moveWorkspace('gone', 'A', 0), RangeError],
        [() => model.moveWorkspace('n', 'A', 0), RangeError],
        [() => model.moveWorkspace('a0', 'missing', 0), RangeError],
        [() => model.moveWorkspace('a0', 'A', 4), RangeError],
        [() => model.moveWorkspace('a0', 'B', 3), RangeError],
        [() => model.moveWorkspace('a0', 'B', -1), RangeError],
        [() => model.moveWorkspace('a0', 'B', 0.5), TypeError],
        [() => model.moveWorkspace('', 'B', 0), TypeError],
        [() => model.moveWorkspace('a0', '', 0), TypeError],
    ];
    for (const [call, error] of invalid)
        assert.throws(call, error);
    assert.deepEqual(model.snapshot, before);
});

test('D03: a workspace removed by GNOME meanwhile cannot be moved by its old ID', () => {
    const model = fixture();
    model.removeWorkspace('b1');
    assert.throws(() => model.moveWorkspace('b1', 'A', 0), RangeError);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0] C=[c0]');
});

test('Q2: dropping into a gap creates a new stack with that workspace', () => {
    const model = fixture({active: 'a1'});
    assert.deepEqual(model.moveWorkspaceToNewColumn('a1', 'D', 1, false),
        {kind: 'moved', columnId: 'D', sourceColumnRemoved: false});
    assert.equal(ids(model), 'A=[a0,a2,a3] D=[a1] B=[b0,b1] C=[c0]');
    assert.equal(memory(model, 'D'), 'a1');
    assert.equal(memory(model, 'A'), null);
    assert.equal(model.snapshot.activeWorkspaceId, 'a1');
    assert.deepEqual(model.nativeOrder, ['a0', 'a2', 'a3', 'a1', 'b0', 'b1', 'c0', 'n']);

    model.moveWorkspaceToNewColumn('b0', 'E', 0, false);
    model.moveWorkspaceToNewColumn('a0', 'F', 5, false);
    assert.equal(ids(model), 'E=[b0] A=[a2,a3] D=[a1] B=[b1] C=[c0] F=[a0]');
    assert.equal(memory(model, 'E'), null);
    assert.equal(memory(model, 'F'), null);
});

test('Q2: a workspace alone in its stack moves the stack itself', () => {
    const model = fixture({active: 'c0'});
    assert.deepEqual(model.moveWorkspaceToNewColumn('c0', 'D', 0, false),
        {kind: 'moved', columnId: 'C', sourceColumnRemoved: false});
    assert.equal(ids(model), 'C=[c0] A=[a0,a1,a2,a3] B=[b0,b1]');
    assert.equal(memory(model, 'C'), 'c0');
    // Both gaps next to a single-workspace stack lead to the same place.
    const before = model.snapshot;
    assert.deepEqual(model.moveWorkspaceToNewColumn('c0', 'D', 0, false), {kind: 'unchanged'});
    assert.deepEqual(model.moveWorkspaceToNewColumn('c0', 'D', 1, false), {kind: 'unchanged'});
    assert.deepEqual(model.snapshot, before);
    model.moveWorkspaceToNewColumn('c0', 'D', 3, false);
    assert.equal(ids(model), 'A=[a0,a1,a2,a3] B=[b0,b1] C=[c0]');
});

test('Q2: the only workspace of the only stack stays where it is', () => {
    const model = new WorkspaceModel({columnId: 'A', workspaceIds: ['a0'], activeWorkspaceId: 'a0', reserved: false});
    assert.deepEqual(model.moveWorkspaceToNewColumn('a0', 'B', 0, false), {kind: 'unchanged'});
    assert.deepEqual(model.moveWorkspaceToNewColumn('a0', 'B', 1, false), {kind: 'unchanged'});
    assert.equal(ids(model), 'A=[a0]');
});

test('Q2: invalid new-stack moves are rejected without partial mutation', () => {
    const model = fixture();
    const before = model.snapshot;
    const invalid = [
        [() => model.moveWorkspaceToNewColumn('a0', 'B', 1, false), RangeError],
        [() => model.moveWorkspaceToNewColumn('a0', 'D', 4, false), RangeError],
        [() => model.moveWorkspaceToNewColumn('a0', 'D', -1, false), RangeError],
        [() => model.moveWorkspaceToNewColumn('n', 'D', 1, false), RangeError],
        [() => model.moveWorkspaceToNewColumn('gone', 'D', 1, false), RangeError],
        [() => model.moveWorkspaceToNewColumn('a0', 'D', 1, 'no'), TypeError],
        [() => model.moveWorkspaceToNewColumn('a0', '', 1, false), TypeError],
    ];
    for (const [call, error] of invalid)
        assert.throws(call, error);
    assert.deepEqual(model.snapshot, before);
});

test('D07: from base or middle of a stack, a new workspace is created on top', () => {
    const model = fixture();
    for (const id of ['a0', 'a1', 'a2'])
        assert.deepEqual(model.newTopTarget(id, () => 'occupied'), {kind: 'createInColumn', columnId: 'A', index: 4});
    assert.deepEqual(model.newTopTarget('b0', () => 'occupied'), {kind: 'createInColumn', columnId: 'B', index: 2});
});

test('D07: an empty top workspace is used instead of creating another one', () => {
    const model = fixture();
    const occupancy = id => (id === 'a3' ? 'empty' : 'occupied');
    assert.deepEqual(model.newTopTarget('a1', occupancy), {kind: 'workspace', workspaceId: 'a3'});
});

test('D07: on top of the stack the window stays when it is alone there', () => {
    const model = fixture();
    // The lookup does not count the moving window, as for navigation.
    assert.deepEqual(model.newTopTarget('a3', () => 'empty'), {kind: 'none', reason: 'alreadyAloneOnTop'});
    assert.deepEqual(model.newTopTarget('c0', () => 'empty'), {kind: 'none', reason: 'alreadyAloneOnTop'});
    // With other windows next to it, a new top workspace gains room.
    assert.deepEqual(model.newTopTarget('a3', () => 'occupied'), {kind: 'createInColumn', columnId: 'A', index: 4});
    assert.deepEqual(model.newTopTarget('c0', () => 'occupied'), {kind: 'createInColumn', columnId: 'C', index: 1});
});

test('D07: unknown occupancy, the new-column slot and unknown IDs create nothing', () => {
    const model = fixture();
    const before = model.snapshot;
    assert.deepEqual(model.newTopTarget('a1', () => 'unknown'), {kind: 'none', reason: 'occupancyUnknown'});
    assert.deepEqual(model.newTopTarget('n', () => 'occupied'), {kind: 'none', reason: 'notInColumn'});
    assert.deepEqual(model.newTopTarget('gone', () => 'occupied'), {kind: 'none', reason: 'notInColumn'});
    assert.throws(() => model.newTopTarget('', () => 'occupied'), TypeError);
    assert.throws(() => model.newTopTarget('a1', null), TypeError);
    assert.deepEqual(model.snapshot, before);
});
