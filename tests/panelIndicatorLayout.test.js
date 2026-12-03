// Compact 2D workspace indicator in the top bar (M3.9, D08).
import assert from 'node:assert/strict';
import test from 'node:test';
import {panelIndicatorLayout} from '../dist/panel/panelIndicatorLayout.js';

function snapshot(active, {slot = 'n', columns = [['A', ['a0', 'a1', 'a2', 'a3']], ['B', ['b0', 'b1']], ['C', ['c0']]]} = {}) {
    return {
        columns: columns.map(([id, workspaceIds]) => ({id, workspaceIds, reserved: false, lastActiveWorkspaceId: null})),
        activeWorkspaceId: active,
        newColumnSlotId: slot,
    };
}

function shape(layout) {
    return layout.columns.map(column => column.dots.map(dot => (dot.active ? '*' : 'o')).join('')).join(' ');
}

test('4/2/1 stacks show one dot per workspace from the base, the active one marked', () => {
    const layout = panelIndicatorLayout(snapshot('b1'), 4);
    assert.equal(shape(layout), 'oooo o* o');
    assert.deepEqual(layout.columns[1], {columnId: 'B', clippedBelow: false, clippedAbove: false, dots: [
        {workspaceId: 'b0', rowIndex: 0, active: false},
        {workspaceId: 'b1', rowIndex: 1, active: true},
    ]});
    assert.equal(layout.newColumnSlotActive, false);
    assert.equal(layout.label, 'Stack 2 of 3, workspace 2 of 2');
});

test('a tall stack shows a window around the active workspace', () => {
    const tall = {columns: [['A', ['a0', 'a1', 'a2', 'a3', 'a4', 'a5']], ['B', ['b0', 'b1', 'b2', 'b3', 'b4']]]};
    const middle = panelIndicatorLayout(snapshot('a3', tall), 3);
    assert.deepEqual(middle.columns[0].dots.map(dot => dot.workspaceId), ['a2', 'a3', 'a4']);
    assert.deepEqual([middle.columns[0].clippedBelow, middle.columns[0].clippedAbove], [true, true]);
    // Other tall stacks show their base rows.
    assert.deepEqual(middle.columns[1].dots.map(dot => dot.workspaceId), ['b0', 'b1', 'b2']);
    assert.deepEqual([middle.columns[1].clippedBelow, middle.columns[1].clippedAbove], [false, true]);
    assert.equal(middle.label, 'Stack 1 of 2, workspace 4 of 6');

    const top = panelIndicatorLayout(snapshot('a5', tall), 3);
    assert.deepEqual(top.columns[0].dots.map(dot => dot.workspaceId), ['a3', 'a4', 'a5']);
    assert.deepEqual([top.columns[0].clippedBelow, top.columns[0].clippedAbove], [true, false]);
    const base = panelIndicatorLayout(snapshot('a0', tall), 3);
    assert.deepEqual(base.columns[0].dots.map(dot => dot.workspaceId), ['a0', 'a1', 'a2']);
    const even = panelIndicatorLayout(snapshot('a3', tall), 4);
    assert.deepEqual(even.columns[0].dots.map(dot => dot.workspaceId), ['a2', 'a3', 'a4', 'a5']);
});

test('the active new-column slot and an unknown active workspace', () => {
    const slot = panelIndicatorLayout(snapshot('n'), 4);
    assert.equal(slot.newColumnSlotActive, true);
    assert.equal(slot.label, 'New stack');
    assert.equal(shape(slot), 'oooo oo o');
    const unknown = panelIndicatorLayout(snapshot(null), 4);
    assert.equal(unknown.newColumnSlotActive, false);
    assert.equal(unknown.label, 'Workspaces');
    assert.equal(shape(unknown), 'oooo oo o');
});

test('logical stacks without workspaces are not drawn', () => {
    const layout = panelIndicatorLayout(snapshot('c0', {columns: [['A', ['a0']], ['E', []], ['C', ['c0']]]}), 4);
    assert.deepEqual(layout.columns.map(column => column.columnId), ['A', 'C']);
    assert.equal(layout.label, 'Stack 2 of 2, workspace 1 of 1');
});

test('invalid input is rejected', () => {
    assert.throws(() => panelIndicatorLayout(snapshot('a0'), 0), RangeError);
    assert.throws(() => panelIndicatorLayout(snapshot('a0'), 1.5), TypeError);
    assert.throws(() => panelIndicatorLayout(null, 3), TypeError);
});
