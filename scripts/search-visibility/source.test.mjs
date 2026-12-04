import assert from 'node:assert/strict';
import {test} from 'node:test';
import {auditPageSource,origin,pageFile,sitemapPaths,verifyRobots} from './source.mjs';
import {assertAllowed} from './proposal-git.mjs';

const sitemap=(...urls)=>'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(url=>'<url><loc>'+url+'</loc></url>').join('')+'</urlset>';
test('Sitemap dinâmico aceita novas páginas oficiais e URLs de diretório',()=>{
 const paths=sitemapPaths(sitemap(origin+'/',origin+'/receituario-controlado/',origin+'/brindes-personalizados'));
 assert.deepEqual(paths.map(pageFile),['index.html','receituario-controlado/index.html','brindes-personalizados.html']);
});
test('Sitemap rejeita domínios externos, duplicatas, aliases e parâmetros',()=>{
 for(const invalid of ['https://outro.example/a',origin+'/a?teste=1',origin+'/a#teste',origin+'/a.html']){
  assert.throws(()=>sitemapPaths(sitemap(origin+'/',invalid)));
 }
 assert.throws(()=>sitemapPaths(sitemap(origin+'/',origin+'/a/',origin+'/a')));
 assert.throws(()=>sitemapPaths(sitemap(origin+'/sem-home')));
});
test('Sitemap com sintaxe ou namespace inválidos falha sem seguir URLs',()=>{
 assert.throws(()=>sitemapPaths('<urlset><url><loc>https://idygrafica.com.br/</loc></url></urlset>'));
});
test('Robots precisa liberar todas as URLs oficiais, não só a home',()=>{
 const point='Sitemap: '+origin+'/sitemap.xml';
 verifyRobots('User-agent: *\nAllow: /\n'+point,['/','/cortes-especiais']);
 assert.throws(()=>verifyRobots('User-agent: *\nDisallow: /cortes-especiais\n'+point,['/','/cortes-especiais']));
});
test('Auditoria de HTML detecta canonical errada, noindex e schema incorreto',()=>{
 const html=`<title>Cortes</title><meta name="description" content="Recortes"><link href="${origin}/cortes-especiais" rel="canonical"><h1>Cortes</h1>`;
 assert.equal(auditPageSource(html,'/cortes-especiais').title,'Cortes');
 assert.throws(()=>auditPageSource(html,'/outro'));
 assert.throws(()=>auditPageSource(html+'<meta content="noindex" name="googlebot">','/cortes-especiais'));
 assert.throws(()=>auditPageSource(html+'<script type="application/ld+json">{"openingHours":"Su 03:00"}</script>','/cortes-especiais'));
});
test('A lista de proposta não autoriza alterações comerciais ou renomes',()=>{
 const allowed=new Set(['cortes-especiais.html']);
 assert.doesNotThrow(()=>assertAllowed(['cortes-especiais.html'],allowed));
 assert.throws(()=>assertAllowed(['cortes-especiais.html','assets/loja/catalog.js'],allowed),/assets\/loja\/catalog\.js/);
});
