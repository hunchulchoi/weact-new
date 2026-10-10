// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {WordPressSource} from '../src/server/wordpress-source';
import {mutationInput} from '../src/server/mutation-input';
import {featuredPhotoValue} from '../src/server/featured-media-value';
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),title:'사진',html:'<p>본문</p>',category:'rescue',intent:'draft',mutationId:'a1421946-9047-4c01-b648-994433365967'};
const identity={resource:input.resource,id:input.id,attachment:3,uuid:'b1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64),variant:'detail_960'};
const asset={id:3,alt:'사진',caption:'설명',width:640,height:480,image:identity,thumbnail:{...identity,variant:'card_320',sha:'c'.repeat(64)}};
describe('featured media boundary',()=>{
  it('passes only validated featured derivative metadata through source detail',async()=>{
    const session={actorId:7,cookie:'wordpress_logged_in_'+ 'a'.repeat(32)+'=signed%7Ccookie',restNonce:'abc1234567',expiresAt:Date.now()+100000};
    const doc={...input,source:'wordpress',sourceId:10,publicId:null,status:'draft',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:{view:true,edit:false,create:false,delete:false}};
    const source=(featuredPhoto:unknown)=>new WordPressSource('https://weact-new.devfor.link',async()=>Response.json({...doc,featuredPhoto}));
    expect((await source({...asset,privateKey:'hidden'}).detail(session,input.resource,input.id)).featuredPhoto).toEqual(asset);
    expect((await source(null).detail(session,input.resource,input.id)).featuredPhoto).toBeNull();
    await expect(source({...asset,image:{...identity,id:'wp:11'}}).detail(session,input.resource,input.id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('preserves absence, null clear and an exact owner-bound identity',()=>{
    expect(mutationInput(input)).not.toHaveProperty('featuredMedia');
    expect(mutationInput({...input,featuredMedia:null}).featuredMedia).toBeNull();
    expect(mutationInput({...input,featuredMedia:identity}).featuredMedia).toEqual(identity);
    expect(mutationInput({...input,featuredMedia:Object.fromEntries(Object.entries(identity).reverse())}).featuredMedia).toEqual(identity);
  });
  it.each([{...identity,id:'wp:11'},{...identity,resource:'stories.press'},{...identity,variant:'card_320'},{...identity,attachment:'3'},{...identity,sha:'A'.repeat(64)},{...identity,url:'private'},[]])('rejects malformed/foreign featured input %j',featuredMedia=>{
    expect(()=>mutationInput({...input,featuredMedia})).toThrow();
  });
  it('constructs only derivative fields from a valid featured source item',()=>{
    expect(featuredPhotoValue(null,{resource:input.resource,id:input.id})).toBeNull();
    expect(featuredPhotoValue({...asset,privateKey:'hidden'},{resource:input.resource,id:input.id})).toEqual(asset);
  });
  it.each([{...asset,id:4},{...asset,image:{...identity,id:'wp:11'}},{...asset,image:{...identity,variant:'card_320'}},{...asset,thumbnail:{...asset.thumbnail,uuid:'c1421946-9047-4c01-b648-994433365967'}},{...asset,width:961},{...asset,alt:'x'.repeat(2001)}])('rejects invalid featured source identity %j',value=>{
    expect(()=>featuredPhotoValue(value,{resource:input.resource,id:input.id})).toThrow();
  });
});
