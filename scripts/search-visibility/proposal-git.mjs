import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

export function git(...args){
 return execFileSync('git',args,{encoding:'utf8',maxBuffer:20_000_000});
}

export function proposalRange(args=process.argv.slice(2)){
 const values=new Map();
 for(let i=0;i<args.length;i+=2){
  const name=args[i],value=args[i+1];
  assert(['--base','--head'].includes(name)&&value&&!values.has(name),'Uso: scope.mjs --base <SHA-base> [--head <SHA-alvo>]');
  values.set(name,value);
 }
 assert(values.has('--base'),'Informe a referência da proposta em --base; não use um baseline histórico global.');
 // --end-of-options evita interpretar uma referência recebida como opção Git.
 const resolve=ref=>git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
 const target=resolve(values.get('--head')||'HEAD');
 const trustedBase=resolve(values.get('--base'));
 const base=git('merge-base',trustedBase,target).trim();
 const changed=git('diff','--name-only','--no-renames','-z',base,target,'--').split('\0').filter(Boolean);
 return {base,target,changed};
}

export function assertAllowed(changed,allowed){
 const outside=changed.filter(path=>!allowed.has(path));
 assert.equal(outside.length,0,'Arquivos fora do escopo da proposta:\n'+outside.join('\n'));
}
