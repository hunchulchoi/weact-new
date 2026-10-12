import 'server-only';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PublicScheduleSourceError} from '@/infrastructure/postgres-public-schedule-reader';
import type {PublicSchedule} from '@/contracts/public-schedules';

export type PublicSchedulesResult={kind:'ready';items:PublicSchedule[];asOf:string}|{kind:'unavailable'};
export async function loadPublicSchedules(now:()=>number=Date.now):Promise<PublicSchedulesResult>{
 try{return {kind:'ready',items:await cmsPostgresRuntime().publicSchedules.list(),asOf:new Date(now()).toISOString()};}
 catch(error){if(error instanceof PublicScheduleSourceError)return {kind:'unavailable'};return {kind:'unavailable'};}
}
