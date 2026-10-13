import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {createElement,type ReactNode} from 'react';
import './popup-rich-editor.css';
type Node=DefaultTreeAdapterMap['node'];
const tags=new Set(['p','h2','h3','strong','b','em','i','u','s','br','ul','ol','li','blockquote','a']);
const image=/^\/(?:api\/cms\/popup-media|public\/popup-photos)\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\?variant=(?:card_320|card_640|detail_960|detail_1600)&sha=[a-f0-9]{64}$/;
function render(node:Node,key:number):ReactNode{
 if(node.nodeName==='#text')return(node as DefaultTreeAdapterMap['textNode']).value;
 if(!('tagName'in node))return null;const attrs=Object.fromEntries(node.attrs.map(a=>[a.name,a.value]));
 if(node.tagName==='img')return image.test(attrs.src??'')?<img key={key} src={attrs.src} alt={attrs.alt??''}/>:null;
 if(!tags.has(node.tagName))return null;
 const children=node.childNodes.map(render),align=/^text-align:\s*(left|center|right);?$/.exec(attrs.style??'')?.[1] as 'left'|'center'|'right'|undefined;
 if(node.tagName==='a'){const href=attrs.href??'';return /^(?:https:\/\/|\/(?!\/))/.test(href)?<a key={key} href={href} target={href.startsWith('https:')?'_blank':undefined} rel="noopener noreferrer">{children}</a>:<span key={key}>{children}</span>;}
 return createElement(node.tagName,{key,...(align?{style:{textAlign:align}}:{})},...(node.tagName==='br'?[]:children));
}
export function PopupRichBody({html}:{html:string}){return <div className="popup-rich-body">{parseFragment(html.slice(0,65536)).childNodes.map(render)}</div>;}
