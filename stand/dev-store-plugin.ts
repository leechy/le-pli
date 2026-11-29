// Vite dev-server plugin: the local store. Gestures recorded on the stand are written into stand/data/, inside the repository.
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { validateCheck, validateRecording, validateReview } from './recording';

const DATA = path.resolve(import.meta.dirname, 'data');
const SETS: Record<string, (v: unknown) => string | null> = { recordings: validateRecording, reviews: validateReview, checks: validateCheck };
const MAX_BODY = 1_000_000;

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
            ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { createdAt: string })
            : [];
          all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)); // newest first
          return reply(200, JSON.stringify(all), 'application/json');
        }
        if (req.method !== 'POST') return reply(405, 'use GET or POST');
        let body = '', tooBig = false;
        req.on('data', chunk => { body += chunk; if (body.length > MAX_BODY) { tooBig = true; req.destroy(); } });
        req.on('end', () => {
          if (tooBig) return reply(413, 'body too large');
          let value: unknown;
          try { value = JSON.parse(body); } catch { return reply(400, 'body is not JSON'); }
          const reason = validate(value);
          if (reason) return reply(400, reason);
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, `${(value as { id: string }).id}.json`), JSON.stringify(value, null, 1) + '\n'); // the id is validated: [a-z0-9-] only
          reply(204);
        });
      });
    },
  };
}
