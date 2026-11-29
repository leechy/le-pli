# Модуль захвата — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Модуль `src/capture/`, который превращает HTML-элемент страницы в текстуру WebGL2 одним вызовом в Chrome, Firefox и Safari и сам обновляет её при изменении содержимого.

**Architecture:** `createCapturer({canvas, gl})` выдаёт объект, в который добавляют страницы. Для каждой страницы способ выбирается отдельно: HTML-in-Canvas, если браузер умеет и элемент — потомок canvas (в т. ч. через слот), иначе SVG `foreignObject`. Модуль не масштабирует картинку: текстура хранит элемент в его пикселях, а `rect` говорит, где он лежит на листе.

**Tech Stack:** TypeScript, Vite (режим библиотеки и dev-сервер для тестов), `@playwright/test` (Chromium, WebKit), pixelmatch + pngjs. Firefox — отдельным раннером через системный `open`.

**Spec:** `docs/superpowers/specs/2026-11-29-capture-module-design.md` — читать целиком перед любой задачей. Опытные находки и рабочий прототип запасного пути — в `lab/` (`lab/fo-capture.js`, `lab/compare.html`, `lab/spike-hic-dom.html`).

## Global Constraints

- Модуль никогда не переносит элементы пользователя и не меняет их стили. Единственное, что он ставит: атрибут `drawable` на элемент и `content="drawable"` на canvas.
- Снаружи не нужно знать способ захвата; `backend` — только для отладки.
- `ready` не выполняется, пока в снимке нет шрифтов.
- Выбор масштабирования в запасном пути — по пробе возможностей, не по user agent.
- Допуски отличий от эталонного скриншота (pixelmatch, `threshold: 0.1`), на 1x и 2x: HTML-in-Canvas в Chromium — 0%; foreignObject в Chromium — ≤ 0,05%; в WebKit — ≤ 0,5%; в Firefox (1x) — ≤ 0,05%.
- Тестовая страница — `lab/fixture/page.frag.html` + `lab/fixture/page.css`, лист 600×800 CSS-пикселей.
- Все команды запускать из корня репозитория `/Users/leechy/Projects/le-pli`.
- Коммиты только от `leechy <andrey@lechev.me>`: перед каждым коммитом проверить `git config user.email`, после — `git log -1 --format='%an <%ae> / %cn <%ce>'`. Сообщение целиком ≤ 500 символов, по-английски, с трейлером `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Не пушить без слова пользователя.
- Комментарии в коде — по-английски.

## Review Focus

Условия, о которых документ молчит, но с которыми модуль встретится. Каждое закреплено тестом в указанной задаче.

1. Элемент нулевого размера или `display:none` → `add()` не падает, `ready` выполняется, `texture === null`, `size` — нули; после появления размера `refresh()` даёт текстуру. (Задача 4)
2. Картинка в странице не скачивается (чужой домен без CORS, 404) → запасной путь делает снимок без неё, `ready` выполняется, а не отклоняется. (Задача 3)
3. Элемент больше `MAX_TEXTURE_SIZE` → текстура уменьшается до предела с сохранением пропорций, `size` отражает реальный размер, предупреждение в консоль. (Задача 4)
4. Один и тот же элемент добавлен дважды → возвращается тот же объект страницы с обновлёнными параметрами, вторая текстура не создаётся. (Задача 4)
5. Элемент удалён из документа, пока страница захвачена → наблюдатель и перерисовка не бросают ошибок, текстура остаётся прежней до `release()`. (Задача 6)

---

## Файлы

| Файл | Ответственность |
|---|---|
| `src/capture/types.ts` | Все публичные типы |
| `src/capture/placement.ts` | `computeRect` — чистая арифметика подгонки |
| `src/capture/foreign-object.ts` | Запасной путь: стили, клон, SVG, прогрев, проба `viewBox` |
| `src/capture/html-in-canvas.ts` | Определение поддержки, проверка «потомок canvas», загрузка в текстуру |
| `src/capture/watch.ts` | Слежение за элементом для запасного пути |
| `src/capture/capturer.ts` | `createCapturer`, объект страницы, жизненный цикл текстур |
| `src/capture/index.ts` | Публичные экспорты |
| `tests/pages/harness.html`, `tests/pages/harness.ts` | Страница-стенд: строит сцену по параметрам, отдаёт текстуру как PNG |
| `tests/helpers/diff.ts` | Сравнение PNG с эталоном, возвращает долю отличий |
| `tests/*.spec.ts` | Тесты по задачам |
| `lab/spike-hic-webgl.html`, `lab/spike-hic-webgl.mjs` | Проба задачи 1 (одноразовая) |

---

### Task 1: Проба трёх неподтверждённых допущений (шлюз)

Код модуля не пишется, пока эта задача не дала ответ. Проба одноразовая, без тестов.

**Files:**
- Create: `lab/spike-hic-webgl.html`, `lab/spike-hic-webgl.mjs`
- Modify: `docs/superpowers/specs/2026-11-29-capture-module-design.md` (раздел «Что проверить в первую очередь»)

- [ ] **Step 1: Написать страницу пробы** по образцу `lab/spike-hic-dom.html` и WebGL-блока из `lab/compare.html`. Сцена: custom element с `<canvas content=drawable>` и `<slot>` в shadow root, контекст `webgl2`; **две** страницы-ребёнка с `drawable` (вторая — та же фикстура с изменённым заголовком); лист 600×800, вторая страница 300×400. В `onpaint` — `texElementSubImage2D` каждой страницы в свою текстуру, затем отрисовка обеих текстур рядом. Рядом вне canvas — эталонные копии обеих страниц.
- [ ] **Step 2: Написать раннер** на Playwright (Chromium, `deviceScaleFactor` 1 и 2): для каждой страницы прочитать текстуру через framebuffer + `readPixels`, сравнить с эталонным скриншотом, напечатать долю отличий и `gl.getError()`.
- [ ] **Step 3: Запустить**

Run: `node lab/spike-hic-webgl.mjs`
Expected: шесть строк (2 страницы × 2 масштаба + по строке ошибок GL), отличия 0,000%, ошибок GL нет.

- [ ] **Step 4: Записать результат в документ.** В разделе «Что проверить в первую очередь» под каждым из пунктов 1–3 дописать строку «Проверено 2026-…: <результат>».
- [ ] **Step 5: Решение.** Если любой пункт не подтвердился (отличия > 0%, ошибка GL, пустая текстура) — **остановиться и вернуться к пользователю** с цифрами; дальше не идти. Если всё подтвердилось — закоммитить пробу и правку документа:

```bash
git add lab/spike-hic-webgl.html lab/spike-hic-webgl.mjs lab/spike-hic-dom.html lab/spike-hic-dom.mjs docs/superpowers
git commit -m "Add capture module design, plan and HTML-in-Canvas spikes"
```

---

### Task 2: Каркас проекта и арифметика подгонки

**Files:**
- Create: `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `src/capture/types.ts`, `src/capture/placement.ts`, `src/capture/index.ts`, `tests/placement.spec.ts`
- Modify: `package.json`, `.gitignore`

**Interfaces:**
- Produces (`src/capture/types.ts`):

```ts
export type Fit = 'layout' | 'contain' | 'none';
export type AlignAxis = 'start' | 'center' | 'end';
export interface Align { x?: AlignAxis; y?: AlignAxis }
export interface Size { width: number; height: number }
/** Fractions of the sheet, origin top-left. May extend outside 0..1 when content overflows. */
export interface Rect { x: number; y: number; width: number; height: number }
export type Backend = 'html-in-canvas' | 'foreign-object';
export interface AddOptions { index: number; sheet: Size; fit?: Fit; align?: Align }
export interface CapturerOptions { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; pixelRatio?: number }
export interface PageCapture {
  readonly index: number; readonly el: HTMLElement; readonly backend: Backend;
  readonly ready: Promise<void>; readonly texture: WebGLTexture | null;
  readonly size: Size;   // texture size in device pixels
  readonly rect: Rect;
  onupdate: (() => void) | null;
  refresh(): Promise<void>; release(): void;
}
export interface Capturer {
  add(el: HTMLElement, options: AddOptions): PageCapture;
  onaftercapture: (() => void) | null;  // called after an html-in-canvas paint pass uploaded textures
  dispose(): void;
}
```

- Produces (`src/capture/placement.ts`): `computeRect(el: Size, sheet: Size, fit: Fit, align?: Align): { rect: Rect; fit: Fit }` — `fit` в ответе отличается от запрошенного, когда `layout` не подошёл.

- [ ] **Step 1: Поставить инструменты и настроить.**

Run: `npm i -D typescript vite @playwright/test`

`package.json`: `"type": "module"`, скрипты `"build": "vite build"`, `"test": "playwright test"`, `"typecheck": "tsc --noEmit"`. `tsconfig.json`: `strict`, `target`/`module` `ESNext`, `moduleResolution` `bundler`, `lib` `["ESNext","DOM","DOM.Iterable"]`, `include` `["src","tests"]`. `vite.config.ts`: библиотека, вход `src/capture/index.ts`, формат `es`, имя файла `capture`. `playwright.config.ts`: `testDir: 'tests'`, проекты `chromium` и `webkit`, `webServer: { command: 'npx vite --port 5173 --strictPort', url: 'http://127.0.0.1:5173', reuseExistingServer: true }`, `use.baseURL` тот же. В `.gitignore` добавить `dist/`, `test-results/`, `playwright-report/`.

- [ ] **Step 2: Написать падающий тест** `tests/placement.spec.ts` (без браузера, чистые вызовы):

```ts
import { test, expect } from '@playwright/test';
import { computeRect } from '../src/capture/placement';
const sheet = { width: 600, height: 800 };
test('layout: matching size fills the sheet', () => {
  expect(computeRect({ width: 600.4, height: 799.6 }, sheet, 'layout')).toEqual({ fit: 'layout', rect: { x: 0, y: 0, width: 1, height: 1 } });
});
test('layout: mismatch falls back to none', () => {
  expect(computeRect({ width: 300, height: 400 }, sheet, 'layout')).toEqual({ fit: 'none', rect: { x: 0, y: 0, width: 0.5, height: 0.5 } });
});
test('none: align center', () => {
  expect(computeRect({ width: 300, height: 400 }, sheet, 'none', { x: 'center', y: 'center' }).rect).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
});
test('none: align end, overflow keeps real size', () => {
  expect(computeRect({ width: 900, height: 400 }, sheet, 'none', { x: 'end', y: 'end' }).rect).toEqual({ x: -0.5, y: 0.5, width: 1.5, height: 0.5 });
});
test('contain: narrow element is centred by default', () => {
  expect(computeRect({ width: 300, height: 800 }, sheet, 'contain').rect).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
});
test('contain: wide element is scaled down', () => {
  expect(computeRect({ width: 1200, height: 800 }, sheet, 'contain').rect).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
});
test('zero-size element gives an empty rect', () => {
  expect(computeRect({ width: 0, height: 0 }, sheet, 'contain').rect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
});
```

- [ ] **Step 3: Убедиться, что падает.** Run: `npx playwright test tests/placement.spec.ts --project=chromium` — Expected: FAIL, модуль не найден.
- [ ] **Step 4: Реализовать** `types.ts`, `computeRect` и экспорты в `index.ts`. Правила: «совпало» — обе стороны в пределах 0,5 CSS-пикселя; при несовпадении в `layout` — `console.warn` и расчёт как `none`; выравнивание по умолчанию — `start` для `none`, `center` для `contain`; `contain` масштабирует на `min(sheet.w/el.w, sheet.h/el.h)`.
- [ ] **Step 5: Убедиться, что проходит.** Run: `npx playwright test tests/placement.spec.ts --project=chromium && npm run typecheck && npm run build` — Expected: 7 passed, типы без ошибок, появился `dist/capture.js`.
- [ ] **Step 6: Коммит.** `git add -A && git commit -m "Scaffold TypeScript build and add sheet placement math"`

---

### Task 3: Запасной путь — элемент в картинку

**Files:**
- Create: `src/capture/foreign-object.ts`, `tests/pages/harness.html`, `tests/pages/harness.ts`, `tests/helpers/diff.ts`, `tests/foreign-object.spec.ts`

**Interfaces:**
- Produces (`src/capture/foreign-object.ts`):
  - `prepareCss(doc?: Document): Promise<string>` — все таблицы стилей документа одной строкой, `url()` в data URL; результат кэшируется на документ, `invalidateCss(doc?)` сбрасывает кэш.
  - `renderToImage(el: HTMLElement, opts: { scale: number; css: string }): Promise<HTMLImageElement>` — картинка размером `rect × scale`.
  - `warmUp(el: HTMLElement, css: string): Promise<void>` — ждёт, пока снимок перестанет меняться (не дольше 1,6 с).
- Produces (`tests/helpers/diff.ts`): `diffRatio(actualPng: Buffer, expectedPng: Buffer): number` — доля отличающихся пикселей, `Infinity` при разных размерах.
- Produces (`tests/pages/harness.ts`): страница по адресу `/tests/pages/harness.html`; строит эталон `#ref > .page` из фикстуры и выставляет `window.harness`. В этой задаче — `harness.foImage(opts?: { warm?: boolean; brokenImage?: boolean }): Promise<string>` (PNG data URL снимка в масштабе `devicePixelRatio`).

- [ ] **Step 1: Написать падающие тесты** `tests/foreign-object.spec.ts`. Для `deviceScaleFactor` 1 и 2:

```ts
const limit = (name: string) => (name === 'webkit' ? 0.005 : 0.0005);
test(`matches the live page @${dpr}x`, async ({ page, browserName }) => {
  await page.goto('/tests/pages/harness.html');
  const ref = await page.locator('#ref > .page').screenshot();
  const shot = Buffer.from((await page.evaluate(() => window.harness.foImage({ warm: true }))).split(',')[1], 'base64');
  expect(diffRatio(shot, ref)).toBeLessThanOrEqual(limit(browserName));
});
test('link keeps its underline', …)       // take the box of `#ref a` (relative to the page); in the capture, the bottom 4 CSS px of that box
                                          // must contain a horizontal run of >= 60 CSS px in the link colour rgb(47,93,138) ± 40 per channel
test('a broken image does not reject', …) // harness.foImage({ brokenImage: true }) resolves; diff vs reference <= 0.05 (only the figure differs)
```

- [ ] **Step 2: Убедиться, что падают.** Run: `npx playwright test tests/foreign-object.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Реализовать** `foreign-object.ts` переносом `lab/fo-capture.js` на TypeScript со всеми тремя находками (проба `viewBox` с позиционированным блоком и запасной `zoom`; перенос `color` и `text-decoration` со ссылок; прогрев) и одной добавкой: ошибка скачивания ресурса (картинка или `url()` в стилях) не отклоняет промис — ресурс остаётся как был, в консоль одно предупреждение на адрес. Написать `diff.ts` и стенд.
- [ ] **Step 4: Убедиться, что проходят.** Run: `npx playwright test tests/foreign-object.spec.ts` — Expected: 8 passed — четыре теста (совпадение на 1x, на 2x, подчёркивание, битая картинка) в двух проектах.
- [ ] **Step 5: Коммит.** `git add -A && git commit -m "Port foreignObject capture to src with cross-browser pixel tests"`

---

### Task 4: Capturer с запасным путём

**Files:**
- Create: `src/capture/capturer.ts`, `tests/capturer.spec.ts`
- Modify: `src/capture/index.ts`, `tests/pages/harness.ts`

**Interfaces:**
- Consumes: типы из задачи 2, `computeRect`, `prepareCss`/`renderToImage`/`warmUp`.
- Produces: `createCapturer(options: CapturerOptions): Capturer` (экспорт из `index.ts`). В этой задаче все страницы идут запасным путём.
- Produces (стенд): `harness.capture(opts: { mode: 'outside' | 'canvas-child' | 'slot'; fit?: Fit; align?: Align; elSize?: Size; hidden?: boolean; maxTexture?: number }): Promise<{ png: string | null; size: Size; rect: Rect; backend: Backend; textures: number }>` — строит сцену, вызывает `add`, ждёт `ready`, читает текстуру через framebuffer + `readPixels` (с переворотом по вертикали) в PNG; `textures` — число живых текстур, посчитанное обёрткой над `gl.createTexture`/`gl.deleteTexture`. Также `harness.page` — последний объект страницы, `harness.capturer`.

- [ ] **Step 1: Написать падающие тесты** `tests/capturer.spec.ts` (1x и 2x, где сказано):

```ts
test('texture matches the live page @1x/@2x')   // mode 'outside': diff <= limit(browserName); size == {600*dpr, 800*dpr}; rect == {0,0,1,1}; backend == 'foreign-object'
test('fit none + align centre')                 // elSize 300x400: rect == {x:.25,y:.25,width:.5,height:.5}; size == {300*dpr, 400*dpr}
test('fit contain')                             // elSize 300x800: rect == {x:.25,y:0,width:.5,height:1}
test('hidden element')                          // hidden: true -> resolves, png === null, size == {0,0}; after un-hiding + page.refresh(): png !== null
test('texture is clamped to MAX_TEXTURE_SIZE')  // @1x, maxTexture: 512 -> size == {384, 512}, console warning emitted once
test('adding the same element twice')           // second add returns the same object (===), textures === 1, rect reflects the new options
test('release and dispose free textures')       // after release(): textures === 0 and page.texture === null; add again + dispose(): textures === 0
```

- [ ] **Step 2: Убедиться, что падают.** Run: `npx playwright test tests/capturer.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Реализовать** `createCapturer`. Решения: `pixelRatio` по умолчанию `devicePixelRatio`; размер текстуры — `Math.round(css × pixelRatio)`, при превышении предела обе стороны делятся на один коэффициент; предел — `gl.getParameter(gl.MAX_TEXTURE_SIZE)` (в стенде подменяется опцией); текстура `RGBA`, `CLAMP_TO_EDGE`, `LINEAR`, без мипмапов, `UNPACK_FLIP_Y_WEBGL` не трогать; прогрев шрифтов — один раз на capturer, перед первым снимком; страницы хранятся в `Map<HTMLElement, …>`; `refresh()` во время идущего захвата не запускает второй, а дожидается и повторяет один раз.
- [ ] **Step 4: Убедиться, что проходят.** Run: `npx playwright test tests/capturer.spec.ts && npm run typecheck` — Expected: все тесты зелёные в chromium и webkit.
- [ ] **Step 5: Коммит.** `git add -A && git commit -m "Add capturer with foreignObject backend, fit rules and texture lifecycle"`

---

### Task 5: Путь HTML-in-Canvas и выбор способа

**Files:**
- Create: `src/capture/html-in-canvas.ts`, `tests/html-in-canvas.spec.ts`
- Modify: `src/capture/capturer.ts`, `tests/pages/harness.ts`

**Interfaces:**
- Consumes: `createCapturer` и стенд из задачи 4 (режимы `canvas-child` и `slot`).
- Produces (`src/capture/html-in-canvas.ts`):
  - `supportsHtmlInCanvas(gl: WebGL2RenderingContext): boolean` — есть `gl.texElementSubImage2D` и `canvas.requestPaint`.
  - `isCanvasDescendant(el: Element, canvas: HTMLCanvasElement): boolean` — по плоскому дереву (через `assignedSlot` и границы shadow root).
  - `uploadElement(gl: WebGL2RenderingContext, texture: WebGLTexture, el: HTMLElement): void` — вызывать только внутри `onpaint`.

- [ ] **Step 1: Написать падающие тесты** `tests/html-in-canvas.spec.ts`. Тесты с `backend === 'html-in-canvas'` — только проект chromium (`test.skip(browserName !== 'chromium')`):

```ts
test('page as a direct canvas child @1x/@2x')  // mode 'canvas-child': backend 'html-in-canvas', diffRatio === 0
test('page slotted into the canvas @1x/@2x')   // mode 'slot': backend 'html-in-canvas', diffRatio === 0
test('element outside the canvas falls back')  // mode 'outside' in chromium: backend 'foreign-object', diff <= 0.0005
test('webkit never picks html-in-canvas')      // project webkit, mode 'outside': backend 'foreign-object'
test('module sets the drawable attributes')    // after add: el.hasAttribute('drawable') && canvas.getAttribute('content') === 'drawable'
```

- [ ] **Step 2: Убедиться, что падают.** Run: `npx playwright test tests/html-in-canvas.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Реализовать.** Capturer занимает `canvas.onpaint`: в нём для каждой страницы этого пути — выделить текстуру нужного размера (если размер изменился) и `uploadElement`; после прохода — `onupdate` у изменившихся страниц, затем `onaftercapture`. `ready` такой страницы выполняется после первого прохода; `add()` и `refresh()` вызывают `canvas.requestPaint()`. Размер текстуры и `rect` считаются так же, как в задаче 4. Если проба задачи 1 показала отклонение на 2x — применить записанное там решение.
- [ ] **Step 4: Убедиться, что проходят.** Run: `npx playwright test && npm run typecheck` — Expected: весь набор зелёный.
- [ ] **Step 5: Коммит.** `git add -A && git commit -m "Add HTML-in-Canvas backend with per-element backend selection"`

---

### Task 6: Автообновление текстур

**Files:**
- Create: `src/capture/watch.ts`, `tests/update.spec.ts`
- Modify: `src/capture/capturer.ts`, `tests/pages/harness.ts`

**Interfaces:**
- Produces (`src/capture/watch.ts`): `watchElement(el: HTMLElement, onChange: () => void, delayMs?: number): () => void` — возвращает функцию остановки; `delayMs` по умолчанию 100.
- Produces (стенд): `harness.updates: number` — счётчик вызовов `onupdate` последней страницы.

- [ ] **Step 1: Написать падающие тесты** `tests/update.spec.ts`, каждый для режимов `outside` (оба проекта) и `slot` (только chromium):

```ts
test('text change updates the texture')   // set h1.textContent = 'Глава четвёртая'; await expect.poll(() => harness.updates).toBeGreaterThan(0);
                                          // new texture PNG vs fresh screenshot of the equally edited #ref: within the backend's limit
test('burst of changes is coalesced')     // 20 synchronous edits -> harness.updates <= 2 after 500 ms
test('no updates after release()')        // release(), edit, wait 400 ms -> harness.updates === 0
test('element removed from the document') // el.remove(), wait 400 ms -> no pageerror, page.texture unchanged (same object, still valid)
test('late image load triggers an update')// swap img.src to a second data URL -> updates > 0 (mode 'outside')
```

- [ ] **Step 2: Убедиться, что падают.** Run: `npx playwright test tests/update.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Реализовать.** Запасной путь: `MutationObserver` (поддерево, атрибуты, текст), `ResizeObserver`, события `load` картинок внутри элемента (с перехватом на самом элементе), `document.fonts` `loadingdone`; изменения склеиваются задержкой и приводят к `refresh()`; при изменении `<style>`/`<link>` документа — `invalidateCss`. Отсоединённый элемент (`!el.isConnected`) пропускается без ошибок. Путь HTML-in-Canvas: наблюдатель не нужен — `onpaint` приходит сам; отсоединённые страницы в проходе пропускаются. `release()` и `dispose()` останавливают наблюдение.
- [ ] **Step 4: Убедиться, что проходят.** Run: `npx playwright test && npm run typecheck` — Expected: весь набор зелёный.
- [ ] **Step 5: Коммит.** `git add -A && git commit -m "Refresh captured textures automatically when page content changes"`

---

### Task 7: Firefox и описание

**Files:**
- Create: `README.md`
- Modify: `lab/run-fo-firefox.mjs`, `tests/pages/harness.ts`, `package.json`

- [ ] **Step 1: Режим `?hold` в стенде.** По образцу `lab/fo.html`: при `?hold` стенд держит событие `load` картинкой `/hold`, выполняет `harness.capture({ mode: 'outside' })`, рисует PNG текстуры в `<img id=shot>` справа от эталона (эталон в `left:0`, снимок в `left:610px`) и отправляет `POST /done` с `{ ua, dpr, backend, size, rect }`.
- [ ] **Step 2: Переделать раннер** `lab/run-fo-firefox.mjs` на этот стенд: поднять Vite-сервер из Node (`createServer` из `vite`, с плагином-обработчиком `/hold` и `/done`), запустить Firefox через `open` как сейчас, на 1x сравнить вырезки (0,0) и (610,0) размером 600×800. Проверку 2x (уменьшенный снимок против эталона 1x) оставить как есть. Раннер завершается с кодом 1, если отличия на 1x > 0,05% или `backend !== 'foreign-object'`. Скрипт `"test:firefox": "node lab/run-fo-firefox.mjs"`.
- [ ] **Step 3: Запустить.** Run: `npm run test:firefox` — Expected: `visible diff` ≤ 0,05% на 1x, код выхода 0.
- [ ] **Step 4: Написать `README.md`** (по-английски): что такое le-pli в двух абзацах; статус — готов только модуль захвата; пример использования `createCapturer` из документа; таблица поддержки браузеров с допусками; известные ограничения версии 1 из документа; как запускать тесты.
- [ ] **Step 5: Полная проверка.** Run: `npm run typecheck && npm run build && npx playwright test && npm run test:firefox` — Expected: всё зелёное.
- [ ] **Step 6: Коммит.** `git add -A && git commit -m "Run capture tests in stock Firefox and document the capture module"`
