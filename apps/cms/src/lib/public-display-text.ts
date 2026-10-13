import {parseFragment} from 'parse5';
/** Decode imported entities as text only. Never interpret imported markup. */
export function publicDisplayText(value:string):string{
 let result=value;
 for(let i=0;i<2;i++){
  const next=result.replace(/&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi,entity=>parseFragment(entity).childNodes.map(node=>'value' in node?node.value:'').join(''));
  if(next===result)break;result=next;
 }
 return result;
}
export function publicDisplaySummary(value:string):string{
 const clean=publicDisplayText(value).trim();
 return /^\[목록 수집 요약\]/.test(clean)?'':clean;
}
export function richDocumentText(document:unknown):string{
 if(!document||typeof document!=='object')return '';
 const row=document as {type?:string;text?:string;content?:unknown[]};
 if(row.type==='text')return row.text??'';
 return (row.content??[]).map(richDocumentText).join(row.type==='doc'?' ':'');
}
export function redundantSummary(summary:string,body:string):boolean{
 const compact=(value:string)=>publicDisplayText(value).replace(/\s+/gu,' ').trim();
 const s=compact(summary),b=compact(body);return !s||b.startsWith(s);
}
export function animalSpeciesLabel(value:string):string{return ({dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소',unknown:'기타'} as Record<string,string>)[value]??value;}
