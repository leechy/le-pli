import { test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { suite } from '../frameworks/suite';

// Solid's JSX is compiled, for a server otherwise than for the browser: the stand's own Vite does it here, as a site's would.
let vite: ViteDevServer;
test.beforeAll(async () => { vite = await createServer({ configFile: 'vite.stand.config.ts', cacheDir: 'node_modules/.vite-stand-ssr', appType: 'custom', server: { middlewareMode: true, ws: { port: 5320 + Number(process.env.TEST_PARALLEL_INDEX ?? 0) } } }); });
test.afterAll(async () => { await vite?.close(); });

suite({
  page: 'solid-test.html', module: 'solid-test.jsx',
  async render(start) {
    const [web, { make }] = await Promise.all([vite.ssrLoadModule('@solidjs/web'), vite.ssrLoadModule('/solid-app.jsx')]);
    const { renderToString, generateHydrationScript } = web as { renderToString(f: () => unknown): string; generateHydrationScript(): string };
    // (Solid's own script for taking markup over goes into the head, as its <HydrationScript /> puts it.)
    return { body: renderToString((make as (p: object) => () => unknown)({ start })), head: generateHydrationScript() };
  },
});
