import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {makeServer} from '../seo-technical/server.mjs';
import {auditPageSource,origin as official,sitemapPaths,verifyRobots} from '../search-visibility/source.mjs';
const path='/cortes-especiais';
const html=await readFile('cortes-especiais.html','utf8');
auditPageSource(html,path);
assert(!/R\$/i.test(html),'Cortes especiais não deve publicar preço não aprovado');
for(const text of [/tags.*brincos/i,/roupas/i,/rótulos/i,/moldes e peças promocionais/i,/Embalagens/i,/Acabamentos sob consulta/i,/Porto Alegre/i,/Pequenas tiragens/i])assert.match(html,text);
assert(!html.includes('cortes-especiais-maquina-idy.png'),'Não exibir imagem de layout antigo com telefone incorreto');
const paths=sitemapPaths(await readFile('sitemap.xml','utf8'));
assert(paths.includes(path),'Cortes especiais deve constar no sitemap');
await mkdir('.preview/cortes-especiais',{recursive:true});
const require=createRequire(resolve('.preview-tools/package.json'));const {chromium}=require('playwright');
const server=makeServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const local='http://127.0.0.1:'+server.address().port;
const preview=process.env.PREVIEW_ORIGIN?.replace(/\/$/,'');
const production=process.env.VERIFY_ORIGIN?.replace(/\/$/,'');
if(preview)assert(/^https:\/\/deploy-preview-\d+--idygrafica\.netlify\.app$/.test(preview),'Origem de prévia não permitida');
if(production)assert.equal(production,official,'Origem pública não permitida');
assert(!preview||!production,'Escolha prévia ou produção, não ambas');
const hosts=[local,...(preview?[preview]:production?[production]:[])];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']});const checks=[];
const waitImages=async page=>{await page.evaluate(()=>document.fonts.ready);await page.locator('img').evaluateAll(async imgs=>{for(const img of imgs)img.loading='eager';await Promise.all(imgs.map(i=>i.decode().catch(()=>{})));});await page.waitForLoadState('load');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));};
try{
 for(const origin of hosts){
  const label=origin===local?'local':origin===preview?'netlify':'producao';
  if(origin!==local){
   let response;
   for(let i=0;i<35;i++){
    try{
     const r=await fetch(origin+path,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache'}});
     if(r.ok&&(await r.clone().text()).includes('id="ct-title"')){response=r;break;}
    }catch{}
    await new Promise(r=>setTimeout(r,5000));
   }
   assert(response,'A versão de Cortes Especiais não está disponível');
   const robotsTag=response.headers.get('x-robots-tag')||'';
   if(origin===preview)assert.match(robotsTag,/noindex/i,'Proteção da prévia');
   else assert(!/noindex|nofollow/i.test(robotsTag),'Produção bloqueada para indexação');
  }
  for(const alias of [path+'.html',path+'/']){
   const r=await fetch(origin+alias,{redirect:'manual'});assert.equal(r.status,301,alias);
   assert.equal(new URL(r.headers.get('location'),origin).pathname,path);
  }
  for(const officialPath of paths)assert.equal((await fetch(origin+officialPath,{redirect:'manual'})).status,200,officialPath);
  assert.equal((await fetch(origin+'/nao-existe-revisao-cortes-especiais')).status,404);
  const sitemap=await fetch(origin+'/sitemap.xml');
  assert.equal(sitemap.status,200);
  assert.deepEqual(sitemapPaths(await sitemap.text()).sort(),[...paths].sort(),'Sitemap servido diverge das páginas oficiais');
  const robots=await fetch(origin+'/robots.txt');
  assert.equal(robots.status,200);
  if(origin!==preview)verifyRobots(await robots.text(),paths);
  assert.equal((await fetch(origin+'/assets/loja/referencia-aprovada.jpg')).status,200);
  for(const width of [1440,1024,768,390,320]){
   const ctx=await browser.newContext({viewport:{width,height:950},reducedMotion:'reduce'});
   await ctx.route('https://wa.me/**',r=>r.fulfill({contentType:'text/html',body:'Destino simulado, nenhuma mensagem enviada.'}));
   await ctx.route(/https:\/\/[^/]*netlify[^/]*\/.*(?:\.netlify\/cdp|netlify-cdp)/,r=>r.abort());
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   assert.equal((await page.goto(origin+'/cortes-especiais',{waitUntil:'domcontentloaded'})).status(),200);await waitImages(page);
   assert.equal(await page.locator('h1').count(),1);assert.match(await page.locator('h1').innerText(),/Cortes especiais em[\s\S]*Porto Alegre/);
   const hierarchy=await page.locator('main h1,main h2,main h3').evaluateAll(els=>els.map(e=>({level:Number(e.tagName.slice(1)),text:e.textContent.trim()})));
   assert.equal(hierarchy[0].level,1);for(let i=0;i<hierarchy.length;i++){assert(hierarchy[i].text.length>0);if(i>0)assert(hierarchy[i].level<=hierarchy[i-1].level+1,'Salto de nível nos títulos');}
   for(const article of await page.locator('.ed-service').all()){const id=await article.getAttribute('aria-labelledby');assert(id);assert.equal(await article.locator('h3#'+id).count(),1);}
   assert.equal(await page.locator('link[rel="canonical"]').count(),1);assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://idygrafica.com.br/cortes-especiais');
   assert.match(await page.title(),/Cortes Especiais em Porto Alegre/);
   assert.match(await page.locator('meta[name="description"]').getAttribute('content'),/recorte eletrônico.*Porto Alegre/i);
   assert.equal(await page.locator('.ed-service').count(),3);assert.equal(await page.locator('.ed-material-nav a').count(),3);
   let itemListFound=false;
   for(const s of await page.locator('script[type="application/ld+json"]').allTextContents()){
    const d=JSON.parse(s),graph=d['@graph']||[];if(!graph.some(x=>x['@type']==='ItemList'))continue;itemListFound=true;assert(graph.some(x=>x['@type']==='ItemList'&&x.numberOfItems===3));
    assert.equal(new Set(graph.map(x=>x['@id'])).size,graph.length,'IDs estruturados duplicados');
    const services=graph.filter(x=>x['@type']==='Service');assert.equal(services.length,3);
    const text=(await page.locator('main').innerText()).replace(/\s+/g,' ');
    for(const service of services){assert(service.description?.length>0);assert(text.includes(service.description.replace(/\s+/g,' ')),'Descrição estruturada diverge do texto visível');assert.equal(service.areaServed.name,'Porto Alegre');assert(!service.offers&&!service.aggregateRating);}
    const list=graph.find(x=>x['@type']==='ItemList');for(const item of list.itemListElement)assert(services.some(x=>x['@id']===item.item['@id']));
   }
   assert(itemListFound,'Lista de aplicações ausente no JSON-LD');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Rolagem horizontal: '+width);
   const broken=await page.locator('img').evaluateAll(imgs=>imgs.filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.src));assert.deepEqual(broken,[]);
   const video=page.locator('#video-recorte-adesivos video');
   const videoInfo=await video.evaluate(async v=>{
    const controls=v.controls&&v.playsInline&&!v.autoplay;
    // Produção usa preload=none. Solicite metadados neste teste explicitamente
    // para não confundir vídeo fora da tela com um arquivo que não abre.
    if(v.readyState<1){
     await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Sem metadados do vídeo: '+v.currentSrc)),10000);
      v.addEventListener('loadedmetadata',()=>{clearTimeout(timer);resolve();},{once:true});
      v.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Vídeo não carregou: '+v.currentSrc));},{once:true});
      v.preload='metadata';v.load();
     });
    }
    return {controls,duration:v.duration,readyState:v.readyState,error:v.error?.code??null};
   });
   assert(videoInfo.controls&&videoInfo.readyState>=1&&videoInfo.duration>0&&videoInfo.error===null,'Controles ou metadados do vídeo inválidos');
   assert.match(await video.locator('source').getAttribute('src'),/recorte-adesivos-redondos\.mp4$/);
   const photos=await page.locator('.ct-approved-photo').evaluateAll(els=>els.map(e=>getComputedStyle(e).backgroundImage));assert(photos.length===1&&photos.every(x=>x.includes('referencia-aprovada.jpg')));

   const ids=await page.locator('[id]').evaluateAll(els=>els.map(e=>e.id));assert.equal(new Set(ids).size,ids.length,'ID duplicado');
   assert.match(await page.locator('.ed-hero-photo figcaption').innerText(),/Imagem ilustrativa/);
   assert.match(await page.locator('#projeto').innerText(),/confirmar a viabilidade/);
   for(const a of await page.locator('main a[href*="wa.me"]').all())assert.equal(new URL(await a.getAttribute('href')).pathname,'/5551981687562');
   const [popup]=await Promise.all([ctx.waitForEvent('page'),page.locator('.ed-button').first().click()]);await popup.waitForURL('https://wa.me/**',{waitUntil:'domcontentloaded'});assert.equal(new URL(popup.url()).hostname,'wa.me');await popup.close();
   for(const href of await page.locator('main a').evaluateAll(as=>as.map(a=>a.getAttribute('href')))){if(href.startsWith('#'))assert.equal(await page.locator('[id="'+href.slice(1)+'"]').count(),1);if(href.startsWith('/')){const response=await page.request.get(origin+href);assert.equal(response.status(),200);if(href.includes('#'))assert((await response.text()).includes('id="'+href.split('#')[1]+'"'),'Produto de destino ausente no HTML inicial');}}
   if(width<=980){const b=page.locator('.mobile-menu-toggle');await b.click();assert.equal(await b.getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await b.getAttribute('aria-expanded'),'false');}
   for(const href of ['#aplicacoes','#projeto','#orcamento']){await page.locator('.ed-material-nav a[href="'+href+'"]').click();assert.equal(new URL(page.url()).hash,href);}
   assert.equal(await page.locator('.ed-button').first().evaluate(e=>getComputedStyle(e).borderRadius),'6px','CTA mantém o estilo aprovado');
   await page.goto(origin+'/cortes-especiais',{waitUntil:'domcontentloaded'});await waitImages(page);await page.mouse.move(0,0);
   await page.screenshot({path:`.preview/cortes-especiais/cortes-especiais-${label}-${width}.png`,fullPage:true,animations:'disabled'});
   assert.deepEqual(errors,[]);checks.push({origin:label,width,brokenImages:broken,horizontalOverflow:false,whatsappVerified:true,javascriptErrors:errors});await ctx.close();
  }
 }
 await writeFile('.preview/cortes-especiais/report.json',JSON.stringify({verified:true,checks,headingHierarchyValidated:true,structuredDescriptionsMatchVisibleText:3,officialPagesAccessible:paths.length,serviceGroupsInInitialHtml:3,materialsSubjectToConfirmation:true,productionChecked:Boolean(production),realWhatsAppMessagesSent:0},null,2));
 console.log(JSON.stringify({verified:true,responsiveChecks:checks.length,officialPagesAccessible:paths.length,productionChecked:Boolean(production),realWhatsAppMessagesSent:0}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
