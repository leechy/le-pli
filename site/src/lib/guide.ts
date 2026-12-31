// The guide's pages, in order, in a language (English where the language has none yet).
import { getCollection, type CollectionEntry } from 'astro:content';
import { defaultLocale, type Locale } from '../i18n';

export type GuideEntry = CollectionEntry<'guide'>;
export interface GuidePageInfo { name: string; path: string; entry: GuideEntry }

/** The first page is the guide's own address. */
export const FIRST = 'start';
const nameOf = (entry: GuideEntry): string => entry.id.split('/')[1];
const pathOf = (name: string): string => (name === FIRST ? '/guide/' : `/guide/${name}/`);

export async function guidePages(locale: Locale): Promise<GuidePageInfo[]> {
  const all = await getCollection('guide');
  const of = (l: string): GuideEntry[] => all.filter((e) => e.id.startsWith(`${l}/`));
  const own = new Map(of(locale).map((e) => [nameOf(e), e]));
  return of(defaultLocale)
    .sort((a, b) => a.data.order - b.data.order)
    .map((e) => ({ name: nameOf(e), path: pathOf(nameOf(e)), entry: own.get(nameOf(e)) ?? e }));
}

export async function guidePaths(): Promise<{ params: { slug: string | undefined }; props: { name: string } }[]> {
  return (await guidePages(defaultLocale)).map((p) => ({ params: { slug: p.name === FIRST ? undefined : p.name }, props: { name: p.name } }));
}
