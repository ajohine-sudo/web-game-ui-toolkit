
# Web Game UI Toolkit

Dependency-free JavaScript building blocks for browser RPG interfaces. Works with plain HTML or an existing game UI, and provides pure, testable state models. MIT licensed.

**[Live interactive demo / 線上操作展示](https://ajohine-sudo.github.io/web-game-ui-toolkit/)**

## Features
- Draggable panels: pointer and keyboard movement, bounded positioning and resize handling.
- Frame queue: FIFO synchronous UI work with a configurable per-frame budget.
- Cooldown timer: time-based progress and remaining duration with an injectable clock.
- Inventory: fixed slots, stacking, overflow reporting, swapping, merging and removal.
- Resource model: bounded HP, MP, stamina or experience, plus an accessible native progress meter renderer.
- Hotbar: independent skill cooldowns, blocked casts that do not consume cooldown, optional scoped number-key controls.

## Equipment and status effects (v0.4.0)

- `createEquipment({slots,baseStats})` stores a customizable loadout and calculates additive stats. `equip({id,slot,stats})` returns replaced gear; `unequip(slot)` returns removed gear. `snapshot()` and `stats()` return detached objects.
- `equipFromInventory(bag,index,resolveItem)` and `unequipToInventory(slot,bag)` transfer one item safely; a full bag blocks a swap rather than losing items. The resolver returns an equipment definition or null. `exchangeOne(index,replacementId)` is atomic; pass null to consume one item.
- `createStatusEffects({now})` supports `apply({id,durationMs,stats})`, `remove(id)`, `clear()`, `snapshot()` and `stats()`. Same ids replace/refresh; different ids add together. Expiration is evaluated on read.
- `combineStats(...groups)` adds numeric modifiers without mutating inputs. Game rules, stat caps and server validation remain application responsibilities.

```js
const bag = WebGameUI.createInventory({size: 12});
bag.add("sword");
const gear = WebGameUI.createEquipment({slots: ["weapon"], baseStats: {attack: 10}});
gear.equipFromInventory(bag, 0, id => id === "sword"
  ? {id, slot: "weapon", stats: {attack: 8}} : null);
const effects = WebGameUI.createStatusEffects();
effects.apply({id:"boost", durationMs:5000, stats:{attack:3}});
console.log(WebGameUI.combineStats(gear.stats(), effects.stats())); // {attack: 21}
```

Equip Sword, Armor and Ring; loot an Axe to replace the weapon, cast Shield for timed defense, and tap equipped gear to unequip. Equipment changes maximum HP/MP without free healing.

## Mobile interaction (v0.3.0)
- Dedicated drag handles support touch, pen, mouse and keyboard without disabling scrolling elsewhere. Detaching restores the prior touch-action style.
- The createInventorySelection(inventory) helper supports tap-to-select and tap-to-move. choose(index) returns a status of selected, cleared, empty, blocked or moved; selected() reports the index or null; clear() cancels. Tap the same slot or press Escape in the demo to cancel. Full destination stacks retain selection; empty sources are ignored.
- Mobile demo: single-column layout, large touch targets, and three-column inventory on very narrow screens. Skill cooldown text updates without rebuilding button contents.

## Quick start (browser)
Open the online demo above, or open `index.html` locally. No build step, account or package installation is required.
Include `toolkit.js` in an HTML page before your game script.

```html
<script src="toolkit.js"></script>
<script>
  const bag = WebGameUI.createInventory({size: 12, stackLimit: 10});
  bag.add("potion", 5);
  console.log(bag.snapshot());

  const hp = WebGameUI.createResource({max: 100, value: 80});
  hp.adjust(-15);

  const hotbar = WebGameUI.createHotbar({size: 3});
  hotbar.assign(0, {
    id: "heal", cooldownMs: 5000,
    cast: () => { hp.adjust(20); return true; }
  });
  console.log(hotbar.use(0));
</script>
```

## API
| Function | Description |
| --- | --- |
| `createInventory({size, stackLimit})` | `add(id, quantity)` returns added/remaining; `move(from,to)` merges or swaps; `remove(index,quantity)` returns removed count; `snapshot()` copies slots |
| `createResource({max,value})` | `state()`, `set(value)`, `adjust(delta)`, `setMax(max)`; clamps within bounds |
| `renderResource(resource, progressElement, labelElement)` | Updates a native progress and text label; provide an accessible name on the progress element |
| `createHotbar({size,now})` | `assign(index,{id,cooldownMs,cast})`, `use(index)`, `snapshot()`; assign null to clear a slot |
| `attachHotbarKeys(target,hotbar,onResult)` | Scoped 1–9 controls; returns a detach function; ignores text entry and repeats |
| `attachDraggable(panel,handle,container)` | Bounded pointer and keyboard positioning; call destroy() to detach |
| `createFrameQueue({budgetMs})` | Enqueue short synchronous jobs; dispose() to cancel pending jobs |
| `createCooldown({now})` | start(ms), state(), clear() |

Inventory and hotbar indices start at zero. Use a positioned container and absolutely positioned panel for draggable panels; use `touch-action: none` on the handle. Skill callbacks are synchronous: return false to block a cast without starting cooldown. These client-side UI models are not a game server or multiplayer authority; game rules and persistence belong in your own application.

## Tests
Node.js 18+:
```
node --test test.cjs
```
No npm dependencies required. v0.4.0 adds regression tests for equipment replacement, additive stats, atomic bag exchanges, full inventory, modifier expiry, refresh and snapshot isolation. The v0.3.0 interaction tests cover inventory selection, blocked and partial merges, touch drag cancellation, multiple pointers, pointer capture failure, and cleanup.

Browser verification: the demo was tested in Chromium at 320, 390, 768 and 1280 CSS pixels, with emulated touch input at mobile widths and mouse at wider widths. The test exercised inventory moves, item use, skill cooldowns, reset and panel dragging. Physical iOS and Android device testing remains welcome.

## 繁體中文
這是一套獨立原生 JavaScript 網頁遊戲 UI 工具，提供可拖曳視窗、分幀佇列、冷卻計時、背包格子、HP／MP 資源與快捷技能列。線上展示可直接測試操作，不需下載或登入。可用在自行開發的遊戲介面；不包含任何第三方遊戲素材、伺服器、登入系統或資料庫。

v0.4.0 新增可自訂裝備欄、裝備加成屬性、背包與裝備安全互換（背包滿時不遺失道具），以及可更新、計時到期的狀態效果。展示頁可操作劍、盔甲、戒指、斧與護盾，查看攻擊、防禦、HP／MP 上限變化。18 項單元測試與 Chromium 320／390／768／1280 像素觸控或滑鼠測試通過；實體手機仍待測。

## Contributing
If you encounter a problem, open a GitHub issue with your browser, how to reproduce it and expected behavior. Pull requests should include a clear use case and tests. Please do not include proprietary assets, secrets or private project data.

See [CHANGELOG.md](CHANGELOG.md) for version history and LICENSE for the MIT license.
