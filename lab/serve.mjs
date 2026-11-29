import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(import.meta.dirname, '..');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
// `hook(req,res)` may handle a request itself (return true) before the static file lookup.
export function serve(port=0,hook){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ if(hook&&hook(q,r))return; const f=path.join(root,decodeURIComponent(q.url.split('?')[0])); if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('nf');} r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}); s.listen(port,'127.0.0.1',()=>res({port:s.address().port,close:()=>s.close()}));});}
if (process.argv[1]===import.meta.filename) serve(8080).then(s=>console.log('http://127.0.0.1:'+s.port));
