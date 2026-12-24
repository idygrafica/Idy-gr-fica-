import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';
import {makeServer} from './server.mjs';

const require = createRequire(resolve('.preview-tools/package.json'));
const {chromium} = require('playwright');
const axe = require('axe-core');
const official = new URL('https://idygrafica.com.br');
const output = resolve(process.env.SITE_REVIEW_OUTPUT || '.preview/site-review');
const sizes = [320, 390, 768, 1440];
const a11ySizes = new Set([390, 1440]);
const debt = JSON.parse(await readFile(new URL('./site-review-accessibility-baseline.json',import.meta.url),'utf8'));
assert.equal(axe.version,debt.axeVersion,'A versão do axe-core não corresponde à revisão da linha de base');
function signature(path,width,rule,impact,target) {return JSON.stringify([path,width,rule,impact,target]);}
const knownDebt = new Set(debt.findings.flatMap(finding=>finding.widths.map(width=>signature(finding.path,width,finding.rule,finding.impact,finding.target))));
const observedDebt = new Set();
const results = {
  sitemap: null, pages: 0, viewports: sizes, accessibilityViewports: [...a11ySizes],
  pageChecks: [], accessibility: [], navigation: [], screenshots: [], checkout: [], issues: [],
  externalRequestsSimulated: true, blockedWriteRequests: [], checkedInternalPaths: 0,
  accessibilityBaseline: {sourceCommit:debt.sourceCommit,axeVersion:axe.version,knownFindings:knownDebt.size,observedFindings:0,notReproduced:[]}
};
const server = makeServer();

