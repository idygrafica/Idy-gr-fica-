import assert from 'node:assert/strict';
import http from 'node:http';
import {test} from 'node:test';
import {makeServer} from './server.mjs';

async function withServer(ref, check) {
  const server=makeServer(ref);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {await check(server.address().port);}
  finally {await new Promise(resolve=>server.close(resolve));}
}
function request(port,path,method='GET') {
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path,method},res=>{
      let body='';
      res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
    });
    req.on('error',reject);req.end();
  });
}
test('preview resolves directory pages, legacy aliases, queries, and HEAD',async()=>{
  await withServer(undefined,async port=>{
    for(const path of ['/receituario-controlado/','/brindes-final-de-ano/']){
      const page=await request(port,path);
      assert.equal(page.status,200);
      assert.ok(page.body.includes('href="https://idygrafica.com.br'+path+'"'));
      const short=await request(port,path.slice(0,-1)+'?src=a');
      assert.equal(short.status,301);assert.equal(short.headers.location,path+'?src=a');
      const alias=await request(port,path+'index.html?src=a');
      assert.equal(alias.status,301);assert.equal(alias.headers.location,path+'?src=a');
      const head=await request(port,path,'HEAD');assert.equal(head.status,200);assert.equal(head.body,'');
      assert.equal(head.headers['content-length'],page.headers['content-length']);
    }
    const flat=await request(port,'/servicos/?src=a');
    assert.equal(flat.status,301);assert.equal(flat.headers.location,'/servicos?src=a');
    const alias=await request(port,'/servicos.html?src=a');
    assert.equal(alias.status,301);assert.equal(alias.headers.location,'/servicos?src=a');
    assert.equal((await request(port,'/pagina-ficticia/')).status,404);
    const denied=await request(port,'/contato','POST');assert.equal(denied.status,405);
    for(const path of ['/%2e%2e/contato.html','/brindes-final-de-ano%2f..%2fcontato.html','/assets%5c..%5ccontato.html','/.git/config','/%2egit/config','/.preview/site-review/report.json','/.preview-tools/package.json'])assert.equal((await request(port,path)).status,403,path);
  });
});
test('historical snapshot exposes directory pages and keeps extensionless fallback',async()=>{
  await withServer('HEAD',async port=>{
    assert.equal((await request(port,'/receituario-controlado/')).status,200);
    assert.equal((await request(port,'/brindes-final-de-ano/')).status,200);
    assert.equal((await request(port,'/servicos/')).status,200);
    assert.equal((await request(port,'/servicos.html')).status,200);
    assert.equal((await request(port,'/%2e%2e/contato.html')).status,403);
    assert.equal((await request(port,'/.git/config','HEAD')).status,403);
  });
});
