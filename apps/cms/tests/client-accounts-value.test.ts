import {describe,it,expect} from 'vitest';
import {clientAccountsValue} from '@/server/client-accounts-value';
const wire=()=>({actor:{id:2,label:'담당자'},version:'sha256:'+'a'.repeat(64),canEdit:false,delegation:{create:true,delete:false},clients:[{id:2,label:'담당자',disabled:false,delegation:{create:true,delete:false},protectedReasons:['self','last_account_manager']}]});
describe('native client account projection',()=>{
 it('keeps independent delegation and both protection reasons',()=>{expect(clientAccountsValue(wire(),2)).toEqual(wire());});
 it.each(['actor','duplicate','unsorted','extra','flag','self','last','disabled-last','missing-self','role','overflow','label','version','write'])('rejects ambiguous %s',kind=>{
  const v:any=wire();if(kind==='actor')v.actor.id=3;else if(kind==='duplicate')v.clients.push(v.clients[0]);else if(kind==='unsorted')v.clients.unshift({...v.clients[0],id:3,protectedReasons:[]});else if(kind==='extra')v.token='private';else if(kind==='flag')v.delegation.create=1;else if(kind==='self')v.clients[0].id=4;else if(kind==='last')v.clients.push({...v.clients[0],id:4,protectedReasons:[]});else if(kind==='disabled-last')v.clients[0].disabled=true;else if(kind==='missing-self')v.clients[0].protectedReasons=['last_account_manager'];else if(kind==='role')v.clients[0].roles=['administrator'];else if(kind==='overflow')v.clients=Array.from({length:1001},(_,i)=>({...v.clients[0],id:i+1,protectedReasons:[]}));else if(kind==='label')v.clients[0].label='bad\u0000';else if(kind==='version')v.version='a'.repeat(64);else v.canEdit=true;
  expect(()=>clientAccountsValue(v,2)).toThrow();
 });
 it('accepts 250 Unicode scalar labels and rejects 251 or malformed Unicode',()=>{const v=wire();v.actor.label='🐕'.repeat(250);expect(clientAccountsValue(v,2).actor.label).toBe(v.actor.label);v.actor.label+='a';expect(()=>clientAccountsValue(v,2)).toThrow();v.actor.label='\ud800';expect(()=>clientAccountsValue(v,2)).toThrow();});
 it('computes last-manager protection from active independent grants only',()=>{const v:any=wire();v.clients.push({id:3,label:'비활성 담당자',disabled:true,delegation:{create:false,delete:true},protectedReasons:[]});expect(clientAccountsValue(v,2).clients).toHaveLength(2);});
 it('preserves a blank native display name without inventing an identity',()=>{const v=wire();v.clients[0].label='';expect(clientAccountsValue(v,2).clients[0].label).toBe('');});
 it('refuses an actor delegation inconsistent with the actor client row',()=>{const v=wire();v.delegation.delete=true;expect(()=>clientAccountsValue(v,2)).toThrow();});
 it('refuses a disabled actor even when the source claims delegation',()=>{const v=wire();v.clients[0].disabled=true;v.clients[0].protectedReasons=['self'];expect(()=>clientAccountsValue(v,2)).toThrow();});
});
