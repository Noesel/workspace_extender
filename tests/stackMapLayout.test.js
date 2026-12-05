// Geometry of the M3 stack map (decision 0006): common floor, scrolling,
// drop targets with insertion marks and keyboard neighbours.
import assert from 'node:assert/strict';
import test from 'node:test';
import {clampScroll, floorScroll, layoutStackMap, neighbourTile, resolveDrop, revealTile, scrollLimits,
    tileLabel, tileMetricsFor}
    from '../dist/map/stackMapLayout.js';

// Content: width 30+100+20+100+20+100+30 = 400, height 30+4*60+3*10+30 = 330, floor at y=300.
// Column x: A 30, B 150, C 270. Row y: 240, 170, 100, 30.
const METRICS = {tileWidth: 100, tileHeight: 60, columnGap: 20, rowGap: 10, padding: 30};
const COLUMNS = [
    {id: 'A', workspaceIds: ['a0', 'a1', 'a2', 'a3']},
    {id: 'B', workspaceIds: ['b0', 'b1']},
    {id: 'C', workspaceIds: ['c0']},
];

function layout(columns = COLUMNS) {
    return layoutStackMap(columns, METRICS);
}

function tile(map, id) {
    return map.tiles.find(candidate => candidate.workspaceId === id);
}

test('4/2/1 stacks stand on a common floor, base at the bottom', () => {
    const map = layout();
    assert.equal(map.width, 400);
    assert.equal(map.height, 330);
    assert.deepEqual(tile(map, 'a0'), {workspaceId: 'a0', columnId: 'A', columnIndex: 0, rowIndex: 0,
        x: 30, y: 240, width: 100, height: 60});
    assert.deepEqual([tile(map, 'a3').y, tile(map, 'b1').y, tile(map, 'c0').y], [30, 170, 240]);
    // Equal heights above the floor line up across stacks.
    assert.equal(tile(map, 'a1').y, tile(map, 'b1').y);
    assert.deepEqual([tile(map, 'a0').x, tile(map, 'b0').x, tile(map, 'c0').x], [30, 150, 270]);
    assert.equal(map.tiles.length, 7);
});

test('layout copies its input and rejects invalid input', () => {
    const columns = [{id: 'A', workspaceIds: ['a0']}];
    const map = layoutStackMap(columns, METRICS);
    columns[0].workspaceIds.push('a1');
    assert.deepEqual(map.columns, [{id: 'A', workspaceIds: ['a0']}]);
    const invalid = [
        [() => layoutStackMap(COLUMNS, {...METRICS, tileWidth: 0}), RangeError],
        [() => layoutStackMap(COLUMNS, {...METRICS, rowGap: -1}), RangeError],
        [() => layoutStackMap(COLUMNS, {...METRICS, tileHeight: Number.NaN}), TypeError],
        [() => layoutStackMap(COLUMNS, null), TypeError],
        [() => layoutStackMap(null, METRICS), TypeError],
        [() => layoutStackMap([{id: 'A', workspaceIds: ['x']}, {id: 'A', workspaceIds: ['y']}], METRICS), RangeError],
        [() => layoutStackMap([{id: 'A', workspaceIds: ['x']}, {id: 'B', workspaceIds: ['x']}], METRICS), RangeError],
        [() => layoutStackMap([{id: 'A', workspaceIds: ['']}], METRICS), RangeError],
    ];
    for (const [call, error] of invalid)
        assert.throws(call, error);
});

test('a logical stack without workspaces keeps its place but has no tiles', () => {
    const map = layout([{id: 'A', workspaceIds: ['a0']}, {id: 'E', workspaceIds: []}, {id: 'C', workspaceIds: ['c0']}]);
    assert.equal(tile(map, 'c0').x, 270);
    assert.equal(map.tiles.length, 2);
    assert.equal(map.height, 120);
});

test('scrolling starts at the floor and is clamped to the content', () => {
    const map = layout();
    const viewport = {width: 250, height: 200};
    assert.deepEqual(scrollLimits(map, viewport), {x: 150, y: 130});
    assert.deepEqual(floorScroll(map, viewport), {x: 0, y: 130});
    assert.deepEqual(clampScroll(map, viewport, {x: -5, y: 999}), {x: 0, y: 130});
    assert.deepEqual(scrollLimits(map, {width: 500, height: 500}), {x: 0, y: 0});
    assert.deepEqual(floorScroll(map, {width: 500, height: 500}), {x: 0, y: 0});
    assert.throws(() => scrollLimits(map, {width: -1, height: 1}), RangeError);
    assert.throws(() => clampScroll(map, viewport, {x: Number.NaN, y: 0}), TypeError);
});

