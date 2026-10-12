import {normalizeLinkCard} from './link-card';

/** Mirrors native CmsEditorLinkCard::ordinaryUrl; returns only the approved original href.
 * No relative expansion, URL substitution, DNS lookup, metadata or media authority.
 */
function displayExampleHref(https:string):string|null{
 // Documentation hosts stay closed for fetch/metadata, but ordinary anchors may keep them.
 try{
  const url=new URL(https);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)return null;
  if(!/(?:^|\.)example$/.test(url.hostname)||url.hostname.length>253)return null;
  const labels=url.hostname.split('.');
  if(labels.length<2||labels.some(label=>label.length>63||!/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/.test(label)))return null;
  return url.href;
 }catch{return null;}
}
export function publicRichLinkHref(value:unknown):string|null {
  if(typeof value!=='string'||!value||value.length>2048||!value.isWellFormed()||/[^\x21-\x7e]/.test(value))return null;
  const https=value.startsWith('http://')?'https://'+value.slice(7):value;
  const normalized=normalizeLinkCard(https,'link');
  const approved=normalized?.url??displayExampleHref(https);
  if(!approved)return null;
  // Exact approved href stays as-is. Origin-only hosts may omit the trailing slash
  // that URL()/normalizeLinkCard add; still refuse case, path, or query substitutions.
  if(approved===https)return value;
  const authority=https.slice(https.indexOf('://')+3);
  if(!authority.includes('/')&&!authority.includes('?')&&!authority.includes('#')&&approved===https+'/')return value;
  return null;
}
