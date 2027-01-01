import type { Component, Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { Direction, Display, Hand, Interaction, JumpOptions, LePliElement, LePliPageElement, Look } from 'le-pli';

export type { Direction, Display, Hand, Interaction, JumpOptions, LePliElement, LePliPageElement, Look };

export interface PageChange { page: number; previous: number; reason: 'turn' | 'set' | 'jump' }
export interface TurnStart { direction: Direction; leaf: number }
export interface TurnEnd { direction: Direction; leaf: number; turned: boolean }

export interface LePliProps extends Omit<HTMLAttributes<LePliElement>, 'children'> {
  children?: Snippet;
  /** The element itself, with its methods (`next()`, `prev()`, `goToPage()`): `bind:element`. */
  element?: LePliElement;
  /** The page the book is open at (0-based). The book goes there when this changes; `bind:page` follows it. */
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
  onpagechange?: (change: PageChange) => void;
  onturnstart?: (turn: TurnStart) => void;
  onturnend?: (turn: TurnEnd) => void;
  /** Rendered on a server: the book in its place before the scripts have loaded (a few rules and a small script beside it). Default true. */
  boot?: boolean;
  /** For that script and those rules, where the site's content security policy asks for one. */
  nonce?: string;
}
export interface LePliPageProps extends Omit<HTMLAttributes<LePliPageElement>, 'children'> {
  children?: Snippet;
  element?: LePliPageElement;
  /** This page's own paper, where it is not the book's. */
  paper?: string;
  /** A cover: the first and the last page of a hard-bound book. */
  cover?: boolean;
  /** Glued to the inside of the cover, as an endpaper is. */
  pasted?: boolean;
}

export declare const LePli: Component<LePliProps, {}, 'page' | 'element'>;
export declare const LePliPage: Component<LePliPageProps, {}, 'element'>;
