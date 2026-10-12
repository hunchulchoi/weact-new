import 'server-only';
import {createHash} from 'node:crypto';
import type {LegacyContentRecord} from './postgres-legacy-content-catalog';
import {legacyContentProjectionDigest} from './postgres-legacy-content-catalog';

/** A CAS token bound to immutable catalog provenance, source refs, body and overlay generation. */
export function legacyCmsEditVersion(record:LegacyContentRecord,generation:number,title=record.title,body=record.bodyHtml,summary?:string|null):string{
 if(!Number.isSafeInteger(generation)||generation<0)throw new Error('Invalid legacy edit generation');
 return 'sha256:'+createHash('sha256').update(JSON.stringify([legacyContentProjectionDigest(record),generation,title,body,...(typeof summary==='string'?[summary]:[])])).digest('hex');
}
