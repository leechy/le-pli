# le-pli

A web library for realistic page turning. A page should bend like real paper — wrapped around a cylinder or cone in a WebGL shader — and the bend should follow where you grabbed the page and which way your finger moves, with inertia after you let go.

Pages are ordinary HTML. le-pli does not lay out text on a canvas: while a page lies flat it is normal DOM with selection and links, and it is captured into a texture only to be bent.

**Status: the first releases are on npm**: [le-pli](https://www.npmjs.com/package/le-pli) (`npm i le-pli`) and, for EPUB and other e-books, [le-pli-foliate](https://www.npmjs.com/package/le-pli-foliate). The book is one package (in `packages/le-pli`), with a way in for each use:

- `le-pli/define` — the book as a web component: `<le-pli>` with `<le-pli-page>` children.
- `le-pli/react`, `le-pli/vue`, `le-pli/svelte`, `le-pli/solid` — `<LePli>` and `<LePliPage>` for React, Vue, Svelte and Solid.
- `le-pli/autoplay` — turning by itself; `le-pli/boot` — the book in its place before the scripts have loaded; `le-pli/core` — what it is made of.

The design is in `docs/superpowers/specs/`. The rest of this file describes the capture module of the core.

## Capture module

`src/capture` turns an HTML element into a WebGL2 texture and keeps that texture up to date.

```ts
import { createCapturer } from './src/capture';

const capturer = createCapturer({ canvas, gl });   // the canvas and WebGL2 context the renderer draws with

const page = capturer.add(element, {
  index: 3,                             // page number, handed back as is
  sheet: { width: 600, height: 800 },   // sheet size in CSS pixels
  fit: 'layout',                        // 'layout' | 'contain' | 'none'
  align: { x: 'center', y: 'center' },  // used by 'contain' and 'none'
});

await page.ready;      // first texture uploaded, fonts included
page.texture;          // WebGLTexture — row 0 is the top of the page
page.size;             // texture size in device pixels (layout size × devicePixelRatio)
page.rect;             // where the content lies on the sheet, in fractions of the sheet
page.onupdate = () => { /* the texture was rewritten */ };
page.refresh();        // capture again now
page.release();        // free the texture; the element is left alone
capturer.dispose();
```

The module never moves your elements or changes their styles. It does not scale the picture either: the texture holds the element at its own size, and `rect` tells the renderer where it sits on the sheet.

| `fit` | Meaning |
|---|---|
| `layout` (default) | The element is already laid out at sheet size; `rect` is the whole sheet. On a mismatch it warns and behaves like `none`. |
| `contain` | The element keeps its layout; `rect` fits it inside the sheet, preserving its aspect ratio. |
| `none` | The size is kept; `rect` places the element by `align` and may reach beyond the sheet. |

### Two ways to capture, one call

The method is chosen per element, and callers never need to know which one ran (`page.backend` is there for debugging).

- **HTML-in-Canvas** (Chrome 157+) — used when the element is a descendant of `canvas`, directly or through a slot. Exact, done in the browser's own paint pass, and the browser reports changes itself. The module sets the `drawable` attribute on the element and `content="drawable"` on the canvas.
- **SVG `foreignObject`** — everywhere else. Stylesheets are embedded with their resources inlined and the element is cloned into an SVG image. The element is watched (DOM, size, images, fonts, stylesheets added to or edited in `<head>`) and recaptured when it changes. Rules added with `insertRule()` are picked up by the next capture; call `page.refresh()` to see them at once.

| Browser | Method | Difference from a browser screenshot |
|---|---|---|
| Chromium 159 | HTML-in-Canvas | 0% |
| Chromium 159 | foreignObject | ≤ 0.05% |
| WebKit / Safari 27 | foreignObject | ≤ 0.5% |
| Firefox 161 | foreignObject | ≤ 0.05% (measured at 1x) |

These are the limits the tests enforce on the book-page fixture in `lab/fixture`, at 1x and 2x.

### Known limits

- In the `foreignObject` path, selectors that depend on the page's ancestors (`.book .page p`) and styles inherited from them (`body { font }`) do not apply, and states that are not in the DOM (hover, text selection) are not captured.
- The `foreignObject` path cannot capture the contents of `<canvas>`, `<video>`, `<iframe>`, or images from other origins without CORS. A resource that fails to download is left out; the capture still succeeds.
- A page larger than the GPU's texture size limit is scaled down to fit; in Chrome such a page is captured through the fallback path.
- A page that has no size, or whose canvas is not in the document, has `texture === null`; `ready` still resolves. Call `refresh()` once it is attached.
- Stylesheets inside shadow roots are not collected by the fallback path.
- Not yet checked: Edge, Samsung Internet, iOS Safari.

## Stand

Whether a page turn feels natural can only be judged by a person. The stand (`stand/`) turns that judgement into data: you make a gesture on a book page, it is recorded, you say whether you expected the page to turn and how natural it felt, and the recording can be replayed on any paper model with any parameters.

```bash
npm run stand:dev     # prints the stand's address; gestures are saved into stand/data/
```

The stand has two modes. **Play** records nothing and leaves the sliders free. In **Rate** every gesture ends in a window over the page that asks whether you expected the page to turn and how natural it felt; no new gesture can start until you save or cancel.

- **Models** (`src/paper`) are deterministic: they advance in fixed steps of 1/120 s and output a grid of vertices, so a recording replays to the same result every time (compared within one browser engine). `rod` (a prototype; on the stand it comes with paper presets and a side view of the sheet's cross-section) treats the sheet's cross-section as an elastic rod: a finger pressing on the page pushes it into a hump, then lets it spring out and carries it from underneath. `curl` is a baseline that winds the sheet onto a cylinder; wherever the finger lands, it drives the page's right edge by as much as the finger moves, and only one finger counts.
- **The renderer** (`src/render`) draws that grid in the same WebGL2 canvas the capture module uses. A sheet lying flat is copied texel for texel, so nothing changes on screen when the canvas takes over from the HTML page. (Exact at whole pixel ratios; in browsers without HTML-in-Canvas a fractional ratio such as 1.25 leaves a difference of about 2% of pixels.)
- **A recording** holds the pointer events of one gesture (every finger, in sheet coordinates) and the answer to "did you expect the page to turn?". **A review** is one evaluation of a recording against a model and its values; a recording can have many. The outcome is `flipped`, `returned`, or `unsettled` when the sheet had not come to rest five seconds after the last touch.
- **Storage.** Locally the dev server writes JSON files into `stand/data/`. The hosted stand (https://le-pli-dev.web.app) writes to Firestore, where a visitor can only add documents; `npm run stand:pull` copies them into `stand/data/`.

```bash
npm run stand:replay -- <id> [--model curl] [--set radius=80]   # outcome + 12-frame filmstrip in stand/out/
npm run stand:report                                            # expected vs. actual outcome for every answered recording
npm run stand:side -- [scenario] [--paper book]                 # side-view filmstrips of scripted finger paths, in stand/out/
npm run stand:pull                                              # hosted recordings -> stand/data/ (needs gcloud application-default login)
npm run stand:deploy                                            # builds for hosting, deploys the site and the Firestore rules
npm run stand:probe-rules                                       # checks the deployed rules from outside
```

`https://le-pli-dev.web.app/check.html` runs the capture module on whatever device opens it and saves a report.

## Site

The website lives in `site/` (Astro). It builds against the library's sources in `packages/`, so it is always in step
with the commit it sits in. Its design is in `docs/superpowers/specs/2026-12-29-site-design.md`.

```bash
npm run site:dev      # http://127.0.0.1:5191
npm run site:build    # static pages into site/dist/
```

An example lives in `site/src/examples/<slug>/`, as two files: `book.html` (the book's pages) and `book.css` (their
styles). Those two files are both the running book and the source printed beside it, so they cannot drift apart.

Languages are listed in `site/src/i18n/locales.json`; a language is an entry there plus a strings file beside it.
Everything the site says about frameworks (install commands, code samples) is in `site/src/data/frameworks.ts`.

## Hosting

This section is the one place that says where things are deployed. Update it whenever an address changes.

Both the stand and the site are on Firebase Hosting, in the Firebase project `le-pli-dev`, as two hosting targets
(`firebase.json`):

| Target | What | Built into | Address |
|---|---|---|---|
| `stand` | the stand (`stand/`) | `dist-stand/` | https://stage.le-pli.dev (and https://le-pli-dev.web.app, the project's default site, which it points at) |
| `site` | the website (`site/`) | `site/dist/` | https://le-pli.dev (and https://le-pli-site.web.app, the Hosting site `le-pli-site`, which it points at) |

Checked from outside on 2026-12-30: `le-pli.dev` serves the website and `stage.le-pli.dev` serves the stand.

```bash
npm run stand:deploy   # builds the stand, deploys hosting:stand and the Firestore rules
npm run site:deploy    # builds the site, deploys hosting:site
```

Both targets are mapped to their Hosting sites in `.firebaserc`, which is committed, so the two commands work as
they are. Each deploys only its own target: deploy the website from the branch that has `site/`, the stand from the
library's branch.

## Development

```bash
npm install
npx playwright install chromium webkit
npm test              # Chromium and WebKit
npm run test:firefox  # the installed Firefox, macOS only
npm run typecheck
npm run build
```

`lab/` holds the experiments the module grew out of: a comparison of capture methods (`node lab/run-compare.mjs`) and the spikes behind the design. The design itself is in `docs/superpowers/specs`.
