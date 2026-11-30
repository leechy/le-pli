# Режим оценки и прототип модели «линейка» — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Стенд, на котором оценку нельзя пропустить молча, и прототип физической модели листа с видом сбоку, по раскадровкам которого пользователь решает, похожа ли она на настоящую бумагу.

**Architecture:** Режим оценки — слой поверх существующей сцены: сцена получает выключатель ввода, интерфейс — окно поверх страницы. Модель `rod` — цепочка точек в разрезе листа, считается позиционной динамикой (XPBD) и реализует тот же `PaperModel`, дополнительно отдавая разрез для вида сбоку. В сцену стенда модель в этом плане не встраивается.

**Tech Stack:** как в стенде — TypeScript, Vite, `@playwright/test`; новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-11-30-paper-rod-model-design.md` — читать целиком. Это шаги 1 и 2 из его раздела «Порядок работ»; шаг 3 (встраивание, наборы бумаги, пауза после отпускания, выкладка) планируется отдельно после шлюза.

## Global Constraints

- Шаг модели — ровно 1/120 с; в модели нет `Math.random`, `Date`, `performance.now`; число подшагов и итераций фиксировано. Одна запись — одна контрольная сумма.
- Плоский лист точно плоский; корешок (первая точка, левый столбец сетки) неподвижен.
- Длина цепочки не меняется больше чем на 0,5%; точки не уходят под плоскость страницы и внутрь кружка пальца больше чем на 0,5 px; нет `NaN`.
- Лист 600 × 800 в тестах модели. Сетка модели `rod` — 49 столбцов × 57 строк.
- В режиме Rate жест без ответа не может быть затёрт следующим жестом.
- Намотка (`curl`) остаётся и продолжает проходить свои тесты.
- **`firebase deploy` и `git push` — только после явного «да» пользователя на этот шаг.**
- Команды из корня `/Users/leechy/Projects/le-pli`; порты тестов 5187 и 5189.
- Коммиты только от `leechy <andrey@lechev.me>`: перед каждым `git config user.email`, после — `git log -1 --format='%an <%ae> / %cn <%ce>'`. Сообщение ≤ 500 символов, по-английски, с трейлером `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. В коммит не попадают файлы, оставленные тестами в `stand/data/` и `stand/out/`: перед `git add` проверить `git status --short stand/data stand/out`.
- Комментарии в коде и интерфейс стенда — по-английски.

## Review Focus

1. Переключение режима, пока открыто окно оценки → окно остаётся, жест не теряется; в Play можно уйти только через Save или Cancel. (Задача 1)
2. Изменение размера окна или потеря WebGL-контекста при открытом окне оценки → окно и ответы на месте, Save работает. (Задача 1)
3. Палец вне листа в разрезе: левее корешка, правее края, касание начато у самого корешка → модель не ломается, исход `returned`. (Задача 2)
4. Палец «телепортируется» на 400 px за один шаг (длинный кадр, быстрый взмах) → нет взрыва: длина цепочки и контакты в допусках уже через 0,2 с. (Задача 2)
5. Крайние значения каждого параметра (минимум и максимум диапазона) → все инварианты держатся, лист успокаивается. (Задача 2)

---

## Файлы

| Файл | Ответственность |
|---|---|
| `stand/scene.ts` | + выключатель ввода `enabled` |
| `stand/ui.ts` | Режимы Play/Rate, окно оценки (переписывается блок оценки) |
| `stand/stand.css`, `stand/index.html` | Переключатель режимов, окно |
| `tests/stand/ui.spec.ts` | Тесты интерфейса под новые режимы |
| `src/paper/model.ts` | + необязательный разрез `section` в `PaperModel` |
| `src/paper/rod-model.ts` | Модель `rod` |
| `src/paper/index.ts` | Регистрация `rod` |
| `tests/paper/rod-model.spec.ts` | Тесты модели |
| `stand/side-view.ts` | Рисование разреза на 2D-canvas |
| `stand/side.html`, `stand/side.ts` | Страница для раскадровок вида сбоку |
| `stand/tools/scenarios.mjs`, `stand/tools/side.mjs` | Заданные траектории пальца и инструмент раскадровки |

---

### Task 1: Режим оценки

