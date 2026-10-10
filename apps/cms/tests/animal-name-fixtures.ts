import {ANIMAL_NOTE_KEYS,type DomainAnimalDetail} from '../src/contracts/domain-animals';
export const nameId='e1421946-9047-4c01-b648-994433365967';
export const nameMutationId='b1421946-9047-4c01-b648-994433365967';
export const nameCookie='wordpress_logged_in_'+'a'.repeat(32)+'=name-session';
export const nameOrigin='http://weact-new-nginx-1';
export const namePublicOrigin='http://127.0.0.1:18082';
export const nameInput={version:3,name:' 새 이름 🐶 ',mutationId:nameMutationId};
export function nameDetail(patch:Record<string,unknown>={}):DomainAnimalDetail{return {id:nameId,version:4,name:'새 이름 🐶',species:'dog',protection:'in_care',adoption:'available',application:'closed',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00.123456Z',canEdit:true,sex:'unknown',notes:Object.fromEntries(ANIMAL_NOTE_KEYS.map(key=>[key,null])),...patch} as DomainAnimalDetail;}
export function nameSession(){return {actorId:7,cookie:nameCookie,restNonce:'abc1234567',expiresAt:Date.now()+300000};}
export const nameEnvironment={WEACT_API_BASE_URL:nameOrigin,WEACT_CMS_ALLOW_STAGE_HTTP:'1',WEACT_CMS_PUBLIC_ORIGIN:namePublicOrigin,WEACT_CMS_WRITE_ENABLED:'1',WEACT_CMS_WRITE_SCOPE:'fixture'};
