import assert from 'node:assert/strict';
import {pageFile,sitemapPaths,structuredNodes} from './source.mjs';
import {assertAllowed,git,proposalRange} from './proposal-git.mjs';

const range=proposalRange();
const show=(commit,file)=>git('show',commit+':'+file);
const previous=sitemapPaths(show(range.base,'sitemap.xml'));
const proposed=sitemapPaths(show(range.target,'sitemap.xml'));
assert.deepEqual([...proposed].sort(),[...previous].sort(),'Alterações de rotas devem trazer escopo de conteúdo próprio.');
const files=proposed.map(pageFile);
// Nesta proposta SEO, só podem mudar conteúdo e metadados das páginas já
// previstas, robots/sitemap e a própria instrumentação de SEO.
assertAllowed(range.changed,new Set([
 ...files,'robots.txt','sitemap.xml','AUDITORIA_BUSCA_IDY_20261103.md',
 '.github/workflows/search-visibility-preview.yml',
 'scripts/search-visibility/source.mjs','scripts/search-visibility/scope.mjs',
 'scripts/search-visibility/proposal-git.mjs','scripts/search-visibility/source.test.mjs',
 'scripts/search-visibility/check.mjs','scripts/search-visibility/audit.py',
]));
const current=show(range.target,'index.html'),old=show(range.base,'index.html');
const section=(s,start,end)=>{
 const a=s.indexOf(start),b=s.indexOf(end,a);
 assert(a>=0&&b>a,'Região comercial ausente: '+start);
 return s.slice(a,b+end.length);
};
for(const [start,end] of [['<header','</header>'],['<aside class="cart"','</aside>'],['<!-- idy:catalog:start -->','<!-- idy:catalog:end -->']]){
 assert.equal(section(current,start,end),section(old,start,end),'Região comercial alterada: '+start);
}
const business=s=>structuredNodes(s).find(x=>[x['@type']].flat().includes('LocalBusiness'));
const established=business(old),next=business(current);
assert(established&&next,'LocalBusiness ausente');
for(const k of Object.keys(established))assert.deepEqual(next[k],established[k],'Dado comercial alterado: '+k);
const imgs=s=>s.match(/<img\b[^>]*>/gi)||[];
for(const file of files)assert.deepEqual(imgs(show(range.target,file)),imgs(show(range.base,file)),'Imagem alterada em proposta somente SEO: '+file);
console.log(JSON.stringify({scope:'search-visibility',verified:true,...range,protectedCommercialRegions:3,officialPages:files.length}));