await mkdir(join(output,'screenshots'),{recursive:true});
const pageDir = new Map();
let browser, origin;
function record(path,width,check,message) { results.issues.push({path,width,check,message}); }
function screenshotName(pathname) {return pathname==='/'?'inicio':pathname.replace(/^\/|\/$/g,'').replace(/[^\w-]+/g,'-');}
async function evidence(page,width,label) {
  const file=join(output,'screenshots',width+'-'+label+'.png');
  await page.screenshot({path:file,animations:'disabled',timeout:15000});
  results.screenshots.push(relative(output,file));
}
async function previewContext(options={}) {
  const context=await browser.newContext({serviceWorkers:'block',...options});
  await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(!['GET','HEAD','OPTIONS'].includes(request.method())){
      results.blockedWriteRequests.push({method:request.method(),url:url.origin+url.pathname});
      return route.abort('blockedbyclient');
    }
    if(url.origin===origin)return route.continue();
    if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'});
    return route.fulfill({contentType:'text/html',body:'<!doctype html><p>Destino externo simulado; nenhuma mensagem enviada.</p>'});
  });
  return context;
}
async function sitemapPaths() {
  const url=new URL('/sitemap.xml',origin);
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(20000)});
  assert.ok(response.ok,'sitemap.xml HTTP '+response.status);
  assert.equal(new URL(response.url).origin,origin,'O sitemap redirecionou para outro host');
  const probe=await browser.newPage();
  try {
    const entries=await probe.evaluate(xml=>{
      const doc=new DOMParser().parseFromString(xml,'application/xml');
      if(doc.querySelector('parsererror')||doc.documentElement.localName!=='urlset')throw Error('Esperado sitemap XML válido com urlset');
      return [...doc.documentElement.children].map(el=>{
        const loc=[...el.children].filter(n=>n.localName==='loc');
        if(el.localName!=='url'||loc.length!==1)throw Error('Cada URL do sitemap deve ter um loc');
        return loc[0].textContent.trim();
      });
    },await response.text());
    const seen=new Set();
    for(const raw of entries){
      const address=new URL(raw);
      assert.equal(address.origin,official.origin,'URL do sitemap fora do domínio oficial: '+raw);
      assert.equal(raw,official.origin+address.pathname,'URL inválida ou não canônica no sitemap: '+raw);
      assert.ok(!seen.has(address.pathname),'URL duplicada no sitemap: '+raw);
      seen.add(address.pathname);
    }
    assert.ok(seen.has('/'),'Página inicial ausente do sitemap');
    results.sitemap={source:url.href,urls:entries};
    return [...seen];
  } finally { await probe.close(); }
}
async function testNavigation(context,width) {
  if(width!==390&&width!==1440)return;
  const page=await context.newPage();
  try {
    await page.goto(origin+'/contato');
    if(width===390){
      const menu=page.locator('.mobile-menu-toggle');
      await menu.focus();
      await page.keyboard.press('Enter');
      assert.equal(await menu.getAttribute('aria-expanded'),'true','Enter não abriu o menu');
      const focusInNav = () => page.evaluate(()=>document.activeElement?.closest('#site-menu')?.id==='site-menu');
      assert.equal(await focusInNav(),true,'Abrir o menu por teclado precisa levar o foco à navegação');
      await page.keyboard.press('Tab');
      assert.equal(await focusInNav(),true,'Tab saiu da navegação antes de percorrer os links');
      await page.keyboard.press('Escape');
      assert.equal(await menu.getAttribute('aria-expanded'),'false','Escape não fechou o menu');
      assert.ok(await menu.evaluate(button=>document.activeElement===button),'Escape não devolveu o foco ao botão');
      await page.keyboard.press('Space');
      assert.equal(await menu.getAttribute('aria-expanded'),'true','Espaço não reabriu o menu');
      await evidence(page,width,'menu-celular');
    }
    const navLink=page.locator('#site-menu a[href="/servicos"]').first();
    assert.equal(await navLink.isVisible(),true);
    await navLink.click();
    assert.equal(new URL(page.url()).pathname,'/servicos');
    assert.ok(await page.locator('h1').isVisible());
    await page.locator('header a.logo[href="/"]').click();
    assert.equal(new URL(page.url()).pathname,'/');
    results.navigation.push({width,visited:['/contato','/servicos','/'],passed:true});
  } finally {await page.close();}
}
try {
  if(!process.env.SITE_REVIEW_URL)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const target = new URL(process.env.SITE_REVIEW_URL || 'http://127.0.0.1:'+server.address().port);
  assert.ok(['http:','https:'].includes(target.protocol)&&!target.username&&!target.password,'Use uma origem HTTP(S) sem credenciais');
  origin=target.origin;
  if(process.env.SITE_REVIEW_URL)assert.equal(target.href,origin+'/','SITE_REVIEW_URL deve ser somente a origem do site');
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:undefined);
  const paths=await sitemapPaths();
  results.pages=paths.length;
  for(const width of sizes){
    const context=await previewContext({viewport:{width,height:950},reducedMotion:'reduce'});
    try {
      for(const path of paths){
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        try {
          const response=await page.goto(origin+path,{waitUntil:'load',timeout:20000});
          assert.equal(response?.status(),200,'Falha HTTP em '+path);
          assert.equal(page.url(),origin+path,'URL de navegação não corresponde ao sitemap');
          await page.locator('img').evaluateAll(imgs=>Promise.race([
            Promise.all(imgs.map(async image=>{image.loading='eager';await image.decode().catch(()=>{});})),
            new Promise(resolve=>setTimeout(resolve,5000))
          ]));
          assert.equal(await page.locator('h1').count(),1,'Esperado um único H1');
          assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),official.origin+path,'Canônica divergente');
          assert.ok((await page.locator('meta[name="description"]').getAttribute('content'))?.trim(),'Descrição meta vazia');
          const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
          assert.ok(structured.length,'Dados estruturados ausentes: '+path);
          for(const json of structured)JSON.parse(json);
          assert.equal(await page.locator('img:not([alt])').count(),0,'Imagem sem atributo alt: '+path);
          const scan=await page.evaluate(()=>({
            width:document.documentElement.scrollWidth,viewport:innerWidth,
            images:[...document.images].filter(i=>!i.naturalWidth).map(i=>i.currentSrc||i.getAttribute('src')),
            links:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),
            ids:[...document.querySelectorAll('[id]')].map(e=>e.id),
            videos:[...document.querySelectorAll('video[src],video source[src],video[poster]')].flatMap(e=>[e.getAttribute('src'),e.getAttribute('poster')].filter(Boolean))
          }));
          // Approved standalone images should remain sharp and never expand a mosaic.
          const refreshed=await page.locator('img[src*="dtf-tecido-e-uv"],img[src*="apostilas-acabadas"],img[src*="comanda-posto-modelo"],img[src*="comanda-pizza-modelo"],img[src*="displays-balcao"]').evaluateAll(images=>images.map(i=>({src:i.getAttribute('src'),width:i.naturalWidth,height:i.naturalHeight,display:i.getBoundingClientRect().width})));
          for(const image of refreshed)if(image.width<1500||image.height<1000||image.display>image.width)record(path,width,'qualidade visual','Imagem insuficiente: '+image.src);
          if(width<=620){
            const widget=page.locator('.whats-widget .whats.whats-pro.whats-new');
            if(await widget.count()&&await widget.isVisible()){
              const rect=await widget.boundingBox();
              if(rect&&(rect.width>58||rect.height>58||rect.x<0||rect.x+rect.width>width))record(path,width,'contato','Atalho do WhatsApp fora do padrão compacto: '+JSON.stringify(rect));
            }
          }
          if(scan.width>scan.viewport)record(path,width,'responsividade','Rolagem horizontal '+scan.width+' / '+scan.viewport);
          for(const image of scan.images)record(path,width,'imagem','Imagem sem carregar: '+image);
          if(width===1440)pageDir.set(path,scan);
          if(a11ySizes.has(width)){
            await evidence(page,width,screenshotName(path));
            await page.addScriptTag({content:axe.source});
            const audit=await page.evaluate(async()=>{
              const analysis=await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
              return {passedRules:analysis.passes.length,manualReview:analysis.incomplete.map(v=>({rule:v.id,nodes:v.nodes.map(n=>n.target)})),violations:analysis.violations.map(v=>({rule:v.id,impact:v.impact,help:v.helpUrl,nodes:v.nodes.map(n=>({target:n.target,detail:n.failureSummary}))}))};
            });
            for(const violation of audit.violations)for(const node of violation.nodes){
              const identity=signature(path,width,violation.rule,violation.impact,node.target);
              node.status=knownDebt.has(identity)?'existing':'regression';
              if(node.status==='existing')observedDebt.add(identity);
              else record(path,width,'acessibilidade',violation.rule+' ('+violation.impact+'): '+node.target.join(' '));
            }
            results.accessibility.push({path,width,...audit});
          }
          results.pageChecks.push({path,width,status:response.status(),canonical:official.origin+path});
        } catch(error){record(path,width,'página',error.message);}
        finally{
          for(const error of errors)record(path,width,'javascript',error);
          await page.close();
        }
      }
      try {await testNavigation(context,width);}catch(error){record('/contato',width,'navegação',error.message);}
      try {
  if(width===390||width===1440){
   const page=await context.newPage();
   await page.goto(origin);await page.waitForFunction(()=>document.querySelector('[data-category="brindes"]'));
   assert.equal(await page.locator('.product').count(),10);
   assert.match(await page.locator('#produto-a3 .price').innerText(),/4,50[\s\S]+1 folha[\s\S]+A4/);
   assert.equal(await page.locator('#option-a3').inputValue(),'a4-75g-frente');
   const a4=page.locator('#produto-a3');
   await a4.locator('summary').click();
   assert.match(await a4.locator('.commercial-totals').innerText(),/4,50/);
   await evidence(page,width,'configurar-impressao-a4');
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
   await evidence(page,width,'carrinho-orcamento-a3');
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
   await evidence(page,width,'carrinho-receituario-e-canetas');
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
      } catch(error){record('/',width,'carrinho',error.message);}
    } finally {await context.close();}
  }
  try {
 const nojs=await previewContext({javaScriptEnabled:false});
 const staticHome=await nojs.newPage();await staticHome.goto(origin);
 assert.equal(await staticHome.locator('[data-product]').count(),10);
 assert.match(await staticHome.locator('#produto-canetas .price').innerText(),/4,60[\s\S]+500 ou 1.000 unidades/);
 await nojs.close();
  } catch(error){record('/',null,'catálogo sem JavaScript',error.message);}
  const links = new Map();
  for(const [path,scan] of pageDir)for(const raw of new Set([...scan.links,...scan.videos])){
    try {
      const link=new URL(raw,official.origin+path);
      if(link.origin!==official.origin)continue;
      const anchor=decodeURIComponent(link.hash.slice(1));
      if(anchor&&pageDir.has(link.pathname)&&!pageDir.get(link.pathname).ids.includes(anchor))record(path,1440,'link','Âncora ausente: '+link.pathname+link.hash);
      if(!links.has(link.pathname+link.search))links.set(link.pathname+link.search,path);
    } catch(error){record(path,1440,'link',raw+': '+error.message);}
  }
  const entries=[...links];
  for(let index=0;index<entries.length;index+=8){
    await Promise.all(entries.slice(index,index+8).map(async ([link,path])=>{
      try {
        const response=await fetch(origin+link,{method:'HEAD',signal:AbortSignal.timeout(15000)});
        if(response.status!==200||new URL(response.url).origin!==origin)record(path,1440,'link',link+' HTTP '+response.status);
      } catch(error){record(path,1440,'link',link+': '+error.message);}
    }));
  }
  results.checkedInternalPaths=links.size;
  assert.equal(results.pageChecks.length,results.pages*sizes.length,'Parte das páginas não foi testada em todas as larguras');
  assert.equal(results.accessibility.length,results.pages*a11ySizes.size,'Parte das verificações de acessibilidade não foi executada');
  assert.equal(results.navigation.length,2,'Navegação desktop e móvel não foram ambas confirmadas');
  assert.equal(results.checkout.length,2,'Simulação de carrinho desktop e móvel incompleta');
  assert.equal(results.issues.length,0,'Foram encontradas falhas no teste completo');
} catch(error) {
  results.failure=error.message;
  process.exitCode=1;
} finally {
  try {
    results.accessibilityBaseline.observedFindings=observedDebt.size;
    results.accessibilityBaseline.notReproduced=[...knownDebt].filter(key=>!observedDebt.has(key)).map(key=>JSON.parse(key));
    const report=JSON.stringify(results,null,2)+'\n';
    await writeFile(join(output,'report.json'),report);
    console.log(JSON.stringify({pages:results.pages,pageChecks:results.pageChecks.length,accessibilityChecks:results.accessibility.length,existingAccessibilityFindings:observedDebt.size,manualReviewChecks:results.accessibility.reduce((count,item)=>count+item.manualReview.length,0),screenshots:results.screenshots.length,checkedInternalPaths:results.checkedInternalPaths,checkout:results.checkout,issues:results.issues,failure:results.failure,report:join(output,'report.json')},null,2));
  } finally {
    if(browser)await browser.close();
    if(server.listening)await new Promise(resolve=>server.close(resolve));
  }
}
