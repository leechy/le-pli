// A small React application with a book in it, for tests/react: rendered in the browser, or on a server and taken over.
// Nothing here touches the document: the tests render it in Node too.
import { createElement as h, useEffect, useRef, useState } from 'react';
import { LePli, LePliPage, type LePliElement } from 'le-pli/react';

export interface Handle { log: string[]; book: LePliElement | null; setPage(n: number): void; setWords(s: string): void; setCount(n: number): void; setTitle(s: string | undefined): void; setDisplay(s: 'single' | 'spread' | undefined): void }

export function App({ start = 0, title }: { start?: number; title?: string }) {
  const [page, setPage] = useState(start), [words, setWords] = useState('first words'), [count, setCount] = useState(6), [cover, setTitle] = useState(title), [display, setDisplay] = useState<'single' | 'spread' | undefined>(undefined);
  const book = useRef<LePliElement>(null), log = useRef<string[]>([]);
  useEffect(() => { (window as unknown as { bookTest: Handle }).bookTest = { log: log.current, get book() { return book.current; }, setPage, setWords, setCount, setTitle, setDisplay }; });
  return h('div', { id: 'app' },
    h(LePli, {
      ref: book, page, className: 'book', coverTitle: cover, display, 'aria-label': 'A book',
      onPageChange: e => { log.current.push(`page ${e.previous}>${e.page} ${e.reason}`); setPage(e.page); },
      onTurnStart: e => log.current.push(`start ${e.direction}`), onTurnEnd: e => log.current.push(`end ${e.turned}`),
    }, Array.from({ length: count }, (_, i) => h(LePliPage, { key: i, className: 'leaf' },
      h('p', null, i === 2 ? words : `Page ${i}`),
      h('button', { onClick: () => log.current.push(`click ${i}`) }, 'press')))),
    h('p', { id: 'now' }, `open at ${page}`));
}
