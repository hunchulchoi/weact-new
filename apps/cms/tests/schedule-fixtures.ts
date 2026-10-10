import {vi} from 'vitest';
import type {ScheduleRecord,ScheduleSaveInput,SchedulePage} from '../src/contracts/schedules';
import {nameCookie,nameEnvironment,nameOrigin,nameSession} from './animal-name-fixtures';
export {nameCookie as scheduleCookie,nameEnvironment as scheduleEnvironment,nameOrigin as scheduleOrigin};
export const scheduleId='e1421946-9047-4c01-b648-994433365967';
export const scheduleMutationId='b1421946-9047-4c01-b648-994433365967';
export const scheduleTime='2026-10-10T12:00:00Z';
export const scheduleInput:ScheduleSaveInput={id:scheduleId,version:3,mutationId:scheduleMutationId,title:' 안내 ',description:'줄1\r\n줄2\r끝\t',startsAt:'2026-10-10T12:00:00Z',endsAt:'2026-10-11T12:00:00Z',location:' 장소 ',detailsUrl:'/join',publication:'enabled'};
export const scheduleCanonical={...scheduleInput,title:'안내',description:'줄1\n줄2\n끝\t',location:'장소'};
export function scheduleRecord(patch:Record<string,unknown>={}):ScheduleRecord{const {mutationId,...fields}=scheduleCanonical;return {...fields,id:scheduleId,version:4,updatedAt:scheduleTime,...patch} as ScheduleRecord;}
export function schedulePage(patch:Record<string,unknown>={}):SchedulePage{return {items:[scheduleRecord()],operations:{view:true,create:true,edit:true,stop:true},asOf:scheduleTime,...patch} as SchedulePage;}
export function scheduleBootstrap(){return {actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:nameSession().expiresAt};}
export function scheduleFetch(){return vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post')?scheduleBootstrap():url.endsWith('/save')?scheduleRecord():schedulePage()));}
