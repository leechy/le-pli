// The same small application as stand/react-app.ts, in Vue: for tests/vue. Nothing here touches the document at import.
import { defineComponent, h, onMounted, ref } from 'vue';
import { LePli, LePliPage, type LePliElement, type PageChange } from 'le-pli/vue';

export const App = defineComponent({
  props: { start: { type: Number, default: 0 }, title: { type: String, default: undefined } },
  setup(props) {
    const page = ref(props.start), words = ref('first words'), count = ref(6), cover = ref(props.title), display = ref<'single' | 'spread' | undefined>(undefined);
    const book = ref<{ element: LePliElement | null } | null>(null), log: string[] = [];
    onMounted(() => {
      Object.assign(window, { bookTest: {
        log, get book() { return book.value?.element ?? null; },
        setPage: (n: number) => { page.value = n; }, setWords: (s: string) => { words.value = s; }, setCount: (n: number) => { count.value = n; }, setTitle: (s: string | undefined) => { cover.value = s; }, setDisplay: (s: 'single' | 'spread' | undefined) => { display.value = s; },
      } });
    });
    return () => h('div', { id: 'app' }, [
      h(LePli, {
        ref: book, page: page.value, class: 'book', coverTitle: cover.value, display: display.value, 'aria-label': 'A book',
        onPageChange: (e: PageChange) => { log.push(`page ${e.previous}>${e.page} ${e.reason}`); page.value = e.page; },
        onTurnStart: e => log.push(`start ${e.direction}`), onTurnEnd: e => log.push(`end ${e.turned}`),
      }, () => Array.from({ length: count.value }, (_, i) => h(LePliPage, { key: i, class: 'leaf' }, () => [
        h('p', null, i === 2 ? words.value : `Page ${i}`),
        h('button', { onClick: () => log.push(`click ${i}`) }, 'press'),
      ]))),
      h('p', { id: 'now' }, `open at ${page.value}`),
    ]);
  },
});
