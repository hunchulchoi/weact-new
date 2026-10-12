import {loadActivePublicPopups} from '@/server/public-popups';
import {PublicPopupDialog} from './PublicPopupDialog';
import './public-popup.css';

export async function PublicPopupLayer(){
 const popups=await loadActivePublicPopups();
 return popups.length?<PublicPopupDialog popups={popups}/>:null;
}
