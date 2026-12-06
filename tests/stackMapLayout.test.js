// Geometry of the M3 stack map (decision 0006): common floor, scrolling,
// drop targets with insertion marks and keyboard neighbours.
import assert from 'node:assert/strict';
import test from 'node:test';
import {clampScroll, dropTargetForPlace, edgeScrollStep, floorScroll, initialDropPlace, layoutStackMap, markerRect, neighbourTile,
    nextDropPlace, resolveDrop, revealRect, revealTile, scrollLimits, stepDropPlace, tileLabel, tileMetricsFor}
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
    const line = (x, rows = 4) => ({x, y: 300 - (rows * 60 + (rows - 1) * 10), width: 0, height: rows * 60 + (rows - 1) * 10});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 140, y: 100}), {kind: 'newColumn', gapIndex: 1, marker: line(140)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 10, y: 100}), {kind: 'newColumn', gapIndex: 0, marker: line(15)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 395, y: 100}), {kind: 'newColumn', gapIndex: 3, marker: line(385, 1)});
    assert.deepEqual(resolveDrop(map, 'a3', {x: 900, y: -50}), {kind: 'newColumn', gapIndex: 3, marker: line(385, 1)});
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

const stackPlace = (columnIndex, place) => ({kind: 'stack', columnIndex, place});

test('initial drop place is the dragged tile\'s own slot and means unchanged', () => {
    const map = layout();
    assert.deepEqual(initialDropPlace(map, 'a2'), stackPlace(0, 2));
    assert.deepEqual(dropTargetForPlace(map, 'a2', initialDropPlace(map, 'a2')), {kind: 'unchanged'});
    assert.deepEqual(dropTargetForPlace(map, 'a2', stackPlace(0, 3)), {kind: 'unchanged'});
    assert.deepEqual(dropTargetForPlace(map, 'c0', initialDropPlace(map, 'c0')), {kind: 'unchanged'});
});

test('stepping up and down stays within the stack and is clamped', () => {
    const map = layout();
    let place = stackPlace(0, 3);
    place = stepDropPlace(map, 'a0', place, 'up');
    assert.deepEqual(place, stackPlace(0, 4));
    assert.deepEqual(stepDropPlace(map, 'a0', place, 'up'), stackPlace(0, 4));
    place = stackPlace(0, 1);
    place = stepDropPlace(map, 'a0', place, 'down');
    assert.deepEqual(place, stackPlace(0, 0));
    assert.deepEqual(stepDropPlace(map, 'a0', place, 'down'), stackPlace(0, 0));
    // Up and down do nothing in a gap.
    const gap = {kind: 'gap', gapIndex: 1, level: 2};
    assert.deepEqual(stepDropPlace(map, 'a0', gap, 'up'), gap);
    assert.deepEqual(stepDropPlace(map, 'a0', gap, 'down'), gap);
});

test('stepping left and right walks gap and stack in visual order and keeps the height', () => {
    const map = layout();
    let place = stackPlace(0, 3);
    place = stepDropPlace(map, 'a0', place, 'right');
    assert.deepEqual(place, {kind: 'gap', gapIndex: 1, level: 3});
    place = stepDropPlace(map, 'a0', place, 'right');
    // Stack B has height 2: slot 3 is clamped.
    assert.deepEqual(place, stackPlace(1, 2));
    place = stepDropPlace(map, 'a0', place, 'right');
    assert.deepEqual(place, {kind: 'gap', gapIndex: 2, level: 2});
    place = stepDropPlace(map, 'a0', place, 'right');
    assert.deepEqual(place, stackPlace(2, 1));
    place = stepDropPlace(map, 'a0', place, 'right');
    assert.deepEqual(place, {kind: 'gap', gapIndex: 3, level: 1});
    assert.deepEqual(stepDropPlace(map, 'a0', place, 'right'), place);
    // Back to the left; the level is remembered across the gap.
    place = stepDropPlace(map, 'a0', place, 'left');
    assert.deepEqual(place, stackPlace(2, 1));
    // A gap without level re-enters at the floor; the outer left gap is a clamp.
    assert.deepEqual(stepDropPlace(map, 'a0', {kind: 'gap', gapIndex: 2}, 'left'), stackPlace(1, 0));
    const first = {kind: 'gap', gapIndex: 0, level: 1};
    assert.deepEqual(stepDropPlace(map, 'a0', first, 'left'), first);
    assert.deepEqual(stepDropPlace(map, 'a0', first, 'right'), stackPlace(0, 1));
});

