import 'server-only';
import type {PublicRichPageReceipt} from '@/contracts/public-rich-page';
import {publicRichBodyValue} from '@/lib/public-rich-body';
import {publicPageJson,publicPageValue} from './public-page-value';
const KEYS=['page','version','title','summary','document','omittedMedia','omittedLinks','publishedAt','modifiedAt','publication'];
export const PUBLIC_RICH_PAGE_RESPONSE_LIMIT=4*1024*1024;
function invalid():never{throw new Error('Invalid public rich page');}
export function publicRichPageValue(value:unknown,expectedPage:string):PublicRichPageReceipt{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
 if(keys.length!==KEYS.length||keys.some(key=>typeof key!=='string'||!KEYS.includes(key)||!Object.hasOwn(descriptors[key]!,'value')||!descriptors[key]!.enumerable))invalid();
 const row=value as Record<string,unknown>;
 for(const key of ['omittedMedia','omittedLinks'])if(!Number.isSafeInteger(row[key])||Object.is(row[key],-0)||Number(row[key])<0||Number(row[key])>10000)invalid();
 const page=publicPageValue({page:row.page,version:row.version,title:row.title,summary:row.summary,bodyText:'',publishedAt:row.publishedAt,modifiedAt:row.modifiedAt,publication:row.publication},expectedPage);
 const projected=publicRichBodyValue(row.document);
 // Native must already remove media and links. Do not silently repair a dirty
 // upstream document using our display projection or invent omission counters.
 if(projected.omittedMedia!==0||projected.omittedLinks!==0)invalid();
 return Object.freeze({page:page.page,version:page.version,title:page.title,summary:page.summary,document:projected.document,omittedMedia:row.omittedMedia as number,omittedLinks:row.omittedLinks as number,publishedAt:page.publishedAt,modifiedAt:page.modifiedAt,publication:'published'});
}
/** Reuse strict decoded duplicate keys, UTF8/BOM and canonical integer lexer. */
export function publicRichPageJson(bytes:Uint8Array):unknown{
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>PUBLIC_RICH_PAGE_RESPONSE_LIMIT)invalid();
 return publicPageJson(bytes);
}
