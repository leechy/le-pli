import type { Key } from '../i18n/en';

/** One card of the home page's capability grid. Its example page lives at /examples/<slug>/. */
export interface Capability {
  slug: string;
  titleKey: Key;
  textKey: Key;
}

export const capabilities: Capability[] = [
  { slug: 'spread', titleKey: 'cap.spread.title', textKey: 'cap.spread.text' },
  { slug: 'single', titleKey: 'cap.single.title', textKey: 'cap.single.text' },
  { slug: 'covers', titleKey: 'cap.covers.title', textKey: 'cap.covers.text' },
  { slug: 'backgrounds', titleKey: 'cap.backgrounds.title', textKey: 'cap.backgrounds.text' },
  { slug: 'album', titleKey: 'cap.album.title', textKey: 'cap.album.text' },
  { slug: 'parser', titleKey: 'cap.parser.title', textKey: 'cap.parser.text' },
];