test('drop targets for places: below the base, on top, gaps', () => {
    const map = layout();
    const below = dropTargetForPlace(map, 'c0', stackPlace(1, 0));
    assert.deepEqual(below, {kind: 'workspace', columnId: 'B', index: 0,
        marker: {x: 150, y: 300, width: 100, height: 0}});
    assert.equal(dropTargetForPlace(map, 'c0', stackPlace(1, 2)).index, 2);
    // Own stack: the index is the one after removal.
    assert.equal(dropTargetForPlace(map, 'a0', stackPlace(0, 3)).index, 2);
    assert.equal(dropTargetForPlace(map, 'a3', stackPlace(0, 0)).index, 0);
    assert.deepEqual(dropTargetForPlace(map, 'a0', {kind: 'gap', gapIndex: 2}), {kind: 'newColumn', gapIndex: 2,
        marker: {x: 260, y: 170, width: 0, height: 130}});
    assert.equal(dropTargetForPlace(map, 'a0', {kind: 'gap', gapIndex: 0}).gapIndex, 0);
    assert.equal(dropTargetForPlace(map, 'a0', {kind: 'gap', gapIndex: 3}).gapIndex, 3);
});

test('a single-workspace stack\'s own gaps are unchanged, other gaps are not', () => {
    const map = layout();
    assert.deepEqual(dropTargetForPlace(map, 'c0', {kind: 'gap', gapIndex: 2}), {kind: 'unchanged'});
    assert.deepEqual(dropTargetForPlace(map, 'c0', {kind: 'gap', gapIndex: 3}), {kind: 'unchanged'});
    assert.equal(dropTargetForPlace(map, 'c0', {kind: 'gap', gapIndex: 1}).kind, 'newColumn');
    assert.equal(dropTargetForPlace(map, 'a0', {kind: 'gap', gapIndex: 0}).kind, 'newColumn');
});

test('places give the same targets and markers as pointer drops in the same slot or gap', () => {
    const map = layout();
    const heights = [4, 2, 1];
    for (const dragged of ['a0', 'a2', 'b1', 'c0']) {
        heights.forEach((height, columnIndex) => {
            for (let slot = 0; slot <= height; slot++) {
                // A point inside the slot: between the tile centres, measured from the floor.
                const point = {x: 30 + 120 * columnIndex + 50, y: 305 - 70 * slot};
                assert.deepEqual(dropTargetForPlace(map, dragged, stackPlace(columnIndex, slot)),
                    resolveDrop(map, dragged, point), `${dragged} column ${columnIndex} slot ${slot}`);
            }
        });
        const gapX = [10, 140, 260, 390];
        gapX.forEach((x, gapIndex) => {
            assert.deepEqual(dropTargetForPlace(map, dragged, {kind: 'gap', gapIndex}),
                resolveDrop(map, dragged, {x, y: 100}), `${dragged} gap ${gapIndex}`);
        });
    }
});

test('drop places reject invalid input', () => {
    const map = layout();
    const place = stackPlace(0, 0);
    assert.throws(() => initialDropPlace(map, 'x'), RangeError);
    assert.throws(() => stepDropPlace(map, 'x', place, 'up'), RangeError);
    assert.throws(() => dropTargetForPlace(map, 'x', place), RangeError);
    assert.throws(() => stepDropPlace(map, 'a0', place, 'diagonal'), RangeError);
    assert.throws(() => stepDropPlace(map, 'a0', null, 'up'), TypeError);
    for (const bad of [stackPlace(3, 0), stackPlace(-1, 0), stackPlace(1, 3), stackPlace(0, -1),
        {kind: 'gap', gapIndex: 4}, {kind: 'gap', gapIndex: -1}, {kind: 'other'},
        {kind: 'gap', gapIndex: 1, level: -1}]) {
        assert.throws(() => dropTargetForPlace(map, 'a0', bad), RangeError, JSON.stringify(bad));
        assert.throws(() => stepDropPlace(map, 'a0', bad, 'up'), RangeError, JSON.stringify(bad));
    }
    for (const bad of [stackPlace(0.5, 0), stackPlace(0, NaN), stackPlace('0', 0), {kind: 'gap', gapIndex: 1.5},
        {kind: 'gap', gapIndex: 1, level: 'x'}])
        assert.throws(() => dropTargetForPlace(map, 'a0', bad), TypeError, JSON.stringify(bad));
});

