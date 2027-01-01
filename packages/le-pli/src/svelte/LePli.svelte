<!--
  le-pli/svelte: <LePli>. Inside it is the web component <le-pli>: this file only gives it Svelte's manners. Props go to
  the element as its attributes, the same on a server as in the browser; its DOM events come out as functions
  (`onpagechange`…), `bind:page` follows the book; the pages are Svelte's own, never moved or rewritten by the book.
  Rendered on a server, the book is in its place before any script has loaded (le-pli/boot).
-->
<script>
  import { onMount } from 'svelte';
  import { define } from 'le-pli';
  import { BOOT_CSS, bootScript } from 'le-pli/boot';

  // In the browser the elements are registered as soon as this is loaded: a book Svelte makes is a book at once.
  if (typeof customElements !== 'undefined') define();

  let {
    children, element = $bindable(), page = $bindable(), look, boot = true, nonce,
    onpagechange, onturnstart, onturnend,
    display, paper, interaction, tapToTurn, scrollThrough, opening, showThrough, gutter,
    coverTitle, coverAuthor, coverColor, coverBack, endpaper, coverInset, coverThickness, closedPosition, pageNumbers,
    perspective, aspect, room,
    ...rest
  } = $props();

  /** true: there (a bare attribute); false, null, undefined: not there; anything else as it reads. */
  const written = value => (value === true ? '' : value === false || value === null || value === undefined ? undefined : String(value));
  // By the names the element's attributes have. (Set here, not in the markup: Svelte would set those the element has a
  // property for as properties, and one taken away would not be the element's default again.)
  const attributes = $derived({
    page: written(page), display: written(display), paper: written(paper), interaction: written(interaction), 'tap-to-turn': written(tapToTurn),
    'scroll-through': written(scrollThrough), opening: written(opening), 'show-through': written(showThrough), gutter: written(gutter),
    'cover-title': written(coverTitle), 'cover-author': written(coverAuthor), 'cover-color': written(coverColor), 'cover-back': written(coverBack),
    endpaper: written(endpaper), 'cover-inset': written(coverInset), 'cover-thickness': written(coverThickness), 'closed-position': written(closedPosition),
    'page-numbers': written(pageNumbers), perspective: written(perspective), aspect: written(aspect), room: written(room),
  });
  /** As attributes, whatever properties the element has. (An attachment: it runs again when what it reads has changed.) */
  function asAttributes(node) {
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined) node.removeAttribute(name); else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    }
  }
  $effect(() => { if (element) element.look = look ?? {}; }); // (an object: not an attribute)

  // The start beside the book is there on a server and until this is mounted: the same markup on both sides while the
  // server's is taken over.
  let early = $state(true);
  onMount(() => { early = false; });
  // (The closing tags below are written in two pieces: Svelte's own tools look for them in this file as text.)
  const given = $derived(nonce ? ` nonce="${String(nonce).replace(/"/g, '&quot;')}"` : '');

  // (Not a book inside a page of this one.)
  const own = tell => e => { if (e.target === element) tell(e.detail); };
  const changed = own(d => { page = d.page; onpagechange?.(d); });
  const started = own(d => onturnstart?.(d));
  const ended = own(d => onturnend?.(d));
</script>

{@html early && boot ? `<style${given}>${BOOT_CSS}</` + `style>` : ''}<le-pli
  bind:this={element} {...rest} {...(typeof window === 'undefined' ? attributes : {})} {@attach asAttributes}
  onpagechange={changed} onturnstart={started} onturnend={ended}>{@render children?.()}</le-pli>{@html early && boot ? `<script${given}>${bootScript()}</` + `script>` : ''}