test('revealing a tile moves the view as little as possible', () => {
    const map = layout();
    const viewport = {width: 250, height: 200};
    const start = floorScroll(map, viewport);
    assert.deepEqual(revealTile(map, viewport, start, 'a0'), start);
    assert.deepEqual(revealTile(map, viewport, start, 'a3'), {x: 0, y: 30});
    assert.deepEqual(revealTile(map, viewport, start, 'c0'), {x: 120, y: 130});
    // A tile larger than the viewport is aligned to its top-left corner.
    assert.deepEqual(revealTile(map, {width: 50, height: 40}, {x: 0, y: 0}, 'b1'), {x: 150, y: 170});
    assert.throws(() => revealTile(map, viewport, start, 'gone'), RangeError);
});

test('drop over another stack inserts between tile centres, measured from the floor', () => {
    const map = layout();
    // Below the floor: new base (Q1).
    assert.deepEqual(resolveDrop(map, 'a3', {x: 200, y: 310}),
        {kind: 'workspace', columnId: 'B', index: 0, marker: {x: 150, y: 300, width: 100, height: 0}});
    // Between the centres of b0 and b1.
    assert.deepEqual(resolveDrop(map, 'a3', {x: 200, y: 250}),
        {kind: 'workspace', columnId: 'B', index: 1, marker: {x: 150, y: 235, width: 100, height: 0}});
    // Anywhere above the stack: on top of it.
    assert.deepEqual(resolveDrop(map, 'a3', {x: 200, y: 0}),
        {kind: 'workspace', columnId: 'B', index: 2, marker: {x: 150, y: 165, width: 100, height: 0}});
    assert.deepEqual(resolveDrop(map, 'b0', {x: 300, y: 0}),
        {kind: 'workspace', columnId: 'C', index: 1, marker: {x: 270, y: 235, width: 100, height: 0}});
});

test('drop within the own stack converts to the model index and detects no-ops', () => {
    const map = layout();
    // a1 is row 1; the places directly below and above it change nothing.
    assert.deepEqual(resolveDrop(map, 'a1', {x: 80, y: 250}), {kind: 'unchanged'});
    assert.deepEqual(resolveDrop(map, 'a1', {x: 80, y: 180}), {kind: 'unchanged'});
    // Above a2: place 3, which is index 2 once a1 has left row 1.
    assert.deepEqual(resolveDrop(map, 'a1', {x: 80, y: 100}),
        {kind: 'workspace', columnId: 'A', index: 2, marker: {x: 30, y: 95, width: 100, height: 0}});
    assert.deepEqual(resolveDrop(map, 'a1', {x: 80, y: 0}),
        {kind: 'workspace', columnId: 'A', index: 3, marker: {x: 30, y: 25, width: 100, height: 0}});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 80, y: 320}),
        {kind: 'workspace', columnId: 'A', index: 0, marker: {x: 30, y: 300, width: 100, height: 0}});
});

test('drop between or outside stacks creates a new stack (Q2)', () => {
    const map = layout();
    const line = x => ({x, y: 30, width: 0, height: 270});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 140, y: 100}), {kind: 'newColumn', gapIndex: 1, marker: line(140)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 10, y: 100}), {kind: 'newColumn', gapIndex: 0, marker: line(15)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 395, y: 100}), {kind: 'newColumn', gapIndex: 3, marker: line(385)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 900, y: -50}), {kind: 'newColumn', gapIndex: 3, marker: line(385)});
    // c0 is alone: both gaps next to its own stack keep it where it is.
    assert.deepEqual(resolveDrop(map, 'c0', {x: 260, y: 100}), {kind: 'unchanged'});
    assert.deepEqual(resolveDrop(map, 'c0', {x: 395, y: 100}), {kind: 'unchanged'});
    assert.deepEqual(resolveDrop(map, 'c0', {x: 140, y: 100}), {kind: 'newColumn', gapIndex: 1, marker: line(140)});
});

test('drop rejects unknown workspaces and invalid points', () => {
    const map = layout();
    assert.throws(() => resolveDrop(map, 'gone', {x: 0, y: 0}), RangeError);
    assert.throws(() => resolveDrop(map, 'a0', {x: Number.NaN, y: 0}), TypeError);
    assert.throws(() => resolveDrop(map, 'a0', null), TypeError);
});