**Files:**
- Modify: `stand/scene.ts`, `stand/ui.ts`, `stand/stand.css`, `stand/index.html`, `tests/stand/ui.spec.ts`, `tests/stand/scene.spec.ts`, `README.md`

**Interfaces:**
- Produces (`StandScene`): `enabled: boolean` (по умолчанию `true`). При `false` сцена не начинает новых жестов от указателя; идущий жест доигрывается; `play()` и `frameAt()` работают.
- Produces (разметка, по которой работают тесты): `[data-ui=mode-play]`, `[data-ui=mode-rate]` (у активного — класс `on`); `[data-ui=panel]` (ползунки; в Rate скрыта), `[data-ui=preset-current]` (имя набора или `custom`); окно `[data-ui=rating]` (скрыто, пока нечего оценивать) с `[data-ui=outcome]`, `[data-ui=expected-yes]`, `[data-ui=expected-no]`, `[data-ui=natural-1]`…`-5`, `[data-ui=note]`, `[data-ui=save]`, `[data-ui=cancel]`, `[data-ui=error]`; список `[data-ui=recordings]` как раньше. Прежние `[data-ui=status]` и `[data-ui=discard]` исчезают.
- Тексты: `[data-ui=outcome]` — `gesture: flipped|returned|unsettled` или `replay: …`; `[data-ui=error]` — `not saved: <причина>`; кнопка сохранения после ошибки — `retry`.

- [ ] **Step 1: Написать падающие тесты.** В `tests/stand/scene.spec.ts`:

```ts
test('a disabled scene ignores new touches but finishes the gesture in progress')
// drag without release; scene.enabled = false; release -> the gesture is reported; a second drag -> not reported; enabled = true -> reported
```

  В `tests/stand/ui.spec.ts` заменить тесты, завязанные на старую панель оценки, на:

```ts
test('Play is the default: gestures are not rated and nothing is saved')   // drag -> no [data-ui=rating] visible; stand.saved empty; no files; sliders visible
test('Rate hides the sliders and names the preset')                        // click mode-rate -> panel hidden, preset-current 'custom'; after choosing a saved preset -> its name
test('Rate: a gesture opens the rating window and blocks the page')        // drag -> rating visible, outcome 'gesture: flipped'; a second drag does nothing (scene.current unchanged, window still open)
test('Save needs both answers')                                            // save disabled; expected-yes -> disabled; natural-3 -> enabled
test('Save writes one recording and one review, closes the window and resets to the first page')  // files match answers; rating hidden; scene.current === 0; next drag opens a new window
test('Cancel writes nothing and frees the page')                           // no files; stand.saved empty; rating hidden; scene.current === 0; next drag works
test('a failed save keeps the window with the error and a retry')          // POST aborted once -> error 'not saved: …', button 'retry', answers intact; retry -> saved, one recording
test('switching mode while the window is open keeps the gesture')          // click mode-play -> window still open, mode-rate still on; Save works
test('the window survives a resize')                                       // setViewportSize -> window open, answers intact, Save works
test('replay in Rate ends in the same window with the expectation locked') // replay a saved gesture -> outcome 'replay: …', expected buttons disabled and showing the saved answer; Save adds a second review
test('what was rated is what gets saved, even if a slider moves while saving')   // kept from before, adapted: slider moved through stand.ui after Save was clicked
```

  Тесты «sliders are generated…», «presets are remembered», «narrow screen…», «touching the page neither scrolls nor selects text» остаются, с поправкой на новую разметку.

- [ ] **Step 2: Убедиться, что падают.** Run: `npx playwright test tests/stand/ui.spec.ts tests/stand/scene.spec.ts --project=chromium` — Expected: новые тесты FAIL.
- [ ] **Step 3: Реализовать.** Окно — блок поверх сцены (позиционируется по `scene.sheetRect()` внутри общей обёртки, на узком экране — на всю ширину), не `<dialog>`: должно работать в WebKit без отличий. Пока окно открыто и пока идёт сохранение, `scene.enabled = false`. Значения модели, перспектива и исход фиксируются в момент окончания жеста (как сейчас — `made`). В Play `scene.ongesture` ничего не делает. Переключатель режимов при открытом окне не действует.
- [ ] **Step 4: Убедиться, что проходят.** Run: `npx playwright test && npm run typecheck` — Expected: весь набор зелёный.
- [ ] **Step 5: README.** В разделе «Stand» описать два режима в двух предложениях.
- [ ] **Step 6: Коммит.** `git add -A && git commit -m "Add Play and Rate modes: a rating window that cannot be skipped silently"`
- [ ] **Step 7: Спросить пользователя разрешение на выкладку;** после «да» — `npm run stand:deploy`, проверить живую страницу одним жестом в Rate с Cancel (ничего не сохраняется).

