import 'server-only';
import type {PublicContent,PublicContentReceipt} from '@/contracts/public-content';
const KEYS=['publicId','version','kind','category','title','summary','bodyText','publishedAt','modifiedAt','publication'] as const;
export function publicContentId(value:unknown):value is string{
 return typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}
function invalid():never{throw new Error('Invalid public content');}
function text(value:unknown,maxBytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||new TextEncoder().encode(value).byteLength>maxBytes||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))invalid();
 return value;
}
function date(value:unknown):string{
 if(typeof value!=='string'||!/^(?!0000)[0-9]{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)invalid();
 return value;
}
export function publicContentValue(value:unknown,expectedId:string):PublicContent{
 if(!publicContentId(expectedId)||!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==KEYS.length||Object.keys(row).some(key=>!KEYS.includes(key as typeof KEYS[number]))||!publicContentId(row.publicId)||row.publicId!==expectedId||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||row.publication!=='published')invalid();
 if(!['rescue','animal_updates','press','notice','report'].includes(row.category as string)||row.kind!==(['notice','report'].includes(row.category as string)?row.category:'story'))invalid();
 const publishedAt=row.publishedAt===null?null:date(row.publishedAt),modifiedAt=date(row.modifiedAt);
 if(publishedAt!==null&&Date.parse(publishedAt)>Date.now())invalid();
 const receipt:PublicContentReceipt={publicId:row.publicId,version:row.version,kind:row.kind as PublicContentReceipt['kind'],category:row.category as PublicContentReceipt['category'],title:text(row.title,1200),summary:text(row.summary,64*1024,true),bodyText:text(row.bodyText,1024*1024,true),publishedAt,modifiedAt,publication:'published'};
 return {...receipt,url:'/?content='+expectedId,textOnly:true};
}
/** Strict UTF8 JSON and decoded duplicate keys at every object nesting level. */
export function publicContentJson(bytes:Uint8Array):unknown{
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(source),stack:Set<string>[]=[];
 for(let i=0;i<source.length;i++){
  if(source[i]==='{'){stack.push(new Set());continue;}if(source[i]==='}'){stack.pop();continue;}if(source[i]!=='"')continue;
  const start=i++;for(;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"')break;}
  let next=i+1;while(/[ \t\r\n]/.test(source[next]??'!'))next++;if(source[next]!==':')continue;
  const key=JSON.parse(source.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))invalid();current.add(key);
 }
 return value;
}
