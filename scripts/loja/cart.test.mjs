import test from 'node:test';
import assert from 'node:assert/strict';
import {products} from '../../assets/loja/catalog.js';
import {addItem,itemDetails,restoreCart,summarize,whatsappUrl,quantity,money} from '../../assets/loja/cart.js';
test('os oito produtos originais e dois novos estão cadastrados com IDs únicos',()=>{
 assert.equal(products.length,10);assert.equal(new Set(products.map(p=>p.id)).size,10);
});
test('somente opções aprovadas por folha ou lote têm preço fixo; opções sob consulta não recebem valores inventados',()=>{
 for(const p of products)for(const o of p.options)assert.equal(o.priceCents,p.id==='a3'?({frente:450,duplex:700,'a4-75g-frente':220,'a3-couche-300g-frente':450,'a3-supremo-250g-frente':500}[o.id]):p.id==='cartoes'?({100:2000,500:8900,1000:14000}[o.id]):null);
});
for (const [qty,side,total] of [[1,'frente',450],[3,'frente',1350],[10,'frente',4500],[100,'frente',45000],[1,'duplex',700],[3,'duplex',2100],[10,'duplex',7000],[100,'duplex',70000]]) {
 test(`${qty} folha(s) A3 ${side}: ${total} centavos`,()=>assert.equal(summarize(addItem([],'a3',side,qty)).knownTotalCents,total));
}
test('mesma opção acumula quantidades, frente e verso permanece separado',()=>{
 let cart=addItem([],'a3','frente',2);cart=addItem(cart,'a3','frente',1);cart=addItem(cart,'a3','duplex',2);
 assert.equal(cart.length,2);assert.equal(cart[0].quantity,3);assert.equal(summarize(cart).knownTotalCents,2750);
});
test('itens sob orçamento não recebem preço fictício nem viram total fechado',()=>{
 const cart=addItem(addItem([],'a3','frente',3),'adesivos','personalizado',1);const summary=summarize(cart);
 assert.equal(summary.knownTotalCents,1350);assert.equal(summary.pending,1);assert.equal(summary.items[1].totalCents,null);
 const text=new URL(whatsappUrl(cart)).searchParams.get('text');
 assert.match(text,/Subtotal dos itens com valor calculado/);assert.match(text,/Preço a confirmar/);assert.doesNotMatch(text,/85,00|94,00/);
});
test('carrinho guarda apenas IDs e quantidades, nunca aceita preço injetado no armazenamento',()=>{
 const cart=restoreCart(JSON.stringify([{productId:'a3',optionId:'frente',quantity:3,priceCents:1,totalCents:1}]));
 assert.deepEqual(cart,[{productId:'a3',optionId:'frente',quantity:3}]);assert.equal(summarize(cart).knownTotalCents,1350);
});
test('armazenamento quebrado, opções removidas e quantidades inválidas não geram pedidos',()=>{
 for(const raw of ['broken','{}','null','1','[{"productId":"x"}]'])assert.deepEqual(restoreCart(raw),[]);
 for(const value of [0,-1,1.5,Infinity,NaN,100001,'', 'abc'])assert.throws(()=>quantity(value));
 assert.throws(()=>itemDetails({productId:'a3',optionId:'inventado',quantity:1}));
});
test('restauração consolida duplicados e preserva a quantidade válida',()=>{
 const cart=restoreCart(JSON.stringify([{productId:'a3',optionId:'frente',quantity:2},{productId:'a3',optionId:'frente',quantity:1}]));
 assert.equal(cart.length,1);assert.equal(cart[0].quantity,3);
});
test('link comercial correto, texto codificado e A3 calculada de forma determinística',()=>{
 const link=new URL(whatsappUrl(addItem([],'a3','frente',3)));assert.equal(link.origin,'https://wa.me');assert.equal(link.pathname,'/5551981687562');
 assert.match(link.searchParams.get('text'),/Total: R\$\s13,50/);assert.match(link.searchParams.get('text'),/Unitário: R\$\s4,50/);
 assert.throws(()=>whatsappUrl([]));assert.match(money(60000),/600,00/);
});