---

### Task 2: Прототип модели `rod` и вид сбоку (шлюз)

**Files:**
- Create: `src/paper/rod-model.ts`, `tests/paper/rod-model.spec.ts`, `stand/side-view.ts`, `stand/side.html`, `stand/side.ts`, `stand/tools/scenarios.mjs`, `stand/tools/side.mjs`
- Modify: `src/paper/model.ts`, `src/paper/index.ts`, `vite.stand.config.ts`, `package.json`

**Interfaces:**
- Produces (`src/paper/model.ts`):

```ts
/** Cross-section of the sheet for models that have one: the page seen from its bottom edge. */
export interface Section {
  /** x, z pairs from the spine to the free edge, sheet units; x < 0 is left of the spine. */
  points: Float32Array;
  finger: { x: number; radius: number; contact: 'above' | 'slipping' | 'below' | 'edge' } | null;
}
// PaperModel gains:   readonly section?: Section;
```

- Produces (`src/paper/rod-model.ts`): `createRodModel(): PaperModel`, `name: 'rod'`, зарегистрирована в `models.rod`. Параметры (`ParamSpec.key`): `thickness`, `weight`, `grip`, `finger`, `air`, `edge` — диапазоны и значения по умолчанию подбираются в этой задаче и записываются в журнал. `export const PAPERS: Record<'newspaper' | 'book' | 'magazine' | 'card', Record<string, number>>`.
- Produces (`stand/side-view.ts`): `drawSection(ctx: CanvasRenderingContext2D, section: Section, sheetWidth: number, box: { x: number; y: number; width: number; height: number }): void` — корешок в середине `box` по горизонтали, плоскость страницы на 80% высоты, лист линией, палец кружком с подписью состояния.
- Produces (`stand/tools/scenarios.mjs`): `export const scenarios: Record<string, { title: string; events: TimedEvent[] }>` с ключами `tap`, `away`, `along`, `push-return`, `push-slip-flip`, `push-slip-back`, `edge-flip`, `edge-return`, `teleport`.
- Produces: `npm run stand:side -- [scenario …] [--paper name] [--set key=value …]` → для каждого сценария печатает `<scenario> <paper> <flipped|returned|unsettled> steps=<n> checksum=<hex> contacts=<последовательность состояний пальца>` и пишет `stand/out/side-<scenario>-<paper>.png` — 12 кадров вида сбоку сеткой 4 × 3, от первого события до покоя. Без аргументов — все сценарии для бумаги `book`.

- [ ] **Step 1: Сценарии** (`scenarios.mjs`), лист 600 × 800, `y = 400` везде, кроме `along`:

| Ключ | Движение пальца |
|---|---|
| `tap` | вниз в (300) и вверх через 120 мс |
| `away` | 300 → 500 за 400 мс, отпустить |
| `along` | (300, 200) → (300, 500) за 400 мс, отпустить |
| `push-return` | 380 → 280 за 600 мс, стоять 300 мс, отпустить |
| `push-slip-flip` | 380 → 20 за 1500 мс, отпустить |
| `push-slip-back` | 380 → 150 за 900 мс, затем 150 → 450 за 900 мс, отпустить |
| `edge-flip` | 590 → −200 за 900 мс, отпустить |
| `edge-return` | 590 → 400 за 500 мс, затем 400 → 590 за 500 мс, отпустить |
| `teleport` | вниз в 380, через 16 мс сразу 380 → −20, стоять 300 мс, отпустить |

  События `move` — каждые 8 мс.

- [ ] **Step 2: Написать падающие тесты** `tests/paper/rod-model.spec.ts` (без браузера). Общий помощник `check(model)` после каждого шага проверяет инварианты из Global Constraints и копит максимум нарушений. Тесты — дословно по списку «Автотесты модели» из документа, по одному тесту на пункт, плюс Review Focus 3–5:

