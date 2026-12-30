export interface Chapter { id: string; title: string; body?: string; linear?: string; properties?: string; head?: string; raw?: string; sub?: [string, string][] }
export function zip(files: [string, string | Uint8Array][]): Buffer;
export function epub(o: { title: string; chapters: Chapter[]; files?: Record<string, string | Uint8Array>; metadata?: string; lang?: string; dir?: string }): Buffer;
export function sample(): Buffer;
