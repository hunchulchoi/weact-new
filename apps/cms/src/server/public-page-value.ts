import 'server-only';
import type {PublicPageReceipt,PublicPageSlug} from '@/contracts/public-page';
const KEYS=['page','version','title','summary','bodyText','publishedAt','modifiedAt','publication'] as const;
const SLUGS=['about','volunteer','donate','stories'] as const;
function invalid():never{throw new Error('Invalid public page');}
export function publicPageSlug(value:unknown):value is PublicPageSlug{return typeof value==='string'&&SLUGS.includes(value as PublicPageSlug);}
function text(value:unknown,maxBytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||new TextEncoder().encode(value).byteLength>maxBytes||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))invalid();return value;
}
function date(value:unknown):string{
 if(typeof value!=='string'||!/^(?!0000)[0-9]{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)invalid();return value;
}
export function publicPageValue(value:unknown,expectedPage:string):PublicPageReceipt{
 if(!publicPageSlug(expectedPage)||!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==KEYS.length||Object.keys(row).some(key=>!KEYS.includes(key as typeof KEYS[number]))||row.page!==expectedPage||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||row.publication!=='published')invalid();
 const title=text(row.title,1200);if(title==='')invalid();
 const publishedAt=row.publishedAt===null?null:date(row.publishedAt);if(publishedAt!==null&&Date.parse(publishedAt)>Date.now())invalid();
 return{page:expectedPage,version:row.version,title,summary:text(row.summary,65536,true),bodyText:text(row.bodyText,1048576,true),publishedAt,modifiedAt:date(row.modifiedAt),publication:'published'};
}
/** Strict UTF8, decoded duplicate keys and canonical safe nonnegative integers.
 * String tokens are skipped so literal JSON-looking page text is preserved.
 */
export function publicPageJson(bytes:Uint8Array):unknown{
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(source),stack:Set<string>[]=[];
 for(let i=0;i<source.length;i++){
  if(source[i]==='{'){stack.push(new Set());continue;}if(source[i]==='}'){stack.pop();continue;}
  if(source[i]==='"'){
   const start=i++;for(;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"')break;}
   let next=i+1;while(/[ \t\r\n]/.test(source[next]??'!'))next++;if(source[next]!==':')continue;
   const key=JSON.parse(source.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))invalid();current.add(key);continue;
  }
  if(/[0-9-]/.test(source[i])){
   const start=i;while(/[0-9eE+.\-]/.test(source[i+1]??'!'))i++;const number=source.slice(start,i+1);
   if(!/^(?:0|[1-9][0-9]*)$/.test(number)||!Number.isSafeInteger(Number(number)))invalid();
  }
 }
 return value;
}
