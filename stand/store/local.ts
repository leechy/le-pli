import type { Recording } from '../recording';
import type { Store } from './store';

async function post(set: string, value: unknown): Promise<void> {
  let res: Response;
  try { res = await fetch(`/__stand/${set}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }); }
  catch (e) { throw new Error(`could not reach the local store: ${(e as Error).message}`); }
  if (!res.ok) throw new Error(`local store refused (${res.status}): ${await res.text()}`);
}

/** Store backed by the dev server (stand/dev-store-plugin.ts): files in stand/data/. */
export function localStore(): Store {
  return {
    saveRecording: r => post('recordings', r),
    saveReview: r => post('reviews', r),
    saveCheck: c => post('checks', c),
    async listRecordings() {
      const res = await fetch('/__stand/recordings');
      if (!res.ok) throw new Error(`local store refused (${res.status})`);
      return (await res.json()) as Recording[];
    },
  };
}
