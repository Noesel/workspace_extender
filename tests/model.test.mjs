import test from 'node:test';
import assert from 'node:assert/strict';
import {adopt, locate, insertColumn, insertWorkspace, moveColumn, reserveColumn,
  confirmActive, lastPosition, navigationTarget, orderedWorkspaces, validate} from '../.m2-build/workspace/model.js';
const fixture = () => insertColumn(insertColumn(adopt('a',['a1','a2','a3','a4'],'a3',true),1,'b',['b1','b2'],false),2,'c',['c1'],false);
const first = c => c.workspaces[0]; // Test policy only, not a product default.
const remembered = lastPosition(first);
const lengths = s => s.columns.map(c => c.workspaces.length);
test('adopt retains order, active identity and explicit reservation', () => {
  const s = adopt('x',['w2','w1'],'w1',false);
  assert.deepEqual(orderedWorkspaces(s), ['w2','w1']);
  assert.equal(s.columns[0].lastActive,'w1'); assert.equal(s.columns[0].reserved,false);
});
test('adopt rejects empty input, duplicate identities and missing active', () => {
  assert.throws(() => adopt('x',[],'w',false));
  assert.throws(() => adopt('x',['w','w'],'w',false));
  assert.throws(() => adopt('x',['w'],'z',false));
  assert.throws(() => adopt('x',['w'],'w'));
  assert.throws(() => adopt(' ',['w'],'w',false));
});
test('independent 4/2/1 columns; prepend, insert, append', () => {
  const s = fixture();
  let next = insertWorkspace(s,'b',0,'b0');
  next = insertWorkspace(next,'b',2,'bx');
  next = insertWorkspace(next,'b',4,'b3');
  assert.deepEqual(lengths(s),[4,2,1]); assert.deepEqual(lengths(next),[4,5,1]);
  assert.deepEqual(next.columns[1].workspaces,['b0','b1','bx','b2','b3']);
  assert.deepEqual(next.columns[0],s.columns[0]); assert.deepEqual(next.columns[2],s.columns[2]);
});
test('insert column at beginning, middle and end', () => {
  let s = fixture(); s = insertColumn(s,0,'d',['d1'],false);
  s = insertColumn(s,2,'e',['e1'],true); s = insertColumn(s,5,'f',['f1'],false);
  assert.deepEqual(s.columns.map(c=>c.id),['d','a','e','b','c','f']); assert.equal(s.active,'a3');
});
test('reorder whole columns, preserving all IDs, reservation, remembered and active', () => {
  const s = confirmActive(fixture(),'b2');
  const next = moveColumn(s,'b',0);
  assert.deepEqual(next.columns,[s.columns[1],s.columns[0],s.columns[2]]);
  assert.deepEqual(locate(next,'b2'),{column:0,row:1}); assert.equal(next.active,'b2');
  assert.deepEqual([...orderedWorkspaces(next)].sort(),[...orderedWorkspaces(s)].sort());
  assert.equal(moveColumn(next,'b',0),next);
  assert.deepEqual(moveColumn(next,'b',2).columns.map(c=>c.id),['a','c','b']);
});
test('invalid indices and unknown columns are rejected atomically', () => {
  const s = fixture(), before = JSON.stringify(s);
  for (const i of [-1,1.5,NaN,Infinity,4]) assert.throws(()=>insertColumn(s,i,'d',['d1'],false));
  assert.throws(()=>insertWorkspace(s,'b',3,'new'));
  assert.throws(()=>insertWorkspace(s,'missing',0,'new'));
  assert.throws(()=>moveColumn(s,'a',3)); assert.throws(()=>moveColumn(s,'missing',0));
  assert.equal(JSON.stringify(s),before);
});
test('duplicates and empty new columns rejected globally', () => {
  const s = fixture(); assert.throws(()=>insertColumn(s,0,'a',['new'],false));
  assert.throws(()=>insertColumn(s,0,'new',['a1'],false));
  assert.throws(()=>insertColumn(s,0,'new',[],false));
  assert.throws(()=>insertWorkspace(s,'b',0,'a1'));
  assert.throws(()=>insertWorkspace(s,'b',0,''));
});
test('reservation is independent per column', () => {
  const s=fixture(), next=reserveColumn(s,'b',true);
  assert.deepEqual(next.columns.map(c=>c.reserved),[true,true,false]);
  assert.deepEqual(s.columns.map(c=>c.reserved),[true,false,false]);
  assert.equal(reserveColumn(next,'a',false).columns[0].reserved,false);
});
test('active position confirmed by explicit operation; insertion preserves it', () => {
  const s=fixture(), next=confirmActive(s,'b2');
  assert.equal(next.active,'b2'); assert.equal(next.columns[0].lastActive,'a3');
  const inserted=insertWorkspace(next,'b',0,'new');
  assert.deepEqual(locate(inserted,'b2'),{column:1,row:2}); assert.equal(inserted.active,'b2');
  assert.throws(()=>confirmActive(s,'missing'));
});
test('vertical navigation stop and cycle on uneven lengths', () => {
  const s=confirmActive(fixture(),'b2');
  assert.equal(navigationTarget(s,'down','stop',remembered),'b2');
  assert.equal(navigationTarget(s,'down','cycle',remembered),'b1');
  assert.equal(navigationTarget(s,'up','stop',remembered),'b1');
  const c=confirmActive(s,'c1'); assert.equal(navigationTarget(c,'up','cycle',remembered),'c1');
});
test('horizontal navigation remembers last confirmed position, without mutation', () => {
  const s=confirmActive(fixture(),'b2');
  assert.equal(navigationTarget(s,'left','stop',remembered),'a3');
  assert.equal(navigationTarget(s,'right','stop',remembered),'c1');
  assert.equal(s.active,'b2'); assert.equal(s.columns[2].lastActive,null);
  const a=confirmActive(s,'a1');
  assert.equal(navigationTarget(a,'right','stop',remembered),'b2');
  assert.equal(navigationTarget(a,'left','stop',remembered),'a1');
  assert.equal(navigationTarget(a,'left','cycle',remembered),'c1');
});
test('unvisited target policy must return an identity belonging to target', () => {
  const s=fixture(); assert.equal(navigationTarget(s,'right','stop',lastPosition(c=>c.workspaces.at(-1))),'b2');
  assert.throws(()=>navigationTarget(s,'right','stop',()=>s.active));
  assert.throws(()=>navigationTarget(s,'right','invalid',first));
  assert.throws(()=>navigationTarget(s,'diagonal','stop',first));
});
test('snapshots defensively copy and freeze', () => {
  const input=['w1','w2']; const s=adopt('a',input,'w1',true); input.push('w3');
  assert.deepEqual(s.columns[0].workspaces,['w1','w2']);
  assert.throws(()=>s.columns[0].workspaces.push('w4')); assert.throws(()=>{s.active='w2';});
});
test('validate rejects invalid remembered/active positions', () => {
  const s=fixture(); assert.throws(()=>validate({...s,active:'b2'}));
  assert.throws(()=>validate({...s,columns:[{...s.columns[0],lastActive:'b1'},...s.columns.slice(1)]}));
});
test('all permutations of unequal columns preserve identities and confirmed active', () => {
  const permutations = [['a','b','c'],['a','c','b'],['b','a','c'],['b','c','a'],['c','a','b'],['c','b','a']];
  const original=confirmActive(fixture(),'b2');
  for(const order of permutations){
    let s=original; order.forEach((id,i)=>{s=moveColumn(s,id,i);});
    assert.deepEqual(s.columns.map(c=>c.id),order); assert.equal(s.active,'b2');
    for(const c of s.columns) assert.deepEqual(c,original.columns.find(x=>x.id===c.id));
    validate(s);
  }
});