const gapPlace = (gapIndex, level) => ({kind: 'gap', gapIndex, level});

test('keyboard press: the first Up from the base of a 3-desktop stack shows a mark', () => {
    const map = layout([{id: 'X', workspaceIds: ['x0', 'x1', 'x2']}, {id: 'Y', workspaceIds: ['y0']}]);
    const place = nextDropPlace(map, 'x0', initialDropPlace(map, 'x0'), 'up');
    // Slot 1, directly above x0, also means "stay"; the press goes on to slot 2.
    assert.deepEqual(place, stackPlace(0, 2));
    const target = dropTargetForPlace(map, 'x0', place);
    assert.equal(target.kind, 'workspace');
    assert.equal(target.columnId, 'X');
    assert.equal(target.index, 1);
});

test('keyboard press: Up on the top desktop stays unchanged at the edge', () => {
    const map = layout([{id: 'X', workspaceIds: ['x0', 'x1', 'x2']}]);
    const top = nextDropPlace(map, 'x2', initialDropPlace(map, 'x2'), 'up');
    assert.deepEqual(top, stackPlace(0, 3));
    assert.deepEqual(dropTargetForPlace(map, 'x2', top), {kind: 'unchanged'});
    // Further presses do not move past the edge.
    assert.deepEqual(nextDropPlace(map, 'x2', top, 'up'), top);
    // Down passes both "stay" slots in one press.
    const below = nextDropPlace(map, 'x2', top, 'down');
    assert.deepEqual(below, stackPlace(0, 1));
    assert.equal(dropTargetForPlace(map, 'x2', below).index, 1);
});

test('keyboard press: a one-desktop stack moves straight into the neighbouring stack', () => {
    const map = layout([{id: 'A', workspaceIds: ['a0', 'a1']}, {id: 'S', workspaceIds: ['s0']},
        {id: 'C', workspaceIds: ['c0', 'c1']}]);
    const start = initialDropPlace(map, 's0');
    // Own gap and own stack all mean "stay"; the floor level is kept.
    const left = nextDropPlace(map, 's0', start, 'left');
    assert.deepEqual(left, stackPlace(0, 0));
    assert.deepEqual(dropTargetForPlace(map, 's0', left).columnId, 'A');
    const right = nextDropPlace(map, 's0', start, 'right');
    assert.deepEqual(right, stackPlace(2, 0));
    assert.deepEqual(dropTargetForPlace(map, 's0', right).columnId, 'C');

    // c0 is alone in the last stack: right has nothing visible before the edge.
    const full = layout();
    const edge = nextDropPlace(full, 'c0', initialDropPlace(full, 'c0'), 'right');
    assert.deepEqual(edge, gapPlace(3, 0));
    assert.deepEqual(dropTargetForPlace(full, 'c0', edge), {kind: 'unchanged'});
    assert.deepEqual(nextDropPlace(full, 'c0', initialDropPlace(full, 'c0'), 'left'), stackPlace(1, 0));
});

