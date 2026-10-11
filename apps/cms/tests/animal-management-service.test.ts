import {describe,it,expect,vi} from 'vitest';
import {AnimalManagementService} from '../src/application/animal-management-service';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';

const id='b35ce31e-6228-5387-9984-697c51cd7293',actorId='weact:staff-17';
const detail={id,version:3,name:'나무',species:'dog',sex:'female',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T01:02:03.123456Z',canEdit:false,notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:'건강 메모',personality:null,care:null,rescueBackground:null}};
const grant={actorId,resource:'animals' as const,view:true,fullRead:false,create:false,edit:true,delete:false,publish:false};
function setup(accessGrant:typeof grant|null=grant){
 const repository={list:vi.fn(async()=>({total:1,items:[detail]})),detail:vi.fn(async()=>detail),history:vi.fn(async()=>({id,version:3,items:[]})),saveName:vi.fn(async()=>({...detail,version:4,name:'새 이름'})),saveState:vi.fn(async()=>({...detail,version:4,adoption:'adopted',application:'closed',publicTab:'adopted'}))};
 const service=new AnimalManagementService({sessions:{resolve:async()=>({actorId,sessionId:'12345678-1234-4234-8234-123456789abc',expiresAt:10,identityVersion:'sha256:'+'a'.repeat(64)})},access:{resolve:async()=>accessGrant},repository:repository as never});
 return {service,repository};
}
const mutationId='12345678-1234-4234-8234-123456789abc';

describe('native animal management service',()=>{
 it('requires an explicit animals view grant and keeps list/detail UUIDs stable',async()=>{
  const {service,repository}=setup();
  await expect(service.list('token',EMPTY_ANIMAL_FILTERS)).resolves.toMatchObject({items:[{id,canEdit:false}]});
  await expect(service.detail('token',id)).resolves.toMatchObject({id,canEdit:true,canChangeState:{adoption:true,application:true}});
  expect(repository.list).toHaveBeenCalledWith(EMPTY_ANIMAL_FILTERS);expect(repository.detail).toHaveBeenCalledWith(id);
 });
 it('does not read animal rows when the actor lacks an explicit view grant',async()=>{
  const {service,repository}=setup({...grant,view:false});
  await expect(service.list('token',EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(repository.list).not.toHaveBeenCalled();
 });
 it('applies name writes only after the explicit edit grant and checks the version receipt',async()=>{
  const {service,repository}=setup();
  await expect(service.saveName('token',id,{version:3,name:'새 이름',mutationId})).resolves.toMatchObject({id,version:4,name:'새 이름'});
  expect(repository.saveName).toHaveBeenCalledWith({actorId,id,version:3,name:'새 이름',mutationId});
 });
 it('allows native state transitions only on the two supported axes and validates effects',async()=>{
  const {service,repository}=setup();
  await expect(service.saveState('token',id,{version:3,axis:'adoption',value:'adopted',reason:'입양 완료',mutationId})).resolves.toMatchObject({id,version:4,adoption:'adopted',application:'closed'});
  expect(repository.saveState).toHaveBeenCalledWith({actorId,id,mutation:{version:3,axis:'adoption',value:'adopted',reason:'입양 완료',mutationId}});
  await expect(service.saveState('token',id,{version:3,axis:'publication',value:'published',reason:'공개',mutationId})).rejects.toMatchObject({code:'FORBIDDEN'});
 });
});
