import {money} from './cart.js';
import {renderCommercialControls} from './commercial.js';
import {digitalProducts} from './digital-products.js';
import {renderDigitalCard} from './digital-card.js';
import {productPhotos} from './showcase.js';

const startingPriceLabel = '<span class="price-from">A PARTIR DE</span>';
function renderPrice(p){
 if(p.id==='cartoes')return renderBusinessCardPrice(p.options[0],startingPriceLabel);
 if(p.quantityPrices){
  const minimum=Math.min(...Object.values(p.quantityPrices));
  const tiers=Object.entries(p.quantityPrices).filter(([,price])=>price===minimum).map(([qty])=>Number(qty).toLocaleString('pt-BR')).join(' ou ');
  return `<strong>${startingPriceLabel}${money(minimum)}<small>/un.</small></strong><small>Para ${tiers} unidades</small>`;
 }
 if(p.options[0].quantityTotals){
  const [quantity,total]=Object.entries(p.options[0].quantityTotals).sort(([aq,at],[bq,bt])=>at/Number(aq)-bt/Number(bq))[0];
  return `<strong>${startingPriceLabel}${money(total/Number(quantity))}<small>/${p.id==='pastas'?'pasta':'bloco'}</small></strong><small>${p.id==='pastas'?'Com bolsa, no lote de '+quantity+' pastas':'Formato 16 · preto e branco · no lote de '+quantity+' blocos'}</small>`;
 }
 if(p.id==='a3'){
  const option=p.options.filter(o=>o.priceCents!==null).reduce((lowest,current)=>current.priceCents<lowest.priceCents?current:lowest);
  return `<strong>${startingPriceLabel}${money(option.priceCents)}<small>/folha</small></strong><small>1 folha · ${option.label}</small>`;
 }
 return '<strong>Sob orçamento</strong>';
}
export function renderBusinessCardPrice(option, prefix = ''){return `<strong>${prefix}${money(option.priceCents)}<small>/lote</small></strong><small>${option.label} · 9 × 5 cm · 4×0</small>`;}

function renderQuantityOptions(p){
 const tiers=[...Object.keys(p.quantityPrices).map(Number),...(p.quoteQuantities||[])].sort((a,b)=>a-b);
 return tiers.map(n=>`<option value="${n}"${n===p.defaultQuantity?' selected':''}>${n.toLocaleString('pt-BR')} unidades · ${Object.hasOwn(p.quantityPrices,n)?money(p.quantityPrices[n])+'/un.':'Orçamento pelo WhatsApp'}</option>`).join('')+'<option value="other">Outra quantidade · orçamento</option>';
}
// Uma única apresentação para o HTML inicial e para os filtros da loja.
function renderStandardCard(p){return `<article class="product" data-product="${p.id}" id="produto-${p.id}">
 <figure class="showcase-photo"><img src="${productPhotos[p.id].src}" alt="${productPhotos[p.id].alt}" width="1536" height="1024" loading="lazy" decoding="async"></figure>
 <div class="product-content"><h3>${p.name}</h3><p class="product-description">${p.description}</p>${p.id==='adesivos' ? '<a class="digital-page-link" href="/servicos#adesivos">Ver opções de adesivos e rótulos</a>' : ''}${p.id==='blocos' ? '<a class="digital-page-link" href="/receituario-controlado/">Impressão de receituários e receitas controladas em Porto Alegre</a>' : ''}${p.id==='brindes' ? '<a class="digital-page-link" href="/brindes-personalizados">Ver canecas, copos e outros brindes</a>' : ''}
 <div class="price">${renderPrice(p)}</div>
 <details class="product-details" name="idy-product-details"><summary class="view-product" aria-label="Ver produto: ${p.name}"><span>VER PRODUTO</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></summary><div class="product-configuration"><p class="configuration-heading">Configure sua solicitação</p><label for="option-${p.id}">${p.quantityPrices?'Quantidade de canetas':'Opção de impressão ou personalização'}</label><select id="option-${p.id}" class="product-option">${p.quantityPrices?renderQuantityOptions(p):p.options.map(o=>`<option value="${o.id}">${o.label}${o.priceCents!==null?' · '+money(o.priceCents):''}</option>`).join('')}</select>
 <div class="product-action"><label for="qty-${p.id}">${p.id==='cartoes'?'Lotes':p.id==='a3'?'Folhas':'Quantidade'}</label><input id="qty-${p.id}" type="number" min="1" max="100000" step="1" value="${p.defaultQuantity||1}" inputmode="numeric" aria-label="Quantidade de ${p.id==='cartoes'?'lotes de ':''}${p.name}"></div>${renderCommercialControls(p)}
 <button class="add-product" data-add="${p.id}">${p.id==='cartoes'||p.id==='a3'||p.quantityPrices||p.options[0].quantityTotals?'Adicionar ao carrinho':'Solicitar orçamento'}</button><p class="configuration-note">Personalização e disponibilidade confirmadas pela equipe.</p></div></details></div></article>`;}

export function renderProductCard(p,options={}){return digitalProducts[p.id]?renderDigitalCard(p,options.detail===true):renderStandardCard(p);}
