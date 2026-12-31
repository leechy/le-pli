// Books for the tests, made on the spot.
import { epub, sample } from '../../stand/epub/make.mjs';

export const SAMPLE = (): string => sample().toString('base64');
export const book = (o: Parameters<typeof epub>[0]): string => epub(o).toString('base64');

const WORDS = 'a leaf bends where the hand asks and lies down when the hand has gone while another waits its turn beneath with all its words in order and none of them the same as before'.split(' ');
/** `count` paragraphs of numbered words: none is like another, so a word lost or doubled shows. */
export const paragraphs = (chapter: number, count: number, words = 60): string[] =>
  Array.from({ length: count }, (_, k) => Array.from({ length: words + ((k * 17) % 40) }, (_, i) => (i % 5 ? WORDS[(i * 7 + k) % WORDS.length] : `${chapter}.${k}.${i}`)).join(' '));
export const chapter = (n: number, count: number, o: { words?: number } = {}): { id: string; title: string; body: string } =>
  ({ id: `c${n}`, title: `Chapter ${n}`, body: `<h1 id="top${n}">Chapter ${n}</h1>${paragraphs(n, count, o.words).map((t, k) => `<p id="p${n}-${k}">${t}</p>`).join('')}` });
