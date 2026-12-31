// le-pli for React: <LePli> and <LePliPage>. Inside they are the web component (<le-pli>, <le-pli-page>): this file only
// gives it React's manners. Properties go to the element as its attributes, the same on a server as in the browser; its
// DOM events come out as `on…` functions; the pages are React's own children, never moved or rewritten by the book.
// Rendered on a server, the book is in its place before any script has loaded (le-pli/boot).
import { createElement, forwardRef, Fragment, useEffect, useImperativeHandle, useRef, useSyncExternalStore, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { define, type Direction, type Display, type Hand, type Interaction, type JumpOptions, type LePliElement, type LePliPageElement, type Look } from 'le-pli';
import { BOOT_CSS, bootScript } from 'le-pli/boot';

export type { Direction, Display, Hand, Interaction, JumpOptions, LePliElement, LePliPageElement, Look };

// In the browser the elements are registered as soon as this is loaded: a book React makes is a book at once.
if (typeof customElements !== 'undefined') define();

export interface PageChange { page: number; previous: number; reason: 'turn' | 'set' | 'jump' }
export interface TurnStart { direction: Direction; leaf: number }
export interface TurnEnd { direction: Direction; leaf: number; turned: boolean }

type Html<T> = Omit<HTMLAttributes<T>, 'children' | 'className' | 'style'>;

export interface LePliProps extends Html<LePliElement> {
  children?: ReactNode; className?: string; style?: CSSProperties;
  /** The page the book is open at (0-based). The book goes there when this changes; `onPageChange` tells of every change. */
  page?: number;
  display?: Display;
  /** The paper of the pages: newspaper, book, magazine, card, or hard. */
  paper?: string;
  interaction?: Interaction;
  tapToTurn?: boolean;
  scrollThrough?: boolean;
  /** One page shown: how far the other half is raised, degrees (180: flat). */
  opening?: number;
  showThrough?: number;
  /** The shade by the spine, 0 to 1, or 'none'. Left out: by the paper. */
  gutter?: number | 'none';
  /** A ready-made hard cover, once any of these four is given. */
  coverTitle?: string; coverAuthor?: string; coverColor?: string; coverBack?: string;
  /** A colour, or the class of the paper glued inside the covers. */
  endpaper?: string;
  /** How far the boards reach past the pages, and how thick they are: px, or '2.5%' of the page's width. */
  coverInset?: string | number; coverThickness?: string | number;
  /** Where a closed book lies in a spread: in the middle (default) or beside the spine. */
  closedPosition?: 'center' | 'side';
  /** Page numbers: true from 1, or the number to begin with. */
  pageNumbers?: boolean | number;
  perspective?: number;
  /** Width / height of a page: 0.75, or '3/4'. */
  aspect?: number | string;
  /** Space kept free round the pages for a lifted sheet: px, or as CSS padding ('34px 16px'). */
  room?: string | number;
  /** Light and shadow, over the defaults. */
  look?: Partial<Look>;
  onPageChange?: (change: PageChange) => void;
  onTurnStart?: (turn: TurnStart) => void;
  onTurnEnd?: (turn: TurnEnd) => void;
  /** Rendered on a server: the book in its place before the scripts have loaded (a few rules and a small script beside it). Default true. */
  boot?: boolean;
  /** For that script and those rules, where the site's content security policy asks for one. */
  nonce?: string;
}

/** Properties that are attributes of <le-pli>, by their names there. */
const ATTRIBUTES = {
  page: 'page', display: 'display', paper: 'paper', interaction: 'interaction', tapToTurn: 'tap-to-turn', scrollThrough: 'scroll-through', opening: 'opening',
  showThrough: 'show-through', gutter: 'gutter', coverTitle: 'cover-title', coverAuthor: 'cover-author', coverColor: 'cover-color', coverBack: 'cover-back',
  endpaper: 'endpaper', coverInset: 'cover-inset', coverThickness: 'cover-thickness', closedPosition: 'closed-position', pageNumbers: 'page-numbers',
  perspective: 'perspective', aspect: 'aspect', room: 'room',
} as const satisfies Partial<Record<keyof LePliProps, string>>;
const OURS = new Set<string>([...Object.keys(ATTRIBUTES), 'children', 'className', 'look', 'onPageChange', 'onTurnStart', 'onTurnEnd', 'boot', 'nonce']);

/** true: there (a bare attribute); false, null, undefined: not there; anything else as it reads. */
const written = (value: unknown): string | undefined => (value === true ? '' : value === false || value === null || value === undefined ? undefined : String(value));
const never = (): (() => void) => () => {};

export const LePli = forwardRef<LePliElement, LePliProps>(function LePli(props, ref) {
  const el = useRef<LePliElement | null>(null);
  useImperativeHandle(ref, () => el.current!, []);
  // True on a server and while its markup is taken over; false for a book made in the browser, which needs no start of that kind.
  const fromServer = useSyncExternalStore(never, () => false, () => true);

  // The newest functions, without listening anew at every render.
  const said = useRef(props); said.current = props;
  useEffect(() => {
    const book = el.current!;
    const listen = (type: string, tell: (detail: never) => void): (() => void) => {
      const heard = (e: Event): void => { if (e.target === book) tell((e as CustomEvent).detail as never); }; // (not a book inside a page of this one)
      book.addEventListener(type, heard); return () => book.removeEventListener(type, heard);
    };
    const off = [
      listen('pagechange', (d: PageChange) => said.current.onPageChange?.(d)),
      listen('turnstart', (d: TurnStart) => said.current.onTurnStart?.(d)),
      listen('turnend', (d: TurnEnd) => said.current.onTurnEnd?.(d)),
    ];
    return () => { for (const f of off) f(); };
  }, []);
  // (An object: not an attribute.)
  const look = JSON.stringify(props.look ?? {});
  useEffect(() => { el.current!.look = JSON.parse(look) as Partial<Look>; }, [look]);

  const given: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) if (!OURS.has(name)) given[name] = value;
  for (const [name, attribute] of Object.entries(ATTRIBUTES)) given[attribute] = written(props[name as keyof typeof ATTRIBUTES]);
  // (`class`, not className: React before 19 does not translate it for a custom element. The start script marks the
  // book with an attribute of its own: nothing for React to mind.)
  const book = createElement('le-pli', { ...given, class: props.className, ref: el, suppressHydrationWarning: true }, props.children);
  // The start beside the book is there only on a server and while its markup is taken over. The book keeps its place
  // among the three either way: were the shape of this to change, React would make the book anew.
  const early = fromServer && props.boot !== false;
  return createElement(Fragment, null,
    early ? createElement('style', { nonce: props.nonce, dangerouslySetInnerHTML: { __html: BOOT_CSS } }) : null,
    book,
    early ? createElement('script', { nonce: props.nonce, suppressHydrationWarning: true, dangerouslySetInnerHTML: { __html: bootScript() } }) : null);
});

export interface LePliPageProps extends Html<LePliPageElement> {
  children?: ReactNode; className?: string; style?: CSSProperties;
  /** This page's own paper, where it is not the book's. */
  paper?: string;
  /** A cover: the first and the last page of a hard-bound book. */
  cover?: boolean;
  /** Glued to the inside of the cover, as an endpaper is. */
  pasted?: boolean;
}

export const LePliPage = forwardRef<LePliPageElement, LePliPageProps>(function LePliPage({ children, className, paper, cover, pasted, ...rest }, ref) {
  // (The book may be at work before React has taken a server's markup over, and it marks the pages it takes pictures of.)
  return createElement('le-pli-page', { ...rest, class: className, paper: written(paper), cover: written(cover), pasted: written(pasted), ref, suppressHydrationWarning: true }, children);
});
