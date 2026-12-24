import {cp,mkdir,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {sitemapPaths,pageFile} from '../search-visibility/source.mjs';
import './build-catalog.mjs';
import {verifyVisualAssets} from './verify-visual-assets.mjs';

const output='.idy-public';
const paths=sitemapPaths(await readFile('sitemap.xml','utf8'));
const pages=paths.map(pageFile);
const verification=(await readdir('.')).filter(file=>/^google[a-f0-9]+\.html$/.test(file));
await rm(output,{recursive:true,force:true});
await mkdir(output);
for(const file of [...pages,'favicon.ico','sitemap.xml','robots.txt',...verification]){
 const destination=output+'/'+file;
 await mkdir(dirname(destination),{recursive:true});
 if(pages.includes(file)){
  const html=await readFile(file,'utf8');
  if(!/<html\b[^>]*>/i.test(html)||!/<\/head>/i.test(html))throw new Error('HTML sem estrutura de template: '+file);
  const templated=html.replace(/<html\b([^>]*)>/i,'<html$1 data-idy-template="v1">')
   .replace(/<\/head>/i,'<link rel="stylesheet" href="/assets/idy-template.css">\n</head>');
  await writeFile(destination,templated);
 }else await cp(file,destination);
}
await cp('assets',output+'/assets',{
 recursive:true,
 filter: path=>!path.split('/').some(name=>name.startsWith('.')) &&
  !/\.(zip|tar|gz|7z|bak|md|env|log)$/i.test(path)
});
const campaignAssets=(await readdir('brindes-final-de-ano')).filter(file=>/^[a-z0-9-]+\.(css|webp)$/.test(file));
for(const file of campaignAssets)
 await cp('brindes-final-de-ano/'+file,output+'/brindes-final-de-ano/'+file);
await verifyVisualAssets(output,paths,pages);
console.log('Artefato público: '+pages.length+' páginas e recursos do site, sem backups nem relatórios internos.');
