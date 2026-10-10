import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
type Node=DefaultTreeAdapterMap['node'];
export type RevisionComparisonDocument={title:string;html:string};
export type RevisionComparisonSegment={text:string;changed:boolean};
type ComparedText={current:string;historical:string;changed:boolean;currentSegments:RevisionComparisonSegment[];historicalSegments:RevisionComparisonSegment[]};
export type RevisionTextComparison={title:ComparedText;body:ComparedText;limited:boolean};
const encoder=new TextEncoder(),MAX_SOURCE_BYTES=2*1024*1024,MAX_DISPLAY_BYTES=128*1024,MAX_LINES=500;
const SKIP=new Set(['script','style','iframe','object','embed','svg','math','template','noscript','head']);
const BLOCK=new Set(['p','div','section','article','h1','h2','h3','h4','h5','h6','blockquote','pre','li','tr','figcaption','caption']);
function invalid():never{throw new Error('Revision comparison unavailable');}
function input(value:unknown,max:number):string{if(typeof value!=='string'||!value.isWellFormed()||encoder.encode(value).byteLength>max)invalid();return value;}
/** Pure inert parser: no DOM insertion, browser resource loads or executable HTML. */
function plain(html:string):string{
 const root=parseFragment(html),stack:Array<{node:Node;exit:boolean;depth:number}>=[{node:root,exit:false,depth:0}],parts:string[]=[];let count=0;
 const newline=()=>{if(!parts.at(-1)?.endsWith('\n'))parts.push('\n');};
 while(stack.length){
  const {node,exit,depth}=stack.pop()!;if(depth>256||++count>100000)invalid();
  if(node.nodeName==='#text'&&'value'in node){parts.push(node.value);continue;}
  if(exit){if('tagName'in node){if(BLOCK.has(node.tagName))newline();else if(['td','th'].includes(node.tagName))parts.push('\t');}continue;}
  if('tagName'in node){
   if(SKIP.has(node.tagName))continue;
   if(node.tagName==='br'){parts.push('\n');continue;}
   if(BLOCK.has(node.tagName))newline();
  }
  if('childNodes'in node){stack.push({node,exit:true,depth});for(let i=node.childNodes.length-1;i>=0;i--)stack.push({node:node.childNodes[i]!,exit:false,depth:depth+1});}
 }
 return parts.join('').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').replace(/^\n+|\n+$/g,'');
}
function display(value:string):{value:string;limited:boolean}{
 let bytes=0,lines=1;const result:string[]=[];for(const scalar of value){const size=encoder.encode(scalar).byteLength;if(bytes+size>MAX_DISPLAY_BYTES||(scalar==='\n'&&lines===MAX_LINES))return {value:result.join(''),limited:true};result.push(scalar);bytes+=size;if(scalar==='\n')lines++;}return {value:result.join(''),limited:false};
}
/** One shared prefix/suffix region, O(n) time; no quadratic LCS/token matrix.
 * Highlights are text differences, not a claim of HTML/media semantic parity.
 */
function compared(current:string,historical:string,changed=current!==historical):ComparedText{
 const left=Array.from(current),right=Array.from(historical);let prefix=0,suffix=0;
 while(prefix<left.length&&prefix<right.length&&left[prefix]===right[prefix])prefix++;
 while(suffix<left.length-prefix&&suffix<right.length-prefix&&left[left.length-suffix-1]===right[right.length-suffix-1])suffix++;
 const segments=(value:string[]):RevisionComparisonSegment[]=>[
  {text:value.slice(0,prefix).join(''),changed:false},
  {text:value.slice(prefix,value.length-suffix).join(''),changed:true},
  {text:suffix?value.slice(-suffix).join(''):'',changed:false},
 ].filter(segment=>segment.text!=='');
 return {current,historical,changed,currentSegments:segments(left),historicalSegments:segments(right)};
}
export function compareRevisionText(current:RevisionComparisonDocument,historical:RevisionComparisonDocument):RevisionTextComparison{
 const currentTitle=input(current?.title,1200),historicalTitle=input(historical?.title,1200);
 if(/[\u0000-\u001f\u007f]/.test(currentTitle+historicalTitle))invalid();
 const currentText=plain(input(current?.html,MAX_SOURCE_BYTES)),historicalText=plain(input(historical?.html,MAX_SOURCE_BYTES)),left=display(currentText),right=display(historicalText);
 return {title:compared(currentTitle,historicalTitle),body:compared(left.value,right.value,currentText!==historicalText),limited:left.limited||right.limited};
}
