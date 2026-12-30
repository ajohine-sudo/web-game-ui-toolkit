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


const {createInventory,createResource,renderResource,createHotbar,attachHotbarKeys}=require("./toolkit.js");
test("inventory fills stacks, reports overflow, and does not expose internal slots",()=>{
 const inv=createInventory({size:2,stackLimit:5});
 assert.deepEqual(inv.add("potion",12),{added:10,remaining:2});
 const s=inv.snapshot();s[0].quantity=50;assert.equal(inv.snapshot()[0].quantity,5);
 assert.equal(inv.remove(0,3),3);
 assert.equal(inv.move(1,0),true);assert.deepEqual(inv.snapshot(),[{id:"potion",quantity:5},{id:"potion",quantity:2}]);
 assert.equal(inv.remove(1,99),2);assert.equal(inv.snapshot()[1],null);
 assert.throws(()=>inv.add("potion",0));assert.throws(()=>inv.move(-1,0));
});
test("inventory moves, swaps, and never loses items when full",()=>{
 const inv=createInventory({size:3,stackLimit:3});inv.add("a",2);inv.add("b",1);
 assert.equal(inv.move(0,2),true);assert.deepEqual(inv.snapshot(),[null,{id:"b",quantity:1},{id:"a",quantity:2}]);
 inv.move(1,2);assert.deepEqual(inv.snapshot(),[null,{id:"a",quantity:2},{id:"b",quantity:1}]);
 inv.add("c",3);assert.deepEqual(inv.add("a",10),{added:1,remaining:9});
 assert.equal(inv.move(1,1),false);assert.equal(inv.move(1,2),true);
 assert.equal(inv.snapshot().reduce((n,s)=>n+(s?.quantity||0),0),7);
});
test("resource clamps bounds, changes max, and renders native meter",()=>{
 const r=createResource({max:50,value:20});assert.deepEqual(r.adjust(100),{value:50,max:50,ratio:1});
 assert.equal(r.adjust(-70).value,0);r.set(40);assert.deepEqual(r.setMax(25),{value:25,max:25,ratio:1});
 const meter={},label={};renderResource(r,meter,label);assert.deepEqual(meter,{max:25,value:25});assert.equal(label.textContent,"25 / 25");
 assert.throws(()=>r.setMax(0));assert.throws(()=>r.adjust(NaN));
});
test("hotbar independent cooldowns and blocked casts",()=>{
 let time=0,mp=8;const hotbar=createHotbar({size:3,now:()=>time});
 hotbar.assign(0,{id:"hit",cooldownMs:1000,cast:()=>{if(mp<5)return false;mp-=5;}});
 hotbar.assign(1,{id:"free",cooldownMs:200,cast:()=>true});
 assert.deepEqual(hotbar.use(2),{ok:false,reason:"empty"});
 assert.deepEqual(hotbar.use(0),{ok:true});assert.equal(mp,3);
 assert.equal(hotbar.use(0).reason,"cooldown");assert.equal(hotbar.use(1).ok,true);
 time=1001;assert.equal(hotbar.use(0).reason,"blocked");assert.equal(hotbar.snapshot()[0].active,false);
 mp=10;assert.equal(hotbar.use(0).ok,true);hotbar.assign(0,{id:"hit",cooldownMs:1000,cast:()=>true});
 assert.equal(hotbar.use(0).reason,"cooldown");hotbar.assign(0,null);assert.equal(hotbar.snapshot()[0],null);
});
test("hotbar keyboard listener ignores text entry and is removable",()=>{
 let fn,uses=[],prevented=0;
 const target={addEventListener:(name,f)=>{assert.equal(name,"keydown");fn=f;},removeEventListener:(name,f)=>{assert.equal(f,fn);fn=null;}};
 const hotbar=createHotbar({size:2});hotbar.assign(0,{id:"test",cast:()=>{uses.push(1);}});
 const detach=attachHotbarKeys(target,hotbar);
 fn({key:"1",target:{tagName:"INPUT"},preventDefault:()=>prevented++});
 fn({key:"1",repeat:true,preventDefault:()=>prevented++});
 fn({key:"9",preventDefault:()=>prevented++});
 fn({key:"1",target:{tagName:"DIV"},preventDefault:()=>prevented++});
 assert.deepEqual(uses,[1]);assert.equal(prevented,1);detach();assert.equal(fn,null);
});
