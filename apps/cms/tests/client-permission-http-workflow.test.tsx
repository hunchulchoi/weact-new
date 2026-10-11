import {afterEach,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {AuthenticatedClientPermissions} from '@/components/AuthenticatedClientPermissions';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,clientPermissionResourceType,type ClientPermissionsPage} from '@/contracts/client-permissions';
const version='sha256:'+'a'.repeat(64),next='sha256:'+'b'.repeat(64);
function page():ClientPermissionsPage{return {actor:{id:1,label:'개발자'},version,canEdit:false,resources:CLIENT_PERMISSION_RESOURCES.map(id=>({id,label:id,type:clientPermissionResourceType(id),operations:{view:'unset',create:clientPermissionIsPage(id)?'na':'unset',edit:'unset',delete:clientPermissionIsPage(id)?'na':'unset'}})),clients:[41,42].map(id=>({id,label:'담당자 '+id,disabled:false,resources:CLIENT_PERMISSION_RESOURCES.map(id=>({id,operations:{view:'unset',create:clientPermissionIsPage(id)?'na':'unset',edit:'unset',delete:clientPermissionIsPage(id)?'na':'unset'}})),accounts:{create:false,delete:false}}))};}
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
afterEach(()=>vi.unstubAllGlobals());
async function review(){fireEvent.change(screen.getByLabelText('권한을 확인할 계정'),{target:{value:'41'}});fireEvent.click(screen.getByRole('checkbox',{name:'stories.rescue 조회'}));fireEvent.click(screen.getByRole('button',{name:'변경 내용 검토'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'변경 내용 확인'})));}
it('connects the actual matrix, reviewed patch, password confirmation, one POST and verified GET',async()=>{
 const f=vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/change')){const input=JSON.parse(init!.body as string);return response({actorId:1,targetId:41,version:next,mutationId:input.mutationId,changes:[{resource:'stories.rescue',operation:'view',before:'unset',after:'allow'}],replayed:false});}
  const p=page();p.version=next;p.clients[0].resources.find(r=>r.id==='stories.rescue')!.operations.view='allow';return response(p);
 });vi.stubGlobal('fetch',f);render(<AuthenticatedClientPermissions initialPage={page()} writesEnabled/>);await review();expect(f).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('현재 내 계정 비밀번호'),{target:{value:' 원문 비밀번호 '}});await act(async()=>fireEvent.submit(screen.getByRole('form')));
 expect(f.mock.calls.map(c=>c[0])).toEqual(['/api/cms/client-permissions/change','/api/cms/client-permissions']);expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toMatchObject({reauthPassword:' 원문 비밀번호 ',targetId:41,version,policyVersion:1});
 expect(screen.queryByLabelText('현재 내 계정 비밀번호')).toBeNull();expect(document.body.innerHTML).not.toContain('원문 비밀번호');fireEvent.change(screen.getByLabelText('권한을 확인할 계정'),{target:{value:'41'}});expect(screen.getByRole('checkbox',{name:'stories.rescue 조회'})).toHaveProperty('checked',true);
});
it('keeps the deployed default review local and credential-free',async()=>{const f=vi.fn();vi.stubGlobal('fetch',f);render(<AuthenticatedClientPermissions initialPage={page()}/>);await review();expect(f).not.toHaveBeenCalled();expect(screen.queryByLabelText('현재 내 계정 비밀번호')).toBeNull();expect(screen.getByText('현재 메뉴별 권한 설정을 읽기 전용으로 확인합니다.')).toBeTruthy();});
it('discards old authority after a successful POST cannot be confirmed by the following GET',async()=>{
 const f=vi.fn(async(url:string,init?:RequestInit)=>url.endsWith('/change')?response({actorId:1,targetId:41,version:next,mutationId:JSON.parse(init!.body as string).mutationId,changes:[{resource:'stories.rescue',operation:'view',before:'unset',after:'allow'}],replayed:false}):response({code:'AUTH_REQUIRED'},401));
 vi.stubGlobal('fetch',f);render(<AuthenticatedClientPermissions initialPage={page()} writesEnabled/>);await review();fireEvent.change(screen.getByLabelText('현재 내 계정 비밀번호'),{target:{value:'확인 비밀번호'}});await act(async()=>fireEvent.submit(screen.getByRole('form')));
 expect(f).toHaveBeenCalledTimes(2);expect(screen.getByText('현재 권한 설정을 확인할 수 없습니다. 로그인과 권한을 다시 확인해 주세요.')).toBeTruthy();expect(screen.queryByRole('checkbox')).toBeNull();expect(document.body.innerHTML).not.toContain('확인 비밀번호');
});
