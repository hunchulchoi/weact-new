import 'server-only';
import {PUBLIC_CONTENT_PHOTO_MAX_BYTES,type PublicContentPhotoInput,type PublicContentPhotoReceipt} from '@/contracts/public-content-photo';
import {publicContentId} from './public-content-value';
import {publicStoriesJson} from './public-stories-value';
function invalid():never{throw new Error('Invalid public content photo');}
function object(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!keys.includes(key)))invalid();
 for(const key of keys){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor||!Object.hasOwn(descriptor,'value'))invalid();}
 return value as Record<string,unknown>;
}
function version(value:unknown):value is string{return typeof value==='string'&&/^sha256:[a-f0-9]{64}$/.test(value);}
function integer(value:unknown):value is number{return Number.isSafeInteger(value)&&Number(value)>0;}
export function publicContentPhotoInput(value:unknown):PublicContentPhotoInput{
 const row=object(value,['publicId','documentVersion','variant']);if(!publicContentId(row.publicId)||!version(row.documentVersion)||!['card_320','card_640'].includes(row.variant as string))invalid();
 return {publicId:row.publicId,documentVersion:row.documentVersion,variant:row.variant as PublicContentPhotoInput['variant']};
}
export function publicContentPhotoValue(value:unknown,expected:PublicContentPhotoInput):PublicContentPhotoReceipt{
 const input=publicContentPhotoInput(expected),row=object(value,['publicId','documentVersion','owner','attachment','uuid','assetVersion','sha','width','height','byteSize','alt','variant']);
 if(row.publicId!==input.publicId||!version(row.documentVersion)||row.variant!==input.variant||!integer(row.owner)||!integer(row.attachment)||!publicContentId(row.uuid)||!integer(row.assetVersion)||typeof row.sha!=='string'||!/^[a-f0-9]{64}$/.test(row.sha)||!integer(row.width)||!integer(row.height)||!integer(row.byteSize)||row.byteSize<12||row.byteSize>PUBLIC_CONTENT_PHOTO_MAX_BYTES)invalid();
 if(row.width>(input.variant==='card_320'?320:640)||row.height>16384||row.width*row.height>40000000||typeof row.alt!=='string'||!row.alt.isWellFormed()||Array.from(row.alt).length>500||new TextEncoder().encode(row.alt).byteLength>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(row.alt))invalid();
 return {publicId:input.publicId,documentVersion:row.documentVersion,owner:row.owner,attachment:row.attachment,uuid:row.uuid,assetVersion:row.assetVersion,sha:row.sha,width:row.width,height:row.height,byteSize:row.byteSize,alt:row.alt,variant:input.variant};
}
/** Existing strict UTF8/decoded duplicate-key/canonical integer token parser. */
export const publicContentPhotoJson=publicStoriesJson;
