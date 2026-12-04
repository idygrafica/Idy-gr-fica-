import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const origin='https://idygrafica.com.br';
// Compatibilidade temporária com a antiga proposta Livros. Importar este módulo
// não executa Git: checks permanentes nunca dependem de uma revisão histórica.
export const base='3e7d3a1baf70cde9d564caa93fcb7a76501110be';
export const protectedFiles=null;
const sitemapParser=`
import json, sys, xml.etree.ElementTree as ET
root = ET.fromstring(sys.stdin.read())
prefix = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
assert root.tag == prefix+'urlset', 'sitemap não é um urlset oficial'
urls = []
for item in root.findall(prefix+'url'):
    locs = item.findall(prefix+'loc')
    assert len(locs) == 1 and locs[0].text and locs[0].text.strip(), 'URL sem loc único'
    urls.append(locs[0].text.strip())
assert len(urls) == len(root) and urls, 'sitemap vazio ou com elementos inválidos'
print(json.dumps(urls))
`;

export function sitemapPaths(xml){
 const urls=JSON.parse(execFileSync('python3',['-c',sitemapParser],{input:xml,encoding:'utf8',stdio:['pipe','pipe','pipe']}));
 const paths=urls.map(href=>{
  const url=new URL(href);
  assert.equal(url.origin,origin,'URL fora do domínio oficial: '+href);
  assert.equal(url.href,origin+url.pathname,'URL com parâmetros, fragmento ou forma não canônica: '+href);
  assert(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?$/.test(url.pathname),'Caminho não canônico: '+url.pathname);
  return url.pathname;
 });
 assert.equal(new Set(paths.map(p=>p.replace(/\/$/,''))).size,paths.length,'URLs duplicadas no sitemap');
 assert(paths.includes('/'),'O sitemap deve incluir a página inicial');
 return paths;
}

export const pageFile=path=>path==='/'?'index.html':path.endsWith('/')?path.slice(1)+'index.html':path.slice(1)+'.html';

// Árvore publicável: páginas em HTML, inclusive index de diretórios. Pastas
// de código/recursos e o comprovante do Search Console não são páginas do site.
const privateDirs=new Set(['assets','scripts','node_modules','test','tests']);
async function publishedPages(dir=''){
 const entries=await readdir(dir||'.',{withFileTypes:true});
 const files=[];
 for(const entry of entries){
  if(entry.name.startsWith('.'))continue;
  const path=dir?dir+'/'+entry.name:entry.name;
  if(entry.isDirectory()&&!privateDirs.has(entry.name))files.push(...await publishedPages(path));
  if(entry.isFile()&&/\.html$/i.test(entry.name)&&!/^google[a-f0-9]+\.html$/i.test(entry.name))files.push(path);
 }
 return files;
}


function attr(tag,key){
 const token=tag.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));
 return token?.[1]??token?.[2]??token?.[3];
}
export const jsonLd=html=>[...html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)]
 .filter(([,tag])=>attr(tag,'type')==='application/ld+json').map(([, ,body])=>JSON.parse(body));
export const structuredNodes=html=>jsonLd(html).flatMap(item=>Array.isArray(item)?item:item['@graph']||[item]);

export function auditPageSource(html,path){
 const links=html.match(/<link\b[^>]*>/gi)||[];
 const metas=html.match(/<meta\b[^>]*>/gi)||[];
 const robots=metas.filter(tag=>/^(robots|googlebot|oai-searchbot)$/i.test(attr(tag,'name')||''));
 const title=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
 const description=metas.find(tag=>attr(tag,'name')==='description');
 assert(title,'Título ausente: '+path);
 assert(attr(description||'','content')?.trim(),'Descrição ausente: '+path);
 assert.deepEqual(links.filter(tag=>attr(tag,'rel')==='canonical').map(tag=>attr(tag,'href')),[origin+path],'Canonical incorreta: '+path);
 assert.equal((html.match(/<h1\b/gi)||[]).length,1,'A página deve ter um H1: '+path);
 assert(robots.every(tag=>!/\b(?:noindex|nofollow|none)\b/i.test(attr(tag,'content')||'')),'Indexação desativada no HTML: '+path);
 assert(!/Rua Umbu/i.test(html),'Endereço antigo na página: '+path);
 if(path==='/contato')assert(/sem balcão presencial/i.test(html),'Política de atendimento ausente em Contato');
 const schemas=jsonLd(html);
 if(path==='/')assert(structuredNodes(html).some(n=>[n['@type']].flat().includes('LocalBusiness')),'LocalBusiness ausente na página inicial');
 for(const schema of schemas){
  const data=JSON.stringify(schema);
  assert(!/"(?:aggregateRating|review|openingHours|openingHoursSpecification)"\s*:/.test(data),'Avaliação ou horário não verificado no schema: '+path);
  for(const [,address] of data.matchAll(/"streetAddress":"([^"]+)"/g))assert.equal(address,'Passagem da Luz, 845');
 }
 return {path,title,structuredData:schemas.length>0};
}

export function verifyRobots(text,paths){
 const policy=execFileSync('python3',['-c',`
import json, sys, urllib.robotparser
text, urls = json.load(sys.stdin)
policy = urllib.robotparser.RobotFileParser()
policy.parse(text.splitlines())
print(json.dumps({agent:[u for u in urls if not policy.can_fetch(agent,u)] for agent in ["Googlebot","OAI-SearchBot","GPTBot"]}))
`],{input:JSON.stringify([text,paths.map(path=>origin+path)]),encoding:'utf8'});
 assert.deepEqual(JSON.parse(policy),{Googlebot:[],'OAI-SearchBot':[],GPTBot:[]},'Robots bloqueia URLs canônicas');
 assert(/^Sitemap:\s*https:\/\/idygrafica\.com\.br\/sitemap\.xml\s*$/mi.test(text),'Robots precisa indicar o sitemap oficial');
}

export async function auditLocalSources({checkBuild=false}={}){
 const paths=sitemapPaths(await readFile('sitemap.xml','utf8'));
 const files=paths.map(pageFile);
 assert.deepEqual([...files].sort(),(await publishedPages()).sort(),'Sitemap não inclui todos os documentos oficiais ou aponta para HTML inexistente');
 const originals=await Promise.all(files.map(file=>readFile(file,'utf8')));
 const metadata=paths.map((path,i)=>auditPageSource(originals[i],path));
 assert.equal(new Set(metadata.map(m=>m.title)).size,paths.length,'Títulos reaproveitados entre páginas');
 verifyRobots(await readFile('robots.txt','utf8'),paths);
 if(checkBuild){
  const hash=src=>createHash('sha256').update(src).digest('hex');
  execFileSync(process.execPath,['scripts/seo-technical/build-catalog.mjs'],{stdio:'inherit'});
  const generated=await Promise.all(files.map(file=>readFile(file,'utf8')));
  assert.deepEqual(generated.map(hash),originals.map(hash),'Build alterou HTML oficial: gere e versione o catálogo atualizado');
 }
 return {paths,files,metadata,buildIdempotent:checkBuild};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const report=await auditLocalSources({checkBuild:true});
 console.log(JSON.stringify({verified:true,pages:report.paths.length,pagesWithoutSchema:report.metadata.filter(p=>!p.structuredData).map(p=>p.path),buildIdempotent:report.buildIdempotent}));
}
