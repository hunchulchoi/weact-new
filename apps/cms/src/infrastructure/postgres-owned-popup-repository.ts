import 'server-only';
import type {PopupSaveInput} from '../contracts/popups';
import type {OwnedPopupRepository} from '../application/owned-cms-popup-service';
import {popupHtmlImages} from '../lib/popup-rich-html';

export interface OwnedPopupSqlClient{query(sql:string,values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;release():void}
export interface OwnedPopupSqlPool{connect():Promise<OwnedPopupSqlClient>}
export class CmsPopupRepositoryError extends Error{
 constructor(public readonly code:'CONFLICT'|'FORBIDDEN'|'SOURCE_UNAVAILABLE'){super('CMS popup storage operation failed');this.name='CmsPopupRepositoryError';}
}
const SELECT=`id::text AS id, version, title, message, body_html,
 CASE WHEN starts_at IS NULL THEN NULL ELSE to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS starts_at,
 CASE WHEN ends_at IS NULL THEN NULL ELSE to_char(ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS ends_at,
 button_label, button_url, publication,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at`;
function shape(row:Record<string,unknown>){return {id:row.id,version:Number(row.version),title:row.title,message:row.message,...(row.body_html?{bodyHtml:row.body_html}:{}),startsAt:row.starts_at,endsAt:row.ends_at,buttonLabel:row.button_label,buttonUrl:row.button_url,publication:row.publication,updatedAt:row.updated_at};}
function values(input:PopupSaveInput){return [input.id??input.mutationId,input.title,input.message,input.startsAt,input.endsAt,input.buttonLabel,input.buttonUrl,input.publication] as const;}
function same(row:Record<string,unknown>,input:PopupSaveInput){return row.title===input.title&&row.message===input.message&&(row.body_html??null)===(input.bodyHtml??null)&&row.starts_at===input.startsAt&&row.ends_at===input.endsAt&&row.button_label===input.buttonLabel&&row.button_url===input.buttonUrl&&row.publication===input.publication;}
function fail(code:'CONFLICT'|'SOURCE_UNAVAILABLE'):never{throw new CmsPopupRepositoryError(code);}
function validRows(result:unknown,maximum:number){if(!result||typeof result!=='object'||!Array.isArray((result as {rows?:unknown}).rows)||!Number.isInteger((result as {rowCount?:unknown}).rowCount)||(result as {rowCount:number}).rowCount!==(result as {rows:unknown[]}).rows.length||(result as {rows:unknown[]}).rows.length>maximum)fail('SOURCE_UNAVAILABLE');return (result as {rows:Record<string,unknown>[]}).rows;}

/** PostgreSQL backed popup catalog with optimistic version checks and safe create retries. */
export class PostgresOwnedPopupRepository implements OwnedPopupRepository{
 constructor(private readonly pool:OwnedPopupSqlPool){}
 async list(){
  const client=await this.pool.connect();let active=false;
  try{await client.query('BEGIN READ ONLY');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");const result=await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_popups ORDER BY updated_at DESC,id LIMIT 21`);const rows=validRows(result,21);if(rows.length>20)fail('SOURCE_UNAVAILABLE');await client.query('COMMIT');active=false;return rows.map(shape);}
  catch(error){if(active){try{await client.query('ROLLBACK');}catch{/* Preserve source failure. */}}if(error instanceof CmsPopupRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}finally{client.release();}
 }
 async save(actorId:string,input:PopupSaveInput,updatedAt:string){
  const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
   const [id,title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication]=values(input);
   for(const image of popupHtmlImages(input.bodyHtml??'')){
    // Media manifests are append-only for the runtime role. Verifying their
    // immutable popup binding does not require an UPDATE-capable row lock.
    const asset=await client.query('SELECT popup_id::text AS popup_id,variants FROM weact_cms.cms_popup_media_assets WHERE asset_id=$1::uuid',[image.assetId]);
    const row=asset.rows[0],variants=row?.variants as Record<string,{sha256?:string}>|undefined;
    if(asset.rowCount!==1||row?.popup_id!==id||variants?.[image.variant]?.sha256!==image.sha)throw new CmsPopupRepositoryError('FORBIDDEN');
   }
   if(input.id===null){
    const inserted=validRows(await client.query(`INSERT INTO weact_cms.cms_owned_popups(id,version,title,message,starts_at,ends_at,button_label,button_url,publication,author_id,updated_by,created_at,updated_at,body_html) VALUES($1,1,$2,$3,$4::timestamptz,$5::timestamptz,$6,$7,$8,$9,$9,$10::timestamptz,$10::timestamptz,$11) ON CONFLICT(id) DO NOTHING RETURNING ${SELECT}`,[id,title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication,actorId,updatedAt,input.bodyHtml??null]),1);
    if(inserted.length===1){await client.query('COMMIT');active=false;return shape(inserted[0]!);}
    const existing=validRows(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_popups WHERE id=$1 FOR UPDATE`,[id]),1);
    if(existing.length!==1||!same(existing[0]!,input)||Number(existing[0]!.version)!==1)fail('CONFLICT');
    await client.query('COMMIT');active=false;return shape(existing[0]!);
   }
   const changed=validRows(await client.query(`UPDATE weact_cms.cms_owned_popups SET version=version+1,title=$3,message=$4,starts_at=$5::timestamptz,ends_at=$6::timestamptz,button_label=$7,button_url=$8,publication=$9,updated_at=$10::timestamptz,updated_by=$11,body_html=$12 WHERE id=$1 AND version=$2 RETURNING ${SELECT}`,[input.id,input.version,title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication,updatedAt,actorId,input.bodyHtml??null]),1);
   if(changed.length===1){await client.query('COMMIT');active=false;return shape(changed[0]!);}
   const current=validRows(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_popups WHERE id=$1 FOR UPDATE`,[input.id]),1);
   if(current.length!==1)fail('CONFLICT');const row=current[0]!;
   if(Number(row.version)!==(input.version!+1)||!same(row,input))fail('CONFLICT');
   await client.query('COMMIT');active=false;return shape(row);
  }catch(error){if(active){try{await client.query('ROLLBACK');}catch{/* Preserve the storage error. */}}if(error instanceof CmsPopupRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}finally{client.release();}
 }
}
