import 'server-only';
import {record} from './source-contract';

export type DraftPilotProof = Readonly<{version:1; actorId:number; run:string; resource:'stories.rescue'; expiresAt:number}>;
/** Decode only the signed native session response; never client JSON or cookies. */
export function draftPilotValue(value:unknown,actorId:number,sessionExpiresAt:number,configuredRun?:string):DraftPilotProof|undefined {
  if(value===undefined)return undefined;
  const row=record(value),keys=['version','actorId','run','resource','expiresAt'];
  if(Object.keys(row).length!==keys.length || Object.keys(row).some(k=>!keys.includes(k)) || row.version!==1 || row.actorId!==actorId
    || typeof row.run!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.run)
    || (configuredRun!==undefined && row.run!==configuredRun) || row.resource!=='stories.rescue' || !Number.isSafeInteger(row.expiresAt)
    || (row.expiresAt as number)<=Date.now() || (row.expiresAt as number)>sessionExpiresAt || (row.expiresAt as number)>Date.now()+1800000)throw new Error('Invalid native pilot proof');
  return Object.freeze({version:1,actorId,run:row.run,resource:'stories.rescue',expiresAt:row.expiresAt as number});
}
