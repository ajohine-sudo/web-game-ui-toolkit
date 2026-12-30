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
    let position = {x: panel.offsetLeft, y: panel.offsetTop};
    let active = null;
    function moveTo(x,y) {
      position = constrainPosition(x,y,panel.offsetWidth,panel.offsetHeight,container.clientWidth,container.clientHeight);
      panel.style.left = position.x + "px";
      panel.style.top = position.y + "px";
      return {...position};
    }
    function start(e) {
      if (active || e.button !== 0) return;
      active = {id:e.pointerId, x:e.clientX, y:e.clientY, origin:{...position}};
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    function move(e) {
      if (!active || active.id !== e.pointerId) return;
      const box = container.getBoundingClientRect();
      const sx = box.width / container.offsetWidth || 1, sy = box.height / container.offsetHeight || 1;
      moveTo(active.origin.x+(e.clientX-active.x)/sx,active.origin.y+(e.clientY-active.y)/sy);
    }
    function stop(e) {
      if (!active || active.id !== e.pointerId) return;
      active = null;
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    }
    function onKey(e) {
      const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if (!directions[e.key]) return;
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
  const api = { constrainPosition, attachDraggable, createFrameQueue, createCooldown };
  if (typeof module === "object" && module.exports) module.exports = api;
  else host.WebGameUI = api;
})(typeof globalThis === "object" ? globalThis : this);

