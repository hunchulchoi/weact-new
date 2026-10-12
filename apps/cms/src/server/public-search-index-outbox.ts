import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PublicSearchIndexDocument} from './opensearch-public-index-writer';
import {OpenSearchPublicIndexWriter} from './opensearch-public-index-writer';

type Row=Record<string,unknown>;
export interface PublicSearchOutboxPool{query(sql:string,values?:readonly unknown[]):Promise<{rows:Row[];rowCount:number|null}>;}
export interface CurrentPublicSearchDocumentReader{current(contentId:string):Promise<PublicSearchIndexDocument|null>;}
export type PublicSearchOutboxEvent={contentId:string;revision:string;attempts:number};
const MAX_BATCH=100,LEASE_SECONDS=30;
function unavailable():never{throw new Error('Public search index outbox unavailable');}
function event(value:unknown):PublicSearchOutboxEvent{
 if(!value||typeof value!=='object'||Array.isArray(value))return unavailable();const row=value as Row;
 if(typeof row.content_id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(row.content_id)||
  (typeof row.revision!=='string'&&!Number.isSafeInteger(row.revision))||Number(row.revision)<1||!Number.isSafeInteger(row.attempts)||Number(row.attempts)<1)return unavailable();
 return{contentId:row.content_id,revision:String(row.revision),attempts:Number(row.attempts)};
}

/** Durable at-least-once delivery; stable document IDs make replay idempotent. */
export class PublicSearchIndexOutboxWorker{
 constructor(private readonly pool:PublicSearchOutboxPool,private readonly reader:CurrentPublicSearchDocumentReader,private readonly writer:OpenSearchPublicIndexWriter,private readonly indexName:string){}
 private async claim(limit:number):Promise<{token:string;events:PublicSearchOutboxEvent[]}>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>MAX_BATCH)return unavailable();const token=randomUUID();
  let rows:Row[];try{rows=(await this.pool.query(`WITH eligible AS (
      SELECT content_id FROM weact_cms.cms_public_search_index_outbox
      WHERE available_at<=statement_timestamp() AND (lease_until IS NULL OR lease_until<=statement_timestamp())
      ORDER BY available_at,content_id FOR UPDATE SKIP LOCKED LIMIT $2
    )
    UPDATE weact_cms.cms_public_search_index_outbox AS outbox
    SET lease_token=$1::uuid,lease_until=statement_timestamp()+make_interval(secs=>$3),attempts=attempts+1
    FROM eligible WHERE outbox.content_id=eligible.content_id
    RETURNING outbox.content_id::text AS content_id,outbox.revision,outbox.attempts`,[token,limit,LEASE_SECONDS])).rows;}catch{return unavailable();}
  if(rows.length>limit)return unavailable();return{token,events:rows.map(event)};
 }
 private async acknowledge(value:PublicSearchOutboxEvent,token:string):Promise<void>{
  try{await this.pool.query(`DELETE FROM weact_cms.cms_public_search_index_outbox WHERE content_id=$1::uuid AND revision=$2::bigint AND lease_token=$3::uuid`,[value.contentId,value.revision,token]);}catch{return unavailable();}
 }
 private async retry(value:PublicSearchOutboxEvent,token:string):Promise<void>{
  try{await this.pool.query(`UPDATE weact_cms.cms_public_search_index_outbox
    SET lease_token=NULL,lease_until=NULL,available_at=statement_timestamp()+make_interval(secs=>LEAST(300,power(2,LEAST(attempts,8))::integer))
    WHERE content_id=$1::uuid AND revision=$2::bigint AND lease_token=$3::uuid`,[value.contentId,value.revision,token]);}catch{return unavailable();}
 }
 async drain(limit=25):Promise<{claimed:number;applied:number;retrying:number}>{
  const {token,events}=await this.claim(limit);let applied=0,retrying=0;
  for(const item of events){
   try{const current=await this.reader.current(item.contentId);await this.writer.writeChanges(this.indexName,[current?{kind:'publish',document:current}:{kind:'delete',id:item.contentId}]);await this.acknowledge(item,token);applied++;}
   catch{await this.retry(item,token);retrying++;}
  }
  return{claimed:events.length,applied,retrying};
 }
}
