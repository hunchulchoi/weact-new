import {Node} from '@tiptap/core';
import type {DOMOutputSpec} from '@tiptap/pm/model';
import {normalizeLinkCard} from '../link-card';
import {Plugin} from '@tiptap/pm/state';
import {handleCmsLinkCardPaste} from './cms-link-card-paste';
export interface CmsLinkCardAttrs {url:string;title:string}
const exactAttributes=(element:Element, names:string[])=>element.attributes.length===names.length && names.every(name=>element.hasAttribute(name));
export function parseCmsLinkCard(element:HTMLElement):CmsLinkCardAttrs|false {
  if(!exactAttributes(element,['data-weact-link-card']) || element.getAttribute('data-weact-link-card')!=='1')return false;
  const [anchor]=Array.from(element.children);
  if(element.childNodes.length!==1 || !anchor || anchor.tagName!=='A' || !exactAttributes(anchor,['href']) || anchor.childNodes.length!==2)return false;
  const [strong,span]=Array.from(anchor.children);
  if(!strong || !span || strong.tagName!=='STRONG' || span.tagName!=='SPAN' || strong.attributes.length || span.attributes.length || strong.children.length || span.children.length)return false;
  const url=anchor.getAttribute('href')??'',title=strong.textContent??'';
  const card=normalizeLinkCard(url,title);
  if(!card || card.url!==url || card.title!==title || card.source!==span.textContent)return false;
  return {url,title};
}
export const CmsLinkCard=Node.create<{canPaste:()=>boolean;onPasted?: (pos:number)=>void}>({
  name:'cmsLinkCard',group:'block',atom:true,selectable:true,draggable:true,
  addOptions(){return {canPaste:()=>true};},
  addProseMirrorPlugins(){return [new Plugin({props:{handlePaste:(view,event)=>handleCmsLinkCardPaste(view,event,this.editor.isEditable && this.options.canPaste(),this.options.onPasted)}})];},
  addAttributes(){return {url:{default:null,rendered:false},title:{default:null,rendered:false}};},
  parseHTML(){return [{tag:'aside[data-weact-link-card]',getAttrs:element=>parseCmsLinkCard(element as HTMLElement)}];},
  renderHTML({node}):DOMOutputSpec {
    const card=normalizeLinkCard(node.attrs.url,node.attrs.title);
    if(!card || card.url!==node.attrs.url || card.title!==node.attrs.title)throw new Error('Invalid CMS link card');
    return ['aside',{'data-weact-link-card':'1'},['a',{href:card.url},['strong',card.title],['span',card.source]]];
  },
  addNodeView(){return ({node})=>{
    const card=normalizeLinkCard(node.attrs.url,node.attrs.title);
    const dom=document.createElement('aside');dom.setAttribute('data-weact-link-card','1');
    const anchor=document.createElement('a');anchor.setAttribute('href',card?.url??'');
    const title=document.createElement('strong');title.textContent=card?.title??'';
    const host=document.createElement('span');host.textContent=card?.source??'';
    anchor.append(title,host);dom.append(anchor);
    // Editing a card must select it rather than navigate away with unsaved content.
    const prevent=(event:Event)=>event.preventDefault();anchor.addEventListener('click',prevent);
    return {dom,destroy(){anchor.removeEventListener('click',prevent);}};
  }},
});
export default CmsLinkCard;
