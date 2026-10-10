import 'server-only';
/** The existing native response envelope allows JSON-escaped editor HTML. */
export const CMS_SOURCE_JSON_MAX_BYTES=13*1024*1024;
export const CMS_SOURCE_JSON_MAX_DEPTH=128;
export const CMS_SOURCE_JSON_MAX_KEYS=100000;
export const CMS_SOURCE_JSON_MAX_CONTAINERS=100000;
const unsafeKeys=new Set(['__proto__','prototype','constructor']);
function invalid():never{throw new Error('Invalid CMS source JSON');}
const whitespace=(c:string|undefined)=>c===' '||c==='\t'||c==='\r'||c==='\n';
/** Decode native JSON without choosing a winner for ambiguous object keys.
 * Bounds apply before JSON.parse; string values and numeric lexemes retain the
 * existing adapter contract. This parser does not grant schema/actor authority.
 */
export function cmsSourceJson(bytes:Uint8Array):unknown{
 try{
  if(!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>CMS_SOURCE_JSON_MAX_BYTES)invalid();
  // Preserve a BOM so JSON.parse rejects it instead of silently stripping it.
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const stack:({kind:'object';keys:Set<string>}|{kind:'array'})[]=[];
  let keys=0,containers=0;
  for(let i=0;i<source.length;i++){
   const c=source[i];
   if(c==='{'||c==='['){
    if(++containers>CMS_SOURCE_JSON_MAX_CONTAINERS||stack.length>=CMS_SOURCE_JSON_MAX_DEPTH)invalid();
    stack.push(c==='{'?{kind:'object',keys:new Set()}:{kind:'array'});continue;
   }
   if(c==='}'||c===']'){
    const parent=stack.pop();if(!parent||parent.kind!==(c==='}'?'object':'array'))invalid();continue;
   }
   if(c!=='"')continue;
   const start=i++;let closed=false;
   for(;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"'){closed=true;break;}}
   if(!closed)invalid();
   let next=i+1;while(whitespace(source[next]))next++;
   if(source[next]!==':')continue;
   const key:unknown=JSON.parse(source.slice(start,i+1)),parent=stack.at(-1);
   if(typeof key!=='string'||!parent||parent.kind!=='object'||unsafeKeys.has(key)||parent.keys.has(key)||++keys>CMS_SOURCE_JSON_MAX_KEYS)invalid();
   parent.keys.add(key);
  }
  if(stack.length!==0)invalid();
  return JSON.parse(source) as unknown;
 }catch{invalid();}
}
