import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';

const origin='https://idygrafica.com.br';
const extensions=/\.(?:webp|png|jpe?g|svg|gif|avif|ico)$/i;
const attr=(tag,key)=>{
 const match=tag.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));
 return match?.[1]??match?.[2]??match?.[3]??'';
};
const cssUrls=source=>[...source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)]
 .map(match=>match[1]??match[2]??match[3]);
function allowedImage(buffer,path){
 const ext=path.split('.').at(-1).toLowerCase();
 if(ext==='webp')return buffer.subarray(0,4).toString()==='RIFF'&&buffer.subarray(8,12).toString()==='WEBP';
 if(ext==='png')return buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(ext==='jpg'||ext==='jpeg')return buffer[0]===255&&buffer[1]===216;
 if(ext==='svg')return /<svg(?:\s|>)/i.test(buffer.subarray(0,4096).toString());
 if(ext==='gif')return /^GIF8[79]a/.test(buffer.subarray(0,6).toString());
 if(ext==='ico')return buffer[0]===0&&buffer[1]===0&&buffer[2]===1&&buffer[3]===0;
 if(ext==='avif')return buffer.subarray(4,8).toString()==='ftyp';
 return false;
}
export async function verifyVisualAssets(output,paths,files){
 const root=resolve(output);
 const refs=new Map();
 const styles=new Set();
 const external=new Set();
 const missing=[];
 let imageTags=0;
 const add=(reference,base,from,kind='image')=>{
  if(!reference || /^(?:data:|blob:|#)/i.test(reference))return;
  let url;
  try{url=new URL(reference.trim().replaceAll('&amp;','&'),origin+base)}catch{return}
  let path;
  try{path=decodeURIComponent(url.pathname)}catch{return}
  if(kind==='image'&&!extensions.test(path))return;
  if(url.origin!==origin){if(kind==='image')external.add(url.href);return}
  if(kind==='style'){styles.add(path);return}
  const pages=refs.get(path)??new Set();
  pages.add(from);
  refs.set(path,pages);
 };
 function srcset(value,base,from){
  if(!value||value.trim().startsWith('data:'))return;
  for(const item of value.split(','))add(item.trim().split(/\s+/)[0],base,from);
 }
 for(let i=0;i<paths.length;i++){
  const path=paths[i];
  const html=await readFile(resolve(root,files[i]),'utf8');
  if(!html.includes('data-idy-template="v1"')||!html.includes('/assets/idy-template.css'))throw new Error('Template ausente: '+path);
  const tags=html.match(/<(?:img|source|video|link|meta)\b[^>]*>/gi)??[];
  for(const tag of tags){
   if(/^<img\b/i.test(tag)){imageTags++;add(attr(tag,'src'),path,path);srcset(attr(tag,'srcset'),path,path)}
   if(/^<source\b/i.test(tag)){add(attr(tag,'src'),path,path);srcset(attr(tag,'srcset'),path,path)}
   if(/^<video\b/i.test(tag))add(attr(tag,'poster'),path,path);
   if(/^<link\b/i.test(tag)){
    const rel=attr(tag,'rel').toLowerCase();
    if(rel.split(/\s+/).includes('stylesheet'))add(attr(tag,'href'),path,path,'style');
    else if(rel.includes('icon')||attr(tag,'as')==='image')add(attr(tag,'href'),path,path);
   }
   if(/^<meta\b/i.test(tag)&&/^(?:og:image(?::url|:secure_url)?|twitter:image)$/.test(attr(tag,'property')||attr(tag,'name')))add(attr(tag,'content'),path,path);
  }
  for(const url of cssUrls(html))add(url,path,path);
 }
 for(const path of styles){
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)){missing.push('CSS fora do artefato: '+path);continue}
  try{
   const css=await readFile(file,'utf8');
   for(const url of cssUrls(css))add(url,path,path);
  }catch{missing.push('CSS ausente: '+path)}
 }
 for(const [path,pages] of refs){
  const file=resolve(root,'.'+path);
  try{
   if(!file.startsWith(root+sep))throw new Error('fora do artefato');
   const info=await stat(file);
   if(!info.isFile()||info.size===0)throw new Error('vazio ou não é arquivo');
   const buffer=await readFile(file);
   if(!allowedImage(buffer,path))throw new Error('assinatura de imagem inválida');
  }catch(error){missing.push(path+' ('+[...pages].join(', ')+'): '+error.message)}
 }
 if(missing.length)throw new Error('Auditoria visual IDY: '+missing.length+' recurso(s) inválido(s)\n'+missing.join('\n'));
 console.log('Auditoria visual IDY: '+paths.length+' páginas, '+imageTags+' tags img, '+refs.size+' imagens locais únicas, '+styles.size+' CSS locais; nenhum recurso ausente ou vazio. '+external.size+' imagens externas (não verificadas).');
 return {pages:paths.length,imageTags,images:refs.size,styles:styles.size,external:external.size};
}
