import assert from 'node:assert/strict';
import {readdir,readFile,stat} from 'node:fs/promises';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {pageFile,sitemapPaths} from '../search-visibility/source.mjs';

const output='.idy-public';
const xml=await readFile('sitemap.xml','utf8');
test('a publicação mantém o sitemap, páginas, verificação e recursos oficiais', async()=>{
 assert.equal(await readFile(output+'/sitemap.xml','utf8'),xml);
 assert.equal(await readFile(output+'/robots.txt','utf8'),await readFile('robots.txt','utf8'));
 for(const path of sitemapPaths(xml)){
  const file=pageFile(path);
  assert.deepEqual(await readFile(output+'/'+file),await readFile(file),file);
 }
 for(const file of (await readdir('.')).filter(f=>/^google[a-f0-9]+\.html$/.test(f))){
  assert.deepEqual(await readFile(output+'/'+file),await readFile(file),file);
 }
 for(const file of ['assets/loja/app.js','assets/logo-idy-grafica-480.webp','favicon.ico']){
  assert((await stat(output+'/'+file)).size>0,file);
 }
});
test('o diretório público não inclui backups, relatórios nem scripts internos',async()=>{
 const files=await readdir(output,{recursive:true});
 for(const file of files)assert(!/^(scripts|\.github)(\/|$)|\.(zip|tar|7z|gz|bak|md|env|log)$/i.test(file),file);
 const config=execFileSync('python3',['-c',
  "import tomllib; b=tomllib.load(open('netlify.toml','rb'))['build'];print(b['publish']);print(b['command'])"
 ],{encoding:'utf8'});
 assert.equal(config.trim(),output+'\nnode scripts/seo-technical/build-public.mjs');
});