test('keyboard press: back onto the own place hides the mark, the next press goes past it', () => {
    const map = layout();
    // Vertical: a1 sits in row 1 of A.
    let place = nextDropPlace(map, 'a1', initialDropPlace(map, 'a1'), 'up');
    assert.deepEqual(place, stackPlace(0, 3));
    assert.equal(dropTargetForPlace(map, 'a1', place).index, 2);
    place = nextDropPlace(map, 'a1', place, 'down');
    assert.deepEqual(place, stackPlace(0, 2));
    assert.deepEqual(dropTargetForPlace(map, 'a1', place), {kind: 'unchanged'});
    place = nextDropPlace(map, 'a1', place, 'down');
    assert.deepEqual(place, stackPlace(0, 0));
    assert.equal(dropTargetForPlace(map, 'a1', place).index, 0);

    // Horizontal: c0, shown below the base of B, steps back onto its own gap ...
    place = nextDropPlace(map, 'c0', stackPlace(1, 0), 'right');
    assert.deepEqual(place, gapPlace(2, 0));
    assert.deepEqual(dropTargetForPlace(map, 'c0', place), {kind: 'unchanged'});
    // ... then right reaches the edge without a mark, and left returns to B.
    assert.deepEqual(nextDropPlace(map, 'c0', place, 'right'), gapPlace(3, 0));
    assert.deepEqual(nextDropPlace(map, 'c0', gapPlace(3, 0), 'left'), stackPlace(1, 0));
});

test('keyboard press: the outer gaps and up/down in a gap end the search', () => {
    const map = layout();
    assert.deepEqual(nextDropPlace(map, 'a0', gapPlace(0, 1), 'left'), gapPlace(0, 1));
    assert.deepEqual(nextDropPlace(map, 'a0', gapPlace(3, 1), 'right'), gapPlace(3, 1));
    assert.deepEqual(nextDropPlace(map, 'c0', gapPlace(3, 0), 'up'), gapPlace(3, 0));
    assert.deepEqual(nextDropPlace(map, 'c0', gapPlace(3, 0), 'down'), gapPlace(3, 0));
    // A map with only the dragged desktop has no visible place at all.
    const alone = layout([{id: 'S', workspaceIds: ['s0']}]);
    for (const direction of ['left', 'right', 'up', 'down']) {
        const place = nextDropPlace(alone, 's0', initialDropPlace(alone, 's0'), direction);
        assert.deepEqual(dropTargetForPlace(alone, 's0', place), {kind: 'unchanged'}, direction);
    }
});

test('keyboard press: every press changes what is shown unless no visible place lies further on', () => {
    const map = layout([{id: 'A', workspaceIds: ['a0', 'a1', 'a2', 'a3']}, {id: 'S', workspaceIds: ['s0']},
        {id: 'E', workspaceIds: []}, {id: 'B', workspaceIds: ['b0', 'b1']}, {id: 'T', workspaceIds: ['t0']}]);
    const places = [];
    map.columns.forEach((column, columnIndex) => {
        for (let place = 0; place <= column.workspaceIds.length; place++)
            places.push(stackPlace(columnIndex, place));
    });
    for (let gapIndex = 0; gapIndex <= map.columns.length; gapIndex++) {
        for (let level = 0; level <= 4; level++)
            places.push(gapPlace(gapIndex, level));
    }
    for (const dragged of ['a0', 'a2', 'a3', 's0', 'b1', 't0']) {
        for (const from of places) {
            for (const direction of ['left', 'right', 'up', 'down']) {
                const label = `${dragged} ${JSON.stringify(from)} ${direction}`;
                const result = nextDropPlace(map, dragged, from, direction);
                const shown = dropTargetForPlace(map, dragged, result);
                if (dropTargetForPlace(map, dragged, from).kind !== 'unchanged') {
                    assert.deepEqual(result, stepDropPlace(map, dragged, from, direction), label);
                    continue;
                }
                if (shown.kind !== 'unchanged')
                    continue;
                // Still "stay": plain steps from here never reach a visible place.
                let place = result;
                for (let count = 0; count < places.length; count++) {
                    place = stepDropPlace(map, dragged, place, direction);
                    assert.deepEqual(dropTargetForPlace(map, dragged, place), {kind: 'unchanged'}, label);
                }
            }
        }
    }
});

