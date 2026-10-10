import 'server-only';
/** Parse strict UTF8 JSON, duplicate keys and native integer version tokens. */
export function animalNameJson(bytes:Uint8Array):unknown{
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(text);
 const stack:Set<string>[]=[];
 for(let i=0;i<text.length;i++){
  if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}
  if(text[i]!=='"')continue;const start=i++;
  for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
  let next=i+1;while(next<text.length&&/\s/.test(text[next]!))next++;if(text[next]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1)) as string,current=stack.at(-1);
  if(!current||current.has(key))throw new Error('Invalid animal JSON');current.add(key);
  // PHP json_decode distinguishes 1 from 1.0/1e0; JSON.parse otherwise loses that proof.
  // Inspect only decoded object keys, so quoted name contents cannot match this guard.
  if(key==='version'&&!/^[ \t\r\n]*(?:0|[1-9][0-9]*)[ \t\r\n]*(?=[,}])/.test(text.slice(next+1)))throw new Error('Invalid animal JSON');
 }
 return value;
}
