import 'server-only';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
import {publicRichBodyValue} from '@/lib/public-rich-body';
import {publicPageJson} from './public-page-value';
import {publicContentId,publicContentValue} from './public-content-value';
const KEYS=['publicId','kind','category','version','title','summary','document','omittedMedia','omittedLinks','publishedAt','modifiedAt','publication'];
export const PUBLIC_RICH_CONTENT_RESPONSE_LIMIT=4*1024*1024;
/** Reject newline-suffixed UUIDs before the legacy validator's dollar anchor. */
export function publicRichContentId(value:unknown):value is string{return typeof value==='string'&&value.length===36&&publicContentId(value);}
function invalid():never{throw new Error('Invalid public rich content');}
export function publicRichContentValue(value:unknown,expectedId:string):PublicRichContentReceipt{
 if(!publicRichContentId(expectedId)||!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
 if(keys.length!==KEYS.length||keys.some(key=>typeof key!=='string'||!KEYS.includes(key)||!Object.hasOwn(descriptors[key]!,'value')||!descriptors[key]!.enumerable))invalid();
 const row=value as Record<string,unknown>;
 for(const key of ['omittedMedia','omittedLinks'])if(!Number.isSafeInteger(row[key])||Object.is(row[key],-0)||Number(row[key])<0||Number(row[key])>10000)invalid();
 const content=publicContentValue({publicId:row.publicId,kind:row.kind,category:row.category,version:row.version,title:row.title,summary:row.summary,bodyText:'',publishedAt:row.publishedAt,modifiedAt:row.modifiedAt,publication:row.publication},expectedId);
 const projected=publicRichBodyValue(row.document);
 // Native must already remove media and links. Do not silently repair a dirty
 // upstream document using our display projection or invent omission counters.
 if(projected.omittedMedia!==0||projected.omittedLinks!==0)invalid();
 return Object.freeze({publicId:content.publicId,kind:content.kind,category:content.category,version:content.version,title:content.title,summary:content.summary,document:projected.document,omittedMedia:row.omittedMedia as number,omittedLinks:row.omittedLinks as number,publishedAt:content.publishedAt,modifiedAt:content.modifiedAt,publication:'published'});
}
/** Reuse strict decoded duplicate keys, UTF8/BOM and canonical integer lexer. */
export function publicRichContentJson(bytes:Uint8Array):unknown{
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>PUBLIC_RICH_CONTENT_RESPONSE_LIMIT)invalid();
 return publicPageJson(bytes);
}
