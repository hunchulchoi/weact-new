import {normalizeLinkCard} from './link-card';

/** Mirrors native CmsEditorLinkCard::ordinaryUrl; returns only the approved original href.
 * No relative expansion, URL substitution, DNS lookup, metadata or media authority.
 */
export function publicRichLinkHref(value:unknown):string|null {
  if(typeof value!=='string'||!value||value.length>2048||!value.isWellFormed()||/[^\x21-\x7e]/.test(value))return null;
  const https=value.startsWith('http://')?'https://'+value.slice(7):value;
  const normalized=normalizeLinkCard(https,'link');
  return normalized?.url===https?value:null;
}
