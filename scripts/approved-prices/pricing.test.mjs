import {test} from 'node:test';
import assert from 'node:assert/strict';
import {products} from '../../assets/loja/catalog.js';
import {addItem,itemDetails,summarize,restoreCart,whatsappUrl} from '../../assets/loja/cart.js';
const receipt='a5-75g-colorido',ready={mode:'ready'},create=reference=>({mode:'create',reference});
for(const [id,unit]of [['a4-75g-frente',450],['a3-couche-300g-frente',450],['a3-supremo-250g-frente',500]])for(const quantity of [1,3,10,100])test(`${id}, ${quantity} folha(s): unitário ${unit}, total ${unit*quantity} centavos`,()=>{const i=itemDetails({productId:'a3',optionId:id,quantity});assert.equal(i.option.priceCents,unit);assert.equal(i.totalCents,quantity*unit);});
for(const [quantity,total,unit]of [[1,5000,5000],[5,19000,3800],[10,34000,3400]])for(const artwork of [ready,create('Receita')])test(`${quantity} bloco(s), arte ${artwork.mode}: produção ${total} e serviço único`,()=>{const c=addItem([],'blocos',receipt,quantity,artwork),s=summarize(c);assert.equal(s.items[0].option.priceCents,unit);assert.equal(s.productionTotalCents,total);assert.equal(s.artworkTotalCents,artwork.mode==='create'?10000:0);assert.equal(s.knownTotalCents,total+(artwork.mode==='create'?10000:0));assert.equal(s.pending,0);});
for(const quantity of [2,4,6,11,20,100])test(`Receituário em quantidade ${quantity} não aprovada exige orçamento`,()=>{const s=summarize(addItem([],'blocos',receipt,quantity,create('Receita')));assert.equal(s.items[0].totalCents,null);assert.equal(s.items[0].option.priceCents,null);assert.equal(s.knownTotalCents,10000);assert.equal(s.pending,1);});
test('Consolidação usa a tiragem final exata: 1+4=5, 5+5=10, depois 11 vira consulta',()=>{let c=addItem([],'blocos',receipt,1,create('X'));c=addItem(c,'blocos',receipt,4,create('X'));assert.equal(summarize(c).knownTotalCents,29000);c=addItem(c,'blocos',receipt,5,create('X'));assert.equal(summarize(c).knownTotalCents,44000);c=addItem(c,'blocos',receipt,1,create('X'));assert.equal(summarize(c).knownTotalCents,10000);assert.equal(summarize(c).pending,1);});
test('A mesma arte entre recibos, formatos e produtos cobra uma vez; outra arte cobra mais R$100',()=>{let c=addItem([],'blocos',receipt,5,create('Marca'));c=addItem(c,'blocos-personalizados','digital:A5',100,create(' marca '));assert.equal(summarize(c).artworkTotalCents,10000);c=addItem(c,'blocos',receipt,10,create('Outra'));assert.equal(summarize(c).artworkTotalCents,20000);assert.equal(c.length,3);});
test('Arte pronta e criação permanecem configurações separadas; remover recalcula serviço',()=>{let c=addItem([],'blocos',receipt,5,ready);c=addItem(c,'blocos',receipt,5,create('X'));assert.equal(c.length,2);assert.equal(summarize(c).knownTotalCents,48000);assert.equal(summarize(c.slice(0,1)).artworkTotalCents,0);});
test('Restaurar e editar recalculam os preços atuais e ignoram preços e taxas injetados',()=>{const c=restoreCart(JSON.stringify([{productId:'blocos',optionId:receipt,quantity:10,priceCents:1,totalCents:1,artwork:{...create('X'),priceCents:1}}]));assert.equal(summarize(c).knownTotalCents,44000);c[0].quantity=5;assert.equal(summarize(c).knownTotalCents,29000);c[0].quantity=2;assert.equal(summarize(c).pending,1);});
test('Receituários antigos sem preço e impressões A3 sulfite continuam válidos',()=>{for(const id of ['a7','a6','a5'])assert.equal(itemDetails({productId:'blocos',optionId:id,quantity:10}).totalCents,null);assert.equal(itemDetails({productId:'a3',optionId:'frente',quantity:3}).totalCents,1350);assert.equal(itemDetails({productId:'a3',optionId:'duplex',quantity:100}).totalCents,70000);});
test('Pastas digitais, opções tradicionais antigas e blocos offset 90 g continuam sob consulta',()=>{for(const id of ['4x0','4x4'])assert.equal(itemDetails({productId:'pastas',optionId:id,quantity:100}).totalCents,null);for(const p of products.filter(p=>['pastas-digitais-simples','blocos-personalizados'].includes(p.id)))for(const o of p.options){const i=itemDetails({productId:p.id,optionId:o.id,quantity:100,artwork:ready});assert.equal(i.totalCents,null);}});
test('Pedido misto e WhatsApp incluem formato, papel, folhas, valor unitário, total e taxa única',()=>{let c=addItem([],'a3','a4-75g-frente',10);c=addItem(c,'a3','a3-couche-300g-frente',2);c=addItem(c,'a3','a3-supremo-250g-frente',2);c=addItem(c,'blocos',receipt,5,create('Receita'));assert.equal(summarize(c).knownTotalCents,35400);const u=new URL(whatsappUrl(c)),text=u.searchParams.get('text');assert.equal(u.pathname,'/5551981687562');for(const r of [/A4.*75 g/,/A3.*couché 300 g/,/Supremo 250 g/,/50 folhas/,/5 bloco\(s\)/,/38,00/,/190,00/,/100,00/,/354,00/,/uma vez por arte/])assert.match(text,r);});
test('Quantidades inválidas e arte sem identificação não geram itens',()=>{for(const n of [0,-1,1.2,100001])assert.throws(()=>addItem([],'blocos',receipt,n,ready));assert.throws(()=>addItem([],'blocos',receipt,5,create('')));});

const pb='formato-16-pb';
for (const [quantity,total] of [[1,3000],[2,5000],[3,6000],[4,8000],[5,9500],[10,14000],[20,25000],[40,41000]]) {
 test(`Receituário comum preto e branco formato 16: ${quantity} bloco(s) total ${total} centavos`,()=>{
  const cart=addItem([],'blocos',pb,quantity);
  const item=summarize(cart).items[0];
  assert.equal(item.totalCents,total);
  assert.equal(item.option.priceCents,total/quantity);
  assert.match(item.option.label,/preto e branco.*formato 16.*50 folhas.*1 via/);
 });
}
test('Receituários preto e branco não usam preço colorido, e tiragem não listada é orçamento',()=>{
 let cart=addItem([],'blocos',pb,5);
 cart=addItem(cart,'blocos',receipt,5,ready);
 assert.equal(cart.length,2);
 assert.equal(summarize(cart).knownTotalCents,28500);
 const text=new URL(whatsappUrl(cart)).searchParams.get('text');
 assert.match(text,/preto e branco · formato 16 · 50 folhas · 1 via/);
 assert.match(text,/Total: R\$\s95,00/);
 assert.match(text,/A5 · 75 g · 50 folhas · colorido/);
 assert.match(text,/Total: R\$\s190,00/);
 cart[0].quantity=6;
 assert.equal(summarize(cart).knownTotalCents,19000);
 assert.equal(summarize(cart).pending,1);
});
test('A4 de 75 g colorido frente é opção inicial e cobra R$ 4,50 por folha',()=>{
 const product=products.find(p=>p.id==='a3');
 assert.equal(product.options[0].id,'a4-75g-frente');
 assert.equal(itemDetails({productId:'a3',optionId:'a4-75g-frente',quantity:1}).totalCents,450);
});
