import {ownedCmsPopupRuntime} from '@/server/owned-cms-popup-runtime';
import {PublicPopupNotice} from '@/components/PublicPopupNotice';

/** Fail closed if public popup storage is unavailable; only the bounded live projection reaches the browser. */
export async function PublicPopupPlacement(){
 try{const items=await ownedCmsPopupRuntime.listActivePublic();return items.length?<PublicPopupNotice items={items}/>:null;}catch{return null;}
}
