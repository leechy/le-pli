# le-pli

A web library for realistic page turning. A page should bend like real paper — wrapped around a cylinder or cone in a WebGL shader — and the bend should follow where you grabbed the page and which way your finger moves, with inertia after you let go.

Pages are ordinary HTML. le-pli does not lay out text on a canvas: while a page lies flat it is normal DOM with selection and links, and it is captured into a texture only to be bent.

**Status: early.** Only the capture module exists so far. The page-turn renderer and the `<le-pli>` component are not written yet.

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
