// le-pli/solid: <LePli> and <LePliPage> for Solid 2. Inside they are the web component (<le-pli>, <le-pli-page>): this
// file only gives it Solid's manners. Props go to the element as its attributes, the same on a server as in the browser;
// its DOM events come out as `on…` functions; the pages are Solid's own, never moved or rewritten by the book.
// Rendered on a server, the book is in its place before any script has loaded (le-pli/boot).
// This file is JSX as it was written: whoever uses it compiles it, for the browser or for a server, as their own.
import { createSignal, omit, onSettled, Show } from 'solid-js';
import { define } from 'le-pli';
import { BOOT_CSS, bootScript } from 'le-pli/boot';

// In the browser the elements are registered as soon as this is loaded: a book Solid makes is a book at once.
if (typeof customElements !== 'undefined') define();

/** true: there (a bare attribute); false, null, undefined: not there; anything else as it reads. */
const written = value => (value === true ? '' : value === false || value === null || value === undefined ? null : String(value));

const OURS = ['children', 'ref', 'page', 'display', 'paper', 'interaction', 'tapToTurn', 'scrollThrough', 'opening', 'showThrough', 'gutter', 'coverTitle', 'coverAuthor',
  'coverColor', 'coverBack', 'endpaper', 'coverInset', 'coverThickness', 'closedPosition', 'pageNumbers', 'perspective', 'aspect', 'room', 'look',
  'onPageChange', 'onTurnStart', 'onTurnEnd', 'boot', 'nonce'];

export function LePli(props) {
  const rest = omit(props, ...OURS);
  let el;
  // The start beside the book is there on a server and until this has settled in the browser: the same markup on both
  // sides while the server's is taken over.
  const [early, setEarly] = createSignal(true);
  onSettled(() => { setEarly(false); });
  const start = () => early() && props.boot !== false;
  const own = tell => e => { if (e.target === el) tell(e.detail); }; // (not a book inside a page of this one)
  return (
    <>
      <Show when={start()}><style nonce={props.nonce} innerHTML={BOOT_CSS} /></Show>
      <le-pli
        ref={[e => { el = e; }, props.ref]} {...rest}
        page={written(props.page)} display={written(props.display)} paper={written(props.paper)} interaction={written(props.interaction)}
        tap-to-turn={written(props.tapToTurn)} scroll-through={written(props.scrollThrough)} opening={written(props.opening)}
        show-through={written(props.showThrough)} gutter={written(props.gutter)} cover-title={written(props.coverTitle)}
        cover-author={written(props.coverAuthor)} cover-color={written(props.coverColor)} cover-back={written(props.coverBack)}
        endpaper={written(props.endpaper)} cover-inset={written(props.coverInset)} cover-thickness={written(props.coverThickness)}
        closed-position={written(props.closedPosition)} page-numbers={written(props.pageNumbers)} perspective={written(props.perspective)}
        aspect={written(props.aspect)} room={written(props.room)}
        prop:look={props.look ?? {}}
        onPagechange={own(d => props.onPageChange?.(d))} onTurnstart={own(d => props.onTurnStart?.(d))} onTurnend={own(d => props.onTurnEnd?.(d))}
      >{props.children}</le-pli>
      <Show when={start()}><script nonce={props.nonce} innerHTML={bootScript()} /></Show>
    </>
  );
}

export function LePliPage(props) {
  const rest = omit(props, 'children', 'paper', 'cover', 'pasted');
  return <le-pli-page {...rest} paper={written(props.paper)} cover={written(props.cover)} pasted={written(props.pasted)}>{props.children}</le-pli-page>;
}
