/** Pure logical workspace model; no GNOME, filesystem, or Node dependencies. */
export type WorkspaceId = string;
export type ColumnId = string;
export type EdgeBehavior = 'stop' | 'cycle';
export type Direction = 'left' | 'right' | 'up' | 'down';
export interface Column {
  readonly id: ColumnId;
  readonly reserved: boolean;
  readonly workspaces: readonly WorkspaceId[];
  readonly lastActive: WorkspaceId | null;
}
export interface WorkspaceState {
  readonly columns: readonly Column[];
  readonly active: WorkspaceId;
}
export interface Position { readonly column: number; readonly row: number }
/** A policy for other horizontal modes can be provided once their contracts are known. */
export type HorizontalTarget = (target: Column, sourceRow: number) => WorkspaceId;

function requireId(id: string): void {
  if (typeof id !== 'string' || id.trim().length === 0) throw new Error('Empty identity');
}
function requireIndex(index: number, max: number): void {
  if (!Number.isInteger(index) || index < 0 || index > max) throw new RangeError('Invalid index');
}
function copyColumn(c: Column): Column {
  return Object.freeze({ ...c, workspaces: Object.freeze([...c.workspaces]) });
}
/** Invariants: unique identities within each namespace; non-empty columns;
 * confirmed active workspace exists; remembered identities belong to their columns. */
export function validate(state: WorkspaceState): void {
  if (state.columns.length === 0) throw new Error('No columns');
  const columns = new Set<ColumnId>();
  const workspaces = new Set<WorkspaceId>();
  for (const c of state.columns) {
    requireId(c.id);
    if (columns.has(c.id)) throw new Error('Duplicate column identity');
    columns.add(c.id);
    if (typeof c.reserved !== 'boolean') throw new Error('Explicit reservation required');
    if (!c.workspaces.length) throw new Error('Empty column');
    for (const id of c.workspaces) {
      requireId(id);
      if (workspaces.has(id)) throw new Error('Duplicate workspace identity');
      workspaces.add(id);
    }
    if (c.lastActive !== null && !c.workspaces.includes(c.lastActive)) throw new Error('Invalid remembered workspace');
  }
  requireId(state.active);
  if (!workspaces.has(state.active)) throw new Error('Active workspace not found');
  const activeColumn = state.columns.find(c => c.workspaces.includes(state.active));
  if (activeColumn?.lastActive !== state.active) throw new Error('Active position not remembered');
}
function snapshot(columns: readonly Column[], active: WorkspaceId): WorkspaceState {
  const state = Object.freeze({ columns: Object.freeze(columns.map(copyColumn)), active });
  validate(state);
  return state;
}
/** Initial adoption keeps native order. Identity allocation and reservation belong to caller. */
export function adopt(columnId: ColumnId, workspaces: readonly WorkspaceId[], active: WorkspaceId, reserved: boolean): WorkspaceState {
  return snapshot([{id: columnId, reserved, workspaces, lastActive: active}], active);
}
export function locate(state: WorkspaceState, workspace: WorkspaceId): Position {
  for (const [column, c] of state.columns.entries()) {
    const row = c.workspaces.indexOf(workspace);
    if (row !== -1) return {column, row};
  }
  throw new Error('Unknown workspace identity');
}
function columnIndex(state: WorkspaceState, id: ColumnId): number {
  const index = state.columns.findIndex(c => c.id === id);
  if (index === -1) throw new Error('Unknown column identity');
  return index;
}
function replaceColumn(state: WorkspaceState, index: number, replacement: Column): WorkspaceState {
  return snapshot(state.columns.map((c,i) => i === index ? replacement : c), state.active);
}
/** Insert a non-empty column at an explicit index; no implicit activation. */
export function insertColumn(state: WorkspaceState, index: number, id: ColumnId, workspaces: readonly WorkspaceId[], reserved: boolean): WorkspaceState {
  requireIndex(index, state.columns.length);
  const columns = [...state.columns];
  columns.splice(index, 0, {id, reserved, workspaces, lastActive: null});
  return snapshot(columns, state.active);
}
/** Index 0 also supports extending a column upwards. */
export function insertWorkspace(state: WorkspaceState, column: ColumnId, index: number, id: WorkspaceId): WorkspaceState {
  const i = columnIndex(state, column);
  const c = state.columns[i]!;
  requireIndex(index, c.workspaces.length);
  const workspaces = [...c.workspaces];
  workspaces.splice(index, 0, id);
  return replaceColumn(state, i, {...c, workspaces});
}
/** Destination is the final zero-based column index, not a pre-removal insertion index. */
export function moveColumn(state: WorkspaceState, column: ColumnId, destination: number): WorkspaceState {
  const from = columnIndex(state, column);
  requireIndex(destination, state.columns.length - 1);
  if (from === destination) return state;
  const columns = [...state.columns];
  const [moved] = columns.splice(from, 1);
  columns.splice(destination, 0, moved!);
  return snapshot(columns, state.active);
}
export function reserveColumn(state: WorkspaceState, column: ColumnId, reserved: boolean): WorkspaceState {
  const i = columnIndex(state, column);
  return replaceColumn(state, i, {...state.columns[i]!, reserved});
}
/** Call only after the native adapter confirms activation. Navigation intent alone does not change state. */
export function confirmActive(state: WorkspaceState, workspace: WorkspaceId): WorkspaceState {
  const {column} = locate(state, workspace);
  return snapshot(state.columns.map((c,i) => i === column ? {...c, lastActive: workspace} : c), workspace);
}
function step(index: number, delta: number, count: number, edge: EdgeBehavior): number {
  if (edge !== 'stop' && edge !== 'cycle') throw new Error('Invalid edge behavior');
  const next = index + delta;
  return edge === 'cycle' ? (next + count) % count : Math.min(count - 1, Math.max(0, next));
}
/** Resolve an intent, without changing state. For a never-visited destination the
 * caller must explicitly provide a fallback; no unspecified product default is invented. */
export function lastPosition(fallback: HorizontalTarget): HorizontalTarget {
  return (target, sourceRow) => target.lastActive ?? fallback(target, sourceRow);
}
export function navigationTarget(state: WorkspaceState, direction: Direction, edge: EdgeBehavior, horizontalTarget: HorizontalTarget): WorkspaceId {
  const p = locate(state, state.active);
  const c = state.columns[p.column]!;
  if (direction === 'up' || direction === 'down') {
    return c.workspaces[step(p.row, direction === 'up' ? -1 : 1, c.workspaces.length, edge)]!;
  }
  if (direction !== 'left' && direction !== 'right') throw new Error('Invalid direction');
  const i = step(p.column, direction === 'left' ? -1 : 1, state.columns.length, edge);
  if (i === p.column) return state.active;
  const target = state.columns[i]!;
  const id = horizontalTarget(target, p.row);
  if (!target.workspaces.includes(id)) throw new Error('Invalid horizontal target');
  return id;
}
/** Logical flattening only; not a claim about native GNOME index synchronization. */
export function orderedWorkspaces(state: WorkspaceState): readonly WorkspaceId[] {
  return Object.freeze(state.columns.flatMap(c => c.workspaces));
}
