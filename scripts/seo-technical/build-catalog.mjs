import {buildDigitalPages} from '../digital-products/build-pages.mjs';
import {digitalProducts} from '../../assets/loja/digital-products.js';
// Pré-renderização idempotente. Preços/opções continuam vindo só do catálogo atual.
import {readFile,writeFile} from 'node:fs/promises';
import {products} from '../../assets/loja/catalog.js';
import {renderProductCard} from '../../assets/loja/product-card.js';
import {renderShowcaseFilters} from '../../assets/loja/showcase.js';
const origin='https://idygrafica.com.br/';
const html=await readFile('index.html','utf8');
const marker=/<!-- idy:catalog:start -->[\s\S]*?<!-- idy:catalog:end -->/;
if(!marker.test(html))throw new Error('Marcadores do catálogo ausentes. Não sobrescrever o HTML.');
const cards=products.map(renderProductCard).join('');
// A vitrine é uma coleção. Itens sem oferta não devem gerar Product incompleto.
const schema={
 '@context':'https://schema.org',
 '@graph':[
  {'@type':'CollectionPage','@id':origin+'#webpage',url:origin,name:'Loja IDY Gráfica em Porto Alegre',inLanguage:'pt-BR',isPartOf:{'@id':origin+'#website'},mainEntity:{'@id':origin+'#catalogo'}},
  {'@type':'ItemList','@id':origin+'#catalogo',name:'Produtos da IDY Gráfica',numberOfItems:products.length,itemListElement:products.map((p,index)=>({'@type':'ListItem',position:index+1,item:{'@type':'Thing','@id':origin+'#produto-'+p.id,name:digitalProducts[p.id]?.name||p.name,description:digitalProducts[p.id]?digitalProducts[p.id].description+' · Personalização em Porto Alegre; produção sob consulta.':p.description,url:digitalProducts[p.id]?origin.slice(0,-1)+digitalProducts[p.id].url:origin+'#produto-'+p.id}}))}
 ]
};
const json=JSON.stringify(schema).replace(/</g,'\\u003c');
const next=html.replace(marker,'<!-- idy:catalog:start -->'+cards+'<!-- idy:catalog:end -->').replace(/(<script type="application\/ld\+json" id="idy-catalog-schema">)[\s\S]*?(<\/script>)/,'$1'+json+'$2');
const output=next.replace(/<!-- idy:filters:start -->[\s\S]*?<!-- idy:filters:end -->/,'<!-- idy:filters:start -->'+renderShowcaseFilters()+'<!-- idy:filters:end -->');
await writeFile('index.html',output);
await buildDigitalPages(output);

// As tabelas do receituário usam os mesmos totais do carrinho, sem valores duplicados.
const receiptPath='receituario-controlado/index.html';
let receipts=await readFile(receiptPath,'utf8');
const receiptOptions=products.find(p=>p.id==='blocos').options;
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
for(const [marker,id] of [['preto-e-branco','formato-16-pb'],['colorido','a5-75g-colorido']]){
 const option=receiptOptions.find(o=>o.id===id);
 if(!option?.quantityTotals) throw new Error('Tabela de receituário ausente: '+id);
 const start='<!-- idy:receipt:'+marker+':start -->',end='<!-- idy:receipt:'+marker+':end -->';
 const a=receipts.indexOf(start), b=receipts.indexOf(end,a+start.length);
 if(a<0||b<0)throw new Error('Marcadores da tabela de receituário ausentes: '+marker);
 const rows=Object.entries(option.quantityTotals).map(([n,cents])=>'<tr><th scope="row">'+n+' '+(n==='1'?'bloco':'blocos')+'</th><td>'+currency.format(cents/100)+'</td></tr>').join('');
 receipts=receipts.slice(0,a+start.length)+rows+receipts.slice(b);
}
await writeFile(receiptPath,receipts);
console.log('Catálogo inicial gerado com '+products.length+' produtos, usando o mesmo componente da loja.');
