// le-pli/vue: <LePli> and <LePliPage>. Inside they are the web component (<le-pli>, <le-pli-page>): this file only gives
// it Vue's manners. Props go to the element as its attributes, the same on a server as in the browser; its DOM events
// come out as Vue's (`@page-change`, `v-model:page`); the pages are Vue's own, never moved or rewritten by the book.
// Rendered on a server, the book is in its place before any script has loaded (le-pli/boot).
import { defineComponent, h, onMounted, ref, type PropType, type VNode } from 'vue';
import { define, type Direction, type Display, type Hand, type Interaction, type JumpOptions, type LePliElement, type LePliPageElement, type Look } from './index';
import { BOOT_CSS, bootScript } from './boot';

export type { Direction, Display, Hand, Interaction, JumpOptions, LePliElement, LePliPageElement, Look };

// In the browser the elements are registered as soon as this is loaded: a book Vue makes is a book at once.
if (typeof customElements !== 'undefined') define();

export interface PageChange { page: number; previous: number; reason: 'turn' | 'set' | 'jump' }
export interface TurnStart { direction: Direction; leaf: number }
export interface TurnEnd { direction: Direction; leaf: number; turned: boolean }

/** true: there (a bare attribute); false, null, undefined: not there; anything else as it reads. */
const written = (value: unknown): string | undefined => (value === true ? '' : value === false || value === null || value === undefined ? undefined : String(value));
/** camelCase → kebab-case, as the element's attributes are named. */
const attribute = (name: string): string => name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

const text = { type: String, default: undefined }, number = { type: Number, default: undefined }, either = { type: [String, Number] as PropType<string | number>, default: undefined };
// (Vue turns a prop of type Boolean that is left out into false; these three stay undefined, which is the same here.)
const flag = { type: Boolean, default: undefined };

/** Props that are attributes of <le-pli>. */
const ATTRIBUTES = {
  /** The page the book is open at (0-based). The book goes there when this changes; `v-model:page` follows it. */
  page: number,
  display: { type: String as PropType<Display>, default: undefined },
  /** The paper of the pages: newspaper, book, magazine, card, or hard. */
  paper: text,
  interaction: { type: String as PropType<Interaction>, default: undefined },
  tapToTurn: flag, scrollThrough: flag,
  /** One page shown: how far the other half is raised, degrees (180: flat). */
  opening: number,
  showThrough: number,
  /** The shade by the spine, 0 to 1, or 'none'. Left out: by the paper. */
  gutter: { type: [Number, String] as PropType<number | 'none'>, default: undefined },
  /** A ready-made hard cover, once any of these four is given. */
  coverTitle: text, coverAuthor: text, coverColor: text, coverBack: text,
  /** A colour, or the class of the paper glued inside the covers. */
  endpaper: text,
  /** How far the boards reach past the pages, and how thick they are: px, or '2.5%' of the page's width. */
  coverInset: either, coverThickness: either,
  /** Where a closed book lies in a spread: in the middle (default) or beside the spine. */
  closedPosition: { type: String as PropType<'center' | 'side'>, default: undefined },
  /** Page numbers: true from 1, or the number to begin with. */
  pageNumbers: { type: [Boolean, Number] as PropType<boolean | number>, default: undefined },
  perspective: number,
  /** Width / height of a page: 0.75, or '3/4'. */
  aspect: either,
  /** Space kept free round the pages for a lifted sheet: px, or as CSS padding ('34px 16px'). */
  room: either,
};

export const LePli = defineComponent({
  name: 'LePli',
  inheritAttrs: false, // (there are three roots: what is not a prop goes to the book)
  props: {
    ...ATTRIBUTES,
    /** Light and shadow, over the defaults. */
    look: { type: Object as PropType<Partial<Look>>, default: undefined },
    /** Rendered on a server: the book in its place before the scripts have loaded (a few rules and a small script beside it). */
    boot: { type: Boolean, default: true },
    /** For that script and those rules, where the site's content security policy asks for one. */
    nonce: text,
  },
  emits: {
    pageChange: (_change: PageChange) => true,
    turnStart: (_turn: TurnStart) => true,
    turnEnd: (_turn: TurnEnd) => true,
    'update:page': (_page: number) => true,
  },
  setup(props, { emit, slots, expose, attrs: given }) {
    const el = ref<LePliElement | null>(null);
    // The start beside the book is there on a server and until this is mounted: the same markup on both sides while the
    // server's is taken over. The book keeps its place among the three either way.
    const early = ref(true);
    onMounted(() => { early.value = false; });
    const own = <T>(tell: (detail: T) => void) => (e: Event): void => { if (e.target === el.value) tell((e as CustomEvent<T>).detail); }; // (not a book inside a page of this one)
    const heard = {
      onPagechange: own<PageChange>(d => { emit('pageChange', d); emit('update:page', d.page); }),
      onTurnstart: own<TurnStart>(d => emit('turnStart', d)),
      onTurnend: own<TurnEnd>(d => emit('turnEnd', d)),
    };
    expose({
      /** The element itself. */
      get element() { return el.value; },
      next: (hand?: Hand) => el.value?.next(hand) ?? false,
      prev: (hand?: Hand) => el.value?.prev(hand) ?? false,
      goToPage: (page: number, options?: JumpOptions) => el.value?.goToPage(page, options) ?? false,
    });
    return (): (VNode | null)[] => {
      // `^`: as an attribute, whatever properties the element has. An attribute taken away is the element's default again.
      const attrs: Record<string, unknown> = {};
      for (const name of Object.keys(ATTRIBUTES) as (keyof typeof ATTRIBUTES)[]) attrs[`^${attribute(name)}`] = written(props[name]);
      const book = h('le-pli', { ...given, key: 'book', ref: el, ...attrs, '.look': props.look ?? {}, ...heard }, slots.default?.());
      const start = early.value && props.boot;
      return [
        start ? h('style', { key: 'rules', nonce: props.nonce, innerHTML: BOOT_CSS }) : null,
        book,
        start ? h('script', { key: 'start', nonce: props.nonce, innerHTML: bootScript() }) : null,
      ];
    };
  },
});

export const LePliPage = defineComponent({
  name: 'LePliPage',
  props: {
    /** This page's own paper, where it is not the book's. */
    paper: text,
    /** A cover: the first and the last page of a hard-bound book. */
    cover: flag,
    /** Glued to the inside of the cover, as an endpaper is. */
    pasted: flag,
  },
  setup(props, { slots }) {
    return (): VNode => h('le-pli-page', { '^paper': written(props.paper), '^cover': written(props.cover), '^pasted': written(props.pasted) }, slots.default?.());
  },
});