test('keyboard press rejects invalid input like a single step', () => {
    const map = layout();
    const place = stackPlace(0, 0);
    assert.throws(() => nextDropPlace(map, 'x', place, 'up'), RangeError);
    assert.throws(() => nextDropPlace(map, 'a0', place, 'diagonal'), RangeError);
    assert.throws(() => nextDropPlace(map, 'a0', null, 'up'), TypeError);
    for (const bad of [stackPlace(3, 0), stackPlace(1, 3), {kind: 'gap', gapIndex: 4}, {kind: 'other'},
        {kind: 'gap', gapIndex: 1, level: -1}])
        assert.throws(() => nextDropPlace(map, 'a0', bad, 'up'), RangeError, JSON.stringify(bad));
    for (const bad of [stackPlace(0.5, 0), {kind: 'gap', gapIndex: 1.5}, {kind: 'gap', gapIndex: 1, level: 'x'}])
        assert.throws(() => nextDropPlace(map, 'a0', bad, 'left'), TypeError, JSON.stringify(bad));
});

test('edge scrolling is proportional to the depth into the band', () => {
    const viewport = {width: 400, height: 300};
    const step = (x, y) => edgeScrollStep(viewport, {x, y}, 40, 20);
    assert.deepEqual(step(200, 150), {x: 0, y: 0});
    assert.deepEqual(step(40, 260), {x: 0, y: 0});
    assert.deepEqual(step(200, 20), {x: 0, y: -10});
    assert.deepEqual(step(200, 0), {x: 0, y: -20});
    assert.deepEqual(step(200, 280), {x: 0, y: 10});
    assert.deepEqual(step(20, 150), {x: -10, y: 0});
    assert.deepEqual(step(380, 150), {x: 10, y: 0});
    assert.deepEqual(step(400, 300), {x: 20, y: 20});
    assert.deepEqual(step(10, 290), {x: -15, y: 15});
    // Up to one band outside the viewport counts as full depth, never more than maxStep.
    assert.deepEqual(step(-40, 150), {x: -20, y: 0});
    assert.deepEqual(step(-10, -10), {x: -20, y: -20});
    assert.deepEqual(step(440, 340), {x: 20, y: 20});
    // Farther out on either axis the map stops scrolling.
    assert.deepEqual(step(-41, 150), {x: 0, y: 0});
    assert.deepEqual(step(-500, 150), {x: 0, y: 0});
    assert.deepEqual(step(900, 999), {x: 0, y: 0});
    assert.deepEqual(step(20, 341), {x: 0, y: 0});
    assert.deepEqual(step(200, -41), {x: 0, y: 0});
    assert.deepEqual(edgeScrollStep(viewport, {x: 0, y: 150}, 40, 0), {x: 0, y: 0});
    // A band wider than half the viewport is limited so the centre stays still.
    assert.deepEqual(edgeScrollStep({width: 100, height: 100}, {x: 50, y: 50}, 500, 10), {x: 0, y: 0});
});

test('edge scrolling outside the viewport uses the full band, also when it is limited inside', () => {
    // The band is limited to 50 inside a 100x100 viewport, but reaches 80 outside.
    assert.deepEqual(edgeScrollStep({width: 100, height: 100}, {x: -80, y: 50}, 80, 10), {x: -10, y: 0});
    assert.deepEqual(edgeScrollStep({width: 100, height: 100}, {x: -81, y: 50}, 80, 10), {x: 0, y: 0});
});

test('edge scrolling rejects invalid input', () => {
    const viewport = {width: 400, height: 300};
    const pointer = {x: 1, y: 1};
    assert.throws(() => edgeScrollStep(null, pointer, 40, 20), TypeError);
    assert.throws(() => edgeScrollStep({width: -1, height: 5}, pointer, 40, 20), RangeError);
    assert.throws(() => edgeScrollStep(viewport, null, 40, 20), TypeError);
    assert.throws(() => edgeScrollStep(viewport, {x: NaN, y: 0}, 40, 20), TypeError);
    assert.throws(() => edgeScrollStep(viewport, pointer, 0, 20), RangeError);
    assert.throws(() => edgeScrollStep(viewport, pointer, -5, 20), RangeError);
    assert.throws(() => edgeScrollStep(viewport, pointer, '40', 20), TypeError);
    assert.throws(() => edgeScrollStep(viewport, pointer, 40, -1), RangeError);
    assert.throws(() => edgeScrollStep(viewport, pointer, 40, Infinity), TypeError);
});

