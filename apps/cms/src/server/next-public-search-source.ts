import 'server-only';
import type {PublicSearchPage,PublicSearchQuery,PublicSearchSegment} from '@/contracts/public-search';
import {publicSearchQuery,publicSearchValue} from './public-search-value';
import {PublicContentSourceError} from './public-content-error';
import {publicDisplayText,publicDisplaySummary,redundantSummary} from '../lib/public-display-text';
import sanitizeHtml from 'sanitize-html';

export type NextPublicSearchRow=Record<string,unknown>;
export interface NextPublicSearchPool{
 query(sql:string,values?:readonly unknown[]):Promise<{rows:NextPublicSearchRow[];rowCount:number|null}>;
}
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const DEFAULT_ENDPOINT='http://opensearch-nori:9200',MAX_ROWS=1000,MAX_FIELD_BYTES=262144,MAX_RESPONSE=2_097_152;
const UNAVAILABLE=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
const LABEL:Record<string,string>={'stories.rescue':'구조 소식','stories.animal_updates':'구조 동물 소식','stories.press':'언론 보도','stories.notice':'공지사항','stories.report':'활동 보고','rescue':'구조 소식','animal_updates':'구조 동물 소식','press':'언론 보도','notice':'공지사항','report':'활동 보고'};
const encoder=new TextEncoder();
function fail():never{throw UNAVAILABLE();}
function encode(value:unknown):Uint8Array{try{return encoder.encode(JSON.stringify(value));}catch{return fail();}}
function boundedText(value:unknown,bytes:number):string{if(typeof value!=='string'||!value.isWellFormed()||encoder.encode(value).byteLength>bytes||/[\u0000-\u001f\u007f]/.test(value))return fail();return value;}
function documentText(value:unknown):string{
 let root=value;if(typeof root==='string'){try{root=JSON.parse(root) as unknown;}catch{return fail();}}
 let total=0;const parts:string[]=[];
 const visit=(node:unknown,depth:number):void=>{
  if(depth>32||!node||typeof node!=='object'||Array.isArray(node))return;
  const row=node as Record<string,unknown>;if(row.type==='text'){
   const text=boundedText(row.text,MAX_FIELD_BYTES);total+=encoder.encode(text).byteLength;if(total>MAX_FIELD_BYTES)return fail();parts.push(text);return;
  }
  if(row.content!==undefined){if(!Array.isArray(row.content)||row.content.length>5000)return fail();for(const child of row.content)visit(child,depth+1);}
 };
 visit(root,0);return parts.join(' ').replace(/\s+/gu,' ').trim();
}
function legacyHtmlText(value:unknown):string{
 const html=boundedText(value,4*1024*1024),plain=sanitizeHtml(html,{allowedTags:[],allowedAttributes:{},disallowedTagsMode:'discard'}).replace(/\s+/gu,' ').trim();
 if(encoder.encode(plain).byteLength>MAX_FIELD_BYTES)return fail();return plain;
}
function segments(text:string,terms:string[]):PublicSearchSegment[]{
 if(!terms.length)return text?[{text,highlight:false}]:[];
 const ordered=[...terms].sort((a,b)=>[...b].length-[...a].length),escaped=ordered.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const regex=new RegExp('('+escaped.join('|')+')','giu'),out:PublicSearchSegment[]=[];let cursor=0,match:RegExpExecArray|null;
 while((match=regex.exec(text))!==null){if(match.index>cursor)out.push({text:text.slice(cursor,match.index),highlight:false});out.push({text:match[0],highlight:true});cursor=match.index+match[0].length;if(!match[0].length)regex.lastIndex++;}
 if(cursor<text.length)out.push({text:text.slice(cursor),highlight:false});return out;
}
function excerpt(text:string,terms:string[]):string{
 const compact=text.replace(/\s+/gu,' ').trim();let position=-1;
 for(const term of terms){const found=compact.toLocaleLowerCase('ko').indexOf(term.toLocaleLowerCase('ko'));if(found>=0&&(position<0||found<position))position=found;}
 const start=Math.max(0,(position<0?0:position)-45);return(start>0?'…':'')+[...compact].slice(start,start+180).join('')+([...compact].length>start+180?'…':'');
}
/** Escape every segment before adding the fixed highlight wrapper. */
function highlightMarkup(value:PublicSearchSegment[]):string{
 return value.map(segment=>{
  const text=segment.text.replace(/[&<>"']/g,char=>char==='&'?'&amp;':char==='<'?'&lt;':char==='>'?'&gt;':char==='"'?'&quot;':'&#039;');
  return segment.highlight?`<mark>${text}</mark>`:text;
 }).join('');
}
function tokens(value:unknown):string[]{
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==1||!Array.isArray(row.tokens)||row.tokens.length>12000)return fail();const result:string[]=[];
 for(const item of row.tokens){if(!item||typeof item!=='object'||Array.isArray(item))return fail();const token=(item as Record<string,unknown>).token;
  if(typeof token!=='string'||!token.isWellFormed()||encoder.encode(token).byteLength>320||/[\u0000-\u0020\u007f]/.test(token))return fail();if([...token].length>=2&&!result.includes(token))result.push(token);
  }return result;
}
function queryText(value:unknown):string{
 const body={tokenizer:{type:'nori_tokenizer',decompound_mode:'discard'},filter:['lowercase','nori_part_of_speech','nori_readingform'],text:value};
 const bytes=encode(body);if(bytes.byteLength>32768)return fail();return JSON.stringify(body);
}
function words(text:string):string[]{return(text.toLocaleLowerCase('ko').match(/[\p{L}\p{N}]+/gu)??[]).filter(word=>[...word].length>=2);}
function noriEndpoint(value:string):string{
 let parsed:URL;try{parsed=new URL(value);}catch{return fail();}
 if(parsed.protocol!=='http:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash||
  (parsed.port!==''&&parsed.port!=='9200')||!/^opensearch-nori$/.test(parsed.hostname))return fail();
 return parsed.origin;
}

/**
 * Next-only public search over the PostgreSQL migration catalog. Nori is called
 * directly over the private service network; current publication authority and
 * content are read from PostgreSQL on every request. No PHP or WP HTTP source.
 */
export class NextPublicSearchSource{
 private readonly endpoint:string;
 constructor(private readonly pool:NextPublicSearchPool,private readonly fetcher:Fetcher=fetch,endpoint=DEFAULT_ENDPOINT){
  this.endpoint=noriEndpoint(endpoint);
 }
 private async analyze(query:string,signal:AbortSignal):Promise<string[]>{
  let response:Response;try{response=await this.fetcher(this.endpoint+'/_analyze',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:queryText(query),cache:'no-store',redirect:'error',signal});}catch{return fail();}
  if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))return fail();
  const reader=response.body?.getReader();if(!reader)return fail();let size=0,bytes:number[]=[];
  try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>MAX_RESPONSE)return fail();for(const byte of item.value)bytes.push(byte);}}
  catch{return fail();}finally{try{void reader.cancel().catch(()=>{});}catch{/* Cleanup is best effort and nonblocking. */}try{reader.releaseLock();}catch{/* Preserve the fixed source error. */}}
  let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes))) as unknown;}catch{return fail();}return tokens(value);
 }
 private async execute(query:PublicSearchQuery,signal:AbortSignal):Promise<PublicSearchPage>{
  try{
   const terms=await this.analyze(query.q,signal),queryWords=query.q.split(/\s+/u),last=queryWords.at(-1)??'';
   if(!terms.length&&[...last].length>=2&&/^[\p{L}\p{N}]+$/u.test(last))terms.push(last.toLocaleLowerCase('ko'));
   if(!terms.length)return{query:query.q,mode:query.mode,page:query.page,hasMore:false,terms:[],items:[]};
   let rows:NextPublicSearchRow[];
   try{
    const result=await this.pool.query(`SELECT content_id, resource, title, summary, document, body_html, source_type
      FROM (
       SELECT content_id::text AS content_id, resource, title, summary, document, NULL::text AS body_html, 'next'::text AS source_type,
        published_at, modified_at
       FROM weact_cms.cms_owned_publications
       WHERE status = 'published' AND (published_at IS NULL OR published_at <= statement_timestamp())
       UNION ALL
       SELECT content_id::text AS content_id, 'stories.' || category AS resource, title, summary, NULL::jsonb AS document, body_html, 'legacy'::text AS source_type,
        published_at, modified_at
       FROM weact_cms.cms_legacy_content_catalog c
       WHERE NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications p WHERE p.content_id=c.content_id) AND publication_status = 'published' AND (published_at IS NULL OR published_at <= statement_timestamp())
      ) AS searchable
      ORDER BY COALESCE(published_at, modified_at) DESC, content_id ASC
      LIMIT $1`,[MAX_ROWS+1]);rows=result.rows;
      if(signal.aborted)return fail();
   }catch{return fail();}
   if(!Array.isArray(rows)||rows.length>MAX_ROWS)return fail();
   const seenDocuments=new Set<string>();
   const documents:{row:NextPublicSearchRow;body:string;title:string;summary:string;fields:string[][];frequencies:number[]}[]=[];
   for(const row of rows){
    if(signal.aborted)return fail();
    if(typeof row.content_id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(row.content_id)||typeof row.resource!=='string'||!Object.hasOwn(LABEL,row.resource)||!['legacy','next'].includes(String(row.source_type)))return fail();
    const title=publicDisplayText(boundedText(row.title,1200)),summary=publicDisplaySummary(boundedText(row.summary,65536)),body=publicDisplaySummary(row.source_type==='legacy'?legacyHtmlText(row.body_html):documentText(row.document)),plain=`${title} ${summary} ${body}`;
    if(encoder.encode(plain).byteLength>MAX_FIELD_BYTES)return fail();
    const identity=JSON.stringify([row.resource,title,body||summary]);if(seenDocuments.has(identity))continue;seenDocuments.add(identity);
    const fields=[words(title),words(summary),words(body)],frequencies=terms.map(term=>fields.reduce((total,field,fieldIndex)=>total+field.filter(token=>token===term).length*[6,1,1][fieldIndex]!,0));
    documents.push({row,body,title,summary,fields,frequencies});
   }
   const exactDf=terms.map((_,index)=>documents.filter(document=>document.frequencies[index]!>0).length),fuzzyDf=terms.map(term=>documents.filter(document=>document.fields.some(field=>field.some(token=>token.startsWith(term)||query.mode==='results'&&token.endsWith(term)))).length);
   const anyExact=exactDf.some(count=>count>0),partial=query.mode==='suggest'||!anyExact,docCount=documents.filter(document=>document.fields.some(field=>field.length>0)).length,ranked:{row:NextPublicSearchRow;body:string;title:string;summary:string;score:number}[]=[];
   for(const document of documents){
    const frequencies=terms.map((term,index)=>document.fields.reduce((total,field,fieldIndex)=>total+field.filter(token=>{
     if(partial)return token.startsWith(term)||query.mode==='results'&&token.endsWith(term);
     return token===term;
    }).length*[6,1,1][fieldIndex]!,0));
    if(frequencies.some(value=>value===0))continue;
    const score=frequencies.reduce((total,value,index)=>{const df=partial?fuzzyDf[index]!:exactDf[index]||fuzzyDf[index]!;const idf=Math.max(1,Math.pow(Math.log((docCount+1)/(1+df)),2));return total+value*idf;},0);
    ranked.push({row:document.row,body:document.body,title:document.title,summary:document.summary,score});
   }
   ranked.sort((a,b)=>b.score-a.score||String(a.row.content_id).localeCompare(String(b.row.content_id)));
   const limit=query.mode==='suggest'?6:24,offset=query.mode==='suggest'?0:(query.page-1)*24,hasMore=ranked.length>offset+limit;
   const items=ranked.slice(offset,offset+limit).map(({row,body,title,summary})=>{
    const excerptText=excerpt(redundantSummary(summary,body)?body:`${summary} ${body}`,terms),url='/?content='+String(row.content_id);
    return{title,excerpt:excerptText,label:LABEL[String(row.resource)]!,url,titleSegments:segments(title,terms),excerptSegments:segments(excerptText,terms)};
   });
   const raw={query:query.q,page:query.page,has_more:hasMore,terms,items:items.map(item=>({title:item.title,excerpt:item.excerpt,label:item.label,url:'https://weact-new.devfor.link'+item.url,
    title_html:highlightMarkup(item.titleSegments),excerpt_html:highlightMarkup(item.excerptSegments)}))};
   return publicSearchValue(raw,query);
  }catch(error){if(error instanceof PublicContentSourceError)throw error;return fail();}
 }
 async search(input:PublicSearchQuery):Promise<PublicSearchPage>{
  let query:PublicSearchQuery;try{query=publicSearchQuery(input);}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(UNAVAILABLE());},5000);});
  try{return await Promise.race([this.execute(query,controller.signal),deadline]);}
  finally{clearTimeout(timer);controller.abort();}
 }
}
