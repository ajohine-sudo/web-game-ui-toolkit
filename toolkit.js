/* Standalone browser UI utilities. No runtime dependencies. */
(function (host) {
  "use strict";
  const finite = (n, label) => {
    if (!Number.isFinite(n)) throw new TypeError(label + " must be finite");
    return n;
  };
  const clamp = (n, low, high) => Math.min(Math.max(n, low), Math.max(low, high));

  // Keep an entire small panel inside its container; anchor oversized panels.
  function constrainPosition(x, y, panelWidth, panelHeight, areaWidth, areaHeight) {
    [x,y,panelWidth,panelHeight,areaWidth,areaHeight].forEach(n => finite(n, "geometry"));
    if ([panelWidth,panelHeight,areaWidth,areaHeight].some(n => n < 0)) throw new RangeError("negative size");
    return { x: clamp(x, 0, areaWidth-panelWidth), y: clamp(y, 0, areaHeight-panelHeight) };
  }

  // A position:absolute panel within a position:relative container.
  // Pointer input and keyboard arrows share the same bounded position model.
  function attachDraggable(panel, handle, container, { step = 12 } = {}) {
    finite(step,"step"); if (step <= 0) throw new RangeError("step must be positive");
    const previousTouchAction = handle.style.touchAction;
    // Only the dedicated drag handle opts out of browser scrolling.
    handle.style.touchAction = "none";
    let position = {x: panel.offsetLeft, y: panel.offsetTop};
    let active = null;
    function moveTo(x,y) {
      position = constrainPosition(x,y,panel.offsetWidth,panel.offsetHeight,container.clientWidth,container.clientHeight);
      panel.style.left = position.x + "px";
      panel.style.top = position.y + "px";
      return {...position};
    }
    function start(e) {
      if (active || e.isPrimary === false || e.button !== 0) return;
      moveTo(position.x,position.y);
      active = {id:e.pointerId, x:e.clientX, y:e.clientY, origin:{...position}};
      try { handle.setPointerCapture(e.pointerId); }
      catch (_) { active = null; return; }
      e.preventDefault();
    }
    function move(e) {
      if (!active || active.id !== e.pointerId) return;
      const box = container.getBoundingClientRect();
      const sx = box.width / container.offsetWidth || 1, sy = box.height / container.offsetHeight || 1;
      moveTo(active.origin.x+(e.clientX-active.x)/sx,active.origin.y+(e.clientY-active.y)/sy);
      if (e.cancelable) e.preventDefault();
    }
    function stop(e) {
      if (!active || active.id !== e.pointerId) return;
      active = null;
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    }
    function onKey(e) {
      const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if (active || !directions[e.key]) return;
      e.preventDefault();
      const [dx,dy]=directions[e.key];
      moveTo(position.x+dx*step,position.y+dy*step);
    }
    const events=[["pointerdown",start],["pointermove",move],["pointerup",stop],["pointercancel",stop],["lostpointercapture",stop],["keydown",onKey]];
    events.forEach(([name,fn]) => handle.addEventListener(name,fn));
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => moveTo(position.x,position.y)) : null;
    if (resize) {resize.observe(container); resize.observe(panel);}
    moveTo(position.x,position.y);
    return {moveTo, position:()=>({...position}), destroy() {
      if (active && handle.hasPointerCapture(active.id)) handle.releasePointerCapture(active.id);
      active=null; events.forEach(([name,fn])=>handle.removeEventListener(name,fn)); resize?.disconnect();
      handle.style.touchAction=previousTouchAction;
    }};
  }

  // Divide a FIFO queue of small synchronous tasks across animation frames.
  // An individual task must be short; JavaScript cannot interrupt it.
  function createFrameQueue({ budgetMs = 5, now = () => performance.now(),
    schedule = fn => requestAnimationFrame(fn), cancel = id => cancelAnimationFrame(id)} = {}) {
    finite(budgetMs,"budgetMs"); if (budgetMs <= 0) throw new RangeError("budgetMs must be positive");
    const jobs = [];
    let pending = null, closed = false;
    function ensureFrame() {
      if (!closed && jobs.length && pending === null) pending = schedule(run);
    }
    function run() {
      pending = null;
      const started = now();
      while (!closed && jobs.length) {
        const job = jobs.shift();
        try { job.resolve(job.work()); } catch (err) { job.reject(err); }
        if (now()-started >= budgetMs) break;
      }
      ensureFrame();
    }
    return {
      enqueue(work) {
        if (closed || typeof work !== "function") return Promise.reject(new TypeError("queue closed or invalid task"));
        const result = new Promise((resolve,reject)=>jobs.push({work,resolve,reject}));
        ensureFrame(); return result;
      },
      pending:()=>jobs.length,
      dispose() {
        closed = true;
        if (pending !== null) cancel(pending);
        pending = null;
        jobs.splice(0).forEach(job=>job.reject(new Error("queue disposed")));
      }
    };
  }

  // A pure cooldown timer. An injected monotonic clock makes it testable.
  function createCooldown({ now = () => performance.now() } = {}) {
    let started = 0, duration = 0;
    return {
      start(ms) { finite(ms,"duration"); if (ms < 0) throw new RangeError("duration must not be negative"); started = now(); duration = ms; },
      clear() { duration = 0; },
      state() {
        const elapsed = clamp(now()-started,0,duration);
        const remainingMs = duration-elapsed;
        return { remainingMs, progress: duration ? elapsed/duration : 1, active: remainingMs > 0 };
      }
    };
  }

  // A fixed number of inventory slots. Every operation returns an immutable snapshot.
  // Stacks share an id; the limit is global, and add returns the unplaced count.
  function createInventory({ size = 20, stackLimit = 99 } = {}) {
    const positiveInteger = (n, name) => {
      if (!Number.isSafeInteger(n) || n < 1) throw new RangeError(name + " must be a positive safe integer");
      return n;
    };
    positiveInteger(size, "size"); positiveInteger(stackLimit, "stackLimit");
    if (size > 1000) throw new RangeError("size exceeds 1000 slots");
    const slots = Array(size).fill(null);
    const checkIndex = i => {
      if (!Number.isInteger(i) || i < 0 || i >= size) throw new RangeError("invalid slot");
    };
    const clone = slot => slot ? {...slot} : null;
    return {
      snapshot: () => slots.map(clone),
      add(id, quantity = 1) {
        if (typeof id !== "string" || !id.trim()) throw new TypeError("item id is required");
        positiveInteger(quantity, "quantity");
        let left = quantity;
        for (let i = 0; i < size && left; i++) {
          if (slots[i]?.id !== id) continue;
          const n = Math.min(left, stackLimit - slots[i].quantity);
          slots[i].quantity += n; left -= n;
        }
        for (let i=0; i<size && left; i++) {
          if (slots[i]) continue;
          const n = Math.min(left,stackLimit);
          slots[i] = {id, quantity:n}; left -= n;
        }
        return {added:quantity-left, remaining:left};
      },
      move(from,to) {
        checkIndex(from); checkIndex(to);
        if (from === to || !slots[from]) return false;
        const a=slots[from], b=slots[to];
        if (b && a.id === b.id) {
          const n=Math.min(a.quantity, stackLimit-b.quantity);
          if (n === 0) return false;
          b.quantity+=n; a.quantity-=n;
          if (!a.quantity) slots[from]=null;
        } else {
          slots[from]=b; slots[to]=a;
        }
        return true;
      },
      // Atomically exchange one item, or consume it when replacementId is null.
      exchangeOne(index,replacementId=null) {
        checkIndex(index);
        if(replacementId!==null&&(typeof replacementId!=="string"||!replacementId.trim()))throw new TypeError("invalid replacement");
        if(!slots[index])return false;
        if(slots[index].id===replacementId)return true;
        const next=slots.map(clone);
        if(--next[index].quantity===0)next[index]=null;
        if(replacementId!==null){
          let target=next.findIndex(s=>s?.id===replacementId&&s.quantity<stackLimit);
          if(target<0)target=next.findIndex(s=>s===null);
          if(target<0)return false;
          if(next[target])next[target].quantity++;
          else next[target]={id:replacementId,quantity:1};
        }
        for(let i=0;i<size;i++)slots[i]=next[i];
        return true;
      },
      remove(index, quantity = 1) {
        checkIndex(index); positiveInteger(quantity,"quantity");
        const item=slots[index]; if (!item) return 0;
        const n=Math.min(item.quantity,quantity);
        item.quantity-=n; if (!item.quantity) slots[index]=null;
        return n;
      }
    };
  }

  // Tap/click an occupied slot, then tap another slot to move, merge or swap.
  // Empty slots cannot become a source. Selection survives failed moves.
  function createInventorySelection(inventory) {
    let selected=null;
    const current=()=>{
      if (selected!==null && !inventory.snapshot()[selected]) selected=null;
      return selected;
    };
    return {
      selected:current,
      clear(){selected=null;},
      choose(index){
        const slots=inventory.snapshot();
        if(!Number.isInteger(index)||index<0||index>=slots.length) throw new RangeError("invalid slot");
        current();
        if(selected===null){
          if(!slots[index]) return {status:"empty",selected:null};
          selected=index; return {status:"selected",selected};
        }
        if(selected===index){selected=null;return {status:"cleared",selected};}
        const from=selected;
        if(!inventory.move(from,index)) return {status:"blocked",selected};
        selected=null;return {status:"moved",selected,from,to:index};
      }
    };
  }

  // A bounded resource model for health, mana, stamina or experience.
  function createResource({ max = 100, value = max } = {}) {
    const validMax = n => { finite(n,"max"); if (n <= 0) throw new RangeError("max must be positive"); return n; };
    max=validMax(max); value=clamp(finite(value,"value"),0,max);
    const state=()=>({value,max,ratio:value/max});
    return {
      state,
      set(n) {value=clamp(finite(n,"value"),0,max);return state();},
      adjust(delta) {value=clamp(value+finite(delta,"delta"),0,max);return state();},
      setMax(n) {max=validMax(n);value=clamp(value,0,max);return state();}
    };
  }

  // Native progress + text, with accessible name supplied by the caller.
  function renderResource(resource, meter, label) {
    const {value,max,ratio}=resource.state();
    meter.max=max; meter.value=value;
    label.textContent=String(value)+" / "+String(max);
    return {value,max,ratio};
  }

  // Skill slots with shared injected time and independent cooldowns.
  // A cast callback returns false when the action cannot be applied.
  function createHotbar({ size = 6, now = () => performance.now() } = {}) {
    if (!Number.isInteger(size) || size < 1 || size > 9) throw new RangeError("size must be 1–9");
    const slots=Array(size).fill(null);
    const checkIndex=i=>{if(!Number.isInteger(i)||i<0||i>=size)throw new RangeError("invalid slot");};
    const get=i=>{const entry=slots[i];return entry ? {id:entry.id,cooldownMs:entry.cooldownMs,...entry.timer.state()} : null;};
    return {
      assign(index, skill) {
        checkIndex(index);
        if (skill === null) {slots[index]=null;return;}
        if (!skill || typeof skill.id!=="string" || !skill.id.trim() || typeof skill.cast!=="function") throw new TypeError("invalid skill");
        const cooldownMs=finite(skill.cooldownMs ?? 0,"cooldownMs");
        if (cooldownMs<0) throw new RangeError("negative cooldown");
        const timer=slots[index]?.id===skill.id ? slots[index].timer : createCooldown({now});
        slots[index]={id:skill.id,cooldownMs,cast:skill.cast,timer};
      },
      snapshot:()=>slots.map((_,i)=>get(i)),
      use(index) {
        checkIndex(index);
        const slot=slots[index]; if (!slot) return {ok:false,reason:"empty"};
        if (slot.timer.state().active) return {ok:false,reason:"cooldown"};
        if (slot.cast()===false) return {ok:false,reason:"blocked"};
        slot.timer.start(slot.cooldownMs); return {ok:true};
      }
    };
  }

  // Scoped optional keyboard mapping. Does not capture typing or held keys.
  function attachHotbarKeys(target, hotbar, onResult = () => {}) {
    function keydown(e) {
      const t=e.target;
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
          t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t?.tagName||"")) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const index=Number(e.key)-1;
      if (index>=hotbar.snapshot().length) return;
      e.preventDefault(); onResult(hotbar.use(index),index);
    }
    target.addEventListener("keydown",keydown);
    return ()=>target.removeEventListener("keydown",keydown);
  }
  // Combine additive numeric modifiers without mutating their sources.
  function combineStats(...groups) {
    const total=new Map();
    for(const group of groups){
      if(!group||typeof group!=="object"||Array.isArray(group))throw new TypeError("stats must be an object");
      for(const [key,value] of Object.entries(group)){
        if(!key.trim())throw new TypeError("stat name required");
        total.set(key,finite((total.get(key)??0)+finite(value,"stat"),"stat sum"));
      }
    }
    return Object.fromEntries(total);
  }
  // Caller-defined slots and stats; all returned item data is detached.
  function createEquipment({slots=["weapon","armor","accessory"],baseStats={}}={}) {
    if(!Array.isArray(slots)||!slots.length||slots.some(s=>typeof s!=="string"||!s.trim())||new Set(slots).size!==slots.length)throw new TypeError("unique slots required");
    const entries=new Map(slots.map(s=>[s,null])),base=combineStats(baseStats);
    function check(slot){if(!entries.has(slot))throw new RangeError("unknown equipment slot");}
    function normalize(item){
      if(!item||typeof item.id!=="string"||!item.id.trim())throw new TypeError("item id required");
      check(item.slot);return {id:item.id,slot:item.slot,stats:combineStats(item.stats??{})};
    }
    const clone=item=>item?{...item,stats:{...item.stats}}:null;
    return {
      snapshot:()=>Object.fromEntries(Array.from(entries,([slot,item])=>[slot,clone(item)])),
      stats:()=>combineStats(base,...Array.from(entries.values()).filter(Boolean).map(i=>i.stats)),
      equip(item){const n=normalize(item),old=entries.get(n.slot);entries.set(n.slot,n);return clone(old);},
      unequip(slot){check(slot);const old=entries.get(slot);entries.set(slot,null);return clone(old);},
      equipFromInventory(inventory,index,resolveItem){
        const bag=inventory.snapshot();
        if(!Number.isInteger(index)||index<0||index>=bag.length)throw new RangeError("invalid inventory slot");
        if(!bag[index])return {ok:false,reason:"empty"};
        const item=resolveItem(bag[index].id);
        if(!item)return {ok:false,reason:"not-equipment"};
        const n=normalize(item),old=entries.get(n.slot);
        if(n.id!==bag[index].id)throw new TypeError("catalog id mismatch");
        if(!inventory.exchangeOne(index,old?.id??null))return {ok:false,reason:"inventory-full"};
        entries.set(n.slot,n);return {ok:true,slot:n.slot,previous:clone(old)};
      },
      unequipToInventory(slot,inventory){
        check(slot);const item=entries.get(slot);
        if(!item)return {ok:false,reason:"empty"};
        if(inventory.add(item.id,1).added!==1)return {ok:false,reason:"inventory-full"};
        entries.set(slot,null);return {ok:true,item:clone(item)};
      }
    };
  }
  // Different effect ids stack; applying the same id refreshes/replaces it.
  // Expiration is evaluated at read time, with no owned timers.
  function createStatusEffects({now=()=>performance.now()}={}) {
    const effects=new Map();
    function active(){
      const time=finite(now(),"clock");
      for(const [id,e] of effects)if(e.expiresAt<=time)effects.delete(id);
      return Array.from(effects.values(),e=>({id:e.id,stats:{...e.stats},remainingMs:e.expiresAt-time}));
    }
    return {
      apply({id,durationMs,stats={}}){
        if(typeof id!=="string"||!id.trim())throw new TypeError("effect id required");
        finite(durationMs,"duration");if(durationMs<=0)throw new RangeError("duration must be positive");
        const modifiers=combineStats(stats),expiresAt=finite(finite(now(),"clock")+durationMs,"expiry");
        effects.set(id,{id,stats:modifiers,expiresAt});return active().find(e=>e.id===id)??null;
      },
      remove:id=>effects.delete(id),
      clear:()=>effects.clear(),
      snapshot:active,
      stats:()=>combineStats(...active().map(e=>e.stats))
    };
  }
  const api = { combineStats, createEquipment, createStatusEffects, constrainPosition, attachDraggable, createFrameQueue, createCooldown, createInventory, createInventorySelection, createResource, renderResource, createHotbar, attachHotbarKeys };
  if (typeof module === "object" && module.exports) module.exports = api;
  else host.WebGameUI = api;
})(typeof globalThis === "object" ? globalThis : this);

