import assert from 'node:assert/strict';
import test from 'node:test';
import {WorkspaceModel} from '../dist/workspaceModel.js';

function initial(overrides = {}) {
    return {
        columnId: 'column-a',
        workspaceIds: ['workspace-z', 'workspace-a', 'workspace-m'],
        activeWorkspaceId: 'workspace-a',
        reserved: false,
        ...overrides,
    };
}

test('adopts all IDs in the supplied order as exactly one column', () => {
    const model = new WorkspaceModel(initial());
    assert.deepEqual(model.snapshot, {
        columns: [{
            id: 'column-a',
            workspaceIds: ['workspace-z', 'workspace-a', 'workspace-m'],
            reserved: false,
            lastActiveWorkspaceId: 'workspace-a',
        }],
        activeWorkspaceId: 'workspace-a',
        newColumnSlotId: null,
    });
    for (const [rowIndex, id] of initial().workspaceIds.entries()) {
        assert.deepEqual(model.positionOf(id), {
            columnId: 'column-a', columnIndex: 0, rowIndex,
        });
    }
    assert.deepEqual(model.activePosition, {
        columnId: 'column-a', columnIndex: 0, rowIndex: 1,
    });
});

for (const reserved of [true, false]) {
    test(`accepts explicit reservation ${reserved} with a single workspace`, () => {
        // Column IDs and workspace IDs have separate identity domains.
        const model = new WorkspaceModel(initial({
            columnId: 'only', workspaceIds: ['only'], activeWorkspaceId: 'only', reserved,
        }));
        assert.equal(model.snapshot.columns[0].reserved, reserved);
        assert.equal(model.snapshot.columns[0].lastActiveWorkspaceId, 'only');
        assert.deepEqual(model.activePosition, {
            columnId: 'only', columnIndex: 0, rowIndex: 0,
        });
        model.confirmActiveWorkspace('only');
        assert.equal(model.snapshot.activeWorkspaceId, 'only');
    });
}

test('updates active ID and memory only on confirmation, preserving structure', () => {
    const model = new WorkspaceModel(initial({reserved: true}));
    const before = model.snapshot;
    model.positionOf('workspace-m');
    assert.deepEqual(model.snapshot, before);
    for (const id of ['workspace-m', 'workspace-z', 'workspace-z', 'workspace-a']) {
        model.confirmActiveWorkspace(id);
        assert.deepEqual(model.snapshot, {
            columns: [{...before.columns[0], lastActiveWorkspaceId: id}],
            activeWorkspaceId: id,
            newColumnSlotId: null,
        });
        assert.deepEqual(model.activePosition, model.positionOf(id));
    }
    assert.deepEqual(before, new WorkspaceModel(initial({reserved: true})).snapshot);
});

test('rejects invalid initial inputs without changing supplied values', () => {
    const invalid = [
        [undefined, TypeError], [null, TypeError], [[], TypeError],
        [initial({workspaceIds: []}), TypeError],
        [initial({workspaceIds: 'workspace-a'}), TypeError],
        [initial({workspaceIds: null}), TypeError],
        [initial({workspaceIds: ['workspace-a', 'workspace-a']}), RangeError],
        [initial({workspaceIds: ['workspace-a', '', 'workspace-m']}), TypeError],
        [initial({workspaceIds: ['workspace-a', '  ']}), TypeError],
        [initial({workspaceIds: ['workspace-a', 1]}), TypeError],
        [initial({workspaceIds: ['workspace-a', undefined]}), TypeError],
        [initial({workspaceIds: new Array(2)}), TypeError],
        [initial({columnId: ''}), TypeError],
        [initial({columnId: '\t '}), TypeError],
        [initial({columnId: 1}), TypeError],
        [initial({activeWorkspaceId: ''}), TypeError],
        [initial({activeWorkspaceId: ' '}), TypeError],
        [initial({activeWorkspaceId: null}), TypeError],
        [initial({activeWorkspaceId: 'foreign'}), RangeError],
        [initial({reserved: undefined}), TypeError],
        [initial({reserved: null}), TypeError],
        [initial({reserved: 0}), TypeError],
        [initial({reserved: 'false'}), TypeError],
    ];
    const missingReservation = initial();
    delete missingReservation.reserved;
    invalid.push([missingReservation, TypeError]);
    for (const [input, errorType] of invalid) {
        const before = structuredClone(input);
        assert.throws(() => new WorkspaceModel(input), errorType);
        assert.deepEqual(input, before);
    }
});

test('rejects invalid lookups and confirmations without partial changes', () => {
    const model = new WorkspaceModel(initial());
    model.confirmActiveWorkspace('workspace-m');
    const before = model.snapshot;
    for (const [id, errorType] of [
        ['foreign', RangeError], ['', TypeError], ['  ', TypeError],
        [undefined, TypeError], [null, TypeError], [1, TypeError], [{}, TypeError],
    ]) {
        assert.throws(() => model.positionOf(id), errorType);
        assert.throws(() => model.confirmActiveWorkspace(id), errorType);
        assert.deepEqual(model.snapshot, before);
        assert.deepEqual(model.activePosition, {
            columnId: 'column-a', columnIndex: 0, rowIndex: 2,
        });
    }
});

test('owns a copy of the input and exposes detached snapshots and positions', () => {
    const input = initial();
    const expected = structuredClone(input);
    const model = new WorkspaceModel(input);
    const before = model.snapshot;
    input.workspaceIds.reverse();
    input.workspaceIds.push('foreign');
    input.workspaceIds[0] = 'changed';
    input.columnId = 'changed';
    input.activeWorkspaceId = 'changed';
    input.reserved = true;
    assert.deepEqual(model.snapshot, before);

    const snapshot = model.snapshot;
    snapshot.columns[0].workspaceIds.splice(0, 3, 'foreign');
    snapshot.columns[0].id = 'foreign';
    snapshot.columns[0].reserved = true;
    snapshot.columns[0].lastActiveWorkspaceId = 'foreign';
    snapshot.columns.pop();
    snapshot.activeWorkspaceId = 'foreign';
    const position = model.positionOf('workspace-a');
    position.columnId = 'foreign';
    position.columnIndex = 99;
    position.rowIndex = 99;
    const activePosition = model.activePosition;
    activePosition.rowIndex = 99;
    assert.deepEqual(model.snapshot, new WorkspaceModel(expected).snapshot);
    assert.deepEqual(model.activePosition, {
        columnId: 'column-a', columnIndex: 0, rowIndex: 1,
    });
    model.confirmActiveWorkspace('workspace-m');
    assert.equal(before.activeWorkspaceId, 'workspace-a');
    assert.equal(before.columns[0].lastActiveWorkspaceId, 'workspace-a');
});

test('can read frozen input without normalization or writes', () => {
    const input = Object.freeze(initial({
        workspaceIds: Object.freeze([' id ', 'ID']), activeWorkspaceId: ' id ',
    }));
    const model = new WorkspaceModel(input);
    assert.deepEqual(model.snapshot.columns[0].workspaceIds, [' id ', 'ID']);
    model.confirmActiveWorkspace('ID');
    assert.equal(input.activeWorkspaceId, ' id ');
    assert.equal(model.snapshot.activeWorkspaceId, 'ID');
});
