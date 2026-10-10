import {TextSelection} from '@tiptap/pm/state';
import type {EditorView} from '@tiptap/pm/view';
import {normalizeLinkCard} from '../link-card';
// Weak event identities prevent duplicate dispatch; no clipboard values or editor authority are retained.
const handledEvents=new WeakSet<ClipboardEvent>();
export function handleCmsLinkCardPaste(view:EditorView,event:ClipboardEvent,canPaste=true,onPasted?:(pos:number)=>void):boolean {
  if(handledEvents.has(event))return true;
  if(!canPaste || !view.editable || view.composing || view.dom.closest('[inert]'))return false;
  const clipboard=event.clipboardData;
  if(!clipboard || clipboard.files?.length || Array.from(clipboard.items??[]).some(item=>item.kind==='file'))return false;
  const types=Array.from(clipboard.types??[]);
  if(types.some(type=>type!=='text/plain') || clipboard.getData('text/html'))return false;
  const text=clipboard.getData('text/plain');
  if(!text || text.length>2048 || /[\r\n]/.test(text))return false;
  const {selection,schema,doc}=view.state;
  if(!(selection instanceof TextSelection) || !selection.empty || selection.$from.depth!==1 || selection.$from.parent.type.name!=='paragraph' || selection.$from.parent.content.size!==0 || !schema.nodes.cmsLinkCard)return false;
  let count=0;doc.descendants(node=>{if(node.type.name==='cmsLinkCard')count++;});
  if(count>=100)return false;
  const normalized=normalizeLinkCard(text,'링크');
  if(!normalized || normalized.url.length>300)return false;
  const card=normalizeLinkCard(normalized.url,normalized.url);
  if(!card)return false;
  const paragraph=selection.$from.parent;
  const pos=selection.$from.before(1);
  const node=schema.nodes.cmsLinkCard.create({url:card.url,title:card.title});
  const transaction=view.state.tr.replaceWith(pos,pos+paragraph.nodeSize,[node,paragraph]);
  transaction.setSelection(TextSelection.create(transaction.doc,pos+node.nodeSize+1));
  transaction.setStoredMarks(view.state.storedMarks);
  handledEvents.add(event);view.dispatch(transaction);event.preventDefault();
  // Metadata is optional: a callback failure must never turn a completed paste into a second paste.
  try{onPasted?.(pos);}catch{/* The URL card is already safely inserted. */}
  return true;
}
