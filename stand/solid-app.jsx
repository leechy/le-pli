// The same small application as stand/react-app.ts, in Solid: for tests/solid. Nothing here touches the document at import.
import { createSignal, For, onSettled } from 'solid-js';
import { LePli, LePliPage } from 'le-pli/solid';

export function App(props) {
  const [page, setPage] = createSignal(props.start ?? 0), [words, setWords] = createSignal('first words'), [count, setCount] = createSignal(6);
  const [cover, setTitle] = createSignal(props.title), [display, setDisplay] = createSignal(undefined);
  let book = null; const log = [];
  onSettled(() => {
    window.bookTest = { log, get book() { return book; }, setPage: n => setPage(n), setWords: s => setWords(s), setCount: n => setCount(n), setTitle: s => setTitle(s), setDisplay: s => setDisplay(s) };
  });
  const numbers = () => Array.from({ length: count() }, (_, i) => i);
  // (An item is the number itself or a function giving it, by the version of Solid.)
  const of = i => (typeof i === 'function' ? i() : i);
  return (
    <div id="app">
      <LePli ref={e => { book = e; }} page={page()} class="book" coverTitle={cover()} display={display()} aria-label="A book"
        onPageChange={e => { log.push(`page ${e.previous}>${e.page} ${e.reason}`); setPage(e.page); }}
        onTurnStart={e => log.push(`start ${e.direction}`)} onTurnEnd={e => log.push(`end ${e.turned}`)}>
        <For each={numbers()}>{i => <LePliPage class="leaf"><p>{of(i) === 2 ? words() : `Page ${of(i)}`}</p><button onClick={() => log.push(`click ${of(i)}`)}>press</button></LePliPage>}</For>
      </LePli>
      <p id="now">open at {page()}</p>
    </div>
  );
}
/** The application as a function to render: for a server, which has no JSX of its own here. */
export const make = props => () => <App {...props} />;
