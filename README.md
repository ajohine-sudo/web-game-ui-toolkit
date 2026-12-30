# Web Game UI Toolkit

A small dependency-free JavaScript library for reusable browser UI components. This initial standalone implementation is intended for experimentation and continued development, not a claim of existing adoption.

## Features
- **Draggable panels:** pointer and keyboard controls, bounded positioning, resize handling.
- **Frame queue:** run small synchronous UI tasks in FIFO order within a configurable per-frame time budget.
- **Cooldown timer:** pure monotonic timer with progress and remaining time.

## Quick start
Open `index.html` in a modern browser; no download, server, build step, or account is needed.

Include `toolkit.js` in an HTML document to get the global `WebGameUI` object. In Node.js use `require("./toolkit.js")`.

```js
const queue = WebGameUI.createFrameQueue({ budgetMs: 4 });
await queue.enqueue(() => document.createElement("div"));
queue.dispose();

const cooldown = WebGameUI.createCooldown();
cooldown.start(5000);
console.log(cooldown.state());
```

For draggable panels, use a positioned container, an absolutely positioned panel, and a focusable title handle styled with `touch-action: none`. Call `attachDraggable(panel, handle, container)`; the returned object's `destroy()` removes listeners. Individual queued tasks should remain short: long synchronous functions cannot be interrupted.

## Test
Requires Node.js 18+:
```
node --test test.cjs
```

## 中文說明
這是以一般網頁介面需求獨立重新實作的工具庫，不包含遊戲素材、伺服器、資料庫、登入資訊、第三方程式或遊戲專用協定。直接開啟 index.html 即可體驗拖曳視窗、分幀工作與冷卻計時。歡迎使用範例測試，維護狀態與發佈紀錄以 GitHub 實際紀錄為準。

## Current status
Initial standalone implementation. Released under the MIT License. See LICENSE. 


