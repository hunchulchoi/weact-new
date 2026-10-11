import {describe,it,expect,vi} from 'vitest';
import {PostgresClientManagementRepository} from '../src/infrastructure/postgres-client-management-repository';
import {clientAccountsValue} from '../src/contracts/client-account-values';
import {clientPermissionsValue} from '../src/contracts/client-permission-values';

const developer={actor_id:'10',login:'maintainer',roles:['administrator'],capabilities:{manage_options:true},cms_policy:null,disabled:false};
const client={actor_id:'20',login:'case.worker',roles:['weact_client'],capabilities:{read:true},cms_policy:{version:1,resources:{'stories.rescue':{view:true,edit:true}} ,accounts:{create:true,delete:false},donations:false},disabled:false};
const pool={query:vi.fn(async(_sql:string,_values:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>=>({rows:[developer,client],rowCount:2}))};

describe('PostgresClientManagementRepository',()=>{
 it('projects accounts from current native identities and explicit account delegation',async()=>{
  const page=await new PostgresClientManagementRepository(pool).read('accounts','10');
  expect(clientAccountsValue(page,10)).toMatchObject({actor:{id:10,label:'maintainer'},canEdit:false,delegation:{create:false,delete:false},clients:[{id:20,label:'case.worker',disabled:false,delegation:{create:true,delete:false},protectedReasons:['last_account_manager']}]});
  expect(pool.query.mock.calls[0]?.[0]).toContain('weact_cms.cms_owned_accounts');
  expect(pool.query.mock.calls[0]?.[0]).not.toMatch(/wordpress|wp_users/i);
 });
 it('projects the permission catalog from stored policy without role inference',async()=>{
  const page=await new PostgresClientManagementRepository(pool).read('permissions','10');
  const checked=clientPermissionsValue(page,10);
  expect(checked.clients[0]).toMatchObject({id:20,accounts:{create:true,delete:false}});
  expect(checked.clients[0]?.resources.find(row=>row.id==='stories.rescue')?.operations).toEqual({view:'allow',create:'unset',edit:'allow',delete:'unset'});
  expect(checked.clients[0]?.resources.find(row=>row.id==='stories.press')?.operations).toEqual({view:'unset',create:'unset',edit:'unset',delete:'unset'});
 });
 it('denies permissions access unless the live account has the explicit administrator capability',async()=>{
  pool.query.mockResolvedValueOnce({rows:[{...developer,capabilities:{manage_options:false}}],rowCount:1});
  await expect(new PostgresClientManagementRepository(pool).read('permissions','10')).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('does not grant delegated account access from a role name or disabled account',async()=>{
  pool.query.mockResolvedValueOnce({rows:[{...developer,roles:['administrator'],capabilities:{},disabled:false}],rowCount:1});
  await expect(new PostgresClientManagementRepository(pool).read('accounts','10')).rejects.toMatchObject({code:'FORBIDDEN'});
  pool.query.mockResolvedValueOnce({rows:[{...client,disabled:true}],rowCount:1});
  await expect(new PostgresClientManagementRepository(pool).read('accounts','20')).rejects.toMatchObject({code:'FORBIDDEN'});
 });
});
