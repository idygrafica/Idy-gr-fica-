import http from 'node:http';
import {readFileSync, realpathSync, statSync} from 'node:fs';
import {resolve, extname, sep} from 'node:path';
import {execFileSync} from 'node:child_process';

const root = realpathSync(process.cwd());
const config = JSON.parse(execFileSync('python3', ['-c',
  "import json,tomllib;print(json.dumps(tomllib.load(open('netlify.toml','rb'))))"
], {cwd:root, encoding:'utf8'}));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.mp4':'video/mp4','.woff2':'font/woff2','.xml':'application/xml','.txt':'text/plain'};

export function makeServer(baselineCommit) {
  const reference = baselineCommit
    ? execFileSync('git',['rev-parse','--verify','--end-of-options',baselineCommit+'^{commit}'],{cwd:root,encoding:'utf8'}).trim()
    : null;
  function read(file) {
    if(file.split('/').some(part=>part.startsWith('.')))return null;
    const candidate = resolve(root,file);
    if(!candidate.startsWith(root+sep))return null;
    try {
      if(reference)return execFileSync('git',['show',reference+':'+file],{cwd:root,maxBuffer:20_000_000,stdio:['ignore','pipe','ignore']});
      const real = realpathSync(candidate);
      if(!real.startsWith(root+sep)||real.slice(root.length+1).split(sep).some(part=>part.startsWith('.'))||!statSync(real).isFile())return null;
      return readFileSync(real);
    } catch {return null;}
  }
  return http.createServer((req,res)=>{
    try {
      if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end();
      if(!/^\/(?!\/)/.test(req.url))return res.writeHead(400).end();
      const path=decodeURIComponent(req.url.split(/[?#]/,1)[0]);
      if(/[\\\u0000-\u001f\u007f]/.test(path)||path.startsWith('//')||path.split('/').some(part=>part.startsWith('.')))return res.writeHead(403).end();
      const query=new URL(req.url,'http://localhost').search;
      const redirect=(to,status=301)=>res.writeHead(status,{Location:to+query}).end();
      const rule=reference?undefined:(config.redirects??[]).find(r=>r.from===path && r.to.startsWith('/') && !r.to.startsWith('//'));
      if([301,302,307,308].includes(rule?.status))return redirect(rule.to,rule.status);
      const pathname=rule?.status===200?rule.to:path;
      const clean=pathname.slice(1).replace(/\/$/,'');
      const serve=(file,data)=>res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Content-Length':data.length}).end(req.method==='HEAD'?undefined:data);
      if(!clean){
        const html=read('index.html');
        if(html)return serve('index.html',html);
      }else if(pathname.endsWith('/')){
        const index=clean+'/index.html';
        const html=read(index);
        if(html)return serve(index,html);
        const flat=clean+'.html', fallback=read(flat);
        if(fallback)return reference?serve(flat,fallback):redirect('/'+clean);
      }else if(extname(clean)){
        const data=read(clean);
        if(data)return serve(clean,data);
      }else{
        const flat=clean+'.html', html=read(flat);
        if(html)return serve(flat,html);
        const index=clean+'/index.html', directory=read(index);
        if(directory)return redirect('/'+clean+'/');
      }
      res.writeHead(404).end('Não encontrado');
    }catch{res.writeHead(404).end('Não encontrado');}
  });
}