```ts
test('reset is exactly flat; the spine never moves')
test('finger moving away from the spine, along the spine, or tapping lifts nothing')      // max z < 1 in away / along / tap; settled 'returned'
test('pushing toward the spine raises a hump between spine and finger')                   // push-return at its 600 ms mark: max z > 20 left of the finger; z < 1 right of it; then 'returned'
test('pushing further makes the sheet slip out and come to lie on the finger')            // push-slip-flip: contacts go above -> slipping -> below; right after 'below' no point is inside the finger circle and the edge is above it
test('after the slip, pushing on to the spine flips the page')                            // push-slip-flip -> 'flipped'; the free edge ends at x < 0, flat
test('after the slip, going back lets the page lie down again')                           // push-slip-back -> 'returned', exactly flat
test('an edge grab carried across the spine flips; brought back, it returns')             // edge-flip / edge-return; contact 'edge' throughout the hold
test('invariants hold in every scenario and for every paper')                             // all scenarios × PAPERS: length within 0.5%, no penetration over 0.5 px, no NaN, settled before 5 s
test('card makes a wider hump and slips earlier than newspaper')                          // same push: hump width at 500 ms and time of first 'slipping'
test('a finger outside the sheet does not break anything')                                // down at x = -50, at x = 700, at x = 2: 'returned', invariants hold
test('a finger that jumps 400 px in one step does not blow the sheet up')                 // teleport: invariants back within tolerance 0.2 s after the jump
test('extremes of every parameter keep the invariants')                                   // each param at min and at max, others default, scenario push-slip-flip
test('deterministic')                                                                     // same events twice -> same checksum and steps
```

- [ ] **Step 3: Убедиться, что падают.** Run: `npx playwright test tests/paper/rod-model.spec.ts --project=chromium` — Expected: FAIL.
- [ ] **Step 4: Реализовать модель.** Позиционная динамика с ограничениями. На подшаг: внешние силы → предсказание → итерации ограничений (нерастяжимость с нулевой податливостью; изгиб с податливостью от толщины; плоскость страницы; корешок; контакт с пальцем по его состоянию) → скорости из перемещений → затухание. Состояния пальца — как в документе: прижим удерживает запомненную точку листа на плоскости под пальцем; срыв — когда боковая сила ограничения больше `grip`, удерживаемая точка сдвигается к краю ровно настолько, чтобы сила вернулась к пределу; после выхода края палец — кружок-препятствие. Хват за край — крайняя точка привязана к пальцу только по горизонтали. `settled`: пальцев нет и скорость всех точек ниже порога 30 подшагов подряд; исход по знаку `x` крайней точки; для `returned` сетка выставляется точно плоской.
- [ ] **Step 5: Убедиться, что проходят.** Run: `npx playwright test tests/paper && npm run typecheck` — Expected: все тесты модели зелёные, включая тесты намотки.
- [ ] **Step 6: Вид сбоку и инструмент.** `side.html`/`side.ts` — страница с `window.side.run(events, paper, overrides)` → `{ settled, steps, checksum, contacts, frames }` (кадры — PNG с 2D-canvas 600 × 300 через `drawSection`); `side.mjs` — по образцу `replay.mjs`. Добавить вход `side.html` в сборку и скрипт `stand:side`.

Run: `npm run stand:side`
Expected: девять строк, девять файлов в `stand/out/`; `push-slip-flip` — `flipped` с `contacts=above>slipping>below`; `push-slip-back`, `push-return`, `tap`, `away`, `along` — `returned`.

- [ ] **Step 7: Посмотреть раскадровки самому.** Открыть каждую из девяти картинок и сверить с описанием пользователя (горб между корешком и пальцем; лист на пальце после срыва; доталкивание; возврат). Что не похоже — исправить в модели, повторить шаги 5–6. Записать в журнал подобранные диапазоны и числа четырёх наборов бумаги.
- [ ] **Step 8: Коммит.** `git add -A && git commit -m "Add the rod paper model prototype with a side view and scripted scenarios"`
- [ ] **Step 9: Шлюз.** Показать пользователю раскадровки `push-return`, `push-slip-flip`, `push-slip-back`, `edge-flip` для бумаги `book` и `push-slip-flip` для `newspaper` и `card`, сказать, что не получилось или получилось не само (пункты «Не подтверждено» документа), и спросить, похоже ли на то, что он видел в книгах. **Остановиться.** Встраивание в стенд планируется после ответа.
