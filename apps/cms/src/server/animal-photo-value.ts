import 'server-only';
import {animalRecord,animalId,animalVersion,animalText} from './animal-value';
import {ANIMAL_PHOTO_PROCESSING,ANIMAL_PHOTO_RIGHTS,ANIMAL_PHOTO_VARIANTS,type AnimalPhotoVariant,type DomainAnimalPhotos,type DomainAnimalPhoto,type DomainAnimalPhotoManifest} from '@/contracts/domain-animal-photos';
export type AnimalPhotoIdentity={id:string;version:number;assetId:string;assetVersion:number;variant:AnimalPhotoVariant;sha:string};
export function animalPhotoIdentity(id:unknown,version:unknown,assetId:unknown,assetVersion:unknown,variant:unknown,sha:unknown):AnimalPhotoIdentity{
 if(!animalId(id)||!animalVersion(version)||!animalId(assetId)||!animalVersion(assetVersion)||typeof variant!=='string'||!(ANIMAL_PHOTO_VARIANTS as readonly string[]).includes(variant)||typeof sha!=='string'||!/^[a-f0-9]{64}$/.test(sha))throw new Error('Invalid animal photo identity');
 return {id,version,assetId,assetVersion,variant:variant as AnimalPhotoVariant,sha};
}
function manifestValue(raw:unknown,variant:AnimalPhotoVariant):DomainAnimalPhotoManifest{
 const v=animalRecord(raw,['sha','width','height','byteSize']);
 if(typeof v.sha!=='string'||!/^[a-f0-9]{64}$/.test(v.sha)||!Number.isSafeInteger(v.width)||!Number.isSafeInteger(v.height)||!Number.isSafeInteger(v.byteSize)||(v.width as number)<1||(v.height as number)<1||(v.byteSize as number)<12||(v.byteSize as number)>20971520)throw new Error('Invalid animal photo manifest');
 const width=v.width as number,height=v.height as number;
 if(variant==='card_320'?(width>320||height!==width):(width>960||height>16384||width*height>40000000))throw new Error('Invalid animal photo dimensions');
 return {sha:v.sha,width,height,byteSize:v.byteSize as number};
}
export function animalPhotosValue(raw:unknown,id:string,version:number):DomainAnimalPhotos{
 const v=animalRecord(raw,['id','version','items']);
 if(!animalId(v.id)||v.id!==id||!animalVersion(v.version)||v.version!==version||!Array.isArray(v.items)||v.items.length>40)throw new Error('Invalid animal photos');
 const seen=new Set<string>();
 const items:DomainAnimalPhoto[]=v.items.map(raw=>{
  const hasCaption=!!raw&&typeof raw==='object'&&Object.hasOwn(raw,'caption');
  const p=animalRecord(raw,['assetId','assetVersion','alt','processingStatus','rightsStatus','variants',...(hasCaption?['caption']:[])]);
  if(hasCaption&&p.caption!==null&&!animalText(p.caption,4000,16000,true))throw new Error('Invalid animal photo caption');
  if(!animalId(p.assetId)||seen.has(p.assetId)||!animalVersion(p.assetVersion)||(p.alt!==null&&!animalText(p.alt,500,2000,true))||typeof p.processingStatus!=='string'||!(ANIMAL_PHOTO_PROCESSING as readonly string[]).includes(p.processingStatus)||typeof p.rightsStatus!=='string'||!(ANIMAL_PHOTO_RIGHTS as readonly string[]).includes(p.rightsStatus))throw new Error('Invalid animal photo');
  seen.add(p.assetId);let variants:DomainAnimalPhoto['variants']=null;
  if(p.processingStatus==='ready'){
   const values=animalRecord(p.variants,ANIMAL_PHOTO_VARIANTS);variants={card_320:manifestValue(values.card_320,'card_320'),detail_960:manifestValue(values.detail_960,'detail_960')};
  }else if(p.variants!==null)throw new Error('Invalid animal photo placeholder');
  return {assetId:p.assetId,assetVersion:p.assetVersion,alt:p.alt as string|null,...(hasCaption?{caption:p.caption as string|null}:{}),processingStatus:p.processingStatus as DomainAnimalPhoto['processingStatus'],rightsStatus:p.rightsStatus as DomainAnimalPhoto['rightsStatus'],variants};
 });
 return {id,version,items};
}
