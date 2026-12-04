import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import http from 'node:http';
const require=createRequire(resolve('.preview-tools/package.json'));
const {chromium}=require('playwright');
const sitemap=await readFile('sitemap.xml','utf8');
const site=new URL('https://idygrafica.com.br');
const paths=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([,url])=>new URL(url).pathname);
const pages=new Map();
const mime={html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',mp4:'video/mp4',xml:'application/xml',txt:'text/plain'};
const server=http.createServer(async (req,res)=>{
 const url=new URL(req.url,'http://localhost'),path=decodeURIComponent(url.pathname);
 if(path.includes('..'))return res.writeHead(403).end();
 const page=path==='/'?'index.html':path.endsWith('/')?path.slice(1)+'index.html':path.includes('.')?path.slice(1):path.slice(1)+'.html';
 try{const contents=await readFile(page);res.writeHead(200,{'Content-Type':mime[page.split('.').at(-1)]||'application/octet-stream'}).end(contents);}
 catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=process.env.SITE_REVIEW_URL||'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:undefined);
const results={pages:paths.length,viewports:[390,768,1440],issues:[],externalRequestsSimulated:true,checkout:[]};
try {
 for(const width of results.viewports){
  const context=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'});
  const hosts=[new URL(origin).hostname];
  await context.route('**/*',route=>{
   const request=route.request(),u=new URL(request.url());
   if(hosts.includes(u.hostname))return route.continue();
   if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'});
   return route.fulfill({body:'Destino externo simulado; nenhuma mensagem enviada.'});
  });
  for(const path of paths){
   const page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push('JS: '+e.message));
   const response=await page.goto(origin+path,{waitUntil:'load'});
   assert.equal(response.status(),200,path);
   await page.locator('img').evaluateAll(async imgs=>await Promise.all(imgs.map(async i=>{i.loading='eager';await i.decode().catch(()=>{});})));
   assert.equal(await page.locator('h1').count(),1,path);
   assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),site.origin+path,path);
   assert.ok(await page.locator('meta[name="description"]').getAttribute('content'),path);
   for(const item of await page.locator('script[type="application/ld+json"]').allTextContents())JSON.parse(item);
   const scan=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,images:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')),links:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),ids:[...document.querySelectorAll('[id]')].map(e=>e.id),posters:[...document.querySelectorAll('video[poster]')].map(v=>v.getAttribute('poster')),videos:[...document.querySelectorAll('video[src],video source[src]')].map(v=>v.getAttribute('src'))}));
   if(scan.width>scan.viewport)errors.push('rolagem horizontal '+scan.width);
   for(const path of scan.images)errors.push('imagem sem carregar '+path);
   if(width===1440)pages.set(path,scan);
   if(errors.length)results.issues.push({path,width,errors});
   await page.close();
  }
  if(width!==768){
   const page=await context.newPage();
   await page.goto(origin);await page.waitForFunction(()=>document.querySelector('[data-category="brindes"]'));
   assert.equal(await page.locator('.product').count(),10);
   assert.match(await page.locator('#produto-a3 .price').innerText(),/4,50[\s\S]+1 folha[\s\S]+A4/);
   assert.equal(await page.locator('#option-a3').inputValue(),'a4-75g-frente');
   const a4=page.locator('#produto-a3');
   await a4.locator('summary').click();
   assert.match(await a4.locator('.commercial-totals').innerText(),/4,50/);
   await a4.locator('summary').click();

   await page.locator('#category-filter').selectOption('brindes');
   assert.equal(await page.locator('.product').count(),2);
   const gift=page.locator('#produto-brindes');
   await gift.locator('summary').click();
   assert.match(await gift.locator('select').innerText(),/Copo térmico[\s\S]+Garrafa/);
   await page.locator('#option-brindes').selectOption('copo-termico');
   await page.locator('[data-add="brindes"]').click();
   await page.locator('.all-products').click();
   const prints=page.locator('#produto-a3');
   await prints.locator('summary').click();
   await page.locator('#option-a3').selectOption('duplex');
   assert.match(await page.locator('#produto-a3 .price').innerText(),/7,00[\s\S]+A3 · sulfite comum · frente e verso/);
   assert.match(await page.locator('#option-a3 option:checked').innerText(),/A3 · sulfite comum · frente e verso[\s\S]+7,00/);
   await page.locator('#qty-a3').fill('3');
   await page.locator('[data-add="a3"]').click();
   if(width===390)await page.locator('.cart-toggle').click();
   assert.match(await page.locator('#cart-totals').innerText(),/21,00/);
   const popup=context.waitForEvent('page');await page.locator('#checkout').click();const whatsapp=await popup;
   await whatsapp.waitForLoadState();
   const url=new URL(whatsapp.url());
   assert.equal(url.hostname,'wa.me');assert.equal(url.pathname,'/5551981687562');
   assert.match(url.searchParams.get('text'),/Copo térmico/);
   assert.match(url.searchParams.get('text'),/Total: R\$\s21,00/);
   assert.match(url.searchParams.get('text'),/itens sob orçamento não estão incluídos/i);
   await whatsapp.close();
   await page.locator('#clear-cart').click();
   if(width===390)await page.keyboard.press('Escape');
   const rx=page.locator('#produto-blocos');
   await rx.locator('summary').click();
   await page.locator('#tier-blocos').selectOption('5');
   assert.match(await rx.locator('.commercial-totals').innerText(),/95,00/);
   await rx.locator('[data-add="blocos"]').click();
   const pens=page.locator('#produto-canetas');
   await pens.locator('summary').click();
   await page.locator('#option-canetas').selectOption('50');
   await pens.locator('[data-add="canetas"]').click();
   if(width===390)await page.locator('.cart-toggle').click();
   const url2=new URL(await page.locator('#checkout').getAttribute('href'));
   assert.equal(url2.origin,'https://wa.me');
   const wa2=url2.searchParams.get('text');
   assert.match(wa2,/preto e branco.*formato 16/);
   assert.match(wa2,/Canetas personalizadas[\s\S]*50/);
   assert.match(wa2,/95,00/);
   assert.match(wa2,/itens sob orçamento não estão incluídos/i);
   await page.locator('[data-quantity="0"]').fill('6');
   await page.locator('[data-quantity="0"]').press('Tab');
   assert.match(await page.locator('#cart-totals').innerText(),/0,00/);
   const url3=new URL(await page.locator('#checkout').getAttribute('href'));
   assert.doesNotMatch(url3.searchParams.get('text'),/95,00/);
   results.checkout.push({width,whatsapp:true,realMessagesSent:0,receituario:true,quantidadeNaoTabelada:true,canetas50SobConsulta:true});
   await page.close();
  }
  if(width===390){
   const page=await context.newPage();
   await page.goto(origin+'/contato');
   const menu=page.locator('.mobile-menu-toggle');
   await menu.click();
   assert.equal(await menu.getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('#site-menu a[href="/servicos"]').isVisible(),true);
   await page.close();
  }
  await context.close();
 }
 const nojs=await browser.newContext({javaScriptEnabled:false});
 const staticHome=await nojs.newPage();await staticHome.goto(origin);
 assert.equal(await staticHome.locator('[data-product]').count(),10);
 assert.match(await staticHome.locator('#produto-canetas .price').innerText(),/4,60[\s\S]+500 ou 1.000 unidades/);
 await nojs.close();
 const checked=new Set();
 for(const [path,scan] of pages)for(const raw of new Set([...scan.links,...scan.posters,...scan.videos])){
  const link=new URL(raw,site.origin+path);
  if(link.origin!==site.origin)continue;
  if(link.hash&&pages.has(link.pathname)&&!pages.get(link.pathname).ids.includes(decodeURIComponent(link.hash.slice(1))))results.issues.push({path,link:link.pathname+link.hash,error:'âncora ausente'});
  if(checked.has(link.pathname))continue;
  checked.add(link.pathname);
  const response=await fetch(origin+link.pathname,{method:'HEAD'});
  if(response.status!==200)results.issues.push({path,link:link.pathname,status:response.status});
 }
 results.checkedInternalPaths=checked.size;
 console.log(JSON.stringify(results,null,2));
 assert.equal(results.issues.length,0,'Foram encontradas falhas no teste completo');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
