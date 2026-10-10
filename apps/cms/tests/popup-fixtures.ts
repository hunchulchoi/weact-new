import {vi} from 'vitest';
import type {PopupRecord,PopupSaveInput,PopupPage} from '../src/contracts/popups';
import {nameCookie,nameEnvironment,nameOrigin,nameSession} from './animal-name-fixtures';
export {nameCookie as popupCookie,nameEnvironment as popupEnvironment,nameOrigin as popupOrigin};
export const popupId='e1421946-9047-4c01-b648-994433365967';
export const popupMutationId='b1421946-9047-4c01-b648-994433365967';
export const popupTime='2026-10-10T12:00:00Z';
export const popupInput:PopupSaveInput={id:popupId,version:3,mutationId:popupMutationId,title:' 안내 ',message:'줄1\r\n줄2\r끝\t',startsAt:'2026-10-10T12:00:00Z',endsAt:'2026-10-11T12:00:00Z',buttonLabel:' 참여 ',buttonUrl:'/join',publication:'enabled'};
export const popupCanonical={...popupInput,title:'안내',message:'줄1\n줄2\n끝\t',buttonLabel:'참여'};
export function popupRecord(patch:Record<string,unknown>={}):PopupRecord{const {mutationId,...fields}=popupCanonical;return {...fields,id:popupId,version:4,updatedAt:popupTime,...patch} as PopupRecord;}
export function popupPage(patch:Record<string,unknown>={}):PopupPage{return {items:[popupRecord()],operations:{view:true,create:true,edit:true,stop:true},asOf:popupTime,...patch} as PopupPage;}
export function popupBootstrap(){return {actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:nameSession().expiresAt};}
export function popupFetch(){return vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post')?popupBootstrap():url.endsWith('/save')?popupRecord():popupPage()));}
