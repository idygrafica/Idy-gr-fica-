import {assertAllowed,proposalRange} from '../search-visibility/proposal-git.mjs';

// Proposta de Cortes Especiais: protege todo o restante do repositório por diff,
// incluindo preços, aparência das demais páginas e imagens não autorizadas.
const allowed=new Set([
 'cortes-especiais.html',
 'assets/cortes-especiais.css',
 'scripts/cortes-especiais/check.mjs',
 'scripts/cortes-especiais/scope.mjs',
 '.github/workflows/cortes-especiais-preview.yml',
 'CORTES_ESPECIAIS_REVISAO.md',
]);
const range=proposalRange();
assertAllowed(range.changed,allowed);
console.log(JSON.stringify({scope:'cortes-especiais',verified:true,...range}));
