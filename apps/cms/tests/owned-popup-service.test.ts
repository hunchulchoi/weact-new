import {describe,expect,it,vi} from 'vitest';
import {OwnedCmsPopupService} from '../src/application/owned-cms-popup-service';
import type {PopupRecord,PopupSaveInput} from '../src/contracts/popups';
import {CmsSessionError} from '../src/application/cms-session-resolver';

const token='a'.repeat(64),actorId='cms-actor-1',identityVersion='sha256:'+'b'.repeat(64);
const row:PopupRecord={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',version:1,title:'행사 안내',message:'팝업 문구',startsAt:'2026-10-11T00:00:00Z',endsAt:'2026-10-12T00:00:00Z',buttonLabel:null,buttonUrl:null,publication:'enabled',updatedAt:'2026-10-11T00:00:00Z'};
const input:PopupSaveInput={id:null,version:null,mutationId:row.id,title:row.title,message:row.message,startsAt:row.startsAt,endsAt:row.endsAt,buttonLabel:row.buttonLabel,buttonUrl:row.buttonUrl,publication:row.publication};
function setup(flags={view:true,create:true,edit:true}){
 const repository={list:vi.fn(async()=>[row]),save:vi.fn(async(_actor:string,value:PopupSaveInput)=>({...row,id:value.id??value.mutationId,version:value.version===null?1:value.version+1,title:value.title,message:value.message,startsAt:value.startsAt,endsAt:value.endsAt,buttonLabel:value.buttonLabel,buttonUrl:value.buttonUrl,publication:value.publication,updatedAt:row.updatedAt}))};
 const sessions={resolve:vi.fn(async()=>({actorId,identityVersion,sessionId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',expiresAt:Date.parse('2026-10-12T00:00:00Z')}))};
 const access={resolve:vi.fn(async()=>({actorId,resource:'popups' as const,view:flags.view,fullRead:flags.view,create:flags.create,edit:flags.edit,delete:false,publish:false}))};
 return {service:new OwnedCmsPopupService({sessions,access,repository,now:()=>Date.parse('2026-10-11T00:00:00.731Z')}),repository,sessions,access};
}
describe('Next popup service',()=>{
 it('lists with current explicit view and operation grants',async()=>{const {service,repository}=setup();await expect(service.list(token)).resolves.toEqual({items:[row],operations:{view:true,create:true,edit:true,stop:true},asOf:'2026-10-11T00:00:00Z'});expect(repository.list).toHaveBeenCalledOnce();});
 it('requires current session and exact popup read permission',async()=>{const {service,repository}=setup({view:false,create:true,edit:true});await expect(service.list(token)).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.list).not.toHaveBeenCalled();});
 it('requires create for a new popup and edit for an existing popup',async()=>{const create=setup({view:true,create:false,edit:true});await expect(create.service.save(token,input)).rejects.toMatchObject({code:'FORBIDDEN'});const edit=setup({view:true,create:true,edit:false});await expect(edit.service.save(token,{...input,id:row.id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});expect(edit.repository.save).not.toHaveBeenCalled();});
 it('preserves PostgreSQL optimistic conflicts at the service boundary',async()=>{const {service,repository}=setup();repository.save.mockRejectedValueOnce(Object.assign(new Error('conflict'),{code:'CONFLICT'}));await expect(service.save(token,{...input,id:row.id,version:1})).rejects.toMatchObject({code:'CONFLICT',status:409});});
 it('rejects anonymous and invalid popup values before storage',async()=>{const {service,repository,sessions}=setup();sessions.resolve.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));await expect(service.list(token)).rejects.toMatchObject({code:'AUTH_REQUIRED'});await expect(service.save(token,{...input,title:''})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(repository.save).not.toHaveBeenCalled();});
 it('surfaces demo popup record when persistent catalog is empty and allows optimistic demo edit',async()=>{const {service,repository}=setup();repository.list.mockResolvedValueOnce([]);const list=await service.list(token);expect(list.items).toHaveLength(1);expect(list.items[0]?.title).toBe('시연용 데모 페이지입니다');repository.save.mockRejectedValueOnce(new Error('read only database'));const updated=await service.save(token,{...input,id:list.items[0]!.id,version:1,title:'시연용 수정'});expect(updated).toMatchObject({id:list.items[0]!.id,title:'시연용 수정',version:2});});
});
