import type {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import {normalizeLinkCard} from '@/lib/link-card';
import {validateLinkCardMetadata} from '@/lib/link-card-metadata';
import {validateLinkCardThumbnail} from '@/lib/link-card-thumbnail';
import {isCurrentLinkCardTarget,type CmsLinkCardUrlTarget,type LinkCardUrlOwner} from './cms-link-card-url';

const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
/** Edit only description on a current canonical metadata card, in one undoable transaction. */
export function editSelectedLinkCardDescription(editor:Editor,target:CmsLinkCardUrlTarget,raw:string,owner:LinkCardUrlOwner):boolean{
 try{
  if(!isCurrentLinkCardTarget(editor,target) || !owner || Object.keys(owner).length!==3
   || !['resource','id','version'].every(key=>Object.hasOwn(owner,key)) || !RESOURCES.includes(owner.resource)
   || typeof owner.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(owner.id) || !Number.isSafeInteger(Number(owner.id.slice(3)))
   || typeof owner.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(owner.version)
   || typeof raw!=='string' || !raw.isWellFormed() || raw.length>500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(raw))return false;
  const attrs=target.node.attrs,card=normalizeLinkCard(attrs.url,attrs.title),before=validateLinkCardMetadata(attrs.description??null,attrs.fetchedAt??null);
  if(!card || card.url!==attrs.url || card.title!==attrs.title || !before || before.fetchedAt===null
   || (attrs.thumbnail!==null && !validateLinkCardThumbnail(attrs.thumbnail,owner)))return false;
  const description=raw.trim().replace(/\s+/gu,' ') || null,next=validateLinkCardMetadata(description,before.fetchedAt);
  if(!next || next.description===before.description)return false;
  const marks=editor.state.storedMarks,tr=closeHistory(editor.state.tr).setNodeMarkup(target.pos,undefined,{...attrs,description:next.description});
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target.pos)).setStoredMarks(marks));
  const updated=editor.state.doc.nodeAt(target.pos);
  return !!updated && updated.type===target.node.type && updated.attrs.description===next.description
   && ['url','title','fetchedAt','thumbnail'].every(key=>updated.attrs[key]===attrs[key]);
 }catch{return false;}
}
