const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = fs.realpathSync(__dirname), allow = new Set(['prototype','assets','captures','motion-assets']);
function allowedFile(candidate){
  const relative=path.relative(root,candidate);
  return !path.isAbsolute(relative)&&allow.has(relative.split(path.sep)[0]);
}
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.json':'application/json','.ogg':'audio/ogg','.pdf':'application/pdf'};
const args = process.argv.slice(2), port = args.includes('--port') ? Number(args[args.indexOf('--port')+1]) : 4173;
http.createServer((req,res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405,{Allow:'GET, HEAD'}); return res.end(); }
  let pathname;
  try { pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname); }
  catch { res.writeHead(400); return res.end(); }
  if(pathname==='/'||pathname==='/prototype/') pathname='/prototype/index.html';
  const p=path.resolve(root,'.'+pathname);
  if(pathname.includes('\0')){res.writeHead(400);return res.end();}
  if(!allow.has(pathname.split('/')[1])||!allowedFile(p)) {res.writeHead(404); return res.end();}
  // URL decoding and symlinks can change the first directory; authorize the actual target.
  fs.realpath(p,(resolveError,canonical)=>{
    if(resolveError||!allowedFile(canonical)){res.writeHead(404);return res.end();}
    fs.stat(canonical,(err,s) => {
      if(err||!s.isFile()){res.writeHead(404);return res.end();}
      const headers={'Content-Type':types[path.extname(canonical)]||'application/octet-stream','Content-Length':s.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
      res.writeHead(200,headers);
      if(req.method==='HEAD') return res.end();
      fs.createReadStream(canonical).pipe(res);
    });
  });
}).listen(port,'127.0.0.1',()=>console.log('Bookhaven lab',port));
