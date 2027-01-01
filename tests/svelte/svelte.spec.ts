import { test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { suite } from '../frameworks/suite';

// Svelte's components are compiled, for a server otherwise than for the browser: the stand's own Vite does it here, as a
// site's would. (With hot reloading on, as the stand's server has it: Svelte's markup is not the same with and without,
// and the two sides have to agree.)
let vite: ViteDevServer;
test.beforeAll(async () => { vite = await createServer({ configFile: 'vite.stand.config.ts', cacheDir: 'node_modules/.vite-stand-ssr', appType: 'custom', server: { middlewareMode: true, ws: { port: 5300 + Number(process.env.TEST_PARALLEL_INDEX ?? 0) } } }); });
test.afterAll(async () => { await vite?.close(); });

suite({
  page: 'svelte-test.html', module: 'svelte-test.ts',
  async render(start) {
    const [{ render }, { default: App }] = await Promise.all([vite.ssrLoadModule('svelte/server'), vite.ssrLoadModule('/svelte-app.svelte')]);
    return (render as (c: unknown, o: { props: object }) => { body: string })(App, { props: { start } }).body;
  },
});
