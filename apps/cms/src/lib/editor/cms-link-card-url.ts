import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {EditorDocument} from '@/contracts/cms';
import {normalizeLinkCard} from '@/lib/link-card';
import {validateLinkCardMetadata} from '@/lib/link-card-metadata';
import {validateLinkCardThumbnail} from '@/lib/link-card-thumbnail';

export type LinkCardUrlOwner=Pick<EditorDocument,'resource'|'id'|'version'>;
export type CmsLinkCardUrlTarget={pos:number;node:ProseMirrorNode};
export type LinkCardUrlProposal={url:string;title:string;description:string|null;fetchedAt:string;thumbnail:null;fetchedTitle:string|null;source:string};
const RESULT_KEYS=['url','title','description','source','provider','videoId','fetchedAt'];
const PROPOSAL_KEYS=['url','title','description','fetchedAt','thumbnail','fetchedTitle','source'];
// Match the existing browser metadata client; the server still decides actual grants.
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));}
/** Only the exact validated service receipt may become a reviewable URL proposal. */
export function linkCardUrlProposal(result:unknown,currentTitle:string):LinkCardUrlProposal|null{
 try{
  if(!exact(result,RESULT_KEYS) || typeof result.url!=='string')return null;
  const card=normalizeLinkCard(result.url,currentTitle),metadata=validateLinkCardMetadata(result.description,result.fetchedAt);
  if(!card || card.url!==result.url || card.title!==currentTitle || result.source!==card.source || result.provider!==card.provider || result.videoId!==card.videoId
   || !metadata || metadata.fetchedAt===null)return null;
  let fetchedTitle:string|null=null;
  if(result.title!==null){
   if(typeof result.title!=='string' || /\p{Bidi_Control}/u.test(result.title))return null;
   const title=normalizeLinkCard(result.url,result.title);if(!title || title.title!==result.title)return null;fetchedTitle=title.title;
  }
  return {url:card.url,title:currentTitle,...metadata,fetchedAt:metadata.fetchedAt,thumbnail:null,fetchedTitle,source:card.source};
 }catch{return null;}
}
export function isCurrentLinkCardTarget(editor:Editor,target:CmsLinkCardUrlTarget):boolean{
 try{
  const selection=editor.state.selection;
  return !editor.isDestroyed && editor.isEditable && !editor.view.composing && !editor.view.dom.closest('[inert]')
   && selection instanceof NodeSelection && selection.$from.depth===0 && selection.from===target.pos && selection.node===target.node
   && editor.state.doc.nodeAt(target.pos)===target.node && target.node.type.name==='cmsLinkCard';
 }catch{return false;}
}
/** One reviewed canonical atom mutation. Existing metadata/thumbnail belongs to the old URL. */
export function replaceSelectedLinkCardUrl(editor:Editor,target:CmsLinkCardUrlTarget,proposal:LinkCardUrlProposal,useFetchedTitle:boolean,owner:LinkCardUrlOwner):boolean{
 try{
  if(!isCurrentLinkCardTarget(editor,target) || !exact(owner,['resource','id','version']) || !RESOURCES.includes(owner.resource)
   || typeof owner.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(owner.version) || typeof owner.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(owner.id)
   || !Number.isSafeInteger(Number(owner.id.slice(3))) || !exact(proposal,PROPOSAL_KEYS) || proposal.thumbnail!==null)return false;
  const before=target.node.attrs,old=normalizeLinkCard(before.url,before.title);
  if(!old || old.url!==before.url || old.title!==before.title || !validateLinkCardMetadata(before.description??null,before.fetchedAt??null)
   || (before.thumbnail!==null && !validateLinkCardThumbnail(before.thumbnail,owner)))return false;
  const card=normalizeLinkCard(proposal.url,useFetchedTitle?proposal.fetchedTitle??proposal.title:proposal.title),metadata=validateLinkCardMetadata(proposal.description,proposal.fetchedAt);
  if(!card || card.url!==proposal.url || card.source!==proposal.source || proposal.title!==before.title || card.url===old.url
   || !metadata || metadata.fetchedAt===null || (proposal.fetchedTitle!==null && normalizeLinkCard(proposal.url,proposal.fetchedTitle)?.title!==proposal.fetchedTitle))return false;
  const attrs={url:card.url,title:card.title,...metadata,thumbnail:null};
  const tr=closeHistory(editor.state.tr).setNodeMarkup(target.pos,undefined,attrs);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target.pos)));
  const updated=editor.state.doc.nodeAt(target.pos);
  return updated?.type.name==='cmsLinkCard' && Object.entries(attrs).every(([key,value])=>updated.attrs[key]===value);
 }catch{return false;}
}
