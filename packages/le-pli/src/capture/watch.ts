// Change detection for the foreignObject path, where the browser gives no "this element repainted" signal.

/**
 * Calls `onChange` (coalesced by `delayMs`) when the element's DOM, size, images or the document's fonts change.
 * States that are not in the DOM (hover, selection) are not detected. Returns a stop function.
 */
export function watchElement(el: HTMLElement, onChange: () => void, delayMs = 100): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (el.isConnected) onChange(); }, delayMs);
  };

  const mutations = new MutationObserver(schedule);
  mutations.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });

  let firstResize = true; // ResizeObserver always reports once right after observe()
  const resizes = new ResizeObserver(() => { if (firstResize) firstResize = false; else schedule(); });
  resizes.observe(el);

  el.addEventListener('load', schedule, true); // image loads do not bubble: listen in the capture phase
  const fonts = el.ownerDocument.fonts;
  fonts.addEventListener('loadingdone', schedule);

  return () => {
    clearTimeout(timer);
    mutations.disconnect(); resizes.disconnect();
    el.removeEventListener('load', schedule, true);
    fonts.removeEventListener('loadingdone', schedule);
  };
}

/** Calls `onChange` (coalesced) when stylesheets are added to, removed from or edited in the document head. */
export function watchStyles(doc: Document, onChange: () => void, delayMs = 100): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (): void => { clearTimeout(timer); timer = setTimeout(onChange, delayMs); };
  const isStyle = (n: Node): boolean => n instanceof HTMLStyleElement || (n instanceof HTMLLinkElement && n.rel === 'stylesheet');
  const observer = new MutationObserver(records => {
    if (records.some(r => isStyle(r.target) || (r.target.parentNode && isStyle(r.target.parentNode))
      || [...r.addedNodes, ...r.removedNodes].some(isStyle))) schedule();
  });
  observer.observe(doc.head, { subtree: true, childList: true, attributes: true, characterData: true });
  // A <link rel=stylesheet> finished loading. Loads of images and other resources pass through here too: ignore them.
  const onLoad = (e: Event): void => { if (e.target instanceof Node && isStyle(e.target)) schedule(); };
  doc.addEventListener('load', onLoad, true);
  return () => { clearTimeout(timer); observer.disconnect(); doc.removeEventListener('load', onLoad, true); };
}
