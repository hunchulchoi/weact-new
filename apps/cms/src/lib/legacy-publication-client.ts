import type {EditorDocument} from '@/contracts/cms';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH=/^sha256:[a-f0-9]{64}$/;
const RESOURCES=new Set(['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report']);

/** Sends only the persisted editor CAS receipt; authority is checked again by Next on the server. */
export async function publishLegacyDocument(document:EditorDocument,fetcher:typeof fetch=fetch):Promise<void>{
 if(!document||document.source!=='domain'||typeof document.id!=='string'||!document.id.startsWith('legacy:')||!UUID.test(document.id.slice(7))||
  !RESOURCES.has(document.resource)||!HASH.test(document.version)||document.legacyDraftSaved!==true||document.lifecycle?.publish!==true)throw new Error('Legacy publication is unavailable');
 const id=document.id.slice(7);
 const response=await fetcher(`/api/cms/legacy-drafts/${id}/publish`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource:document.resource,version:document.version})});
 if(!response.ok)throw new Error('Legacy publication failed');
 const value:unknown=await response.json();
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid publication receipt');
 const row=value as Record<string,unknown>;
 if(Reflect.ownKeys(row).length!==3||row.contentId!==id||typeof row.version!=='string'||!HASH.test(row.version)||row.status!=='published')throw new Error('Invalid publication receipt');
}
