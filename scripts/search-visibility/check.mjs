import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {makeServer} from '../seo-technical/server.mjs';
import {auditLocalSources,auditPageSource,origin,sitemapPaths,verifyRobots} from './source.mjs';
import {products} from '../../assets/loja/catalog.js';
const {paths}=await auditLocalSources();
const require=createRequire(resolve('.preview-tools/package.json'));const {chromium}=require('playwright');const server=makeServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const local='http://127.0.0.1:'+server.address().port,production=process.env.VERIFY_ORIGIN?.replace(/\/$/,'');if(production)assert.equal(production,origin);const origins=production?[production]:[local,...(process.env.PREVIEW_ORIGIN?[process.env.PREVIEW_ORIGIN.replace(/\/$/,'')]:[])];assert(origins.every(o=>o===local||o===production||/^https:\/\/deploy-preview-\d+--idygrafica\.netlify\.app$/.test(o)),'Origem não autorizada');await mkdir('.preview/search-visibility',{recursive:true});const checks=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const host of origins){
 if(host!==local){let ok=false;for(let n=0;n<35;n++){try{const r=await fetch(host);if(r.ok&&(await r.text()).includes('idy-local-services')){ok=true;break;}}catch{}await new Promise(r=>setTimeout(r,5000));}assert(ok,'Prévia não atualizada');const tag=(await fetch(host)).headers.get('x-robots-tag')||'';if(host===production)assert(!/noindex/i.test(tag),'Produção não deve ter noindex');else assert.match(tag,/noindex/i);}
 // Conteúdo e metadados rastreáveis, antes de executar JavaScript.
 const sitemap=await fetch(host+'/sitemap.xml',{redirect:'manual'});
 assert.equal(sitemap.status,200,'Sitemap inacessível');
 assert.deepEqual(sitemapPaths(await sitemap.text()).sort(),[...paths].sort(),'Páginas canônicas do sitemap servido não correspondem à versão em teste');
 const robots=await fetch(host+'/robots.txt',{redirect:'manual'});
 assert.equal(robots.status,200);
 if(!host.includes('deploy-preview-'))verifyRobots(await robots.text(),paths);
 const metadata=[];
 for (const path of paths) for (const agent of ['Googlebot','OAI-SearchBot']){
  const response=await fetch(host+path,{redirect:'manual',headers:{'User-Agent':agent}});
  assert.equal(response.status,200,'Página não canônica ou inacessível: '+path);
  const robotsTag=response.headers.get('x-robots-tag')||'';
  if(host===production)assert(!/noindex|nofollow/i.test(robotsTag),'Produção bloqueada: '+path);
  const page=auditPageSource(await response.text(),path);
  if(agent==='Googlebot')metadata.push(page);
 }
 assert.equal(new Set(metadata.map(m=>m.title)).size,paths.length);
 for(const width of [1440,1024,768,390,320]){
  console.log('Conferindo SEO e loja',host,width);const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});await context.route('https://wa.me/**',r=>r.fulfill({contentType:'text/html',body:'WhatsApp simulado, sem envio.'}));const page=await context.newPage(),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));await page.goto(host,{waitUntil:'domcontentloaded'});assert.equal(await page.locator('.product').count(),products.length);assert.match((await page.locator('h1').innerText()).replace(/\s+/g,' ').trim(),/Gráfica.*em Porto Alegre/);assert.match(await page.locator('footer').innerText(),/Passagem da Luz, 845/);assert(await page.locator('.search-service-links a').count()>=4);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const show=async id=>{const d=page.locator(`[data-product="${id}"]>.product-content>details`);if(await d.getAttribute('open')===null)await d.locator(':scope>summary').click();};const open=async()=>{if(width<=1100&&!await page.locator('#cart').isVisible())await page.locator('.cart-toggle').click();};const close=async()=>{if(width<=1100&&await page.locator('body').evaluate(b=>b.classList.contains('cart-open')))await page.keyboard.press('Escape');};
  await show('pastas');await page.locator('[data-product="pastas"] [data-commercial-artwork][value=create]').check();await page.locator('[data-add="pastas"]').click();await page.locator('[data-add="pastas"]').click();await open();assert.match(await page.locator('#cart-totals').innerText(),/750,00/);await page.locator('#clear-cart').click();await close();
  await show('a3');await page.locator('#option-a3').selectOption('a4-75g-frente');await page.locator('#qty-a3').fill('10');await page.locator('[data-add="a3"]').click();await show('blocos');await page.locator('#option-blocos').selectOption('a5-75g-colorido');await page.locator('#tier-blocos').selectOption('5');await page.locator('[data-product="blocos"] [data-commercial-artwork][value=create]').check();await page.locator('[data-add="blocos"]').click();await open();assert.match(await page.locator('#cart-totals').innerText(),/335,00/);await close();await page.reload();await open();assert.match(await page.locator('#cart-totals').innerText(),/335,00/);const u=new URL(await page.locator('#checkout').getAttribute('href'));assert.equal(u.pathname,'/5551981687562');assert.match(u.searchParams.get('text'),/335,00/);const [popup]=await Promise.all([context.waitForEvent('page'),page.locator('#checkout').click()]);await popup.waitForURL('https://wa.me/**');await popup.close();await page.locator('#clear-cart').click();await close();
  assert.equal(await page.locator('.ai').getAttribute('href'),'https://atendimento-idy.netlify.app/');await page.evaluate(async()=>{document.activeElement?.blur();for(const i of document.images)i.loading='eager';await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));window.scrollTo(0,0);});const label=host===local?'local':host===production?'producao':'netlify';if([1440,390].includes(width)){await page.locator('.hero').screenshot({path:`.preview/search-visibility/abertura-${label}-${width}.png`,animations:'disabled'});await page.locator('.search-overview').filter({has:page.locator('#idy-local-services')}).screenshot({path:`.preview/search-visibility/servicos-${label}-${width}.png`,animations:'disabled'});await page.screenshot({path:`.preview/search-visibility/inicio-${label}-${width}.png`,fullPage:true,animations:'disabled',style:'#toast,.skip{visibility:hidden!important}'});for(const path of ['/impressos','/impressoes-rapidas','/contato']){await page.goto(host+path,{waitUntil:'domcontentloaded'});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:`.preview/search-visibility/${path.slice(1)}-${label}-${width}.png`,fullPage:true,animations:'disabled'});}}assert.deepEqual(errors,[]);checks.push({host,width,commercialPreserved:true,whatsappSimulated:true,noHorizontalOverflow:true});await context.close();
 }
 const context=await browser.newContext({javaScriptEnabled:false});const page=await context.newPage();await page.goto(host);assert.equal(await page.locator('.product').count(),products.length);assert(await page.locator('.search-service-links a').count()>=4);assert(await page.locator('#idy-local-services').isVisible());await context.close();
 for(const path of paths){const source=await(await fetch(host+path)).text();const refs=[...source.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);for(const m of source.matchAll(/href="#([^"]+)"/g))assert(refs.includes(m[1]),path+' '+m[1]);}
 }
 await writeFile('.preview/search-visibility/preview-report.json',JSON.stringify({verified:true,pages:paths.length,checks,productionChecked:Boolean(production),realMessagesSent:0},null,2));console.log(JSON.stringify({verified:true,pages:paths.length,cases:checks.length,productionChecked:Boolean(production)}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
