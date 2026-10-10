import {Node} from '@tiptap/core';
import type {DOMOutputSpec} from '@tiptap/pm/model';
import {normalizeLinkCard} from '../link-card';
import {mountLinkPlayer} from '../link-player';
import {validateLinkCardMetadata} from '../link-card-metadata';
import {validateLinkCardThumbnail} from '../link-card-thumbnail';
import {parseCmsPhoto,type CmsPhotoAttrs} from './cms-photo';
import {Plugin} from '@tiptap/pm/state';
import {handleCmsLinkCardPaste} from './cms-link-card-paste';
export interface CmsLinkCardAttrs {url:string;title:string;description?:string|null;fetchedAt?:string|null;thumbnail?:CmsPhotoAttrs|null}
const exactAttributes=(element:Element, names:string[])=>element.attributes.length===names.length && names.every(name=>element.hasAttribute(name));
export function parseCmsLinkCard(element:HTMLElement):CmsLinkCardAttrs|false {
  const version=element.getAttribute('data-weact-link-card');
  if(version!=='1' && version!=='2' && version!=='3')return false;
  if(!exactAttributes(element,version==='1'?['data-weact-link-card']:['data-weact-link-card','data-fetched-at']))return false;
  const thumbnailElement=version==='3'?element.children[0]:null;
  const parsedPhoto=thumbnailElement?.tagName==='FIGURE'?parseCmsPhoto(thumbnailElement as HTMLElement):false;
  const thumbnail=parsedPhoto?validateLinkCardThumbnail(parsedPhoto):null;
  if(version==='3' && (!thumbnail || thumbnailElement?.childNodes.length!==2 || thumbnailElement.children[1]?.childNodes.length!==0))return false;
  const anchor=element.children[version==='3'?1:0];
  if(element.childNodes.length!==(version==='3'?2:1) || !anchor || anchor.tagName!=='A' || !exactAttributes(anchor,['href']))return false;
  const [strong,span,paragraph]=Array.from(anchor.children);
  if(!strong || !span || strong.tagName!=='STRONG' || span.tagName!=='SPAN' || strong.attributes.length || span.attributes.length
    || strong.childNodes.length!==1 || span.childNodes.length!==1 || strong.firstChild?.nodeType!==3 || span.firstChild?.nodeType!==3)return false;
  if(anchor.childNodes.length!==(paragraph?3:2) || (version==='1' && paragraph))return false;
  if(paragraph && (paragraph.tagName!=='P' || paragraph.attributes.length || paragraph.childNodes.length!==1 || paragraph.firstChild?.nodeType!==3))return false;
  const metadata=validateLinkCardMetadata(paragraph?.textContent??null,version!=='1'?element.getAttribute('data-fetched-at'):null);
  if(!metadata)return false;
  const url=anchor.getAttribute('href')??'',title=strong.textContent??'';
  const card=normalizeLinkCard(url,title);
  if(!card || card.url!==url || card.title!==title || card.source!==span.textContent)return false;
  return version==='1'?{url,title}:version==='2'?{url,title,...metadata}:{url,title,...metadata,thumbnail};
}
export const CmsLinkCard=Node.create<{canPaste:()=>boolean;onPasted?: (pos:number)=>void}>({
  name:'cmsLinkCard',group:'block',atom:true,selectable:true,draggable:true,
  addOptions(){return {canPaste:()=>true};},
  addProseMirrorPlugins(){return [new Plugin({props:{handlePaste:(view,event)=>handleCmsLinkCardPaste(view,event,this.editor.isEditable && this.options.canPaste(),this.options.onPasted)}})];},
  addAttributes(){return {url:{default:null,rendered:false},title:{default:null,rendered:false},description:{default:null,rendered:false},fetchedAt:{default:null,rendered:false},thumbnail:{default:null,rendered:false}};},
  parseHTML(){return [{tag:'aside[data-weact-link-card]',getAttrs:element=>parseCmsLinkCard(element as HTMLElement)}];},
  renderHTML({node}):DOMOutputSpec {
    const card=normalizeLinkCard(node.attrs.url,node.attrs.title);
    const metadata=validateLinkCardMetadata(node.attrs.description,node.attrs.fetchedAt);
    const thumbnail=validateLinkCardThumbnail(node.attrs.thumbnail);
    if(node.attrs.thumbnail!==null && (!thumbnail || metadata?.fetchedAt===null))throw new Error('Invalid CMS link card thumbnail');
    if(!card || card.url!==node.attrs.url || card.title!==node.attrs.title || !metadata)throw new Error('Invalid CMS link card');
    const outer=metadata.fetchedAt===null?{'data-weact-link-card':'1'}:{'data-weact-link-card':'2','data-fetched-at':metadata.fetchedAt};
    const anchor:DOMOutputSpec=['a',{href:card.url},['strong',card.title],['span',card.source],...(metadata.description===null?[]:[['p',metadata.description] as DOMOutputSpec])];
    if(!thumbnail)return ['aside',outer,anchor];
    const figure:DOMOutputSpec=['figure',{'data-weact-photo':'1','data-attachment':String(thumbnail.attachment),'data-uuid':thumbnail.uuid,'data-version':String(thumbnail.version),'data-sha':thumbnail.sha},['img',{src:thumbnail.src,alt:thumbnail.alt}],['figcaption',{}]];
    return ['aside',{'data-weact-link-card':'3','data-fetched-at':metadata.fetchedAt},figure,anchor];
  },
  addNodeView(){return ({node,view})=>{
    const card=normalizeLinkCard(node.attrs.url,node.attrs.title);
    const metadata=validateLinkCardMetadata(node.attrs.description,node.attrs.fetchedAt);
    const thumbnail=validateLinkCardThumbnail(node.attrs.thumbnail);
    const dom=document.createElement('aside');dom.setAttribute('data-weact-link-card',thumbnail&&metadata?.fetchedAt?'3':metadata?.fetchedAt?'2':'1');
    if(thumbnail && metadata?.fetchedAt){
      const figure=document.createElement('figure');figure.setAttribute('data-weact-photo','1');
      for(const [key,value] of Object.entries({attachment:String(thumbnail.attachment),uuid:thumbnail.uuid,version:String(thumbnail.version),sha:thumbnail.sha}))figure.setAttribute('data-'+key,value);
      const image=document.createElement('img');image.setAttribute('src',thumbnail.src);image.setAttribute('alt',thumbnail.alt);
      figure.append(image,document.createElement('figcaption'));dom.append(figure);
    }
    if(metadata?.fetchedAt)dom.setAttribute('data-fetched-at',metadata.fetchedAt);
    const anchor=document.createElement('a');anchor.setAttribute('href',card?.url??'');
    const title=document.createElement('strong');title.textContent=card?.title??'';
    const host=document.createElement('span');host.textContent=card?.source??'';
    anchor.append(title,host);
    if(metadata?.description!==null && metadata?.description!==undefined){const description=document.createElement('p');description.textContent=metadata.description;anchor.append(description);}
    dom.append(anchor);
    // Editing a card must select it rather than navigate away with unsaved content.
    const prevent=(event:Event)=>event.preventDefault();anchor.addEventListener('click',prevent);
    const currentEditor=this.editor;
    const player=card?mountLinkPlayer(dom,card,()=>this.editor.isEditable && this.options.canPaste() && !view.composing):null;
    const reset=()=>player?.close(),sync=()=>player?.sync();
    view.dom.addEventListener('weact-link-player-reset',reset);this.editor.on('transaction',sync);
    return {dom,ignoreMutation:()=>true,stopEvent:event=>event.target instanceof globalThis.Node && !!dom.querySelector('.weact-video-controls')?.contains(event.target),destroy(){
      player?.destroy();anchor.removeEventListener('click',prevent);view.dom.removeEventListener('weact-link-player-reset',reset);currentEditor.off('transaction',sync);
    }};
  }},
});
export default CmsLinkCard;