test('keyboard neighbours follow the stacks; left and right keep the height above the floor', () => {
    const map = layout();
    assert.equal(neighbourTile(map, 'a1', 'up'), 'a2');
    assert.equal(neighbourTile(map, 'a1', 'down'), 'a0');
    assert.equal(neighbourTile(map, 'a0', 'down'), null);
    assert.equal(neighbourTile(map, 'a3', 'up'), null);
    assert.equal(neighbourTile(map, 'a3', 'right'), 'b1');
    assert.equal(neighbourTile(map, 'a0', 'right'), 'b0');
    assert.equal(neighbourTile(map, 'b1', 'right'), 'c0');
    assert.equal(neighbourTile(map, 'c0', 'right'), null);
    assert.equal(neighbourTile(map, 'b0', 'left'), 'a0');
    assert.equal(neighbourTile(map, 'a2', 'left'), null);
    const gap = layout([{id: 'A', workspaceIds: ['a0', 'a1']}, {id: 'E', workspaceIds: []}, {id: 'C', workspaceIds: ['c0']}]);
    assert.equal(neighbourTile(gap, 'a1', 'right'), 'c0');
    assert.equal(neighbourTile(gap, 'c0', 'left'), 'a0');
    assert.throws(() => neighbourTile(map, 'a0', 'diagonal'), RangeError);
    assert.throws(() => neighbourTile(map, 'gone', 'up'), RangeError);
});

test('tileMetricsFor: typical 1920x1080 at scale 1 and 2 (only gaps scale, 16% is within the scaled limits)', () => {
    assert.deepEqual(tileMetricsFor({width: 1920, height: 1080}, 1),
        {tileWidth: 307, tileHeight: 173, columnGap: 32, rowGap: 12, padding: 32});
    assert.deepEqual(tileMetricsFor({width: 1920, height: 1080}, 2),
        {tileWidth: 307, tileHeight: 173, columnGap: 64, rowGap: 24, padding: 64});
});

test('tileMetricsFor: tile width is clamped at both ends', () => {
    assert.equal(tileMetricsFor({width: 400, height: 400}, 1).tileWidth, 140);
    assert.equal(tileMetricsFor({width: 400, height: 400}, 2).tileWidth, 280);
    assert.equal(tileMetricsFor({width: 7680, height: 4320}, 1).tileWidth, 320);
    assert.equal(tileMetricsFor({width: 7680, height: 4320}, 2).tileWidth, 640);
});

test('tileMetricsFor: tile keeps the monitor aspect ratio, also in portrait', () => {
    const metrics = tileMetricsFor({width: 1080, height: 1920}, 1);
    assert.equal(metrics.tileWidth, 173);
    assert.equal(metrics.tileHeight, 308);
});

test('tileMetricsFor: result is accepted by layoutStackMap', () => {
    const map = layoutStackMap(COLUMNS, tileMetricsFor({width: 1920, height: 1080}, 1));
    assert.equal(map.tiles.length, 7);
    assert.equal(map.width, 2 * 32 + 3 * 307 + 2 * 32);
});

test('tileMetricsFor: rejects invalid input', () => {
    const ok = {width: 1920, height: 1080};
    for (const bad of [null, undefined, 5, 'x'])
        assert.throws(() => tileMetricsFor(bad, 1), TypeError);
    for (const bad of [null, NaN, Infinity, '1', undefined]) {
        assert.throws(() => tileMetricsFor({...ok, width: bad}, 1), TypeError);
        assert.throws(() => tileMetricsFor({...ok, height: bad}, 1), TypeError);
        assert.throws(() => tileMetricsFor(ok, bad), TypeError);
    }
    for (const bad of [0, -1]) {
        assert.throws(() => tileMetricsFor({...ok, width: bad}, 1), RangeError);
        assert.throws(() => tileMetricsFor({...ok, height: bad}, 1), RangeError);
        assert.throws(() => tileMetricsFor(ok, bad), RangeError);
    }
});

test('tileLabel: position in the stack and accessible text for a 4/2/1 layout', () => {
    const map = layout();
    assert.deepEqual(tileLabel(map, 'a0'), {short: '1', accessible: 'Stack 1 of 3, workspace 1 of 4'});
    assert.deepEqual(tileLabel(map, 'b1'), {short: '2', accessible: 'Stack 2 of 3, workspace 2 of 2'});
    assert.deepEqual(tileLabel(map, 'a3'), {short: '4', accessible: 'Stack 1 of 3, workspace 4 of 4'});
    assert.deepEqual(tileLabel(map, 'a2'), {short: '3', accessible: 'Stack 1 of 3, workspace 3 of 4'});
    assert.deepEqual(tileLabel(map, 'c0'), {short: '1', accessible: 'Stack 3 of 3, workspace 1 of 1'});
});

test('tileLabel: unknown workspace ID is rejected', () => {
    assert.throws(() => tileLabel(layout(), 'nope'), RangeError);
});
