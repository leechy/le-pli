import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1840, height: 860 } });
const names = process.argv.slice(2);
await p.setContent(`<body style="margin:0;display:flex;gap:10px;background:#333;font:14px sans-serif;color:#fff">${names.map(n => `<div><div style="padding:4px">${n}</div><img src="data:image/png;base64,${fs.readFileSync('lab/out/'+n+'.png').toString('base64')}" style="width:600px;display:block"></div>`).join('')}`);
await p.waitForLoadState('networkidle'); await p.screenshot({ path: 'lab/out/montage.png' }); await b.close();
