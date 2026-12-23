const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = __dirname, allow = new Set(['prototype','assets','captures','motion-assets']);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.json':'application/json','.ogg':'audio/ogg','.pdf':'application/pdf'};
const args = process.argv.slice(2), port = args.includes('--port') ? Number(args[args.indexOf('--port')+1]) : 4173;
http.createServer((req,res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405,{Allow:'GET, HEAD'}); return res.end(); }
  let pathname;
  try { pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname); }
  catch { res.writeHead(400); return res.end(); }
  if(pathname==='/'||pathname==='/prototype/') pathname='/prototype/index.html';
  const p=path.resolve(root,'.'+pathname);
  const segment=pathname.split('/')[1];
  if(!p.startsWith(root+path.sep)||!allow.has(segment)) {
    res.writeHead(404); return res.end();
  }
  fs.stat(p,(err,s) => {
    if(err||!s.isFile()){res.writeHead(404);return res.end();}
    const headers={'Content-Type':types[path.extname(p)]||'application/octet-stream','Content-Length':s.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
    res.writeHead(200,headers);
    if(req.method==='HEAD') return res.end();
    fs.createReadStream(p).pipe(res);
  });
}).listen(port,'127.0.0.1',()=>console.log('Bookhaven lab',port));
