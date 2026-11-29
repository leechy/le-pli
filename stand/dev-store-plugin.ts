// Vite dev-server plugin: the local store. Gestures recorded on the stand are written into stand/data/, inside the repository.
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { validateCheck, validateRecording, validateReview } from './recording';

const DATA = path.resolve(import.meta.dirname, 'data');
const SETS: Record<string, (v: unknown) => string | null> = { recordings: validateRecording, reviews: validateReview, checks: validateCheck };
const MAX_BODY = 2_000_000; // an 8000-event recording is about 1 MB of JSON

export function devStore(): Plugin {
  return {
    name: 'le-pli-stand-store',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/__stand\/([a-z]+)\/?(?:\?.*)?$/.exec(req.url ?? '');
        const validate = match && SETS[match[1]];
        if (!match || !validate) return next();
        const dir = path.join(DATA, match[1]);
        const reply = (status: number, body = '', type = 'text/plain; charset=utf-8'): void => { res.writeHead(status, body ? { 'content-type': type } : {}); res.end(body); };
        if (req.method === 'GET') {
          const all = fs.existsSync(dir)
            ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => {
                // One damaged or hand-edited file must not hide all the others.
                try { const v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { createdAt: string }; return validate(v) ? [] : [v]; } catch { return []; }
              })
            : [];
          all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)); // newest first
          return reply(200, JSON.stringify(all), 'application/json');
        }
        if (req.method !== 'POST') return reply(405, 'use GET or POST');
        // Any page open in the developer's browser can reach this server. A JSON content type forces a CORS preflight
        // (which this server does not answer) on cross-site requests, and a foreign Origin is refused outright.
        if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reply(415, 'send application/json');
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return reply(403, 'cross-site writes are refused');
        const chunks: Buffer[] = []; let received = 0, tooBig = false;
        req.on('data', (chunk: Buffer) => { received += chunk.length; if (received > MAX_BODY) tooBig = true; else chunks.push(chunk); });
        req.on('end', () => {
          if (tooBig) return reply(413, 'body too large');
          const body = Buffer.concat(chunks).toString('utf8');
          let value: unknown;
          try { value = JSON.parse(body); } catch { return reply(400, 'body is not JSON'); }
          const reason = validate(value);
          if (reason) return reply(400, reason);
          fs.mkdirSync(dir, { recursive: true });
          // The id is validated ([a-z0-9-] only). Create-only, like the hosted store: an existing file is never replaced.
          try { fs.writeFileSync(path.join(dir, `${(value as { id: string }).id}.json`), JSON.stringify(value, null, 1) + '\n', { flag: 'wx' }); }
          catch (e) { return (e as NodeJS.ErrnoException).code === 'EEXIST' ? reply(409, 'already saved') : reply(500, (e as Error).message); }
          reply(204);
        });
      });
    },
  };
}