test('revealing an insertion mark moves the view as little as possible', () => {
    const map = layout();
    const viewport = {width: 200, height: 150};
    const floor = {x: 0, y: 180};
    // Visible: nothing moves.
    assert.deepEqual(revealRect(map, viewport, floor, {x: 30, y: 298, width: 100, height: 4}), floor);
    // Above or right of the view: just far enough.
    assert.deepEqual(revealRect(map, viewport, floor, {x: 30, y: 100, width: 100, height: 4}), {x: 0, y: 100});
    assert.deepEqual(revealRect(map, viewport, floor, {x: 268, y: 200, width: 4, height: 4}), {x: 72, y: 180});
    // A rect that fits behaves like revealTile.
    const a3 = tile(map, 'a3');
    assert.deepEqual(revealRect(map, viewport, floor, a3), revealTile(map, viewport, floor, 'a3'));
    // A tall new-stack mark keeps the current height while the view lies within it ...
    const tall = markerRect(resolveDrop(map, 'c0', {x: 140, y: 200}).marker, 4);
    assert.deepEqual(revealRect(map, viewport, {x: 150, y: 100}, tall), {x: 138, y: 100});
    // ... and moves only to its nearest end otherwise.
    assert.deepEqual(revealRect(map, viewport, floor, tall), {x: 0, y: 150});
    // The result stays within the scroll limits.
    assert.deepEqual(revealRect(map, viewport, floor, {x: 390, y: 400, width: 10, height: 10}), {x: 200, y: 180});
});

test('insertion marks get a visible thickness centred on the line', () => {
    const map = layout();
    assert.deepEqual(markerRect({x: 30, y: 300, width: 100, height: 0}, 4), {x: 30, y: 298, width: 100, height: 4});
    assert.deepEqual(markerRect({x: 140, y: 30, width: 0, height: 270}, 6), {x: 137, y: 30, width: 6, height: 270});
    assert.deepEqual(markerRect(resolveDrop(map, 'c0', {x: 140, y: 200}).marker, 4), {x: 138, y: 30, width: 4, height: 270});
    assert.deepEqual(markerRect({x: 1, y: 2, width: 3, height: 4}, 4), {x: 1, y: 2, width: 3, height: 4});
});

test('marks and revealed rects reject invalid input', () => {
    const map = layout();
    const viewport = {width: 200, height: 150};
    const rect = {x: 0, y: 0, width: 10, height: 0};
    assert.throws(() => markerRect(null, 4), TypeError);
    assert.throws(() => markerRect({...rect, width: -1}, 4), RangeError);
    assert.throws(() => markerRect({...rect, x: NaN}, 4), TypeError);
    assert.throws(() => markerRect(rect, 0), RangeError);
    assert.throws(() => markerRect(rect, '4'), TypeError);
    assert.throws(() => revealRect(map, viewport, {x: 0, y: 0}, null), TypeError);
    assert.throws(() => revealRect(map, viewport, {x: 0, y: 0}, {...rect, height: -2}), RangeError);
    assert.throws(() => revealRect(map, null, {x: 0, y: 0}, rect), TypeError);
});


test('gap markers follow adjacent stacks, not a remote tall stack', () => {
    const map = layout([...COLUMNS, {id: 'D', workspaceIds: ['d0']}]);
    const expected = {x: 380, y: 240, width: 0, height: 60};
    assert.deepEqual(dropTargetForPlace(map, 'a3', {kind: 'gap', gapIndex: 3}).marker, expected);
    assert.deepEqual(resolveDrop(map, 'a3', {x: 380, y: 40}).marker, expected);
    const empty = layout([{id: 'A', workspaceIds: ['a0', 'a1']},
        {id: 'E', workspaceIds: []}, {id: 'F', workspaceIds: []}]);
    assert.equal(dropTargetForPlace(empty, 'a1', {kind: 'gap', gapIndex: 2}).marker.height, 60);
});
