import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorSaveInput} from '../src/contracts/cms';
import {WordPressSource} from '../src/server/wordpress-source';
const origin='http://weact-new-nginx-1',run='d1421946-9047-4c01-b648-994433365967';
const cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
const doc={id:'wp:123',source:'wordpress',sourceId:123,publicId:'c1421946-9047-4c01-b648-994433365967',resource:'stories.rescue',title:'합성 초안',category:'rescue',status:'draft',author:'시험 계정',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},html:'<p>저장할 본문</p>',featuredPhoto:null};
afterEach(()=>vi.unstubAllEnvs());
it('saves from the real draft editor temporary-save button through the owned source adapter',async()=>{
 for(const [k,v] of Object.entries({WEACT_API_BASE_URL:origin,WEACT_CMS_ALLOW_STAGE_HTTP:'1',WEACT_CMS_PUBLIC_ORIGIN:'https://weact-new.devfor.link',WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_DRAFT_PILOT_ALLOW:'1',WEACT_CMS_DRAFT_PILOT_RUN:run}))vi.stubEnv(k,v);
 const f=vi.fn(async(url:string,init:RequestInit)=>Response.json(url.includes('admin-post.php')?{actor:{id:7,label:'시험 계정'},restNonce:'abcd123456',expiresAt:Date.now()+1800000,draftPilot:{version:1,actorId:7,run,resource:'stories.rescue',expiresAt:Date.now()+300000}}:url.includes('/save')?{...doc,...JSON.parse(init.body as string),version:'sha256:'+'b'.repeat(64)}:doc));
 const source=new WordPressSource(origin,f),session=await source.authenticate(cookie),initial=await source.detail(session,'stories.rescue','wp:123');
 // Use the same bounded payload as AuthenticatedWorkspace, excluding changeCount.
 const onSave=vi.fn((input:EditorSaveInput)=>source.save({id:input.id,resource:input.resource,version:input.version,title:input.title,html:input.html,category:input.category,intent:input.intent,mutationId:'b1421946-9047-4c01-b648-994433365967'},session));
 render(<BlogEditor initialDocument={initial} onSave={onSave}/>);
 expect(screen.queryByRole('button',{name:'게시'})).toBeNull();expect(screen.getByRole('button',{name:'사진'})).toHaveProperty('disabled',true);
 fireEvent.change(screen.getByLabelText('제목'),{target:{value:'편집한 합성 초안'}});
 fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
 await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
 await expect(onSave.mock.results[0]!.value).resolves.toMatchObject({status:'draft'});
 await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('임시 저장했습니다'));
 expect(onSave).toHaveBeenCalledOnce();expect(onSave.mock.calls[0]![0]).toMatchObject({intent:'draft',title:'편집한 합성 초안'});
 const posted=JSON.parse(f.mock.calls.at(-1)![1].body as string);expect(posted).toMatchObject({intent:'save',resource:'stories.rescue',title:'편집한 합성 초안'});expect(posted.html).toContain('저장할 본문');
 expect((await source.detail(session,'stories.rescue','wp:123')).compatibility.editable).toBe(true);
});
