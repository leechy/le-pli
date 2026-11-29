// Test bench: builds scenes from the lab fixture and hands results back to Playwright as PNG data URLs.
/// <reference types="vite/client" />
import { prepareCss, renderToImage, warmUp } from '../../src/capture/foreign-object';
// Imported raw: fetched as a page, Vite's dev server would inject its client script into the fragment.
import rawFragment from '../../lab/fixture/page.frag.html?raw';

const fragment = rawFragment.replace('pic.svg', '/lab/fixture/pic.svg');
const refHost = document.getElementById('ref')!, stage = document.getElementById('stage')!;

function makePage(host: HTMLElement): HTMLElement {
  const t = document.createElement('div'); t.innerHTML = fragment;
  const el = t.firstElementChild as HTMLElement; host.append(el); return el;
}
const ref = makePage(refHost);
await document.fonts.ready;
await Promise.all([...document.images].map(i => i.decode().catch(() => {})));

const harness = {
  /** foreignObject capture of the page as a PNG data URL, at devicePixelRatio. */
  /** Builds a second page in #stage whose image cannot be downloaded. */
  async buildBrokenImagePage(): Promise<void> {
    stage.replaceChildren();
    const img = makePage(stage).querySelector('img')!; img.src = '/lab/fixture/does-not-exist.png';
    await new Promise(r => { img.onerror = r; img.onload = r; });
  },
  async foImage(opts: { warm?: boolean; stage?: boolean } = {}): Promise<string> {
    const el = opts.stage ? (stage.firstElementChild as HTMLElement) : ref;
    const css = await prepareCss();
    if (opts.warm) await warmUp(el, css);
    const image = await renderToImage(el, { scale: devicePixelRatio, css });
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
    c.getContext('2d')!.drawImage(image, 0, 0);
    return c.toDataURL();
  },
};
export type Harness = typeof harness;
declare global { interface Window { harness: Harness } }
window.harness = harness;
document.title = 'ready';
