// The parts of foliate-js this package uses. It ships no types and calls its API unstable: only foliate.ts may import it.
declare module 'foliate-js/view.js' { export function makeBook(file: File | Blob | string): Promise<unknown> }
declare module 'foliate-js/paginator.js' { export {} }
declare module 'foliate-js/fixed-layout.js' { export {} }
declare module 'foliate-js/epubcfi.js' {
  export const isCFI: RegExp;
  export function parse(cfi: string): unknown;
  export function fromRange(range: Range): string;
  export function toRange(doc: Document, parts: unknown): Range;
  export function joinIndir(...cfis: string[]): string;
  export const fake: { fromIndex(index: number): string; toIndex(parts: unknown): number };
}
declare module 'foliate-js/progress.js' {
  export class TOCProgress {
    init(o: { toc: unknown[]; ids: unknown[]; splitHref(href: string): unknown; getFragment(doc: Document, id: unknown): Node | null }): Promise<void>;
    getProgress(index: number, range?: Range): unknown;
  }
}
