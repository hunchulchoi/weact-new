import {normalizeLinkCard} from './link-card';
export interface LinkPlayerController {close:()=>void;sync:()=>void;destroy:()=>void}
/** Transient DOM only: serializers never store a player, its controls or provider HTML. */
export function mountLinkPlayer(container:HTMLElement, input:{url:string;title:string},canOpen:()=>boolean=()=>true):LinkPlayerController|null {
 const card=normalizeLinkCard(input.url,input.title);
 if(!card || card.url!==input.url || card.title!==input.title || card.provider!=='youtube' || !card.videoId)return null;
 const doc=container.ownerDocument,controls=doc.createElement('div'),open=doc.createElement('button'),closeButton=doc.createElement('button'),source=doc.createElement('a'),hint=doc.createElement('p');
 controls.className='weact-video-controls';controls.contentEditable='false';controls.setAttribute('role','group');controls.setAttribute('aria-label','유튜브 동영상');
 open.type=closeButton.type='button';open.textContent='동영상 보기';open.setAttribute('aria-expanded','false');closeButton.textContent='동영상 닫기';closeButton.hidden=true;
 source.textContent='유튜브에서 보기';source.href=card.url;source.target='_blank';source.rel='noopener noreferrer';
 hint.textContent='동영상 보기를 누르면 유튜브 플레이어를 불러옵니다.';controls.append(open,closeButton,source,hint);container.append(controls);
 let host:HTMLDivElement|null=null,frame:HTMLIFrameElement|null=null,disposed=false;
 const permitted=()=>!disposed && container.isConnected && !container.closest('[inert]') && canOpen();
 const close=(focus=false)=>{frame?.remove();frame=null;host?.remove();host=null;closeButton.hidden=true;open.setAttribute('aria-expanded','false');hint.textContent='동영상 보기를 누르면 유튜브 플레이어를 불러옵니다.';if(focus && container.isConnected)open.focus();};
 const activate=()=>{
  if(!permitted()){close();return;}if(frame)return;
  frame=doc.createElement('iframe');host=doc.createElement('div');host.className='weact-video-player';
  frame.title='유튜브 동영상: '+card.title;frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');frame.setAttribute('loading','eager');
  frame.setAttribute('allow','encrypted-media; picture-in-picture; fullscreen');frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');frame.allowFullscreen=true;
  frame.src='https://www.youtube-nocookie.com/embed/'+card.videoId+'?autoplay=0&playsinline=1&rel=0';
  const activeFrame=frame;frame.addEventListener('error',()=>{if(!disposed && frame===activeFrame)hint.textContent='동영상을 불러오지 못했습니다. 원문 링크에서 확인해 주세요.';},{once:true});
  hint.textContent='동영상이 보이지 않으면 원문 링크에서 확인해 주세요.';host.append(frame);container.append(host);closeButton.hidden=false;open.setAttribute('aria-expanded','true');
 };
 const deactivate=()=>close(true);open.addEventListener('click',activate);closeButton.addEventListener('click',deactivate);
 return {close:()=>close(),sync:()=>{if(!permitted())close();},destroy:()=>{if(disposed)return;disposed=true;close();open.removeEventListener('click',activate);closeButton.removeEventListener('click',deactivate);controls.remove();}};
}
