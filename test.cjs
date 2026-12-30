const test = require("node:test");
const assert = require("node:assert/strict");
const {constrainPosition,createFrameQueue,createCooldown}=require("./toolkit.js");
test("panel limits and oversized panel",()=>{
assert.deepEqual(constrainPosition(-5,500,100,80,300,200),{x:0,y:120});
assert.deepEqual(constrainPosition(10,20,500,500,300,200),{x:0,y:0});
assert.throws(()=>constrainPosition(0,NaN,1,1,10,10));
});
test("cooldown starts, progresses, expires, clears",()=>{
let clock=0; const c=createCooldown({now:()=>clock}); c.start(1000);clock=250;
assert.deepEqual(c.state(),{remainingMs:750,progress:.25,active:true});
clock=1500;assert.deepEqual(c.state(),{remainingMs:0,progress:1,active:false});
c.start(100);c.clear();assert.equal(c.state().active,false);
assert.throws(()=>c.start(-1));
});
test("frame queue spans frames and preserves FIFO order",async()=>{
let clock=0,id=0;const frames=new Map(),actual=[];
const q=createFrameQueue({budgetMs:2,now:()=>clock,schedule:fn=>{frames.set(++id,fn);return id;},cancel:key=>frames.delete(key)});
const work=[1,2,3,4,5].map(n=>q.enqueue(()=>{actual.push(n);clock++;return n*2;}));
const step=()=>{const [key,fn]=frames.entries().next().value;frames.delete(key);fn();};
step();assert.deepEqual(actual,[1,2]);step();assert.deepEqual(actual,[1,2,3,4]);step();
assert.deepEqual(await Promise.all(work),[2,4,6,8,10]);assert.equal(q.pending(),0);
});
test("individual errors do not stop queue and dispose rejects pending",async()=>{
let callback;const q=createFrameQueue({now:()=>0,schedule:fn=>{callback=fn;return 1;},cancel:()=>{}});
const bad=q.enqueue(()=>{throw new Error("test")});const good=q.enqueue(()=>42);
const rejection=assert.rejects(bad,/test/);callback();await rejection;assert.equal(await good,42);
const later=q.enqueue(()=>9);const done=assert.rejects(later,/disposed/);q.dispose();await done;
await assert.rejects(q.enqueue(()=>1),/closed/);
});

