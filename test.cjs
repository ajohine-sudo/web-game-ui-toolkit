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

const {attachDraggable,createInventorySelection}=require("./toolkit.js");

test("touch selection ignores empty sources, moves and cancels",()=>{
 const inv=createInventory({size:4,stackLimit:5}); inv.add("potion",3); inv.add("gem",1);
 const s=createInventorySelection(inv);
 assert.deepEqual(s.choose(3),{status:"empty",selected:null});
 assert.deepEqual(s.choose(0),{status:"selected",selected:0});
 assert.deepEqual(s.choose(0),{status:"cleared",selected:null});
 s.choose(0);assert.deepEqual(s.choose(2),{status:"moved",selected:null,from:0,to:2});
 assert.deepEqual(inv.snapshot(),[null,{id:"gem",quantity:1},{id:"potion",quantity:3},null]);
 s.choose(2);s.choose(1);assert.deepEqual(inv.snapshot(),[null,{id:"potion",quantity:3},{id:"gem",quantity:1},null]);
 s.choose(1);inv.remove(1,3);assert.equal(s.selected(),null);
 assert.throws(()=>s.choose(-1));s.choose(2);s.clear();assert.equal(s.selected(),null);
});
test("full destination retains selection; partial merge conserves items",()=>{
 const inv=createInventory({size:3,stackLimit:5}); inv.add("potion",8);
 const s=createInventorySelection(inv); s.choose(1);
 assert.deepEqual(s.choose(0),{status:"blocked",selected:1});
 inv.remove(0,2);assert.equal(s.choose(0).status,"moved");
 assert.deepEqual(inv.snapshot(),[{id:"potion",quantity:5},{id:"potion",quantity:1},null]);
 assert.equal(s.selected(),null);
});
test("touch drag ignores other fingers, cancels, clamps, restores style and keyboard",()=>{
 const listeners=new Map();let captured=null;
 const panel={offsetLeft:10,offsetTop:15,offsetWidth:70,offsetHeight:40,style:{}};
 const handle={style:{touchAction:"pan-y"},addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),
   setPointerCapture:id=>{captured=id;},hasPointerCapture:id=>captured===id,releasePointerCapture:()=>{captured=null;}};
 const container={clientWidth:200,clientHeight:100,offsetWidth:200,offsetHeight:100,getBoundingClientRect:()=>({width:200,height:100})};
 assert.throws(()=>attachDraggable(panel,handle,container,{step:0}));
 const d=attachDraggable(panel,handle,container);assert.equal(handle.style.touchAction,"none");
 const event=(id,x,y,primary=true)=>({pointerId:id,pointerType:"touch",button:0,clientX:x,clientY:y,isPrimary:primary,cancelable:true,preventDefault(){}});
 listeners.get("pointerdown")(event(1,0,0));assert.equal(captured,1);
 listeners.get("pointerdown")(event(2,0,0,false));listeners.get("pointermove")(event(2,50,50,false));assert.deepEqual(d.position(),{x:10,y:15});
 listeners.get("pointermove")(event(1,500,500));assert.deepEqual(d.position(),{x:130,y:60});
 listeners.get("pointercancel")(event(1,0,0));assert.equal(captured,null);
 listeners.get("pointermove")(event(1,-500,-500));assert.deepEqual(d.position(),{x:130,y:60});
 listeners.get("keydown")({key:"ArrowLeft",preventDefault(){}});assert.deepEqual(d.position(),{x:118,y:60});
 d.destroy();assert.equal(handle.style.touchAction,"pan-y");assert.equal(listeners.size,0);
});
test("drag capture failure does not lock future gestures",()=>{
 const listeners=new Map();let captured=null,fail=true;
 const panel={offsetLeft:0,offsetTop:0,offsetWidth:10,offsetHeight:10,style:{}};
 const handle={style:{touchAction:""},addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),
   setPointerCapture:id=>{if(fail)throw Error("lost");captured=id;},hasPointerCapture:id=>captured===id,releasePointerCapture:()=>captured=null};
 const container={clientWidth:100,clientHeight:100,offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})};
 const d=attachDraggable(panel,handle,container);
 const e={pointerId:1,button:0,clientX:10,clientY:10,preventDefault(){}};
 listeners.get("pointerdown")(e);fail=false;listeners.get("pointerdown")(e);
 listeners.get("pointermove")({...e,clientX:30,clientY:40});assert.deepEqual(d.position(),{x:20,y:30});
 d.destroy();assert.equal(captured,null);
});
const {combineStats,createEquipment,createStatusEffects}=require("./toolkit.js");
test("equipment adds modifiers, replaces gear, and copies snapshots",()=>{
 const e=createEquipment({slots:["weapon","armor"],baseStats:{attack:10,defense:2,maxHp:100}});
 const sword={id:"sword",slot:"weapon",stats:{attack:8}};
 assert.equal(e.equip(sword),null);sword.stats.attack=999;
 e.equip({id:"armor",slot:"armor",stats:{defense:4,maxHp:20}});
 assert.deepEqual(e.stats(),{attack:18,defense:6,maxHp:120});
 e.snapshot().weapon.stats.attack=0;assert.equal(e.stats().attack,18);
 assert.equal(e.equip({id:"axe",slot:"weapon",stats:{attack:12}}).id,"sword");
 assert.equal(e.unequip("armor").id,"armor");assert.deepEqual(e.stats(),{attack:22,defense:2,maxHp:100});
 assert.throws(()=>e.equip({id:"x",slot:"ring"}));assert.throws(()=>e.equip({id:"bad",slot:"weapon",stats:{attack:NaN}}));
 assert.equal(e.snapshot().weapon.id,"axe");
});
test("transactional bag exchange fails without changing any slots",()=>{
 const bag=createInventory({size:2,stackLimit:2});bag.add("axe",2);bag.add("potion",2);
 const before=bag.snapshot();assert.equal(bag.exchangeOne(0,"sword"),false);assert.deepEqual(bag.snapshot(),before);
 assert.equal(bag.exchangeOne(0,"axe"),true);assert.deepEqual(bag.snapshot(),before);
 bag.remove(0);assert.equal(bag.exchangeOne(0,"sword"),true);
 assert.deepEqual(bag.snapshot(),[{id:"sword",quantity:1},{id:"potion",quantity:2}]);
});
test("gear transfers and swaps conserve items, including full bag",()=>{
 const bag=createInventory({size:2,stackLimit:2}),e=createEquipment({slots:["weapon"]});
 const catalog={sword:{id:"sword",slot:"weapon",stats:{attack:8}},axe:{id:"axe",slot:"weapon",stats:{attack:12}}};
 bag.add("sword");bag.add("potion",2);
 assert.equal(e.equipFromInventory(bag,0,id=>catalog[id]).ok,true);assert.equal(bag.snapshot()[0],null);
 assert.equal(e.equipFromInventory(bag,1,id=>catalog[id]).reason,"not-equipment");
 bag.add("axe",2);const before=bag.snapshot();
 assert.deepEqual(e.equipFromInventory(bag,0,id=>catalog[id]),{ok:false,reason:"inventory-full"});assert.deepEqual(bag.snapshot(),before);
 assert.equal(e.snapshot().weapon.id,"sword");assert.equal(e.unequipToInventory("weapon",bag).reason,"inventory-full");
 bag.remove(0);assert.equal(e.equipFromInventory(bag,0,id=>catalog[id]).ok,true);
 assert.equal(bag.snapshot()[0].id,"sword");assert.equal(e.snapshot().weapon.id,"axe");
 bag.remove(1,2);assert.equal(e.unequipToInventory("weapon",bag).ok,true);assert.equal(e.snapshot().weapon,null);
 assert.equal(bag.snapshot().find(s=>s?.id==="axe").quantity,1);
});
test("timed effects stack, refresh and expire exactly",()=>{
 let time=0;const e=createStatusEffects({now:()=>time});
 e.apply({id:"shield",durationMs:1000,stats:{defense:5}});
 e.apply({id:"weakness",durationMs:500,stats:{defense:-2,attack:-1}});
 assert.deepEqual(e.stats(),{defense:3,attack:-1});
 e.snapshot()[0].stats.defense=500;assert.equal(e.stats().defense,3);
 time=500;assert.deepEqual(e.stats(),{defense:5});
 e.apply({id:"shield",durationMs:1000,stats:{defense:7}});assert.equal(e.snapshot().length,1);
 time=1499;assert.equal(e.snapshot()[0].remainingMs,1);time=1500;assert.deepEqual(e.stats(),{});
 assert.throws(()=>e.apply({id:"x",durationMs:0}));assert.throws(()=>e.apply({id:"x",durationMs:100,stats:{defense:Infinity}}));
 e.apply({id:"x",durationMs:10});assert.equal(e.remove("x"),true);e.apply({id:"y",durationMs:20});e.clear();assert.deepEqual(e.snapshot(),[]);
});
test("combine stats leaves inputs unchanged",()=>{
 const base={attack:10,defense:0};assert.deepEqual(combineStats(base,{attack:2},{defense:6}),{attack:12,defense:6});
 assert.deepEqual(base,{attack:10,defense:0});assert.throws(()=>combineStats({a:"1"}));
});
